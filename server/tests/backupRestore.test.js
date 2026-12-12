// End-to-end: dump a scratch database with the backup helper, then restore it into
// a second scratch database with the restore helper. No real database is touched.
// Skipped when the MongoDB Database Tools are not installed.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import mongoose from 'mongoose';
import { createTestMongo } from './helpers/memoryMongo.js';
import { backupDatabase } from '../scripts/backup-database.js';
import { restoreDatabase } from '../scripts/restore-database.js';
import { findMongoToolsDir } from '../scripts/lib/mongoTools.js';

const toolsAvailable = Boolean(findMongoToolsDir() || process.env.MONGO_TOOLS_DIR);
const maybe = toolsAvailable ? describe : describe.skip;

maybe('backup and restore round trip', () => {
  let mongod;
  let client;
  let workDir;

  beforeAll(async () => {
    mongod = await createTestMongo();
    client = new mongoose.mongo.MongoClient(mongod.getUri());
    await client.connect();
    workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'backup-roundtrip-'));
  }, 180000);

  afterAll(async () => {
    if (client) await client.close();
    if (mongod) await mongod.stop();
    if (workDir) fs.rmSync(workDir, { recursive: true, force: true });
  });

  test('dry run reports the plan without writing, then --apply restores the data', async () => {
    const source = client.db('backup_src');
    await source.collection('users').insertMany([
      { name: 'Asha', role: 'student' },
      { name: 'Ravi', role: 'teacher' },
    ]);
    await source.collection('departments').insertOne({ code: 'ENG', name: 'English' });
    await source.collection('users').createIndex({ role: 1 });

    const out = path.join(workDir, 'backup');
    const backup = await backupDatabase({
      uri: mongod.getUri(),
      db: 'backup_src',
      out,
      includeUploads: false,
      includeEnv: false,
    });
    expect(fs.existsSync(path.join(out, 'db', 'backup_src'))).toBe(true);
    expect(backup.manifest.counts.users).toBe(2);
    expect(backup.manifest.counts.departments).toBe(1);

    const dry = await restoreDatabase({ from: out, db: 'backup_dst', uri: mongod.getUri(), apply: false });
    expect(dry.applied).toBe(false);
    expect(dry.plan.targetDatabase).toBe('backup_dst');
    expect(await client.db('backup_dst').collection('users').countDocuments()).toBe(0);

    const restored = await restoreDatabase({
      from: out,
      db: 'backup_dst',
      uri: mongod.getUri(),
      apply: true,
      yes: true,
    });
    expect(restored.applied).toBe(true);
    expect(restored.counts.users).toBe(2);
    expect(restored.counts.departments).toBe(1);

    const names = await client.db('backup_dst').collection('users').find().sort({ name: 1 }).toArray();
    expect(names.map((row) => row.name)).toEqual(['Asha', 'Ravi']);
    const indexes = await client.db('backup_dst').collection('users').indexes();
    expect(indexes.some((index) => index.key && index.key.role === 1)).toBe(true);
  }, 180000);
});
