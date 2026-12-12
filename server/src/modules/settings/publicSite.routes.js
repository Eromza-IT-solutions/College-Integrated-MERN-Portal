import express from 'express';
import asyncHandler from '../../utils/asyncHandler.js';
import SystemSetting, { WEBSITE_SETTING_DEFAULTS } from '../../models/SystemSetting.js';
import { ok } from '../academics/academics.helpers.js';

// Public contact details used by the website. Read-only and unauthenticated so the
// public pages can show them without a session. Editable from System Settings.
const router = express.Router();

router.get('/', asyncHandler(async (req, res) => {
  const doc = await SystemSetting.findOneAndUpdate(
    { key: 'system' },
    { $setOnInsert: { key: 'system' } },
    { upsert: true, new: true, setDefaultsOnInsert: true },
  ).lean();
  ok(req, res, { ...WEBSITE_SETTING_DEFAULTS, ...(doc.website ?? {}) });
}));

export default router;
