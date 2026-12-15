// When the exam office opens an exam session for a class (program + semester), every active student of that class
// gets a notification in their bell and an email; the reminder job tells them when a form opens later and before
// the last date. Builds its own data (no timetable), so it does not depend on the day of the week.
import { jest } from '@jest/globals';
import request from 'supertest';
import express from 'express';
import mongoose from 'mongoose';
import { createTestMongo } from './helpers/memoryMongo.js';
import { prepareDatabase } from './helpers/academicsWorld.js';
import { errorHandler } from '../src/middleware/errorHandler.js';
import examRoutes from '../src/modules/examinations/exam.routes.js';
import notificationRoutes from '../src/modules/notifications/notifications.routes.js';
import Department from '../src/models/Department.js';
import Program from '../src/models/Program.js';
import AcademicYear from '../src/models/AcademicYear.js';
import User from '../src/models/User.js';
import Student from '../src/models/Student.js';
import Notification from '../src/models/Notification.js';
import Exam from '../src/models/Exam.js';
import ExamForm from '../src/models/ExamForm.js';
import AuditLog from '../src/models/AuditLog.js';
import { setEmailTransportForTests } from '../src/services/emailService.js';
import { announceExam } from '../src/services/examNotices.js';
import { runExamReminderJob } from '../src/jobs/examReminders.js';

jest.setTimeout(60000);

// Emails go to a fake mail server that records them. Emails are sent in the background, so tests wait for them.
let mail = [];
let mailFails = false;
const fakeTransport = { sendMail: async (m) => { if (mailFails) throw new Error('SMTP down'); mail.push(m); } };
const mailAbout = (text) => mail.filter((m) => m.subject.includes(text));
async function waitForMail(text, count) {
  for (let i = 0; i < 100 && mailAbout(text).length < count; i += 1) await new Promise((r) => setTimeout(r, 20));
  return mailAbout(text);
}

let mongod;
let d; // the test data

function appFor(user) {
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    req.user = { id: String(user._id), role: user.role, departmentId: user.departmentId ? String(user.departmentId) : null };
    next();
  });
  app.use('/exams', examRoutes);
  app.use('/notifications', notificationRoutes);
  app.use(errorHandler);
  return app;
}

const examAdmin = () => appFor(d.examAdmin);
const DAY = 86400000;
const inboxOf = (student) => Notification.find({ userId: student.userId }).sort({ createdAt: 1 }).lean();
const countFor = async (student) => Notification.countDocuments({ userId: student.userId });

beforeAll(async () => {
  mongod = await createTestMongo();
  await mongoose.connect(mongod.getUri(), { dbName: 'exam_session_notifications_test' });
  await prepareDatabase();
  await Promise.all([Notification.init(), ExamForm.init()]);
  setEmailTransportForTests(fakeTransport);

  const dept = await Department.create({ code: 'ART', name: 'Arts' });
  const econ = await Program.create({ name: 'B.A. Economics', code: 'BAECO', departmentId: dept._id, level: 'Undergraduate' });
  const bcom = await Program.create({ name: 'B.Com', code: 'BCOM', departmentId: dept._id, level: 'Undergraduate' });
  const year = await AcademicYear.create({ label: '2026-27', startDate: new Date('2026-06-01'), endDate: new Date('2027-05-31'), status: 'current' });

  let n = 0;
  const mkUser = (role, extra = {}) => {
    n += 1;
    return User.create({ fullName: `${role} ${n}`, email: `${role}${n}@test.edu`, passwordHash: 'x'.repeat(60), role, status: 'active', ...extra });
  };
  const mkStudent = async (programId, currentSemester, status = 'active') => {
    const user = await mkUser('student');
    return Student.create({
      userId: user._id, applicationId: new mongoose.Types.ObjectId(), programId, admissionYearId: year._id,
      enrollmentNumber: `EN${String(n).padStart(4, '0')}`, currentSemester, status,
    });
  };

  d = {
    dept, econ, bcom, year,
    examAdmin: await mkUser('examAdmin'),
    econ1a: await mkStudent(econ._id, 1),
    econ1b: await mkStudent(econ._id, 1),
    econ3: await mkStudent(econ._id, 3), // same program, other semester
    bcom1: await mkStudent(bcom._id, 1), // other program, same semester
    econ1Withdrawn: await mkStudent(econ._id, 1, 'withdrawn'),
  };
}, 180000);

afterAll(async () => {
  setEmailTransportForTests(null);
  await mongoose.disconnect();
  if (mongod) await mongod.stop();
});

beforeEach(async () => {
  await Notification.deleteMany({});
  mail = [];
  mailFails = false;
});

let seq = 0;
function examBody(over = {}) {
  seq += 1;
  return {
    name: `Semester 1 Exam ${seq}`,
    academicYearId: String(d.year._id),
    programId: String(d.econ._id),
    semester: 1,
    formOpensAt: new Date(Date.now() - DAY).toISOString(),
    formClosesAt: new Date(Date.now() + 7 * DAY).toISOString(),
    ...over,
  };
}

// What the Exam Admin "Add session" page does: create (always a draft), then set the chosen status.
async function createAndOpen(over = {}) {
  const created = await request(examAdmin()).post('/exams').send(examBody(over));
  expect(created.status).toBe(201);
  const opened = await request(examAdmin()).patch(`/exams/${created.body.data._id}`).send({ status: 'open' });
  expect(opened.status).toBe(200);
  return opened.body.data;
}

describe('students are told when an exam session opens for their class', () => {
  test('a draft exam notifies nobody', async () => {
    const res = await request(examAdmin()).post('/exams').send(examBody());
    expect(res.status).toBe(201);
    expect(res.body.data.status).toBe('draft');
    expect(await Notification.countDocuments()).toBe(0);
  });

  test('opening it notifies every active student of that program and semester, once, and nobody else', async () => {
    const exam = await createAndOpen();

    for (const s of [d.econ1a, d.econ1b]) {
      const inbox = await inboxOf(s);
      expect(inbox).toHaveLength(1);
      expect(inbox[0]).toMatchObject({ category: 'exam', link: '/student/examinations', readAt: null });
      expect(inbox[0].title).toContain(exam.name);
      expect(inbox[0].message).toContain('B.A. Economics');
      expect(inbox[0].message).toMatch(/Semester 1/);
    }
    for (const s of [d.econ3, d.bcom1, d.econ1Withdrawn]) expect(await countFor(s)).toBe(0);
    expect(await countFor({ userId: d.examAdmin._id })).toBe(0);
  });

  test('the student sees it in their own bell (GET /notifications)', async () => {
    const exam = await createAndOpen();
    const res = await request(appFor({ _id: d.econ1a.userId, role: 'student' })).get('/notifications');
    expect(res.status).toBe(200);
    expect(res.body.meta.unread).toBe(1);
    expect(res.body.data[0].title).toContain(exam.name);
  });

  test('a B.Com exam reaches B.Com students only', async () => {
    await createAndOpen({ programId: String(d.bcom._id) });
    expect(await countFor(d.bcom1)).toBe(1);
    for (const s of [d.econ1a, d.econ1b, d.econ3]) expect(await countFor(s)).toBe(0);
  });

  test('saving an open exam again without a real change sends nothing more (the edit form always sends the status)', async () => {
    const exam = await createAndOpen();
    const again = await request(examAdmin()).patch(`/exams/${exam._id}`).send({
      name: exam.name, formOpensAt: exam.formOpensAt, formClosesAt: exam.formClosesAt, status: 'open',
    });
    expect(again.status).toBe(200);
    expect(await countFor(d.econ1a)).toBe(1);
  });

  test('new form dates on an open exam are announced to its students', async () => {
    const exam = await createAndOpen();
    const res = await request(examAdmin()).patch(`/exams/${exam._id}`).send({ formClosesAt: new Date(Date.now() + 14 * DAY).toISOString(), status: 'open' });
    expect(res.status).toBe(200);
    const inbox = await inboxOf(d.econ1a);
    expect(inbox).toHaveLength(2);
    expect(inbox[1].title).toMatch(/dates changed/i);
    expect(await countFor(d.econ3)).toBe(0);
  });

  test('closing sends nothing; reopening announces it again', async () => {
    const exam = await createAndOpen();
    expect((await request(examAdmin()).patch(`/exams/${exam._id}`).send({ status: 'closed' })).status).toBe(200);
    expect(await countFor(d.econ1a)).toBe(1);
    expect((await request(examAdmin()).patch(`/exams/${exam._id}`).send({ status: 'open' })).status).toBe(200);
    const inbox = await inboxOf(d.econ1a);
    expect(inbox).toHaveLength(2);
    expect(inbox[1].title).toMatch(/reopened/i);
  });

  test('an exam whose form opens later says from when it can be filled', async () => {
    await createAndOpen({ formOpensAt: new Date(Date.now() + 3 * DAY).toISOString(), formClosesAt: new Date(Date.now() + 10 * DAY).toISOString() });
    const [note] = await inboxOf(d.econ1a);
    expect(note.message).toMatch(/opens on/i);
  });

  test('moving an open exam to another semester notifies the new class', async () => {
    const exam = await createAndOpen();
    expect((await request(examAdmin()).patch(`/exams/${exam._id}`).send({ semester: 3 })).status).toBe(200);
    expect(await countFor(d.econ3)).toBe(1);
    expect(await countFor(d.econ1a)).toBe(1);
  });
});

describe('the same notices go out by email', () => {
  test('opening a session emails each student of the class at their account address, with the portal link', async () => {
    const exam = await createAndOpen();
    const emails = await waitForMail(exam.name, 2);
    expect(emails).toHaveLength(2);
    const users = await User.find({ _id: { $in: [d.econ1a.userId, d.econ1b.userId] } }).select('email').lean();
    expect(emails.map((m) => m.to).sort()).toEqual(users.map((u) => u.email).sort());
    expect(emails[0].subject).toContain(`Exam form open: ${exam.name}`);
    expect(emails[0].text).toContain('B.A. Economics, Semester 1');
    expect(emails[0].text).toContain('/student/examinations');
  });

  test('a student whose account is deactivated gets no email', async () => {
    const extra = await User.create({ fullName: 'Inactive', email: 'inactive.student@test.edu', passwordHash: 'x'.repeat(60), role: 'student', status: 'deactivated' });
    await Student.create({ userId: extra._id, applicationId: new mongoose.Types.ObjectId(), programId: d.econ._id, admissionYearId: d.year._id, enrollmentNumber: 'EN-INACTIVE', currentSemester: 1 });
    const exam = await createAndOpen();
    const emails = await waitForMail(exam.name, 2);
    expect(emails.map((m) => m.to)).not.toContain('inactive.student@test.edu');
    await Student.deleteOne({ userId: extra._id });
  });

  test('a mail server failure does not stop the exam change or the bell notices', async () => {
    mailFails = true;
    const exam = await createAndOpen();
    expect(exam.status).toBe('open');
    expect(await countFor(d.econ1a)).toBe(1);
    await new Promise((r) => setTimeout(r, 100)); // the failed emails are only logged
  });
});

describe('reminder job', () => {
  const HOUR = 3600000;
  // Only the exams of each test may be due.
  beforeEach(async () => { await Exam.updateMany({}, { $set: { status: 'closed' } }); });

  test('a session opened in advance: told now, then "the form is now open" on the opening date, once', async () => {
    const opensAt = new Date(Date.now() + 3 * DAY);
    const exam = await createAndOpen({ formOpensAt: opensAt.toISOString(), formClosesAt: new Date(opensAt.getTime() + 10 * DAY).toISOString() });
    expect(await countFor(d.econ1a)).toBe(1); // the announcement

    expect(await runExamReminderJob({ now: new Date(opensAt.getTime() - HOUR) })).toMatchObject({ opening: 0, closing: 0 });
    const due = await runExamReminderJob({ now: new Date(opensAt.getTime() + HOUR) });
    expect(due).toMatchObject({ opening: 1, closing: 0, studentsNotified: 2, emailsSent: 2 });
    const inbox = await inboxOf(d.econ1a);
    expect(inbox).toHaveLength(2);
    expect(inbox[1].title).toBe(`Exam form is now open: ${exam.name}`);
    expect(await countFor(d.econ3)).toBe(0);
    expect(await AuditLog.countDocuments({ action: 'examRemindersSent' })).toBe(1);

    expect(await runExamReminderJob({ now: new Date(opensAt.getTime() + 2 * HOUR) })).toMatchObject({ opening: 0 });
  });

  test('a session that is open now gets no "now open" reminder (the announcement already said so)', async () => {
    await createAndOpen();
    expect(await runExamReminderJob({ now: new Date(Date.now() + HOUR) })).toMatchObject({ opening: 0, closing: 0 });
  });

  test('"last date approaching" 48 hours before closing, only to students who have not submitted, once', async () => {
    const exam = await createAndOpen();
    await ExamForm.collection.insertOne({ examId: new mongoose.Types.ObjectId(exam._id), studentId: d.econ1b._id, status: 'submitted' });
    const closesAt = new Date(exam.formClosesAt);

    expect(await runExamReminderJob({ now: new Date(closesAt.getTime() - 3 * DAY) })).toMatchObject({ closing: 0 });
    const due = await runExamReminderJob({ now: new Date(closesAt.getTime() - DAY) });
    expect(due).toMatchObject({ closing: 1, studentsNotified: 1, emailsSent: 1 });
    const [, reminder] = await inboxOf(d.econ1a);
    expect(reminder.title).toBe(`Last date for exam form approaching: ${exam.name}`);
    expect(reminder.message).toMatch(/not submitted/);
    expect(await countFor(d.econ1b)).toBe(1); // announcement only: their form is submitted
    expect(mailAbout('Last date').map((m) => m.to)).toHaveLength(1);

    expect(await runExamReminderJob({ now: new Date(closesAt.getTime() - HOUR) })).toMatchObject({ closing: 0 });
    expect(await runExamReminderJob({ now: new Date(closesAt.getTime() + HOUR) })).toMatchObject({ closing: 0 }); // closed by date
  });

  test('a new last date makes the closing reminder due again', async () => {
    const exam = await createAndOpen();
    const first = new Date(exam.formClosesAt);
    expect(await runExamReminderJob({ now: new Date(first.getTime() - DAY) })).toMatchObject({ closing: 1 });

    const later = new Date(first.getTime() + 7 * DAY);
    expect((await request(examAdmin()).patch(`/exams/${exam._id}`).send({ formClosesAt: later.toISOString() })).status).toBe(200);
    expect(await runExamReminderJob({ now: new Date(later.getTime() - DAY) })).toMatchObject({ closing: 1 });
    const titles = (await inboxOf(d.econ1a)).map((n) => n.title.split(':')[0]);
    expect(titles).toEqual(['Exam form open', 'Last date for exam form approaching', 'Exam form dates changed', 'Last date for exam form approaching']);
  });

  test('opened with less than 48 hours left: the announcement gives the last date, so no extra reminder', async () => {
    await createAndOpen({ formClosesAt: new Date(Date.now() + DAY).toISOString() });
    expect(await runExamReminderJob({ now: new Date(Date.now() + HOUR) })).toMatchObject({ opening: 0, closing: 0 });
    expect(await countFor(d.econ1a)).toBe(1);
  });

  test('two runs at the same time send each reminder once', async () => {
    const exam = await createAndOpen();
    const now = new Date(new Date(exam.formClosesAt).getTime() - DAY);
    const [a, b] = await Promise.all([runExamReminderJob({ now }), runExamReminderJob({ now })]);
    expect(a.closing + b.closing).toBe(1);
    expect(await countFor(d.econ1a)).toBe(2);
  });

  test('draft and closed sessions get no reminders', async () => {
    const exam = await createAndOpen();
    expect((await request(examAdmin()).patch(`/exams/${exam._id}`).send({ status: 'closed' })).status).toBe(200);
    expect(await runExamReminderJob({ now: new Date(new Date(exam.formClosesAt).getTime() - DAY) })).toMatchObject({ closing: 0 });
  });
});

describe('sessions opened before notices existed (one-time catch-up)', () => {
  beforeEach(async () => { await Exam.updateMany({}, { $set: { status: 'closed' } }); });

  test('an old open session is skipped by the reminder job until it is announced, then handled like a new one', async () => {
    seq += 1;
    const old = await Exam.create({ ...examBody(), status: 'open' }); // opened directly in the database, never announced
    const closesAt = new Date(old.formClosesAt);
    expect(await runExamReminderJob({ now: new Date(closesAt.getTime() - DAY) })).toMatchObject({ opening: 0, closing: 0 });

    const { notified, emails } = await announceExam(old, 'opened');
    expect(notified).toBe(2);
    expect(await emails).toEqual({ sent: 2, notSent: 0 });
    expect((await Exam.findById(old._id).lean()).studentNotices.announcedAt).toBeInstanceOf(Date);
    expect(await Exam.countDocuments({ status: 'open', 'studentNotices.announcedAt': null })).toBe(0); // what the script looks for

    expect(await runExamReminderJob({ now: new Date(closesAt.getTime() - DAY) })).toMatchObject({ closing: 1 });
  });
});
