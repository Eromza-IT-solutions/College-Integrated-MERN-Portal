// Save draft / resume, end to end on a real (in-memory) MongoDB through the real /api/v1 router.
// The applicant fills part of the form, saves a draft, signs out, signs in again (a new session) and continues.
// Saving a draft never submits: no number, no submitted status, no notification; Submit still checks every field.
import { jest } from '@jest/globals';
import request from 'supertest';
import express from 'express';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import User from '../src/models/User.js';
import Program from '../src/models/Program.js';
import Subject from '../src/models/Subject.js';
import Application from '../src/models/Application.js';
import AdmissionDocument from '../src/models/AdmissionDocument.js';
import Notification from '../src/models/Notification.js';
import apiRoutes from '../src/routes/index.js';
import { errorHandler } from '../src/middleware/errorHandler.js';
import { jpegBuffer } from './helpers/testImages.js';
import { prepareDatabase, buildWorld } from './helpers/academicsWorld.js';

jest.setTimeout(60000);

let mongod;
let uploadDir;
let w;
let applicant;
let intruder;
let progB;
let progC;
let bMajor1;
let bMajor2;
let bMinor;
let draftId;

// A signed-in session for the user: the REAL authenticate middleware loads the user from the database.
// Each call is a separate session, like signing out and back in.
function signIn(user) {
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    req.session = { userId: String(user._id), loginAt: Date.now(), destroy: (cb) => cb() };
    next();
  });
  app.use('/api/v1', apiRoutes);
  app.use(errorHandler);
  return request(app);
}

const makeUser = (role, key) =>
  User.create({ fullName: `${key} Name`, email: `${key}@draft.test`, passwordHash: 'x'.repeat(60), role, status: 'active' });

// What the form sends when only the first steps are partly filled in (most fields still empty).
const partialForm = () => ({
  admissionType: 'Provisional',
  feesCategory: 'PAYING',
  student: { surname: 'Khan', firstName: 'Sara', middleName: '', fullName: 'Khan Sara', gender: 'Female', address: { line1: 'Camp', pincode: '411001' } },
  lastExam: { lastClass: 'XII', instituteName: 'Junior College' },
  subjects: { mainGroup: 'Computer Science', majorGroup: 'Computer Science', minorGroup: '' },
});

beforeAll(async () => {
  uploadDir = await fs.mkdtemp(path.join(os.tmpdir(), 'adm-draft-'));
  process.env.UPLOAD_DIR = uploadDir;
  process.env.DOCUMENT_STORAGE = 'local';
  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri(), { dbName: 'admission_draft_flow' });
  await prepareDatabase();
  await Promise.all([Application.init(), AdmissionDocument.init(), Notification.init()]);
  w = await buildWorld();
  applicant = await makeUser('applicant', 'draft1');
  intruder = await makeUser('applicant', 'draft2');
  progB = await Program.create({ name: 'B.C.A. Science', code: 'DRBCA', departmentId: w.deptA._id, level: 'Undergraduate' });
  progC = await Program.create({ name: 'B.Sc. Statistics', code: 'DRSTA', departmentId: w.deptA._id, level: 'Undergraduate' });
  [bMajor1, bMajor2, bMinor] = await Subject.create([
    { code: 'BCA11MM', name: 'C Programming', programId: progB._id, semester: 1, category: 'major' },
    { code: 'BCA12MM', name: 'Database Management System', programId: progB._id, semester: 1, category: 'major' },
    { code: 'BCA11MN', name: 'Electronics Minor', programId: progB._id, semester: 1, category: 'minor' },
  ]);
});

afterAll(async () => {
  await mongoose.disconnect();
  await mongod.stop();
  await fs.rm(uploadDir, { recursive: true, force: true });
});

describe('Save draft -> sign out -> sign in -> resume', () => {
  test('a partly filled form saves as a draft (no required-field check, no number, not submitted)', async () => {
    const res = await signIn(applicant)
      .post('/api/v1/admissions/applications')
      .send({ ...partialForm(), academicYearId: String(w.year._id), programId: String(w.progA._id), yearOfStudy: 1, formProgress: { step: 1, furthestStep: 1 } });
    expect(res.status).toBe(201);
    draftId = res.body.data._id;
    const row = await Application.findById(draftId).lean();
    expect(row.status).toBe('draft');
    expect(row.applicationNumber).toBeUndefined();
    expect(row.submittedAt).toBeUndefined();
    expect(String(row.applicantUserId)).toBe(String(applicant._id));
    expect(row.formProgress).toEqual({ step: 1, furthestStep: 1 });
    expect(row.student.surname).toBe('Khan');
  });

  test('saving again updates the same draft (no duplicate) and keeps fields that were not sent', async () => {
    const before = await Application.findById(draftId).lean();
    await new Promise((r) => setTimeout(r, 15));
    const res = await signIn(applicant)
      .patch(`/api/v1/admissions/applications/${draftId}`)
      .send({ student: { birthPlace: 'Pune' }, parent: { fatherFullName: 'Imran Khan' }, formProgress: { step: 3, furthestStep: 3 } });
    expect(res.status).toBe(200);
    const after = await Application.findById(draftId).lean();
    expect(await Application.countDocuments({ applicantUserId: applicant._id })).toBe(1);
    expect(after.status).toBe('draft');
    expect(after.student.surname).toBe('Khan'); // not sent this time -> kept
    expect(after.student.birthPlace).toBe('Pune');
    expect(after.parent.fatherFullName).toBe('Imran Khan');
    expect(after.formProgress).toEqual({ step: 3, furthestStep: 3 });
    expect(new Date(after.updatedAt).getTime()).toBeGreaterThan(new Date(before.updatedAt).getTime());
  });

  test('creating a second application for the same class is refused (409), so repeated clicks cannot duplicate it', async () => {
    const res = await signIn(applicant)
      .post('/api/v1/admissions/applications')
      .send({ academicYearId: String(w.year._id), programId: String(w.progA._id), yearOfStudy: 1 });
    expect(res.status).toBe(409);
    expect(await Application.countDocuments({ applicantUserId: applicant._id })).toBe(1);
  });

  test('a draft can move to another class: the old class subjects are cleared and the new ones can be chosen', async () => {
    await signIn(applicant).put(`/api/v1/admissions/applications/${draftId}/subjects`).send({ major: [String(w.subject1._id)] }).expect(200);
    const res = await signIn(applicant).patch(`/api/v1/admissions/applications/${draftId}`).send({ programId: String(progB._id) });
    expect(res.status).toBe(200);
    let row = await Application.findById(draftId).lean();
    expect(String(row.programId)).toBe(String(progB._id));
    expect(row.subjects.nep.major).toEqual([]);
    expect(row.student.surname).toBe('Khan'); // the rest of the form is kept

    // A subject of the old class is refused for the new one; the new class's majors and minor are accepted, kept apart.
    await signIn(applicant).put(`/api/v1/admissions/applications/${draftId}/subjects`).send({ major: [String(w.subject1._id)] }).expect(400);
    await signIn(applicant)
      .put(`/api/v1/admissions/applications/${draftId}/subjects`)
      .send({ major: [String(bMajor1._id), String(bMajor2._id)], minor: [String(bMinor._id)] })
      .expect(200);
    // A minor subject cannot be saved as a major.
    await signIn(applicant).put(`/api/v1/admissions/applications/${draftId}/subjects`).send({ major: [String(bMinor._id)] }).expect(400);
    row = await Application.findById(draftId).lean();
    expect(row.subjects.nep.major.map(String)).toEqual([String(bMajor1._id), String(bMajor2._id)]);
    expect(row.subjects.nep.minor.map(String)).toEqual([String(bMinor._id)]);
  });

  test('an uploaded document is kept when the other fields are saved again', async () => {
    const up = await signIn(applicant)
      .post(`/api/v1/admissions/applications/${draftId}/documents`)
      .field('type', 'photo')
      .attach('file', jpegBuffer(80, 100), { filename: 'me.jpg', contentType: 'image/jpeg' });
    expect(up.status).toBe(201);
    await signIn(applicant).patch(`/api/v1/admissions/applications/${draftId}`).send({ student: { religion: 'ISLAM' }, formProgress: { step: 6, furthestStep: 6 } }).expect(200);
    const docs = await signIn(applicant).get(`/api/v1/admissions/applications/${draftId}/documents`);
    expect(docs.status).toBe(200);
    const photo = docs.body.data.checklist.find((d) => d.type === 'photo');
    expect(photo).toMatchObject({ uploaded: true, fileName: 'me.jpg', state: 'pending' });
    expect(await AdmissionDocument.countDocuments({ applicationId: draftId })).toBe(1);
  });

  test('after signing in again the applicant gets the same draft back with every saved answer, subject and step', async () => {
    const session = signIn(applicant); // a brand-new session: signed out and back in
    const list = await session.get('/api/v1/admissions/applications').query({ limit: 1 });
    expect(list.status).toBe(200);
    expect(list.body.data).toHaveLength(1);
    expect(list.body.data[0].id).toBe(String(draftId));
    expect(list.body.data[0].status).toBe('draft');
    const detail = await signIn(applicant).get(`/api/v1/admissions/applications/${draftId}`);
    expect(detail.status).toBe(200);
    const app = detail.body.data;
    expect(app.status).toBe('draft');
    expect(app.isEditable).toBe(true);
    expect(app.formProgress).toEqual({ step: 6, furthestStep: 6 });
    expect(app.student).toMatchObject({ surname: 'Khan', firstName: 'Sara', birthPlace: 'Pune', religion: 'ISLAM', gender: 'Female' });
    expect(app.parent.fatherFullName).toBe('Imran Khan');
    expect(app.subjects).toMatchObject({ mainGroup: 'Computer Science', majorGroup: 'C Programming, Database Management System', minorGroup: 'Electronics Minor' });
    const picked = await signIn(applicant).get(`/api/v1/admissions/applications/${draftId}/subjects`);
    expect(picked.status).toBe(200);
    expect(JSON.stringify(picked.body.data)).toContain('BCA11MM');
    expect(JSON.stringify(picked.body.data)).toContain('BCA11MN');
  });

  test('another applicant cannot read, change or move the draft by using its id', async () => {
    await signIn(intruder).get(`/api/v1/admissions/applications/${draftId}`).expect(404);
    await signIn(intruder).patch(`/api/v1/admissions/applications/${draftId}`).send({ student: { surname: 'Hacker' } }).expect(404);
    await signIn(intruder).put(`/api/v1/admissions/applications/${draftId}/subjects`).send({ major: [] }).expect(404);
    await signIn(intruder).get(`/api/v1/admissions/applications/${draftId}/documents`).expect(404);
    const list = await signIn(intruder).get('/api/v1/admissions/applications');
    expect(list.body.data).toHaveLength(0);
    expect((await Application.findById(draftId).lean()).student.surname).toBe('Khan');
  });

  test('a bad form step is refused', async () => {
    await signIn(applicant).patch(`/api/v1/admissions/applications/${draftId}`).send({ formProgress: { step: 99 } }).expect(400);
    await signIn(applicant).patch(`/api/v1/admissions/applications/${draftId}`).send({ formProgress: { step: 1.5 } }).expect(400);
  });

  test('moving the draft to a class the applicant already applied for is refused', async () => {
    await Application.create({ applicantUserId: applicant._id, academicYearId: w.year._id, programId: progC._id, yearOfStudy: 1 });
    const res = await signIn(applicant).patch(`/api/v1/admissions/applications/${draftId}`).send({ programId: String(progC._id) });
    expect(res.status).toBe(409);
    expect(String((await Application.findById(draftId).lean()).programId)).toBe(String(progB._id));
    await Application.deleteOne({ applicantUserId: applicant._id, programId: progC._id });
  });

  test('saving drafts sent no notification; Submit still enforces the required fields and keeps the draft', async () => {
    expect(await Notification.countDocuments({ userId: applicant._id })).toBe(0);
    const res = await signIn(applicant).post(`/api/v1/admissions/applications/${draftId}/submit`);
    expect(res.status).toBe(400);
    const fields = (res.body.error.errors || []).map((e) => e.field);
    expect(fields).toEqual(expect.arrayContaining(['divisionType', 'aadhaarNumber', 'student.mobile', 'abcId']));
    const row = await Application.findById(draftId).lean();
    expect(row.status).toBe('draft');
    expect(row.applicationNumber).toBeUndefined();
  });

  test('once submitted, the class can no longer be changed', async () => {
    const other = await Application.create({
      applicantUserId: intruder._id, academicYearId: w.year._id, programId: w.progA._id, yearOfStudy: 1,
      status: 'submitted', applicationNumber: 'APP-DRAFT-0001', submittedAt: new Date(),
    });
    const res = await signIn(intruder).patch(`/api/v1/admissions/applications/${other._id}`).send({ programId: String(progB._id) });
    expect(res.status).toBe(409);
  });
});
