import { jest } from '@jest/globals';
import request from 'supertest';
import express from 'express';
import mongoose from 'mongoose';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs/promises';
import { createTestMongo } from './helpers/memoryMongo.js';
import { prepareDatabase, buildWorld } from './helpers/academicsWorld.js';
import { jpegBuffer, pngBuffer } from './helpers/testImages.js';
import { errorHandler } from '../src/middleware/errorHandler.js';
import enquiriesRoutes from '../src/modules/enquiries/enquiries.routes.js';
import revaluationsRoutes from '../src/modules/examinations/revaluations.routes.js';
import studentsRoutes from '../src/modules/students/students.routes.js';
import { attendanceRemindersRouter } from '../src/modules/staff/staff.routes.js';
import Enquiry from '../src/models/Enquiry.js';
import Revaluation from '../src/models/Revaluation.js';
import Result from '../src/models/Result.js';
import Notification from '../src/models/Notification.js';
import Student from '../src/models/Student.js';
import Application from '../src/models/Application.js';

jest.setTimeout(60000);

let mongod;
let w;
let uploadDir;

// Enquiry reads/updates call ensureAuthenticated, which needs a session. This app sets req.user AND a
// matching session-less shortcut by mounting the routes after a fake authenticate step.
function appFor(user) {
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    if (user) {
      req.user = { id: String(user.id), role: user.role, departmentId: user.departmentId ? String(user.departmentId) : null };
      req.isAuthenticatedForTests = true;
    }
    next();
  });
  app.use('/enquiries', enquiriesRoutes);
  app.use('/revaluations', revaluationsRoutes);
  app.use('/students', studentsRoutes);
  app.use('/attendance-reminders', attendanceRemindersRouter);
  app.use(errorHandler);
  return app;
}

const student = () => appFor({ id: w.stu1User._id, role: 'student' });
const student2 = () => appFor({ id: w.stu2User._id, role: 'student' });
const teacher = () => appFor({ id: w.teacher1._id, role: 'teacher', departmentId: w.deptA._id });
const teacher2 = () => appFor({ id: w.teacher2._id, role: 'teacher', departmentId: w.deptA._id });
const examAdmin = () => appFor({ id: w.examAdmin._id, role: 'examAdmin' });
const anonymous = () => appFor(null);

beforeAll(async () => {
  uploadDir = await fs.mkdtemp(path.join(os.tmpdir(), 'eromza-portal-test-'));
  process.env.UPLOAD_DIR = uploadDir;
  mongod = await createTestMongo();
  await mongoose.connect(mongod.getUri(), { dbName: 'portal_modules_test' });
  await prepareDatabase();
  await Promise.all([Enquiry, Revaluation, Notification].map((m) => m.init()));
  w = await buildWorld();
}, 180000);

afterAll(async () => {
  await mongoose.disconnect();
  if (mongod) await mongod.stop();
  await fs.rm(uploadDir, { recursive: true, force: true });
});

describe('contact enquiries', () => {
  test('anyone can send an enquiry and it is saved', async () => {
    const res = await request(anonymous()).post('/enquiries').send({ name: 'Visitor', email: 'visitor@mail.test', phone: '9876543210', departmentId: 'other', message: 'When do admissions open this year?' });
    expect(res.status).toBe(201);
    expect(await Enquiry.countDocuments()).toBe(1);
  });

  test('invalid input and the honeypot field are refused', async () => {
    expect((await request(anonymous()).post('/enquiries').send({ name: 'V', email: 'bad', message: 'short' })).status).toBe(400);
    expect((await request(anonymous()).post('/enquiries').send({ name: 'Bot', email: 'bot@mail.test', message: 'Buy cheap things now!!', website: 'spam' })).status).toBe(400);
  });

  test('reading enquiries needs a signed-in user', async () => {
    expect((await request(anonymous()).get('/enquiries')).status).toBe(401);
  });
});

describe('student self-service', () => {
  test('a student saves a valid 12-digit ABC ID on their own record', async () => {
    expect((await request(student()).patch('/students/me/abc-id').send({ abcId: '1234' })).status).toBe(400);
    const res = await request(student()).patch('/students/me/abc-id').send({ abcId: '123456789012' });
    expect(res.status).toBe(200);
    expect((await Student.findById(w.stu1._id).lean()).abcId).toBe('123456789012');
  });

  test('an ABC ID is saved once: a different one is refused, the same one again is fine', async () => {
    await Student.updateOne({ _id: w.stu1._id }, { $set: { abcId: '123456789012' } });
    const change = await request(student()).patch('/students/me/abc-id').send({ abcId: '999988887777' });
    expect(change.status).toBe(409);
    expect(change.body.error.message).toMatch(/cannot be changed/);
    expect((await Student.findById(w.stu1._id).lean()).abcId).toBe('123456789012');
    expect((await request(student()).patch('/students/me/abc-id').send({ abcId: '1234 5678 9012'.replace(/ /g, '') })).status).toBe(200);
  });

  test('the ABC ID given on the admission application counts as already saved', async () => {
    const stu2 = () => appFor({ id: w.stu2User._id, role: 'student' });
    await Student.updateOne({ _id: w.stu2._id }, { $unset: { abcId: 1 } });
    await Application.collection.insertOne({ _id: w.stu2.applicationId, abcId: '111122223333' });
    try {
      expect((await request(stu2()).patch('/students/me/abc-id').send({ abcId: '999988887777' })).status).toBe(409);
      expect((await Student.findById(w.stu2._id).lean()).abcId).toBeFalsy();
    } finally {
      await Application.collection.deleteOne({ _id: w.stu2.applicationId });
    }
  });

  test('staff cannot use the student-only self-service routes', async () => {
    expect((await request(examAdmin()).patch('/students/me/abc-id').send({ abcId: '123456789012' })).status).toBe(403);
  });

  test('a student uploads a JPEG photo to private storage and downloads only their own', async () => {
    const png = await request(student()).post('/students/me/photo').attach('file', pngBuffer(60, 80), { filename: 'photo.png', contentType: 'image/png' });
    expect(png.status).toBe(400);
    const res = await request(student()).post('/students/me/photo').attach('file', jpegBuffer(80, 100), { filename: 'photo.jpg', contentType: 'image/jpeg' });
    expect(res.status).toBe(201);
    const own = await request(student()).get('/students/me/photo');
    expect(own.status).toBe(200);
    expect(own.headers['content-type']).toMatch(/image\/jpeg/);
    expect((await request(student2()).get('/students/me/photo')).status).toBe(404);
  });

  test('the profile endpoint answers for the student\'s own record', async () => {
    const res = await request(student()).get('/students/me/profile');
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ abcId: '123456789012', hasPhoto: true });
  });
});

describe('revaluation requests', () => {
  let resultId;

  beforeAll(async () => {
    const result = await Result.create({
      examId: w.exam._id, studentId: w.stu1._id, examFormId: w.examForm._id, enrollmentNumber: 'EN001', fullName: 'stu1 Name', semester: 1,
      isPublished: true,
      lines: [
        { subjectId: w.subject1._id, code: 'CS101', name: 'Programming', maxInternal: 40, maxExternal: 60, internalMarks: 20, externalMarks: 22 },
        { subjectId: w.subject2._id, code: 'CS102', name: 'Mathematics', maxInternal: 40, maxExternal: 60, internalMarks: 30, externalMarks: 40 },
      ],
    });
    resultId = String(result._id);
  });

  test('a student requests revaluation of a subject in their own published result', async () => {
    const res = await request(student()).post('/revaluations').send({ resultId, subjectIds: [String(w.subject1._id)], reason: 'I expected higher marks in this paper.' });
    expect(res.status).toBe(201);
    expect(res.body.data[0]).toMatchObject({ code: 'CS101', status: 'submitted', feeAmountPaise: 50000 });
  });

  test('duplicates, other students and foreign subjects are refused', async () => {
    expect((await request(student()).post('/revaluations').send({ resultId, subjectIds: [String(w.subject1._id)], reason: 'Second try for the same paper.' })).status).toBe(409);
    expect((await request(student2()).post('/revaluations').send({ resultId, subjectIds: [String(w.subject2._id)], reason: 'Not my result at all though.' })).status).toBe(404);
    expect((await request(student()).post('/revaluations').send({ resultId, subjectIds: [String(new mongoose.Types.ObjectId())], reason: 'This subject is not on it.' })).status).toBe(400);
  });

  test('students list only their own requests; teachers have no access', async () => {
    expect((await request(student()).get('/revaluations')).body.data).toHaveLength(1);
    expect((await request(student2()).get('/revaluations')).body.data).toHaveLength(0);
    expect((await request(teacher()).get('/revaluations')).status).toBe(403);
  });

  test('the exam office decides it and the student is notified', async () => {
    const row = await Revaluation.findOne({ resultId });
    expect((await request(student()).post(`/revaluations/${row._id}/decision`).send({ approve: true })).status).toBe(403);
    expect((await request(examAdmin()).post(`/revaluations/${row._id}/decision`).send({ approve: false })).status).toBe(400);
    const res = await request(examAdmin()).post(`/revaluations/${row._id}/decision`).send({ approve: true, note: 'Sent for re-checking' });
    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe('approved');
    expect(await Notification.countDocuments({ userId: w.stu1User._id, category: 'result' })).toBe(1);
  });
});

describe('attendance reminders', () => {
  test('a teacher reminds only students of their own classes', async () => {
    const res = await request(teacher()).post('/attendance-reminders').send({ studentIds: [String(w.stu1._id), String(w.stu2._id)] });
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({ sent: 2, skipped: 0 });
    const other = await request(teacher2()).post('/attendance-reminders').send({ studentIds: [String(w.stu1._id)] });
    expect(other.body.data).toEqual({ sent: 0, skipped: 1 });
    expect((await request(student()).post('/attendance-reminders').send({ studentIds: [String(w.stu1._id)] })).status).toBe(403);
  });
});
