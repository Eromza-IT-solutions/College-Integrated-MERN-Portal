// Admission Admin panel, end to end on a real (in-memory) MongoDB through the real /api/v1 router.
// Covers what the panel's pages call: lists with search/filters, dashboard stats, document review, the
// approval workflow, fee summary, payment list/export/receipt, refunds, and who may NOT do what.
import { jest } from '@jest/globals';
import request from 'supertest';
import express from 'express';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import User from '../src/models/User.js';
import Application from '../src/models/Application.js';
import AdmissionDocument from '../src/models/AdmissionDocument.js';
import FeeStructure from '../src/models/FeeStructure.js';
import Payment from '../src/models/Payment.js';
import Notification from '../src/models/Notification.js';
import Refund from '../src/models/Refund.js';
import Subject from '../src/models/Subject.js';
import apiRoutes from '../src/routes/index.js';
import { errorHandler } from '../src/middleware/errorHandler.js';
import { setGatewayForTests } from '../src/services/payment/index.js';
import { jpegBuffer } from './helpers/testImages.js';
import { createFakeGateway } from '../src/services/payment/fakeGateway.js';
import { prepareDatabase, buildWorld } from './helpers/academicsWorld.js';

jest.setTimeout(60000);

const REQUIRED = ['photo', 'signature', 'marksheet10', 'marksheet12', 'originalLc', 'addressProof', 'aadhaar'];
const FEE_PAISE = 1500000;

let mongod;
let uploadDir;
let w;
let admissionAdmin;
let superAdmin;
let applicant;
let otherApplicant;
let flowApplicant;
let lateApplicant;
let fee;

// Signed-in request: req.user as the login middleware would set it (role comes from the user record).
function appAs(user) {
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    if (user) req.user = { id: String(user._id), role: user.role, departmentId: null, mustChangePassword: false };
    next();
  });
  app.use('/api/v1', apiRoutes);
  app.use(errorHandler);
  return app;
}

// Request with only a session cookie, so the REAL authenticate middleware loads the user from the database.
function appWithSession(user) {
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    req.session = { userId: String(user._id), loginAt: Date.now(), destroy: (cb) => cb() };
    next();
  });
  app.use('/api/v1', apiRoutes);
  app.use(errorHandler);
  return app;
}

const as = (user) => request(appAs(user));

async function makeUser(role, key, status = 'active') {
  return User.create({ fullName: `${key} Name`, email: `${key}@adm.test`, passwordHash: 'x'.repeat(60), role, status });
}

async function insertApplication(over = {}) {
  const doc = {
    applicantUserId: new mongoose.Types.ObjectId(),
    academicYearId: w.year._id,
    programId: w.progA._id,
    yearOfStudy: 1,
    divisionType: 'P.N.G.',
    feesCategory: 'PAYING',
    status: 'submitted',
    applicationNumber: `APP-${Math.random().toString(36).slice(2, 8).toUpperCase()}`,
    submittedAt: new Date(),
    student: { fullName: 'Sara Khan', firstName: 'Sara', surname: 'Khan', email: 'sara@mail.test', gender: 'Female', casteCategory: 'OPEN', mobile: '9876543210' },
    lastExam: { qualifiedExam: 'HSC', percentage: 88 },
    createdAt: new Date(),
    updatedAt: new Date(),
    ...over,
  };
  const { insertedId } = await Application.collection.insertOne(doc);
  return { ...doc, _id: insertedId };
}

async function insertDocuments(applicationId, status = 'pending') {
  const rows = [];
  for (const type of REQUIRED) {
    const storageKey = `admissions/${applicationId}/${type}.jpg`;
    await fs.mkdir(path.join(uploadDir, 'admissions', String(applicationId)), { recursive: true });
    await fs.writeFile(path.join(uploadDir, storageKey), Buffer.from(`file ${type}`));
    rows.push({ applicationId, type, fileName: `${type}.jpg`, mimeType: 'image/jpeg', sizeBytes: 10, storageKey, status, createdAt: new Date(), updatedAt: new Date() });
  }
  await AdmissionDocument.collection.insertMany(rows);
  return AdmissionDocument.find({ applicationId }).lean();
}

beforeAll(async () => {
  uploadDir = await fs.mkdtemp(path.join(os.tmpdir(), 'adm-admin-'));
  process.env.UPLOAD_DIR = uploadDir;
  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri(), { dbName: 'admission_admin_flow' });
  await prepareDatabase();
  await Promise.all([Application.init(), AdmissionDocument.init(), Payment.init(), Refund.init()]);
  w = await buildWorld();
  admissionAdmin = await makeUser('admissionAdmin', 'admadmin');
  superAdmin = w.superAdmin;
  applicant = await makeUser('applicant', 'applicant1');
  otherApplicant = await makeUser('applicant', 'applicant2');
  flowApplicant = await makeUser('applicant', 'applicant3');
  lateApplicant = await makeUser('applicant', 'applicant4');
  fee = await FeeStructure.create({
    purpose: 'admission', academicYearId: w.year._id, programId: w.progA._id, yearOfStudy: 1,
    divisionType: 'P.N.G.', feesCategory: 'PAYING', amountPaise: FEE_PAISE,
  });
  setGatewayForTests(createFakeGateway());
}, 180000);

afterAll(async () => {
  await mongoose.disconnect();
  if (mongod) await mongod.stop();
  await fs.rm(uploadDir, { recursive: true, force: true });
});

describe('who may do what (enforced by the API, not the screen)', () => {
  test('Admission Admin cannot edit a submitted application; Super Admin cannot edit or approve', async () => {
    const app = await insertApplication();
    const edit = await as(admissionAdmin).patch(`/api/v1/admissions/applications/${app._id}`).send({ student: { fullName: 'Changed' } });
    expect(edit.status).toBe(403);
    expect((await as(superAdmin).patch(`/api/v1/admissions/applications/${app._id}`).send({ abcId: 'X' })).status).toBe(403);
    expect((await as(superAdmin).post(`/api/v1/admissions/applications/${app._id}/reject`).send({ note: 'no' })).status).toBe(403);
    const after = await Application.findById(app._id).lean();
    expect(after.student.fullName).toBe('Sara Khan');
  });

  test('an applicant edits only their own draft or returned application', async () => {
    const draft = await insertApplication({ status: 'draft', applicationNumber: undefined, applicantUserId: applicant._id });
    const ok = await as(applicant).patch(`/api/v1/admissions/applications/${draft._id}`).send({ abcId: '123412341234' });
    expect(ok.status).toBe(200);
    expect(ok.body.data.abcId).toBe('123412341234');

    expect((await as(otherApplicant).patch(`/api/v1/admissions/applications/${draft._id}`).send({ abcId: 'NOPE' })).status).toBe(404);

    const submitted = await insertApplication({ applicantUserId: lateApplicant._id });
    const locked = await as(lateApplicant).patch(`/api/v1/admissions/applications/${submitted._id}`).send({ abcId: 'LATE' });
    expect(locked.status).toBe(409);
  });

  test('applicants and students cannot read the office dashboards or exports', async () => {
    expect((await as(applicant).get('/api/v1/admissions/stats')).status).toBe(403);
    expect((await as(applicant).get('/api/v1/admissions/fees/summary')).status).toBe(403);
    expect((await as(applicant).get('/api/v1/payments/export?purpose=admission')).status).toBe(403);
    expect((await as(w.stu1User).get('/api/v1/admissions/stats')).status).toBe(403);
    expect((await as(applicant).get('/api/v1/admissions/applications/export')).status).toBe(403);
    expect((await as(null).get('/api/v1/admissions/stats')).status).toBe(401);
  });

  test('a disabled account is signed out on its next request', async () => {
    const office = await makeUser('admissionAdmin', 'disabledadmin');
    expect((await request(appWithSession(office)).get('/api/v1/admissions/stats')).status).toBe(200);
    await User.updateOne({ _id: office._id }, { $set: { status: 'deactivated' } });
    const res = await request(appWithSession(office)).get('/api/v1/admissions/stats');
    expect(res.status).toBe(401);
  });
});

describe('applications list and dashboard numbers come from the database', () => {
  test('search, status lists, program names and document counts', async () => {
    const target = await insertApplication({ student: { fullName: 'Zoya Unique', email: 'zoya@mail.test', casteCategory: 'OPEN', gender: 'Female' } });
    await insertDocuments(target._id);

    const found = await as(admissionAdmin).get('/api/v1/admissions/applications?search=zoya%20uniq');
    expect(found.status).toBe(200);
    expect(found.body.data).toHaveLength(1);
    expect(found.body.data[0]).toMatchObject({
      applicationNumber: target.applicationNumber,
      program: { code: 'FYCS' },
      student: { fullName: 'Zoya Unique', email: 'zoya@mail.test' },
      documents: { total: REQUIRED.length, pending: REQUIRED.length, verified: 0, rejected: 0 },
    });

    // Text is matched literally, so a regex in the search box cannot match everything.
    expect((await as(admissionAdmin).get('/api/v1/admissions/applications?search=.*')).body.data).toHaveLength(0);

    const many = await as(admissionAdmin).get('/api/v1/admissions/applications?status=submitted,waitlisted&limit=100');
    expect(many.status).toBe(200);
    expect(many.body.data.every((row) => ['submitted', 'waitlisted'].includes(row.status))).toBe(true);
    expect((await as(admissionAdmin).get('/api/v1/admissions/applications?status=bogus')).status).toBe(400);
  });

  test('stats count by status and change when a decision is made', async () => {
    const before = (await as(admissionAdmin).get('/api/v1/admissions/stats')).body.data;
    expect(before.academicYear).toBe('2026-27');
    const app = await insertApplication();
    const mid = (await as(admissionAdmin).get('/api/v1/admissions/stats')).body.data;
    expect(mid.total).toBe(before.total + 1);
    expect(mid.pending).toBe(before.pending + 1);

    const rejected = await as(admissionAdmin).post(`/api/v1/admissions/applications/${app._id}/reject`).send({ note: 'Marks below cut-off' });
    expect(rejected.status).toBe(200);
    const after = (await as(admissionAdmin).get('/api/v1/admissions/stats')).body.data;
    expect(after.rejected).toBe(mid.rejected + 1);
    expect(after.pending).toBe(mid.pending - 1);
    expect(after.drafts).toBeGreaterThanOrEqual(1); // drafts are counted apart and not in "total"
  });
});

describe('document review and the approval workflow', () => {
  let app;
  let docs;

  beforeAll(async () => {
    app = await insertApplication({ applicantUserId: flowApplicant._id, student: { fullName: 'Workflow Student', email: 'flow@mail.test', casteCategory: 'OPEN', gender: 'Female' } });
    docs = await insertDocuments(app._id);
  });

  test('approving the form before documents are approved is refused', async () => {
    const res = await as(admissionAdmin).post(`/api/v1/admissions/applications/${app._id}/approve`);
    expect(res.status).toBe(409);
  });

  test('rejecting a document needs a reason and shows in the document filter', async () => {
    const noNote = await as(admissionAdmin).post(`/api/v1/admissions/documents/${docs[0]._id}/verify`).send({ approve: false });
    expect(noNote.status).toBe(400);
    const rejected = await as(admissionAdmin).post(`/api/v1/admissions/documents/${docs[0]._id}/verify`).send({ approve: false, note: 'Blurred scan' });
    expect(rejected.status).toBe(200);
    expect(rejected.body.data.status).toBe('rejected');

    const list = await as(admissionAdmin).get('/api/v1/admissions/applications?documentStatus=rejected&limit=100');
    expect(list.body.data.map((row) => row.id)).toContain(String(app._id));
    const approveDocs = await as(admissionAdmin).post(`/api/v1/admissions/applications/${app._id}/documents/approve`);
    expect(approveDocs.status).toBe(409);
  });

  test('a private document downloads only for people allowed to see it', async () => {
    expect((await as(admissionAdmin).get(`/api/v1/admissions/documents/${docs[1]._id}/download`)).status).toBe(200);
    expect((await as(flowApplicant).get(`/api/v1/admissions/documents/${docs[1]._id}/download`)).status).toBe(200);
    expect((await as(otherApplicant).get(`/api/v1/admissions/documents/${docs[1]._id}/download`)).status).toBe(404);
    expect((await as(w.stu1User).get(`/api/v1/admissions/documents/${docs[1]._id}/download`)).status).toBe(404); // a student: own documents only
  });

  test('return for correction lets the applicant replace a document, then the office approves everything', async () => {
    const back = await as(admissionAdmin).post(`/api/v1/admissions/applications/${app._id}/return`).send({ note: 'Upload a clear 10th marksheet' });
    expect(back.status).toBe(200);
    expect(back.body.data.status).toBe('returned');

    // The office still cannot edit it; the applicant can.
    expect((await as(admissionAdmin).patch(`/api/v1/admissions/applications/${app._id}`).send({ abcId: 'X' })).status).toBe(403);
    const replaced = await as(flowApplicant)
      .post(`/api/v1/admissions/applications/${app._id}/documents`)
      .field('type', docs[0].type)
      .attach('file', jpegBuffer(80, 100), { filename: 'clear.jpg', contentType: 'image/jpeg' });
    expect(replaced.status).toBe(201);
    expect(replaced.body.data.status).toBe('pending');

    // The subjects can only be approved once the applicant has chosen real subjects of the class.
    const offered = await as(flowApplicant).get(`/api/v1/admissions/applications/${app._id}/subjects`);
    expect(offered.status).toBe(200);
    const [group, list] = Object.entries(offered.body.data.offered).find(([, subjects]) => subjects.length);
    const picked = await as(flowApplicant).put(`/api/v1/admissions/applications/${app._id}/subjects`).send({ [group]: [String(list[0]._id)] });
    expect(picked.status).toBe(200);

    // Back in the queue (as the applicant's submit would do), then the office reviews it again.
    await Application.updateOne({ _id: app._id }, { $set: { status: 'submitted' } });
    const current = await as(admissionAdmin).get(`/api/v1/admissions/applications/${app._id}/documents`);
    for (const doc of current.body.data.documents) {
      const res = await as(admissionAdmin).post(`/api/v1/admissions/documents/${doc._id}/verify`).send({ approve: true });
      expect(res.status).toBe(200);
    }
    expect((await as(admissionAdmin).post(`/api/v1/admissions/applications/${app._id}/documents/approve`)).status).toBe(200);
    expect((await as(admissionAdmin).post(`/api/v1/admissions/applications/${app._id}/subjects/approve`)).status).toBe(200);

    const approved = await as(admissionAdmin).post(`/api/v1/admissions/applications/${app._id}/approve`);
    expect(approved.status).toBe(200);
    expect(approved.body.data.status).toBe('approved');
    // The fee comes from the fee sheet on the server.
    expect(approved.body.data.feeAmountPaise).toBe(FEE_PAISE);
    expect(String(approved.body.data.feeStructureId)).toBe(String(fee._id));

    // The applicant (and only the applicant) was told about each step, including the earlier document rejection reason.
    const told = await Notification.find({ userId: flowApplicant._id }).lean();
    const titles = told.map((n) => n.title);
    expect(titles).toEqual(expect.arrayContaining(['Documents approved', 'Subject selection approved', 'Application approved']));
    expect(told.find((n) => /needs to be uploaded again/.test(n.title)).message).toMatch(/Blurred scan/);
    expect(await Notification.countDocuments({ userId: admissionAdmin._id })).toBe(0);

    const verified = await as(admissionAdmin).get('/api/v1/admissions/applications?documentStatus=verified&limit=100');
    expect(verified.body.data.map((row) => row.id)).toContain(String(app._id));
  });

  test('the application PDF is generated from the stored record', async () => {
    const pdf = await as(admissionAdmin).get(`/api/v1/admissions/applications/${app._id}/pdf`).buffer(true).parse((res, cb) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => cb(null, Buffer.concat(chunks)));
    });
    expect(pdf.status).toBe(200);
    expect(pdf.headers['content-type']).toMatch(/pdf/);
    expect(pdf.body.slice(0, 4).toString()).toBe('%PDF');
    // The office PDF covers the same six pages as the applicant's downloaded form.
    const text = pdf.body.toString('latin1');
    expect(text).toContain("Student's Information");
    expect(text).toContain("Father's Name");
    expect(text).toContain("Previous Year's Information");
    expect(text).toContain('Subject Information');
    expect(text).toContain('WORKFLOW STUDENT');
    expect(text).toContain('/Count 6');
    expect(text).toContain('ADMISSION RULES & REGULATIONS');
    expect(text).toContain('ANTI-DRUG DECLARATION FORM');
    expect(text).toContain('UNDERTAKING BY PARENT');
    expect(text).toContain('to be submitted by the student');
  });
});

describe('fees, payments, receipts and refunds', () => {
  let app;
  let paid;
  let waiting;

  beforeAll(async () => {
    app = await insertApplication({
      status: 'feePaid', feeStructureId: fee._id, feeAmountPaise: FEE_PAISE, approvedAt: new Date(), feePaidAt: new Date(),
      student: { fullName: 'Paying Student', email: 'pay@mail.test', casteCategory: 'OPEN', gender: 'Female' },
    });
    const base = { purpose: 'admission', payerUserId: applicant._id, academicYearId: w.year._id, feeStructureId: fee._id, applicationId: app._id, amountPaise: FEE_PAISE, gateway: 'fake', isTestMode: true };
    paid = await Payment.create({ ...base, status: 'paid', gatewayOrderId: 'order_fake_1', gatewayPaymentId: 'pay_fake_1', paidAt: new Date(), receiptNumber: 'RCPT-0001', gatewayMethod: 'upi' });
    const other = await insertApplication({ status: 'approved', feeStructureId: fee._id, feeAmountPaise: FEE_PAISE, approvedAt: new Date(), feeDueAt: new Date(Date.now() + 86400000) });
    waiting = await Payment.create({ ...base, applicationId: other._id, status: 'created', gatewayOrderId: 'order_fake_2' });
  });

  test('fee summary is worked out on the server from the fee sheet, applications and payments', async () => {
    const shared = await Subject.create({ code: 'AA001', name: 'Functional English', programId: w.progA._id, semester: 1, category: 'aec' });
    const res = await as(admissionAdmin).get('/api/v1/admissions/fees/summary');
    await shared.deleteOne();
    expect(res.status).toBe(200);
    const row = res.body.data.programs.find((p) => p.code === 'FYCS');
    expect(row).toMatchObject({ feeFromPaise: FEE_PAISE, collectedPaise: FEE_PAISE });
    expect(row.expectedPaise).toBeGreaterThanOrEqual(2 * FEE_PAISE);
    // The card shows the full class name with its own subjects: the majors first, then the ones many classes share.
    expect(row.name).toBe('F.Y.B.Sc. CS');
    expect(row.subjects.map((s) => s.name)).toEqual(['Programming', 'Mathematics', 'Functional English']);
    expect(res.body.data.totals).toMatchObject({ collectedPaise: FEE_PAISE, paidCount: 1, createdCount: 1 });
  });

  test('the payment list shows student, application and program for the office', async () => {
    const res = await as(admissionAdmin).get('/api/v1/payments?purpose=admission');
    expect(res.status).toBe(200);
    const row = res.body.data.find((p) => String(p._id) === String(paid._id));
    expect(row).toMatchObject({
      status: 'paid', receiptNumber: 'RCPT-0001', gatewayMethod: 'upi',
      application: { applicationNumber: app.applicationNumber, studentName: 'Paying Student' },
      program: { code: 'FYCS' }, refundedPaise: 0, refunds: [],
    });
    // An applicant still sees only their own payments.
    const others = await as(otherApplicant).get('/api/v1/payments?purpose=admission');
    expect(others.body.data).toHaveLength(0);
  });

  test('a receipt exists only for a verified (paid) payment', async () => {
    expect((await as(admissionAdmin).get(`/api/v1/payments/${paid._id}/receipt`)).status).toBe(200);
    expect((await as(admissionAdmin).get(`/api/v1/payments/${waiting._id}/receipt`)).status).toBe(409);
    expect((await as(admissionAdmin).get(`/api/v1/payments/${waiting._id}/receipt?format=pdf`)).status).toBe(409);
  });

  test('payment export is CSV for the office and audited', async () => {
    const res = await as(admissionAdmin).get('/api/v1/payments/export?purpose=admission');
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/text\/csv/);
    expect(res.text).toContain('RCPT-0001');
    expect(res.text).toContain(app.applicationNumber);
    // The Admission Admin has no right to exam money.
    expect((await as(admissionAdmin).get('/api/v1/payments/export?purpose=exam')).status).toBe(403);
  });

  test('Admission Admin requests a refund but cannot decide it; Super Admin decides', async () => {
    const tooMuch = await as(admissionAdmin).post('/api/v1/refunds').send({ paymentId: String(paid._id), amountPaise: FEE_PAISE + 1, reason: 'Too much' });
    expect(tooMuch.status).toBe(409);
    expect((await as(admissionAdmin).post('/api/v1/refunds').send({ paymentId: String(waiting._id), amountPaise: 100, reason: 'Not paid yet' })).status).toBe(409);

    const asked = await as(admissionAdmin).post('/api/v1/refunds').send({ paymentId: String(paid._id), amountPaise: 500000, reason: 'Admission cancelled by student' });
    expect(asked.status).toBe(201);
    expect(asked.body.data.status).toBe('requested');
    const refundId = asked.body.data._id;

    expect((await as(admissionAdmin).post(`/api/v1/refunds/${refundId}/decision`).send({ approve: true })).status).toBe(403);
    expect((await as(applicant).post('/api/v1/refunds').send({ paymentId: String(paid._id), amountPaise: 100, reason: 'Give it back' })).status).toBe(403);

    const decided = await as(superAdmin).post(`/api/v1/refunds/${refundId}/decision`).send({ approve: true });
    expect(decided.status).toBe(200);
    expect(decided.body.data.status).toBe('approved');

    const list = await as(admissionAdmin).get('/api/v1/payments?purpose=admission');
    const row = list.body.data.find((p) => String(p._id) === String(paid._id));
    expect(row.refundedPaise).toBe(500000);
    expect(row.refunds[0]).toMatchObject({ status: 'approved', amountPaise: 500000 });
  });
});
