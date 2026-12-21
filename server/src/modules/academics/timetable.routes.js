import express from 'express';
import asyncHandler from '../../utils/asyncHandler.js';
import { requirePermission } from '../../middleware/requirePermission.js';
import { slotBody, slotUpdateBody, slotQuery, allocationBody, allocationQuery, idParam, parse } from './academics.validation.js';
import { createAllocation, updateAllocation, removeAllocation, listAllocations } from './allocations.service.js';
import { createSlot, updateSlot, listSlots, timetableReference, timetableYears } from './timetable.service.js';
import { z } from 'zod';
import AppError from '../../utils/AppError.js';
import { ok, paged } from './academics.helpers.js';

const router = express.Router();

// Lectures are added and changed only by the Head of Department, for their own department (scope "department").
// Everyone else is refused here, even if the permissions collection still holds an older broader rule
// (the Super Admin used to have timetable create/update with scope "all"; that was removed).
const hodOnly = (req, _res, next) => (req.permission?.scope === 'department'
  ? next()
  : next(new AppError('Only the Head of Department can change the timetable.', 403, undefined, 'FORBIDDEN')));

// GET /api/v1/timetable?programId=&semester=&dayOfWeek=&page=&limit=
router.get('/', requirePermission('timetable', 'view'), asyncHandler(async (req, res) => {
  const result = await listSlots(req, parse(slotQuery, req.query));
  ok(req, res, result.rows, 200, paged(result));
}));

// GET /api/v1/timetable/years   academic years for the year filter (student / teacher: only years they have a timetable in)
router.get('/years', requirePermission('timetable', 'view'), asyncHandler(async (req, res) => {
  ok(req, res, await timetableYears(req));
}));

// GET /api/v1/timetable/reference?programId=&semester=   dropdown data for the timetable form (HOD: own department only)
const referenceQuery = z.object({
  programId: z.string().regex(/^[a-f\d]{24}$/i, 'programId must be a valid id').optional(),
  semester: z.coerce.number().int().min(1).max(12).optional(),
}).strict();
router.get('/reference', requirePermission('timetable', 'create'), hodOnly, asyncHandler(async (req, res) => {
  ok(req, res, await timetableReference(req, parse(referenceQuery, req.query)));
}));

// ---- Subject allocation: which teacher takes which subject of a class division (the HOD decides, before the timetable) ----
// The same people manage it as the timetable, so it uses the timetable permission.
// GET /api/v1/timetable/allocations?academicYearId=&programId=&semester=&division=&teacherUserId=&page=&limit=
router.get('/allocations', requirePermission('timetable', 'create'), hodOnly, asyncHandler(async (req, res) => {
  const result = await listAllocations(req, parse(allocationQuery, req.query));
  ok(req, res, result.rows, 200, paged(result));
}));

// POST /api/v1/timetable/allocations   { academicYearId, programId, semester, division, subjectId, teacherUserId }
router.post('/allocations', requirePermission('timetable', 'create'), hodOnly, asyncHandler(async (req, res) => {
  ok(req, res, await createAllocation(req, parse(allocationBody, req.body)), 201);
}));

// PUT /api/v1/timetable/allocations/:id   the same fields; refused (409) while the allocation has lectures
router.put('/allocations/:id', requirePermission('timetable', 'update'), hodOnly, asyncHandler(async (req, res) => {
  ok(req, res, await updateAllocation(req, parse(idParam, req.params.id), parse(allocationBody, req.body)));
}));

// DELETE /api/v1/timetable/allocations/:id   refused (409) while the allocation has lectures
router.delete('/allocations/:id', requirePermission('timetable', 'update'), hodOnly, asyncHandler(async (req, res) => {
  ok(req, res, await removeAllocation(req, parse(idParam, req.params.id)));
}));

// POST /api/v1/timetable   { academicYearId, programId, semester, division, subjectId, teacherUserId, dayOfWeek, period, startTime?, endTime?, room? }
router.post('/', requirePermission('timetable', 'create'), hodOnly, asyncHandler(async (req, res) => {
  ok(req, res, await createSlot(req, parse(slotBody, req.body)), 201);
}));

// PATCH /api/v1/timetable/:id   { teacherUserId?, dayOfWeek?, period?, startTime?, endTime?, room?, isActive? }
router.patch('/:id', requirePermission('timetable', 'update'), hodOnly, asyncHandler(async (req, res) => {
  ok(req, res, await updateSlot(req, parse(idParam, req.params.id), parse(slotUpdateBody, req.body)));
}));

export default router;
