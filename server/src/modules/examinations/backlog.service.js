import ExamForm from '../../models/ExamForm.js';
import Program from '../../models/Program.js';
import Result from '../../models/Result.js';
import Student from '../../models/Student.js';
import Subject from '../../models/Subject.js';
import User from '../../models/User.js';
import { STUDENT_STATUS } from '../../utils/constants.js';

/** Where a student stands with their failed papers. Worked out from results and exam forms, never typed in. */
const BACKLOG_STATUS = Object.freeze({ PENDING: 'pending', REGISTERED: 'registered', CLEARED: 'cleared', NOT_ELIGIBLE: 'notEligible' });

const sortedBy = (list, ...keys) => [...list].sort((a, b) => {
  for (const key of keys) {
    const order = String(a[key] ?? '').localeCompare(String(b[key] ?? ''), 'en', { numeric: true });
    if (order) return order;
  }
  return 0;
});

/**
 * Failed papers that count: the subject is of the student's own program, in a semester up to their current one.
 * Returns [{ student, subject, cleared }].
 */
async function failedPapersOf({ subjectIds } = {}) {
  const failed = await Result.failedPapers({ subjectIds });
  const [subjects, students] = await Promise.all([
    Subject.find({ _id: { $in: failed.map((row) => row.subjectId) } }).select('code name programId semester category isElective maxInternal maxExternal').lean(),
    Student.find({ _id: { $in: failed.map((row) => row.studentId) } }).select('userId programId rollNumber enrollmentNumber currentSemester status').lean(),
  ]);
  const subjectById = new Map(subjects.map((s) => [String(s._id), s]));
  const studentById = new Map(students.map((s) => [String(s._id), s]));
  return failed
    .map((row) => ({ student: studentById.get(String(row.studentId)), subject: subjectById.get(String(row.subjectId)), cleared: row.cleared }))
    .filter(({ student, subject }) => student && subject
      && String(student.programId) === String(subject.programId) && subject.semester <= student.currentSemester);
}

/** The papers active students still have to clear: [{ studentId, subjectId }]. */
async function openBacklogs({ subjectIds } = {}) {
  return (await failedPapersOf({ subjectIds }))
    .filter(({ student, cleared }) => !cleared && student.status === STUDENT_STATUS.ACTIVE)
    .map(({ student, subject }) => ({ studentId: student._id, subjectId: subject._id }));
}

/**
 * The Backlog Management page: { courses, students }.
 *  courses: every course with students still to clear a paper -> its semesters -> exactly those papers, with how many
 *    students need each. compulsory: a major that is not an elective.
 *  students: every student who failed a paper, with where they stand (BACKLOG_STATUS).
 * Only the exam office may call this (exams view is granted to it and the Super Admin, for the whole college).
 */
async function backlogOverview() {
  const rows = await failedPapersOf();
  const studentIds = [...new Set(rows.map((row) => String(row.student._id)))];
  const [programs, users, registered] = await Promise.all([
    Program.find({ _id: { $in: rows.map((row) => row.subject.programId) } }).select('name').lean(),
    User.find({ _id: { $in: rows.map((row) => row.student.userId) } }).select('fullName').lean(),
    ExamForm.registeredPapers(studentIds),
  ]);
  const programName = new Map(programs.map((p) => [String(p._id), p.name]));
  const userName = new Map(users.map((u) => [String(u._id), u.fullName]));

  const courses = new Map();
  const students = new Map();
  for (const { student, subject, cleared } of rows) {
    const programId = String(student.programId);
    const studentId = String(student._id);
    if (!students.has(studentId)) {
      students.set(studentId, {
        _id: student._id, name: userName.get(String(student.userId)) || 'Student', rollNumber: student.rollNumber || null,
        enrollmentNumber: student.enrollmentNumber, programId: student.programId, programName: programName.get(programId) || '',
        semester: student.currentSemester, active: student.status === STUDENT_STATUS.ACTIVE, papers: [],
      });
    }
    students.get(studentId).papers.push({
      _id: subject._id, code: subject.code, name: subject.name, semester: subject.semester, cleared,
      registered: !cleared && Boolean(registered.get(studentId)?.has(String(subject._id))),
    });
    if (cleared || student.status !== STUDENT_STATUS.ACTIVE) continue;

    if (!courses.has(programId)) courses.set(programId, { _id: student.programId, name: programName.get(programId) || '', semesters: new Map() });
    const { semesters } = courses.get(programId);
    if (!semesters.has(subject.semester)) semesters.set(subject.semester, new Map());
    const papers = semesters.get(subject.semester);
    const key = String(subject._id);
    if (!papers.has(key)) {
      papers.set(key, {
        _id: subject._id, code: subject.code, name: subject.name, category: subject.category,
        compulsory: subject.category === 'major' && !subject.isElective,
        maxMarks: (subject.maxInternal || 0) + (subject.maxExternal || 0), studentCount: 0,
      });
    }
    papers.get(key).studentCount += 1;
  }

  const statusOf = ({ active, papers }) => {
    const open = papers.filter((paper) => !paper.cleared);
    if (!open.length) return BACKLOG_STATUS.CLEARED;
    if (!active) return BACKLOG_STATUS.NOT_ELIGIBLE;
    return open.every((paper) => paper.registered) ? BACKLOG_STATUS.REGISTERED : BACKLOG_STATUS.PENDING;
  };

  return {
    courses: sortedBy([...courses.values()], 'name').map((course) => ({
      ...course,
      semesters: [...course.semesters].sort(([a], [b]) => a - b)
        .map(([semester, papers]) => ({ semester, papers: sortedBy([...papers.values()], 'code') })),
    })),
    students: sortedBy([...students.values()], 'programName', 'name').map(({ active, ...student }) => ({
      ...student, papers: sortedBy(student.papers, 'semester', 'code'), status: statusOf({ active, papers: student.papers }),
    })),
  };
}

export { backlogOverview, openBacklogs, BACKLOG_STATUS };
