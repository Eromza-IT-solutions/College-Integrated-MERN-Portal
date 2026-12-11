import mongoose from 'mongoose';
import AppError from '../../utils/AppError.js';
import Enquiry from '../../models/Enquiry.js';
import Department from '../../models/Department.js';
import Program from '../../models/Program.js';
import User from '../../models/User.js';
import Counter from '../../models/Counter.js';
import env from '../../config/env.js';
import { notify } from '../../services/notificationService.js';
import { sendEnquiryNotificationEmail } from '../../services/emailService.js';
import { getScope } from '../../services/permissionService.js';
import { activeHodsOf } from '../staffRegistration/staffRegistration.service.js';
import { sectionOfLevel, normalizeSection } from '../../utils/sectionScope.js';
import { getActor } from '../../middleware/requirePermission.js';
import { ROLES, USER_STATUS, STAFF_SECTION, ENQUIRY_STATUS, ENQUIRY_ROUTING } from '../../utils/constants.js';

/*
 * Public enquiry form -> MongoDB -> HOD notification.
 *
 * Routing (decided on the server; ids from the browser are only used to look records up):
 *   department + UG programme  -> the department's active UG HOD (or its All Sections HOD)
 *   department + PG programme  -> the department's active PG HOD (or its All Sections HOD)
 *   department, no programme   -> every active HOD of the department (UG and PG), each once
 *   "Other", or no eligible HOD -> every active Super Admin and Website Admin; status "needsAssignment"
 * The HOD lookup is activeHodsOf() from staff registration, so the same UG / PG / All Sections rules apply.
 */

const DUPLICATE_WINDOW_MS = 24 * 60 * 60 * 1000;

const ROLE_HOME = {
  [ROLES.HOD]: '/hod/enquiries',
  [ROLES.WEBSITE_ADMIN]: '/website-admin/enquiries',
  [ROLES.SUPER_ADMIN]: '/super-admin/enquiries',
};

const sameText = (text) => String(text || '').trim().replace(/\s+/g, ' ');
const dateText = (date) => new Date(date).toLocaleString('en-IN', {
  timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit',
});

/** Active departments and their active programmes, for the public form. Nothing private. */
export async function enquiryOptions() {
  const departments = await Department.find({ isActive: true }).select('name code').sort({ name: 1 }).lean();
  const ids = departments.map((d) => d._id);
  const programs = await Program.find({ isActive: true, departmentId: { $in: ids } }).select('name code level departmentId').sort({ name: 1 }).lean();
  return {
    departments: departments.map((d) => ({ id: String(d._id), name: d.name, code: d.code })),
    programs: programs.map((p) => ({ id: String(p._id), name: p.name, code: p.code, level: p.level, section: sectionOfLevel(p.level), departmentId: String(p.departmentId) })),
  };
}

/** Department / programme the visitor chose, checked against the database. */
async function resolveChoice({ departmentId, programId }) {
  if (departmentId === 'other') {
    if (programId) throw new AppError('Invalid request', 400, [{ field: 'programId', message: 'Choose a department first' }], 'VALIDATION_ERROR');
    return { department: null, program: null };
  }
  const department = mongoose.isValidObjectId(departmentId) ? await Department.findOne({ _id: departmentId, isActive: true }).lean() : null;
  if (!department) throw new AppError('Invalid request', 400, [{ field: 'departmentId', message: 'Please choose a department from the list' }], 'VALIDATION_ERROR');
  if (!programId) return { department, program: null };
  const program = mongoose.isValidObjectId(programId) ? await Program.findOne({ _id: programId, isActive: true }).lean() : null;
  if (!program || String(program.departmentId) !== String(department._id)) {
    throw new AppError('Invalid request', 400, [{ field: 'programId', message: 'Please choose a course of this department' }], 'VALIDATION_ERROR');
  }
  return { department, program };
}

/** Super Admins, plus Website Admins while their role still has the enquiries permission. */
async function fallbackRecipients() {
  const roles = [ROLES.SUPER_ADMIN];
  if (await getScope(ROLES.WEBSITE_ADMIN, 'enquiries', 'view')) roles.push(ROLES.WEBSITE_ADMIN);
  return User.find({ role: { $in: roles }, status: USER_STATUS.ACTIVE }).select('fullName email role').lean();
}

/** Who gets told about this enquiry, and how it is routed. */
export async function resolveRecipients(department, program) {
  if (department) {
    const section = program ? sectionOfLevel(program.level) : null;
    const hods = await activeHodsOf(department, section);
    if (hods.length) return { routing: ENQUIRY_ROUTING.HOD, recipients: hods };
  }
  return { routing: ENQUIRY_ROUTING.FALLBACK, recipients: await fallbackRecipients() };
}

async function nextReference(now) {
  const year = String(now.getUTCFullYear());
  const seq = await Counter.next(`enquiry:${year}`);
  return Counter.format({ prefix: 'ENQ', yearLabel: year, seq });
}

/**
 * Save a public enquiry and notify. Returns only what the visitor may see: the reference and the time.
 * Notifications and emails are best effort: if they fail, the enquiry is still saved.
 */
export async function submitEnquiry(body) {
  const { department, program } = await resolveChoice(body);
  const message = sameText(body.message);
  const email = body.email.trim().toLowerCase();

  // The same person sending the same message again (double click, resubmitting the page) within a day.
  const since = new Date(Date.now() - DUPLICATE_WINDOW_MS);
  const earlier = await Enquiry.findOne({ email, message, createdAt: { $gte: since } }).select('referenceNumber').lean();
  if (earlier) {
    throw new AppError(
      `We have already received this enquiry${earlier.referenceNumber ? ` (reference ${earlier.referenceNumber})` : ''}. The college will contact you soon.`,
      409, undefined, 'DUPLICATE_ENQUIRY'
    );
  }

  const { routing, recipients } = await resolveRecipients(department, program);
  const now = new Date();
  const row = await Enquiry.create({
    referenceNumber: await nextReference(now),
    name: body.name,
    email,
    phone: body.phone,
    subject: department ? (program?.name || department.name) : 'Other',
    message,
    departmentId: department?._id || null,
    programId: program?._id || null,
    section: program ? sectionOfLevel(program.level) : null,
    departmentName: department?.name || '',
    programName: program?.name || '',
    routing,
    notifiedUserIds: recipients.map((u) => u._id),
    status: routing === ENQUIRY_ROUTING.HOD ? ENQUIRY_STATUS.ASSIGNED : ENQUIRY_STATUS.NEEDS_ASSIGNMENT,
  });

  await announce(row, recipients);
  return { referenceNumber: row.referenceNumber, createdAt: row.createdAt };
}

/** In-app notification for every recipient (link to their own enquiries page), plus email to HODs. */
async function announce(row, recipients) {
  const departmentName = row.departmentName || 'Other / General';
  const course = row.programName || 'General enquiry';
  const submittedOn = dateText(row.createdAt);
  const prefix = row.routing === ENQUIRY_ROUTING.FALLBACK ? 'Needs assignment. ' : '';
  // Name, department, course and date only: no phone, email or message in the preview.
  const message = `${prefix}${row.referenceNumber}: ${row.name} - ${departmentName} - ${course}. Submitted ${submittedOn}.`;

  const byRole = new Map();
  for (const user of recipients) {
    const home = ROLE_HOME[user.role];
    if (!home) continue;
    if (!byRole.has(home)) byRole.set(home, []);
    byRole.get(home).push(user._id);
  }
  for (const [home, ids] of byRole) {
    await notify(ids, { title: 'New Student Enquiry', message, category: 'enquiry', link: `${home}?ref=${encodeURIComponent(row.referenceNumber)}` });
  }

  if (row.routing !== ENQUIRY_ROUTING.HOD) return;
  // sendEmail never throws and demo addresses are only printed, so this cannot fail the submission.
  // Not awaited: a slow SMTP server must not delay the visitor's answer.
  for (const hod of recipients) {
    if (!hod.email) continue;
    sendEnquiryNotificationEmail({
      to: hod.email,
      recipientName: hod.fullName || 'Head of Department',
      referenceNumber: row.referenceNumber,
      visitorName: row.name,
      departmentName,
      programName: row.programName,
      submittedOn,
      link: `${env.clientOrigin}${ROLE_HOME[ROLES.HOD]}?ref=${encodeURIComponent(row.referenceNumber)}`,
    }).catch(() => {});
  }
}

/* ------------------------------------------------------------------ */
/* Reading and handling (signed-in staff)                              */
/* ------------------------------------------------------------------ */

const MATCH_NOTHING = Object.freeze({ _id: { $in: [] } });

/**
 * Which enquiries the caller may reach.
 *   all        -> every enquiry (Super Admin, Website Admin)
 *   department -> their department; a UG or PG HOD also only sees that section plus department-wide enquiries
 * The department and section come from the signed-in account, never from the request.
 */
export function enquiryScope(req) {
  const scope = req.permission?.scope;
  if (scope === 'all') return {};
  if (scope !== 'department') return MATCH_NOTHING;
  const actor = getActor(req);
  if (!actor?.departmentId || !mongoose.isValidObjectId(actor.departmentId)) return MATCH_NOTHING;
  const filter = { departmentId: new mongoose.Types.ObjectId(actor.departmentId) };
  const section = normalizeSection(actor.section);
  if (section !== STAFF_SECTION.ALL) filter.section = { $in: [section, null] };
  return filter;
}

const escapeRegex = (text) => String(text).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Staff view of one enquiry. The list of notified users is left out. */
export function enquiryView(row) {
  const { notifiedUserIds: _notified, __v: _v, ...rest } = row;
  return rest;
}

export async function listEnquiries(req, q) {
  const filter = { ...enquiryScope(req) };
  if (q.status) filter.status = q.status;
  if (q.reference) filter.referenceNumber = q.reference;
  if (q.search) {
    const rx = new RegExp(escapeRegex(q.search), 'i');
    filter.$or = [{ referenceNumber: rx }, { name: rx }, { email: rx }, { departmentName: rx }, { programName: rx }];
  }
  const [rows, total] = await Promise.all([
    Enquiry.find(filter).sort({ createdAt: -1 }).skip((q.page - 1) * q.limit).limit(q.limit).lean(),
    Enquiry.countDocuments(filter),
  ]);
  return { rows: rows.map(enquiryView), total };
}

/** One enquiry inside the caller's scope. Outside it answers 404, so ids of other departments reveal nothing. */
export async function findEnquiry(req, id) {
  const row = mongoose.isValidObjectId(id) ? await Enquiry.findOne({ _id: id, ...enquiryScope(req) }).lean() : null;
  if (!row) throw new AppError('Enquiry not found', 404, undefined, 'NOT_FOUND');
  return row;
}

export async function updateEnquiry(req, id, { status, note }) {
  const current = await findEnquiry(req, id);
  const actor = getActor(req);
  const update = { $set: { handledByUserId: actor.id } };
  if (status) update.$set.status = status;
  if (note) update.$push = { notes: { text: note, byUserId: actor.id, byName: req.user?.fullName || '', at: new Date() } };
  const row = await Enquiry.findOneAndUpdate({ _id: current._id, ...enquiryScope(req) }, update, { new: true }).lean();
  if (!row) throw new AppError('Enquiry not found', 404, undefined, 'NOT_FOUND');
  return { row: enquiryView(row), previousStatus: current.status };
}
