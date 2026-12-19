import express from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import asyncHandler from '../../utils/asyncHandler.js';
import AppError from '../../utils/AppError.js';
import EnquiryContact, { courseKeyOf } from '../../models/EnquiryContact.js';
import Program from '../../models/Program.js';
import Department from '../../models/Department.js';
import { ensureAuthenticated } from '../../middleware/authenticate.js';
import { requirePasswordChange } from '../../middleware/requirePasswordChange.js';
import { requirePermission, getActor } from '../../middleware/requirePermission.js';
import { ok } from '../academics/academics.helpers.js';
import { parse } from '../staff/staff.validation.js';
import { auditSafe } from '../../services/auditService.js';
import { sectionOfLevel } from '../../utils/sectionScope.js';
import { STAFF_SECTION } from '../../utils/constants.js';

// The Contact page's "Course Name / In-charge / Contact" table.
//   GET  /enquiry-contacts          public: active rows only, in display order
//   GET  /enquiry-contacts/manage   Website Admin / Super Admin: every row, with the linked programme
//   POST /enquiry-contacts          add a row
//   PATCH /enquiry-contacts/:id     edit a row, or set isActive to hide / show it
//   DELETE /enquiry-contacts/:id    remove a row for good (deactivating keeps it; the audit log keeps what was deleted)
const router = express.Router();

const objectId = (field) => z.string().trim().refine((v) => mongoose.isValidObjectId(v), `Invalid ${field}`);
// 10-digit Indian number (mobile or landline with STD code); spaces, dashes and a +91 prefix are removed.
const phoneNumber = z.string().trim()
  .transform((v) => v.replace(/[\s-]/g, '').replace(/^(\+91|0091)/, ''))
  .pipe(z.string().regex(/^[2-9]\d{9}$/, 'Each contact must be a valid 10-digit phone number'));
const personName = z.string().trim().min(2, 'Each in-charge name needs at least 2 characters').max(120).regex(/^[^<>{}]*$/, 'Invalid name');

const fields = {
  courseName: z.string().trim().min(2, 'Enter the course name').max(160).regex(/^[^<>{}]*$/, 'Invalid course name'),
  section: z.enum([STAFF_SECTION.UG, STAFF_SECTION.PG]).optional(),
  programId: objectId('programId').nullable().optional(),
  departmentId: objectId('departmentId').nullable().optional(),
  inCharges: z.array(personName).min(1, 'Add at least one in-charge').max(6),
  contacts: z.array(phoneNumber).min(1, 'Add at least one contact number').max(6),
  displayOrder: z.coerce.number().int().min(0).max(9999).optional(),
  isActive: z.boolean().optional(),
};
const createBody = z.object(fields).strict();
const updateBody = z.object(fields).partial().strict().refine((b) => Object.keys(b).length > 0, 'Send at least one field to change');

const publicView = (r) => ({
  id: String(r._id), courseName: r.courseName, section: r.section, inCharges: r.inCharges, contacts: r.contacts, displayOrder: r.displayOrder,
});

/**
 * Fill in section / department from the linked programme, so a programme row always sits in the right tab.
 * Without a programme the section must be given (it decides the tab).
 */
async function resolveLinks(body, current = {}) {
  const out = { ...body };
  const programId = body.programId !== undefined ? body.programId : current.programId;
  if (programId) {
    const program = await Program.findById(programId).select('level departmentId').lean();
    if (!program) throw new AppError('Invalid request', 400, [{ field: 'programId', message: 'Programme not found' }], 'VALIDATION_ERROR');
    const section = sectionOfLevel(program.level);
    if (body.section && body.section !== section) {
      throw new AppError('Invalid request', 400, [{ field: 'section', message: `This programme is ${section === STAFF_SECTION.PG ? 'Post Graduate' : 'Undergraduate'}` }], 'VALIDATION_ERROR');
    }
    out.section = section;
    out.departmentId = program.departmentId;
  } else if (body.programId === null) {
    out.programId = null;
    if (body.departmentId === undefined) out.departmentId = null; // the department came from the programme
  }
  if (!programId && body.departmentId && !(await Department.exists({ _id: body.departmentId }))) {
    throw new AppError('Invalid request', 400, [{ field: 'departmentId', message: 'Department not found' }], 'VALIDATION_ERROR');
  }
  if (!out.section && !current.section) {
    throw new AppError('Invalid request', 400, [{ field: 'section', message: 'Choose Undergraduate or Post Graduate' }], 'VALIDATION_ERROR');
  }
  return out;
}

const duplicateError = () => new AppError('This course is already in the contact list for that level.', 409, [{ field: 'courseName', message: 'Already listed' }], 'DUPLICATE_CONTACT');

async function checkDuplicate(courseName, section, exceptId = null) {
  const filter = { section, courseKey: courseKeyOf(courseName) };
  if (exceptId) filter._id = { $ne: exceptId };
  if (await EnquiryContact.exists(filter)) throw duplicateError();
}

const auth = [ensureAuthenticated, requirePasswordChange];

router.get('/', asyncHandler(async (req, res) => {
  const rows = await EnquiryContact.find({ isActive: true }).sort({ section: 1, displayOrder: 1, courseName: 1 }).lean();
  ok(req, res, rows.map(publicView));
}));

router.get('/manage', ...auth, requirePermission('enquiryContacts', 'view'), asyncHandler(async (req, res) => {
  const rows = await EnquiryContact.find().sort({ section: 1, displayOrder: 1, courseName: 1 })
    .populate('programId', 'name code level').populate('departmentId', 'name code').lean();
  ok(req, res, rows.map((r) => ({
    ...publicView(r),
    isActive: r.isActive,
    program: r.programId ? { id: String(r.programId._id), name: r.programId.name, code: r.programId.code, level: r.programId.level } : null,
    department: r.departmentId ? { id: String(r.departmentId._id), name: r.departmentId.name, code: r.departmentId.code } : null,
    updatedAt: r.updatedAt,
  })));
}));

router.post('/', ...auth, requirePermission('enquiryContacts', 'create'), asyncHandler(async (req, res) => {
  const body = await resolveLinks(parse(createBody, req.body));
  await checkDuplicate(body.courseName, body.section);
  const actorId = getActor(req).id;
  let row;
  try {
    row = await EnquiryContact.create({ ...body, createdBy: actorId, updatedBy: actorId });
  } catch (err) {
    if (err?.code === 11000) throw duplicateError();
    throw err;
  }
  await auditSafe(req, { action: 'enquiryContactCreated', entityType: 'enquiryContact', entityId: row._id, details: { courseName: row.courseName, section: row.section } });
  ok(req, res, publicView(row), 201);
}));

router.patch('/:id', ...auth, requirePermission('enquiryContacts', 'update'), asyncHandler(async (req, res) => {
  const row = mongoose.isValidObjectId(req.params.id) ? await EnquiryContact.findById(req.params.id) : null;
  if (!row) throw new AppError('Contact not found', 404, undefined, 'NOT_FOUND');
  const raw = parse(updateBody, req.body);
  const body = await resolveLinks(raw, row);
  const nextName = body.courseName ?? row.courseName;
  const nextSection = body.section ?? row.section;
  if (nextName !== row.courseName || nextSection !== row.section) await checkDuplicate(nextName, nextSection, row._id);
  for (const key of ['courseName', 'section', 'programId', 'departmentId', 'inCharges', 'contacts', 'displayOrder', 'isActive']) {
    if (body[key] !== undefined) row[key] = body[key];
  }
  row.updatedBy = getActor(req).id;
  try {
    await row.save();
  } catch (err) {
    if (err?.code === 11000) throw duplicateError();
    throw err;
  }
  await auditSafe(req, { action: 'enquiryContactUpdated', entityType: 'enquiryContact', entityId: row._id, details: { fields: Object.keys(raw), isActive: row.isActive } });
  ok(req, res, { ...publicView(row), isActive: row.isActive });
}));

router.delete('/:id', ...auth, requirePermission('enquiryContacts', 'delete'), asyncHandler(async (req, res) => {
  const row = mongoose.isValidObjectId(req.params.id) ? await EnquiryContact.findByIdAndDelete(req.params.id).lean() : null;
  if (!row) throw new AppError('Contact not found', 404, undefined, 'NOT_FOUND');
  // The public row is kept in the log, so a deletion can be traced and the row typed in again if needed.
  await auditSafe(req, { action: 'enquiryContactDeleted', entityType: 'enquiryContact', entityId: row._id, details: { ...publicView(row), isActive: row.isActive } });
  ok(req, res, { id: String(row._id) });
}));

export default router;
