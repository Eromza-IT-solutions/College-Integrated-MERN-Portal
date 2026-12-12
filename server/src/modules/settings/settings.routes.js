import express from 'express';
import { z } from 'zod';
import asyncHandler from '../../utils/asyncHandler.js';
import SystemSetting, { WEBSITE_SETTING_DEFAULTS } from '../../models/SystemSetting.js';
import { requirePermission, getActor } from '../../middleware/requirePermission.js';
import { ok } from '../academics/academics.helpers.js';
import { parse } from '../staff/staff.validation.js';
import { auditSafe } from '../../services/auditService.js';
import { ROLE_VALUES } from '../../utils/constants.js';

// Portal settings (Super Admin -> System Settings). One document, created with defaults on first read.
const router = express.Router();
const updateBody = z.object({
  general: z.object({
    collegeName: z.string().trim().min(2).max(200),
    academicYear: z.string().trim().regex(/^\d{4}-\d{2}$/, 'Academic year must look like 2026-27'),
    defaultRole: z.enum(ROLE_VALUES),
  }).partial().strict().optional(),
  security: z.object({
    twoFactor: z.boolean(),
    sessionTimeoutMinutes: z.union([z.literal(15), z.literal(30), z.literal(60), z.literal(120)]),
    minPasswordLength: z.union([z.literal(8), z.literal(10), z.literal(12)]),
    lockout: z.boolean(),
  }).partial().strict().optional(),
  notifications: z.object({ email: z.boolean(), sms: z.boolean(), admissions: z.boolean(), reports: z.boolean() }).partial().strict().optional(),
  backup: z.object({ autoBackup: z.boolean(), frequency: z.enum(['daily', 'weekly', 'monthly']) }).partial().strict().optional(),
  website: z.object({
    ignouContactName: z.string().trim().max(160),
    ignouContactPhone: z.string().trim().max(30),
    admissionHours: z.string().trim().max(80),
    whatsappNumber: z.string().trim().max(20),
    collegeAddress: z.string().trim().max(400),
  }).partial().strict().optional(),
}).strict();

async function current() {
  const doc = await SystemSetting.findOneAndUpdate({ key: 'system' }, { $setOnInsert: { key: 'system' } }, { upsert: true, new: true, setDefaultsOnInsert: true }).lean();
  return { ...doc, website: { ...WEBSITE_SETTING_DEFAULTS, ...(doc.website ?? {}) } };
}

router.get('/', requirePermission('systemSettings', 'view'), asyncHandler(async (req, res) => ok(req, res, await current())));

router.put('/', requirePermission('systemSettings', 'update'), asyncHandler(async (req, res) => {
  const body = parse(updateBody, req.body);
  await current();
  const set = { updatedByUserId: getActor(req).id };
  for (const [section, values] of Object.entries(body)) {
    for (const [key, value] of Object.entries(values || {})) set[`${section}.${key}`] = value;
  }
  const saved = await SystemSetting.findOneAndUpdate({ key: 'system' }, { $set: set }, { new: true, runValidators: true }).lean();
  await auditSafe(req, { action: 'systemSettingsUpdated', entityType: 'systemSetting', entityId: saved._id, details: { changed: Object.keys(set).filter((k) => k !== 'updatedByUserId') } });
  ok(req, res, await current());
}));

export default router;
