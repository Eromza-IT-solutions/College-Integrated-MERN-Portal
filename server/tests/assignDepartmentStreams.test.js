// The department stream assignment helper (scripts/assign-department-streams.js).
import { jest } from '@jest/globals';
import mongoose from 'mongoose';
import { createTestMongo } from './helpers/memoryMongo.js';
import Department from '../src/models/Department.js';
import {
  STREAM_BY_CODE,
  planStreamAssignments,
  unmappedDepartments,
  assignDepartmentStreams,
} from '../scripts/assign-department-streams.js';

describe('planStreamAssignments', () => {
  const rows = [
    { _id: '1', code: 'ART', name: 'Arts', stream: null },
    { _id: '2', code: 'COM', name: 'Commerce', stream: 'Commerce' },
    { _id: '3', code: 'SCI', name: 'Science', stream: 'Arts' },
    { _id: '4', code: 'CSC', name: 'Computer Science', stream: null },
  ];

  test('fills empty streams, keeps matching ones and skips conflicting ones', () => {
    const plan = planStreamAssignments(rows);
    const byCode = Object.fromEntries(plan.map((item) => [item.code, item]));

    expect(byCode.ART.action).toBe('set');
    expect(byCode.ART.to).toBe('Arts');
    expect(byCode.COM.action).toBe('kept');
    expect(byCode.SCI.action).toBe('conflict'); // keeps its manual Arts choice
    expect(byCode.CSC.action).toBe('set');
    expect(byCode.CSC.to).toBe('Science');
  });

  test('reports a mapped department that does not exist', () => {
    const nodes = planStreamAssignments([{ _id: '1', code: 'ART', name: 'Arts', stream: null }]);
    const missing = nodes.filter((item) => item.action === 'missing').map((item) => item.code);
    expect(missing).toEqual(['COM', 'BBM', 'SCI', 'CSC', 'ANM']);
  });

  test('unmappedDepartments lists rows outside the mapping', () => {
    const extra = [...rows, { code: 'TST', name: 'tst', stream: null, isActive: false }];
    expect(unmappedDepartments(extra).map((item) => item.code)).toEqual(['TST']);
  });

  test('compares streams case-insensitively', () => {
    const plan = planStreamAssignments([{ _id: '1', code: 'ART', name: 'Arts', stream: 'arts' }]);
    expect(plan.find((item) => item.code === 'ART').action).toBe('kept');
  });
});

describe('assignDepartmentStreams (in-memory database)', () => {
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
    await Department.deleteMany({});
    await Department.create([
      { code: 'ART', name: 'Arts' },
      { code: 'COM', name: 'Commerce' },
      { code: 'BBM', name: 'Bcom BM' },
      { code: 'SCI', name: 'Science' },
      { code: 'CSC', name: 'Computer Science' },
      { code: 'ANM', name: 'Animation and Effects' },
      { code: 'TST', name: 'tst', isActive: false },
    ]);
  });

  test('dry run changes nothing, apply fills the streams, and a re-run is idempotent', async () => {
    const preview = await assignDepartmentStreams({ dryRun: true });
    expect(preview.plan.filter((item) => item.action === 'set')).toHaveLength(6);
    expect(await Department.countDocuments({ stream: { $ne: null } })).toBe(0);

    const first = await assignDepartmentStreams({ dryRun: false });
    expect(first.plan.filter((item) => item.action === 'set')).toHaveLength(6);

    const streams = Object.fromEntries(
      (await Department.find({}).select('code stream').lean()).map((d) => [d.code, d.stream]),
    );
    expect(streams).toEqual({
      ART: 'Arts', COM: 'Commerce', BBM: 'Commerce',
      SCI: 'Science', CSC: 'Science', ANM: 'Science', TST: null,
    });

    const second = await assignDepartmentStreams({ dryRun: false });
    expect(second.plan.filter((item) => item.action === 'set')).toHaveLength(0);
    expect(second.plan.filter((item) => item.action === 'kept')).toHaveLength(6);
  }, 120000);

  test('never overwrites a stream that was set by hand to something different', async () => {
    await Department.updateOne({ code: 'CSC' }, { $set: { stream: 'Commerce' } });
    const report = await assignDepartmentStreams({ dryRun: false });
    expect(report.plan.find((item) => item.code === 'CSC').action).toBe('conflict');
    expect((await Department.findOne({ code: 'CSC' }).lean()).stream).toBe('Commerce');
  }, 120000);

  test('exposes the mapping the script uses', () => {
    expect(STREAM_BY_CODE).toEqual({ ART: 'Arts', COM: 'Commerce', BBM: 'Commerce', SCI: 'Science', CSC: 'Science', ANM: 'Science' });
  });
});
