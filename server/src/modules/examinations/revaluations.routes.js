import express from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import asyncHandler from '../../utils/asyncHandler.js';
import AppError from '../../utils/AppError.js';
import Revaluation from '../../models/Revaluation.js';
import Result from '../../models/Result.js';
import { requirePermission, getActor } from '../../middleware/requirePermission.js';
import { ok, paged, studentOfActor, isStudent } from '../academics/academics.helpers.js';
import { parse } from '../staff/staff.validation.js';
import { auditSafe } from '../../services/auditService.js';
import { notify } from '../../services/notificationService.js';
import { REVALUATION_STATUS, REVALUATION_STATUS_VALUES, REVALUATION_FEE_PAISE } from '../../utils/constants.js';

// Revaluation requests: a student asks for subjects of their own PUBLISHED result to be re-checked;
// the Examination Admin approves or rejects each request.
const router = express.Router();
const objectId = (label) => z.string().regex(/^[a-f\d]{24}$/i, `${label} is not a valid id`);
const createBody = z.object({
  resultId: objectId('resultId'),
  subjectIds: z.array(objectId('subjectId')).min(1, 'Select at least one subject').max(20),
  reason: z.string().trim().min(10, 'Please give a reason (at least 10 characters)').max(500),
}).strict();
const decisionBody = z.object({
  approve: z.boolean({ required_error: 'approve is required' }),
  note: z.string().trim().max(300).optional().default(''),
}).strict().superRefine((b, ctx) => {
  if (!b.approve && !b.note) ctx.addIssue({ code: 'custom', path: ['note'], message: 'Give a reason for rejecting the request' });
});
const listQuery = z.object({
  status: z.enum(REVALUATION_STATUS_VALUES).optional(),
  page: z.coerce.number().int().min(1).max(100000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(50),
}).strict();

router.get('/', requirePermission('revaluations', 'view'), asyncHandler(async (req, res) => {
  const q = parse(listQuery, req.query);
  const filter = q.status ? { status: q.status } : {};
  if (req.permission.scope === 'own') {
    if (!isStudent(req)) throw new AppError('Only a student has revaluation requests', 403, undefined, 'FORBIDDEN');
    filter.studentId = (await studentOfActor(req))._id;
  }
  const [rows, total] = await Promise.all([
    Revaluation.find(filter).sort({ createdAt: -1 }).skip((q.page - 1) * q.limit).limit(q.limit).lean(),
    Revaluation.countDocuments(filter),
  ]);
  ok(req, res, rows, 200, paged({ total, page: q.page, limit: q.limit }));
}));

router.post('/', requirePermission('revaluations', 'create'), asyncHandler(async (req, res) => {
  const body = parse(createBody, req.body);
  if (!isStudent(req)) throw new AppError('Only a student can request revaluation', 403, undefined, 'FORBIDDEN');
  const student = await studentOfActor(req);
  const result = await Result.findOne({ _id: body.resultId, studentId: student._id, isPublished: true }).lean();
  if (!result) throw new AppError('Result not found', 404, undefined, 'NOT_FOUND');

  const lines = new Map((result.lines || []).map((l) => [String(l.subjectId), l]));
  const missing = body.subjectIds.filter((id) => !lines.has(id));
  if (missing.length) throw new AppError('Every subject must be part of this result', 400, undefined, 'VALIDATION_ERROR');

  const created = [];
  for (const subjectId of [...new Set(body.subjectIds)]) {
    const line = lines.get(subjectId);
    try {
      const row = await Revaluation.create({
        studentId: student._id, studentUserId: getActor(req).id, resultId: result._id, examId: result.examId, subjectId,
        code: line.code, name: line.name, marksBefore: line.total ?? null, reason: body.reason, feeAmountPaise: REVALUATION_FEE_PAISE,
      });
      created.push(row.toObject());
    } catch (err) {
      if (err?.code === 11000) throw new AppError(`Revaluation for ${line.name || 'this subject'} has already been requested`, 409, undefined, 'DUPLICATE');
      throw err;
    }
  }
  await auditSafe(req, { action: 'revaluationRequested', entityType: 'revaluation', details: { resultId: result._id, subjects: created.length } });
  ok(req, res, created, 201);
}));

router.post('/:id/decision', requirePermission('revaluations', 'approve'), asyncHandler(async (req, res) => {
  const { approve, note } = parse(decisionBody, req.body);
  const row = mongoose.isValidObjectId(req.params.id) ? await Revaluation.findById(req.params.id) : null;
  if (!row) throw new AppError('Revaluation request not found', 404, undefined, 'NOT_FOUND');
  if (row.status !== REVALUATION_STATUS.SUBMITTED) throw new AppError('This request has already been decided', 409, undefined, 'ALREADY_DECIDED');
  row.status = approve ? REVALUATION_STATUS.APPROVED : REVALUATION_STATUS.REJECTED;
  row.decidedByUserId = getActor(req).id;
  row.decidedAt = new Date();
  row.decisionNote = note;
  await row.save();
  await auditSafe(req, { action: approve ? 'revaluationApproved' : 'revaluationRejected', entityType: 'revaluation', entityId: row._id, details: { note } });
  await notify(row.studentUserId, { title: `Revaluation ${approve ? 'approved' : 'rejected'}`, message: `${row.name || 'Subject'}: ${note || (approve ? 'Approved for re-checking.' : '')}`, category: 'result', link: '/student/examinations' });
  ok(req, res, row.toObject());
}));

export default router;
