import express from 'express';
import asyncHandler from '../../utils/asyncHandler.js';
import AppError from '../../utils/AppError.js';
import { DEPARTMENT_STREAMS } from '../../utils/constants.js';
import { publicCatalog, publicDepartment, publicToppers } from './catalog.service.js';

// The public academic catalog: departments and the programmes they offer.
// No login. Subjects are deliberately not exposed: they are internal academic data.
function buildRouter() {
  const router = express.Router();
  const ok = (res, data, status = 200) => res.status(status).json({ success: true, data });
  // Ignore anything that is not one of the three public streams.
  const streamFilter = (value) => (DEPARTMENT_STREAMS.includes(value) ? value : undefined);

  router.get('/departments', asyncHandler(async (req, res) => {
    const stream = typeof req.query.stream === 'string' ? streamFilter(req.query.stream.trim()) : undefined;
    res.set('Cache-Control', 'public, max-age=60');
    ok(res, await publicCatalog({ stream }));
  }));

  router.get('/toppers', asyncHandler(async (req, res) => {
    const stream = typeof req.query.stream === 'string' ? streamFilter(req.query.stream.trim()) : undefined;
    // Always re-checked, so a topper the Website Admin changes shows on the next page load.
    res.set('Cache-Control', 'public, no-cache');
    ok(res, await publicToppers({ stream }));
  }));

  router.get('/departments/:identifier', asyncHandler(async (req, res) => {
    const department = await publicDepartment(req.params.identifier);
    if (!department) throw new AppError('Department not found', 404);
    res.set('Cache-Control', 'public, max-age=60');
    ok(res, department);
  }));

  return router;
}

export default buildRouter;
