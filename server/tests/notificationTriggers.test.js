// New in-app notification triggers and scheduled reminders, on a real (in-memory) MongoDB.
import { jest } from '@jest/globals';
import request from 'supertest';
import express from 'express';
import mongoose from 'mongoose';
import { createTestMongo } from './helpers/memoryMongo.js';
import { prepareDatabase, buildWorld, approvedMarks } from './helpers/academicsWorld.js';
import { errorHandler } from '../src/middleware/errorHandler.js';
import resultsRoutes from '../src/modules/academics/results.routes.js';
import notificationsRoutes from '../src/modules/notifications/notifications.routes.js';
import Notification from '../src/models/Notification.js';
import Result from '../src/models/Result.js';
import Attendance from '../src/models/Attendance.js';
import { notify } from '../src/services/notificationService.js';
import { setEmailTransportForTests } from '../src/services/emailService.js';
import { announceResults } from '../src/services/resultNotices.js';
import { feeReminders, lowAttendance } from '../src/jobs/notificationReminders.js';

jest.setTimeout(60000);

let mongod;
let w;

function appFor(user) {
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    req.user = { id: String(user.id), role: user.role, departmentId: user.departmentId ? String(user.departmentId) : null };
    next();
  });
  app.use('/results', resultsRoutes);
  app.use('/notifications', notificationsRoutes);
  app.use(errorHandler);
  return app;
}
const examAdmin = () => appFor({ id: w.examAdmin._id, role: 'examAdmin' });
const student = () => appFor({ id: w.stu1User._id, role: 'student' });
const student2 = () => appFor({ id: w.stu2User._id, role: 'student' });

const DAY = 24 * 60 * 60 * 1000;
const lines = (a, b) => [
  { subjectId: w.subject1._id, code: 'CS101', name: 'Programming', maxInternal: 40, maxExternal: 60, internalMarks: a, externalMarks: b },
];

beforeAll(async () => {
  mongod = await createTestMongo();
  await mongoose.connect(mongod.getUri(), { dbName: 'notification_triggers_test' });
  await prepareDatabase();
  await Notification.init();
  w = await buildWorld();
}, 180000);

afterAll(async () => {
  await mongoose.disconnect();
  if (mongod) await mongod.stop();
});

// Groups that build on each other (results, fee, attendance) clear once in beforeAll; independent groups clear before each test.
const clearNotifications = () => Notification.deleteMany({});

describe('notify service', () => {
  beforeEach(clearNotifications);
  test('a dedupeKey stores a message once per user, other users still get theirs', async () => {
    const opts = { title: 'Once', dedupeKey: 'k1' };
    expect(await notify([w.stu1User._id, w.stu2User._id], opts)).toBe(2);
    expect(await notify([w.stu1User._id, w.stu2User._id], opts)).toBe(0);
    expect(await notify([w.stu1User._id, w.teacher1._id], opts)).toBe(1); // only the new person
    expect(await Notification.countDocuments({ title: 'Once' })).toBe(3);
  });
  test('messages without a key are never deduplicated (existing behaviour)', async () => {
    await notify(w.stu1User._id, { title: 'Same' });
    await notify(w.stu1User._id, { title: 'Same' });
    expect(await Notification.countDocuments({ title: 'Same' })).toBe(2);
  });
  test('the dedupe key is not sent to clients', async () => {
    await notify(w.stu1User._id, { title: 'Hidden key', dedupeKey: 'secret' });
    const res = await request(student()).get('/notifications');
    expect(JSON.stringify(res.body)).not.toContain('secret');
  });
});

describe('results published', () => {
  let one;
  beforeAll(async () => {
    await clearNotifications();
    const base = { examId: w.exam._id, examFormId: w.examForm._id, semester: 1 };
    one = await Result.create({ ...base, studentId: w.stu1._id, enrollmentNumber: 'EN001', fullName: 'stu1', lines: lines(20, 30) });
    await Result.create({ ...base, studentId: w.stu2._id, enrollmentNumber: 'EN002', fullName: 'stu2', lines: lines(25, 35), examFormId: new mongoose.Types.ObjectId() });
  });

  test('entering marks applies the 14 out of 40 rule and stores the course, year and semester on an older sheet', async () => {
    const given = await approvedMarks(w, w.stu1, w.subject1, 0);
    const send = async (internalMarks) => {
      await given.set({ obtained: internalMarks }).save();
      return request(examAdmin()).put(`/results/${one._id}/marks`).send({ entries: [{ subjectId: String(w.subject1._id), externalMarks: 30 }] });
    };
    expect((await send(13.5)).body.data.lines[0]).toMatchObject({ status: 'fail', grade: 'F' });
    expect((await send(20)).body.data.lines[0].status).toBe('pass');
    const saved = await Result.findById(one._id).lean();
    expect(saved).toMatchObject({ programId: w.exam.programId, academicYearId: w.exam.academicYearId, semester: w.exam.semester, yearOfStudy: Math.ceil(w.exam.semester / 2) });
  });
  test('publishing one result tells only that student, with the agreed text, once', async () => {
    const res = await request(examAdmin()).post(`/results/${one._id}/publish`);
    expect(res.status).toBe(200);
    await request(examAdmin()).post(`/results/${one._id}/publish`); // repeat: nothing new
    const mine = await Notification.find({ userId: w.stu1User._id, category: 'result' }).lean();
    expect(mine).toHaveLength(1);
    expect(mine[0]).toMatchObject({ title: 'Result Available', message: 'Your result is available. Please log in to view your result.', link: '/student/results' });
    expect(await Notification.countDocuments({ userId: w.stu2User._id })).toBe(0);
  });

  test('publishing the whole exam tells the remaining student, not the one told before', async () => {
    const res = await request(examAdmin()).post('/results/publish-exam').send({ examId: String(w.exam._id) });
    expect(res.status).toBe(200);
    expect(await Notification.countDocuments({ userId: w.stu2User._id, title: 'Result Available' })).toBe(1);
    expect(await Notification.countDocuments({ userId: w.stu1User._id, title: 'Result Available' })).toBe(1);
  });
  test('each publication also sends one email per student, and none when it is announced again', async () => {
    const result = { _id: one._id, studentId: w.stu1._id, examId: w.exam._id, semester: 1, publishedAt: new Date() };
    const mails = [];
    setEmailTransportForTests({ verify: async () => true, sendMail: async (mail) => { if (mail.to === 'stu1@test.edu') mails.push(mail); } }); // stu2's email from the test above may still be on its way
    try {
      const first = await announceResults([result]);
      expect([first.notified, await first.emails]).toEqual([1, { sent: 1, notSent: 0 }]);
      expect(mails).toHaveLength(1);
      expect(mails[0]).toMatchObject({ to: 'stu1@test.edu', subject: expect.stringContaining('Result Available') });
      expect(mails[0].text).toMatch(/\(Semester 1\) has been published\.[\s\S]*\/student\/results/);
      const again = await announceResults([result]);
      expect([again.notified, await again.emails]).toEqual([0, { sent: 0, notSent: 0 }]);
      expect(mails).toHaveLength(1);
    } finally {
      setEmailTransportForTests(null);
    }
  });
});

describe('notification API (existing) with the new fields', () => {
  beforeEach(clearNotifications);
  test('unread count, mark read, mark all read, and nobody reads another user\'s rows', async () => {
    await notify(w.stu1User._id, { title: 'A' });
    await notify(w.stu1User._id, { title: 'B' });
    await notify(w.stu2User._id, { title: 'Not yours' });
    const list = await request(student()).get('/notifications');
    expect(list.body.meta.unread).toBe(2);
    expect(list.body.data.every((n) => String(n.userId) === String(w.stu1User._id))).toBe(true);
    const other = await Notification.findOne({ userId: w.stu2User._id });
    expect((await request(student()).post(`/notifications/${other._id}/read`)).status).toBe(404);
    const mine = list.body.data[0];
    expect((await request(student()).post(`/notifications/${mine._id}/read`)).body.data.readAt).toBeTruthy();
    expect((await request(student()).get('/notifications?unread=true')).body.meta.unread).toBe(1);
    expect((await request(student()).post('/notifications/read-all')).body.data.updated).toBe(1);
    expect((await request(student2()).get('/notifications')).body.meta.unread).toBe(1);
  });
});

describe('fee reminders', () => {
  const db = () => mongoose.connection.db;
  const apps = [];
  const addApp = async (over) => {
    const _id = new mongoose.Types.ObjectId();
    await db().collection('applications').insertOne({ _id, status: 'approved', applicationNumber: `APP-T-${apps.length}`, feeAmountPaise: 1200000, ...over });
    apps.push(_id);
    return _id;
  };
  const now = new Date();
  beforeAll(clearNotifications);

  test('reminds unpaid applicants inside the window with amount and due date; skips paid, far-off and overdue', async () => {
    const soon = await addApp({ applicantUserId: w.stu1User._id, feeDueAt: new Date(now.getTime() + 0.8 * DAY) });
    await addApp({ applicantUserId: w.stu2User._id, feeDueAt: new Date(now.getTime() + 10 * DAY) }); // not yet
    await addApp({ applicantUserId: w.teacher1._id, feeDueAt: new Date(now.getTime() - DAY) }); // overdue
    const paidApp = await addApp({ applicantUserId: w.hodA._id, feeDueAt: new Date(now.getTime() + 0.5 * DAY) });
    await db().collection('payments').insertOne({ purpose: 'admission', status: 'paid', applicationId: paidApp, payerUserId: w.hodA._id });
    await addApp({ applicantUserId: w.hodB._id, status: 'feePaid', feeDueAt: new Date(now.getTime() + 0.5 * DAY) });

    const out = await feeReminders({ now, daysBefore: [1, 2] });
    expect(out.sent).toBe(1);
    expect(out.skippedPaid).toBe(1);
    const note = await Notification.findOne({ userId: w.stu1User._id }).lean();
    expect(note).toMatchObject({ title: 'Admission fee due soon', category: 'payment', entityType: 'application', link: '/student/payments/pay-admission-fee' });
    expect(String(note.entityId)).toBe(String(soon));
    expect(note.message).toMatch(/12,00,000|12,000/); // amount (₹ with Indian grouping)
    expect(note.message).toMatch(/due by/);
    expect(await Notification.countDocuments({ userId: { $in: [w.stu2User._id, w.teacher1._id, w.hodA._id, w.hodB._id] } })).toBe(0);
  });

  test('running again sends nothing new; a later, more urgent step sends once more', async () => {
    expect((await feeReminders({ now, daysBefore: [1, 2] })).sent).toBe(0);
    expect((await feeReminders({ now, daysBefore: [1, 2] })).sent).toBe(0);
    const later = new Date(now.getTime() + 0.6 * DAY); // due is now ~0.2 days away: the 1-day step was reached earlier already
    expect((await feeReminders({ now: later, daysBefore: [0.25, 1, 2] })).sent).toBe(1); // new 0.25 step
    expect((await feeReminders({ now: later, daysBefore: [0.25, 1, 2] })).sent).toBe(0);
  });
});

describe('low attendance reminders', () => {
  let n = 0;
  const lecture = (statusOf1, statusOf2, date) => Attendance.create({
    slotId: w.slot1._id, lectureDate: date, academicYearId: w.year._id, programId: w.progA._id, departmentId: w.deptA._id,
    semester: 1, division: 'A', subjectId: w.subject1._id, period: 1, teacherUserId: w.teacher1._id, markedByUserId: w.teacher1._id,
    records: [{ studentId: w.stu1._id, status: statusOf1 }, { studentId: w.stu2._id, status: statusOf2 }],
  });
  // A new real calendar day for each lecture (the test makes more than 21, so "2026-08-32" must never be built).
  const day = () => new Date(Date.UTC(2026, 7, 10 + n++)).toISOString().slice(0, 10);

  beforeAll(async () => {
    await clearNotifications();
    await Attendance.deleteMany({});
    // 6 lectures: stu1 present 3 (50%), stu2 present 6 (100%)
    for (const s of ['present', 'present', 'present', 'absent', 'absent', 'absent']) await lecture(s, 'present', day());
  });

  test('tells only the student under the configured threshold, with percentage and subject', async () => {
    const out = await lowAttendance({ threshold: 75, minLectures: 5 });
    expect(out.sent).toBe(1);
    const note = await Notification.findOne({ userId: w.stu1User._id }).lean();
    expect(note.title).toBe('Low attendance');
    expect(note.message).toMatch(/Programming/);
    expect(note.message).toMatch(/50%/);
    expect(note.message).toMatch(/75%/);
    expect(await Notification.countDocuments({ userId: w.stu2User._id })).toBe(0);
  });

  test('the same condition is not repeated; the threshold really is configurable', async () => {
    expect((await lowAttendance({ threshold: 75, minLectures: 5 })).sent).toBe(0);
    expect(await Notification.countDocuments({ userId: w.stu1User._id })).toBe(1);
    // a stricter college threshold (100%) also catches nobody new: stu2 has 100%
    expect((await lowAttendance({ threshold: 100, minLectures: 5 })).sent).toBe(0);
  });

  test('too few lectures are not judged; after recovery a new drop notifies again', async () => {
    expect((await lowAttendance({ threshold: 75, minLectures: 50 })).checked).toBe(0);
    for (let i = 0; i < 9; i += 1) await lecture('present', 'present', day()); // stu1: 12 of 15 = 80%
    const recovered = await lowAttendance({ threshold: 75, minLectures: 5 });
    expect(recovered.recovered).toBe(1);
    for (let i = 0; i < 8; i += 1) await lecture('absent', 'present', day()); // stu1: 12 of 23 = 52%
    expect((await lowAttendance({ threshold: 75, minLectures: 5 })).sent).toBe(1);
    expect(await Notification.countDocuments({ userId: w.stu1User._id, title: 'Low attendance' })).toBe(2);
  });
});
