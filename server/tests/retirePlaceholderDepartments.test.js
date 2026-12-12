// The placeholder retirement helper (scripts/retire-placeholder-departments.js).
import { jest } from '@jest/globals';
import mongoose from 'mongoose';
import { createTestMongo } from './helpers/memoryMongo.js';
import Department from '../src/models/Department.js';
import Program from '../src/models/Program.js';
import { retirePlaceholderDepartments } from '../scripts/retire-placeholder-departments.js';

let mongod;

beforeAll(async () => {
  mongod = await createTestMongo();
  await mongoose.connect(mongod.getUri());
  await Promise.all([Department.init(), Program.init()]);
}, 120000);

afterAll(async () => {
  await mongoose.disconnect();
  await mongod.stop();
});

beforeEach(async () => {
  jest.restoreAllMocks();
  await Promise.all([Program.deleteMany({}), Department.deleteMany({})]);

  const csc = await Department.create({ code: 'CSC', name: 'Computer Science', stream: 'Science' });
  const anm = await Department.create({ code: 'ANM', name: 'Animation', stream: 'Science' });
  await Department.create([
    { code: 'ART', name: 'Arts', stream: 'Arts' },
    { code: 'SCI', name: 'Science', stream: 'Science' },
    { code: 'BBM', name: 'Bcom BM', stream: 'Commerce' },
    { code: 'TST', name: 'tst', isActive: false },
  ]);
  await Program.create({ code: 'DES', name: 'B.Des (Designing)', departmentId: anm._id, level: 'Undergraduate', faculty: 'Science and Technology', durationYears: 4 });
  await Program.create({ code: 'BDPSCH', name: 'B.Sc. Chemistry', departmentId: csc._id, level: 'Undergraduate', faculty: 'Science and Technology', durationYears: 3 });
});

test('dry run changes nothing', async () => {
  const before = await Department.countDocuments({ isActive: false });
  const report = await retirePlaceholderDepartments({ dryRun: true });
  expect(report.plan.find((p) => p.code === 'ANM').action).toBe('moved+retired');
  expect(await Department.countDocuments({ isActive: false })).toBe(before);
}, 120000);

test('moves the programme to CSC, retires every placeholder and is idempotent', async () => {
  const report = await retirePlaceholderDepartments({ dryRun: false });
  expect(report.plan.every((p) => p.action !== 'blocked')).toBe(true);

  const csc = await Department.findOne({ code: 'CSC' }).lean();
  const des = await Program.findOne({ code: 'DES' }).lean();
  expect(String(des.departmentId)).toBe(String(csc._id));

  const placeholders = await Department.find({ code: { $in: ['ART', 'SCI', 'BBM', 'ANM', 'TST'] } }).lean();
  expect(placeholders.every((d) => d.isActive === false)).toBe(true);

  // A second run only reports; nothing is active again.
  const second = await retirePlaceholderDepartments({ dryRun: false });
  expect(second.plan.every((p) => p.action !== 'blocked')).toBe(true);
  expect((await Department.findOne({ code: 'ANM' }).lean()).isActive).toBe(false);
}, 120000);
