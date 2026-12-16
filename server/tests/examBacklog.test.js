// A student promoted with a backlog fills one exam form for the next semester: its regular subjects plus the papers
// still to clear. Real (in-memory) MongoDB, real routes.
import { jest } from '@jest/globals';
import request from 'supertest';
import mongoose from 'mongoose';
import { createTestMongo } from './helpers/memoryMongo.js';
import { prepareDatabase, appFor, buildWorld } from './helpers/academicsWorld.js';
import Application from '../src/models/Application.js';
import Enrollment from '../src/models/Enrollment.js';
import ExamForm from '../src/models/ExamForm.js';
import FeeStructure from '../src/models/FeeStructure.js';
import Result from '../src/models/Result.js';
import Student from '../src/models/Student.js';
import Subject from '../src/models/Subject.js';

jest.setTimeout(60000);

const DAY = 86400000;
let mongod;
let w;
let sem2;
let sem3;
let examId;
let formId;
let firstSheet;
const examAdmin = () => appFor({ id: w.examAdmin._id, role: 'examAdmin' });
const failing = () => appFor({ id: w.stu1User._id, role: 'student' }); // failed CS101 in semester 1
const clear = () => appFor({ id: w.stu2User._id, role: 'student' }); // passed everything
const okData = (res, status = 200) => {
  if (res.status !== status) throw new Error(`Expected ${status}, got ${res.status}: ${JSON.stringify(res.body)}`);
  return res.body.data;
};
const offeredTo = async (app) => okData(await request(app).get('/exams/eligibility')).exams
  .find((e) => e._id === examId).offered.map((s) => [s.code, s.semester, s.isBacklog]);
const paper = (subject, day) => ({ subjectId: String(subject._id), date: new Date(Date.now() + day * DAY).toISOString().slice(0, 10), startTime: '10:00', endTime: '12:00', room: 'H1' });

async function publishedSheet(form, marksOf) {
  const sheet = await Result.openForApprovedForm(form._id);
  await sheet.enterMarks(sheet.lines.map((l) => ({ subjectId: l.subjectId, ...marksOf(l) })));
  return Result.publish(sheet._id, { byUserId: w.examAdmin._id });
}
const PASS = { internalMarks: 32, externalMarks: 48 }; // 80%: A+, 9 points
const FAIL = { internalMarks: 10, externalMarks: 10 };

beforeAll(async () => {
  mongod = await createTestMongo();
  await mongoose.connect(mongod.getUri(), { dbName: 'exam_backlog_test' });
  await prepareDatabase();
  w = await buildWorld();
  const make = (code, name, semester) => Subject.create({ code, name, semester, programId: w.progA._id, category: 'major' });
  // The same code as a semester 1 subject: codes are unique only inside a semester.
  sem2 = [await make('CS101', 'Programming II', 2), await make('CS202', 'Databases', 2)];
  sem3 = await make('CS301', 'Networks', 3);
  await FeeStructure.create({ purpose: 'exam', academicYearId: w.year._id, programId: w.progA._id, yearOfStudy: 1, divisionType: 'P.N.G.', feesCategory: 'PAYING', amountPaise: 0 });

  const form2 = await ExamForm.create({ examId: w.exam._id, studentId: w.stu2._id, status: 'approved', details: w.examForm.details, subjects: w.examForm.subjects });
  firstSheet = await publishedSheet(w.examForm, (l) => (l.code === 'CS101' ? FAIL : PASS));
  await publishedSheet(form2, () => PASS);

  for (const [s, user] of [[w.stu1, w.stu1User], [w.stu2, w.stu2User]]) {
    const application = await Application.create({
      applicantUserId: user._id, academicYearId: w.year._id, programId: w.progA._id, feesCategory: 'PAYING', divisionType: 'P.N.G.',
      student: { fullName: user.fullName, mobile: '9876543210', email: user.email },
    });
    await Student.updateOne({ _id: s._id }, { $set: { applicationId: application._id, currentSemester: 2 } });
    for (const sub of sem2) await Enrollment.create({ studentId: s._id, subjectId: sub._id, semester: 2, academicYearId: w.year._id });
  }
  examId = okData(await request(examAdmin()).post('/exams').send({
    name: 'Second Semester Examination', academicYearId: String(w.year._id), programId: String(w.progA._id), semester: 2,
    formOpensAt: new Date(Date.now() - DAY).toISOString(), formClosesAt: new Date(Date.now() + DAY).toISOString(),
  }), 201)._id;
  okData(await request(examAdmin()).patch(`/exams/${examId}`).send({ status: 'open' }));
}, 180000);

afterAll(async () => {
  await mongoose.disconnect();
  if (mongod) await mongod.stop();
});

const REGULAR = [['CS101', 2, false], ['CS202', 2, false]];
const WITH_BACKLOG = [...REGULAR, ['CS101', 1, true]];

test('the next semester form offers the regular subjects and the failed paper, marked as backlog', async () => {
  expect(await offeredTo(failing())).toEqual(WITH_BACKLOG);
});

test('a student without a backlog is offered only the regular subjects', async () => {
  expect(await offeredTo(clear())).toEqual(REGULAR);
});

test('a result that is not published does not reveal a backlog', async () => {
  await Result.unpublish(firstSheet._id, { reason: 'check' });
  expect(await offeredTo(failing())).toEqual(REGULAR);
  await Result.publish(firstSheet._id, { byUserId: w.examAdmin._id });
});

test('another student cannot tick a paper they have already passed', async () => {
  const form = okData(await request(clear()).post(`/exams/${examId}/form`), 201);
  const res = await request(clear()).put(`/exam-forms/${form._id}/subjects`).send({ subjectIds: [String(w.subject1._id)] });
  expect(res.status).toBe(400);
});

test('one form holds the regular and the backlog papers; a passed paper is refused', async () => {
  const form = okData(await request(failing()).post(`/exams/${examId}/form`), 201);
  formId = form._id;
  expect(form.offered.map((s) => [s.code, s.semester, s.isBacklog])).toEqual(WITH_BACKLOG);
  const refused = await request(failing()).put(`/exam-forms/${formId}/subjects`).send({ subjectIds: [String(w.subject2._id)] });
  expect(refused.status).toBe(400);

  const saved = okData(await request(failing()).put(`/exam-forms/${formId}/subjects`).send({ subjectIds: form.offered.map((s) => s._id) }));
  expect(saved.subjects.map((s) => [s.name, s.semester, s.isBacklog])).toEqual([
    ['Programming II', 2, false], ['Databases', 2, false], ['Programming', 1, true],
  ]);
  expect(okData(await request(failing()).post(`/exam-forms/${formId}/continue`)).status).toBe('submitted');
  expect(okData(await request(examAdmin()).post(`/exam-forms/${formId}/decision`).send({ approve: true })).status).toBe('approved');
});

test('the exam office can list and schedule earlier-semester papers, but not later ones', async () => {
  const url = `/exams/reference?programId=${w.progA._id}&semester=2`;
  const codes = async (query) => okData(await request(examAdmin()).get(url + query)).subjects.map((s) => [s.code, s.semester]).sort();
  expect(await codes('')).toEqual([['CS101', 2], ['CS202', 2]]);
  expect(await codes('&includeEarlier=true')).toEqual([['CS101', 1], ['CS101', 2], ['CS102', 1], ['CS202', 2]]);

  const later = await request(examAdmin()).patch(`/exams/${examId}`).send({ schedule: [paper(sem3, 21)] });
  expect(later.body.error.code).toBe('SCHEDULE_SUBJECT_INVALID');

  okData(await request(examAdmin()).patch(`/exams/${examId}`).send({ schedule: sem2.map((s, i) => paper(s, 21 + i)) }));
  const incomplete = await request(examAdmin()).post(`/exams/${examId}/hall-tickets/generate`).send({});
  expect(incomplete.body.error.code).toBe('EXAM_SCHEDULE_INCOMPLETE');
  // CS101 is also a regular code here, so the message must say which paper is missing.
  expect(incomplete.body.error.message).toContain('CS101 Programming (backlog, semester 1)');

  okData(await request(examAdmin()).patch(`/exams/${examId}`).send({ schedule: [...sem2, w.subject1].map((s, i) => paper(s, 21 + i)) }));
});

test('the hall ticket lists the regular and the backlog papers with their dates', async () => {
  okData(await request(examAdmin()).post(`/exams/${examId}/hall-tickets/generate`).send({}), 201);
  const [ticket] = okData(await request(failing()).get('/exam-forms/hall-tickets/me')).filter((t) => t.examId === examId);
  expect(ticket.schedule.map((s) => [s.name, s.date.slice(0, 10)])).toEqual([
    ['Programming II', paper(sem2[0], 21).date], ['Databases', paper(sem2[1], 22).date], ['Programming', paper(w.subject1, 23).date],
  ]);
});

test('the backlog paper does not change the new semester SGPA, and passing it clears the backlog', async () => {
  const sheet = await publishedSheet({ _id: formId }, (l) => (l.isBacklog ? { internalMarks: 20, externalMarks: 30 } : PASS));
  expect(sheet.lines.map((l) => l.isBacklog)).toEqual([false, false, true]);
  expect(sheet.sgpa).toBe(9); // the two regular papers only; the backlog paper (6 points) belongs to semester 1
  expect(await offeredTo(failing())).toEqual(REGULAR);

  // Correcting and publishing the old result again must not bring the cleared paper back.
  await Result.unpublish(firstSheet._id, { reason: 'typing mistake' });
  await Result.publish(firstSheet._id, { byUserId: w.examAdmin._id });
  expect(await offeredTo(failing())).toEqual(REGULAR);
});
