// The college catalog importer (scripts/import-college-catalog.js) — reporting only.
import { jest } from '@jest/globals';
import mongoose from 'mongoose';
import { createTestMongo } from './helpers/memoryMongo.js';
import Department from '../src/models/Department.js';
import Program from '../src/models/Program.js';
import Subject from '../src/models/Subject.js';
import { importCollegeCatalog, legacyDepartments, buildProgrammes } from '../scripts/import-college-catalog.js';

let mongod;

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
  await Promise.all([Department.deleteMany({}), Program.deleteMany({}), Subject.deleteMany({})]);
});

test('dry run does not write anything', async () => {
  await importCollegeCatalog({ dryRun: true });
  expect(await Department.countDocuments()).toBe(0);
  expect(await Program.countDocuments()).toBe(0);
  expect(await Subject.countDocuments()).toBe(0);
}, 120000);

test('dry run counts the programmes and subjects of departments that would be created', async () => {
  const report = await importCollegeCatalog({ dryRun: true });
  const departments = legacyDepartments().length;
  const programmes = buildProgrammes().length;

  expect(report.departments.added).toBe(departments);
  // The bug this guards: programmes of not-yet-created departments were reported as skipped.
  expect(report.programmes.skipped).toHaveLength(0);
  expect(report.programmes.added).toBe(programmes);
  expect(report.subjects.added).toBeGreaterThan(0);
}, 120000);
