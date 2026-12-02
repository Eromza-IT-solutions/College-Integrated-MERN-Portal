import express from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import asyncHandler from '../../utils/asyncHandler.js';
import AppError from '../../utils/AppError.js';
import Enquiry from '../../models/Enquiry.js';
import { ensureAuthenticated } from '../../middleware/authenticate.js';
import { requirePasswordChange } from '../../middleware/requirePasswordChange.js';
import { requirePermission, getActor } from '../../middleware/requirePermission.js';
import { createLimiter } from '../../middleware/rateLimiters.js';
import { ok, paged } from '../academics/academics.helpers.js';
import { parse } from '../staff/staff.validation.js';
import { auditSafe } from '../../services/auditService.js';
import { ENQUIRY_STATUS_VALUES } from '../../utils/constants.js';

// Public "Contact us" form. Anyone may send a message (rate limited); only staff with the
// `enquiries` permission can read and update them.
const router = express.Router();
const enquiryLimiter = createLimiter({ name: 'enquiry-ip', windowMs: 60 * 60 * 1000, limit: 10 });

const createBody = z.object({
  name: z.string().trim().min(2, 'Please enter your name').max(120),
  email: z.string().trim().email('Please enter a valid email address').max(200),
  phone: z.string().trim().regex(/^[0-9+\-\s]{0,20}$/, 'Please enter a valid phone number').optional().default(''),
  subject: z.string().trim().max(200).optional().default(''),
  message: z.string().trim().min(10, 'Please write at least 10 characters').max(3000),
  website: z.string().max(0, 'Invalid request').optional(), // honeypot: real people leave this hidden field empty
}).strict();
const listQuery = z.object({
  status: z.enum(ENQUIRY_STATUS_VALUES).optional(),
  page: z.coerce.number().int().min(1).max(100000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(30),
}).strict();
const updateBody = z.object({ status: z.enum(ENQUIRY_STATUS_VALUES) }).strict();

router.post('/', enquiryLimiter, asyncHandler(async (req, res) => {
  const { website: _honeypot, ...body } = parse(createBody, req.body);
  const row = await Enquiry.create(body);
  ok(req, res, { _id: row._id, createdAt: row.createdAt }, 201);
}));

router.get('/', ensureAuthenticated, requirePasswordChange, requirePermission('enquiries', 'view'), asyncHandler(async (req, res) => {
  const q = parse(listQuery, req.query);
  const filter = q.status ? { status: q.status } : {};
  const [rows, total] = await Promise.all([
    Enquiry.find(filter).sort({ createdAt: -1 }).skip((q.page - 1) * q.limit).limit(q.limit).lean(),
    Enquiry.countDocuments(filter),
  ]);
  ok(req, res, rows, 200, paged({ total, page: q.page, limit: q.limit }));
}));

router.patch('/:id', ensureAuthenticated, requirePasswordChange, requirePermission('enquiries', 'update'), asyncHandler(async (req, res) => {
  const { status } = parse(updateBody, req.body);
  const row = mongoose.isValidObjectId(req.params.id)
    ? await Enquiry.findByIdAndUpdate(req.params.id, { status, handledByUserId: getActor(req).id }, { new: true }).lean()
    : null;
  if (!row) throw new AppError('Enquiry not found', 404, undefined, 'NOT_FOUND');
  await auditSafe(req, { action: 'enquiryUpdated', entityType: 'enquiry', entityId: row._id, details: { status } });
  ok(req, res, row);
}));

export default router;
