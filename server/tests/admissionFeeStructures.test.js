// Admission Admin > Fees & Payments > "+": the subjects of a course and its admission fee are saved together.
import { jest } from '@jest/globals';
import request from 'supertest';
import express from 'express';
import mongoose from 'mongoose';
import { createTestMongo } from './helpers/memoryMongo.js';
import { prepareDatabase, buildWorld } from './helpers/academicsWorld.js';
import User from '../src/models/User.js';
import Program from '../src/models/Program.js';
import Subject from '../src/models/Subject.js';
import FeeStructure from '../src/models/FeeStructure.js';
import AuditLog from '../src/models/AuditLog.js';
import admissionRoutes from '../src/modules/admission/admission.routes.js';
import { errorHandler } from '../src/middleware/errorHandler.js';

jest.setTimeout(60000);

let mongod;
let w;
let program;
const send = (role, body) => {
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => { req.user = { id: String(w[role]._id), role: w[role].role, departmentId: null }; next(); });
  app.use('/admissions', admissionRoutes);
  app.use(errorHandler);
  const agent = request(app);
  return body ? agent.post('/admissions/fees/structures').send(body) : agent.get('/admissions/fees/summary');
};
const subject = (over = {}) => ({ code: 'mar101', name: 'Marathi Literature', semester: 1, category: 'major', ...over });
const body = (over = {}) => ({
  academicYearId: String(w.year._id), programId: String(program._id), yearOfStudy: 1, divisionType: 'P.N.G.', feesCategory: 'PAYING',
  amountPaise: 550000, subjects: [subject()], ...over,
});

beforeAll(async () => {
  mongod = await createTestMongo();
  await mongoose.connect(mongod.getUri(), { dbName: 'admission_fee_structures' });
  await prepareDatabase();
  w = await buildWorld();
  w.admissionAdmin = await User.create({ fullName: 'Office', email: 'office@fees.test', passwordHash: 'x'.repeat(60), role: 'admissionAdmin', status: 'active' });
  program = await Program.create({ name: 'B.A. Marathi', code: 'BAMAR', departmentId: w.deptA._id, level: 'Undergraduate', durationYears: 3 });
}, 180000);
afterAll(async () => {
  await mongoose.disconnect();
  if (mongod) await mongod.stop();
});
afterEach(async () => {
  await Promise.all([Subject.deleteMany({ programId: program._id }), FeeStructure.deleteMany({})]);
});

describe('POST /admissions/fees/structures', () => {
  test('saves the new subject and the fee, and the course then shows in the fee list', async () => {
    const res = await send('admissionAdmin', body());
    expect(res.status).toBe(201);
    expect(res.body.data.fee).toMatchObject({ purpose: 'admission', amountPaise: 550000, feesCategory: 'PAYING' });
    expect(await Subject.findOne({ programId: program._id }).lean()).toMatchObject({ code: 'MAR101', semester: 1, category: 'major', isActive: true });
    const summary = await send('admissionAdmin');
    expect(summary.body.data.programs).toEqual([expect.objectContaining({ name: 'B.A. Marathi', subjects: ['Marathi Literature'], feeFromPaise: 550000 })]);
    expect(await AuditLog.countDocuments({ action: 'feeStructureCreated', entityId: res.body.data.fee._id })).toBe(1);
  });

  test('a course without subjects needs one first; a course that has subjects does not', async () => {
    const none = await send('admissionAdmin', body({ subjects: [] }));
    expect(none.status).toBe(409);
    expect(none.body.error.code).toBe('SUBJECT_REQUIRED');
    expect(await FeeStructure.countDocuments()).toBe(0);
    await Subject.create({ ...subject(), programId: program._id });
    expect((await send('admissionAdmin', body({ subjects: [] }))).status).toBe(201);
  });

  test('a fee that already exists is refused and its subject is not kept', async () => {
    await send('admissionAdmin', body());
    const again = await send('admissionAdmin', body({ subjects: [subject({ code: 'MAR102', name: 'Marathi Poetry' })] }));
    expect(again.status).toBe(409);
    expect(again.body.error.message).toMatch(/already/);
    expect(await Subject.countDocuments({ programId: program._id })).toBe(1);
  });

  test('a subject code already used in that course and semester is refused, and no fee is saved', async () => {
    await Subject.create({ ...subject(), programId: program._id });
    const res = await send('admissionAdmin', body());
    expect(res.status).toBe(409);
    expect(res.body.error.message).toMatch(/MAR101/);
    expect(await FeeStructure.countDocuments()).toBe(0);
  });

  test('wrong input is refused: a semester of another year, a year the course does not have, no amount', async () => {
    expect((await send('admissionAdmin', body({ subjects: [subject({ semester: 3 })] }))).status).toBe(400);
    expect((await send('admissionAdmin', body({ yearOfStudy: 4, subjects: [subject({ semester: 7 })] }))).status).toBe(400);
    expect((await send('admissionAdmin', body({ amountPaise: 0 }))).status).toBe(400);
    expect(await Subject.countDocuments({ programId: program._id })).toBe(0);
  });

  test('other roles cannot add a fee', async () => {
    for (const role of ['examAdmin', 'teacher1', 'stu1User']) expect((await send(role, body())).status).toBe(403);
  });
});
