import mongoose from 'mongoose';
import AppError from '../utils/AppError.js';
import { examFeeBlock } from '../utils/installments.js';
import './Result.js'; // offeredFor reads the student's published results
import { decryptField, encryptField, isEncrypted } from '../utils/fieldCrypto.js';
import { yearOfSemester } from '../utils/academic.js';
import {
  EXAM_STATUS, EXAM_FORM_STATUS, EXAM_FORM_STATUS_VALUES, STUDENT_STATUS, ENROLLMENT_STATUS, PAYMENT_STATUS, PAYMENT_PURPOSE, SUBJECT_CATEGORIES, DEFAULT_DIVISION,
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
// the subjects they are appearing for. The Examination Admin approves the form first; only then the student pays.
//   draft -> (tick subjects, press Continue) -> submitted -> (Examination Admin approves) -> pendingPayment
//     -> (payment succeeds, while the form window is open) -> approved (complete: gets a hall ticket)
//   A zero fee form is approved straight away. submitted -> (rejected, with a reason) -> rejected
//     -> (correct the subjects, press Continue while the form window is open) -> submitted again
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
        {
          subjectId: { type: Schema.Types.ObjectId, ref: 'Subject', required: true }, code: String, name: String, category: { type: String, enum: SUBJECT_CATEGORIES },
          semester: Number, // the semester the subject belongs to; earlier than the exam's for a backlog paper
          isBacklog: { type: Boolean, default: false },
        },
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

const EDITABLE = [EXAM_FORM_STATUS.DRAFT, EXAM_FORM_STATUS.REJECTED];

/**
 * A form can be changed while it is a draft, or rejected (to correct it while the exam is open). Once submitted it is
 * with the exam office; once approved (waiting for payment) the approved subjects are fixed.
 */
async function assertEditable(form, session) {
  if (!EDITABLE.includes(form.status)) throw new AppError(`A ${form.status} exam form cannot be changed`, 409);
  if (form.status !== EXAM_FORM_STATUS.REJECTED) return null;
  const exam = await form.constructor.db.model('Exam').findById(form.examId).session(session || null);
  if (!exam || !exam.isOpen()) throw new AppError('The exam form is closed, so a rejected form can no longer be corrected', 409);
  return exam;
}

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
  const rightSemester = exam.isBacklog
    ? Number(exam.semester) <= Number(student.currentSemester)
    : Number(exam.semester) === Number(student.currentSemester);
  if (String(student.programId) !== String(exam.programId) || !rightSemester) {
    throw new AppError('This exam is not for your class and semester', 409);
  }
  const existing = await this.findOne({ examId, studentId }).session(s);
  if (existing) return existing;
  if (exam.isBacklog && !(await this.offeredFor({ exam, student }, { session })).length) {
    throw new AppError('You have no backlog paper to write in this exam', 409, undefined, 'NO_BACKLOG_PAPER');
  }

  const application = await db.model('Application').findById(student.applicationId).session(s);
  if (!application) throw new AppError('Admission record not found', 404);
  const feeBlock = examFeeBlock(application, exam.semester);
  if (feeBlock) throw new AppError(feeBlock, 409, undefined, 'ADMISSION_FEE_PENDING');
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
 * The subjects a student may tick on the exam form of their class (program) and semester: the subjects they are
 * enrolled in for that semester. A student with no enrolment for that semester (for example their semester was set
 * by hand instead of through Promote) is offered the class's active subjects of that semester, the same subjects
 * Promote would have enrolled them in. Shown before the form is started, so the student can see what they tick.
 */
examFormSchema.statics.subjectsFor = async function subjectsFor({ studentId, programId, semester }, { session } = {}) {
  const db = this.db;
  const s = session || null;
  const byCode = (list) => [...list].sort((x, y) => String(x.code).localeCompare(String(y.code), 'en', { numeric: true }));
  const rows = await db.model('Enrollment').find({ studentId, semester, status: ENROLLMENT_STATUS.ENROLLED }).session(s);
  const Subject = db.model('Subject');
  const enrolled = rows.length
    ? await Subject.find({ _id: { $in: rows.map((r) => r.subjectId) }, programId, semester }).session(s)
    : [];
  if (enrolled.length) return byCode(enrolled);
  return byCode(await Subject.find({ programId, semester, isActive: true }).session(s));
};

/**
 * The papers these students are already registered to write: on a form sent to the exam office (not rejected) whose
 * result is not published yet. An approved form left unpaid after its exam form closed no longer counts.
 * Returns a Map: student id -> Set of subject ids.
 */
examFormSchema.statics.registeredPapers = async function registeredPapers(studentIds, { exceptExamId, session } = {}) {
  const db = this.db;
  const s = session || null;
  const forms = await this.find({
    studentId: { $in: studentIds },
    status: { $in: [EXAM_FORM_STATUS.SUBMITTED, EXAM_FORM_STATUS.PENDING_PAYMENT, EXAM_FORM_STATUS.APPROVED] },
    ...(exceptExamId ? { examId: { $ne: exceptExamId } } : {}),
  }).select('examId studentId status subjects.subjectId').session(s).lean();
  if (!forms.length) return new Map();
  const examIds = [...new Set(forms.map((f) => String(f.examId)))];
  const [published, exams] = await Promise.all([
    db.model('Result').find({ examId: { $in: examIds }, studentId: { $in: studentIds }, isPublished: true }).select('examId studentId').session(s).lean(),
    db.model('Exam').find({ _id: { $in: examIds } }).select('status formOpensAt formClosesAt').session(s),
  ]);
  const finished = new Set(published.map((r) => `${r.examId}:${r.studentId}`));
  const open = new Set(exams.filter((e) => e.isOpen()).map((e) => String(e._id)));
  const papers = new Map();
  for (const form of forms) {
    if (finished.has(`${form.examId}:${form.studentId}`)) continue;
    if (form.status === EXAM_FORM_STATUS.PENDING_PAYMENT && !open.has(String(form.examId))) continue;
    const key = String(form.studentId);
    if (!papers.has(key)) papers.set(key, new Set());
    form.subjects.forEach((x) => papers.get(key).add(String(x.subjectId)));
  }
  return papers;
};

/**
 * Everything a student may tick for an exam.
 *  - A backlog exam: its papers that the student still has to clear, and nothing else.
 *  - A class's own exam: the regular subjects (subjectsFor), then the papers of earlier semesters still to clear
 *    (Result.backlogFor) on the same form; except papers with a backlog exam open for forms now, which are filled there
 *    (unless this exam's own timetable has them too).
 * A backlog paper already registered on another form is not offered twice.
 */
examFormSchema.statics.offeredFor = async function offeredFor({ exam, student }, { session } = {}) {
  const { programId, semester } = exam;
  const studentId = student._id;
  const Exam = this.db.model('Exam');
  const regular = exam.isBacklog ? [] : await this.subjectsFor({ studentId, programId, semester }, { session });
  const beforeSemester = exam.isBacklog ? student.currentSemester + 1 : semester;
  let backlog = await this.db.model('Result').backlogFor({ studentId, programId, beforeSemester }, { session });
  if (backlog.length) {
    const own = new Set((exam.schedule || []).map((item) => String(item.subjectId)));
    const elsewhere = (await this.registeredPapers([studentId], { exceptExamId: exam._id, session })).get(String(studentId)) || new Set();
    let inBacklogExam = new Set();
    if (!exam.isBacklog) {
      const open = (await Exam.find({ programId, isBacklog: true, status: EXAM_STATUS.OPEN }).session(session || null)).filter((e) => e.isOpen());
      inBacklogExam = new Set(open.flatMap((e) => e.schedule.map((item) => String(item.subjectId))));
    }
    backlog = backlog.filter(({ _id }) => {
      const id = String(_id);
      if (elsewhere.has(id)) return false;
      return exam.isBacklog ? own.has(id) : own.has(id) || !inBacklogExam.has(id);
    });
  }
  const row = (subject, isBacklog) => ({
    _id: subject._id, code: subject.code, name: subject.name, category: subject.category, credits: subject.credits,
    semester: subject.semester, isBacklog,
  });
  return [...regular.map((x) => row(x, false)), ...backlog.map((x) => row(x, true))];
};

/** The subjects the student may tick on this form (see offeredFor). */
examFormSchema.methods.offeredSubjects = async function offeredSubjects({ session } = {}) {
  const s = session || null;
  const db = this.constructor.db;
  const [exam, student] = await Promise.all([
    db.model('Exam').findById(this.examId).session(s),
    db.model('Student').findById(this.studentId).session(s),
  ]);
  if (!exam || !student) return [];
  return this.constructor.offeredFor({ exam, student }, { session });
};

/** Tick the subjects the student is appearing for (replaces any earlier choice). */
examFormSchema.methods.selectSubjects = async function selectSubjects(subjectIds, { session } = {}) {
  await assertEditable(this, session);
  const wanted = [...new Set((subjectIds || []).map(String))];
  if (!wanted.length) throw new AppError('Tick at least one subject', 400);
  const offered = await this.offeredSubjects({ session });
  const byId = new Map(offered.map((x) => [String(x._id), x]));
  const notAllowed = wanted.filter((w) => !byId.has(w));
  if (notAllowed.length) throw new AppError('Some selected subjects are not offered for your current semester/program or eligible backlog.', 400, notAllowed.map((w) => ({ field: 'subjects', message: `${w} is not offered` })));
  this.subjects = wanted.map((w) => {
    const { _id, code, name, category, semester, isBacklog } = byId.get(w);
    return { subjectId: _id, code, name, category, semester, isBacklog };
  });
  return this.save({ session });
};

/**
 * Press Continue: fix the fee and submit the form to the Examination Admin for approval. Nothing is paid yet: the
 * student pays only after the form is approved (see decide), while the exam form is still open.
 * Flow: draft -> submitted -> (approved) pendingPayment -> (paid) approved; or submitted -> rejected -> corrected -> submitted.
 */
examFormSchema.methods.continueToPayment = async function continueToPayment({ session } = {}) {
  await assertEditable(this, session);
  const db = this.constructor.db;
  const s = session || null;
  const exam = await db.model('Exam').findById(this.examId).session(s);
  if (!exam.isOpen()) throw new AppError('The exam form is not open', 409);
  if (!this.subjects.length) throw new AppError('Tick at least one subject first', 400);
  if (this.status === EXAM_FORM_STATUS.REJECTED) {
    // Corrected after a rejection: the earlier decision no longer applies; the exam office decides again.
    this.decidedByUserId = null;
    this.decidedAt = undefined;
    this.decisionNote = undefined;
    if (this.paymentId) {
      // The fee was already paid for this form (a form rejected under the old pay-first order): send it back to the
      // exam office without fixing the fee again.
      this.status = EXAM_FORM_STATUS.SUBMITTED;
      this.submittedAt = new Date();
      return this.save({ session });
    }
  }
  const fee = await db.model('FeeStructure').findOne({
    purpose: PAYMENT_PURPOSE.EXAM, academicYearId: exam.academicYearId, programId: exam.programId,
    yearOfStudy: yearOfSemester(exam.semester), divisionType: this.details.divisionType || DEFAULT_DIVISION,
    feesCategory: this.details.feesCategory, isActive: true,
  }).session(s);
  if (!fee) throw new AppError('No exam fee is set for your class and fees category', 409);
  this.feeStructureId = fee._id;
  this.feeAmountPaise = fee.amountPaise;
  this.status = EXAM_FORM_STATUS.SUBMITTED;
  this.submittedAt = new Date();
  return this.save({ session });
};

/** The fee of an approved form was paid: check the payment really is this form's exam fee, then complete the form. Safe to call twice. */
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
    { $set: { status: EXAM_FORM_STATUS.APPROVED, paymentId } },
    { new: true, session }
  );
  return updated || this.constructor.findById(this._id).session(session || null);
};

/**
 * Examination Admin approves or rejects a submitted form. A rejection needs a reason. An approved form with a fee
 * still to pay waits for payment (pendingPayment); with nothing to pay (a zero fee, or a fee already paid under the
 * old pay-first order) it is approved straight away. Only an approved, paid form gets a hall ticket.
 */
examFormSchema.statics.decide = async function decide(id, { approve, decidedByUserId, note }, { session } = {}) {
  if (!approve && !note) throw new AppError('Say why the exam form was rejected', 400);
  const current = await this.findById(id).session(session || null);
  if (!current) throw new AppError('Exam form not found', 404);
  if (current.status !== EXAM_FORM_STATUS.SUBMITTED) throw new AppError(`A ${current.status} exam form cannot be decided`, 409);
  const feeDue = current.feeAmountPaise > 0 && !current.paymentId;
  const status = !approve ? EXAM_FORM_STATUS.REJECTED : feeDue ? EXAM_FORM_STATUS.PENDING_PAYMENT : EXAM_FORM_STATUS.APPROVED;
  const decided = await this.findOneAndUpdate(
    { _id: id, status: EXAM_FORM_STATUS.SUBMITTED },
    { $set: { status, decidedByUserId, decidedAt: new Date(), decisionNote: note } },
    { new: true, session }
  );
  // Decided by someone else between the read and the update.
  if (!decided) throw new AppError('This exam form was just decided by someone else. Reload and check it.', 409);
  return decided;
};

export default mongoose.model('ExamForm', examFormSchema);
