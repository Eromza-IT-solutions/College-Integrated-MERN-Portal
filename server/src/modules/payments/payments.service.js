import mongoose from 'mongoose';
import AppError from '../../utils/AppError.js';
import { withTransaction } from '../../config/transactions.js';
import { audit, auditSafe } from '../../services/auditService.js';
import { notify } from '../../services/notificationService.js';
import { getGateway } from '../../services/payment/index.js';
import { getActor } from '../../middleware/requirePermission.js';
import { isInScope, scopeFilter } from '../../utils/scope.js';
import Payment from '../../models/Payment.js';
import Application from '../../models/Application.js';
import ExamForm from '../../models/ExamForm.js';
import Exam from '../../models/Exam.js';
import Student from '../../models/Student.js';
import AcademicYear from '../../models/AcademicYear.js';
import User from '../../models/User.js';
import Refund from '../../models/Refund.js';
import Program from '../../models/Program.js';
import FeeStructure from '../../models/FeeStructure.js';
import { closeOpenRequest } from '../admission/installments.service.js';
import { STANDARD_EXAM_FEE_HEADS, examMonth, patternYear } from '../../utils/collegePrint.js';
import {
  PAYMENT_PURPOSE, PAYMENT_STATUS, APPLICATION_STATUS, EXAM_FORM_STATUS, AUDIT_OUTCOME, PAYMENT_CONFIRMED_VIA, PAYMENT_METHODS, REFUND_STATUS,
} from '../../utils/constants.js';

// The admission fee is fixed when the form is approved. Nothing is collected before that.
const ADMISSION_PAYABLE = [APPLICATION_STATUS.APPROVED];

const SETTLED = [PAYMENT_STATUS.PAID, PAYMENT_STATUS.REFUNDED];

const OWNER = { ownerField: 'payerUserId' };

// ---------------------------------------------------------------------------------------------
// 1. Order creation
// ---------------------------------------------------------------------------------------------

/** Admission: find the application, check it is the payer's own, and use the fee fixed at approval. */
async function admissionTarget(req, applicationId) {
  const application = await Application.findById(applicationId);
  // "Not yours" and "does not exist" look the same on purpose.
  if (!application || !isInScope(req, application, { ownerField: 'applicantUserId' })) throw new AppError('Application not found', 404);
  const plan = application.installmentPlan;
  // With an installment plan the fee stays payable after the first installment has confirmed the admission.
  const payable = plan ? [...ADMISSION_PAYABLE, APPLICATION_STATUS.FEE_PAID, APPLICATION_STATUS.ADMITTED] : ADMISSION_PAYABLE;
  if (!payable.includes(application.status)) {
    throw new AppError(`The admission fee cannot be paid while the application is ${application.status}`, 409);
  }
  if (!application.feeStructureId || !Number.isInteger(application.feeAmountPaise) || application.feeAmountPaise < 0) {
    throw new AppError('This application has no admission fee to pay', 409);
  }
  const installment = plan ? await nextInstallment(application) : {};
  return {
    fee: { _id: application.feeStructureId },
    amountPaise: application.feeAmountPaise,
    ...installment,
    academicYearId: application.academicYearId,
    link: { applicationId: application._id },
    existingFilter: { applicationId: application._id, purpose: PAYMENT_PURPOSE.ADMISSION },
  };
}

/** The installment to pay now: the first one that is not paid yet. They are always paid in order. */
async function nextInstallment(application) {
  const { count, amountsPaise } = application.installmentPlan;
  const settled = await Payment.find({ applicationId: application._id, purpose: PAYMENT_PURPOSE.ADMISSION, status: { $in: SETTLED } })
    .select('installmentNumber amountPaise').lean();
  const paid = new Set(settled.map((p) => p.installmentNumber));
  const index = amountsPaise.findIndex((_, i) => !paid.has(i + 1));
  if (index < 0 || settled.reduce((n, p) => n + p.amountPaise, 0) >= application.feeAmountPaise) throw new AppError('This fee is already paid', 409);
  return { amountPaise: amountsPaise[index], installmentNumber: index + 1, installmentCount: count };
}

/** Exam: find the form, check it belongs to this student, and use the fee that was fixed when "Continue" was pressed. */
async function examTarget(req, examFormId) {
  const form = await ExamForm.findById(examFormId);
  const student = form && (await Student.findById(form.studentId));
  if (!form || !student || !isInScope(req, student)) throw new AppError('Exam form not found', 404);
  if (form.status !== EXAM_FORM_STATUS.PENDING_PAYMENT) {
    throw new AppError(`An exam form that is ${form.status} is not waiting for payment`, 409);
  }
  const exam = await Exam.findById(form.examId);
  if (!exam || !exam.isOpen()) throw new AppError('The exam form is not open', 409);
  if (!form.feeStructureId || !Number.isInteger(form.feeAmountPaise) || form.feeAmountPaise < 1) {
    throw new AppError('This exam form has no fee to pay', 409);
  }
  return {
    fee: { _id: form.feeStructureId },
    amountPaise: form.feeAmountPaise,
    academicYearId: exam.academicYearId,
    link: { examFormId: form._id },
    existingFilter: { examFormId: form._id, purpose: PAYMENT_PURPOSE.EXAM },
  };
}

function orderReply(payment, gateway) {
  return {
    paymentId: payment._id,
    purpose: payment.purpose,
    status: payment.status,
    amountPaise: payment.amountPaise,
    currency: 'INR',
    gateway: payment.gateway,
    gatewayOrderId: payment.gatewayOrderId,
    // Public key for the Razorpay checkout window. The secret key never leaves the server.
    keyId: gateway.publicKeyId,
    isTestMode: payment.isTestMode,
  };
}

/**
 * Create the payment record and the gateway order for a fee. Returns { payment, reused }.
 * - The amount comes from the server (fee structure / exam form), never from the browser.
 * - Already paid: 409. Still waiting from an earlier click: the same order is returned (no duplicate orders).
 * - A waiting order with an old amount or an old gateway is closed (failed) and a new one is made.
 */
async function createOrder(req, { purpose, applicationId, examFormId }) {
  const actor = getActor(req);
  const gateway = getGateway();
  const target = purpose === PAYMENT_PURPOSE.ADMISSION ? await admissionTarget(req, applicationId) : await examTarget(req, examFormId);

  if (target.amountPaise < 1) throw new AppError('Nothing to pay: the fee is zero', 409);

  const earlier = await Payment.find(target.existingFilter);
  // A fully refunded payment still means this fee was settled once; a fresh order would pay it twice.
  // With installments only a payment of this same installment counts; the plan itself says what is left.
  const sameInstallment = (p) => (p.installmentNumber || null) === (target.installmentNumber || null);
  if (earlier.some((p) => SETTLED.includes(p.status) && (!target.installmentNumber || sameInstallment(p)))) {
    throw new AppError('This fee is already paid', 409);
  }

  for (const waiting of earlier.filter((p) => p.status === PAYMENT_STATUS.CREATED)) {
    if (sameInstallment(waiting) && waiting.amountPaise === target.amountPaise && waiting.gateway === gateway.name && waiting.gatewayOrderId) {
      return { payment: waiting, reused: true, gateway };
    }
    await Payment.markFailed(waiting._id, 'Replaced by a new order because the fee or gateway changed');
  }

  // Our own id first, so the gateway receipt can carry it (Razorpay allows up to 40 characters).
  const _id = new mongoose.Types.ObjectId();
  let order;
  try {
    order = await gateway.createOrder({
      amountPaise: target.amountPaise,
      receipt: `pay_${_id}`,
      notes: { purpose, paymentId: String(_id) },
    });
  } catch (err) {
    await auditSafe(req, {
      action: 'paymentOrderCreated', entityType: 'payment', outcome: AUDIT_OUTCOME.FAILED,
      details: { purpose, amountPaise: target.amountPaise, reason: err.message },
    });
    throw err;
  }

  const payment = await Payment.create({
    _id,
    purpose,
    payerUserId: actor.id,
    academicYearId: target.academicYearId,
    feeStructureId: target.fee._id,
    ...target.link,
    ...(target.installmentNumber ? { installmentNumber: target.installmentNumber, installmentCount: target.installmentCount } : {}),
    amountPaise: target.amountPaise,
    gateway: gateway.name,
    gatewayOrderId: order.gatewayOrderId,
    orderCreatedAt: new Date(),
  });

  await auditSafe(req, {
    action: 'paymentOrderCreated', entityType: 'payment', entityId: payment._id,
    details: { purpose, amountPaise: payment.amountPaise, gatewayOrderId: order.gatewayOrderId },
  });
  return { payment, reused: false, gateway };
}

// ---------------------------------------------------------------------------------------------
// 2. Settling a payment (shared by browser verification and the gateway webhook)
// ---------------------------------------------------------------------------------------------

/**
 * The gateway has confirmed the money. Safe to run twice and from two places at once:
 * Payment.markPaid only changes a "created" payment, and the form it belongs to ignores a repeat.
 */
async function settlePaid(req, payment, gatewayPaymentId, { source, method } = {}) {
  const methodFields = method ? { gatewayMethod: PAYMENT_METHODS.includes(method) ? method : 'other' } : {};
  const fields = source === 'webhook'
    ? { confirmedVia: PAYMENT_CONFIRMED_VIA.WEBHOOK, ...methodFields }
    : source === 'reconciliation'
      ? { confirmedVia: PAYMENT_CONFIRMED_VIA.RECONCILIATION, ...methodFields }
      : { confirmedVia: PAYMENT_CONFIRMED_VIA.CHECKOUT, signatureVerifiedAt: new Date() };

  try {
    const settled = await withTransaction(async ({ session }) => {
      const before = await Payment.findById(payment._id).session(session || null);
      if (!before) throw new AppError('Payment not found', 404);
      const alreadyPaid = [PAYMENT_STATUS.PAID, PAYMENT_STATUS.REFUNDED].includes(before.status);
      const updated = await Payment.markPaid(payment._id, { gatewayPaymentId, fields, session });

      if (updated.purpose === PAYMENT_PURPOSE.EXAM) {
        const form = await ExamForm.findById(updated.examFormId).session(session || null);
        if (!form) throw new AppError('Exam form not found', 404);
        await form.markPaid(updated._id, { session });
      }

      if (updated.purpose === PAYMENT_PURPOSE.ADMISSION) {
        const application = await Application.findById(updated.applicationId).session(session || null);
        if (!application) throw new AppError('Application not found', 404);
        await application.markFeePaid({ paymentId: updated._id }, { session });
      }

      if (!alreadyPaid) {
        await audit(req, {
          action: 'paymentVerified', entityType: 'payment', entityId: updated._id,
          details: { source, gatewayPaymentId: updated.gatewayPaymentId, amountPaise: updated.amountPaise, receiptNumber: updated.receiptNumber },
        }, { session });
      }
      return { payment: updated, alreadyPaid };
    });
    // Only after the money is safely recorded, and only the first time (a webhook repeat or a retry is silent).
    if (!settled.alreadyPaid && settled.payment.purpose === PAYMENT_PURPOSE.ADMISSION) {
      const paid = settled.payment;
      const part = paid.installmentNumber ? `installment ${paid.installmentNumber} of ${paid.installmentCount}` : '';
      await closeOpenRequest(paid.applicationId); // paid in full while a request was still waiting
      await notify(paid.payerUserId, {
        title: part ? 'Admission fee installment paid' : 'Admission fee paid',
        message: `Your admission fee${part ? ` (${part})` : ''} of ₹${(paid.amountPaise / 100).toLocaleString('en-IN')} was received${paid.receiptNumber ? ` (receipt ${paid.receiptNumber})` : ''}.`,
        category: 'payment', link: '/student/payments/download-payment-receipts', entityType: 'payment', entityId: paid._id,
        dedupeKey: `admissionFeePaid:${paid._id}`,
      });
    }
    return settled;
  } catch (err) {
    await auditSafe(req, {
      action: 'paymentVerified', entityType: 'payment', entityId: payment._id, outcome: AUDIT_OUTCOME.FAILED,
      details: { source, reason: `Payment could not be settled: ${err.message}` },
    });
    throw err;
  }
}

/**
 * Browser verification: the checkout window gives the browser { payment id, signature }. We rebuild the signature
 * ourselves from the order id WE stored and compare. Only a correct signature can mark a payment paid.
 */
async function verifyPayment(req, payment, { gatewayPaymentId, signature }) {
  if (!isInScope(req, payment, OWNER)) throw new AppError('Payment not found', 404);
  const gateway = getGateway();

  if (payment.status === PAYMENT_STATUS.FAILED) throw new AppError('This payment has failed and cannot be completed. Start a new payment.', 409);
  if ([PAYMENT_STATUS.PAID, PAYMENT_STATUS.REFUNDED].includes(payment.status) && payment.gatewayPaymentId && payment.gatewayPaymentId !== gatewayPaymentId) {
    throw new AppError('This payment was already completed with a different gateway payment', 409);
  }
  if (!payment.gatewayOrderId || payment.gateway !== gateway.name) throw new AppError('This payment cannot be verified here', 409);

  const genuine = gateway.verifyPaymentSignature({ orderId: payment.gatewayOrderId, paymentId: gatewayPaymentId, signature });
  if (!genuine) {
    await auditSafe(req, {
      action: 'paymentVerificationFailed', entityType: 'payment', entityId: payment._id, outcome: AUDIT_OUTCOME.FAILED,
      details: { reason: 'signature does not match', gatewayPaymentId },
    });
    throw new AppError('Payment signature is not valid', 400, undefined, 'PAYMENT_SIGNATURE_INVALID');
  }
  return settlePaid(req, payment, gatewayPaymentId, { source: 'browser' });
}

// ---------------------------------------------------------------------------------------------
// 3. Looking at payments and receipts
// ---------------------------------------------------------------------------------------------

function toClient(p) {
  return {
    _id: p._id, purpose: p.purpose, status: p.status, amountPaise: p.amountPaise,
    reservedRefundPaise: p.reservedRefundPaise, gateway: p.gateway, gatewayOrderId: p.gatewayOrderId,
    gatewayPaymentId: p.gatewayPaymentId, receiptNumber: p.receiptNumber, paidAt: p.paidAt,
    failureReason: p.failureReason, applicationId: p.applicationId, examFormId: p.examFormId,
    payerUserId: p.payerUserId, isTestMode: p.isTestMode, createdAt: p.createdAt,
    gatewayMethod: p.gatewayMethod, confirmedVia: p.confirmedVia,
    installmentNumber: p.installmentNumber || null, installmentCount: p.installmentCount || null,
  };
}

/**
 * Adds what an office list needs to show a payment: who paid, for which application / exam form, the program,
 * and the refunds raised against it. A few batched lookups per page, never one query per row.
 */
async function withDetails(rows) {
  if (!rows.length) return [];
  const ids = (key) => [...new Set(rows.map((r) => r[key]).filter(Boolean).map(String))];
  const [applications, forms, payers, refunds] = await Promise.all([
    ids('applicationId').length
      ? Application.find({ _id: { $in: ids('applicationId') } }).select('applicationNumber programId student.fullName student.email status').lean()
      : [],
    ids('examFormId').length
      ? ExamForm.find({ _id: { $in: ids('examFormId') } }).select('examId status details.fullName details.enrollmentNumber').lean()
      : [],
    User.find({ _id: { $in: ids('payerUserId') } }).select('fullName email').lean(),
    Refund.find({ paymentId: { $in: rows.map((r) => r._id) } }).sort({ createdAt: -1 }).lean(),
  ]);
  const programIds = [...new Set((applications || []).map((a) => String(a.programId)).filter(Boolean))];
  const programs = programIds.length ? await Program.find({ _id: { $in: programIds } }).select('name code').lean() : [];
  const map = (list) => new Map((list || []).map((x) => [String(x._id), x]));
  const appOf = map(applications);
  const formOf = map(forms);
  const payerOf = map(payers);
  const programOf = map(programs);

  return rows.map((p) => {
    const app = p.applicationId ? appOf.get(String(p.applicationId)) : null;
    const form = p.examFormId ? formOf.get(String(p.examFormId)) : null;
    const payer = payerOf.get(String(p.payerUserId));
    const program = app ? programOf.get(String(app.programId)) : null;
    const own = (refunds || []).filter((r) => String(r.paymentId) === String(p._id));
    const refundedPaise = own.filter((r) => r.status === REFUND_STATUS.APPROVED).reduce((n, r) => n + r.amountPaise, 0);
    return {
      ...toClient(p),
      payer: payer ? { fullName: payer.fullName, email: payer.email } : null,
      application: app ? {
        applicationNumber: app.applicationNumber, status: app.status,
        studentName: app.student && app.student.fullName, email: app.student && app.student.email,
      } : null,
      examForm: form ? {
        examId: form.examId, status: form.status,
        studentName: form.details && form.details.fullName, enrollmentNumber: form.details && form.details.enrollmentNumber,
      } : null,
      program: program ? { name: program.name, code: program.code } : null,
      refundedPaise,
      refunds: own.map((r) => ({
        _id: r._id, amountPaise: r.amountPaise, reason: r.reason, status: r.status, createdAt: r.createdAt,
        decidedAt: r.decidedAt, decisionNote: r.decisionNote, processedAt: r.processedAt,
      })),
    };
  });
}

function getOwnPayment(req, payment) {
  if (!isInScope(req, payment, OWNER)) throw new AppError('Payment not found', 404);
  return toClient(payment);
}

async function listPayments(req, { purpose, status, page, limit }) {
  const filter = { ...scopeFilter(req, OWNER), purpose, ...(status ? { status } : {}) };
  const [rows, total] = await Promise.all([
    Payment.find(filter).sort({ createdAt: -1, _id: -1 }).skip((page - 1) * limit).limit(limit).lean(),
    Payment.countDocuments(filter),
  ]);
  return { rows: await withDetails(rows), total, page, limit };
}

const rupees = (paise) => Math.round(paise || 0) / 100;
const iso = (d) => (d ? new Date(d).toISOString() : '');

/** CSV of the payments of one purpose, for the office roles that have the "export" permission on it. */
async function exportPayments(req, { purpose, status }) {
  const filter = { ...scopeFilter(req, OWNER), purpose, ...(status ? { status } : {}) };
  const rows = await Payment.find(filter).sort({ createdAt: -1, _id: -1 }).limit(5000).lean();
  const detailed = await withDetails(rows);
  const lines = detailed.map((p) => ({
    'Receipt Number': p.receiptNumber || '',
    Status: p.status,
    'Amount (Rs)': rupees(p.amountPaise),
    'Refunded (Rs)': rupees(p.refundedPaise),
    'Application / Enrollment': (p.application && p.application.applicationNumber) || (p.examForm && p.examForm.enrollmentNumber) || '',
    Student: (p.application && p.application.studentName) || (p.examForm && p.examForm.studentName) || (p.payer && p.payer.fullName) || '',
    Program: (p.program && (p.program.code || p.program.name)) || '',
    Method: p.gatewayMethod || '',
    'Gateway Order': p.gatewayOrderId || '',
    'Gateway Payment': p.gatewayPaymentId || '',
    'Test Mode': p.isTestMode ? 'yes' : 'no',
    'Paid At': iso(p.paidAt),
    'Created At': iso(p.createdAt),
  }));
  await auditSafe(req, { action: 'paymentsExported', entityType: 'payment', details: { purpose, status: status || null, rows: lines.length } });
  return lines;
}

/** The receipt of a paid payment, ready for the Receipt screen. */
async function getReceipt(req, payment) {
  if (!isInScope(req, payment, OWNER)) throw new AppError('Payment not found', 404);
  if (![PAYMENT_STATUS.PAID, PAYMENT_STATUS.REFUNDED].includes(payment.status)) throw new AppError('A receipt is available only after the payment is paid', 409);
  const complete = payment.receiptNumber ? payment : await Payment.ensureReceipt(payment._id); // repairs a paid payment that has no number yet
  const [payer, year] = await Promise.all([
    User.findById(complete.payerUserId).select('fullName'),
    AcademicYear.findById(complete.academicYearId),
  ]);
  return {
    receiptNumber: complete.receiptNumber,
    purpose: complete.purpose,
    amountPaise: complete.amountPaise,
    currency: 'INR',
    paidAt: complete.paidAt,
    academicYear: year ? year.label : null,
    payerName: payer ? payer.fullName : null,
    gatewayPaymentId: complete.gatewayPaymentId,
    isTestMode: complete.isTestMode,
    paymentId: complete._id,
  };
}

const sumOf = (heads) => heads.reduce((n, h) => n + h.amountPaise, 0);
/** The lines of an exam fee. They are printed only when they add up to what was paid; otherwise one "Exam Fee" line. */
function examFeeHeads(fee, amountPaise) {
  const own = (fee?.heads || []).filter((h) => h.amountPaise > 0).map((h) => ({ label: h.label, amountPaise: h.amountPaise }));
  const match = [own, STANDARD_EXAM_FEE_HEADS].find((heads) => heads.length && sumOf(heads) === amountPaise);
  return match || [{ label: 'Exam Fee', amountPaise }];
}

/** What the printed receipt shows besides the receipt itself, from the admission or the exam form that was paid for. */
async function getReceiptPrintDetails(payment) {
  const common = {
    gateway: payment.gateway, gatewayOrderId: payment.gatewayOrderId, status: payment.status, refundedPaise: payment.refundedPaise || 0,
  };
  const fee = await FeeStructure.findOne({ _id: payment.feeStructureId });

  if (payment.purpose === PAYMENT_PURPOSE.EXAM) {
    const form = await ExamForm.findById(payment.examFormId);
    const [exam, student] = await Promise.all([
      form ? Exam.findById(form.examId) : null,
      form ? Student.findById(form.studentId) : null,
    ]);
    const [program, admissionYear, application] = await Promise.all([
      exam ? Program.findById(exam.programId) : null,
      student?.admissionYearId ? AcademicYear.findById(student.admissionYearId) : null,
      student?.applicationId ? Application.findById(student.applicationId) : null,
    ]);
    return {
      ...common,
      formNumber: form?.formNumber,
      examMonth: exam ? examMonth(exam) : null,
      programName: program?.name,
      pattern: patternYear(admissionYear?.label, student?.yearOfStudy),
      enrollmentNumber: form?.details?.enrollmentNumber || student?.enrollmentNumber,
      studentName: form?.details?.fullName,
      motherName: application?.parent?.motherFirstName,
      heads: examFeeHeads(fee, payment.amountPaise),
    };
  }

  const application = await Application.findById(payment.applicationId);
  const [program, student] = await Promise.all([
    application ? Program.findById(application.programId) : null,
    Student.findOne({ applicationId: payment.applicationId }),
  ]);
  return {
    ...common,
    formNumber: application?.applicationNumber,
    studentName: application?.student?.fullName,
    mobile: application?.student?.mobile,
    feesCategory: application?.feesCategory,
    divisionType: application?.divisionType,
    level: program?.level,
    className: fee?.classLabel || (program ? `${program.yearLabel(application.yearOfStudy || 1)} ${program.name}` : ''),
    enrollmentNumber: student?.enrollmentNumber,
    rollNumber: student?.rollNumber,
    division: student?.division,
    heads: [{
      label: `Admission Fee${payment.installmentNumber ? ` (Installment ${payment.installmentNumber} of ${payment.installmentCount})` : ''}`,
      amountPaise: payment.amountPaise,
    }],
  };
}

export {
  createOrder, verifyPayment, settlePaid, orderReply, getOwnPayment, listPayments, exportPayments, getReceipt, getReceiptPrintDetails, toClient, ADMISSION_PAYABLE,
};
