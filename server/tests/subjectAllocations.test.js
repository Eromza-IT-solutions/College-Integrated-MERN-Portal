// Subject allocation: the HOD gives subjects to teachers, and the timetable accepts only allocated subjects.
import { jest } from '@jest/globals';
import request from 'supertest';
import mongoose from 'mongoose';
import { createTestMongo } from './helpers/memoryMongo.js';
import { prepareDatabase, appFor, buildWorld } from './helpers/academicsWorld.js';
import SubjectAllocation from '../src/models/SubjectAllocation.js';
import Timetable from '../src/models/Timetable.js';
import Subject from '../src/models/Subject.js';
import { migrateSubjectAllocations } from '../scripts/migrate-subject-allocations.js';

jest.setTimeout(60000);

let mongod;
let w;
const hodA = () => request(appFor({ id: w.hodA._id, role: 'hod', departmentId: w.deptA._id }));
const hodB = () => request(appFor({ id: w.hodB._id, role: 'hod', departmentId: w.deptB._id }));
const teacher1 = () => request(appFor({ id: w.teacher1._id, role: 'teacher', departmentId: w.deptA._id }));
const superAdmin = () => request(appFor({ id: w.superAdmin._id, role: 'superAdmin' }));
const PATH = '/timetable/allocations';
const body = (over = {}) => ({
  academicYearId: String(w.year._id), programId: String(w.progA._id), semester: 1, division: 'A',
  subjectId: String(w.subject2._id), teacherUserId: String(w.teacher1._id), ...over,
});

beforeAll(async () => {
  mongod = await createTestMongo();
  await mongoose.connect(mongod.getUri(), { dbName: 'subject_allocations_test' });
  await prepareDatabase();
  await SubjectAllocation.init();
  w = await buildWorld(); // teacher1 already has one lecture of subject1, without an allocation
}, 180000);

afterAll(async () => {
  await mongoose.disconnect();
  if (mongod) await mongod.stop();
});

beforeEach(async () => {
  await SubjectAllocation.deleteMany({});
  await Timetable.deleteMany({ _id: { $ne: w.slot1._id } });
});

test('the HOD allocates a subject and sees it with its names; timetable lectures alone are not allocations', async () => {
  expect((await hodA().get(PATH)).body.data).toEqual([]);
  const res = await hodA().post(PATH).send(body({ division: 'a' }));
  expect(res.status).toBe(201);
  const [row] = (await hodA().get(`${PATH}?division=A`)).body.data;
  expect(row).toMatchObject({ division: 'A', semester: 1, subjectId: { code: 'CS102' }, teacherUserId: { fullName: 'teacher1 Name' }, academicYearId: { label: '2026-27' } });
  expect((await hodA().post(PATH).send(body())).body.error.code).toBe('ALREADY_ALLOCATED');
  expect((await hodA().post(PATH).send(body({ teacherUserId: String(w.teacher2._id) }))).status).toBe(201); // shared subject
});

test('only the HOD of the department manages allocations', async () => {
  const { _id } = (await hodA().post(PATH).send(body())).body.data;
  expect((await hodB().post(PATH).send(body({ division: 'B' }))).status).toBe(403);
  expect((await hodB().get(PATH)).body.data).toEqual([]);
  expect((await hodB().put(`${PATH}/${_id}`).send(body({ division: 'B' }))).status).toBe(404);
  expect((await hodB().delete(`${PATH}/${_id}`)).status).toBe(404);
  for (const who of [teacher1, superAdmin]) {
    expect((await who().get(PATH)).status).toBe(403);
    expect((await who().post(PATH).send(body({ division: 'B' }))).status).toBe(403);
    expect((await who().delete(`${PATH}/${_id}`)).status).toBe(403);
  }
  expect(await SubjectAllocation.countDocuments()).toBe(1);
});

test('the subject must be of that class and semester, and the teacher of that department', async () => {
  const other = await Subject.create({ code: 'CS201', name: 'Networks', programId: w.progA._id, semester: 2, category: 'major' });
  expect((await hodA().post(PATH).send(body({ subjectId: String(other._id) }))).status).toBe(400);
  expect((await hodA().post(PATH).send(body({ semester: 9 }))).status).toBe(400);
  expect((await hodA().post(PATH).send(body({ teacherUserId: String(w.hodB._id) }))).status).toBe(400);
  expect((await hodA().post(PATH).send(body({ teacherUserId: String(w.stu1User._id) }))).status).toBe(404);
});

test('a lecture is accepted only for a subject allocated to that teacher, in that division', async () => {
  const lecture = body({ dayOfWeek: 6, period: 4 });
  const refused = await hodA().post('/timetable').send(lecture);
  expect([refused.status, refused.body.error.code]).toEqual([400, 'NOT_ALLOCATED']);
  await hodA().post(PATH).send(body());
  expect((await hodA().post('/timetable').send({ ...lecture, division: 'B' })).body.error.code).toBe('NOT_ALLOCATED');
  const saved = await hodA().post('/timetable').send(lecture);
  expect(saved.status).toBe(201);

  // Another teacher takes the lecture only once the subject is allocated to them.
  const change = () => hodA().patch(`/timetable/${saved.body.data._id}`).send({ teacherUserId: String(w.teacher2._id) });
  expect((await change()).body.error.code).toBe('NOT_ALLOCATED');
  await hodA().post(PATH).send(body({ teacherUserId: String(w.teacher2._id) }));
  expect((await change()).status).toBe(200);
});

test('a lecture from before allocations existed can still be moved while its teacher stays', async () => {
  const res = await hodA().patch(`/timetable/${w.slot1._id}`).send({ teacherUserId: String(w.teacher1._id), room: 'R-9' });
  expect(res.status).toBe(200);
});

test('an allocation with lectures cannot be changed or removed until the lectures are gone', async () => {
  const { _id } = (await hodA().post(PATH).send(body())).body.data;
  const lecture = (await hodA().post('/timetable').send(body({ dayOfWeek: 6, period: 4 }))).body.data;
  const toOther = () => hodA().put(`${PATH}/${_id}`).send(body({ teacherUserId: String(w.teacher2._id) }));
  expect((await toOther()).body.error.code).toBe('ALLOCATION_IN_USE');
  expect((await hodA().delete(`${PATH}/${_id}`)).status).toBe(409);
  await hodA().patch(`/timetable/${lecture._id}`).send({ isActive: false });
  expect((await toOther()).body.data.teacherUserId).toBe(String(w.teacher2._id));
  expect((await hodA().delete(`${PATH}/${_id}`)).status).toBe(200);
  expect(await SubjectAllocation.countDocuments()).toBe(0);
});

test('the one-time script saves an allocation for the existing lectures, once, and only with --apply', async () => {
  expect(await migrateSubjectAllocations()).toMatchObject({ missing: 1, applied: false });
  expect(await SubjectAllocation.countDocuments()).toBe(0);
  await migrateSubjectAllocations({ apply: true });
  expect(await SubjectAllocation.findOne().lean()).toMatchObject({ subjectId: w.subject1._id, teacherUserId: w.teacher1._id, departmentId: w.deptA._id, division: 'A' });
  expect(await migrateSubjectAllocations({ apply: true })).toMatchObject({ missing: 0 });
});
