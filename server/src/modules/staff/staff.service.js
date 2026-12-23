import mongoose from 'mongoose';
import AppError from '../../utils/AppError.js';
import Leave from '../../models/Leave.js';
import ExamDuty from '../../models/ExamDuty.js';
import Assignment from '../../models/Assignment.js';
import Student from '../../models/Student.js';
import FacultyAttendance from '../../models/FacultyAttendance.js';
import DepartmentRecord from '../../models/DepartmentRecord.js';
import Timetable from '../../models/Timetable.js';
import User from '../../models/User.js';
import Program from '../../models/Program.js';
import { getActor } from '../../middleware/requirePermission.js';
import { scopeFilter, isInScope } from '../../utils/scope.js';
import { isProgramInSection, isStaffInSection, sectionProgramFilter, sectionStaffFilter } from '../../utils/sectionScope.js';

// U.G. / P.G. HODs: staff records follow the staff member's section (staffField), class records the program (programField).
const sectionFilterOf = async (req, fields) => {
  if (fields.staffField) return sectionStaffFilter(req, fields.staffField);
  if (fields.programField) return sectionProgramFilter(req, fields.programField);
  return {};
};
const inSection = async (req, doc, fields) => {
  if (fields.staffField) return isStaffInSection(req, doc[fields.staffField]);
  if (fields.programField) return !doc[fields.programField] || isProgramInSection(req, doc[fields.programField]);
  return true;
};
import { auditSafe } from '../../services/auditService.js';
import { notify } from '../../services/notificationService.js';
import { LEAVE_STATUS, LEAVE_TYPES_LIST, DEPARTMENT_ROLES } from '../../utils/constants.js';

const notFound = (what) => new AppError(`${what} not found`, 404, undefined, 'NOT_FOUND');
const page = async (Model, filter, q, { sort = { createdAt: -1 }, populate } = {}) => {
  let query = Model.find(filter).sort(sort).skip((q.page - 1) * q.limit).limit(q.limit);
  if (populate) query = query.populate(...populate);
  const [rows, total] = await Promise.all([query.lean(), Model.countDocuments(filter)]);
  return { rows, total, page: q.page, limit: q.limit };
};
async function loadScoped(req, Model, id, fields, what) {
  const doc = mongoose.isValidObjectId(id) ? await Model.findById(id) : null;
  if (!doc || !isInScope(req, doc, fields) || !(await inSection(req, doc, fields))) throw notFound(what);
  return doc;
}

// ---------------------------------------------------------------- Leaves
const LEAVE_FIELDS = { ownerField: 'userId', departmentField: 'departmentId', staffField: 'userId' };

/** Working days in a range, Sundays excluded (same rule as the Apply Leave page). */
export function countLeaveDays(from, to, halfDay) {
  if (!from || !to || to < from) return 0;
  const parseDay = (s) => new Date(`${s}T00:00:00Z`);
  if (from === to) return parseDay(from).getUTCDay() === 0 ? 0 : halfDay ? 0.5 : 1;
  let n = 0;
  for (let d = parseDay(from); d <= parseDay(to); d.setUTCDate(d.getUTCDate() + 1)) if (d.getUTCDay() !== 0) n += 1;
  return n;
}

export async function listLeaves(req, q) {
  const filter = { ...scopeFilter(req, LEAVE_FIELDS), ...(await sectionFilterOf(req, LEAVE_FIELDS)) };
  if (q.status) filter.status = q.status;
  return page(Leave, filter, q, { populate: ['userId', 'fullName email role'] });
}

export async function applyLeave(req, body) {
  const actor = getActor(req);
  const days = countLeaveDays(body.fromDate, body.toDate, body.halfDay);
  if (days === 0) throw new AppError('The selected period has no working days', 400, [{ field: 'toDate', message: 'No working days in this period' }], 'VALIDATION_ERROR');

  const year = body.fromDate.slice(0, 4);
  const active = { userId: actor.id, status: { $in: [LEAVE_STATUS.PENDING, LEAVE_STATUS.APPROVED] } };
  const overlap = await Leave.findOne({ ...active, fromDate: { $lte: body.toDate }, toDate: { $gte: body.fromDate } }).lean();
  if (overlap) throw new AppError('You already have a leave request in this period', 409, undefined, 'LEAVE_OVERLAP');

  const type = LEAVE_TYPES_LIST.find((t) => t.id === body.type);
  const used = await Leave.aggregate([
    { $match: { ...active, userId: new mongoose.Types.ObjectId(actor.id), type: body.type, fromDate: { $regex: `^${year}-` } } },
    { $group: { _id: null, days: { $sum: '$days' } } },
  ]);
  const left = type.total - (used[0]?.days || 0);
  if (days > left) throw new AppError(`Only ${left} day(s) of ${type.label} left`, 409, undefined, 'LEAVE_BALANCE');

  const leave = await Leave.create({ ...body, days, userId: actor.id, departmentId: actor.departmentId || null });
  await auditSafe(req, { action: 'leaveApplied', entityType: 'leave', entityId: leave._id, details: { type: body.type, days } });
  return leave.toObject();
}

export async function cancelLeave(req, id) {
  const leave = await loadScoped(req, Leave, id, LEAVE_FIELDS, 'Leave');
  if (String(leave.userId) !== getActor(req).id) throw notFound('Leave');
  if (leave.status !== LEAVE_STATUS.PENDING) throw new AppError('Only a pending leave can be cancelled', 409, undefined, 'LEAVE_NOT_PENDING');
  leave.status = LEAVE_STATUS.CANCELLED;
  await leave.save();
  await auditSafe(req, { action: 'leaveCancelled', entityType: 'leave', entityId: leave._id });
  return leave.toObject();
}

export async function decideLeave(req, id, { approve, remark }) {
  const actor = getActor(req);
  const leave = await loadScoped(req, Leave, id, LEAVE_FIELDS, 'Leave');
  if (String(leave.userId) === actor.id) throw new AppError('You cannot decide your own leave', 403, undefined, 'FORBIDDEN');
  if (leave.status !== LEAVE_STATUS.PENDING) throw new AppError('This leave has already been decided', 409, undefined, 'LEAVE_NOT_PENDING');
  leave.status = approve ? LEAVE_STATUS.APPROVED : LEAVE_STATUS.REJECTED;
  leave.decidedByUserId = actor.id;
  leave.decidedAt = new Date();
  leave.remark = remark || (approve ? 'Approved' : '');
  await leave.save();
  await auditSafe(req, { action: approve ? 'leaveApproved' : 'leaveRejected', entityType: 'leave', entityId: leave._id, details: { remark: leave.remark } });
  await notify(leave.userId, {
    title: `Leave ${approve ? 'approved' : 'rejected'}`,
    message: `Your leave from ${leave.fromDate} to ${leave.toDate} was ${approve ? 'approved' : 'rejected'}.${leave.remark ? ` ${leave.remark}` : ''}`,
    category: 'leave', link: '/teacher/leave/status',
  });
  return leave.toObject();
}

// ---------------------------------------------------------------- Exam duties
const DUTY_FIELDS = { ownerField: 'userId', departmentField: 'departmentId', staffField: 'userId' };

export async function listDuties(req, q) {
  const filter = { ...scopeFilter(req, DUTY_FIELDS), ...(await sectionFilterOf(req, DUTY_FIELDS)) };
  if (q.from) filter.date = { $gte: q.from };
  if (q.userId && req.permission.scope !== 'own') filter.userId = q.userId;
  return page(ExamDuty, filter, q, { sort: { date: 1, startTime: 1 }, populate: ['userId', 'fullName email'] });
}

export async function assignDuty(req, body) {
  const staff = await User.findById(body.userId).select('role departmentId fullName').lean();
  if (!staff || !DEPARTMENT_ROLES.includes(staff.role)) throw new AppError('Exam duties can be given only to teachers and HODs', 400, undefined, 'VALIDATION_ERROR');
  try {
    const duty = await ExamDuty.create({ ...body, departmentId: staff.departmentId || null, assignedByUserId: getActor(req).id });
    await auditSafe(req, { action: 'examDutyAssigned', entityType: 'examDuty', entityId: duty._id, details: { userId: body.userId, date: body.date } });
    await notify(staff._id, { title: 'New exam duty', message: `${body.role} · ${body.subject} on ${body.date} (${body.startTime}–${body.endTime}), ${body.venue}`, category: 'duty', link: '/teacher/examinations/duty' });
    return duty.toObject();
  } catch (err) {
    if (err?.code === 11000) throw new AppError('This teacher already has a duty at that time', 409, undefined, 'DUTY_CLASH');
    throw err;
  }
}

export async function acknowledgeDuty(req, id) {
  const duty = await loadScoped(req, ExamDuty, id, DUTY_FIELDS, 'Exam duty');
  if (String(duty.userId) !== getActor(req).id) throw notFound('Exam duty');
  if (!duty.acknowledgedAt) {
    duty.acknowledgedAt = new Date();
    await duty.save();
    await auditSafe(req, { action: 'examDutyAcknowledged', entityType: 'examDuty', entityId: duty._id });
  }
  return duty.toObject();
}

export async function removeDuty(req, id) {
  const duty = await loadScoped(req, ExamDuty, id, DUTY_FIELDS, 'Exam duty');
  await duty.deleteOne();
  await auditSafe(req, { action: 'examDutyRemoved', entityType: 'examDuty', entityId: duty._id, details: { userId: duty.userId, date: duty.date } });
  return { removed: true };
}

// ---------------------------------------------------------------- Assignments
const ASSIGNMENT_FIELDS = { ownerField: 'teacherUserId', departmentField: 'departmentId', programField: 'programId' };

export async function listAssignments(req, q) {
  return page(Assignment, { ...scopeFilter(req, ASSIGNMENT_FIELDS), ...(await sectionFilterOf(req, ASSIGNMENT_FIELDS)) }, q, { populate: ['subjectId', 'code name'] });
}

export async function createAssignment(req, body) {
  const actor = getActor(req);
  const teaches = await Timetable.exists({
    teacherUserId: actor.id, subjectId: body.subjectId, programId: body.programId, semester: body.semester,
    division: body.division.toUpperCase(), academicYearId: body.academicYearId, isActive: true,
  });
  if (!teaches) throw new AppError('You can set assignments only for classes you teach', 403, undefined, 'FORBIDDEN');
  const program = await Program.findById(body.programId).select('departmentId').lean();
  const assignment = await Assignment.create({ ...body, teacherUserId: actor.id, departmentId: program?.departmentId || actor.departmentId });
  await auditSafe(req, { action: 'assignmentCreated', entityType: 'assignment', entityId: assignment._id, details: { subjectId: body.subjectId } });
  return assignment.toObject();
}

export async function gradeSubmission(req, id, studentId, { marks }) {
  const assignment = await loadScoped(req, Assignment, id, ASSIGNMENT_FIELDS, 'Assignment');
  if (String(assignment.teacherUserId) !== getActor(req).id) throw notFound('Assignment');
  let sub = assignment.submissions.find((s) => String(s.studentId) === String(studentId));
  if (!sub) {
    // Work handed in on paper: any student of the class can be marked.
    const { programId, semester, division } = assignment;
    if (!(await Student.exists({ _id: studentId, programId, currentSemester: semester, division }))) throw notFound('Student');
    assignment.submissions.push({ studentId, submittedAt: null });
    sub = assignment.submissions[assignment.submissions.length - 1];
  }
  if (marks != null && marks > assignment.maxMarks) throw new AppError(`Marks cannot be more than ${assignment.maxMarks}`, 400, undefined, 'VALIDATION_ERROR');
  sub.marks = marks;
  sub.gradedAt = marks == null ? null : new Date();
  await assignment.save();
  await auditSafe(req, { action: 'assignmentGraded', entityType: 'assignment', entityId: assignment._id, details: { studentId, marks } });
  return assignment.toObject();
}

// ---------------------------------------------------------------- Faculty attendance (HOD)
const FA_FIELDS = { ownerField: 'teacherUserId', departmentField: 'departmentId', staffField: 'teacherUserId' };

export async function listFacultyAttendance(req, q) {
  const filter = { ...scopeFilter(req, FA_FIELDS), ...(await sectionFilterOf(req, FA_FIELDS)) };
  if (q.month) filter.month = q.month;
  return page(FacultyAttendance, filter, q, { sort: { month: -1 }, populate: ['teacherUserId', 'fullName email'] });
}

export async function recordFacultyAttendance(req, body) {
  const actor = getActor(req);
  const teacher = await User.findById(body.teacherUserId).select('role departmentId').lean();
  if (!teacher || !DEPARTMENT_ROLES.includes(teacher.role)) throw new AppError('Choose a teacher of the department', 400, undefined, 'VALIDATION_ERROR');
  if (req.permission.scope !== 'all' && String(teacher.departmentId) !== String(actor.departmentId)) throw notFound('Teacher');
  if (!(await isStaffInSection(req, body.teacherUserId))) throw notFound('Teacher');
  try {
    const row = await FacultyAttendance.create({ ...body, departmentId: teacher.departmentId, recordedByUserId: actor.id });
    await auditSafe(req, { action: 'facultyAttendanceRecorded', entityType: 'facultyAttendance', entityId: row._id, details: { month: body.month } });
    return row.toObject();
  } catch (err) {
    if (err?.code === 11000) throw new AppError('Attendance for this teacher and month is already recorded', 409, undefined, 'DUPLICATE');
    throw err;
  }
}

export async function updateFacultyAttendance(req, id, body) {
  const row = await loadScoped(req, FacultyAttendance, id, FA_FIELDS, 'Attendance record');
  Object.assign(row, body);
  await row.save();
  await auditSafe(req, { action: 'facultyAttendanceUpdated', entityType: 'facultyAttendance', entityId: row._id, details: { changed: Object.keys(body) } });
  return row.toObject();
}

export async function removeFacultyAttendance(req, id) {
  const row = await loadScoped(req, FacultyAttendance, id, FA_FIELDS, 'Attendance record');
  await row.deleteOne();
  await auditSafe(req, { action: 'facultyAttendanceRemoved', entityType: 'facultyAttendance', entityId: row._id });
  return { removed: true };
}

// ---------------------------------------------------------------- Department records (facilities / activity reports)
const RECORD_FIELDS = { ownerField: 'createdByUserId', departmentField: 'departmentId' };

export async function listRecords(req, q) {
  const filter = { ...scopeFilter(req, RECORD_FIELDS) };
  if (q.kind) filter.kind = q.kind;
  return page(DepartmentRecord, filter, q, { sort: { recordDate: -1, createdAt: -1 } });
}

export async function createRecord(req, body) {
  const actor = getActor(req);
  if (!actor.departmentId) throw new AppError('Your account is not linked to a department', 403, undefined, 'FORBIDDEN');
  const row = await DepartmentRecord.create({ ...body, departmentId: actor.departmentId, createdByUserId: actor.id });
  await auditSafe(req, { action: 'departmentRecordCreated', entityType: 'departmentRecord', entityId: row._id, details: { kind: body.kind } });
  return row.toObject();
}

export async function updateRecord(req, id, body) {
  const row = await loadScoped(req, DepartmentRecord, id, RECORD_FIELDS, 'Record');
  Object.assign(row, body, { updatedByUserId: getActor(req).id });
  await row.save();
  await auditSafe(req, { action: 'departmentRecordUpdated', entityType: 'departmentRecord', entityId: row._id, details: { changed: Object.keys(body) } });
  return row.toObject();
}

export async function removeRecord(req, id) {
  const row = await loadScoped(req, DepartmentRecord, id, RECORD_FIELDS, 'Record');
  await row.deleteOne();
  await auditSafe(req, { action: 'departmentRecordRemoved', entityType: 'departmentRecord', entityId: row._id, details: { kind: row.kind } });
  return { removed: true };
}



// ---------------------------------------------------------------- Attendance reminders (teacher -> own students)
export async function sendAttendanceReminders(req, { studentIds }) {
  const actor = getActor(req);
  const slots = await Timetable.find({ teacherUserId: actor.id, isActive: true }).select('programId semester division').lean();
  const classes = new Set(slots.map((s) => `${s.programId}|${s.semester}|${s.division}`));
  const Student = mongoose.model('Student');
  const students = await Student.find({ _id: { $in: studentIds } }).select('userId programId currentSemester division').lean();
  const allowed = students.filter((s) => classes.has(`${s.programId}|${s.currentSemester}|${s.division}`));
  await notify(allowed.map((s) => s.userId), {
    title: 'Low attendance',
    message: 'Your attendance is below the required 75%. Please attend your lectures regularly.',
    category: 'general',
    link: '/student/attendance',
  });
  await auditSafe(req, { action: 'attendanceReminderSent', entityType: 'attendance', details: { requested: studentIds.length, sent: allowed.length } });
  return { sent: allowed.length, skipped: studentIds.length - allowed.length };
}
