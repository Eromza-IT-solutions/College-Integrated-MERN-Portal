import { jest } from '@jest/globals';
import request from 'supertest';
import express from 'express';
import mongoose from 'mongoose';
import { createTestMongo } from './helpers/memoryMongo.js';
import { prepareDatabase, buildWorld } from './helpers/academicsWorld.js';
import { errorHandler } from '../src/middleware/errorHandler.js';
import { leavesRouter, examDutiesRouter, assignmentsRouter, facultyAttendanceRouter, departmentRecordsRouter } from '../src/modules/staff/staff.routes.js';
import notificationsRoutes from '../src/modules/notifications/notifications.routes.js';
import settingsRoutes from '../src/modules/settings/settings.routes.js';
import teachingResultsRoutes from '../src/modules/academics/teachingResults.routes.js';
import resultsRoutes from '../src/modules/academics/results.routes.js';
import Leave from '../src/models/Leave.js';
import ExamDuty from '../src/models/ExamDuty.js';
import Assignment from '../src/models/Assignment.js';
import FacultyAttendance from '../src/models/FacultyAttendance.js';
import DepartmentRecord from '../src/models/DepartmentRecord.js';
import Notification from '../src/models/Notification.js';
import SystemSetting from '../src/models/SystemSetting.js';
import Result from '../src/models/Result.js';
import { countLeaveDays } from '../src/modules/staff/staff.service.js';

jest.setTimeout(60000);

let mongod;
let w;

function appFor(user) {
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    if (user) req.user = { id: String(user.id), role: user.role, departmentId: user.departmentId ? String(user.departmentId) : null };
    next();
  });
  app.use('/leaves', leavesRouter);
  app.use('/exam-duties', examDutiesRouter);
  app.use('/assignments', assignmentsRouter);
  app.use('/faculty-attendance', facultyAttendanceRouter);
  app.use('/department-records', departmentRecordsRouter);
  app.use('/notifications', notificationsRoutes);
  app.use('/settings', settingsRoutes);
  app.use('/teaching-results', teachingResultsRoutes);
  app.use('/results', resultsRoutes);
  app.use(errorHandler);
  return app;
}

const teacher = () => appFor({ id: w.teacher1._id, role: 'teacher', departmentId: w.deptA._id });
const teacher2 = () => appFor({ id: w.teacher2._id, role: 'teacher', departmentId: w.deptA._id });
const hodA = () => appFor({ id: w.hodA._id, role: 'hod', departmentId: w.deptA._id });
const hodB = () => appFor({ id: w.hodB._id, role: 'hod', departmentId: w.deptB._id });
const examAdmin = () => appFor({ id: w.examAdmin._id, role: 'examAdmin' });
const superAdmin = () => appFor({ id: w.superAdmin._id, role: 'superAdmin' });
const student = () => appFor({ id: w.stu1User._id, role: 'student' });
const anonymous = () => appFor(null);

beforeAll(async () => {
  mongod = await createTestMongo();
  await mongoose.connect(mongod.getUri(), { dbName: 'staff_modules_test' });
  await prepareDatabase();
  await Promise.all([Leave, ExamDuty, Assignment, FacultyAttendance, DepartmentRecord, Notification, SystemSetting].map((m) => m.init()));
  w = await buildWorld();
}, 180000);

afterAll(async () => {
  await mongoose.disconnect();
  if (mongod) await mongod.stop();
});

describe('leave days', () => {
  test('Sundays are not counted and a half day counts as 0.5', () => {
    expect(countLeaveDays('2027-01-04', '2027-01-10', false)).toBe(6); // Mon..Sun
    expect(countLeaveDays('2027-01-04', '2027-01-04', true)).toBe(0.5);
    expect(countLeaveDays('2027-01-10', '2027-01-10', false)).toBe(0); // a Sunday
  });
});

describe('leaves', () => {
  let leaveId;

  test('a teacher applies for leave and it is saved as pending in their department', async () => {
    const res = await request(teacher()).post('/leaves').send({ type: 'casual', fromDate: '2027-01-04', toDate: '2027-01-05', reason: 'Family function in the town' });
    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({ status: 'pending', days: 2, type: 'casual' });
    leaveId = res.body.data._id;
    const saved = await Leave.findById(leaveId).lean();
    expect(String(saved.departmentId)).toBe(String(w.deptA._id));
  });

  test('an overlapping request is refused', async () => {
    const res = await request(teacher()).post('/leaves').send({ type: 'medical', fromDate: '2027-01-05', toDate: '2027-01-06', reason: 'Fever and rest advised' });
    expect(res.status).toBe(409);
  });

  test('more days than the balance are refused', async () => {
    const res = await request(teacher()).post('/leaves').send({ type: 'casual', fromDate: '2027-02-01', toDate: '2027-02-20', reason: 'A very long personal trip' });
    expect(res.status).toBe(409);
    expect(res.body.error.message).toMatch(/left/);
  });

  test('a short reason is a validation error', async () => {
    const res = await request(teacher()).post('/leaves').send({ type: 'casual', fromDate: '2027-03-01', toDate: '2027-03-01', reason: 'short' });
    expect(res.status).toBe(400);
  });

  test('a teacher sees only their own leaves; the HOD sees the department', async () => {
    const own = await request(teacher2()).get('/leaves');
    expect(own.status).toBe(200);
    expect(own.body.data).toHaveLength(0);
    const dept = await request(hodA()).get('/leaves');
    expect(dept.body.data.map((l) => l._id)).toContain(leaveId);
    const other = await request(hodB()).get('/leaves');
    expect(other.body.data).toHaveLength(0);
  });

  test('a teacher cannot approve leaves', async () => {
    const res = await request(teacher2()).post(`/leaves/${leaveId}/decision`).send({ approve: true });
    expect(res.status).toBe(403);
  });

  test('the HOD of another department cannot see or decide it', async () => {
    const res = await request(hodB()).post(`/leaves/${leaveId}/decision`).send({ approve: true });
    expect(res.status).toBe(404);
  });

  test('rejecting needs a remark', async () => {
    const res = await request(hodA()).post(`/leaves/${leaveId}/decision`).send({ approve: false });
    expect(res.status).toBe(400);
  });

  test('the HOD approves it and the teacher is notified', async () => {
    const res = await request(hodA()).post(`/leaves/${leaveId}/decision`).send({ approve: true, remark: 'Approved by HOD' });
    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe('approved');
    const note = await Notification.findOne({ userId: w.teacher1._id, category: 'leave' }).lean();
    expect(note.title).toMatch(/approved/i);
  });

  test('a decided leave cannot be cancelled or decided again', async () => {
    expect((await request(teacher()).post(`/leaves/${leaveId}/cancel`)).status).toBe(409);
    expect((await request(hodA()).post(`/leaves/${leaveId}/decision`).send({ approve: true })).status).toBe(409);
  });

  test('a pending leave can be cancelled by its owner only', async () => {
    const created = await request(teacher()).post('/leaves').send({ type: 'duty', fromDate: '2027-04-05', toDate: '2027-04-05', reason: 'University syllabus workshop' });
    expect(created.status).toBe(201);
    expect((await request(teacher2()).post(`/leaves/${created.body.data._id}/cancel`)).status).toBe(404);
    const res = await request(teacher()).post(`/leaves/${created.body.data._id}/cancel`);
    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe('cancelled');
  });

  test('a HOD cannot decide their own leave', async () => {
    const created = await request(hodA()).post('/leaves').send({ type: 'casual', fromDate: '2027-05-03', toDate: '2027-05-03', reason: 'Personal work at the bank' });
    const res = await request(hodA()).post(`/leaves/${created.body.data._id}/decision`).send({ approve: true });
    expect(res.status).toBe(403);
  });
});

describe('exam duties', () => {
  let dutyId;

  test('only the exam office can assign a duty', async () => {
    const body = { userId: String(w.teacher1._id), date: '2026-12-02', startTime: '10:00', endTime: '13:00', venue: 'Room 204', subject: 'Programming', role: 'Invigilator' };
    expect((await request(teacher()).post('/exam-duties').send(body)).status).toBe(403);
    const res = await request(examAdmin()).post('/exam-duties').send(body);
    expect(res.status).toBe(201);
    dutyId = res.body.data._id;
    expect((await request(examAdmin()).post('/exam-duties').send(body)).status).toBe(409);
  });

  test('a duty cannot be given to a student account', async () => {
    const res = await request(examAdmin()).post('/exam-duties').send({ userId: String(w.stu1User._id), date: '2026-12-03', startTime: '10:00', endTime: '13:00', venue: 'Hall', subject: 'X', role: 'Invigilator' });
    expect(res.status).toBe(400);
  });

  test('a teacher sees and acknowledges only their own duties', async () => {
    expect((await request(teacher2()).get('/exam-duties')).body.data).toHaveLength(0);
    expect((await request(teacher2()).post(`/exam-duties/${dutyId}/acknowledge`)).status).toBe(404);
    const list = await request(teacher()).get('/exam-duties');
    expect(list.body.data).toHaveLength(1);
    const ack = await request(teacher()).post(`/exam-duties/${dutyId}/acknowledge`);
    expect(ack.status).toBe(200);
    expect(ack.body.data.acknowledgedAt).toBeTruthy();
  });
});

describe('assignments', () => {
  const body = () => ({
    subjectId: String(w.subject1._id), programId: String(w.progA._id), academicYearId: String(w.year._id),
    semester: 1, division: 'A', title: 'Binary search tree', instructions: 'Insert and delete', dueDate: '2026-12-20', maxMarks: 10,
  });

  test('a teacher sets an assignment for a class they teach', async () => {
    const res = await request(teacher()).post('/assignments').send(body());
    expect(res.status).toBe(201);
    expect(res.body.data.title).toBe('Binary search tree');
  });

  test('a teacher cannot set one for a class they do not teach', async () => {
    const res = await request(teacher2()).post('/assignments').send(body());
    expect(res.status).toBe(403);
  });

  test('assignments are listed per owner and HODs see their department', async () => {
    expect((await request(teacher()).get('/assignments')).body.data).toHaveLength(1);
    expect((await request(teacher2()).get('/assignments')).body.data).toHaveLength(0);
    expect((await request(hodA()).get('/assignments')).body.data).toHaveLength(1);
    expect((await request(hodB()).get('/assignments')).body.data).toHaveLength(0);
    expect((await request(student()).get('/assignments')).status).toBe(403);
  });

  test('the teacher marks any student of the class, online submission or not, up to the maximum', async () => {
    const a = await Assignment.findOne({ teacherUserId: w.teacher1._id });
    expect((await request(teacher()).put(`/assignments/${a._id}/submissions/${w.teacher1._id}`).send({ marks: 8 })).status).toBe(404); // not a student of the class
    expect((await request(teacher()).put(`/assignments/${a._id}/submissions/${w.stu1._id}`).send({ marks: 12 })).status).toBe(400);
    const res = await request(teacher()).put(`/assignments/${a._id}/submissions/${w.stu1._id}`).send({ marks: 8 });
    expect(res.status).toBe(200);
    expect(res.body.data.submissions).toHaveLength(1);
    expect(res.body.data.submissions[0]).toMatchObject({ studentId: String(w.stu1._id), marks: 8, submittedAt: null });
  });
});

describe('faculty attendance', () => {
  let rowId;

  test('the HOD records a teacher of their department', async () => {
    const res = await request(hodA()).post('/faculty-attendance').send({ teacherUserId: String(w.teacher1._id), month: '2026-11', workingDays: 24, daysPresent: 22 });
    expect(res.status).toBe(201);
    rowId = res.body.data._id;
    expect((await request(hodA()).post('/faculty-attendance').send({ teacherUserId: String(w.teacher1._id), month: '2026-11', workingDays: 24, daysPresent: 20 })).status).toBe(409);
  });

  test('days present cannot exceed working days', async () => {
    const res = await request(hodA()).post('/faculty-attendance').send({ teacherUserId: String(w.teacher2._id), month: '2026-11', workingDays: 20, daysPresent: 22 });
    expect(res.status).toBe(400);
  });

  test('another department HOD cannot record or see it; teachers have no access', async () => {
    expect((await request(hodB()).post('/faculty-attendance').send({ teacherUserId: String(w.teacher1._id), month: '2026-10', workingDays: 24, daysPresent: 22 })).status).toBe(404);
    expect((await request(hodB()).get('/faculty-attendance')).body.data).toHaveLength(0);
    expect((await request(hodB()).patch(`/faculty-attendance/${rowId}`).send({ status: 'verified' })).status).toBe(404);
    expect((await request(teacher()).get('/faculty-attendance')).status).toBe(403);
  });

  test('the HOD verifies and deletes the record', async () => {
    const res = await request(hodA()).patch(`/faculty-attendance/${rowId}`).send({ status: 'verified' });
    expect(res.body.data.status).toBe('verified');
    expect((await request(hodA()).delete(`/faculty-attendance/${rowId}`)).status).toBe(200);
    expect(await FacultyAttendance.countDocuments()).toBe(0);
  });
});

describe('department records', () => {
  let recordId;

  test('the HOD adds a facility for their own department', async () => {
    const res = await request(hodA()).post('/department-records').send({ kind: 'facility', name: 'Computer Lab 1', category: 'Laboratory', location: 'Block B', recordDate: '2026-11-20', status: 'active' });
    expect(res.status).toBe(201);
    expect(String(res.body.data.departmentId)).toBe(String(w.deptA._id));
    recordId = res.body.data._id;
  });

  test('records are isolated per department', async () => {
    expect((await request(hodA()).get('/department-records?kind=facility')).body.data).toHaveLength(1);
    expect((await request(hodB()).get('/department-records')).body.data).toHaveLength(0);
    expect((await request(hodB()).patch(`/department-records/${recordId}`).send({ name: 'Hacked' })).status).toBe(404);
    expect((await request(hodB()).delete(`/department-records/${recordId}`)).status).toBe(404);
    expect((await request(teacher()).get('/department-records')).status).toBe(403);
  });

  test('the HOD updates and removes it', async () => {
    const res = await request(hodA()).patch(`/department-records/${recordId}`).send({ status: 'archived' });
    expect(res.body.data.status).toBe('archived');
    expect((await request(hodA()).delete(`/department-records/${recordId}`)).status).toBe(200);
  });
});

describe('notifications', () => {
  test('a user reads only their own notifications and can mark them read', async () => {
    await Notification.create([{ userId: w.stu1User._id, title: 'Hall ticket issued' }, { userId: w.stu2User._id, title: 'Not yours' }]);
    const res = await request(student()).get('/notifications');
    expect(res.status).toBe(200);
    expect(res.body.data.map((n) => n.title)).toEqual(['Hall ticket issued']);
    expect(res.body.meta.unread).toBe(1);
    const other = await Notification.findOne({ userId: w.stu2User._id });
    expect((await request(student()).post(`/notifications/${other._id}/read`)).status).toBe(404);
    expect((await request(student()).post('/notifications/read-all')).body.data.updated).toBe(1);
    expect((await request(student()).get('/notifications')).body.meta.unread).toBe(0);
  });
});

describe('system settings', () => {
  test('only the Super Admin reads and changes settings', async () => {
    expect((await request(hodA()).get('/settings')).status).toBe(403);
    const first = await request(superAdmin()).get('/settings');
    expect(first.status).toBe(200);
    expect(first.body.data.security.sessionTimeoutMinutes).toBe(30);
    const res = await request(superAdmin()).put('/settings').send({ general: { academicYear: '2026-27' }, security: { sessionTimeoutMinutes: 60 } });
    expect(res.status).toBe(200);
    const saved = await SystemSetting.findOne({ key: 'system' }).lean();
    expect(saved.general.academicYear).toBe('2026-27');
    expect(saved.security.sessionTimeoutMinutes).toBe(60);
    expect((await request(superAdmin()).put('/settings').send({ security: { sessionTimeoutMinutes: 45 } })).status).toBe(400);
  });
});

describe('teaching results', () => {
  beforeAll(async () => {
    await Result.create({
      examId: w.exam._id, studentId: w.stu1._id, examFormId: w.examForm._id, enrollmentNumber: 'EN001', fullName: 'stu1 Name', semester: 1,
      isPublished: true,
      lines: [
        { subjectId: w.subject1._id, code: 'CS101', name: 'Programming', maxInternal: 40, maxExternal: 60, internalMarks: 28, externalMarks: 42 },
        { subjectId: w.subject2._id, code: 'CS102', name: 'Mathematics', maxInternal: 40, maxExternal: 60, internalMarks: 20, externalMarks: 30 },
      ],
    });
  });

  test('a teacher sees published results only for the subject they teach', async () => {
    const res = await request(teacher()).get('/teaching-results');
    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(1);
    expect(res.body.data[0]).toMatchObject({ subjectName: 'Programming', total: 70, enrollmentNumber: 'EN001' });
  });

  test('a teacher with no classes sees nothing and still cannot use the general results list', async () => {
    expect((await request(teacher2()).get('/teaching-results')).body.data).toHaveLength(0);
    expect((await request(teacher()).get('/results')).status).toBe(403);
    expect((await request(student()).get('/teaching-results')).status).toBe(403);
    expect((await request(anonymous()).get('/teaching-results')).status).toBe(401);
  });
});
