import mongoose from 'mongoose';
import AppError from '../utils/AppError.js';
import { decryptField, encryptField, isEncrypted } from '../utils/fieldCrypto.js';
import { yearOfSemester } from '../utils/academic.js';
import {
  EXAM_FORM_STATUS, EXAM_FORM_STATUS_VALUES, STUDENT_STATUS, PAYMENT_STATUS, PAYMENT_PURPOSE, SUBJECT_CATEGORIES, DEFAULT_DIVISION, RESULT_LINE_STATUS,
} from '../utils/constants.js';

const { Schema } = mongoose;
// Snapshot of the applicant's mobile. Stored encrypted; the getter exposes the original value to the API.
const encryptedMobile = {
  type: String,
  get: decryptField,
  set(value) {
    if (value === undefined || value === null || value === '') return value;
    if (isEncrypted(value)) return value;
    const text = String(value);
    if (!/^\d{10}$/.test(text)) throw new Error('Mobile number must be 10 digits');
    return encryptField(text);
  },
};

// A student's exam form. The details are filled in automatically from the admission record; the student only ticks
// the subjects they are appearing for, and then pays the fee.
//   draft -> (tick subjects, press Continue) -> pendingPayment -> (payment succeeds) -> submitted -> approved or rejected
const examFormSchema = new Schema(
  {
    examId: { type: Schema.Types.ObjectId, ref: 'Exam', required: true, index: true },
    studentId: { type: Schema.Types.ObjectId, ref: 'Student', required: true, index: true },
    // Human-readable number printed on the form and used on the hall ticket list. Assigned once when the form starts.
    formNumber: { type: String, trim: true },
    // Copied when the form is started, so a later change to the student record does not change a filed form.
    details: {
      enrollmentNumber: String, fullName: String, mobile: encryptedMobile, email: String,
      semester: Number, feesCategory: String, divisionType: String,
    },
    subjects: [
      new Schema(
        { subjectId: { type: Schema.Types.ObjectId, ref: 'Subject', required: true }, code: String, name: String, category: { type: String, enum: SUBJECT_CATEGORIES } },
        { _id: false }
      ),
    ],
    status: { type: String, enum: EXAM_FORM_STATUS_VALUES, default: EXAM_FORM_STATUS.DRAFT, index: true },
    // The fee, fixed when the student presses Continue (one flat fee per form).
    feeStructureId: { type: Schema.Types.ObjectId, ref: 'FeeStructure' },
    feeAmountPaise: { type: Number, min: 0, validate: { validator: Number.isInteger, message: 'Fee must be a whole number of paise' } },
    paymentId: { type: Schema.Types.ObjectId, ref: 'Payment' },
    submittedAt: Date,
    decidedByUserId: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    decidedAt: Date,
    decisionNote: { type: String, trim: true },
  },
  { timestamps: true, toObject: { getters: true }, toJSON: { getters: true } }
);

// One form per student per exam.
examFormSchema.index({ examId: 1, studentId: 1 }, { unique: true });
// A form number belongs to one form only. Forms created before numbering was added have none.
examFormSchema.index({ examId: 1, formNumber: 1 }, { unique: true, name: 'uniq_exam_form_number', partialFilterExpression: { formNumber: { $type: 'string' } } });

const EDITABLE = [EXAM_FORM_STATUS.DRAFT, EXAM_FORM_STATUS.PENDING_PAYMENT];

/** Next number for this exam, for example "EXF-000007". Counter.next is atomic, so two students never share one. */
examFormSchema.statics.nextFormNumber = async function nextFormNumber(exam, { session } = {}) {
  const Counter = this.db.model('Counter');
  const seq = await Counter.next(`examForm:${exam._id}`, { session });
  return Counter.format({ prefix: 'EXF', seq });
};

/**
 * Start (or continue) the student's form for an exam. Checks the exam is open and the student belongs to it.
 * If the student already has a form for this exam, that form is returned.
 */
examFormSchema.statics.start = async function start({ examId, studentId }, { session } = {}) {
  const db = this.db;
  const s = session || null;
  const exam = await db.model('Exam').findById(examId).session(s);
  if (!exam) throw new AppError('Exam not found', 404);
  if (!exam.isOpen()) throw new AppError('The exam form is not open', 409);
  const student = await db.model('Student').findById(studentId).session(s);
  if (!student) throw new AppError('Student not found', 404);
  if (student.status !== STUDENT_STATUS.ACTIVE) throw new AppError('Only an active student can fill the exam form', 409);
  if (!student.programId) throw new AppError('Your student record has no program assigned. Contact the college office.', 409);
  if (student.currentSemester == null) throw new AppError('Your current semester is not set. Contact the college office.', 409);
  if (String(student.programId) !== String(exam.programId) || Number(student.currentSemester) !== Number(exam.semester)) {
    throw new AppError('This exam is not for your class and semester', 409);
  }
  const existing = await this.findOne({ examId, studentId }).session(s);
  if (existing) return existing;

  const application = await db.model('Application').findById(student.applicationId).session(s);
  if (!application) throw new AppError('Admission record not found', 404);
  const a = application.student || {};
  const [form] = await this.create(
    [{
      examId, studentId, formNumber: await this.nextFormNumber(exam, { session }),
      details: {
        enrollmentNumber: student.enrollmentNumber, fullName: a.fullName, mobile: a.mobile, email: a.email,
        semester: exam.semester, feesCategory: application.feesCategory, divisionType: application.divisionType,
      },
    }],
    { session }
  );
  return form;
};

/**
 * Subjects the student may tick for this exam:
 * - active subjects of the student's own program for the exam/current semester, and
 * - backlog subjects (failed, published result lines) from earlier semesters of the same program.
 * A subject is returned once, with isBacklog for the UI.
 */
examFormSchema.methods.offeredSubjects = async function offeredSubjects({ session } = {}) {
  const s = session || null;
  const db = this.constructor.db;
  const exam = await db.model('Exam').findById(this.examId).session(s);
  if (!exam) throw new AppError('Exam not found', 404);
  const student = await db.model('Student').findById(this.studentId).session(s);
  if (!student) throw new AppError('Student not found', 404);
  if (!student.programId) throw new AppError('Your student record has no program assigned. Contact the college office.', 409);
  if (student.currentSemester == null) throw new AppError('Your current semester is not set. Contact the college office.', 409);
  if (String(student.programId) !== String(exam.programId) || Number(student.currentSemester) !== Number(exam.semester)) {
    throw new AppError('This exam is not for your class and semester', 409);
  }

  const runQuery = async (query) => {
    // Support both real Mongoose queries and lightweight test doubles ({ session: async () => value }).
    if (query && typeof query.session === 'function' && typeof query.sort !== 'function') return query.session(s);
    let q = query;
    if (s && q && typeof q.session === 'function') q = q.session(s);
    if (q && typeof q.sort === 'function') q = q.sort({ code: 1 });
    if (q && typeof q.lean === 'function') q = q.lean();
    return q;
  };

  const regular = await runQuery(db.model('Subject').find({
    programId: student.programId,
    semester: exam.semester,
    isActive: true,
  }));

  // Backlog = failed subject in any published result for this student (same program's subject).
  let results = [];
  try {
    const rq = db.model('Result').find({ studentId: student._id, isPublished: true }).select('lines');
    if (rq && typeof rq.session === 'function' && typeof rq.lean !== 'function') results = await rq.session(s);
    else {
      let q = rq;
      if (s && q && typeof q.session === 'function') q = q.session(s);
      if (q && typeof q.lean === 'function') q = q.lean();
      results = await q;
    }
  } catch {
    results = [];
  }
  const backlogIds = [...new Set((results || []).flatMap((r) => (r.lines || [])
    .filter((l) => l && l.status === RESULT_LINE_STATUS.FAIL && l.subjectId)
    .map((l) => String(l.subjectId))))];
  const backlog = backlogIds.length
    ? await runQuery(db.model('Subject').find({ _id: { $in: backlogIds }, programId: student.programId, isActive: true }))
    : [];

  const byId = new Map();
  for (const sub of regular) byId.set(String(sub._id), { ...sub, isBacklog: false });
  for (const sub of backlog) {
    const key = String(sub._id);
    if (!byId.has(key)) byId.set(key, { ...sub, isBacklog: true });
  }
  return [...byId.values()];
};

/** Tick the subjects the student is appearing for (replaces any earlier choice). */
examFormSchema.methods.selectSubjects = async function selectSubjects(subjectIds, { session } = {}) {
  if (!EDITABLE.includes(this.status)) throw new AppError(`A ${this.status} exam form cannot be changed`, 409);
  const exam = await this.constructor.db.model('Exam').findById(this.examId).session(session || null);
  if (!exam) throw new AppError('Exam not found', 404);
  if (!exam.isOpen()) throw new AppError('The exam form window is closed. Contact the examination office.', 409);
  const wanted = [...new Set((subjectIds || []).map(String))];
  if (!wanted.length) throw new AppError('Tick at least one subject', 400);
  const offered = await this.offeredSubjects({ session });
  const byId = new Map(offered.map((x) => [String(x._id), x]));
  const notAllowed = wanted.filter((w) => !byId.has(w));
  if (notAllowed.length) throw new AppError('Some selected subjects are not offered for your current semester/program or eligible backlog.', 400, notAllowed.map((w) => ({ field: 'subjects', message: `${w} is not offered` })));
  this.subjects = wanted.map((w) => {
    const s = byId.get(w);
    return { subjectId: s._id, code: s.code, name: s.name, category: s.category };
  });
  return this.save({ session });
};

/**
 * Press Continue: fix the fee and move to payment. With a fee of zero (for example a free category) the form is
 * submitted straight away. The Backend then creates a Payment (purpose "exam", examFormId = this form, amount = feeAmountPaise).
 */
examFormSchema.methods.continueToPayment = async function continueToPayment({ session } = {}) {
  if (!EDITABLE.includes(this.status)) throw new AppError(`A ${this.status} exam form cannot be changed`, 409);
  const db = this.constructor.db;
  const s = session || null;
  const exam = await db.model('Exam').findById(this.examId).session(s);
  if (!exam.isOpen()) throw new AppError('The exam form is not open', 409);
  if (!this.subjects.length) throw new AppError('Tick at least one subject first', 400);
  const fee = await db.model('FeeStructure').findOne({
    purpose: PAYMENT_PURPOSE.EXAM, academicYearId: exam.academicYearId, programId: exam.programId,
    yearOfStudy: yearOfSemester(exam.semester), divisionType: this.details.divisionType || DEFAULT_DIVISION,
    feesCategory: this.details.feesCategory, isActive: true,
  }).session(s);
  if (!fee) throw new AppError('No exam fee is set for your class and fees category', 409);
  this.feeStructureId = fee._id;
  this.feeAmountPaise = fee.amountPaise;
  if (fee.amountPaise === 0) {
    this.status = EXAM_FORM_STATUS.SUBMITTED;
    this.submittedAt = new Date();
  } else {
    this.status = EXAM_FORM_STATUS.PENDING_PAYMENT;
  }
  return this.save({ session });
};

/** The fee was paid: check the payment really is this form's exam fee, then submit the form. Safe to call twice. */
examFormSchema.methods.markPaid = async function markPaid(paymentId, { session } = {}) {
  if (this.paymentId && String(this.paymentId) === String(paymentId) && this.status !== EXAM_FORM_STATUS.PENDING_PAYMENT) return this;
  if (this.status !== EXAM_FORM_STATUS.PENDING_PAYMENT) throw new AppError(`A ${this.status} exam form is not waiting for payment`, 409);
  const payment = await this.constructor.db.model('Payment').findById(paymentId).session(session || null);
  if (!payment) throw new AppError('Payment not found', 404);
  if (payment.status !== PAYMENT_STATUS.PAID) throw new AppError('The payment is not completed', 409);
  if (payment.purpose !== PAYMENT_PURPOSE.EXAM || String(payment.examFormId) !== String(this._id) || payment.amountPaise !== this.feeAmountPaise) {
    throw new AppError('This payment does not belong to this exam form', 409);
  }
  const updated = await this.constructor.findOneAndUpdate(
    { _id: this._id, status: EXAM_FORM_STATUS.PENDING_PAYMENT },
    { $set: { status: EXAM_FORM_STATUS.SUBMITTED, paymentId, submittedAt: new Date() } },
    { new: true, session }
  );
  return updated || this.constructor.findById(this._id).session(session || null);
};

/** Examination Admin approves or rejects a submitted form. A rejection needs a reason. */
examFormSchema.statics.decide = async function decide(id, { approve, decidedByUserId, note }, { session } = {}) {
  if (!approve && !note) throw new AppError('Say why the exam form was rejected', 400);
  const decided = await this.findOneAndUpdate(
    { _id: id, status: EXAM_FORM_STATUS.SUBMITTED },
    { $set: { status: approve ? EXAM_FORM_STATUS.APPROVED : EXAM_FORM_STATUS.REJECTED, decidedByUserId, decidedAt: new Date(), decisionNote: note } },
    { new: true, session }
  );
  if (decided) return decided;
  const current = await this.findById(id).session(session || null);
  if (!current) throw new AppError('Exam form not found', 404);
  throw new AppError(`A ${current.status} exam form cannot be decided`, 409);
};

export default mongoose.model('ExamForm', examFormSchema);

