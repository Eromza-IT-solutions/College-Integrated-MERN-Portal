import express from 'express';
import multer from 'multer';
import { z } from 'zod';
import asyncHandler from '../../utils/asyncHandler.js';
import AppError from '../../utils/AppError.js';
import Student from '../../models/Student.js';
import Application from '../../models/Application.js';
import AdmissionDocument from '../../models/AdmissionDocument.js';
import { requirePermission, getActor } from '../../middleware/requirePermission.js';
import { validateUploadedFile } from '../../utils/imageValidation.js';
import { deleteStoredFile, readStoredFile, saveStudentPhoto } from '../../utils/fileStore.js';
import { auditSafe } from '../../services/auditService.js';
import { DOCUMENT_RULES } from '../../utils/constants.js';
import { parse } from './students.validation.js';

// The signed-in student's own self-service data. Every route works only on the caller's own Student record,
// so there is no id in the URL and no way to reach another student's data.
const router = express.Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: DOCUMENT_RULES.maxBytes, files: 1 } });
const ok = (req, res, data, status = 200) => res.status(status).json({ success: true, data, meta: { requestId: req.id } });

async function ownStudent(req, projection = '') {
  const student = await Student.findOne({ userId: getActor(req).id }).select(projection);
  if (!student) throw new AppError('No student record found for this account', 404, undefined, 'NOT_FOUND');
  return student;
}

const own = requirePermission('students', 'view');
const ownUpdate = requirePermission('students', 'update');
const studentOnly = (req, _res, next) => (req.permission.scope === 'own' ? next() : next(new AppError('Only a student can use this', 403, undefined, 'FORBIDDEN')));

// GET /students/me/profile — personal details from the student's own admission application.
router.get('/me/profile', own, studentOnly, asyncHandler(async (req, res) => {
  const student = await ownStudent(req, '+photoKey');
  const application = await Application.findById(student.applicationId);
  const documents = await AdmissionDocument.find({ applicationId: student.applicationId }).select('type status').lean();
  const s = application?.student || {};
  const p = application?.parent || {};
  const address = s.address || {};
  res.set('Cache-Control', 'no-store');
  ok(req, res, {
    abcId: student.abcId || application?.abcId || null,
    hasPhoto: Boolean(student.photoKey),
    personal: {
      fullName: s.fullName || null,
      birthDate: s.birthDate || null,
      gender: s.gender || null,
      bloodGroup: s.bloodGroup || null,
      casteCategory: s.casteCategory || null,
      nationality: s.nationality || null,
    },
    guardian: {
      fatherName: p.fatherFullName || null,
      motherName: p.motherFirstName || null,
      contact: p.fatherMobile || p.motherMobile || null,
    },
    address: {
      line1: [address.line1, address.line2].filter(Boolean).join(', ') || null,
      city: address.taluka || address.location || null,
      district: address.district || null,
      state: address.state || null,
      pincode: address.pincode || null,
    },
    documents: documents.map((d) => ({ type: d.type, status: d.status })),
  });
}));

// PATCH /students/me/abc-id { abcId } — 12-digit Academic Bank of Credits ID. Given once: after that it is read-only
// for the student (the one on their admission application counts too). Sending the same ID again is harmless.
const abcBody = z.object({ abcId: z.string().trim().regex(/^\d{12}$/, 'ABC ID must be exactly 12 digits') }).strict();
router.patch('/me/abc-id', ownUpdate, studentOnly, asyncHandler(async (req, res) => {
  const { abcId } = parse(abcBody, req.body);
  const student = await ownStudent(req);
  const saved = student.abcId || (await Application.findById(student.applicationId).select('abcId').lean())?.abcId || null;
  if (saved && saved !== abcId) {
    throw new AppError('Your ABC ID is already saved and cannot be changed. Contact the college office if it is wrong.', 409);
  }
  if (saved === abcId) return ok(req, res, { abcId });
  student.abcId = abcId;
  await student.save();
  await auditSafe(req, { action: 'studentAbcIdUpdated', entityType: 'student', entityId: student._id });
  ok(req, res, { abcId: student.abcId });
}));

// POST /students/me/photo (multipart "file") — passport photo, JPEG only, kept in private shared storage (GridFS).
router.post('/me/photo', ownUpdate, studentOnly, (req, res, next) => upload.single('file')(req, res, (err) => {
  if (!err) return next();
  const message = err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE' ? 'File is too large' : 'Could not read the uploaded file';
  return next(new AppError(message, 400, [{ field: 'file', message }], 'VALIDATION_ERROR'));
}), asyncHandler(async (req, res) => {
  let meta;
  try {
    meta = validateUploadedFile(req.file);
  } catch (err) {
    throw new AppError(err.message || 'Invalid photo', 400, [{ field: 'file', message: err.message }], 'VALIDATION_ERROR');
  }
  if (meta.mimeType !== 'image/jpeg') throw new AppError('Only JPEG / JPG photos are accepted', 400, [{ field: 'file', message: 'Only JPEG / JPG photos are accepted' }], 'VALIDATION_ERROR');

  const student = await ownStudent(req, '+photoKey');
  // Shared storage (GridFS bucket "studentFiles") unless DOCUMENT_STORAGE=local; see utils/fileStore.js.
  const storageKey = await saveStudentPhoto({ studentId: student._id, buffer: req.file.buffer });
  const previous = student.photoKey;
  student.photoKey = storageKey;
  await student.save();
  if (previous) await deleteStoredFile(previous).catch(() => {});
  await auditSafe(req, { action: 'studentPhotoUploaded', entityType: 'student', entityId: student._id, details: { sizeBytes: meta.sizeBytes } });
  ok(req, res, { hasPhoto: true, sizeBytes: meta.sizeBytes, width: meta.width, height: meta.height }, 201);
}));

// GET /students/me/photo — the student's own photo (never public).
router.get('/me/photo', own, studentOnly, asyncHandler(async (req, res) => {
  const student = await ownStudent(req, '+photoKey');
  const bytes = student.photoKey ? await readStoredFile(student.photoKey) : null;
  if (!bytes) throw new AppError('No photo uploaded yet', 404, undefined, 'NOT_FOUND');
  res.set({ 'Content-Type': 'image/jpeg', 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' });
  res.send(bytes);
}));

export default router;
