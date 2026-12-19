// The whole student journey on a real (in-memory) MongoDB through the real /api/v1 router:
// registration -> admission form (subjects of the chosen class only) -> documents -> office decision -> fee ->
// student record -> exam session -> exam form (same class only) -> exam fee -> approval -> hall ticket.
import { jest } from '@jest/globals';
import request from 'supertest';
import express from 'express';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import mongoose from 'mongoose';
import { createTestMongo } from './helpers/memoryMongo.js';
import { prepareDatabase, buildWorld } from './helpers/academicsWorld.js';
import { jpegBuffer } from './helpers/testImages.js';
import User from '../src/models/User.js';
import Student from '../src/models/Student.js';
import Program from '../src/models/Program.js';
import Subject from '../src/models/Subject.js';
import Enrollment from '../src/models/Enrollment.js';
import FeeStructure from '../src/models/FeeStructure.js';
import apiRoutes from '../src/routes/index.js';
import { requestId } from '../src/middleware/requestId.js';
import { errorHandler } from '../src/middleware/errorHandler.js';
import { setGatewayForTests } from '../src/services/payment/index.js';
import { setEmailTransportForTests } from '../src/services/emailService.js';
import { createFakeGateway } from '../src/services/payment/fakeGateway.js';

jest.setTimeout(120000);

const EMAIL = 'journey@student-mail.in';
const DOCUMENTS = ['photo', 'signature', 'marksheet10', 'marksheet12', 'originalLc', 'addressProof', 'aadhaar'];
const DAY = 86400000;
const dayText = (offset) => new Date(Date.now() + offset * DAY).toISOString().slice(0, 10);

let mongod;
let uploadDir;
let w;
let program; // the class the student chooses; w.progA is another class, whose subjects (CS101, CS102) may never show
let subjects;
let admissionAdmin;
let mails;
const gateway = createFakeGateway();

// Signed in as `user`; the role is read again on every call because an applicant becomes a student on confirmation.
async function call(user, method, url, body) {
  const fresh = user ? await User.findById(user._id).lean() : null;
  const app = express();
  app.use(requestId);
  app.use(express.json());
  app.use((req, _res, next) => {
    if (fresh) req.user = { id: String(fresh._id), role: fresh.role, departmentId: null, mustChangePassword: false };
    next();
  });
  app.use('/api/v1', apiRoutes);
  app.use(errorHandler);
  const req = request(app)[method](`/api/v1${url}`);
  return body === undefined ? req : body(req);
}
const json = (value) => (req) => req.send(value);
const okData = (res, status = 200) => {
  if (res.status !== status) throw new Error(`Expected ${status}, got ${res.status}: ${JSON.stringify(res.body)}`);
  return res.body.data;
};

function formFields() {
  const address = { line1: 'A', line2: 'B', country: 'INDIA', pincode: '411001', state: 'Maharashtra', district: 'Pune', taluka: 'Pune City', location: 'Pune' };
  return {
    admissionType: 'Provisional', divisionType: 'P.N.G.', feesCategory: 'PAYING', aadhaarNumber: '234123412346', abcId: '444455556666',
    student: {
      surname: 'Shaikh', firstName: 'Aman', middleName: 'R', nameCombination: 'Surname First Middle', fullName: 'Shaikh Aman R', gender: 'Male',
      address, mobile: '9876500001', email: EMAIL, birthDate: '2007-01-02', birthPlace: 'Pune', birthPlaceCountry: 'INDIA', nationality: 'INDIAN',
      motherTongue: 'Marathi', maritalStatus: 'Single', bloodGroup: 'O+', religion: 'ISLAM', caste: 'X', casteCategory: 'OPEN',
    },
    parent: { fatherFullName: 'F', motherFirstName: 'M', address, fatherMobile: '9876500002', isAlumni: false },
    lastExam: {
      lastClass: 'XII', instituteName: 'I', boardName: 'B', eligibility: 'Same Institute/College', stateOfResidence: 'Maharashtra', qualifiedExam: 'HSC',
      passingMonth: 'Mar', passingYear: '2026', obtainedMarks: 450, outOfMarks: 600, percentage: 75, result: 'Distinction', attempt: '1st', seatNo: 'S1', hasGap: false,
    },
  };
}

async function pay(user, target) {
  const order = okData(await call(user, 'post', '/payments/orders', json(target)), 201);
  const orderId = order.payment?.gatewayOrderId || order.gatewayOrderId || order.order?.id || order.orderId;
  const paymentId = order.payment?._id || order.paymentId || order._id;
  const gatewayPaymentId = `pay_${String(paymentId).slice(-8)}`;
  return okData(await call(user, 'post', `/payments/${paymentId}/verify`, json({ gatewayPaymentId, signature: gateway.sign(orderId, gatewayPaymentId) })));
}

beforeAll(async () => {
  uploadDir = await fs.mkdtemp(path.join(os.tmpdir(), 'journey-'));
  process.env.UPLOAD_DIR = uploadDir;
  mongod = await createTestMongo();
  await mongoose.connect(mongod.getUri(), { dbName: 'student_journey' });
  await prepareDatabase();
  w = await buildWorld();
  admissionAdmin = await User.create({ fullName: 'Admission Office', email: 'office@journey.test', passwordHash: 'x'.repeat(60), role: 'admissionAdmin', status: 'active' });

  program = await Program.create({ name: 'B.Com. Marketing Management', code: 'BCMK', departmentId: w.deptB._id, level: 'Undergraduate' });
  const make = (code, name, category, semester = 1) => Subject.create({ code, name, programId: program._id, semester, category });
  subjects = {
    marketing: await make('MK101', 'Principles of Marketing', 'major'),
    accounts: await make('MK102', 'Financial Accounting', 'major'),
    economics: await make('MK103', 'Business Economics', 'minor'),
    law: await make('MK104', 'Business Law', 'minor'),
    later: await make('MK201', 'Retail Marketing', 'major', 2),
  };
  const fee = { academicYearId: w.year._id, programId: program._id, yearOfStudy: 1, divisionType: 'P.N.G.', feesCategory: 'PAYING' };
  await FeeStructure.create([{ ...fee, purpose: 'admission', amountPaise: 1500000 }, { ...fee, purpose: 'exam', amountPaise: 80000 }]);

  mails = [];
  setEmailTransportForTests({ sendMail: async (msg) => { mails.push(msg); } });
  setGatewayForTests(gateway);
}, 180000);

afterAll(async () => {
  setEmailTransportForTests(null);
  await mongoose.disconnect();
  if (mongod) await mongod.stop();
  await fs.rm(uploadDir, { recursive: true, force: true });
});

describe('student journey from registration to hall ticket', () => {
  let student; // the account
  let applicationId;
  let examId;
  let formId;
  let ticket;
  const startsOn = dayText(20);
  const endsOn = dayText(30);

  test('a new student registers and may choose any class', async () => {
    okData(await call(null, 'post', '/auth/register', json({ fullName: 'Aman Shaikh', email: EMAIL, password: 'Correct-Horse-Battery-9' })), 201);
    student = await User.findOne({ email: EMAIL });
    expect(student.role).toBe('applicant');
    await User.updateOne({ _id: student._id }, { $set: { status: 'active' } }); // the email link does this

    const options = okData(await call(student, 'get', '/admissions/options'));
    expect(options.programs.map((p) => p.name)).toEqual(expect.arrayContaining(['B.Com. Marketing Management', 'F.Y.B.Sc. CS']));
  });

  test('the subjects step offers only the first-semester subjects of the chosen class', async () => {
    const offered = okData(await call(student, 'get', `/admissions/subjects?programId=${program._id}&yearOfStudy=1`));
    expect(Object.values(offered).flat().map((s) => s.code).sort()).toEqual(['MK101', 'MK102', 'MK103', 'MK104']);

    applicationId = okData(await call(student, 'post', '/admissions/applications', json({
      ...formFields(), academicYearId: String(w.year._id), programId: String(program._id), yearOfStudy: 1,
    })), 201)._id;

    const wrong = await call(student, 'put', `/admissions/applications/${applicationId}/subjects`, json({ major: [String(w.subject1._id)] }));
    expect(wrong.status).toBe(400); // a subject of another class
    okData(await call(student, 'put', `/admissions/applications/${applicationId}/subjects`, json({ minor: [String(subjects.economics._id)] })));
  });

  test('the form is accepted only with every required document', async () => {
    const early = await call(student, 'post', `/admissions/applications/${applicationId}/submit`);
    expect(early.status).toBe(400);
    expect(early.body.error.message).toMatch(/documents are not uploaded/);

    for (const type of DOCUMENTS) {
      const image = type === 'signature' ? jpegBuffer(80, 50) : jpegBuffer(80, 100);
      okData(await call(student, 'post', `/admissions/applications/${applicationId}/documents`, (req) => {
        req.field('type', type);
        if (type === 'addressProof') req.field('proofType', 'Aadhaar');
        return req.attach('file', image, { filename: `${type}.jpg`, contentType: 'image/jpeg' });
      }), 201);
    }
    expect(okData(await call(student, 'post', `/admissions/applications/${applicationId}/submit`)).status).toBe('submitted');
  });

  test('the office sends the form back, the student corrects it, and the office approves it', async () => {
    const url = `/admissions/applications/${applicationId}`;
    expect(okData(await call(admissionAdmin, 'post', `${url}/return`, json({ note: 'Check the address' }))).status).toBe('returned');
    expect(okData(await call(student, 'post', `${url}/submit`)).status).toBe('submitted');

    okData(await call(admissionAdmin, 'post', `${url}/subjects/approve`));
    for (const doc of okData(await call(admissionAdmin, 'get', `${url}/documents`)).documents) {
      okData(await call(admissionAdmin, 'post', `/admissions/documents/${doc._id}/verify`, json({ approve: true })));
    }
    okData(await call(admissionAdmin, 'post', `${url}/documents/approve`));
    const approved = okData(await call(admissionAdmin, 'post', `${url}/approve`));
    expect(approved).toMatchObject({ status: 'approved', feeAmountPaise: 1500000 });
  });

  test('fee paid and hard copy received: the student record is created with the chosen subjects', async () => {
    expect(await Student.countDocuments({ userId: student._id })).toBe(0);
    await pay(student, { purpose: 'admission', applicationId });
    const done = okData(await call(admissionAdmin, 'post', `/admissions/applications/${applicationId}/hard-copy`));
    expect(done.status).toBe('admitted');
    expect(done.studentRecord.enrollmentNumber).toMatch(/^ENR/);

    const record = await Student.findOne({ userId: student._id }).lean();
    expect(String(record.programId)).toBe(String(program._id));
    expect((await User.findById(student._id)).role).toBe('student');
    // The admission form stays available after the admission.
    const admittedStudent = await User.findById(student._id);
    const form = await call(admittedStudent, 'get', `/admissions/applications/${record.applicationId}/pdf`);
    expect(form.status).toBe(200);
    expect(form.body.subarray(0, 4).toString()).toBe('%PDF');
    const rows = await Enrollment.find({ studentId: record._id }).populate('subjectId', 'code').lean();
    expect(rows.map((r) => r.subjectId.code).sort()).toEqual(['MK101', 'MK102', 'MK103']);
  });

  test('the exam admin creates a session with the form dates and the paper dates together', async () => {
    const body = {
      name: 'First Semester Examination', academicYearId: String(w.year._id), programId: String(program._id), semester: 1,
      formOpensAt: new Date(Date.now() - DAY).toISOString(), formClosesAt: new Date(Date.now() + 10 * DAY).toISOString(),
    };
    const backwards = await call(w.examAdmin, 'post', '/exams', json({ ...body, examStartsAt: endsOn, examEndsAt: startsOn }));
    expect(backwards.status).toBe(400);
    expect(backwards.body.error.message).toBe('The exam end date cannot be before the start date');

    const exam = okData(await call(w.examAdmin, 'post', '/exams', json({ ...body, examStartsAt: startsOn, examEndsAt: endsOn })), 201);
    examId = exam._id;
    expect([exam.examStartsAt, exam.examEndsAt]).toEqual([`${startsOn}T00:00:00.000Z`, `${endsOn}T00:00:00.000Z`]);

    const reference = okData(await call(w.examAdmin, 'get', `/exams/reference?programId=${program._id}&semester=1`));
    expect(reference.subjects.map((s) => s.code)).toEqual(['MK101', 'MK102', 'MK103', 'MK104']);

    const paper = (subject, date, startTime = '10:00', endTime = '12:30') => ({ subjectId: String(subject._id), date, startTime, endTime, room: 'Hall 3' });
    const foreign = await call(w.examAdmin, 'patch', `/exams/${examId}`, json({ schedule: [paper(w.subject1, dayText(21))] }));
    expect(foreign.body.error.code).toBe('SCHEDULE_SUBJECT_INVALID');
    const outside = await call(w.examAdmin, 'patch', `/exams/${examId}`, json({ schedule: [paper(subjects.marketing, dayText(31))] }));
    expect(outside.body.error.code).toBe('EXAM_PERIOD_INVALID');
    okData(await call(w.examAdmin, 'patch', `/exams/${examId}`, json({
      status: 'open',
      schedule: [
        paper(subjects.marketing, dayText(21)),
        paper(subjects.accounts, dayText(23), '14:00', '16:30'),
        paper(subjects.economics, dayText(25)),
        paper(subjects.law, dayText(27)),
      ],
    })));
  });

  test('the exam form offers only the subjects this student takes in this class', async () => {
    const { exams } = okData(await call(student, 'get', '/exams/eligibility'));
    expect(exams).toHaveLength(1); // the exam of the other class is not listed
    expect(exams[0]).toMatchObject({ _id: examId, eligible: true });
    expect(exams[0].offered.map((s) => s.name)).toEqual(['Principles of Marketing', 'Financial Accounting', 'Business Economics']);

    const form = okData(await call(student, 'post', `/exams/${examId}/form`), 201);
    formId = form._id;
    for (const subject of [w.subject1, subjects.law, subjects.later]) {
      const refused = await call(student, 'put', `/exam-forms/${formId}/subjects`, json({ subjectIds: [String(subject._id)] }));
      expect(refused.status).toBe(400);
    }
    okData(await call(student, 'put', `/exam-forms/${formId}/subjects`, json({ subjectIds: form.offered.map((s) => s._id) })));
    expect(okData(await call(student, 'post', `/exam-forms/${formId}/continue`))).toMatchObject({ status: 'submitted', feeAmountPaise: 80000 });
  });

  test('the submitted form reaches the exam admin, who approves it; only then the student pays the exam fee', async () => {
    // Not approved yet: the fee cannot be paid.
    const early = await call(student, 'post', '/payments/orders', json({ purpose: 'exam', examFormId: formId }));
    expect(early.status).toBe(409);

    const forms = okData(await call(w.examAdmin, 'get', `/exam-forms?examId=${examId}`));
    expect(forms).toHaveLength(1);
    expect(forms[0].status).toBe('submitted');
    expect(okData(await call(w.examAdmin, 'post', `/exam-forms/${formId}/decision`, json({ approve: true }))).status).toBe('pendingPayment');

    await pay(student, { purpose: 'exam', examFormId: formId });
    const [paid] = okData(await call(w.examAdmin, 'get', `/exam-forms?examId=${examId}`));
    expect(paid.status).toBe('approved');
  });

  test('the hall ticket has the right class, subjects, dates and times, and downloads as a PDF', async () => {
    okData(await call(w.examAdmin, 'post', `/exams/${examId}/hall-tickets/generate`, json({})), 201);
    [ticket] = okData(await call(student, 'get', '/exam-forms/hall-tickets/me'));
    expect(ticket).toMatchObject({ programName: 'B.Com. Marketing Management', semester: 1, status: 'issued', examName: 'First Semester Examination' });
    expect(ticket.schedule.map((s) => [s.code, s.name, s.date.slice(0, 10), s.startTime, s.endTime, s.room])).toEqual([
      ['MK101', 'Principles of Marketing', dayText(21), '10:00', '12:30', 'Hall 3'],
      ['MK102', 'Financial Accounting', dayText(23), '14:00', '16:30', 'Hall 3'],
      ['MK103', 'Business Economics', dayText(25), '10:00', '12:30', 'Hall 3'],
    ]);
    const pdf = await call(student, 'get', `/exam-forms/hall-tickets/${ticket._id}/pdf`);
    expect(pdf.status).toBe(200);
    expect(pdf.body.subarray(0, 4).toString()).toBe('%PDF');
    const text = pdf.body.toString('latin1');
    // The printed hall ticket format: dates as "23-Dec-26", the start time as "02:00 PM".
    const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const accountsDay = new Date(`${dayText(23)}T00:00:00Z`);
    const printedDay = `${String(accountsDay.getUTCDate()).padStart(2, '0')}-${MONTHS[accountsDay.getUTCMonth()]}-${String(accountsDay.getUTCFullYear()).slice(-2)}`;
    expect(text).toContain('Financial Accounting');
    expect(text).toContain(printedDay);
    expect(text).toContain('02:00 PM');
    expect(text).not.toContain('Business Law');
  });
});
