// Approving Teacher / HOD registrations. Mounted at /api/v1/staff-registrations (login required).
// The public steps (form, codes) live under /api/v1/auth/staff-register (see auth.routes.js).
//   GET  /                 HOD: teacher registrations of own department. Super Admin: HOD registrations.
//   POST /:id/approve      HOD approves a teacher of own department; Super Admin approves an HOD.
//   POST /:id/reject       { reason? }
import express from 'express';
import { authorizeRole } from '../../middleware/authorize.js';
import { ROLES } from '../../utils/constants.js';
import * as c from './staffRegistration.controller.js';

const router = express.Router();
router.use(authorizeRole(ROLES.HOD, ROLES.SUPER_ADMIN));
router.get('/', c.list);
router.post('/:id/approve', c.approve);
router.post('/:id/reject', c.reject);

export default router;
