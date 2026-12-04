import express from 'express';
import asyncHandler from '../../utils/asyncHandler.js';
import { requirePermission } from '../../middleware/requirePermission.js';
import { ok, paged } from '../academics/academics.helpers.js';
import * as v from './staff.validation.js';
import * as s from './staff.service.js';

// Staff-side modules. Mounted in routes/index.js:
//   /leaves  /exam-duties  /assignments  /faculty-attendance  /department-records
const list = (fn, schema) => asyncHandler(async (req, res) => {
  const result = await fn(req, v.parse(schema, req.query));
  ok(req, res, result.rows, 200, paged(result));
});
const id = (req) => v.parse(v.idParam, req.params.id);

export const leavesRouter = express.Router();
leavesRouter.get('/', requirePermission('leaves', 'view'), list(s.listLeaves, v.leaveListQuery));
leavesRouter.post('/', requirePermission('leaves', 'create'), asyncHandler(async (req, res) => ok(req, res, await s.applyLeave(req, v.parse(v.leaveCreateBody, req.body)), 201)));
leavesRouter.post('/:id/cancel', requirePermission('leaves', 'update'), asyncHandler(async (req, res) => ok(req, res, await s.cancelLeave(req, id(req)))));
leavesRouter.post('/:id/decision', requirePermission('leaves', 'approve'), asyncHandler(async (req, res) => ok(req, res, await s.decideLeave(req, id(req), v.parse(v.leaveDecisionBody, req.body)))));

export const examDutiesRouter = express.Router();
examDutiesRouter.get('/', requirePermission('examDuties', 'view'), list(s.listDuties, v.dutyListQuery));
examDutiesRouter.post('/', requirePermission('examDuties', 'create'), asyncHandler(async (req, res) => ok(req, res, await s.assignDuty(req, v.parse(v.dutyCreateBody, req.body)), 201)));
examDutiesRouter.post('/:id/acknowledge', requirePermission('examDuties', 'update'), asyncHandler(async (req, res) => ok(req, res, await s.acknowledgeDuty(req, id(req)))));
examDutiesRouter.delete('/:id', requirePermission('examDuties', 'delete'), asyncHandler(async (req, res) => ok(req, res, await s.removeDuty(req, id(req)))));

export const assignmentsRouter = express.Router();
assignmentsRouter.get('/', requirePermission('assignments', 'view'), list(s.listAssignments, v.assignmentListQuery));
assignmentsRouter.post('/', requirePermission('assignments', 'create'), asyncHandler(async (req, res) => ok(req, res, await s.createAssignment(req, v.parse(v.assignmentCreateBody, req.body)), 201)));
assignmentsRouter.put('/:id/submissions/:studentId', requirePermission('assignments', 'update'), asyncHandler(async (req, res) => {
  ok(req, res, await s.gradeSubmission(req, id(req), v.parse(v.idParam, req.params.studentId), v.parse(v.assignmentGradeBody, req.body)));
}));

export const facultyAttendanceRouter = express.Router();
facultyAttendanceRouter.get('/', requirePermission('facultyAttendance', 'view'), list(s.listFacultyAttendance, v.facultyAttendanceQuery));
facultyAttendanceRouter.post('/', requirePermission('facultyAttendance', 'create'), asyncHandler(async (req, res) => ok(req, res, await s.recordFacultyAttendance(req, v.parse(v.facultyAttendanceBody, req.body)), 201)));
facultyAttendanceRouter.patch('/:id', requirePermission('facultyAttendance', 'update'), asyncHandler(async (req, res) => ok(req, res, await s.updateFacultyAttendance(req, id(req), v.parse(v.facultyAttendanceUpdateBody, req.body)))));
facultyAttendanceRouter.delete('/:id', requirePermission('facultyAttendance', 'delete'), asyncHandler(async (req, res) => ok(req, res, await s.removeFacultyAttendance(req, id(req)))));

export const departmentRecordsRouter = express.Router();
departmentRecordsRouter.get('/', requirePermission('departmentRecords', 'view'), list(s.listRecords, v.recordListQuery));
departmentRecordsRouter.post('/', requirePermission('departmentRecords', 'create'), asyncHandler(async (req, res) => ok(req, res, await s.createRecord(req, v.parse(v.recordCreateBody, req.body)), 201)));
departmentRecordsRouter.patch('/:id', requirePermission('departmentRecords', 'update'), asyncHandler(async (req, res) => ok(req, res, await s.updateRecord(req, id(req), v.parse(v.recordUpdateBody, req.body)))));
departmentRecordsRouter.delete('/:id', requirePermission('departmentRecords', 'delete'), asyncHandler(async (req, res) => ok(req, res, await s.removeRecord(req, id(req)))));

// POST /attendance-reminders { studentIds } — a teacher reminds students of their own classes about low attendance.
// Each student gets an in-app notification; students outside the teacher's classes are skipped.
export const attendanceRemindersRouter = express.Router();
attendanceRemindersRouter.post('/', requirePermission('attendance', 'create'), asyncHandler(async (req, res) => {
  ok(req, res, await s.sendAttendanceReminders(req, v.parse(v.reminderBody, req.body)));
}));
