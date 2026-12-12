import express from 'express';
import { requirePermission } from '../../../middleware/requirePermission.js';
import { listAuditLogs, listRevisions } from './auditLogs.controller.js';

const router = express.Router();

// The permission matrix gives "auditLogs: view" to superAdmin only.
router.get('/', requirePermission('auditLogs', 'view'), listAuditLogs);
// Saved versions of a single record (marks, attendance, teaching plans, website content). Same permission as above.
router.get('/revisions', requirePermission('auditLogs', 'view'), listRevisions);

export default router;
