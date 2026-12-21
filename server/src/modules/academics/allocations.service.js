import AppError from '../../utils/AppError.js';
import SubjectAllocation from '../../models/SubjectAllocation.js';
import Timetable from '../../models/Timetable.js';
import AcademicYear from '../../models/AcademicYear.js';
import { ACADEMIC_YEAR_STATUS } from '../../utils/constants.js';
import { divisionMatcher } from '../../services/timetableNotifications.js';
import { sectionProgramFilter } from '../../utils/sectionScope.js';
import { scopeFilter } from '../../utils/scope.js';
import { getActor } from '../../middleware/requirePermission.js';
import { auditSafe } from '../../services/auditService.js';
import { both, clean, skipOf } from './academics.helpers.js';
import { checkTeacherSection, classForHod } from './timetable.service.js';

// Subject allocation: the HOD decides which teacher takes which subject of a class division. The timetable then offers,
// and accepts, only allocated subjects.

const KEY = ['academicYearId', 'programId', 'semester', 'subjectId', 'teacherUserId'];
/** Everything that makes an allocation unique, as a filter (old records may hold the division in another spelling). */
const keyOf = (a) => ({ ...Object.fromEntries(KEY.map((k) => [k, a[k]])), division: divisionMatcher(a.division) });
const sameKey = (a, b) => KEY.every((k) => String(a[k]) === String(b[k])) && a.division.toUpperCase() === b.division.toUpperCase();

const withNames = (query) => query
  .populate('subjectId', 'code name').populate('teacherUserId', 'fullName').populate('programId', 'name').populate('academicYearId', 'label');

/** Is the class, subject and teacher of this allocation one this HOD may allocate? Returns the class. */
async function checkAllocation(req, body) {
  const program = await classForHod(req, body);
  await Timetable.checkAssignment(body); // subject of that class and semester; active teacher of that department
  await checkTeacherSection(body.teacherUserId, program);
  if (!(await AcademicYear.exists({ _id: body.academicYearId }))) throw new AppError('Academic year not found', 404);
  return program;
}

const alreadyAllocated = () => new AppError('This subject is already allocated to this teacher for this class.', 409, undefined, 'ALREADY_ALLOCATED');

async function createAllocation(req, body) {
  const program = await checkAllocation(req, body);
  if (await SubjectAllocation.exists(keyOf(body))) throw alreadyAllocated();
  const row = await SubjectAllocation.create({ ...body, departmentId: program.departmentId, allocatedByUserId: getActor(req).id });
  await auditSafe(req, { action: 'subjectAllocated', entityType: 'subjectAllocation', entityId: row._id, details: body });
  return row;
}

async function ownAllocation(req, id) {
  const row = await SubjectAllocation.findOne(both({ _id: id }, { ...scopeFilter(req), ...(await sectionProgramFilter(req)) }));
  if (!row) throw new AppError('Allocation not found', 404); // also for another department or section
  return row;
}

/** An allocation in use stays: its lectures would be left with a teacher who no longer has the subject. */
async function assertNoLectures(row) {
  const lectures = await Timetable.countDocuments({ ...keyOf(row), isActive: true });
  if (lectures) {
    throw new AppError(
      `This allocation has ${lectures} lecture${lectures === 1 ? '' : 's'} on the timetable. Allocate the subject to the other teacher first, then change or remove the lecture${lectures === 1 ? '' : 's'} on the Timetable page.`,
      409, undefined, 'ALLOCATION_IN_USE'
    );
  }
}

async function updateAllocation(req, id, body) {
  const row = await ownAllocation(req, id);
  if (sameKey(row, body)) return row;
  const program = await checkAllocation(req, body);
  await assertNoLectures(row);
  if (await SubjectAllocation.exists({ ...keyOf(body), _id: { $ne: row._id } })) throw alreadyAllocated();
  row.set({ ...body, departmentId: program.departmentId, allocatedByUserId: getActor(req).id });
  await row.save();
  await auditSafe(req, { action: 'subjectAllocationUpdated', entityType: 'subjectAllocation', entityId: row._id, details: body });
  return row;
}

async function removeAllocation(req, id) {
  const row = await ownAllocation(req, id);
  await assertNoLectures(row);
  await row.deleteOne();
  const { subjectId, teacherUserId, programId, semester, division, academicYearId } = row;
  await auditSafe(req, {
    action: 'subjectAllocationRemoved', entityType: 'subjectAllocation', entityId: row._id,
    details: { subjectId, teacherUserId, programId, semester, division, academicYearId },
  });
  return { _id: row._id };
}

/** Allocations of the HOD's department, for one academic year (the current one unless another is asked for). */
async function listAllocations(req, q) {
  const client = clean({ academicYearId: q.academicYearId, programId: q.programId, semester: q.semester, teacherUserId: q.teacherUserId });
  if (q.division) client.division = divisionMatcher(q.division);
  if (!client.academicYearId) {
    const current = await AcademicYear.findOne({ status: ACADEMIC_YEAR_STATUS.CURRENT }).select('_id').lean();
    if (current) client.academicYearId = current._id;
  }
  const filter = both(client, { ...scopeFilter(req), ...(await sectionProgramFilter(req)) });
  const [rows, total] = await Promise.all([
    withNames(SubjectAllocation.find(filter).sort({ createdAt: -1, _id: -1 }).skip(skipOf(q)).limit(q.limit)).lean(),
    SubjectAllocation.countDocuments(filter),
  ]);
  return { rows, total, page: q.page, limit: q.limit };
}

export { createAllocation, updateAllocation, removeAllocation, listAllocations };
