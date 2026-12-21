import AppError from '../../utils/AppError.js';
import Application from '../../models/Application.js';
import Exam from '../../models/Exam.js';
import ExamForm from '../../models/ExamForm.js';
import Program from '../../models/Program.js';
import AcademicYear from '../../models/AcademicYear.js';
import Subject from '../../models/Subject.js';
import { getActor } from '../../middleware/requirePermission.js';
import { isInScope } from '../../utils/scope.js';
import { isProgramInSection, programLevelFilter } from '../../utils/sectionScope.js';

// The program's department is in the caller's scope, and (U.G. / P.G. HOD) its level is in their section.
const programInScope = async (req, program) => isInScope(req, { departmentId: program.departmentId }) && isProgramInSection(req, program);
import { auditSafe } from '../../services/auditService.js';
import { EXAM_FORM_STATUS, EXAM_STATUS } from '../../utils/constants.js';
import { both, clean, isStudent, skipOf, studentOfActor } from '../academics/academics.helpers.js';
import { checkEligibility } from './eligibility.js';
import { examFeeBlock } from '../../utils/installments.js';
import { notify } from '../../services/notificationService.js';
import { announceExam, examNoticeKind } from '../../services/examNotices.js';
import Student from '../../models/Student.js';
import Result from '../../models/Result.js';
import { openBacklogs } from './backlog.service.js';

async function programOrThrow(programId) {
  const program = await Program.findById(programId);
  if (!program) throw new AppError('Program not found', 404);
  return program;
}

async function assertExamScope(req, exam) {
  const program = await Program.findById(exam.programId);
  if (!program || !(await programInScope(req, program))) throw new AppError('Exam not found', 404);
}

async function examScopeFilter(req) {
  if (req.permission?.scope === 'all') return {};
  if (req.permission?.scope === 'department' && getActor(req).departmentId) {
    const programs = await Program.find({ departmentId: getActor(req).departmentId, ...programLevelFilter(req) }).select('_id').lean();
    return { programId: { $in: programs.map((program) => program._id) } };
  }
  return { _id: { $in: [] } };
}

async function programScopeFilter(req) {
  if (req.permission?.scope === 'all') return {};
  if (req.permission?.scope === 'department' && getActor(req).departmentId) {
    return { departmentId: getActor(req).departmentId, ...programLevelFilter(req) };
  }
  return { _id: { $in: [] } };
}

async function referenceData(req, query) {
  const programs = await Program.find(await programScopeFilter(req))
    .select('name code level departmentId')
    .sort({ name: 1 })
    .lean();
  const allowedProgramIds = programs.map((program) => program._id);
  const subjects = await Subject.find(both(
    // includeEarlier: also the subjects of earlier semesters, which students with a backlog write in this exam.
    clean({ programId: query.programId, semester: query.includeEarlier && query.semester ? { $lte: query.semester } : query.semester }),
    { programId: { $in: allowedProgramIds } },
  ))
    .select('code name programId semester credits category maxInternal maxExternal isActive')
    .sort({ code: 1 })
    .lean();
  const academicYears = await AcademicYear.find()
    .select('label status startDate endDate')
    .sort({ startDate: -1 })
    .lean();
  return { academicYears, programs, subjects };
}

/**
 * The exam period (first and last day of papers): both days or neither, the end not before the start, and every paper
 * of the timetable inside it. Checked before saving so the Examination Admin sees a clear reason.
 */
function assertExamPeriod(exam) {
  const day = (value) => (value ? new Date(value).toISOString().slice(0, 10) : null);
  const shown = (value) => new Date(value).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
  const starts = day(exam.examStartsAt);
  const ends = day(exam.examEndsAt);
  if (!starts && !ends) return;
  if (!starts || !ends) throw new AppError('Give both the exam start date and the end date', 400, undefined, 'EXAM_PERIOD_INVALID');
  if (ends < starts) throw new AppError('The exam end date cannot be before the start date', 400, undefined, 'EXAM_PERIOD_INVALID');
  const outside = (exam.schedule || []).filter((item) => {
    const paper = day(item.date);
    return paper && (paper < starts || paper > ends);
  });
  if (outside.length) {
    throw new AppError(
      `Every paper must be between ${shown(exam.examStartsAt)} and ${shown(exam.examEndsAt)}. `
        + `${outside.length} paper(s) fall outside: ${outside.map((item) => shown(item.date)).join(', ')}.`,
      400,
      undefined,
      'EXAM_PERIOD_INVALID',
    );
  }
}

// Papers of the exam's own semester, or of an earlier one for students clearing a backlog; never another program or a later semester.
async function assertScheduleSubjects(programId, semester, schedule) {
  if (!schedule || schedule.length === 0) return;
  const ids = schedule.map((item) => String(item.subjectId));
  const subjects = await Subject.find({ _id: { $in: ids }, programId, semester: { $lte: semester } }).select('_id').lean();
  if (subjects.length !== new Set(ids).size) {
    throw new AppError('Every scheduled subject must belong to this program and to this or an earlier semester', 400, undefined, 'SCHEDULE_SUBJECT_INVALID');
  }
}

/**
 * The papers of a backlog exam: subjects of exactly its program and semester. A paper being added must have at least
 * one student who still has to clear it; papers already on the timetable stay, even once everyone has cleared them.
 */
async function assertBacklogPapers(exam, schedule, already = []) {
  const ids = schedule.map((item) => String(item.subjectId));
  const subjects = await Subject.find({ _id: { $in: ids }, programId: exam.programId, semester: exam.semester }).select('_id code').lean();
  if (subjects.length !== new Set(ids).size) {
    throw new AppError('Every paper of a backlog exam must be a subject of its course and semester', 400, undefined, 'SCHEDULE_SUBJECT_INVALID');
  }
  const kept = new Set(already.map((item) => String(item.subjectId)));
  const added = subjects.filter((subject) => !kept.has(String(subject._id)));
  if (!added.length) return;
  const needed = new Set((await openBacklogs({ subjectIds: added.map((subject) => subject._id) })).map((row) => String(row.subjectId)));
  const without = added.filter((subject) => !needed.has(String(subject._id)));
  if (without.length) {
    throw new AppError(`No student has a backlog in: ${without.map((subject) => subject.code).join(', ')}`, 400, undefined, 'NO_BACKLOG_STUDENTS');
  }
}

async function createExam(req, body) {
  const [year, program] = await Promise.all([
    AcademicYear.findById(body.academicYearId),
    programOrThrow(body.programId),
  ]);
  if (!year) throw new AppError('Academic year not found', 404);
  if (!(await programInScope(req, program))) throw new AppError('This program belongs to another department', 403);
  if (body.isBacklog) {
    if (!body.schedule?.length) throw new AppError('Choose at least one backlog paper', 400, undefined, 'BACKLOG_PAPERS_MISSING');
    await assertBacklogPapers(body, body.schedule);
  } else {
    await assertScheduleSubjects(body.programId, body.semester, body.schedule);
  }
  assertExamPeriod(body);

  const exam = await Exam.create(body);
  await auditSafe(req, {
    action: 'examCreated',
    entityType: 'exam',
    entityId: exam._id,
    details: { academicYearId: body.academicYearId, programId: body.programId, semester: body.semester, ...(body.isBacklog ? { isBacklog: true } : {}) },
  });
  return exam;
}

async function listExams(req, query) {
  const filter = both(
    clean({
      academicYearId: query.academicYearId,
      programId: query.programId,
      semester: query.semester,
      status: query.status,
      isBacklog: query.isBacklog === false ? { $ne: true } : query.isBacklog, // older exams have no isBacklog field
    }),
    await examScopeFilter(req)
  );
  const [rows, total] = await Promise.all([
    Exam.find(filter).sort({ formOpensAt: -1 }).skip(skipOf(query)).limit(query.limit).lean(),
    Exam.countDocuments(filter),
  ]);
  return { rows, total, page: query.page, limit: query.limit };
}

async function getExam(req, id) {
  const exam = await Exam.findById(id);
  if (!exam) throw new AppError('Exam not found', 404);
  await assertExamScope(req, exam);
  return exam;
}

async function updateExam(req, id, body) {
  const exam = await getExam(req, id);
  if (exam.isBacklog) {
    if ((body.programId && body.programId !== String(exam.programId)) || (body.semester && body.semester !== exam.semester)) {
      throw new AppError('The course and semester of a backlog exam cannot be changed. Add a new one instead.', 409, undefined, 'BACKLOG_CLASS_FIXED');
    }
    if (body.schedule) await assertBacklogPapers(exam, body.schedule, exam.schedule);
  } else if (body.schedule) await assertScheduleSubjects(body.programId || exam.programId, body.semester || exam.semester, body.schedule);
  const before = {
    status: exam.status, programId: exam.programId, semester: exam.semester, formOpensAt: exam.formOpensAt, formClosesAt: exam.formClosesAt,
  };
  Object.assign(exam, body);
  assertExamPeriod(exam);
  await exam.save();
  const notice = examNoticeKind(before, exam);
  // Bell notice now; emails go out in the background (services/examNotices.js).
  const studentsNotified = notice ? (await announceExam(exam, notice)).notified : 0;
  await auditSafe(req, {
    action: 'examUpdated',
    entityType: 'exam',
    entityId: exam._id,
    details: { changed: Object.keys(body), ...(notice ? { studentNotice: notice, studentsNotified } : {}) },
  });
  return exam;
}

// The exams of the student's own class: those of their current semester, and backlog exams of semesters up to it.
const examsOfStudent = (student) => ({
  programId: student.programId,
  $or: [
    { isBacklog: { $ne: true }, semester: student.currentSemester },
    { isBacklog: true, semester: { $lte: student.currentSemester } },
  ],
});

/**
 * Adds to each exam its form (or null) and the subjects the student may tick. Backlog exams are kept only while they
 * concern this student: a paper to clear in them, or a form whose result is not published yet.
 */
async function withStudentForms(student, exams, formFields) {
  const examIds = exams.map((exam) => exam._id);
  const [forms, finished] = await Promise.all([
    ExamForm.find({ studentId: student._id, examId: { $in: examIds } }).select(formFields).lean(),
    Result.find({ studentId: student._id, examId: { $in: examIds }, isPublished: true }).distinct('examId'),
  ]);
  const byExam = new Map(forms.map((form) => [String(form.examId), form]));
  const done = new Set(finished.map(String));
  const rows = [];
  for (const exam of exams) {
    if (exam.isBacklog && done.has(String(exam._id))) continue;
    const form = byExam.get(String(exam._id)) || null;
    const offered = await ExamForm.offeredFor({ exam, student });
    if (exam.isBacklog && !form && !offered.length) continue;
    rows.push({ exam, form, offered });
  }
  return rows;
}

async function availableExams(req) {
  const student = await studentOfActor(req);
  const now = new Date();
  const exams = await Exam.find({
    ...examsOfStudent(student),
    status: EXAM_STATUS.OPEN,
    formOpensAt: { $lte: now },
    formClosesAt: { $gte: now },
  }).sort({ formClosesAt: 1 }).lean();
  const rows = await withStudentForms(student, exams, 'examId status feeAmountPaise submittedAt');
  return rows.map(({ exam, form }) => ({ ...exam, form }));
}

// Every published exam of the student's own class (and the backlog exams they have a paper in), each marked eligible or not, with the reasons.
async function examEligibility(req) {
  const student = await studentOfActor(req);
  const now = new Date();
  const exams = await Exam.find({ ...examsOfStudent(student), status: { $ne: EXAM_STATUS.DRAFT } }).sort({ formClosesAt: -1 }).lean();
  // offered: the subjects the student ticks on the form, shown before the form is started.
  const rows = await withStudentForms(student, exams, 'examId status');
  const application = rows.length
    ? await Application.findById(student.applicationId).select('feeAmountPaise installmentPlan yearOfStudy').lean()
    : null;

  return {
    student: {
      enrollmentNumber: student.enrollmentNumber,
      currentSemester: student.currentSemester,
      status: student.status,
    },
    exams: rows.map(({ exam, form, offered }) => ({
      _id: exam._id,
      name: exam.name,
      semester: exam.semester,
      isBacklog: Boolean(exam.isBacklog),
      status: exam.status,
      formOpensAt: exam.formOpensAt,
      formClosesAt: exam.formClosesAt,
      schedule: exam.schedule || [], // paper dates/rooms, shown on the student's examination pages
      ...checkEligibility(student, exam, now, form ? null : examFeeBlock(application, exam.semester)),
      offered,
      form,
    })),
  };
}

async function startForm(req, examId) {
  const student = await studentOfActor(req);
  const form = await ExamForm.start({ examId, studentId: student._id });
  const offered = await form.offeredSubjects();
  await auditSafe(req, {
    action: 'examFormStarted',
    entityType: 'examForm',
    entityId: form._id,
    details: { examId, studentId: student._id },
  });
  return { ...form.toObject(), offered };
}

async function loadForm(req, id) {
  const form = await ExamForm.findById(id);
  if (!form) throw new AppError('Exam form not found', 404);

  if (req.permission?.scope === 'all') return form;
  if (isStudent(req)) {
    const student = await studentOfActor(req);
    if (String(form.studentId) === String(student._id)) return form;
  } else {
    const exam = await Exam.findById(form.examId);
    const program = exam && (await Program.findById(exam.programId));
    if (program && (await programInScope(req, program))) return form;
  }
  throw new AppError('Exam form not found', 404);
}

async function getForm(req, id) {
  const form = await loadForm(req, id);
  return { ...form.toObject(), offered: await form.offeredSubjects() };
}

async function listForms(req, query) {
  let scope = {};
  if (req.permission?.scope !== 'all') {
    if (isStudent(req)) {
      const student = await studentOfActor(req);
      scope = { studentId: student._id };
    } else {
      const exams = await Exam.find(await examScopeFilter(req)).select('_id').lean();
      scope = { examId: { $in: exams.map((exam) => exam._id) } };
    }
  }

  const filter = both(
    clean({ examId: query.examId, studentId: query.studentId, status: query.status }),
    scope
  );
  const [rows, total] = await Promise.all([
    ExamForm.find(filter)
      .sort({ createdAt: -1 })
      .skip(skipOf(query))
      .limit(query.limit)
      .select('examId studentId details subjects status feeAmountPaise submittedAt decidedAt decisionNote')
      .lean(),
    ExamForm.countDocuments(filter),
  ]);
  return { rows, total, page: query.page, limit: query.limit };
}

async function selectSubjects(req, id, subjectIds) {
  const form = await loadForm(req, id);
  const updated = await form.selectSubjects(subjectIds);
  await auditSafe(req, {
    action: 'examFormSubjectsSelected',
    entityType: 'examForm',
    entityId: updated._id,
    details: { subjects: updated.subjects.length },
  });
  return { ...updated.toObject(), offered: await updated.offeredSubjects() };
}

async function continueForm(req, id) {
  const form = await loadForm(req, id);
  const previousStatus = form.status;
  const rejectedFor = form.decisionNote;
  const updated = await form.continueToPayment();
  await auditSafe(req, {
    // A corrected rejected form is recorded as a resubmission, with the reason it was rejected.
    action: previousStatus === EXAM_FORM_STATUS.REJECTED ? 'examFormResubmitted' : 'examFormContinued',
    entityType: 'examForm',
    entityId: updated._id,
    details: {
      status: updated.status,
      feeAmountPaise: updated.feeAmountPaise,
      ...(previousStatus === EXAM_FORM_STATUS.REJECTED ? { previousStatus, rejectedFor: rejectedFor || null } : {}),
    },
  });
  return updated;
}

/** What the student is told about the decision. An approved form with a fee due says what to pay, and by when. */
async function decisionMessage(form, body) {
  if (!body.approve) return `Your examination form was rejected${body.note ? `: ${body.note}` : '.'}`;
  if (form.status !== EXAM_FORM_STATUS.PENDING_PAYMENT) return 'Your examination form was approved. Your hall ticket will be issued by the exam office.';
  const exam = await Exam.findById(form.examId).select('formClosesAt').lean();
  const amount = `₹${(form.feeAmountPaise / 100).toLocaleString('en-IN')}`;
  const by = exam?.formClosesAt ? ` by ${new Date(exam.formClosesAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' })}` : '';
  return `Your examination form was approved. Pay the examination fee of ${amount}${by} to complete it.`;
}

async function decideForm(req, id, body) {
  const form = await loadForm(req, id);
  const updated = await ExamForm.decide(id, {
    approve: body.approve,
    note: body.note,
    decidedByUserId: getActor(req).id,
  });
  await auditSafe(req, {
    action: body.approve ? 'examFormApproved' : 'examFormRejected',
    entityType: 'examForm',
    entityId: updated._id,
    details: { note: body.note, previousStatus: form.status, status: updated.status },
  });
  const owner = await Student.findById(updated.studentId).select('userId').lean();
  await notify(owner?.userId, {
    title: `Exam form ${body.approve ? 'approved' : 'rejected'}`,
    message: await decisionMessage(updated, body),
    category: 'exam', link: '/student/examinations',
  });
  return updated;
}

export {
  createExam,
  listExams,
  getExam,
  updateExam,
  referenceData,
  availableExams,
  examEligibility,
  startForm,
  getForm,
  listForms,
  selectSubjects,
  continueForm,
  decideForm,
};
