import mongoose from 'mongoose';
import env from '../../config/env.js';
import AppError from '../../utils/AppError.js';
import { withTransaction } from '../../config/transactions.js';
import Application from '../../models/Application.js';
import InstallmentRequest from '../../models/InstallmentRequest.js';
import Payment from '../../models/Payment.js';
import Program from '../../models/Program.js';
import Student from '../../models/Student.js';
import User from '../../models/User.js';
import { getActor } from '../../middleware/requirePermission.js';
import { isInScope, scopeFilter } from '../../utils/scope.js';
import { audit } from '../../services/auditService.js';
import { notify } from '../../services/notificationService.js';
import { notifyApplicant } from '../../services/admissionNotifications.js';
import { sendEmail } from '../../services/emailService.js';
import { installmentBalance, splitInstallments } from '../../utils/installments.js';
import {
  ADMISSION_RULES, APPLICATION_STATUS, INSTALLMENT_REQUEST_STATUS as R, INSTALLMENT_RULES, PAYMENT_PURPOSE, PAYMENT_STATUS, ROLES, USER_STATUS, YEAR_LABELS,
} from '../../utils/constants.js';
import { registrationIdOf, skipOf } from './admission.helpers.js';

/*
 * Paying the admission fee in installments.
 *   the form is approved -> the applicant writes a request (how many installments, and why) -> the Admission Admin
 *   approves or rejects it -> the applicant pays one installment at a time, in order.
 * The first installment confirms the admission exactly as the full fee does. The whole fee must be paid before the exam
 * form of the last semester of the year can be filled (see ExamForm.start and examinations/eligibility.js).
 */

const OWNER = { ownerField: 'applicantUserId' };
const PAY_PAGE = '/student/payments/pay-admission-fee';
const DAY_MS = 24 * 60 * 60 * 1000;
const rupees = (paise) => `₹${(paise / 100).toLocaleString('en-IN')}`;
const newFeeDueAt = () => new Date(Date.now() + ADMISSION_RULES.feeDueDays * DAY_MS);

function toClient(r) {
  return {
    _id: r._id, applicationId: r.applicationId, installments: r.installments, feeAmountPaise: r.feeAmountPaise,
    amountsPaise: splitInstallments(r.feeAmountPaise, r.installments), subject: r.subject, message: r.message,
    status: r.status, decisionNote: r.decisionNote || '', decidedAt: r.decidedAt || null, createdAt: r.createdAt,
  };
}

/** The admission fee of the signed-in applicant or student: what is paid, what is next, and the latest request. */
async function myInstallments(req) {
  const fields = 'applicationNumber status feeAmountPaise feeDueAt yearOfStudy programId installmentPlan installmentRequestedAt createdAt';
  const mine = await Application.find({
    applicantUserId: getActor(req).id,
    status: { $in: [APPLICATION_STATUS.APPROVED, APPLICATION_STATUS.FEE_PAID, APPLICATION_STATUS.ADMITTED] },
    feeAmountPaise: { $gt: 0 },
  }).select(fields).sort({ createdAt: -1 }).lean();
  // An unfinished plan comes first: it must not disappear behind a newer application.
  const application = mine.find((a) => a.status !== APPLICATION_STATUS.APPROVED && installmentBalance(a) > 0) || mine[0];
  if (!application) return null;

  const [payments, request, program] = await Promise.all([
    Payment.find({
      applicationId: application._id, purpose: PAYMENT_PURPOSE.ADMISSION, status: { $in: [PAYMENT_STATUS.PAID, PAYMENT_STATUS.REFUNDED] },
    }).select('installmentNumber amountPaise paidAt receiptNumber').lean(),
    InstallmentRequest.findOne({ applicationId: application._id }).sort({ createdAt: -1 }).lean(),
    Program.findById(application.programId).select('name').lean(),
  ]);
  const plan = application.installmentPlan;
  const paidPaise = payments.reduce((n, p) => n + p.amountPaise, 0);
  const balancePaise = Math.max(0, application.feeAmountPaise - paidPaise);
  const paidOf = new Map(payments.filter((p) => p.installmentNumber).map((p) => [p.installmentNumber, p]));
  // The whole fee may have been paid in one go from a checkout that was already open when the plan was approved.
  const rows = (plan?.amountsPaise || []).map((amountPaise, i) => {
    const payment = paidOf.get(i + 1);
    return {
      number: i + 1, amountPaise, status: payment || !balancePaise ? 'paid' : 'upcoming',
      paidAt: payment?.paidAt || null, receiptNumber: payment?.receiptNumber || null, paymentId: payment?._id || null,
    };
  });
  const next = rows.find((row) => row.status === 'upcoming');
  if (next) next.status = 'due';

  return {
    applicationId: application._id,
    applicationNumber: application.applicationNumber,
    applicationStatus: application.status,
    programName: program?.name || '',
    feeAmountPaise: application.feeAmountPaise,
    feeDueAt: application.feeDueAt || null,
    paidPaise,
    balancePaise,
    lastSemester: (application.yearOfStudy || 1) * 2,
    plan: plan ? { count: plan.count, installments: rows } : null,
    request: request ? toClient(request) : null,
    canRequest: application.status === APPLICATION_STATUS.APPROVED && !plan && !application.installmentRequestedAt
      && (!application.feeDueAt || application.feeDueAt > new Date()),
    limits: { min: INSTALLMENT_RULES.min, max: INSTALLMENT_RULES.max },
  };
}

/** Tell every Admission Admin: a notification in the portal, and the applicant's message by email. */
async function tellAdmissionOffice(application, request) {
  const student = application.student?.fullName || 'An applicant';
  const admins = await User.find({ role: ROLES.ADMISSION_ADMIN, status: USER_STATUS.ACTIVE }).select('email').lean();
  await notify(admins.map((a) => a._id), {
    title: 'Fee installment request',
    message: `${student} (${application.applicationNumber || 'application'}) asks to pay the admission fee of ${rupees(request.feeAmountPaise)} in ${request.installments} installments.`,
    category: 'payment', link: '/admission-admin/installments', entityType: 'installmentRequest', entityId: request._id,
  });
  const text = [
    request.message, '',
    '---',
    `From: ${student}${application.student?.email ? ` <${application.student.email}>` : ''}`,
    `Application: ${application.applicationNumber || '-'}`,
    `Admission fee: ${rupees(request.feeAmountPaise)}`,
    `Installments requested: ${request.installments}`,
    '', `Approve or reject it in the college portal: ${env.clientOrigin}/admission-admin/installments`,
  ].join('\n');
  // In the background, one by one: a slow mail server never holds up the applicant. sendEmail never throws.
  (async () => {
    for (const admin of admins) if (admin.email) await sendEmail({ to: admin.email, subject: request.subject, text });
  })().catch((err) => console.error('[installments] could not email the admission office:', err.message));
}

async function requestInstallments(req, { applicationId, installments, subject, message }) {
  const actor = getActor(req);
  const saved = await withTransaction(async ({ session }) => {
    const application = await Application.findById(applicationId).session(session || null);
    if (!application || !isInScope(req, application, OWNER)) throw new AppError('Application not found', 404);
    if (application.status !== APPLICATION_STATUS.APPROVED || !(application.feeAmountPaise > 0)) {
      throw new AppError('Installments can be requested only while your approved admission fee is unpaid', 409);
    }
    if (application.installmentPlan) throw new AppError('Your fee is already in installments', 409);
    if (application.feeDueAt && application.feeDueAt < new Date()) throw new AppError('The last date to pay the admission fee has passed. Contact the admission office.', 409);
    // Holds the 3-day payment deadline until the office decides. Only one click can win.
    const held = await Application.findOneAndUpdate(
      { _id: application._id, status: APPLICATION_STATUS.APPROVED, installmentPlan: null, installmentRequestedAt: null },
      { $set: { installmentRequestedAt: new Date() } },
      { new: true, session }
    );
    if (!held) throw new AppError('Your installment request is already waiting for the admission office', 409);
    const [request] = await InstallmentRequest.create(
      [{ applicationId: held._id, applicantUserId: actor.id, installments, feeAmountPaise: held.feeAmountPaise, subject, message }],
      { session }
    );
    await audit(req, {
      action: 'installmentRequested', entityType: 'application', entityId: held._id, details: { installments, requestId: String(request._id) },
    }, { session });
    return { application: held, request };
  });
  await tellAdmissionOffice(saved.application, saved.request);
  return toClient(saved.request);
}

function assertOffice(req) {
  if (req.permission?.scope !== 'all') throw new AppError('You do not have permission to do this', 403, undefined, 'FORBIDDEN');
}

async function listRequests(req, { status, page, limit }) {
  assertOffice(req);
  const filter = { ...scopeFilter(req, OWNER), ...(status ? { status } : {}) };
  const [rows, total, grouped] = await Promise.all([
    InstallmentRequest.find(filter).sort({ createdAt: -1, _id: -1 }).skip(skipOf({ page, limit })).limit(limit).lean(),
    InstallmentRequest.countDocuments(filter),
    InstallmentRequest.aggregate([{ $group: { _id: '$status', n: { $sum: 1 } } }]),
  ]);
  const applications = await Application.find({ _id: { $in: rows.map((r) => r.applicationId) } })
    .select('applicationNumber status programId yearOfStudy student.fullName student.email installmentPlan').lean();
  // A new applicant gets a roll number and an enrollment number only when the admission is confirmed; one who already
  // studies here (second or third year) has them from before.
  const [programs, students] = await Promise.all([
    Program.find({ _id: { $in: applications.map((a) => a.programId) } }).select('name code level').lean(),
    Student.find({ userId: { $in: rows.map((r) => r.applicantUserId) } }).select('userId rollNumber enrollmentNumber').lean(),
  ]);
  const studentOf = new Map(students.map((s) => [String(s.userId), s]));
  const appOf = new Map(applications.map((a) => [String(a._id), a]));
  const programOf = new Map(programs.map((p) => [String(p._id), p]));
  const counts = Object.fromEntries(Object.values(R).map((s) => [s, 0]));
  for (const g of grouped) counts[g._id] = g.n;
  return {
    rows: rows.map((r) => {
      const a = appOf.get(String(r.applicationId));
      const program = programOf.get(String(a?.programId));
      const student = studentOf.get(String(r.applicantUserId));
      const year = a?.yearOfStudy || 1;
      return {
        ...toClient(r),
        applicationNumber: a?.applicationNumber || '', applicationStatus: a?.status || '',
        studentName: a?.student?.fullName || '', email: a?.student?.email || '',
        program: program?.name || '',
        className: (program?.level === 'Undergraduate' && YEAR_LABELS.Undergraduate[year - 1]) || `Year ${year}`,
        rollNumber: student?.rollNumber || null, enrollmentNumber: student?.enrollmentNumber || null,
        registrationId: registrationIdOf(r.applicationId),
        paidPaise: r.status === R.APPROVED ? a?.installmentPlan?.paidPaise || 0 : 0,
      };
    }),
    total, page, limit, counts,
  };
}

async function decideRequest(req, id, { approve, note }) {
  assertOffice(req);
  const actor = getActor(req);
  const result = await withTransaction(async ({ session }) => {
    const request = await InstallmentRequest.findById(id).session(session || null);
    if (!request) throw new AppError('Installment request not found', 404);
    if (request.status !== R.REQUESTED) throw new AppError(`This request is already ${request.status}`, 409);

    const now = new Date();
    const plan = {
      count: request.installments, amountsPaise: splitInstallments(request.feeAmountPaise, request.installments),
      paidPaise: 0, requestId: request._id, approvedAt: now,
    };
    const application = await Application.findOneAndUpdate(
      { _id: request.applicationId, status: APPLICATION_STATUS.APPROVED, installmentPlan: null, feeAmountPaise: request.feeAmountPaise },
      { $set: { feeDueAt: newFeeDueAt(), ...(approve ? { installmentPlan: plan } : {}) }, $unset: { installmentRequestedAt: '' } },
      { new: true, session }
    );
    const status = application ? (approve ? R.APPROVED : R.REJECTED) : R.CLOSED;
    const decided = await InstallmentRequest.findOneAndUpdate(
      { _id: request._id, status: R.REQUESTED },
      { $set: { status, decidedByUserId: actor.id, decidedAt: now, ...(note ? { decisionNote: note } : {}) } },
      { new: true, session }
    );
    if (!decided) throw new AppError('This request was already decided', 409);
    await audit(req, {
      action: application ? (approve ? 'installmentApproved' : 'installmentRejected') : 'installmentRequestClosed',
      entityType: 'application', entityId: request.applicationId, details: { installments: request.installments, note: note || null },
    }, { session });
    return { application, request: decided };
  });

  const { application, request } = result;
  if (!application) throw new AppError('The fee was already paid or the application was cancelled, so this request was closed', 409);
  const amounts = splitInstallments(request.feeAmountPaise, request.installments);
  const lastSemester = (application.yearOfStudy || 1) * 2;
  await notifyApplicant(application, approve ? {
    title: 'Installment request approved',
    message: `You can pay your admission fee of ${rupees(request.feeAmountPaise)} in ${request.installments} installments: ${amounts.map(rupees).join(', ')}. `
      + `Pay the first installment within ${ADMISSION_RULES.feeDueDays} days to confirm your admission. The full fee must be paid before you can fill the Semester ${lastSemester} examination form.${note ? ` Note: ${note}` : ''}`,
    category: 'payment', link: PAY_PAGE,
  } : {
    title: 'Installment request not approved',
    message: `Your request to pay the admission fee in ${request.installments} installments was not approved. Reason: ${note} Please pay the full fee of ${rupees(request.feeAmountPaise)} within ${ADMISSION_RULES.feeDueDays} days.`,
    category: 'payment', link: PAY_PAGE,
  });
  return toClient(request);
}

/** The fee was paid in full, or the application cancelled: nothing is left to decide. Best effort, never throws. */
async function closeOpenRequest(applicationId) {
  if (mongoose.connection.readyState !== 1) return;
  try {
    await InstallmentRequest.updateOne({ applicationId, status: R.REQUESTED }, { $set: { status: R.CLOSED, decidedAt: new Date() } });
  } catch (err) {
    console.error('[installments] could not close the request:', err.message);
  }
}

export { myInstallments, requestInstallments, listRequests, decideRequest, closeOpenRequest };
