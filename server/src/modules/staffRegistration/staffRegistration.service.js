// Teacher and HOD self-registration, email/mobile codes, and the approval hierarchy:
//   Teacher registration -> approved/rejected by the HOD of the SELECTED department only.
//   HOD registration     -> approved/rejected by a Super Admin only.
// Teacher and HOD accounts are created ONLY here (the Super Admin and HOD cannot create them directly).
// Until approval the account stays status "pending", which login and every protected request refuse
// (see auth.service.js checkCredentials and middleware/authenticate.js).
import crypto from 'crypto';
import mongoose from 'mongoose';
import AppError from '../../utils/AppError.js';
import env from '../../config/env.js';
import User from '../../models/User.js';
import Teacher from '../../models/Teacher.js';
import Department from '../../models/Department.js';
import Counter from '../../models/Counter.js';
import { hashPassword } from '../../utils/password.js';
import { validatePassword } from '../../utils/passwordPolicy.js';
import { notify } from '../../services/notificationService.js';
import {
  canEmail,
  sendStaffRegistrationOtpEmail,
  sendStaffRegistrationRequestEmail,
  sendStaffRegistrationDecisionEmail,
} from '../../services/emailService.js';
import { ROLES, ROLE_LABELS, USER_STATUS, TEACHER_STATUS, REGISTRATION_STATE, STAFF_REGISTRATION_RULES, STAFF_SECTION_LABELS } from '../../utils/constants.js';
import { normalizeSection, overlappingSections, sectionsOverlap } from '../../utils/sectionScope.js';

const RULES = STAFF_REGISTRATION_RULES;
const roleLabel = (role) => (role === ROLES.HOD ? 'Head of Department' : ROLE_LABELS[role] || role);
const emailUnavailable = () => new AppError('We could not send the email right now. Please try again later or contact the college office.', 503, undefined, 'EMAIL_UNAVAILABLE');

// ---- one-time codes: 6 digits, stored only as keyed hashes ----
const newCode = () => String(crypto.randomInt(0, 1000000)).padStart(6, '0');
const hashCode = (userId, kind, code) => crypto.createHmac('sha256', env.sessionSecret).update(`staff-otp:${userId}:${kind}:${code}`).digest('hex');
const sameHash = (a, b) => typeof a === 'string' && typeof b === 'string' && a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));

function freshOtp(userId) {
  const emailCode = newCode();
  const mobileCode = newCode();
  return {
    codes: { emailCode, mobileCode },
    otp: {
      emailHash: hashCode(userId, 'email', emailCode),
      mobileHash: hashCode(userId, 'mobile', mobileCode),
      expiresAt: new Date(Date.now() + RULES.otpMinutes * 60000),
      attempts: 0,
      sentAt: new Date(),
    },
  };
}

// "21/05/1990" -> "1990-05-21", checking it is a real date and the person is old enough.
export function parseDateOfBirth(text, now = new Date()) {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(String(text || '').trim());
  if (!m) return { error: 'Enter your birth date as DD/MM/YYYY.' };
  const [, dd, mm, yyyy] = m.map(Number);
  const d = new Date(Date.UTC(yyyy, mm - 1, dd));
  if (d.getUTCFullYear() !== yyyy || d.getUTCMonth() !== mm - 1 || d.getUTCDate() !== dd) return { error: 'Enter a real date in the format DD/MM/YYYY.' };
  if (d > now) return { error: 'Birth date cannot be in the future.' };
  let age = now.getUTCFullYear() - yyyy;
  if (now.getUTCMonth() < mm - 1 || (now.getUTCMonth() === mm - 1 && now.getUTCDate() < dd)) age -= 1;
  if (age < RULES.minAgeYears) return { error: `Staff members must be at least ${RULES.minAgeYears} years old.` };
  return { value: `${m[3]}-${m[2]}-${m[1]}` };
}

// ---- who approves ----
/**
 * Active HOD users of a department (the one linked on the department first).
 * With a section, only HODs whose section overlaps it: a U.G. teacher is approved by a U.G. or an All Sections HOD.
 * A department can have one HOD per section (U.G. and P.G.), or one All Sections HOD.
 */
export async function activeHodsOf(department, section = null) {
  const hods = await User.find({ role: ROLES.HOD, departmentId: department._id, status: USER_STATUS.ACTIVE }).lean();
  const linkedFirst = hods.sort((a, b) => Number(String(b._id) === String(department.hodUserId)) - Number(String(a._id) === String(department.hodUserId)));
  return section ? linkedFirst.filter((h) => sectionsOverlap(h.academicSection, section)) : linkedFirst;
}

const sectionLabel = (section) => STAFF_SECTION_LABELS[normalizeSection(section)];

const activeSuperAdmins = () => User.find({ role: ROLES.SUPER_ADMIN, status: USER_STATUS.ACTIVE }).lean();

/** Departments shown in the registration form (public). */
export async function listRegistrationDepartments() {
  const depts = await Department.find({ isActive: true }).sort({ name: 1 }).lean();
  const rows = [];
  for (const d of depts) {
    const hods = await activeHodsOf(d);
    // hodSections: which sections already have an approved HOD (a HOD of ALL covers both).
    rows.push({ _id: d._id, code: d.code, name: d.name, hasHod: hods.length > 0, hodSections: [...new Set(hods.map((h) => normalizeSection(h.academicSection)))] });
  }
  return rows;
}

// ---- step 1: the form ----
/**
 * body: { role: 'teacher' | 'hod', departmentId, section, fullName, designation, email, mobile, dateOfBirth (DD/MM/YYYY), password }
 * Creates a pending account and emails the two codes. Nothing is approved here.
 */
export async function registerStaff(body) {
  const email = body.email.trim().toLowerCase();
  const mobile = String(body.mobile).trim();

  const department = mongoose.isValidObjectId(body.departmentId) ? await Department.findOne({ _id: body.departmentId, isActive: true }).lean() : null;
  if (!department) throw new AppError('Please select your department.', 400, [{ field: 'departmentId', message: 'Department not found' }], 'INVALID_DEPARTMENT');

  const hods = await activeHodsOf(department, body.section);
  if (body.role === ROLES.TEACHER && hods.length === 0) {
    throw new AppError(
      `This department has no approved Head of Department for ${sectionLabel(body.section)} yet, so teacher registrations cannot be reviewed. Please try again later or contact the college office.`,
      409, [{ field: 'departmentId', message: 'No approved HOD' }], 'NO_DEPARTMENT_HOD'
    );
  }
  if (body.role === ROLES.HOD && hods.length > 0) {
    throw new AppError(`This department already has an approved Head of Department for ${sectionLabel(body.section)}.`, 409, [{ field: 'departmentId', message: 'Department already has an HOD' }], 'DEPARTMENT_HAS_HOD');
  }

  const dob = parseDateOfBirth(body.dateOfBirth);
  if (dob.error) throw new AppError(dob.error, 400, [{ field: 'dateOfBirth', message: dob.error }], 'VALIDATION_ERROR');
  const weak = validatePassword(body.password, email);
  if (weak) throw new AppError(weak, 400, [{ field: 'password', message: weak }], 'WEAK_PASSWORD');

  // One account per email and per mobile. An unconfirmed or rejected registration may be started again.
  const existing = await User.find({ $or: [{ email }, { mobile }] }).select('email mobile registration').lean();
  for (const u of existing) {
    const state = u.registration?.state;
    if (state === REGISTRATION_STATE.OTP_PENDING || state === REGISTRATION_STATE.REJECTED) continue;
    if (state === REGISTRATION_STATE.AWAITING_APPROVAL) {
      throw new AppError('A registration with these details is already waiting for approval.', 409, undefined, 'REGISTRATION_PENDING');
    }
    const field = u.email === email ? 'email' : 'mobile';
    const message = field === 'email' ? 'That email address is already registered.' : 'That mobile number is already registered.';
    throw new AppError(message, 409, [{ field, message }], 'ALREADY_REGISTERED');
  }
  if (!(await canEmail(email)).ok) throw emailUnavailable();
  if (existing.length) await User.deleteMany({ _id: { $in: existing.map((u) => u._id) } });

  const _id = new mongoose.Types.ObjectId();
  const { codes, otp } = freshOtp(_id);
  let user;
  try {
    user = await User.create({
      _id,
      fullName: body.fullName.trim(),
      email,
      mobile,
      passwordHash: await hashPassword(body.password),
      role: body.role,
      departmentId: department._id,
      academicSection: body.section, // ALL, UG or PG: limits what this teacher / HOD can reach once approved
      status: USER_STATUS.PENDING,
      registration: {
        state: REGISTRATION_STATE.OTP_PENDING,
        requestedRole: body.role,
        designation: body.designation?.trim(),
        section: body.section,
        dateOfBirth: dob.value,
        submittedAt: new Date(),
        otp,
      },
    });
  } catch (err) {
    if (err?.code === 11000) {
      const field = err.keyPattern?.mobile ? 'mobile' : 'email';
      const message = field === 'email' ? 'That email address is already registered.' : 'That mobile number is already registered.';
      throw new AppError(message, 409, [{ field, message }], 'ALREADY_REGISTERED');
    }
    throw err;
  }

  const delivery = await sendStaffRegistrationOtpEmail({ to: email, fullName: user.fullName, ...codes, validMinutes: RULES.otpMinutes });
  if (!delivery.sent && delivery.reason !== 'demo') {
    await User.deleteOne({ _id: user._id });
    throw emailUnavailable();
  }
  return user;
}

const findOtpPending = (email) => User.findOne({ email: String(email).trim().toLowerCase(), 'registration.state': REGISTRATION_STATE.OTP_PENDING })
  .select('+registration.otp');

/** Send new codes (the old ones stop working). */
export async function resendStaffOtp(email) {
  const user = await findOtpPending(email);
  if (!user) throw new AppError('No registration is waiting for confirmation with this email. Please fill in the form again.', 404, undefined, 'REGISTRATION_NOT_FOUND');
  const sentAt = user.registration.otp?.sentAt;
  if (sentAt && Date.now() - sentAt.getTime() < RULES.resendSeconds * 1000) {
    throw new AppError(`Please wait ${RULES.resendSeconds} seconds before asking for new codes.`, 429, undefined, 'TOO_SOON');
  }
  if (!(await canEmail(user.email)).ok) throw emailUnavailable();
  const { codes, otp } = freshOtp(user._id);
  user.registration.otp = otp;
  await user.save();
  const delivery = await sendStaffRegistrationOtpEmail({ to: user.email, fullName: user.fullName, ...codes, validMinutes: RULES.otpMinutes });
  if (!delivery.sent && delivery.reason !== 'demo') throw emailUnavailable();
  return user;
}

// ---- step 2: the codes ----
/** Check both codes. On success the request goes to the approver: the department's HOD (teacher) or the Super Admins (HOD). */
export async function verifyStaffOtp({ email, emailOtp, mobileOtp }) {
  const user = await findOtpPending(email);
  const otp = user?.registration?.otp;
  if (!user || !otp) throw new AppError('These codes are not valid. Please request new codes.', 400, undefined, 'INVALID_OTP');
  if (otp.attempts >= RULES.otpMaxAttempts) throw new AppError('Too many wrong codes. Please request new codes.', 429, undefined, 'TOO_MANY_ATTEMPTS');
  if (!otp.expiresAt || otp.expiresAt < new Date()) throw new AppError('These codes have expired. Please request new codes.', 400, undefined, 'OTP_EXPIRED');

  const emailOk = sameHash(otp.emailHash, hashCode(user._id, 'email', String(emailOtp)));
  const mobileOk = sameHash(otp.mobileHash, hashCode(user._id, 'mobile', String(mobileOtp)));
  if (!emailOk || !mobileOk) {
    await User.updateOne({ _id: user._id }, { $inc: { 'registration.otp.attempts': 1 } });
    const errors = [];
    if (!mobileOk) errors.push({ field: 'mobileOtp', message: 'Wrong mobile OTP' });
    if (!emailOk) errors.push({ field: 'emailOtp', message: 'Wrong email OTP' });
    throw new AppError('The OTP you entered is not correct. Please check and try again.', 400, errors, 'INVALID_OTP');
  }

  const now = new Date();
  await User.updateOne(
    { _id: user._id, 'registration.state': REGISTRATION_STATE.OTP_PENDING },
    {
      $set: { 'registration.state': REGISTRATION_STATE.AWAITING_APPROVAL, 'registration.verifiedAt': now, emailVerifiedAt: now },
      $unset: { 'registration.otp': '' },
    }
  );
  await notifyApprovers(user);
  return { userId: user._id, role: user.role };
}

async function notifyApprovers(user) {
  const department = await Department.findById(user.departmentId).lean();
  const isHod = user.role === ROLES.HOD;
  const approvers = isHod ? await activeSuperAdmins() : (department ? await activeHodsOf(department, user.academicSection) : []);
  const link = `${env.clientOrigin}${isHod ? '/super-admin/users' : '/hod/teachers'}`;
  await notify(approvers.map((a) => a._id), {
    title: `New ${roleLabel(user.role)} registration`,
    message: `${user.fullName} registered as ${roleLabel(user.role)} in ${department?.name || 'your department'} (${sectionLabel(user.academicSection)}) and is waiting for your approval.`,
    category: 'general',
    link: isHod ? '/super-admin/users' : '/hod/teachers',
  });
  for (const a of approvers) {
    sendStaffRegistrationRequestEmail({ to: a.email, approverName: a.fullName, applicantName: user.fullName, roleLabel: roleLabel(user.role), departmentName: department?.name || '', link });
  }
}

// ---- step 3: the approver ----
/** HOD: teacher registrations of their own department whose section overlaps theirs. Super Admin: HOD registrations. */
function scopeFor(actor) {
  if (actor.role === ROLES.HOD) {
    const sections = overlappingSections(actor.section);
    return { role: ROLES.TEACHER, departmentId: new mongoose.Types.ObjectId(actor.departmentId), ...(sections ? { academicSection: { $in: sections } } : {}) };
  }
  if (actor.role === ROLES.SUPER_ADMIN) return { role: ROLES.HOD };
  throw new AppError('You cannot review staff registrations.', 403, undefined, 'FORBIDDEN');
}

export async function listStaffRegistrations(actor, { state } = {}) {
  const filter = { ...scopeFor(actor), 'registration.state': state || { $ne: REGISTRATION_STATE.OTP_PENDING } };
  const rows = await User.find(filter).populate('departmentId', 'code name').sort({ 'registration.submittedAt': -1 }).limit(500).lean();
  return rows.map(toRegistrationView);
}

export function toRegistrationView(u) {
  const dept = u.departmentId && typeof u.departmentId === 'object' && u.departmentId.name ? u.departmentId : null;
  return {
    _id: u._id,
    fullName: u.fullName,
    email: u.email,
    mobile: u.mobile || '',
    role: u.role,
    status: u.status,
    departmentId: dept ? dept._id : u.departmentId,
    departmentName: dept?.name || '',
    departmentCode: dept?.code || '',
    state: u.registration?.state,
    designation: u.registration?.designation || '',
    section: u.academicSection || u.registration?.section || '',
    submittedAt: u.registration?.submittedAt || null,
    verifiedAt: u.registration?.verifiedAt || null,
    decidedAt: u.registration?.decidedAt || null,
    rejectionReason: u.registration?.rejectionReason || '',
  };
}

/** Load a registration the actor may decide, or fail. Out-of-scope requests look like "not found". */
async function loadForDecision(actor, id) {
  const user = mongoose.isValidObjectId(id) ? await User.findOne({ _id: id, ...scopeFor(actor) }) : null;
  if (!user || !user.registration) throw new AppError('Registration not found', 404, undefined, 'NOT_FOUND');
  if (String(user._id) === String(actor.id)) throw new AppError('You cannot decide your own registration.', 403, undefined, 'FORBIDDEN');
  if (user.registration.state !== REGISTRATION_STATE.AWAITING_APPROVAL) {
    throw new AppError(`This registration is ${user.registration.state === REGISTRATION_STATE.OTP_PENDING ? 'not confirmed by email yet' : 'already decided'}.`, 409, undefined, 'NOT_AWAITING_APPROVAL');
  }
  return user;
}

async function nextEmployeeNumber() {
  for (;;) {
    const seq = await Counter.next('employee:staff-registration');
    const candidate = Counter.format({ prefix: 'EMP', seq, width: 5 });
    if (!(await Teacher.exists({ employeeNumber: candidate }))) return candidate;
  }
}

export async function approveStaffRegistration(actor, id) {
  const user = await loadForDecision(actor, id);
  const department = await Department.findById(user.departmentId);
  if (!department || !department.isActive) throw new AppError('The department of this registration is no longer active.', 409, undefined, 'INVALID_DEPARTMENT');

  if (user.role === ROLES.HOD) {
    const others = (await activeHodsOf(department, user.academicSection)).filter((h) => String(h._id) !== String(user._id));
    if (others.length) throw new AppError(`This department already has an approved Head of Department for ${sectionLabel(user.academicSection)}.`, 409, undefined, 'DEPARTMENT_HAS_HOD');
  }

  // The staff profile (Teacher model is used for teachers and HODs alike).
  let createdProfile = null;
  if (!(await Teacher.exists({ userId: user._id }))) {
    createdProfile = await Teacher.create({
      userId: user._id,
      employeeNumber: await nextEmployeeNumber(),
      departmentId: user.departmentId,
      designation: user.registration.designation || roleLabel(user.role),
      phone: user.mobile || null,
      status: TEACHER_STATUS.ACTIVE,
    });
  }
  try {
    const res = await User.updateOne(
      { _id: user._id, 'registration.state': REGISTRATION_STATE.AWAITING_APPROVAL },
      { $set: { status: USER_STATUS.ACTIVE, 'registration.state': REGISTRATION_STATE.APPROVED, 'registration.decidedAt': new Date(), 'registration.decidedByUserId': actor.id } }
    );
    if (res.modifiedCount !== 1) throw new AppError('This registration was already decided.', 409, undefined, 'NOT_AWAITING_APPROVAL');
  } catch (err) {
    if (createdProfile) await Teacher.deleteOne({ _id: createdProfile._id }).catch(() => {});
    throw err;
  }
  // The department's linked HOD stays the first approved one; a second-section HOD is linked only if none is.
  if (user.role === ROLES.HOD && !(await User.exists({ _id: department.hodUserId, role: ROLES.HOD, status: USER_STATUS.ACTIVE }))) {
    await Department.updateOne({ _id: department._id }, { $set: { hodUserId: user._id } });
  }

  await notify(user._id, { title: 'Registration approved', message: `Your ${roleLabel(user.role)} registration was approved.`, category: 'general', link: user.role === ROLES.HOD ? '/hod/dashboard' : '/teacher/dashboard' });
  sendStaffRegistrationDecisionEmail({ to: user.email, fullName: user.fullName, roleLabel: roleLabel(user.role), approved: true, loginLink: `${env.clientOrigin}/login` });
  return toRegistrationView(await User.findById(user._id).populate('departmentId', 'code name').lean());
}

export async function rejectStaffRegistration(actor, id, reason = '') {
  const user = await loadForDecision(actor, id);
  const res = await User.updateOne(
    { _id: user._id, 'registration.state': REGISTRATION_STATE.AWAITING_APPROVAL },
    { $set: { 'registration.state': REGISTRATION_STATE.REJECTED, 'registration.decidedAt': new Date(), 'registration.decidedByUserId': actor.id, 'registration.rejectionReason': reason } }
  );
  if (res.modifiedCount !== 1) throw new AppError('This registration was already decided.', 409, undefined, 'NOT_AWAITING_APPROVAL');
  sendStaffRegistrationDecisionEmail({ to: user.email, fullName: user.fullName, roleLabel: roleLabel(user.role), approved: false, reason });
  return toRegistrationView(await User.findById(user._id).populate('departmentId', 'code name').lean());
}
