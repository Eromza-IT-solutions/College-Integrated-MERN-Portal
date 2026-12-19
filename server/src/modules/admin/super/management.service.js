import mongoose from 'mongoose';
import AppError from '../../../utils/AppError.js';
import User from '../../../models/User.js';
import Teacher from '../../../models/Teacher.js';
import Department from '../../../models/Department.js';
import AcademicYear from '../../../models/AcademicYear.js';
import Counter from '../../../models/Counter.js';
import Program from '../../../models/Program.js';
import Subject from '../../../models/Subject.js';
import Topper from '../../../models/Topper.js';
import Timetable from '../../../models/Timetable.js';
import FeeStructure from '../../../models/FeeStructure.js';
import WebsiteContent from '../../../models/WebsiteContent.js';
import { hashPassword } from '../../../utils/password.js';
import { validatePassword } from '../../../utils/passwordPolicy.js';
import { slugify } from '../../../utils/slug.js';
import { ROLES, USER_STATUS, TEACHER_STATUS, ACADEMIC_YEAR_STATUS, ADMIN_CREATABLE_ROLES, REGISTRATION_STATE, DEPARTMENT_ROLES, STAFF_SECTION_LABELS, WEBSITE_CONTENT_STATUS } from '../../../utils/constants.js';
import { getActor } from '../../../middleware/requirePermission.js';
import { scopeFilter, isInScope } from '../../../utils/scope.js';
import { sectionStaffFilter, levelsOf, normalizeSection } from '../../../utils/sectionScope.js';
import { activeHodsOf } from '../../staffRegistration/staffRegistration.service.js';

const notFound = (what) => new AppError(`${what} not found`, 404, undefined, 'NOT_FOUND');
const blank = (value) => (value === '' ? undefined : value);
const escapeRegex = (text) => String(text).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function duplicate(err, messages = {}) {
  if (err?.code !== 11000) return err;
  const field = Object.keys(err.keyPattern || err.keyValue || {})[0] || 'field';
  return new AppError(messages[field] || `That ${field} is already used.`, 409, [{ field, message: messages[field] || `That ${field} is already used.` }], 'DUPLICATE');
}

async function mustExist(Model, id, label) {
  const doc = mongoose.isValidObjectId(id) ? await Model.findById(id).lean() : null;
  if (!doc) throw new AppError(`${label} not found`, 400, [{ field: `${label.toLowerCase()}Id`, message: `${label} not found` }], 'INVALID_REFERENCE');
  return doc;
}

async function list(Model, filter, query, searchFields, sort) {
  const { page, limit } = query;
  const finalFilter = { ...filter };
  if (query.search) {
    const rx = new RegExp(escapeRegex(query.search), 'i');
    finalFilter.$or = searchFields.map((field) => ({ [field]: rx }));
  }
  const [items, total] = await Promise.all([
    Model.find(finalFilter).sort(sort).skip((page - 1) * limit).limit(limit).lean(),
    Model.countDocuments(finalFilter),
  ]);
  return { items, total, page, limit };
}

function userFilter(query) {
  const filter = {};
  if (query.role) filter.role = query.role;
  if (query.status) filter.status = query.status;
  if (query.departmentId) filter.departmentId = query.departmentId;
  return filter;
}

const scoped = (client, scope) => ({ $and: [client, scope] });
const SELF_TEACHER_FIELDS = new Set(['fullName', 'email', 'mobile', 'phone']);

async function newPassword(password, email) {
  const problem = validatePassword(password, email);
  if (problem) throw new AppError(problem, 400, [{ field: 'password', message: problem }], 'WEAK_PASSWORD');
  return hashPassword(password);
}

// ---- users ----
// A U.G. / P.G. HOD sees only the staff of their department whose section overlaps their own.
export const listUsers = async (req, query) => list(
  User,
  scoped(userFilter(query), { ...scopeFilter(req, { ownerField: '_id' }), ...(await sectionStaffFilter(req, '_id')) }),
  query,
  ['fullName', 'email'],
  { createdAt: -1 }
);

export async function createStaffUser(body) {
  const passwordHash = await newPassword(body.password, body.email);
  try {
    return await User.create({
      fullName: body.fullName,
      email: body.email,
      mobile: blank(body.mobile),
      passwordHash,
      role: body.role,
      status: USER_STATUS.ACTIVE,
      emailVerifiedAt: new Date(),
      mustChangePassword: true,
    });
  } catch (err) {
    throw duplicate(err, { email: 'That email address is already used.', mobile: 'That mobile number is already used.' });
  }
}

export async function updateUser(req, id, body) {
  const actor = getActor(req);
  const user = mongoose.isValidObjectId(id) ? await User.findById(id) : null;
  if (!user || !isInScope(req, user, { ownerField: '_id' })) throw notFound('User');
  // The academic section limits what a Teacher / HOD can reach, so only the Super Admin (scope all) changes it.
  if (body.academicSection !== undefined) {
    if (req.permission.scope !== 'all') throw new AppError('Only the Super Admin can change the academic section.', 403, [{ field: 'academicSection', message: 'Not allowed' }], 'FORBIDDEN');
    if (!DEPARTMENT_ROLES.includes(user.role)) throw new AppError('Only Teachers and HODs have an academic section.', 400, [{ field: 'academicSection', message: 'Not a Teacher or HOD' }], 'VALIDATION_ERROR');
    const changed = normalizeSection(body.academicSection) !== normalizeSection(user.academicSection);
    // Lectures the person still teaches must stay inside the new section. Nothing is moved or deleted here
    // (timetable, attendance and marks stay as they are); the Super Admin / HOD reassigns those lectures first.
    const levels = changed ? levelsOf(body.academicSection) : null;
    if (levels) {
      const outsidePrograms = await Program.distinct('_id', { level: { $nin: levels } });
      const outside = await Timetable.countDocuments({ teacherUserId: user._id, isActive: true, programId: { $in: outsidePrograms } });
      if (outside) {
        throw new AppError(
          `${user.fullName} still teaches ${outside} active lecture${outside === 1 ? '' : 's'} outside ${STAFF_SECTION_LABELS[body.academicSection]}. Give those lectures to another teacher in the timetable first.`,
          409, [{ field: 'academicSection', message: 'Has lectures in another section' }], 'SECTION_HAS_LECTURES'
        );
      }
    }
    if (changed && user.role === ROLES.HOD && user.status === USER_STATUS.ACTIVE) {
      const department = await Department.findById(user.departmentId).lean();
      const clash = department ? (await activeHodsOf(department, body.academicSection)).filter((h) => String(h._id) !== String(user._id)) : [];
      if (clash.length) throw new AppError('Another approved Head of Department of this department already covers that section.', 409, [{ field: 'academicSection', message: 'Section already has an HOD' }], 'DEPARTMENT_HAS_HOD');
    }
    user.academicSection = body.academicSection;
  }
  if (req.permission.scope !== 'all' && (body.role !== undefined || body.status !== undefined)) {
    throw new AppError('You cannot change your own role or status.', 400, undefined, 'SELF_CHANGE_BLOCKED');
  }
  if (String(user._id) === actor.id && (body.role !== undefined || body.status !== undefined)) {
    throw new AppError('You cannot change your own role or status.', 400, undefined, 'SELF_CHANGE_BLOCKED');
  }
  // Only admin accounts can be moved between admin roles. Teacher, HOD, student and applicant roles never change here.
  if (body.role !== undefined && body.role !== user.role && !ADMIN_CREATABLE_ROLES.includes(user.role)) {
    throw new AppError('The role of this account cannot be changed here.', 400, [{ field: 'role', message: 'Only admin accounts can change role' }], 'ROLE_CHANGE_BLOCKED');
  }
  // A Teacher / HOD registration becomes active only through Approve (staff registrations), never by setting the status.
  if (body.status === USER_STATUS.ACTIVE && user.registration && user.registration.state !== REGISTRATION_STATE.APPROVED) {
    throw new AppError('This registration has not been approved. Use Approve or Reject on the registration request.', 409, [{ field: 'status', message: 'Approve the registration instead' }], 'REGISTRATION_NOT_APPROVED');
  }
  for (const key of ['fullName', 'email', 'role', 'status']) if (body[key] !== undefined) user[key] = body[key];
  if (body.mobile !== undefined) user.mobile = blank(body.mobile);
  try {
    await user.save();
  } catch (err) {
    throw duplicate(err, { email: 'That email address is already used.', mobile: 'That mobile number is already used.' });
  }
  return user;
}

export async function deactivateUser(id, actorId) {
  const user = mongoose.isValidObjectId(id) ? await User.findById(id) : null;
  if (!user) throw notFound('User');
  if (String(user._id) === String(actorId)) throw new AppError('You cannot deactivate your own account.', 400, undefined, 'SELF_CHANGE_BLOCKED');
  if (user.role === ROLES.SUPER_ADMIN) {
    const activeSuperAdmins = await User.countDocuments({ role: ROLES.SUPER_ADMIN, status: USER_STATUS.ACTIVE });
    if (activeSuperAdmins <= 1) throw new AppError('The last active Super Admin cannot be deactivated.', 409, undefined, 'LAST_SUPER_ADMIN');
  }
  user.status = USER_STATUS.DEACTIVATED;
  await user.save();
  return user;
}

// ---- teachers ----
export const listTeachers = async (req, query) => list(
  Teacher,
  { ...scopeFilter(req, { ownerField: 'userId', departmentField: 'departmentId' }), ...(await sectionStaffFilter(req, 'userId')) },
  query,
  ['employeeNumber', 'designation'],
  { createdAt: -1 }
);

// Teacher and HOD accounts are NEVER created here: they come only from staff registration
// (POST /auth/staff-register) and its approval (/staff-registrations). See modules/staffRegistration.

export async function updateTeacher(req, id, body) {
  const teacher = mongoose.isValidObjectId(id) ? await Teacher.findById(id) : null;
  if (!teacher || !isInScope(req, teacher, { ownerField: 'userId', departmentField: 'departmentId' })) throw notFound('Teacher');
  if (req.permission.scope !== 'all') {
    const outside = Object.keys(body).filter((key) => !SELF_TEACHER_FIELDS.has(key));
    if (outside.length) throw new AppError('You can change only your own contact details.', 403, outside.map((field) => ({ field, message: 'Not allowed' })), 'FORBIDDEN');
  }
  // The role and department come from the approved registration; nobody reassigns them here.
  const locked = ['role', 'departmentId'].filter((key) => body[key] !== undefined);
  if (locked.length) {
    throw new AppError('The role and department of a teacher come from their approved registration and cannot be changed here.', 403, locked.map((field) => ({ field, message: 'Not allowed' })), 'FORBIDDEN');
  }
  const user = await User.findById(teacher.userId);
  if (!user) throw notFound('User');

  for (const key of ['fullName', 'email']) if (body[key] !== undefined) user[key] = body[key];
  if (body.mobile !== undefined) user.mobile = blank(body.mobile);
  for (const key of ['employeeNumber', 'designation', 'joiningDate', 'status']) if (body[key] !== undefined) teacher[key] = body[key];
  if (body.phone !== undefined) teacher.phone = blank(body.phone);

  try {
    await user.save();
    await teacher.save();
  } catch (err) {
    throw duplicate(err, {
      email: 'That email address is already used.',
      mobile: 'That mobile number is already used.',
      employeeNumber: 'That employee number is already used.',
    });
  }
  return teacher;
}

export async function deactivateTeacher(id) {
  const teacher = mongoose.isValidObjectId(id) ? await Teacher.findById(id) : null;
  if (!teacher) throw notFound('Teacher');
  teacher.status = TEACHER_STATUS.DEACTIVATED;
  await teacher.save();
  await User.updateOne({ _id: teacher.userId }, { $set: { status: USER_STATUS.DEACTIVATED } });
  return teacher;
}

// ---- departments ----
export const listDepartments = (query) => list(Department, query.isActive === undefined ? {} : { isActive: query.isActive }, query, ['code', 'name'], { code: 1 });

/*
  A department exists twice: once for the portals (Department) and once for the public
  website (WebsiteContent type "department"). The public page only lists a profile whose
  category is Arts, Commerce or Science, so these helpers keep the pair in step.
*/

function departmentProfilePayload(department, authorUserId) {
  const live = department.isActive !== false;
  return {
    type: 'department',
    title: department.name,
    category: department.stream || undefined,
    status: live ? WEBSITE_CONTENT_STATUS.PUBLISHED : WEBSITE_CONTENT_STATUS.DRAFT,
    isPublic: true,
    publishedAt: live ? new Date() : undefined,
    authorUserId,
    meta: { code: department.code, academicDepartmentId: String(department._id) },
  };
}

// The linked profile first; otherwise a legacy profile with the same title or web
// address, so re-creating an existing department reuses its page instead of adding one.
// Migrated profiles are titled "DEPARTMENT OF ENGLISH", so allow that prefix.
function departmentTitlePattern(name) {
  return new RegExp(`^(?:department of\\s+)?${escapeRegex(String(name).trim())}$`, 'i');
}

function findDepartmentProfile(department) {
  return WebsiteContent.findOne({
    type: 'department',
    $or: [
      { 'meta.academicDepartmentId': String(department._id) },
      {
        // A migrated profile that no academic department has claimed yet.
        'meta.academicDepartmentId': { $exists: false },
        $or: [
          { slug: slugify(department.name) },
          { title: departmentTitlePattern(department.name) },
        ],
      },
    ],
  });
}

function applyDepartmentToProfile(profile, department) {
  const meta = profile.meta ? Object.fromEntries(profile.meta) : {};
  meta.code = department.code;
  meta.academicDepartmentId = String(department._id);
  profile.meta = meta;
  // Keep the heading of an imported legacy page; rename a profile this flow created.
  if (!meta.legacyId) profile.title = department.name;
  if (department.stream) profile.category = department.stream;
  return profile;
}

async function syncDepartmentProfile(department, authorUserId, { createIfMissing = true } = {}) {
  const profile = await findDepartmentProfile(department);
  if (!profile) {
    return createIfMissing && authorUserId
      ? WebsiteContent.createWithSlug(departmentProfilePayload(department, authorUserId))
      : null;
  }
  applyDepartmentToProfile(profile, department);
  if (department.isActive === false) {
    profile.status = WEBSITE_CONTENT_STATUS.DRAFT;
  } else if (profile.status !== WEBSITE_CONTENT_STATUS.PUBLISHED) {
    profile.status = WEBSITE_CONTENT_STATUS.PUBLISHED;
    profile.publishedAt = profile.publishedAt || new Date();
  }
  await profile.save();
  return profile;
}

export async function createDepartment(body, authorUserId) {
  if (body.hodUserId) {
    throw new AppError('A new department has no HOD yet. The HOD registers for the department and is approved by the Super Admin.', 400, [{ field: 'hodUserId', message: 'Not allowed on create' }], 'INVALID_HOD');
  }
  let department;
  try {
    department = await Department.create(body);
  } catch (err) {
    throw duplicate(err, { code: 'That department code is already used.' });
  }
  try {
    await syncDepartmentProfile(department, authorUserId);
  } catch (err) {
    // Keep the two stores together: if the public profile cannot be saved, undo the department.
    await Department.deleteOne({ _id: department._id });
    throw err;
  }
  return department;
}

async function checkHod(hodUserId, departmentId) {
  const user = mongoose.isValidObjectId(hodUserId) ? await User.findById(hodUserId) : null;
  if (!user || user.role !== ROLES.HOD || user.status !== USER_STATUS.ACTIVE) throw new AppError('The HOD must be an approved, active Head of Department.', 400, [{ field: 'hodUserId', message: 'Choose an approved Head of Department' }], 'INVALID_HOD');
  if (!user.departmentId || String(user.departmentId) !== String(departmentId)) {
    throw new AppError('The HOD belongs to another department.', 400, [{ field: 'hodUserId', message: 'The HOD belongs to another department' }], 'INVALID_HOD');
  }
  return user;
}

export async function updateDepartment(id, body, authorUserId) {
  const department = mongoose.isValidObjectId(id) ? await Department.findById(id) : null;
  if (!department) throw notFound('Department');
  if (body.hodUserId) await checkHod(body.hodUserId, department._id);
  const departmentFields = [
    'code', 'name', 'stream', 'hodUserId', 'isActive',
    'tagline', 'summary', 'description', 'imageUrl', 'profileImageUrl',
    'location', 'contact', 'hod', 'stats', 'achievements', 'displayOrder',
  ];
  for (const key of departmentFields) if (body[key] !== undefined) department[key] = body[key];
  try {
    await department.save();
  } catch (err) {
    throw duplicate(err, { code: 'That department code is already used.' });
  }
  await syncDepartmentProfile(department, authorUserId);
  return department;
}

export async function deactivateDepartment(id, authorUserId) {
  const department = mongoose.isValidObjectId(id) ? await Department.findById(id) : null;
  if (!department) throw notFound('Department');
  const [users, programs] = await Promise.all([
    User.countDocuments({ departmentId: department._id, status: USER_STATUS.ACTIVE }),
    Program.countDocuments({ departmentId: department._id, isActive: true }),
  ]);
  if (users || programs) throw new AppError('Move or deactivate the department staff and programs first.', 409, undefined, 'DEPARTMENT_IN_USE');
  department.isActive = false;
  await department.save();
  await syncDepartmentProfile(department, authorUserId, { createIfMissing: false });
  return department;
}

// ---- academic years ----
export const listAcademicYears = (query) => list(AcademicYear, {}, query, ['label'], { startDate: -1 });

async function clearCurrentYear(exceptId) {
  const filter = { status: ACADEMIC_YEAR_STATUS.CURRENT };
  if (exceptId) filter._id = { $ne: exceptId };
  await AcademicYear.updateMany(filter, { $set: { status: ACADEMIC_YEAR_STATUS.CLOSED, isCurrent: false } });
}

export async function createAcademicYear(body) {
  if (body.status === ACADEMIC_YEAR_STATUS.CURRENT) await clearCurrentYear();
  try {
    const year = await AcademicYear.create(body);
    await Counter.seedForYear(year.label);
    return year;
  } catch (err) {
    throw duplicate(err, { label: 'That academic year already exists.' });
  }
}

export async function updateAcademicYear(id, body) {
  const year = mongoose.isValidObjectId(id) ? await AcademicYear.findById(id) : null;
  if (!year) throw notFound('Academic year');
  const previousLabel = year.label;
  if (body.status === ACADEMIC_YEAR_STATUS.CURRENT) await clearCurrentYear(year._id);
  for (const key of ['label', 'startDate', 'endDate', 'status']) if (body[key] !== undefined) year[key] = body[key];
  try {
    await year.save();
    if (year.label !== previousLabel) await Counter.seedForYear(year.label);
  } catch (err) {
    throw duplicate(err, { label: 'That academic year already exists.' });
  }
  return year;
}

// ---- programs ----
export function listPrograms(query) {
  const filter = {};
  if (query.isActive !== undefined) filter.isActive = query.isActive;
  if (query.departmentId) filter.departmentId = query.departmentId;
  if (query.level) filter.level = query.level;
  return list(Program, filter, query, ['name', 'code'], { name: 1 });
}

export async function createProgram(body) {
  await mustExist(Department, body.departmentId, 'Department');
  try {
    return await Program.create(body);
  } catch (err) {
    throw duplicate(err, { name: 'That program name is already used.', code: 'That program code is already used.' });
  }
}

export async function updateProgram(id, body) {
  const program = mongoose.isValidObjectId(id) ? await Program.findById(id) : null;
  if (!program) throw notFound('Program');
  if (body.departmentId !== undefined) await mustExist(Department, body.departmentId, 'Department');
  const programFields = [
    'name', 'code', 'departmentId', 'faculty', 'level', 'durationYears', 'isActive',
    'note', 'description', 'specialisation', 'displayDuration', 'displayOrder',
    'admissionContacts',
  ];
  for (const key of programFields) {
    if (body[key] !== undefined) program[key] = body[key];
  }
  try {
    await program.save();
  } catch (err) {
    throw duplicate(err, { name: 'That program name is already used.', code: 'That program code is already used.' });
  }
  return program;
}

export async function deactivateProgram(id) {
  const program = mongoose.isValidObjectId(id) ? await Program.findById(id) : null;
  if (!program) throw notFound('Program');
  program.isActive = false;
  await program.save();
  return program;
}

// ---- subjects ----
export function listSubjects(query) {
  const filter = {};
  if (query.isActive !== undefined) filter.isActive = query.isActive;
  if (query.programId) filter.programId = query.programId;
  if (query.semester) filter.semester = query.semester;
  if (query.category) filter.category = query.category;
  return list(Subject, filter, query, ['name', 'code'], { code: 1 });
}

export async function createSubject(body) {
  await mustExist(Program, body.programId, 'Program');
  try {
    return await Subject.create(body);
  } catch (err) {
    throw duplicate(err, { code: 'That subject code is already used in this class and semester.' });
  }
}

export async function updateSubject(id, body) {
  const subject = mongoose.isValidObjectId(id) ? await Subject.findById(id) : null;
  if (!subject) throw notFound('Subject');
  if (body.programId !== undefined) await mustExist(Program, body.programId, 'Program');
  for (const key of ['code', 'name', 'programId', 'semester', 'category', 'credits', 'maxInternal', 'maxExternal', 'countsForCgpa', 'isActive']) {
    if (body[key] !== undefined) subject[key] = body[key];
  }
  try {
    await subject.save();
  } catch (err) {
    throw duplicate(err, { code: 'That subject code is already used in this class and semester.' });
  }
  return subject;
}

export async function deactivateSubject(id) {
  const subject = mongoose.isValidObjectId(id) ? await Subject.findById(id) : null;
  if (!subject) throw notFound('Subject');
  subject.isActive = false;
  await subject.save();
  return subject;
}

// ---- toppers ----
export function listToppers(query) {
  const filter = {};
  if (query.isActive !== undefined) filter.isActive = query.isActive;
  if (query.stream) filter.stream = query.stream;
  if (query.departmentId) filter.departmentId = query.departmentId;
  return list(Topper, filter, query, ['name', 'subName', 'course', 'rank', 'award'], { displayOrder: 1, academicYear: -1, year: -1, name: 1 });
}

/** A department topper inherits its stream from the department it belongs to. */
async function resolveTopperScope(body) {
  if (!body.departmentId) return { departmentId: null, stream: body.stream || null };
  const department = await mustExist(Department, body.departmentId, 'Department');
  return { departmentId: department._id, stream: department.stream || null };
}

export async function createTopper(body) {
  const scope = await resolveTopperScope(body);
  return Topper.create({ ...body, ...scope });
}

export async function updateTopper(id, body) {
  const topper = mongoose.isValidObjectId(id) ? await Topper.findById(id) : null;
  if (!topper) throw notFound('Topper');

  if (body.departmentId !== undefined) {
    const scope = await resolveTopperScope(body);
    topper.departmentId = scope.departmentId;
    topper.stream = scope.stream;
  } else if (body.stream !== undefined && !topper.departmentId) {
    // A department topper always keeps the stream of its department. Only
    // stream-level toppers can be moved between streams directly.
    topper.stream = body.stream || null;
  }

  for (const key of ['name', 'subName', 'course', 'rank', 'marks', 'year', 'academicYear', 'semester', 'award', 'imageUrl', 'displayOrder', 'isActive']) {
    if (body[key] !== undefined) topper[key] = body[key];
  }
  await topper.save();
  return topper;
}

export async function deactivateTopper(id) {
  const topper = mongoose.isValidObjectId(id) ? await Topper.findById(id) : null;
  if (!topper) throw notFound('Topper');
  topper.isActive = false;
  await topper.save();
  return topper;
}

// ---- fee structures ----
export const listFeeStructures = (query) => list(
  FeeStructure,
  query.isActive === undefined ? {} : { isActive: query.isActive },
  query,
  ['classLabel', 'feeGroup', 'label'],
  { isActive: -1, updatedAt: -1, createdAt: -1 }
);

async function feeStructureReferenced(id) {
  const [payment, application, examForm] = await Promise.all([
    mongoose.model('Payment').exists({ feeStructureId: id }),
    mongoose.model('Application').exists({ feeStructureId: id }),
    mongoose.model('ExamForm').exists({ feeStructureId: id }),
  ]);
  return Boolean(payment || application || examForm);
}

export async function createFeeStructure(body) {
  await mustExist(AcademicYear, body.academicYearId, 'Academic year');
  await mustExist(Program, body.programId, 'Program');
  try {
    return await FeeStructure.create(body);
  } catch (err) {
    throw duplicate(err, {});
  }
}

export async function updateFeeStructure(id, body) {
  const fee = mongoose.isValidObjectId(id) ? await FeeStructure.findById(id) : null;
  if (!fee) throw notFound('Fee structure');
  if (body.academicYearId !== undefined) await mustExist(AcademicYear, body.academicYearId, 'Academic year');
  if (body.programId !== undefined) await mustExist(Program, body.programId, 'Program');

  const keys = ['purpose', 'academicYearId', 'programId', 'yearOfStudy', 'divisionType', 'feesCategory', 'heads', 'amountPaise', 'classLabel', 'feeGroup', 'label', 'isActive', 'effectiveFrom'];
  const next = {};
  for (const key of keys) next[key] = body[key] !== undefined ? body[key] : fee[key];
  next.yearOfStudy = next.yearOfStudy ?? 1;
  next.divisionType = next.divisionType ?? 'png';
  next.label = next.label ?? '';
  next.isActive = next.isActive ?? true;

  const referenced = await feeStructureReferenced(fee._id);
  const amountOrRuleChanged = ['purpose','academicYearId','programId','yearOfStudy','divisionType','feesCategory','heads','amountPaise'].some((k) => body[k] !== undefined);

  // Never mutate a referenced structure in place; create a new version so existing snapshots remain valid.
  if (referenced && amountOrRuleChanged) {
    fee.isActive = false;
    await fee.save();
    try {
      return await FeeStructure.create({
        purpose: next.purpose,
        academicYearId: next.academicYearId,
        programId: next.programId,
        yearOfStudy: next.yearOfStudy,
        divisionType: next.divisionType,
        feesCategory: next.feesCategory,
        heads: next.heads || [],
        amountPaise: next.amountPaise,
        unlistedSubjectIds: fee.unlistedSubjectIds,
        classLabel: next.classLabel,
        feeGroup: next.feeGroup,
        label: next.label,
        version: (fee.version || 1) + 1,
        effectiveFrom: body.effectiveFrom || new Date(),
        supersedesId: fee._id,
        isActive: next.isActive,
      });
    } catch (err) {
      fee.isActive = true;
      await fee.save().catch(() => {});
      throw duplicate(err, {});
    }
  }

  for (const key of keys) {
    if (body[key] !== undefined) fee[key] = body[key];
  }
  try {
    await fee.save();
  } catch (err) {
    throw duplicate(err, {});
  }
  return fee;
}

export async function deactivateFeeStructure(id) {
  const fee = mongoose.isValidObjectId(id) ? await FeeStructure.findById(id) : null;
  if (!fee) throw notFound('Fee structure');
  fee.isActive = false;
  await fee.save();
  return fee;
}

