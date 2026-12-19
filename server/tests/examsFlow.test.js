import { jest } from '@jest/globals';
import request from 'supertest';
import mongoose from 'mongoose';
import { createTestMongo } from './helpers/memoryMongo.js';
import Application from '../src/models/Application.js';
import ExamForm from '../src/models/ExamForm.js';
import FeeStructure from '../src/models/FeeStructure.js';
import AuditLog from '../src/models/AuditLog.js';
import { prepareDatabase, appFor, buildWorld } from './helpers/academicsWorld.js';

jest.setTimeout(60000);

let mongod;
let w;
const as = (user) => appFor(user);
const examAdmin = () => as({ id: w.examAdmin._id, role: 'examAdmin' });
const student = () => as({ id: w.stu2User._id, role: 'student' });

beforeAll(async () => {
  mongod = await createTestMongo();
  await mongoose.connect(mongod.getUri(), { dbName: 'exams_api_test' });
  await prepareDatabase();
  w = await buildWorld();

  await FeeStructure.create({
    purpose: 'exam',
    academicYearId: w.year._id,
    programId: w.progA._id,
    yearOfStudy: 1,
    divisionType: 'P.N.G.',
    feesCategory: 'PAYING',
    amountPaise: 80000,
  });

  const application = await Application.create({
    applicantUserId: w.stu2User._id,
    academicYearId: w.year._id,
    programId: w.progA._id,
    feesCategory: 'PAYING',
    divisionType: 'P.N.G.',
    student: { fullName: 'Student Two', mobile: '9876543210', email: 'stu2@test.edu' },
  });
  await mongoose.model('Student').updateOne({ _id: w.stu2._id }, { $set: { applicationId: application._id } });
}, 180000);

afterAll(async () => {
  await mongoose.disconnect();
  if (mongod) await mongod.stop();
});

function examBody(over = {}) {
  return {
    name: 'End Semester API Exam',
    academicYearId: String(w.year._id),
    programId: String(w.progA._id),
    semester: 1,
    formOpensAt: new Date(Date.now() - 3600000).toISOString(),
    formClosesAt: new Date(Date.now() + 86400000).toISOString(),
    ...over,
  };
}

describe('exam routes', () => {
  let examId;
  let formId;

  test('only an exam admin can create an exam', async () => {
    expect((await request(student()).post('/exams').send(examBody())).status).toBe(403);

    const res = await request(examAdmin()).post('/exams').send(examBody());
    expect(res.status).toBe(201);
    expect(res.body.data.status).toBe('draft');
    examId = res.body.data._id;
    expect(await AuditLog.countDocuments({ action: 'examCreated' })).toBe(1);
  });

  test('exam admins can load scoped reference data for the exam forms', async () => {
    expect((await request(student()).get('/exams/reference')).status).toBe(403);

    const res = await request(examAdmin()).get('/exams/reference');
    expect(res.status).toBe(200);
    expect(res.body.data.academicYears.map((year) => year._id)).toContain(String(w.year._id));
    expect(res.body.data.programs.map((program) => program._id)).toContain(String(w.progA._id));
    expect(res.body.data.subjects.map((subject) => subject._id)).toEqual(expect.arrayContaining([String(w.subject1._id)]));

    const filtered = await request(examAdmin()).get('/exams/reference').query({
      programId: String(w.progA._id),
      semester: 1,
    });
    expect(filtered.status).toBe(200);
    expect(filtered.body.data.subjects.length).toBeGreaterThan(0);
    expect(filtered.body.data.subjects.every((subject) => subject.programId === String(w.progA._id) && subject.semester === 1)).toBe(true);
  });

  test('reference data lists the subjects of every class, not only the first 200', async () => {
    const Subject = mongoose.model('Subject');
    const extra = Array.from({ length: 205 }, (_, i) => ({ code: `AA${String(i).padStart(3, '0')}`, name: `Extra ${i}`, programId: w.progA._id, semester: 6, category: 'major' }));
    await Subject.insertMany(extra);
    try {
      const res = await request(examAdmin()).get('/exams/reference');
      expect(res.body.data.subjects).toHaveLength(207);
      expect(res.body.data.subjects.map((subject) => subject.code)).toContain('CS101');
    } finally {
      await Subject.deleteMany({ code: /^AA/ });
    }
  });

  test('bad dates are refused and the exam can be opened', async () => {
    const bad = await request(examAdmin()).post('/exams').send(examBody({
      name: 'Bad Exam',
      formClosesAt: new Date(Date.now() - 7200000).toISOString(),
    }));
    expect(bad.status).toBe(400);

    const opened = await request(examAdmin()).patch(`/exams/${examId}`).send({ status: 'open' });
    expect(opened.status).toBe(200);
    expect(opened.body.data.status).toBe('open');
  });

  test('a schedule must use papers from this class and end after it starts', async () => {
    const wrongSubject = await request(examAdmin()).post('/exams').send(examBody({
      name: 'Wrong Subject Exam',
      schedule: [{
        subjectId: String(new mongoose.Types.ObjectId()),
        date: '2026-11-20',
        startTime: '10:00',
        endTime: '12:00',
      }],
    }));
    expect(wrongSubject.status).toBe(400);
    expect(wrongSubject.body.error.code).toBe('SCHEDULE_SUBJECT_INVALID');

    const badTime = await request(examAdmin()).post('/exams').send(examBody({
      name: 'Bad Time Exam',
      schedule: [{
        subjectId: String(w.subject1._id),
        date: '2026-11-20',
        startTime: '12:00',
        endTime: '10:00',
      }],
    }));
    expect(badTime.status).toBe(400);
    expect(badTime.body.error.code).toBe('VALIDATION_ERROR');
  });

  test('before starting the form the student already sees the subjects of their class and semester', async () => {
    expect(await ExamForm.countDocuments({ examId, studentId: w.stu2._id })).toBe(0);
    const res = await request(student()).get('/exams/eligibility');
    expect(res.status).toBe(200);
    const exam = res.body.data.exams.find((row) => row._id === examId);
    expect(exam).toMatchObject({ eligible: true, form: null });
    expect(exam.offered.map((subject) => subject.code)).toEqual(['CS101', 'CS102']);
    expect(exam.offered[0]).toEqual(expect.objectContaining({ _id: expect.any(String), name: 'Programming', credits: expect.any(Number) }));
  });

  test('a student with no enrolment for the semester is offered the class subjects of that semester', async () => {
    const Enrollment = mongoose.model('Enrollment');
    const saved = await Enrollment.find({ studentId: w.stu2._id }).lean();
    await Enrollment.deleteMany({ studentId: w.stu2._id });
    try {
      const offered = await ExamForm.subjectsFor({ studentId: w.stu2._id, programId: w.progA._id, semester: 1 });
      expect(offered.map((subject) => subject.code)).toEqual(['CS101', 'CS102']);
      expect(await ExamForm.subjectsFor({ studentId: w.stu2._id, programId: w.progA._id, semester: 2 })).toEqual([]);
    } finally {
      await Enrollment.insertMany(saved);
    }
  });

  test('a student sees the open exam and starts a form with the offered subjects', async () => {
    const available = await request(student()).get('/exams/available');
    expect(available.status).toBe(200);
    expect(available.body.data.map((exam) => exam._id)).toContain(examId);

    const started = await request(student()).post(`/exams/${examId}/form`);
    expect(started.status).toBe(201);
    expect(started.body.data.details).toMatchObject({ enrollmentNumber: 'EN002', semester: 1, feesCategory: 'PAYING' });
    expect(started.body.data.offered.map((subject) => subject.code).sort()).toEqual(['CS101', 'CS102']);
    formId = started.body.data._id;
  });

  test('the student ticks subjects and submits the form for approval (no payment yet)', async () => {
    const ticked = await request(student()).put(`/exam-forms/${formId}/subjects`).send({ subjectIds: [String(w.subject1._id)] });
    expect(ticked.status).toBe(200);
    expect(ticked.body.data.subjects).toHaveLength(1);

    const continued = await request(student()).post(`/exam-forms/${formId}/continue`);
    expect(continued.status).toBe(200);
    expect(continued.body.data).toMatchObject({ status: 'submitted', feeAmountPaise: 80000 });
    expect(continued.body.data.paymentId).toBeUndefined();

    // With the exam office now: the student cannot change it.
    expect((await request(student()).put(`/exam-forms/${formId}/subjects`).send({ subjectIds: [String(w.subject2._id)] })).status).toBe(409);
  });

  test('an exam admin can list forms and approve a submitted one; the student is then told to pay', async () => {
    const list = await request(examAdmin()).get(`/exams/${examId}/forms`);
    expect(list.status).toBe(200);
    expect(list.body.meta.total).toBe(1);
    expect(list.body.data[0].subjects).toHaveLength(1);

    const rejected = await request(examAdmin()).post(`/exam-forms/${formId}/decision`).send({ approve: false });
    expect(rejected.status).toBe(400);

    const approved = await request(examAdmin()).post(`/exam-forms/${formId}/decision`).send({ approve: true });
    expect(approved.status).toBe(200);
    expect(approved.body.data.status).toBe('pendingPayment');
    const note = await mongoose.connection.collection('notifications').findOne({ title: 'Exam form approved' }, { sort: { _id: -1 } });
    expect(note.message).toMatch(/^Your examination form was approved\. Pay the examination fee of ₹800 by .+ to complete it\.$/);

    // Approved once: it cannot be decided again.
    expect((await request(examAdmin()).post(`/exam-forms/${formId}/decision`).send({ approve: false, note: 'x' })).status).toBe(409);
  });

  test('an approved form cannot be changed', async () => {
    const res = await request(student()).put(`/exam-forms/${formId}/subjects`).send({ subjectIds: [String(w.subject2._id)] });
    expect(res.status).toBe(409);
  });

  test('a rejected form whose fee was paid (under the old pay-first order) is corrected and sent back without paying again', async () => {
    const paymentId = new mongoose.Types.ObjectId();
    await ExamForm.updateOne({ _id: formId }, {
      $set: { status: 'rejected', paymentId, decisionNote: 'Tick Mathematics too', decidedAt: new Date(), decidedByUserId: w.examAdmin._id },
    });

    const ticked = await request(student()).put(`/exam-forms/${formId}/subjects`)
      .send({ subjectIds: [String(w.subject1._id), String(w.subject2._id)] });
    expect(ticked.status).toBe(200);
    expect(ticked.body.data.subjects.map((s) => s.code).sort()).toEqual(['CS101', 'CS102']);

    const resent = await request(student()).post(`/exam-forms/${formId}/continue`);
    expect(resent.status).toBe(200);
    expect(resent.body.data).toMatchObject({ status: 'submitted', feeAmountPaise: 80000, paymentId: String(paymentId) });
    expect(resent.body.data.decisionNote).toBeUndefined();
    expect(resent.body.data.decidedByUserId).toBeNull();

    const audit = await AuditLog.findOne({ action: 'examFormResubmitted' }).lean();
    expect(audit.details).toMatchObject({ status: 'submitted', previousStatus: 'rejected', rejectedFor: 'Tick Mathematics too' });

    // The exam office decides again.
    const approved = await request(examAdmin()).post(`/exam-forms/${formId}/decision`).send({ approve: true });
    expect(approved.status).toBe(200);
    expect(approved.body.data.status).toBe('approved');
  });

  test('a rejected form with no fee paid goes back to the exam office for approval', async () => {
    await ExamForm.updateOne({ _id: formId }, { $set: { status: 'rejected', decisionNote: 'Wrong subjects' }, $unset: { paymentId: 1 } });
    const resent = await request(student()).post(`/exam-forms/${formId}/continue`);
    expect(resent.status).toBe(200);
    expect(resent.body.data.status).toBe('submitted');
  });

  test('once the form window has closed, a rejected form can no longer be corrected', async () => {
    await ExamForm.updateOne({ _id: formId }, { $set: { status: 'rejected', decisionNote: 'Late' } });
    const Exam = mongoose.model('Exam');
    const exam = await Exam.findById(examId).lean();
    await Exam.updateOne({ _id: examId }, { $set: { formClosesAt: new Date(Date.now() - 1000), formOpensAt: new Date(Date.now() - 7200000) } });
    try {
      const ticked = await request(student()).put(`/exam-forms/${formId}/subjects`).send({ subjectIds: [String(w.subject1._id)] });
      expect(ticked.status).toBe(409);
      expect(ticked.body.error.message).toMatch(/closed/);
      expect((await request(student()).post(`/exam-forms/${formId}/continue`)).status).toBe(409);
      expect((await ExamForm.findById(formId)).status).toBe('rejected');
    } finally {
      await Exam.updateOne({ _id: examId }, { $set: { formClosesAt: exam.formClosesAt, formOpensAt: exam.formOpensAt } });
    }
  });

  test("another student cannot read someone else's form", async () => {
    const other = as({ id: w.stu1User._id, role: 'student' });
    expect((await request(other).get(`/exam-forms/${formId}`)).status).toBe(404);
  });
});

describe('exam start and end dates (Exam Timetable "Exam Dates")', () => {
  let periodExamId;
  const paper = (date) => ({ subjectId: String(w.subject1._id), date, startTime: '10:00', endTime: '12:00', room: 'Hall 1' });
  const patch = (body, who = examAdmin()) => request(who).patch(`/exams/${periodExamId}`).send(body);

  beforeAll(async () => {
    const res = await request(examAdmin()).post('/exams').send(examBody({ name: 'Exam Period Exam' }));
    periodExamId = res.body.data._id;
  });

  test('the exam admin sets the start and end date; they are saved and audited', async () => {
    expect((await patch({ examStartsAt: '2026-12-01', examEndsAt: '2026-12-10' }, student())).status).toBe(403);

    const res = await patch({ examStartsAt: '2026-12-01', examEndsAt: '2026-12-10' });
    expect(res.status).toBe(200);
    expect(res.body.data.examStartsAt).toBe('2026-12-01T00:00:00.000Z');
    expect(res.body.data.examEndsAt).toBe('2026-12-10T00:00:00.000Z');
    const audit = await AuditLog.findOne({ action: 'examUpdated', entityId: periodExamId }).sort({ createdAt: -1 }).lean();
    expect(audit.details.changed).toEqual(['examStartsAt', 'examEndsAt']);
  });

  test('wrong dates are refused with a clear reason', async () => {
    const backwards = await patch({ examStartsAt: '2026-12-10', examEndsAt: '2026-12-01' });
    expect(backwards.status).toBe(400);
    expect(backwards.body.error.message).toBe('The exam end date cannot be before the start date');

    const onlyOne = await patch({ examStartsAt: null });
    expect(onlyOne.status).toBe(400);
    expect(onlyOne.body.error.message).toBe('Give both the exam start date and the end date');

    expect((await patch({ examStartsAt: '2026-02-31', examEndsAt: '2026-03-05' })).status).toBe(400); // no 31 February
    expect((await patch({ examStartsAt: '01/12/2026', examEndsAt: '2026-12-10' })).status).toBe(400);
  });

  test('papers must be inside the exam period, on either side and on the first and last day', async () => {
    expect((await patch({ schedule: [paper('2026-12-01'), { ...paper('2026-12-10'), subjectId: String(w.subject2._id) }] })).status).toBe(200);

    const outside = await patch({ schedule: [paper('2026-12-11')] });
    expect(outside.status).toBe(400);
    expect(outside.body.error.code).toBe('EXAM_PERIOD_INVALID');
    expect(outside.body.error.message).toMatch(/Every paper must be between 1 Dec 2026 and 10 Dec 2026\. 1 paper\(s\) fall outside: 11 Dec 2026\./);
    expect((await patch({ schedule: [paper('2026-11-30')] })).status).toBe(400);
  });

  test('a new period that would leave a saved paper outside is refused and nothing changes', async () => {
    const res = await patch({ examStartsAt: '2026-12-02', examEndsAt: '2026-12-10' });
    expect(res.status).toBe(400);
    expect(res.body.error.message).toMatch(/fall outside: 1 Dec 2026/);
    const exam = await mongoose.model('Exam').findById(periodExamId).lean();
    expect(exam.examStartsAt.toISOString()).toBe('2026-12-01T00:00:00.000Z');
    expect(exam.schedule).toHaveLength(2);
  });

  test('the period can be cleared, and without one any paper date is allowed', async () => {
    const cleared = await patch({ examStartsAt: null, examEndsAt: null });
    expect(cleared.status).toBe(200);
    expect(cleared.body.data.examStartsAt).toBeNull();
    expect((await patch({ schedule: [paper('2027-01-15')] })).status).toBe(200);
  });
});
