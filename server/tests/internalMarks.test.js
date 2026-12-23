// Internal marks on a result sheet come from the teacher (approved by the HOD); 30 out of 40 when nobody teaches the subject.
import { jest } from '@jest/globals';
import request from 'supertest';
import mongoose from 'mongoose';
import { createTestMongo } from './helpers/memoryMongo.js';
import { prepareDatabase, appFor, buildWorld, approvedMarks } from './helpers/academicsWorld.js';
import Marks from '../src/models/Marks.js';
import Result from '../src/models/Result.js';
import SubjectAllocation from '../src/models/SubjectAllocation.js';

jest.setTimeout(60000);

let mongod;
let w;
let sheetId;
const examAdmin = () => request(appFor({ id: w.examAdmin._id, role: 'examAdmin' }));
const teacher1 = () => request(appFor({ id: w.teacher1._id, role: 'teacher', departmentId: w.deptA._id }));
const internal = async (id = sheetId) => {
  const res = await examAdmin().get(`/results/${id}/internal-marks`);
  expect(res.status).toBe(200);
  return Object.fromEntries(res.body.data.map((x) => [x.subjectId, x]));
};
const save = (entry) => examAdmin().put(`/results/${sheetId}/marks`).send({ entries: [entry] });

beforeAll(async () => {
  mongod = await createTestMongo();
  await mongoose.connect(mongod.getUri(), { dbName: 'internal_marks_test' });
  await prepareDatabase();
  w = await buildWorld(); // teacher1 teaches subject1; nobody teaches subject2
  sheetId = (await examAdmin().post('/results/open').send({ examFormId: String(w.examForm._id) })).body.data._id;
}, 180000);

afterAll(async () => {
  await mongoose.disconnect();
  if (mongod) await mongod.stop();
});

test('a taught subject waits for the teacher, then the HOD, then shows the approved total', async () => {
  const id = String(w.subject1._id);
  expect((await internal())[id]).toMatchObject({ source: 'waiting', waitingFor: 'teacher', marks: null });
  // Marks typed by the exam admin are not accepted while the teacher has not given them.
  const early = await save({ subjectId: id, internalMarks: 40, externalMarks: 50 });
  expect(early.body.data.lines[0]).toMatchObject({ externalMarks: 50, status: 'pending' });
  expect(early.body.data.lines[0].internalMarks).toBeUndefined();

  const ids = [];
  for (const [component, outOf, obtained] of [['Internal Test', 20, 11], ['Assignment', 10, 6.5], ['Seminar / Project', 10, 8]]) {
    const res = await teacher1().post('/marks').send({
      subjectId: id, semester: 1, academicYearId: String(w.year._id), component, outOf, entries: [{ studentId: String(w.stu1._id), obtained }],
    });
    ids.push(res.body.data.saved[0].markId);
  }
  expect((await internal())[id].waitingFor).toBe('teacher'); // a draft
  await teacher1().post('/marks/submit').send({ ids });
  expect((await internal())[id].waitingFor).toBe('hod');
  await request(appFor({ id: w.hodA._id, role: 'hod', departmentId: w.deptA._id })).post('/marks/decision').send({ ids, approve: true });
  expect((await internal())[id]).toMatchObject({ source: 'teacher', marks: 25.5 });

  const saved = await save({ subjectId: id, internalMarks: 40, externalMarks: 50 });
  expect(saved.body.data.lines[0]).toMatchObject({ internalMarks: 25.5, externalMarks: 50, total: 75.5, status: 'pass' });
});

test('a subject nobody teaches gets 30, until it is allocated to a teacher', async () => {
  const id = String(w.subject2._id);
  expect((await internal())[id]).toMatchObject({ source: 'default', marks: 30 });
  expect((await save({ subjectId: id, externalMarks: 23.5 })).body.data.lines[1]).toMatchObject({ internalMarks: 30, status: 'fail' }); // 24 needed
  const allocation = await SubjectAllocation.create({
    academicYearId: w.year._id, programId: w.progA._id, departmentId: w.deptA._id, semester: 1, division: 'A', subjectId: w.subject2._id, teacherUserId: w.teacher2._id,
  });
  expect((await internal())[id]).toMatchObject({ source: 'waiting', waitingFor: 'teacher' });
  await allocation.deleteOne();
});

test('an absent student has no marks, and only the exam cell can read the fetched marks', async () => {
  const absent = await save({ subjectId: String(w.subject1._id), absent: true });
  expect(absent.body.data.lines[0]).toMatchObject({ absent: true, status: 'fail', grade: 'AB' });
  expect((await teacher1().get(`/results/${sheetId}/internal-marks`)).status).toBe(403);
});

test('a backlog paper keeps internal marks that passed, and lets the exam admin enter ones that failed', async () => {
  const line = (subject, over) => ({ subjectId: subject._id, code: subject.code, name: subject.name, maxInternal: 40, maxExternal: 60, ...over });
  const sheet = (lines, over) => Result.create({
    examId: new mongoose.Types.ObjectId(), examFormId: new mongoose.Types.ObjectId(), studentId: w.stu2._id, programId: w.progA._id, academicYearId: w.year._id, semester: 1, lines, ...over,
  });
  await sheet([line(w.subject1, { internalMarks: 28, externalMarks: 10 }), line(w.subject2, { internalMarks: 9, externalMarks: 40 })], { isPublished: true, publishedAt: new Date() });
  const next = await sheet([line(w.subject1, { isBacklog: true }), line(w.subject2, { isBacklog: true })]);
  let found = await internal(next._id);
  expect(found[String(w.subject1._id)]).toMatchObject({ source: 'previous', marks: 28 });
  expect(found[String(w.subject2._id)]).toMatchObject({ source: 'manual', marks: null });
  await Marks.deleteMany({ studentId: w.stu2._id });
  await approvedMarks(w, w.stu2, w.subject2, 20); // a teacher gave new marks this year
  found = await internal(next._id);
  expect(found[String(w.subject2._id)]).toMatchObject({ source: 'teacher', marks: 20 });
});
