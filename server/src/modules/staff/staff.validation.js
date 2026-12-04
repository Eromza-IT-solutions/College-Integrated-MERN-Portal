import { z } from 'zod';
import AppError from '../../utils/AppError.js';
import {
  LEAVE_TYPE_VALUES, LEAVE_STATUS_VALUES, EXAM_DUTY_ROLE_VALUES, FACULTY_ATTENDANCE_STATUS_VALUES,
  DEPARTMENT_RECORD_KIND_VALUES, DEPARTMENT_RECORD_STATUS_VALUES,
} from '../../utils/constants.js';

// Validation for the staff-side modules: leaves, exam duties, assignments, faculty attendance and department records.
const objectId = (label) => z.string({ required_error: `${label} is required`, invalid_type_error: `${label} must be text` })
  .regex(/^[a-f\d]{24}$/i, `${label} is not a valid id`);
const day = (label) => z.string({ required_error: `${label} is required` }).regex(/^\d{4}-\d{2}-\d{2}$/, `${label} must look like 2026-11-16`);
const time = (label) => z.string({ required_error: `${label} is required` }).regex(/^([01]\d|2[0-3]):[0-5]\d$/, `${label} must be HH:mm`);
const text = (label, max, min = 1) => z.string({ required_error: `${label} is required`, invalid_type_error: `${label} must be text` })
  .trim().min(min, min > 1 ? `${label} must be at least ${min} characters` : `${label} is required`).max(max);
const pageFields = {
  page: z.coerce.number().int().min(1).max(100000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(50),
};

export const leaveCreateBody = z.object({
  type: z.enum(LEAVE_TYPE_VALUES),
  fromDate: day('fromDate'),
  toDate: day('toDate'),
  halfDay: z.boolean().optional().default(false),
  reason: text('reason', 500, 10),
  substitute: z.string().trim().max(120).optional().default(''),
  attachmentName: z.string().trim().max(200).optional().default(''),
}).strict();
export const leaveDecisionBody = z.object({
  approve: z.boolean({ required_error: 'approve is required' }),
  remark: z.string().trim().max(300).optional().default(''),
}).strict().superRefine((b, ctx) => {
  if (!b.approve && !b.remark) ctx.addIssue({ code: 'custom', path: ['remark'], message: 'Give a reason for rejecting the leave' });
});
export const leaveListQuery = z.object({ status: z.enum(LEAVE_STATUS_VALUES).optional(), ...pageFields }).strict();

export const dutyCreateBody = z.object({
  userId: objectId('userId'),
  examId: objectId('examId').optional(),
  date: day('date'),
  startTime: time('startTime'),
  endTime: time('endTime'),
  venue: text('venue', 120),
  subject: text('subject', 200),
  role: z.enum(EXAM_DUTY_ROLE_VALUES),
}).strict();
export const dutyListQuery = z.object({ from: day('from').optional(), userId: objectId('userId').optional(), ...pageFields }).strict();

export const assignmentCreateBody = z.object({
  subjectId: objectId('subjectId'),
  programId: objectId('programId'),
  academicYearId: objectId('academicYearId'),
  semester: z.number({ required_error: 'semester is required' }).int().min(1).max(12),
  division: text('division', 3),
  title: text('title', 200, 3),
  instructions: z.string().trim().max(2000).optional().default(''),
  dueDate: day('dueDate'),
  maxMarks: z.number({ required_error: 'maxMarks is required' }).int().min(1).max(1000),
}).strict();
export const assignmentGradeBody = z.object({
  marks: z.number({ required_error: 'marks is required' }).min(0).max(1000).multipleOf(0.5, 'Marks go in steps of 0.5').nullable(),
}).strict();
export const assignmentListQuery = z.object({ ...pageFields }).strict();

export const facultyAttendanceBody = z.object({
  teacherUserId: objectId('teacherUserId'),
  month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'month must look like 2026-11'),
  workingDays: z.number({ required_error: 'workingDays is required' }).int().min(1).max(31),
  daysPresent: z.number({ required_error: 'daysPresent is required' }).min(0).max(31).multipleOf(0.5),
  status: z.enum(FACULTY_ATTENDANCE_STATUS_VALUES).optional(),
}).strict().superRefine((b, ctx) => {
  if (b.daysPresent > b.workingDays) ctx.addIssue({ code: 'custom', path: ['daysPresent'], message: 'Days present cannot be more than working days' });
});
export const facultyAttendanceUpdateBody = z.object({
  workingDays: z.number().int().min(1).max(31).optional(),
  daysPresent: z.number().min(0).max(31).multipleOf(0.5).optional(),
  status: z.enum(FACULTY_ATTENDANCE_STATUS_VALUES).optional(),
}).strict();
export const facultyAttendanceQuery = z.object({ month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/).optional(), ...pageFields }).strict();

const recordFields = {
  name: text('name', 200),
  category: text('category', 60),
  location: z.string().trim().max(120).optional(),
  period: z.string().trim().max(120).optional(),
  preparedBy: z.string().trim().max(120).optional(),
  recordDate: day('recordDate'),
  status: z.enum(DEPARTMENT_RECORD_STATUS_VALUES).optional(),
};
export const recordCreateBody = z.object({ kind: z.enum(DEPARTMENT_RECORD_KIND_VALUES), ...recordFields }).strict();
export const recordUpdateBody = z.object(recordFields).partial().strict();
export const recordListQuery = z.object({ kind: z.enum(DEPARTMENT_RECORD_KIND_VALUES).optional(), ...pageFields }).strict();

export const idParam = objectId('id');

export function parse(schema, input) {
  const result = schema.safeParse(input === undefined ? {} : input);
  if (result.success) return result.data;
  throw new AppError('Invalid request', 400, result.error.issues.map((i) => ({ field: i.path.join('.') || 'body', message: i.message })), 'VALIDATION_ERROR');
}

export const reminderBody = z.object({
  studentIds: z.array(objectId('studentId')).min(1, 'Choose at least one student').max(200),
}).strict();
