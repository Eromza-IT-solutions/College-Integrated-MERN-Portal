// Student uploads (the profile / passport photo) live in the shared storage: GridFS bucket "studentFiles".
// Builds its own two students (no timetable), so it does not depend on the day of the week.
import { jest } from '@jest/globals';
import request from 'supertest';
import mongoose from 'mongoose';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs/promises';
import { createTestMongo } from './helpers/memoryMongo.js';
import { prepareDatabase, appFor } from './helpers/academicsWorld.js';
import { jpegBuffer } from './helpers/testImages.js';
import User from '../src/models/User.js';
import Student from '../src/models/Student.js';
import { STUDENT_BUCKET, SHARED_BUCKET, existsInSharedStorage, readStoredFile } from '../src/utils/fileStore.js';

jest.setTimeout(60000);

let mongod;
let uploadDir;
let stu1;
let stu2;

const sharedFiles = (bucket = STUDENT_BUCKET) => mongoose.connection.db.collection(`${bucket}.files`);
const asStudent = (s) => appFor({ id: s.userId, role: 'student' });
const photoKeyOf = async (s) => (await Student.findById(s._id).select('+photoKey').lean()).photoKey;

async function mkStudent(n) {
  const user = await User.create({ fullName: `Student ${n}`, email: `photo${n}@test.edu`, passwordHash: 'x'.repeat(60), role: 'student', status: 'active' });
  return Student.create({
    userId: user._id, applicationId: new mongoose.Types.ObjectId(), programId: new mongoose.Types.ObjectId(),
    admissionYearId: new mongoose.Types.ObjectId(), enrollmentNumber: `PH00${n}`, currentSemester: 1,
  });
}

beforeAll(async () => {
  uploadDir = await fs.mkdtemp(path.join(os.tmpdir(), 'eromza-student-photo-'));
  process.env.UPLOAD_DIR = uploadDir;
  process.env.DOCUMENT_STORAGE = 'gridfs';
  mongod = await createTestMongo();
  await mongoose.connect(mongod.getUri(), { dbName: 'student_photo_storage_test' });
  await prepareDatabase();
  [stu1, stu2] = [await mkStudent(1), await mkStudent(2)];
}, 180000);

afterAll(async () => {
  process.env.DOCUMENT_STORAGE = 'local';
  await mongoose.disconnect();
  if (mongod) await mongod.stop();
  await fs.rm(uploadDir, { recursive: true, force: true });
});

describe('student photo in shared storage (GridFS)', () => {
  test('an upload goes to GridFS "studentFiles" (not this disk) and only its owner gets it back', async () => {
    const photo = jpegBuffer(80, 100);
    const res = await request(asStudent(stu1)).post('/students/me/photo').attach('file', photo, { filename: 'me.jpg', contentType: 'image/jpeg' });
    expect(res.status).toBe(201);

    const key = await photoKeyOf(stu1);
    expect(key).toMatch(new RegExp(`^students/${stu1._id}/photo-\\d+-[a-f0-9]{8}\\.jpg$`));
    expect(await sharedFiles().findOne({ filename: key })).toMatchObject({ length: photo.length, metadata: { studentId: String(stu1._id), type: 'photo', contentType: 'image/jpeg' } });
    expect(await sharedFiles(SHARED_BUCKET).findOne({ filename: key })).toBeNull();
    await expect(fs.access(path.join(uploadDir, ...key.split('/')))).rejects.toThrow();

    const own = await request(asStudent(stu1)).get('/students/me/photo');
    expect(own.status).toBe(200);
    expect(own.headers['content-type']).toMatch(/image\/jpeg/);
    expect(Buffer.compare(own.body, photo)).toBe(0);
    expect((await request(asStudent(stu2)).get('/students/me/photo')).status).toBe(404);
  });

  test('a new photo replaces the old one: the old copy is removed from GridFS', async () => {
    const oldKey = await photoKeyOf(stu1);
    const res = await request(asStudent(stu1)).post('/students/me/photo').attach('file', jpegBuffer(90, 110), { filename: 'new.jpg', contentType: 'image/jpeg' });
    expect(res.status).toBe(201);
    const newKey = await photoKeyOf(stu1);
    expect(newKey).not.toBe(oldKey);
    expect(await sharedFiles().findOne({ filename: oldKey })).toBeNull();
    expect(await sharedFiles().countDocuments({ 'metadata.studentId': String(stu1._id) })).toBe(1);
  });

  test('a photo saved on this disk before GridFS is still served, and replacing it removes the local file', async () => {
    const legacyKey = `students/${stu2._id}/photo-1700000000000-abcdef12.jpg`;
    const legacyPath = path.join(uploadDir, ...legacyKey.split('/'));
    const legacy = jpegBuffer(70, 90);
    await fs.mkdir(path.dirname(legacyPath), { recursive: true });
    await fs.writeFile(legacyPath, legacy);
    await Student.updateOne({ _id: stu2._id }, { $set: { photoKey: legacyKey } });

    expect(await existsInSharedStorage(legacyKey)).toBe(false);
    const served = await request(asStudent(stu2)).get('/students/me/photo');
    expect(served.status).toBe(200);
    expect(Buffer.compare(served.body, legacy)).toBe(0);

    expect((await request(asStudent(stu2)).post('/students/me/photo').attach('file', jpegBuffer(80, 100), { filename: 'p.jpg', contentType: 'image/jpeg' })).status).toBe(201);
    await expect(fs.access(legacyPath)).rejects.toThrow();
    expect(await existsInSharedStorage(await photoKeyOf(stu2))).toBe(true);
  });

  test('keys that are not ours never reach GridFS or another folder', async () => {
    expect(await readStoredFile(`students/${stu1._id}/../../../package.json`)).toBeNull();
    expect(await existsInSharedStorage('students/not-an-id/photo.jpg')).toBe(false);
    expect(await existsInSharedStorage('elsewhere/abc.jpg')).toBe(false);
  });
});

describe('student photo with DOCUMENT_STORAGE=local', () => {
  beforeAll(() => { process.env.DOCUMENT_STORAGE = 'local'; });
  afterAll(() => { process.env.DOCUMENT_STORAGE = 'gridfs'; });

  test('the photo is written under UPLOAD_DIR and nothing goes to GridFS', async () => {
    const before = await sharedFiles().countDocuments();
    expect((await request(asStudent(stu1)).post('/students/me/photo').attach('file', jpegBuffer(80, 100), { filename: 'x.jpg', contentType: 'image/jpeg' })).status).toBe(201);
    const key = await photoKeyOf(stu1);
    await expect(fs.access(path.join(uploadDir, ...key.split('/')))).resolves.toBeUndefined();
    expect(await sharedFiles().countDocuments()).toBe(before);
    expect((await request(asStudent(stu1)).get('/students/me/photo')).status).toBe(200);
  });
});
