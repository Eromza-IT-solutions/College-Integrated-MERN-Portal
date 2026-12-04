import express from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import asyncHandler from '../../utils/asyncHandler.js';
import AppError from '../../utils/AppError.js';
import Notification from '../../models/Notification.js';
import { requirePermission, getActor } from '../../middleware/requirePermission.js';
import { ok, paged } from '../academics/academics.helpers.js';
import { parse } from '../staff/staff.validation.js';

// The signed-in user's own notifications (bell + notifications page). Every role reads only its own rows.
const router = express.Router();
const listQuery = z.object({
  unread: z.enum(['true', 'false']).optional(),
  page: z.coerce.number().int().min(1).max(100000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(30),
}).strict();

router.get('/', requirePermission('notifications', 'view'), asyncHandler(async (req, res) => {
  const q = parse(listQuery, req.query);
  const userId = getActor(req).id;
  const filter = { userId, ...(q.unread === 'true' ? { readAt: null } : {}) };
  const [rows, total, unread] = await Promise.all([
    Notification.find(filter).sort({ createdAt: -1 }).skip((q.page - 1) * q.limit).limit(q.limit).lean(),
    Notification.countDocuments(filter),
    Notification.countDocuments({ userId, readAt: null }),
  ]);
  ok(req, res, rows, 200, { ...paged({ total, page: q.page, limit: q.limit }), unread });
}));

router.post('/read-all', requirePermission('notifications', 'view'), asyncHandler(async (req, res) => {
  const result = await Notification.updateMany({ userId: getActor(req).id, readAt: null }, { $set: { readAt: new Date() } });
  ok(req, res, { updated: result.modifiedCount });
}));

router.post('/:id/read', requirePermission('notifications', 'view'), asyncHandler(async (req, res) => {
  const { id } = req.params;
  const row = mongoose.isValidObjectId(id)
    ? await Notification.findOneAndUpdate({ _id: id, userId: getActor(req).id }, { $set: { readAt: new Date() } }, { new: true }).lean()
    : null;
  if (!row) throw new AppError('Notification not found', 404, undefined, 'NOT_FOUND');
  ok(req, res, row);
}));

export default router;
