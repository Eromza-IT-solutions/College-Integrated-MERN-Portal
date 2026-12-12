import asyncHandler from '../../../utils/asyncHandler.js';
import AppError from '../../../utils/AppError.js';
import { searchAuditLogs } from './auditLogs.service.js';
import { revisionsFor } from '../../../services/revisionService.js';

// One row in the shape the client's Audit Logs screen reads: { _id, user, action, module, ip, createdAt }
// plus the extra fields (outcome, entity, details) for a details panel later.
function toClient(row) {
  const actor = row.actorUserId;
  return {
    _id: row._id,
    user: actor && actor.fullName ? { _id: actor._id, name: actor.fullName, role: actor.role } : null,
    action: row.action,
    module: row.entityType || 'System',
    outcome: row.outcome,
    entityType: row.entityType,
    entityId: row.entityId,
    ip: row.ip,
    details: row.details,
    createdAt: row.createdAt,
  };
}

// GET /api/v1/audit-logs?page=&limit=&action=&entityType=&entityId=&actorUserId=&outcome=&from=&to=
const listAuditLogs = asyncHandler(async (req, res) => {
  const { rows, total, page, limit } = await searchAuditLogs(req.query);
  res.json({
    success: true,
    data: rows.map(toClient),
    meta: { page, limit, total, totalPages: Math.ceil(total / limit), requestId: req.id },
  });
});

const OBJECT_ID = /^[a-f\d]{24}$/i;

// GET /api/v1/audit-logs/revisions?entityType=marks&entityId=...
// The saved versions of one record (before/after snapshots), newest first. Same permission as the audit screen.
const listRevisions = asyncHandler(async (req, res) => {
  const { entityType, entityId } = req.query;
  if (typeof entityType !== 'string' || !entityType.trim()) {
    throw new AppError('entityType is required', 400, [{ field: 'entityType', message: 'entityType is required' }], 'VALIDATION_ERROR');
  }
  if (typeof entityId !== 'string' || !OBJECT_ID.test(entityId)) {
    throw new AppError('entityId is not a valid id', 400, [{ field: 'entityId', message: 'entityId is not a valid id' }], 'VALIDATION_ERROR');
  }
  const requested = Number(req.query.limit);
  const limit = Number.isInteger(requested) && requested > 0 ? Math.min(requested, 100) : 50;
  const rows = await revisionsFor(entityType.trim(), entityId, { limit });
  res.json({ success: true, data: rows, meta: { limit, total: rows.length, requestId: req.id } });
});

export { listAuditLogs, listRevisions };
