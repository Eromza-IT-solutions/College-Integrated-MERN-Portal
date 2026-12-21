import AppError from '../../utils/AppError.js';
import Timetable from '../../models/Timetable.js';
import Program from '../../models/Program.js';
import User from '../../models/User.js';
import Subject from '../../models/Subject.js';
import AcademicYear from '../../models/AcademicYear.js';
import Enrollment from '../../models/Enrollment.js';
import SubjectAllocation from '../../models/SubjectAllocation.js';
import { ACADEMIC_YEAR_STATUS, USER_STATUS, PROGRAM_YEARS, YEAR_LABELS, STAFF_SECTION_LABELS } from '../../utils/constants.js';
import { firstSemesterOf, effectiveTimes, time12, DAY_NAMES } from '../../utils/academic.js';
import { notifyTimetableChange, divisionMatcher } from '../../services/timetableNotifications.js';
import {
  isProgramInSection, programLevelFilter, sectionProgramFilter, sectionAllowsLevel, sectionOfLevel,
} from '../../utils/sectionScope.js';
import { scopeFilter, isInScope } from '../../utils/scope.js';
import { getActor } from '../../middleware/requirePermission.js';
import { auditSafe } from '../../services/auditService.js';
import { both, clean, isStudent, skipOf, studentOfActor } from './academics.helpers.js';

// A teacher may only be given lectures of programs in their own section (an ALL teacher: any program).
async function checkTeacherSection(teacherUserId, program) {
  const teacher = await User.findById(teacherUserId).select('academicSection').lean();
  if (teacher && !sectionAllowsLevel(teacher.academicSection, program.level)) {
    const label = STAFF_SECTION_LABELS[teacher.academicSection] || teacher.academicSection;
    throw new AppError(`This teacher is registered for ${label} classes only; ${program.name} is a ${STAFF_SECTION_LABELS[sectionOfLevel(program.level)]} class.`, 400,
      [{ field: 'teacherUserId', message: 'Teacher is in another section' }], 'SECTION_MISMATCH');
  }
}

const normDivision = (d) => String(d ?? '').trim().toUpperCase();
const currentYear = () => AcademicYear.findOne({ status: ACADEMIC_YEAR_STATUS.CURRENT }).select('_id label status').lean();

/**
 * Check the real times of a lecture (saved times, or the period's default times):
 *   it must end after it starts, and it must not overlap another active lecture of the same class division
 *   or of the same teacher on that day in that academic year, even when the period numbers differ.
 */
async function checkTimes(slot, excludeId = null) {
  const { startTime, endTime } = effectiveTimes(slot);
  if (endTime <= startTime) {
    throw new AppError('The lecture must end after it starts', 400, [{ field: 'endTime', message: 'End time must be later than the start time' }], 'VALIDATION_ERROR');
  }
  const division = normDivision(slot.division);
  const sameDay = await Timetable.find({
    ...(excludeId ? { _id: { $ne: excludeId } } : {}),
    isActive: true, academicYearId: slot.academicYearId, dayOfWeek: slot.dayOfWeek,
    $or: [
      { programId: slot.programId, semester: slot.semester, division: divisionMatcher(division) },
      { teacherUserId: slot.teacherUserId },
    ],
  }).populate('subjectId', 'code').lean();
  for (const other of sameDay) {
    const t = effectiveTimes(other);
    if (t.startTime < endTime && startTime < t.endTime) {
      const sameClass = String(other.programId) === String(slot.programId) && other.semester === Number(slot.semester) && normDivision(other.division) === division;
      const who = sameClass ? 'This class division' : 'This teacher';
      throw new AppError(
        `${who} already has ${other.subjectId?.code || 'a lecture'} on ${DAY_NAMES[other.dayOfWeek]} from ${time12(t.startTime)} to ${time12(t.endTime)}, which overlaps ${time12(startTime)}–${time12(endTime)}.`,
        409, [{ field: 'startTime', message: 'Overlaps another lecture' }], 'TIME_CLASH'
      );
    }
  }
}

/** A lecture goes only to a teacher who has the subject allocated for that class division (Subject Allocation screen). */
async function checkAllocated(slot) {
  const allocated = await SubjectAllocation.exists({
    academicYearId: slot.academicYearId, programId: slot.programId, semester: slot.semester, division: divisionMatcher(normDivision(slot.division)),
    subjectId: slot.subjectId, teacherUserId: slot.teacherUserId,
  });
  if (!allocated) {
    throw new AppError('This subject is not allocated to this teacher for this class. Allocate it first in Manage Teachers, Subject Allocation.', 400,
      [{ field: 'subjectId', message: 'Not allocated to this teacher' }], 'NOT_ALLOCATED');
  }
}

/** The class of a lecture or allocation, when this HOD may manage it and it has that semester. */
async function classForHod(req, { programId, semester }) {
  const program = await Program.findById(programId);
  if (!program) throw new AppError('Class not found', 404);
  if (!isInScope(req, { departmentId: program.departmentId })) throw new AppError('This class belongs to another department', 403);
  // A U.G. HOD cannot manage P.G. classes (and the other way round); looks the same as "not found".
  if (!(await isProgramInSection(req, program))) throw new AppError('Class not found', 404);
  if (semester > durationOf(program) * 2) throw new AppError(`Semester ${semester} is not part of ${program.name}`, 400);
  return program;
}

// Naya lecture slot. HOD sirf apne department ki class me slot bana sakta hai; super admin kahin bhi.
// Baaki checks (subject us class ka hai?, teacher usi department ka hai?) Timetable.addSlot khud karta hai.
async function createSlot(req, body) {
  const program = await classForHod(req, body);
  await checkTeacherSection(body.teacherUserId, program);
  await checkAllocated(body);
  await checkTimes(body);

  const slot = await Timetable.addSlot(body); // same teacher / same class + same period => unique index => 409
  await auditSafe(req, {
    action: 'timetableSlotCreated', entityType: 'timetable', entityId: slot._id,
    details: { programId: body.programId, subjectId: body.subjectId, teacherUserId: body.teacherUserId, dayOfWeek: body.dayOfWeek, period: body.period },
  });
  await notifyTimetableChange({ kind: 'created', after: slot.toObject() });
  return slot;
}

// Slot badalna ya band karna (isActive:false). Slot delete nahi hota, kyunki purani attendance usse judi hoti hai.
async function updateSlot(req, id, body) {
  const slot = await Timetable.findById(id);
  // Dusre department ka slot "mila hi nahi" jaisa dikhata hai (404), taaki pata na chale ki wo exist karta hai.
  if (!slot || !isInScope(req, slot) || !(await isProgramInSection(req, slot.programId))) throw new AppError('Timetable slot not found', 404);

  if (body.teacherUserId) {
    const teacher = await User.findById(body.teacherUserId);
    if (!teacher || !['teacher', 'hod'].includes(teacher.role)) throw new AppError('The teacher account was not found', 404);
    if (teacher.status !== 'active') throw new AppError('Only approved, active teachers can be given lectures', 400);
    if (String(teacher.departmentId) !== String(slot.departmentId)) throw new AppError('The teacher belongs to another department', 400);
    const program = await Program.findById(slot.programId).select('name level').lean();
    if (program) await checkTeacherSection(teacher._id, program);
    // A lecture that keeps its teacher can still be moved, also when it is older than the allocations.
    if (String(teacher._id) !== String(slot.teacherUserId)) await checkAllocated({ ...slot.toObject(), teacherUserId: teacher._id });
  }
  const before = slot.toObject();
  const after = { ...before, ...body };
  // Times and clashes are checked whenever the lecture stays (or becomes) active; taking it off is always allowed.
  if (after.isActive !== false) await checkTimes(after, slot._id);
  Object.assign(slot, body);
  await slot.save(); // pre-validate: endTime > startTime, no Sunday; unique index conflict => 409
  await auditSafe(req, { action: 'timetableSlotUpdated', entityType: 'timetable', entityId: slot._id, details: { changed: Object.keys(body) } });
  await notifyTimetableChange({ kind: 'updated', before, after: slot.toObject() });
  return slot;
}

/**
 * The student's class in an academic year: their program and division, and the semester(s) they studied that year.
 *   current year -> Student.currentSemester
 *   older year   -> the semesters of their enrollments in that year (Enrollment.academicYearId)
 * Returns null (nothing is guessed) when the year has no class for this student or the division is missing.
 */
async function studentClass(student, yearId, isCurrentYear) {
  const division = normDivision(student.division);
  if (!division || !student.programId) {
    console.warn(`[timetable] student ${student._id} (${student.enrollmentNumber || 'no enrollment number'}) has no program or division; no timetable shown`);
    return null;
  }
  const semesters = isCurrentYear
    ? [student.currentSemester].filter(Boolean)
    : await Enrollment.distinct('semester', { studentId: student._id, academicYearId: yearId });
  if (!semesters.length) return null;
  return { programId: student.programId, semester: { $in: semesters }, division: divisionMatcher(division) };
}

// Timetable dekhna. Kaun kya dekhta hai (always ONE academic year: the one asked for, else the current year):
//   student (own)    -> apni class ka timetable (program + us saal ka semester + division)
//   teacher/hod own  -> jis slot me wo teacher hai
//   hod (department) -> apne department ke saare slots
//   superAdmin (all) -> sab
async function listSlots(req, q) {
  let scope;
  const client = clean({
    academicYearId: q.academicYearId, programId: q.programId, semester: q.semester,
    division: q.division, teacherUserId: q.teacherUserId, dayOfWeek: q.dayOfWeek,
  });

  // Lectures of different academic years are never mixed: without a year, the current year is used.
  const current = await currentYear();
  if (!client.academicYearId && current) client.academicYearId = current._id;
  // A division asked for in the query matches whatever case / spaces it was stored with.
  if (client.division) client.division = divisionMatcher(client.division);

  if (isStudent(req)) {
    const student = await studentOfActor(req);
    const isCurrentYear = !!current && String(client.academicYearId) === String(current._id);
    scope = await studentClass(student, client.academicYearId, isCurrentYear);
    if (!scope) return { rows: [], total: 0, page: q.page, limit: q.limit };
  } else {
    scope = { ...scopeFilter(req, { ownerField: 'teacherUserId' }), ...(await sectionProgramFilter(req)) };
  }

  // Sunday is a holiday: an older Sunday lecture is never shown (see scripts/report-sunday-lectures.js).
  const filter = { isActive: true, dayOfWeek: { $ne: 7 }, ...both(client, scope) };
  const [rows, total] = await Promise.all([
    Timetable.find(filter).sort({ dayOfWeek: 1, period: 1 }).skip(skipOf(q)).limit(q.limit)
      .populate('subjectId', 'code name').populate('teacherUserId', 'fullName').lean(),
    Timetable.countDocuments(filter),
  ]);
  return { rows, total, page: q.page, limit: q.limit };
}

const durationOf = (program) => program.durationYears ?? PROGRAM_YEARS[program.level] ?? 1;

// The years of study of a program, with the college's names: F.Y., S.Y., T.Y. for a degree; I, II for a master's.
// Each year has two semesters (year 1 = semesters 1-2, year 2 = 3-4 ...).
function yearsOf(program) {
  const labels = YEAR_LABELS[program.level] ?? [];
  return Array.from({ length: durationOf(program) }, (_, i) => {
    const first = firstSemesterOf(i + 1);
    return { year: i + 1, label: labels[i] ?? `Year ${i + 1}`, semesters: [first, first + 1] };
  });
}

// Dropdown data for the timetable form, limited to what the caller may schedule (a HOD sees only their department).
// Subjects and teachers are sent only once a class (programId) is chosen, so the lists stay short.
async function timetableReference(req, { programId, semester }) {
  const [academicYears, programRows] = await Promise.all([
    AcademicYear.find().select('label status').sort({ startDate: -1 }).lean(),
    Program.find({ ...scopeFilter(req), ...programLevelFilter(req), isActive: true }).select('name code level durationYears departmentId').sort({ name: 1 }).lean(),
  ]);
  const programs = programRows.map((p) => ({ ...p, years: yearsOf(p) }));
  const chosen = programId ? programs.find((p) => String(p._id) === String(programId)) : null;
  if (!chosen) return { academicYears, programs, subjects: [], teachers: [] };

  const [subjects, teachers] = await Promise.all([
    Subject.find({ programId: chosen._id, isActive: true, ...(semester ? { semester } : {}) })
      .select('code name programId semester category').sort({ code: 1 }).limit(300).lean(),
    // Only teachers whose section covers this class (ALL, accounts without a section, or the class's own section).
    User.find({
      role: { $in: ['teacher', 'hod'] }, departmentId: chosen.departmentId, status: USER_STATUS.ACTIVE,
      academicSection: { $in: [sectionOfLevel(chosen.level), 'ALL', null] },
    })
      .select('fullName departmentId').sort({ fullName: 1 }).limit(300).lean(),
  ]);
  return { academicYears, programs, subjects, teachers };
}

/**
 * Academic years for the timetable year filter, newest first, with the current one marked.
 *   student -> the current year and the years they have enrollments in
 *   teacher (own scope) -> the current year and the years they have lectures in
 *   HOD / others -> every year
 */
async function timetableYears(req) {
  const all = await AcademicYear.find().select('label status startDate').sort({ startDate: -1 }).lean();
  const current = all.find((y) => y.status === ACADEMIC_YEAR_STATUS.CURRENT) || null;
  let allowed = null;
  if (isStudent(req)) {
    const student = await studentOfActor(req);
    allowed = await Enrollment.distinct('academicYearId', { studentId: student._id });
  } else if (req.permission.scope === 'own') {
    allowed = await Timetable.distinct('academicYearId', { teacherUserId: getActor(req).id });
  }
  const keep = (y) => !allowed || y.status === ACADEMIC_YEAR_STATUS.CURRENT || allowed.some((id) => String(id) === String(y._id));
  return {
    years: all.filter(keep).map((y) => ({ _id: y._id, label: y.label, status: y.status })),
    currentYearId: current ? current._id : null,
  };
}

export { createSlot, updateSlot, listSlots, timetableReference, timetableYears, checkTeacherSection, classForHod };
