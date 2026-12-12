// Re-aligning records and demo accounts after the placeholder departments are retired.
import { jest } from '@jest/globals';
import mongoose from 'mongoose';
import { createTestMongo } from './helpers/memoryMongo.js';
import { reconcileDepartmentRefs, RETIRED_CODES } from '../scripts/reconcile-department-refs.js';

let mongod;
const oid = () => new mongoose.Types.ObjectId();
const db = () => mongoose.connection.db;

const ids = {};

beforeAll(async () => {
  mongod = await createTestMongo();
  await mongoose.connect(mongod.getUri());
}, 120000);

afterAll(async () => {
  await mongoose.disconnect();
  await mongod.stop();
});

beforeEach(async () => {
  jest.restoreAllMocks();
  for (const name of ['departments', 'programs', 'users', 'teachers', 'marks', 'timetables', 'attendances', 'teachingplans', 'assignments']) {
    await db().collection(name).deleteMany({});
  }

  ids.eng = oid();
  ids.art = oid();
  ids.com = oid();
  ids.prog = oid();
  ids.teacher = oid();
  ids.hod = oid();

  await db().collection('departments').insertMany([
    { _id: ids.eng, code: 'ENG', name: 'English', isActive: true },
    { _id: ids.com, code: 'COM', name: 'B.Com.', isActive: true },
    { _id: ids.art, code: 'ART', name: 'Arts', isActive: false, hodUserId: ids.teacher },
  ]);
  await db().collection('programs').insertOne({ _id: ids.prog, code: 'BDPAEN', name: 'B.A. English', departmentId: ids.eng });
  await db().collection('users').insertMany([
    { _id: ids.teacher, email: 'teacher.art@demo.example', role: 'teacher', departmentId: ids.art },
    { _id: ids.hod, email: 'hod.art@demo.example', role: 'hod', departmentId: ids.art },
  ]);
  await db().collection('teachers').insertMany([
    { userId: ids.teacher, employeeNumber: 'DEMO-T-004', departmentId: ids.art },
    { userId: ids.hod, employeeNumber: 'DEMO-H-003', departmentId: ids.art },
  ]);
  // Records still copied onto the retired placeholder.
  await db().collection('marks').insertOne({ programId: ids.prog, departmentId: ids.art, obtained: 10 });
  await db().collection('timetables').insertOne({ programId: ids.prog, departmentId: ids.art, teacherUserId: ids.teacher });
  await db().collection('attendances').insertOne({ programId: ids.prog, departmentId: ids.art });
  await db().collection('teachingplans').insertOne({ programId: ids.prog, departmentId: ids.art, teacherUserId: ids.teacher });
});

test('retired placeholder codes are the expected set', () => {
  expect(RETIRED_CODES).toEqual(expect.arrayContaining(['ART', 'SCI']));
});

test('dry run changes nothing', async () => {
  const plan = await reconcileDepartmentRefs({ dryRun: true });
  expect(plan.recordChanges.reduce((n, c) => n + c.count, 0)).toBe(4);
  expect(plan.accounts.find((a) => a.email === 'teacher.art@demo.example').toCode).toBe('ENG');

  expect((await db().collection('marks').findOne({})).departmentId.toString()).toBe(ids.art.toString());
  expect((await db().collection('users').findOne({ _id: ids.teacher })).departmentId.toString()).toBe(ids.art.toString());
});

test('apply aligns records and moves the demo accounts, then is idempotent', async () => {
  const plan = await reconcileDepartmentRefs({ dryRun: false });
  expect(plan.hodsCleared).toContain('ART');

  for (const name of ['marks', 'timetables', 'attendances', 'teachingplans']) {
    const row = await db().collection(name).findOne({});
    expect(row.departmentId.toString()).toBe(ids.eng.toString());
  }
  expect((await db().collection('users').findOne({ _id: ids.teacher })).departmentId.toString()).toBe(ids.eng.toString());
  expect((await db().collection('teachers').findOne({ userId: ids.teacher })).departmentId.toString()).toBe(ids.eng.toString());
  expect((await db().collection('departments').findOne({ _id: ids.art })).hodUserId).toBeNull();
  // The HOD has no programme-linked work, so it is reported, not moved.
  expect(plan.accounts.find((a) => a.email === 'hod.art@demo.example').action).toBe('unresolved');

  const second = await reconcileDepartmentRefs({ dryRun: false });
  expect(second.recordChanges).toHaveLength(0);
  expect(second.accounts.filter((a) => a.action === 'move')).toHaveLength(0);
  expect(second.hodsCleared).toHaveLength(0);
}, 120000);
