// Forms that were waiting for payment under the old pay-first order were never reviewed by the exam office. The
// migration sends them back to "submitted" so the Examination Admin approves them before the fee is paid.
import { jest } from '@jest/globals';
import mongoose from 'mongoose';
import { createTestMongo } from './helpers/memoryMongo.js';
import { migrateExamFormsApprovalFirst } from '../scripts/migrate-exam-forms-approval-first.js';

jest.setTimeout(60000);

let mongod;
const forms = () => mongoose.connection.collection('examforms');
const id = () => new mongoose.Types.ObjectId();
const row = (over) => ({ _id: id(), examId: id(), studentId: id(), status: 'pendingPayment', feeAmountPaise: 80000, updatedAt: new Date('2026-12-10T10:00:00Z'), ...over });

beforeAll(async () => {
  mongod = await createTestMongo();
  await mongoose.connect(mongod.getUri(), { dbName: 'migrate_exam_forms_test' });
});
afterAll(async () => {
  await mongoose.disconnect();
  if (mongod) await mongod.stop();
});
beforeEach(async () => { await forms().deleteMany({}); });

test('a dry run lists the never-reviewed forms waiting for payment and changes nothing', async () => {
  const old = row({ formNumber: 'EXF-000001' });
  await forms().insertMany([old]);
  const r = await migrateExamFormsApprovalFirst();
  expect(r).toMatchObject({ toReview: ['EXF-000001'], applied: false });
  expect((await forms().findOne({ _id: old._id })).status).toBe('pendingPayment');
});

test('--apply sends only those forms back for approval; approved, paid and other forms are left alone', async () => {
  const old = row({ formNumber: 'EXF-000001' });
  const approvedUnpaid = row({ formNumber: 'EXF-000002', decidedAt: new Date(), decidedByUserId: id() });
  const paid = row({ formNumber: 'EXF-000003', paymentId: id() });
  const draft = row({ formNumber: 'EXF-000004', status: 'draft' });
  await forms().insertMany([old, approvedUnpaid, paid, draft]);

  const r = await migrateExamFormsApprovalFirst({ apply: true });
  expect(r).toMatchObject({ toReview: ['EXF-000001'], applied: true });

  const moved = await forms().findOne({ _id: old._id });
  expect(moved.status).toBe('submitted');
  expect(moved.submittedAt).toEqual(old.updatedAt); // when the student pressed Continue
  expect((await forms().findOne({ _id: approvedUnpaid._id })).status).toBe('pendingPayment');
  expect((await forms().findOne({ _id: paid._id })).status).toBe('pendingPayment');
  expect((await forms().findOne({ _id: draft._id })).status).toBe('draft');

  // Running it again changes nothing more.
  expect((await migrateExamFormsApprovalFirst({ apply: true })).toReview).toEqual([]);
});
