import express from 'express';
import { z } from 'zod';
import asyncHandler from '../../utils/asyncHandler.js';
import { ensureAuthenticated } from '../../middleware/authenticate.js';
import { requirePasswordChange } from '../../middleware/requirePasswordChange.js';
import { requirePermission } from '../../middleware/requirePermission.js';
import { createLimiter } from '../../middleware/rateLimiters.js';
import { ok, paged } from '../academics/academics.helpers.js';
import { parse } from '../staff/staff.validation.js';
import { auditSafe } from '../../services/auditService.js';
import { ENQUIRY_STATUS_VALUES } from '../../utils/constants.js';
import * as service from './enquiries.service.js';

// Public "Contact / Enquiry" form. Anyone may send an enquiry (rate limited); the HOD of the chosen department
// is notified (see enquiries.service.js). Only staff with the `enquiries` permission can read and update them,
// each within their own scope (a HOD: their department and section).
const router = express.Router();
const enquiryLimiter = createLimiter({ name: 'enquiry-ip', windowMs: 60 * 60 * 1000, limit: 10 });

// Plain text only: no markup characters in names (the message itself is stored as text and shown as text).
const plainName = /^[^<>{}]*$/;

const createBody = z.object({
  name: z.string().trim().min(2, 'Please enter your name').max(120).regex(plainName, 'Please enter a valid name'),
  email: z.string().trim().email('Please enter a valid email address').max(200),
  phone: z.string().trim()
    .transform((v) => v.replace(/[\s-]/g, '').replace(/^(\+91|0091)/, ''))
    .pipe(z.string().regex(/^[6-9]\d{9}$/, 'Please enter a valid 10-digit mobile number')),
  // An academic department id, or "other" for a general enquiry.
  departmentId: z.string().trim().min(1, 'Please choose a department').max(40),
  programId: z.string().trim().max(40).optional().transform((v) => v || undefined),
  message: z.string().trim().min(10, 'Please write at least 10 characters').max(3000),
  website: z.string().max(0, 'Invalid request').optional(), // honeypot: real people leave this hidden field empty
}).strict();

const listQuery = z.object({
  status: z.enum(ENQUIRY_STATUS_VALUES).optional(),
  reference: z.string().trim().max(40).optional(),
  search: z.string().trim().max(100).optional(),
  page: z.coerce.number().int().min(1).max(100000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(30),
}).strict();

const updateBody = z.object({
  status: z.enum(ENQUIRY_STATUS_VALUES).optional(),
  note: z.string().trim().min(1).max(2000).optional(),
}).strict().refine((b) => b.status || b.note, 'Send a status or a note');

const staff = [ensureAuthenticated, requirePasswordChange];

// Departments and programmes for the form (public, read-only, active records only).
router.get('/options', asyncHandler(async (req, res) => {
  ok(req, res, await service.enquiryOptions());
}));

router.post('/', enquiryLimiter, asyncHandler(async (req, res) => {
  const { website: _honeypot, ...body } = parse(createBody, req.body);
  ok(req, res, await service.submitEnquiry(body), 201);
}));

router.get('/', ...staff, requirePermission('enquiries', 'view'), asyncHandler(async (req, res) => {
  const q = parse(listQuery, req.query);
  const { rows, total } = await service.listEnquiries(req, q);
  ok(req, res, rows, 200, paged({ total, page: q.page, limit: q.limit }));
}));

router.get('/:id', ...staff, requirePermission('enquiries', 'view'), asyncHandler(async (req, res) => {
  ok(req, res, service.enquiryView(await service.findEnquiry(req, req.params.id)));
}));

router.patch('/:id', ...staff, requirePermission('enquiries', 'update'), asyncHandler(async (req, res) => {
  const body = parse(updateBody, req.body);
  const { row, previousStatus } = await service.updateEnquiry(req, req.params.id, body);
  await auditSafe(req, {
    action: 'enquiryUpdated', entityType: 'enquiry', entityId: row._id,
    details: { status: row.status, previousStatus, noteAdded: Boolean(body.note) },
  });
  ok(req, res, row);
}));

export default router;
