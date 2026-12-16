import AppError from '../../utils/AppError.js';
import Attendance from '../../models/Attendance.js';
import Timetable from '../../models/Timetable.js';
import Student from '../../models/Student.js';
import Subject from '../../models/Subject.js';
import User from '../../models/User.js';
import AcademicYear from '../../models/AcademicYear.js';
import { ACADEMIC_YEAR_STATUS, ATTENDANCE_STATUS, TEACHING_RULES } from '../../utils/constants.js';
import { classNameOf, yearOfSemester, SUNDAY } from '../../utils/academic.js';
import { getActor } from '../../middleware/requirePermission.js';
import { scopeFilter } from '../../utils/scope.js';
import { isStudentInScope } from '../../services/studentScope.js';
import { sectionAllowsLevel, sectionProgramFilter } from '../../utils/sectionScope.js';
import { auditSafe } from '../../services/auditService.js';
import { recordRevision } from '../../services/revisionService.js';
import { both, clean, isStudent, skipOf, studentOfActor } from './academics.helpers.js';
import { notificationsFor, notifyAbsentees, retryFailed } from '../../services/absenceNotifications.js';

const tally = (records = []) => ({
  total: records.length,
  present: records.filter((r) => r.status === ATTENDANCE_STATUS.PRESENT).length,
  absent: records.filter((r) => r.status === ATTENDANCE_STATUS.ABSENT).length,
  leave: records.filter((r) => r.status === ATTENDANCE_STATUS.LEAVE).length,
});

// Teacher ke saamne attendance lene se pehle: us lecture ke students ki list (naam + enrollment number).
// lectureDate dene par us din ki pehle se li hui attendance bhi saath aati hai (correction ke liye).
async function getRoster(req, { slotId, lectureDate }) {
  const actor = getActor(req);
  const slot = await Timetable.findById(slotId);
  if (!slot || !slot.isActive) throw new AppError('Lecture slot not found', 404);
  if (String(slot.teacherUserId) !== actor.id) throw new AppError('Only the teacher of this lecture can take its attendance', 403);

  const students = await Attendance.rosterForSlot(slot);
  const users = await User.find({ _id: { $in: students.map((s) => s.userId) } }).select('fullName email').lean();
  const nameOf = new Map(users.map((u) => [String(u._id), u.fullName]));
  const emailOf = new Map(users.map((u) => [String(u._id), u.email]));

  const existing = lectureDate ? await Attendance.findOne({ slotId, lectureDate }).lean() : null;
  const statusOf = new Map(((existing && existing.records) || []).map((r) => [String(r.studentId), r.status]));

  const roster = students
    .map((s) => ({
      studentId: s._id, enrollmentNumber: s.enrollmentNumber, rollNumber: s.rollNumber || null, fullName: nameOf.get(String(s.userId)) || null,
      email: emailOf.get(String(s.userId)) || null, status: statusOf.get(String(s._id)) || null,
    }))
    // In roll number order, like the class register; students without one (older records) come after, by enrollment.
    .sort((a, b) => (a.rollNumber && b.rollNumber
      ? a.rollNumber.localeCompare(b.rollNumber, undefined, { numeric: true })
      : (a.rollNumber ? -1 : b.rollNumber ? 1 : String(a.enrollmentNumber).localeCompare(String(b.enrollmentNumber)))));
  const notifications = existing ? await notificationsFor(slot._id, lectureDate) : [];
  return {
    slotId: slot._id, lectureDate: lectureDate || null, alreadyMarked: !!existing,
    attendanceId: existing ? existing._id : null, updatedAt: existing ? existing.updatedAt : null,
    students: roster, notifications,
  };
}

// Attendance lena ya sudhaarna. Saare rules (sirf us slot ka teacher, weekday match, future date nahi,
// 7 din se purani nahi) Attendance.mark ke andar hain. Yahan sirf audit row ka kaam hai.
async function markAttendance(req, { slotId, lectureDate, records, mode }) {
  const actor = getActor(req);
  const existing = await Attendance.findOne({ slotId, lectureDate });
  const existed = !!existing;
  if (existed && mode === 'create') {
    throw new AppError('Attendance for this lecture and date has already been saved. Load it and update it instead.', 409, undefined, 'ATTENDANCE_EXISTS');
  }
  let doc;
  try {
    doc = await Attendance.mark({ slotId, lectureDate, records, byUserId: actor.id });
  } catch (err) {
    if (err && err.code === 11000) { // two saves of the same lecture at the same moment: one wins
      throw new AppError('Attendance for this lecture and date was just saved by another request. Reload it and try again.', 409, undefined, 'ATTENDANCE_EXISTS');
    }
    throw err;
  }
  await auditSafe(req, {
    action: existed ? 'attendanceCorrected' : 'attendanceMarked', entityType: 'attendance', entityId: doc._id,
    details: { slotId, lectureDate, ...tally(doc.records) },
  });
  await recordRevision({
    entityType: 'attendance', entityId: doc._id, action: existed ? 'attendanceCorrected' : 'attendanceMarked',
    byUserId: actor.id, before: existing, after: doc,
  });
  // Only now, with the register safely saved, are parents of absent students emailed. Email trouble never fails the save.
  const { notifications, emailSummary } = await notifyAbsentees(doc);
  return {
    _id: doc._id, slotId: doc.slotId, lectureDate: doc.lectureDate, corrected: !!existed, counts: tally(doc.records),
    records: doc.records.map((r) => ({ studentId: r.studentId, status: r.status })), notifications, emailSummary,
  };
}

// The teacher's own active lectures, for the dropdowns of the Mark Daily Attendance page.
// Only slots where the signed-in user is the teacher: nobody can pick another teacher's lecture here.
// Limited to the current academic year, Monday to Saturday, the teacher's own department and their UG/PG section,
// and each class is named by its year of study ("F.Y. B.C.A."), like the HOD timetable.
async function teacherAttendanceOptions(req) {
  const actor = getActor(req);
  const year = await AcademicYear.findOne({ status: ACADEMIC_YEAR_STATUS.CURRENT }).select('_id').lean();
  const filter = { teacherUserId: actor.id, isActive: true, dayOfWeek: { $ne: SUNDAY } };
  if (year) filter.academicYearId = year._id;
  if (actor.departmentId) filter.departmentId = actor.departmentId;
  const rows = await Timetable.find(filter)
    .sort({ dayOfWeek: 1, period: 1 })
    .populate('programId', 'name code level durationYears').populate('subjectId', 'code name').populate('academicYearId', 'label status')
    .lean();
  const slots = rows.filter((s) => s.programId && sectionAllowsLevel(actor.section, s.programId.level));
  return {
    slots: slots.map((s) => ({
      slotId: s._id,
      academicYearId: s.academicYearId ? s.academicYearId._id : null,
      academicYear: s.academicYearId ? s.academicYearId.label : null,
      academicYearStatus: s.academicYearId ? s.academicYearId.status : null,
      programId: s.programId ? s.programId._id : null,
      programName: s.programId ? s.programId.name : null,
      programCode: s.programId ? s.programId.code : null,
      yearOfStudy: yearOfSemester(s.semester),
      className: classNameOf(s.programId, s.semester),
      semester: s.semester,
      division: s.division,
      subjectId: s.subjectId ? s.subjectId._id : null,
      subjectCode: s.subjectId ? s.subjectId.code : null,
      subjectName: s.subjectId ? s.subjectId.name : null,
      dayOfWeek: s.dayOfWeek,
      period: s.period,
      startTime: s.startTime || null,
      endTime: s.endTime || null,
      room: s.room || null,
    })),
    editDays: TEACHING_RULES.attendanceEditDays,
  };
}

// Retry the failed absence emails of one saved register. Only the teacher who owns the lecture may do it.
async function retryAbsenceEmails(req, attendanceId) {
  const actor = getActor(req);
  const doc = await Attendance.findById(attendanceId);
  if (!doc) throw new AppError('Attendance not found', 404);
  if (String(doc.teacherUserId) !== actor.id) throw new AppError('Attendance not found', 404); // never reveal other registers
  const result = await retryFailed(doc);
  await auditSafe(req, {
    action: 'absenceEmailsRetried', entityType: 'attendance', entityId: doc._id,
    details: { retried: result.retried, ...result.emailSummary },
  });
  return { _id: doc._id, slotId: doc.slotId, lectureDate: doc.lectureDate, ...result };
}

// Registers ki list: teacher -> apne liye hue lectures, hod -> apne department ke, superAdmin -> sab.
async function listRegisters(req, q) {
  if (isStudent(req)) throw new AppError('Students can see their own attendance at /attendance/summary', 403);
  const client = clean({ slotId: q.slotId, subjectId: q.subjectId });
  if (q.from || q.to) client.lectureDate = clean({ $gte: q.from, $lte: q.to }); // "YYYY-MM-DD" text hai, isliye string compare theek chalta hai
  const filter = both(client, { ...scopeFilter(req, { ownerField: 'teacherUserId' }), ...(await sectionProgramFilter(req)) });

  const [rows, total] = await Promise.all([
    Attendance.find(filter).sort({ lectureDate: -1, period: 1 }).skip(skipOf(q)).limit(q.limit).populate('subjectId', 'code name').lean(),
    Attendance.countDocuments(filter),
  ]);
  const data = rows.map((r) => ({
    _id: r._id, slotId: r.slotId, lectureDate: r.lectureDate, period: r.period, semester: r.semester, division: r.division,
    subject: r.subjectId, counts: tally(r.records), records: r.records,
  }));
  return { rows: data, total, page: q.page, limit: q.limit };
}

// Ek student ki subject-wise attendance %.
//   student       -> sirf apni (studentId bhejna zaroori nahi, bhejoge to bhi ignore)
//   hod           -> apne department ke student ki
//   teacher       -> student ki attendance, lekin sirf un subjects ki jo teacher khud padhata hai
//   superAdmin    -> kisi ki bhi
async function studentSummary(req, q) {
  const actor = getActor(req);
  let student;
  if (isStudent(req)) {
    student = await studentOfActor(req);
  } else {
    if (!q.studentId) throw new AppError('studentId is required', 400, [{ field: 'studentId', message: 'studentId is required' }], 'VALIDATION_ERROR');
    student = await Student.findById(q.studentId);
    if (!student) throw new AppError('Student not found', 404);
    if (req.permission.scope === 'department' && !(await isStudentInScope(req, student))) {
      throw new AppError('Student not found', 404);
    }
  }

  let rows = await Attendance.summaryForStudent(student._id, { subjectId: q.subjectId, academicYearId: q.academicYearId });

  if (!isStudent(req) && req.permission.scope === 'own') {
    const taught = (await Timetable.distinct('subjectId', { teacherUserId: actor.id, isActive: true })).map(String);
    rows = rows.filter((r) => taught.includes(String(r.subjectId)));
  }

  const subjects = await Subject.find({ _id: { $in: rows.map((r) => r.subjectId) } }).select('code name').lean();
  const subjectOf = new Map(subjects.map((s) => [String(s._id), s]));
  return { studentId: student._id, enrollmentNumber: student.enrollmentNumber, subjects: rows.map((r) => ({ ...r, subject: subjectOf.get(String(r.subjectId)) || null })) };
}

// The student's own lectures, newest first: one row per lecture with their own status.
// Used by the student attendance calendar (the summary above only has totals per subject).
async function myRecords(req, q) {
  if (!isStudent(req)) throw new AppError('Only a student can see their own lecture records. Teachers and HODs use /attendance.', 403);
  const student = await studentOfActor(req);
  const filter = { 'records.studentId': student._id };
  if (q.from || q.to) filter.lectureDate = clean({ $gte: q.from, $lte: q.to });

  const rows = await Attendance.find(filter)
    .sort({ lectureDate: -1, period: 1 }).limit(q.limit)
    .populate('subjectId', 'code name').populate('slotId', 'startTime endTime').lean();

  return rows.map((r) => ({
    lectureDate: r.lectureDate,
    period: r.period,
    subject: r.subjectId ? { _id: r.subjectId._id, code: r.subjectId.code, name: r.subjectId.name } : null,
    startTime: r.slotId?.startTime ?? null,
    endTime: r.slotId?.endTime ?? null,
    status: r.records.find((x) => String(x.studentId) === String(student._id))?.status ?? null,
  }));
}

export { getRoster, markAttendance, listRegisters, studentSummary, myRecords, teacherAttendanceOptions, retryAbsenceEmails };
