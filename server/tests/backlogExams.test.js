// Backlog exams: the exam office picks papers students still have to clear, they become the exam's timetable, and only
// those students get the form, the hall ticket and the result. Real (in-memory) MongoDB, real routes.
import { jest } from '@jest/globals';
import request from 'supertest';
import mongoose from 'mongoose';
import { createTestMongo } from './helpers/memoryMongo.js';
import { prepareDatabase, appFor, buildWorld } from './helpers/academicsWorld.js';
import Application from '../src/models/Application.js';
import Enrollment from '../src/models/Enrollment.js';
import ExamForm from '../src/models/ExamForm.js';
import FeeStructure from '../src/models/FeeStructure.js';
import Notification from '../src/models/Notification.js';
import Result from '../src/models/Result.js';
import Student from '../src/models/Student.js';
import Subject from '../src/models/Subject.js';

jest.setTimeout(60000);

const DAY = 86400000;
const PASS = { internalMarks: 32, externalMarks: 48 };
const FAIL = { internalMarks: 10, externalMarks: 10 };
let mongod;
let w;
let sem2;
let elective; // semester 1, failed by the same student
let regularId;
let backlogId;
const examAdmin = () => appFor({ id: w.examAdmin._id, role: 'examAdmin' });
const failing = () => appFor({ id: w.stu1User._id, role: 'student' }); // failed CS101 and CS103 in semester 1
const clear = () => appFor({ id: w.stu2User._id, role: 'student' }); // passed everything
const okData = (res, status = 200) => {
  if (res.status !== status) throw new Error(`Expected ${status}, got ${res.status}: ${JSON.stringify(res.body)}`);
  return res.body.data;
};
const dayFrom = (n) => new Date(Date.now() + n * DAY).toISOString().slice(0, 10);
const paper = (subject, n) => ({ subjectId: String(subject._id), date: dayFrom(n), startTime: '10:00', endTime: '13:00' });
const body = (over = {}) => ({
  name: 'Backlog Examination', academicYearId: String(w.year._id), programId: String(w.progA._id), semester: 1, isBacklog: true,
  formOpensAt: new Date(Date.now() - DAY).toISOString(), formClosesAt: new Date(Date.now() + DAY).toISOString(),
  examStartsAt: dayFrom(10), examEndsAt: dayFrom(20), schedule: [paper(w.subject1, 11)], ...over,
});
const overview = async () => okData(await request(examAdmin()).get('/exams/backlog'));
const examsOf = async (app) => okData(await request(app).get('/exams/eligibility')).exams;
const offered = (exam) => exam.offered.map((s) => [s.code, s.semester, s.isBacklog]);

async function publishedSheet(formId, marksOf) {
  const sheet = await Result.openForApprovedForm(formId);
  await sheet.enterMarks(sheet.lines.map((l) => ({ subjectId: l.subjectId, ...marksOf(l) })));
  return Result.publish(sheet._id, { byUserId: w.examAdmin._id });
}

beforeAll(async () => {
  mongod = await createTestMongo();
  await mongoose.connect(mongod.getUri(), { dbName: 'backlog_exams_test' });
  await prepareDatabase();
  w = await buildWorld();
  elective = await Subject.create({ code: 'CS103', name: 'Graphics', semester: 1, programId: w.progA._id, category: 'major', isElective: true });
  sem2 = await Subject.create({ code: 'CS201', name: 'Databases', semester: 2, programId: w.progA._id, category: 'major' });
  await FeeStructure.create({ purpose: 'exam', academicYearId: w.year._id, programId: w.progA._id, yearOfStudy: 1, divisionType: 'P.N.G.', feesCategory: 'PAYING', amountPaise: 0 });

  const subjects = [...w.examForm.subjects.map((s) => s.toObject()), { subjectId: elective._id, code: 'CS103', name: 'Graphics', category: 'major' }];
  await ExamForm.updateOne({ _id: w.examForm._id }, { $set: { subjects } });
  const form2 = await ExamForm.create({ examId: w.exam._id, studentId: w.stu2._id, status: 'approved', details: w.examForm.details, subjects });
  await publishedSheet(w.examForm._id, (l) => (l.code === 'CS102' ? PASS : FAIL));
  await publishedSheet(form2._id, () => PASS);

  for (const [s, user] of [[w.stu1, w.stu1User], [w.stu2, w.stu2User]]) {
    const application = await Application.create({
      applicantUserId: user._id, academicYearId: w.year._id, programId: w.progA._id, feesCategory: 'PAYING', divisionType: 'P.N.G.',
      student: { fullName: user.fullName, mobile: '9876543210', email: user.email },
    });
    await Student.updateOne({ _id: s._id }, { $set: { applicationId: application._id, currentSemester: 2 } });
    await Enrollment.create({ studentId: s._id, subjectId: sem2._id, semester: 2, academicYearId: w.year._id });
  }
  regularId = okData(await request(examAdmin()).post('/exams').send(body({
    name: 'Second Semester Examination', semester: 2, isBacklog: undefined, schedule: [paper(sem2, 12)],
  })), 201)._id;
  okData(await request(examAdmin()).patch(`/exams/${regularId}`).send({ status: 'open' }));
}, 180000);

afterAll(async () => {
  await mongoose.disconnect();
  if (mongod) await mongod.stop();
});

test('the overview lists only the courses, semesters and subjects students still have to clear', async () => {
  const { courses, students } = await overview();
  expect(courses.map((c) => [c.name, c.semesters.map((s) => [s.semester, s.papers.map((p) => [p.code, p.compulsory, p.studentCount])])])).toEqual([
    ['F.Y.B.Sc. CS', [[1, [['CS101', true, 1], ['CS103', false, 1]]]]], // CS102 was passed by everyone
  ]);
  expect(students.map((s) => [s.name, s.semester, s.status, s.papers.map((p) => p.code)])).toEqual([['stu1 Name', 2, 'pending', ['CS101', 'CS103']]]);
});

test('students cannot read the overview', async () => {
  expect((await request(failing()).get('/exams/backlog')).status).toBe(403);
});

test('a backlog exam takes only papers with backlog students, of its own course and semester', async () => {
  const codeOf = async (over) => {
    const res = await request(examAdmin()).post('/exams').send(body(over));
    return [res.status, res.body.error?.code];
  };
  expect(await codeOf({ schedule: [] })).toEqual([400, 'BACKLOG_PAPERS_MISSING']);
  expect(await codeOf({ schedule: [paper(w.subject2, 11)] })).toEqual([400, 'NO_BACKLOG_STUDENTS']); // everyone passed CS102
  expect(await codeOf({ schedule: [paper(sem2, 11)] })).toEqual([400, 'SCHEDULE_SUBJECT_INVALID']);
});

test('it is listed apart from the class exams, and its course and semester cannot be changed', async () => {
  backlogId = okData(await request(examAdmin()).post('/exams').send(body()), 201)._id;
  const names = async (query) => okData(await request(examAdmin()).get(`/exams?${query}`)).map((e) => e.name).sort();
  expect(await names('isBacklog=true')).toEqual(['Backlog Examination']);
  expect(await names('isBacklog=false')).toEqual(['End Sem Nov 2026', 'Second Semester Examination']);
  const moved = await request(examAdmin()).patch(`/exams/${backlogId}`).send({ semester: 2 });
  expect(moved.body.error.code).toBe('BACKLOG_CLASS_FIXED');
  expect((await request(examAdmin()).patch(`/exams/${backlogId}`).send({ isBacklog: false })).status).toBe(400);
});

test('while it is a draft, the class exam still offers the backlog papers and the student does not see it', async () => {
  const exams = await examsOf(failing());
  expect(exams.map((e) => e.name)).toEqual(['Second Semester Examination']);
  expect(offered(exams[0])).toEqual([['CS201', 2, false], ['CS101', 1, true], ['CS103', 1, true]]);
});

test('opening it tells only the students with a paper to clear, and moves that paper off the class exam form', async () => {
  await Notification.deleteMany({});
  okData(await request(examAdmin()).patch(`/exams/${backlogId}`).send({ status: 'open' }));
  const told = await Notification.find({}).lean();
  expect(told.map((n) => String(n.userId))).toEqual([String(w.stu1User._id)]);
  expect(told[0].message).toContain('Semester 1 backlog papers');

  const exams = await examsOf(failing());
  const byName = Object.fromEntries(exams.map((e) => [e.name, e]));
  expect(offered(byName['Backlog Examination'])).toEqual([['CS101', 1, true]]);
  expect(byName['Backlog Examination']).toMatchObject({ isBacklog: true, eligible: true });
  // CS103 is not in the backlog exam, so it stays on the class exam's form.
  expect(offered(byName['Second Semester Examination'])).toEqual([['CS201', 2, false], ['CS103', 1, true]]);

  expect((await examsOf(clear())).map((e) => e.name)).toEqual(['Second Semester Examination']);
  expect((await request(clear()).post(`/exams/${backlogId}/form`)).body.error.code).toBe('NO_BACKLOG_PAPER');
});

test('the student registers, gets a hall ticket, passes, and the paper is cleared', async () => {
  const form = okData(await request(failing()).post(`/exams/${backlogId}/form`), 201);
  expect((await request(failing()).put(`/exam-forms/${form._id}/subjects`).send({ subjectIds: [String(elective._id)] })).status).toBe(400);
  okData(await request(failing()).put(`/exam-forms/${form._id}/subjects`).send({ subjectIds: [String(w.subject1._id)] }));
  expect(okData(await request(failing()).post(`/exam-forms/${form._id}/continue`)).status).toBe('submitted');
  const paperOf = async () => (await overview()).students[0].papers.map((p) => [p.code, p.registered, p.cleared]);
  expect(await paperOf()).toEqual([['CS101', true, false], ['CS103', false, false]]);

  // Registered once: closing the backlog exam's form does not offer the paper again on the class exam.
  okData(await request(examAdmin()).patch(`/exams/${backlogId}`).send({ status: 'closed' }));
  const regular = (await examsOf(failing())).find((e) => e._id === regularId);
  expect(offered(regular)).toEqual([['CS201', 2, false], ['CS103', 1, true]]);

  okData(await request(examAdmin()).post(`/exam-forms/${form._id}/decision`).send({ approve: true }));
  okData(await request(examAdmin()).post(`/exams/${backlogId}/hall-tickets/generate`).send({}), 201);
  const [ticket] = okData(await request(failing()).get('/exam-forms/hall-tickets/me'));
  expect(ticket).toMatchObject({ examName: 'Backlog Examination', semester: 1 });
  expect(ticket.schedule.map((s) => [s.code, s.date.slice(0, 10)])).toEqual([['CS101', dayFrom(11)]]);

  const sheet = await publishedSheet(form._id, () => PASS);
  expect(sheet.lines.map((l) => [l.code, l.isBacklog, l.status])).toEqual([['CS101', true, 'pass']]);
  expect(await paperOf()).toEqual([['CS101', false, true], ['CS103', false, false]]);
  // The finished backlog exam leaves the student's list; the paper no longer appears for a new backlog exam.
  expect((await examsOf(failing())).map((e) => e._id)).toEqual([regularId]);
  expect((await overview()).courses[0].semesters[0].papers.map((p) => p.code)).toEqual(['CS103']);
});

test('papers already on the timetable stay after everyone cleared them; other papers can be added later', async () => {
  const schedule = [paper(w.subject1, 11), paper(elective, 12)];
  expect(okData(await request(examAdmin()).patch(`/exams/${backlogId}`).send({ schedule })).schedule).toHaveLength(2);
});
