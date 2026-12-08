import { z } from 'zod';
import AppError from '../../utils/AppError.js';
import asyncHandler from '../../utils/asyncHandler.js';
import AuditLog from '../../models/AuditLog.js';
import { AUDIT_OUTCOME, ROLES, REGISTRATION_STATE_VALUES, STAFF_SECTION_VALUES } from '../../utils/constants.js';
import { getActor } from '../../middleware/requirePermission.js';
import * as s from './staffRegistration.service.js';

const send = (req, res, data, status = 200) => {
  res.set('Cache-Control', 'no-store');
  res.status(status).json({ success: true, data, meta: { requestId: req.id } });
};
const audit = (req, fields) => AuditLog.record({ ip: req.ip, outcome: AUDIT_OUTCOME.SUCCESS, ...fields })
  .catch((err) => console.error('Could not write audit log:', err.message));

function parse(schema, value, message) {
  const r = schema.safeParse(value);
  if (!r.success) throw new AppError(message, 400, r.error.issues.map((i) => ({ field: i.path.join('.'), message: i.message })), 'VALIDATION_ERROR');
  return r.data;
}

// "User type" of the form. Only Teacher and HOD create an account.
const USER_TYPES = { teacher: ROLES.TEACHER, hod: ROLES.HOD, academicStaff: null, nonTeachingStaff: null };

const registerSchema = z.object({
  userType: z.enum(Object.keys(USER_TYPES)),
  departmentId: z.string().trim().min(1),
  section: z.enum(STAFF_SECTION_VALUES, { errorMap: () => ({ message: 'Please select your section: All Sections, U.G. or P.G.' }) }),
  fullName: z.string().trim().min(3).max(120),
  designation: z.string().trim().min(2).max(120),
  email: z.string().trim().email().max(254),
  mobile: z.string().trim().regex(/^[6-9]\d{9}$/, 'Enter a valid 10-digit mobile number'),
  dateOfBirth: z.string().trim().min(1).max(10),
  password: z.string().min(1).max(128),
}).strict();
const emailSchema = z.object({ email: z.string().trim().email().max(254) }).strict();
const verifySchema = z.object({
  email: z.string().trim().email().max(254),
  emailOtp: z.string().trim().regex(/^\d{6}$/, 'Enter the 6-digit code'),
  mobileOtp: z.string().trim().regex(/^\d{6}$/, 'Enter the 6-digit code'),
}).strict();
const listQuery = z.object({ state: z.enum(REGISTRATION_STATE_VALUES).optional() }).strict();
const rejectSchema = z.object({ reason: z.string().trim().max(500).optional().default('') }).strict();

// ---- public ----
export const departments = asyncHandler(async (req, res) => send(req, res, await s.listRegistrationDepartments()));

export const register = asyncHandler(async (req, res) => {
  const body = parse(registerSchema, req.body, 'Please fill in every field correctly.');
  const role = USER_TYPES[body.userType];
  if (!role) {
    throw new AppError('Online registration is available only for Teachers and Heads of Department. Other staff accounts are set up by the college office.', 400, [{ field: 'userType', message: 'Not available online' }], 'USER_TYPE_NOT_SUPPORTED');
  }
  const user = await s.registerStaff({ ...body, role });
  await audit(req, { actorUserId: user._id, action: 'staffRegistered', entityType: 'user', entityId: user._id, details: { role } });
  send(req, res, { message: 'We have emailed your OTP codes. Enter them to confirm your registration.' }, 201);
});

export const resend = asyncHandler(async (req, res) => {
  const { email } = parse(emailSchema, req.body, 'Enter a valid email address.');
  await s.resendStaffOtp(email);
  send(req, res, { message: 'New OTP codes have been sent to your email.' });
});

export const verify = asyncHandler(async (req, res) => {
  const body = parse(verifySchema, req.body, 'Enter both 6-digit codes.');
  const result = await s.verifyStaffOtp(body);
  await audit(req, { actorUserId: result.userId, action: 'staffRegistrationVerified', entityType: 'user', entityId: result.userId, details: { role: result.role } });
  const who = result.role === ROLES.HOD ? 'the Super Admin' : 'the Head of your department';
  send(req, res, { message: `Your details are verified. Your registration has been sent to ${who} for approval.` });
});

// ---- approvers (HOD for teachers of their department, Super Admin for HODs) ----
export const list = asyncHandler(async (req, res) => {
  send(req, res, await s.listStaffRegistrations(getActor(req), parse(listQuery, req.query, 'Invalid filter.')));
});

export const approve = asyncHandler(async (req, res) => {
  const row = await s.approveStaffRegistration(getActor(req), req.params.id);
  await audit(req, { actorUserId: req.user.id, action: 'staffRegistrationApproved', entityType: 'user', entityId: row._id, details: { role: row.role } });
  send(req, res, row);
});

export const reject = asyncHandler(async (req, res) => {
  const { reason } = parse(rejectSchema, req.body || {}, 'The reason is too long.');
  const row = await s.rejectStaffRegistration(getActor(req), req.params.id, reason);
  await audit(req, { actorUserId: req.user.id, action: 'staffRegistrationRejected', entityType: 'user', entityId: row._id, details: { role: row.role } });
  send(req, res, row);
});
