import { readFileSync } from 'fs';
import mongoose from 'mongoose';
import request from 'supertest';
import express from 'express';
import { createTestMongo } from './helpers/memoryMongo.js';
import Revision from '../src/models/Revision.js';
import Permission from '../src/models/Permission.js';
import { clearPermissionCache } from '../src/services/permissionService.js';
import { errorHandler } from '../src/middleware/errorHandler.js';
import auditLogsRoutes from '../src/modules/admin/super/auditLogs.routes.js';
import { recordRevision, revisionsFor } from '../src/services/revisionService.js';

const matrix = JSON.parse(readFileSync(new URL('../scripts/data/permission-matrix.json', import.meta.url), 'utf8'));

let mongod;
const entityId = new mongoose.Types.ObjectId();
const byUserId = new mongoose.Types.ObjectId();

beforeAll(async () => {
  mongod = await createTestMongo();
  await mongoose.connect(mongod.getUri());
  await Revision.init();
}, 120000);

afterAll(async () => {
  await mongoose.disconnect();
  await mongod.stop();
});

beforeEach(async () => {
  // The model blocks deleteMany on purpose; the test clears the raw collection between cases.
  await Revision.collection.deleteMany({});
});

describe('recordRevision / revisionsFor', () => {
  test('stores the before and after snapshots, newest first', async () => {
    await recordRevision({
      entityType: 'marks', entityId, action: 'marksEntered', byUserId,
      before: null, after: { obtained: 12, outOf: 20 },
    });
    await recordRevision({
      entityType: 'marks', entityId, action: 'marksUpdated', byUserId,
      before: { obtained: 12, outOf: 20 }, after: { obtained: 15, outOf: 20 },
    });

    const rows = await revisionsFor('marks', entityId);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ action: 'marksUpdated', after: { obtained: 15, outOf: 20 } });
    expect(rows[1]).toMatchObject({ action: 'marksEntered', before: null });
  });

  test('a Mongoose document is stored as a plain snapshot', async () => {
    const doc = new Revision({ entityType: 'attendance', entityId, action: 'attendanceMarked', byUserId, after: { present: 3 } });
    await recordRevision({ entityType: 'teachingPlan', entityId, action: 'teachingPlanStarted', byUserId, after: doc });
    const [row] = await revisionsFor('teachingPlan', entityId);
    expect(row.after).toMatchObject({ entityType: 'attendance', action: 'attendanceMarked' });
    expect(row.after.toObject).toBeUndefined();
  });

  test('a bad write is swallowed and does not fail the caller', async () => {
    await expect(recordRevision({ entityType: 'marks', entityId: null, action: 'marksUpdated' })).resolves.toBeNull();
  });
});

describe('GET /audit-logs/revisions', () => {
  const appFor = (user) => {
    const app = express();
    app.use((req, res, next) => { if (user) req.user = user; next(); });
    app.use('/audit-logs', auditLogsRoutes);
    app.use(errorHandler);
    return app;
  };
  const superUser = { id: String(new mongoose.Types.ObjectId()), role: 'superAdmin', departmentId: null };

  beforeEach(() => {
    clearPermissionCache();
    Permission.find = () => ({ lean: async () => matrix });
  });

  test('a super admin reads the saved versions of one record, newest first', async () => {
    await recordRevision({ entityType: 'marks', entityId, action: 'marksEntered', after: { obtained: 10 } });
    await recordRevision({ entityType: 'marks', entityId, action: 'marksUpdated', after: { obtained: 12 } });
    const res = await request(appFor(superUser)).get(`/audit-logs/revisions?entityType=marks&entityId=${entityId}`);
    expect(res.status).toBe(200);
    expect(res.body.data.map((r) => r.action)).toEqual(['marksUpdated', 'marksEntered']);
  });

  test('400 without an entity type or with an id that is not an id; 403 for another role', async () => {
    expect((await request(appFor(superUser)).get(`/audit-logs/revisions?entityId=${entityId}`)).status).toBe(400);
    expect((await request(appFor(superUser)).get('/audit-logs/revisions?entityType=marks&entityId=12')).status).toBe(400);
    expect((await request(appFor({ id: String(new mongoose.Types.ObjectId()), role: 'teacher', departmentId: null })).get(`/audit-logs/revisions?entityType=marks&entityId=${entityId}`)).status).toBe(403);
  });
});

describe('Revision is append-only', () => {
  test('an existing row cannot be saved again, updated or deleted', async () => {
    const created = await recordRevision({ entityType: 'marks', entityId, action: 'marksEntered', after: { obtained: 1 } });
    created.after = { obtained: 2 };
    await expect(created.save()).rejects.toThrow(/append-only/);
    await expect(Revision.updateOne({ _id: created._id }, { $set: { action: 'changed' } })).rejects.toThrow(/append-only/);
    await expect(Revision.deleteOne({ _id: created._id })).rejects.toThrow(/append-only/);
    await expect(Revision.findById(created._id).lean()).resolves.toMatchObject({ action: 'marksEntered' });
  });
});
