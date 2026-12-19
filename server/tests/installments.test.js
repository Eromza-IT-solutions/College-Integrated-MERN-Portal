// Admission fee in installments, on a real (in-memory) MongoDB through the real router:
// request -> office decision (email + notification) -> paying in order -> the exam form rule of the year's last semester.
import { jest } from '@jest/globals';
import request from 'supertest';
import express from 'express';
import mongoose from 'mongoose';
import { createTestMongo } from './helpers/memoryMongo.js';
import { prepareDatabase, buildWorld } from './helpers/academicsWorld.js';
import User from '../src/models/User.js';
import Student from '../src/models/Student.js';
import Application from '../src/models/Application.js';
import Exam from '../src/models/Exam.js';
import FeeStructure from '../src/models/FeeStructure.js';
import InstallmentRequest from '../src/models/InstallmentRequest.js';
import Notification from '../src/models/Notification.js';
import Payment from '../src/models/Payment.js';
import apiRoutes from '../src/routes/index.js';
import { requestId } from '../src/middleware/requestId.js';
import { errorHandler } from '../src/middleware/errorHandler.js';
import { setGatewayForTests } from '../src/services/payment/index.js';
import { setEmailTransportForTests } from '../src/services/emailService.js';
import { createFakeGateway } from '../src/services/payment/fakeGateway.js';
import { splitInstallments } from '../src/utils/installments.js';

jest.setTimeout(120000);
const DAY = 86400000;
const FEE = 1000000; // Rs 10,000 -> 3,334 + 3,333 + 3,333
const gateway = createFakeGateway();
const MESSAGE = 'My family cannot pay the whole fee at once. Please allow installments.';

let mongod;
let w;
let fee;
let office;
let mails;
let count = 0;

async function call(user, method, url, body) {
  const fresh = await User.findById(user._id).lean();
  const app = express();
  app.use(requestId);
  app.use(express.json());
  app.use((req, _res, next) => { req.user = { id: String(fresh._id), role: fresh.role, departmentId: null, mustChangePassword: false }; next(); });
  app.use('/api/v1', apiRoutes);
  app.use(errorHandler);
  const req = request(app)[method](`/api/v1${url}`);
  return body === undefined ? req : req.send(body);
}
const okData = (res, status = 200) => {
  if (res.status !== status) throw new Error(`Expected ${status}, got ${res.status}: ${JSON.stringify(res.body)}`);
  return res.body.data;
};

/** An applicant whose form is approved and whose fee is unpaid. */
async function approvedApplicant() {
  count += 1;
  const user = await User.create({ fullName: `Applicant ${count}`, email: `applicant${count}@student-mail.in`, passwordHash: 'x'.repeat(60), role: 'applicant', status: 'active' });
  const application = await Application.create({
    applicantUserId: user._id, academicYearId: w.year._id, programId: w.progA._id, yearOfStudy: 1, applicationNumber: `APP-T-${count}`,
    status: 'approved', feeStructureId: fee._id, feeAmountPaise: FEE, feeDueAt: new Date(Date.now() + DAY), student: { fullName: `Applicant ${count}`, email: user.email },
  });
  return { user, application };
}
const ask = (user, application, installments = 3) => call(user, 'post', '/admissions/installments/requests', {
  applicationId: String(application._id), installments, subject: 'Request for fee installments', message: MESSAGE,
});
const decide = (id, body, by = office) => call(by, 'post', `/admissions/installments/requests/${id}/decision`, body);
const order = (user, application) => call(user, 'post', '/payments/orders', { purpose: 'admission', applicationId: String(application._id) });
async function settle(user, placed) {
  const id = `pay_${String(placed.paymentId).slice(-10)}`;
  return okData(await call(user, 'post', `/payments/${placed.paymentId}/verify`, { gatewayPaymentId: id, signature: gateway.sign(placed.gatewayOrderId, id) }));
}
const mine = async (user) => okData(await call(user, 'get', '/admissions/installments/me'));
const mailTo = async (address, subject) => {
  for (let i = 0; i < 100; i += 1) {
    const found = mails.find((m) => m.to === address && subject.test(m.subject));
    if (found) return found;
    await new Promise((r) => { setTimeout(r, 20); });
  }
  throw new Error(`No email to ${address}; got ${mails.map((m) => `${m.to}: ${m.subject}`).join(' | ')}`);
};

beforeAll(async () => {
  mongod = await createTestMongo();
  await mongoose.connect(mongod.getUri(), { dbName: 'installments' });
  await prepareDatabase();
  await Promise.all([InstallmentRequest.init(), Payment.init()]);
  w = await buildWorld();
  office = await User.create({ fullName: 'Admission Office', email: 'office@college-mail.in', passwordHash: 'x'.repeat(60), role: 'admissionAdmin', status: 'active' });
  fee = await FeeStructure.create({ academicYearId: w.year._id, programId: w.progA._id, yearOfStudy: 1, divisionType: 'P.N.G.', feesCategory: 'PAYING', purpose: 'admission', amountPaise: FEE });
  setEmailTransportForTests({ sendMail: async (msg) => { mails.push(msg); } });
  setGatewayForTests(gateway);
}, 180000);
beforeEach(() => { mails = []; });
afterAll(async () => {
  setEmailTransportForTests(null);
  await mongoose.disconnect();
  if (mongod) await mongod.stop();
});

test('the fee is split in whole rupees and always adds up', () => {
  expect(splitInstallments(FEE, 3)).toEqual([333400, 333300, 333300]);
  for (const n of [2, 3, 4, 5, 6]) expect(splitInstallments(1205150, n).reduce((a, b) => a + b, 0)).toBe(1205150);
});

test('the request reaches the admission office by notification and email, and holds the payment deadline', async () => {
  const { user, application } = await approvedApplicant();
  expect((await mine(user)).canRequest).toBe(true);
  const saved = okData(await ask(user, application), 201);
  expect(saved).toMatchObject({ status: 'requested', installments: 3, amountsPaise: [333400, 333300, 333300] });

  expect(await Notification.countDocuments({ userId: office._id, link: '/admission-admin/installments', entityId: saved._id })).toBe(1);
  const mail = await mailTo(office.email, /Request for fee installments/);
  expect(mail.text).toContain(MESSAGE);

  expect((await ask(user, application)).status).toBe(409); // one open request at a time
  expect(await mine(user)).toMatchObject({ canRequest: false, plan: null, request: { status: 'requested' } });
  // The daily job does not cancel it while the office decides.
  expect(await Application.cancelUnpaid({ now: new Date(Date.now() + 10 * DAY) })).toBe(0);

  const listed = okData(await call(office, 'get', '/admissions/installments/requests?status=requested'));
  expect(listed.find((r) => r._id === saved._id)).toMatchObject({ studentName: `Applicant ${count}`, message: MESSAGE, applicationNumber: `APP-T-${count}`,
    className: 'F.Y.', registrationId: String(application._id).slice(-12).toUpperCase(), rollNumber: null, enrollmentNumber: null });
  okData(await decide(saved._id, { approve: false, note: 'done' }));
});

test('only the owner may ask and only the admission office may read or decide', async () => {
  const { user, application } = await approvedApplicant();
  const other = await approvedApplicant();
  expect((await ask(other.user, application)).status).toBe(404);
  expect((await ask(user, application, 1)).status).toBe(400);
  expect((await ask(user, application, 7)).status).toBe(400);
  const saved = okData(await ask(user, application), 201);
  expect((await call(user, 'get', '/admissions/installments/requests')).status).toBe(403);
  expect((await decide(saved._id, { approve: true }, user)).status).toBe(403);
  expect((await decide(saved._id, { approve: false })).status).toBe(400); // a rejection needs a reason
});

test('a rejected request: email and notification with the reason, a new deadline, and the full fee stays payable', async () => {
  const { user, application } = await approvedApplicant();
  const saved = okData(await ask(user, application), 201);
  okData(await decide(saved._id, { approve: false, note: 'Documents for hardship are missing.' }));
  expect((await mailTo(user.email, /not approved/)).text).toContain('Documents for hardship are missing.');
  expect(await Notification.countDocuments({ userId: user._id, title: 'Installment request not approved' })).toBe(1);
  expect(await mine(user)).toMatchObject({ canRequest: true, plan: null, request: { status: 'rejected' } });
  expect((await Application.findById(application._id)).feeDueAt.getTime()).toBeGreaterThan(Date.now() + 2 * DAY);
  expect(okData(await order(user, application), 201).amountPaise).toBe(FEE);
  expect((await decide(saved._id, { approve: true })).status).toBe(409);
});

test('paying the whole fee while the request waits closes the request', async () => {
  const { user, application } = await approvedApplicant();
  const saved = okData(await ask(user, application), 201);
  await settle(user, okData(await order(user, application), 201));
  expect((await InstallmentRequest.findById(saved._id)).status).toBe('closed');
  expect((await decide(saved._id, { approve: true })).status).toBe(409);
  expect((await Application.findById(application._id)).installmentPlan).toBeNull();
});

test('a checkout for the whole fee opened before the approval still settles the whole fee', async () => {
  const { user, application } = await approvedApplicant();
  const full = okData(await order(user, application), 201);
  okData(await decide(okData(await ask(user, application), 201)._id, { approve: true }));
  await settle(user, full);
  expect(await mine(user)).toMatchObject({ balancePaise: 0, plan: { installments: [{ status: 'paid' }, { status: 'paid' }, { status: 'paid' }] } });
  expect((await order(user, application)).status).toBe(409);
});

test('approved: installments are paid in order, the first confirms the admission, and the last-semester exam form needs the full fee', async () => {
  const { user, application } = await approvedApplicant();
  const saved = okData(await ask(user, application), 201);
  okData(await decide(saved._id, { approve: true }));
  const mail = await mailTo(user.email, /approved/);
  expect(mail.text).toContain('₹3,334, ₹3,333, ₹3,333');
  expect(mail.text).toContain('Semester 2 examination form');
  expect(await Notification.countDocuments({ userId: user._id, title: 'Installment request approved' })).toBe(1);

  const first = okData(await order(user, application), 201);
  expect(first.amountPaise).toBe(333400);
  expect(okData(await order(user, application)).paymentId).toBe(first.paymentId); // a second click reuses the order
  await settle(user, first);
  await settle(user, first); // the gateway may repeat itself
  expect(await mine(user)).toMatchObject({ paidPaise: 333400, balancePaise: 666600, plan: { installments: [{ status: 'paid' }, { status: 'due' }, { status: 'upcoming' }] } });

  const admitted = okData(await call(office, 'post', `/admissions/applications/${application._id}/hard-copy`));
  expect(admitted.status).toBe('admitted');
  const student = await Student.findOne({ userId: user._id });
  const row = okData(await call(office, 'get', '/admissions/installments/requests')).find((r) => r.applicationId === String(application._id));
  expect(row).toMatchObject({ rollNumber: student.rollNumber, enrollmentNumber: student.enrollmentNumber });
  const summary = okData(await call(office, 'get', '/admissions/fees/summary'));
  expect(summary.totals.duePaise).toBeGreaterThanOrEqual(666600);

  // Semester 1 is open to them; semester 2, the last of the year, is not.
  const period = { academicYearId: w.year._id, programId: w.progA._id, status: 'open', formOpensAt: new Date(Date.now() - DAY), formClosesAt: new Date(Date.now() + DAY) };
  const [sem1, sem2] = await Exam.create([{ ...period, name: 'Sem 1', semester: 1 }, { ...period, name: 'Sem 2', semester: 2 }], { ordered: true });
  okData(await call(user, 'post', `/exams/${sem1._id}/form`), 201);
  await Student.updateOne({ _id: student._id }, { $set: { currentSemester: 2 } });
  const eligibility = async () => okData(await call(user, 'get', '/exams/eligibility')).exams.find((e) => e._id === String(sem2._id));
  expect(await eligibility()).toMatchObject({ eligible: false, reasons: [{ code: 'ADMISSION_FEE_PENDING' }] });
  const refused = await call(user, 'post', `/exams/${sem2._id}/form`);
  expect(refused.status).toBe(409);
  expect(refused.body.error).toMatchObject({ code: 'ADMISSION_FEE_PENDING' });
  expect(refused.body.error.message).toContain('₹6,666');

  const second = await settle(user, okData(await order(user, application), 201));
  const receipt = await call(user, 'get', `/payments/${second.paymentId}/receipt?format=pdf`);
  expect(receipt.body.toString('latin1')).toContain('Installment 2 of 3');
  expect((await eligibility()).eligible).toBe(false);

  await settle(user, okData(await order(user, application), 201));
  expect(await mine(user)).toMatchObject({ balancePaise: 0 });
  expect((await order(user, application)).status).toBe(409);
  expect((await eligibility()).eligible).toBe(true);
  okData(await call(user, 'post', `/exams/${sem2._id}/form`), 201);
});
