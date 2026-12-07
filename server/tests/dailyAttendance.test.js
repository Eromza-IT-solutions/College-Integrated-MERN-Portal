import { jest } from '@jest/globals';
import request from 'supertest';
import mongoose from 'mongoose';
import { createTestMongo } from './helpers/memoryMongo.js';
import { prepareDatabase, appFor, buildWorld } from './helpers/academicsWorld.js';
import Application from '../src/models/Application.js';
import Attendance from '../src/models/Attendance.js';
import AttendanceNotification from '../src/models/AttendanceNotification.js';
import Enrollment from '../src/models/Enrollment.js';
import Student from '../src/models/Student.js';
import Timetable from '../src/models/Timetable.js';
import User from '../src/models/User.js';
import { setEmailTransportForTests } from '../src/services/emailService.js';
import { runAbsenceEmailRecoveryJob } from '../src/services/absenceNotifications.js';

jest.setTimeout(60000);

// Mark Daily Attendance: the teacher's own lectures, the saved register, and the absence emails to parents.
let mongod;
let w;
let stu3;
let slot2;
let attendanceId;
const logSpy = jest.spyOn(console, 'log').mockImplementation(() => {});
const errSpy = jest.spyOn(console, 'error').mockImplementation(() => {});

const fake = { messages: [], fail: false, async verify() {}, async sendMail(m) { if (this.fail) throw new Error('mailbox unavailable'); this.messages.push(m); } };
const useFakeSmtp = ({ fail = false } = {}) => { fake.fail = fail; setEmailTransportForTests(fake); };

const teacher1 = () => appFor({ id: w.teacher1._id, role: 'teacher', departmentId: w.deptA._id });
const teacher2 = () => appFor({ id: w.teacher2._id, role: 'teacher', departmentId: w.deptA._id });
const student = () => appFor({ id: w.stu1User._id, role: 'student' });
const mark = (app, body) => request(app).post('/attendance/mark').send(body);
const statusOf = (res, s) => (res.body.data.notifications.find((n) => n.studentId === String(s._id)) || {}).status;

beforeAll(async () => {
  mongod = await createTestMongo();
  await mongoose.connect(mongod.getUri(), { dbName: 'daily_attendance_test' });
  await prepareDatabase();
  await AttendanceNotification.init();
  w = await buildWorld();

  // Parents' emails come from the admission form (Application.parent.email).
  const application = (parent) => Application.collection.insertOne({
    applicantUserId: new mongoose.Types.ObjectId(), academicYearId: w.year._id, programId: w.progA._id, parent,
  });
  const app1 = await application({ email: 'parent.one@demo.example' }); // demo: printed, never sent
  const app2 = await application({ email: 'parent.two@abeda-parents.in' }); // real: SMTP
  const app3 = await application({}); // no parent email on record
  await Student.updateOne({ _id: w.stu1._id }, { applicationId: app1.insertedId });
  await Student.updateOne({ _id: w.stu2._id }, { applicationId: app2.insertedId });
  const stu3User = await User.create({ fullName: 'stu3 Name', email: 'stu3@test.edu', passwordHash: 'x'.repeat(60), role: 'student', status: 'active' });
  stu3 = await Student.create({
    userId: stu3User._id, applicationId: app3.insertedId, programId: w.progA._id, admissionYearId: w.year._id,
    enrollmentNumber: 'EN003', currentSemester: 1, division: 'A',
  });
  await Enrollment.create({ studentId: stu3._id, subjectId: w.subject1._id, semester: 1, academicYearId: w.year._id });

  slot2 = await Timetable.addSlot({
    academicYearId: w.year._id, programId: w.progA._id, semester: 1, division: 'A', subjectId: w.subject2._id,
    teacherUserId: w.teacher1._id, dayOfWeek: w.slot1.dayOfWeek, period: 2, startTime: '10:00', endTime: '11:00',
  });
}, 180000);

afterAll(async () => {
  setEmailTransportForTests(null);
  logSpy.mockRestore();
  errSpy.mockRestore();
  await mongoose.disconnect();
  if (mongod) await mongod.stop();
});

describe('lecture options and roster', () => {
  test('a teacher gets only their own lectures; other roles are refused', async () => {
    const mine = await request(teacher1()).get('/attendance/options');
    expect(mine.status).toBe(200);
    expect(mine.body.data.slots.map((s) => s.slotId).sort()).toEqual([String(w.slot1._id), String(slot2._id)].sort());
    const s = mine.body.data.slots.find((x) => x.slotId === String(slot2._id));
    expect(s).toMatchObject({ programName: 'F.Y.B.Sc. CS', subjectCode: 'CS102', division: 'A', semester: 1, period: 2, startTime: '10:00', academicYear: '2026-27' });

    expect((await request(teacher2()).get('/attendance/options')).body.data.slots).toEqual([]);
    expect((await request(student()).get('/attendance/options')).status).toBe(403);
  });

  test('the roster lists the real enrolled students of the slot, and only for its teacher', async () => {
    const res = await request(teacher1()).get(`/attendance/roster?slotId=${w.slot1._id}&lectureDate=${w.today}`);
    expect(res.status).toBe(200);
    expect(res.body.data.students.map((x) => x.enrollmentNumber)).toEqual(['EN001', 'EN002', 'EN003']);
    expect(res.body.data.students[0]).toMatchObject({ fullName: 'stu1 Name', email: 'stu1@test.edu', status: null });
    expect(res.body.data).toMatchObject({ alreadyMarked: false, attendanceId: null, notifications: [] });

    expect((await request(teacher2()).get(`/attendance/roster?slotId=${w.slot1._id}&lectureDate=${w.today}`)).status).toBe(403);
  });
});

describe('saving attendance and absence emails', () => {
  test('saving emails only absent students, after the save, with the real delivery result', async () => {
    useFakeSmtp({ fail: true }); // the mail server refuses the real address
    const res = await mark(teacher1(), {
      slotId: String(w.slot1._id), lectureDate: w.today, mode: 'create',
      records: [
        { studentId: String(w.stu1._id), status: 'absent' },
        { studentId: String(w.stu2._id), status: 'absent' },
        { studentId: String(stu3._id), status: 'absent' },
      ],
    });
    expect(res.status).toBe(201);
    attendanceId = res.body.data._id;
    expect(await Attendance.countDocuments({ slotId: w.slot1._id, lectureDate: w.today })).toBe(1);

    expect(statusOf(res, w.stu1)).toBe('demo'); // demo parent: printed in the console, not sent
    expect(statusOf(res, w.stu2)).toBe('failed');
    expect(statusOf(res, stu3)).toBe('skipped'); // no parent email
    expect(res.body.data.emailSummary).toMatchObject({ sent: 0, demo: 1, failed: 1, skipped: 1, alreadyNotified: 0 });
    expect(fake.messages).toHaveLength(0);
    const failed = await AttendanceNotification.findOne({ studentId: w.stu2._id }).select('+recipient').lean();
    expect(failed).toMatchObject({ reason: 'sendFailed', attempts: 1, recipient: 'parent.two@abeda-parents.in' });
  });

  test('a second "create" for the same lecture is refused with 409 and no duplicate is made', async () => {
    const res = await mark(teacher1(), { slotId: String(w.slot1._id), lectureDate: w.today, mode: 'create', records: [] });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('ATTENDANCE_EXISTS');
    expect(await Attendance.countDocuments({ slotId: w.slot1._id, lectureDate: w.today })).toBe(1);
  });

  test('retry resends only failed emails, and a repeated retry sends nothing', async () => {
    useFakeSmtp({ fail: false });
    const first = await request(teacher1()).post(`/attendance/${attendanceId}/notifications/retry`);
    expect(first.status).toBe(200);
    expect(first.body.data.retried).toBe(1);
    expect(statusOf(first, w.stu2)).toBe('sent');
    expect(statusOf(first, w.stu1)).toBe('demo');
    expect(fake.messages).toHaveLength(1);
    expect(fake.messages[0].to).toBe('parent.two@abeda-parents.in');
    expect(fake.messages[0].subject).toContain('stu2 Name');

    const again = await request(teacher1()).post(`/attendance/${attendanceId}/notifications/retry`);
    expect(again.body.data.retried).toBe(0);
    expect(fake.messages).toHaveLength(1);
  });

  test('correcting the register never emails the same absence twice', async () => {
    const res = await mark(teacher1(), {
      slotId: String(w.slot1._id), lectureDate: w.today, mode: 'update',
      records: [
        { studentId: String(w.stu1._id), status: 'absent' },
        { studentId: String(w.stu2._id), status: 'absent' },
        { studentId: String(stu3._id), status: 'leave' },
      ],
    });
    expect(res.status).toBe(200);
    expect(res.body.data.corrected).toBe(true);
    expect(res.body.data.emailSummary.alreadyNotified).toBe(2);
    expect(fake.messages).toHaveLength(1);
    expect(statusOf(res, stu3)).toBe('cancelled'); // no longer absent
    expect(res.body.data.records.find((r) => r.studentId === String(stu3._id)).status).toBe('leave');
    expect(await Attendance.countDocuments({ slotId: w.slot1._id, lectureDate: w.today })).toBe(1);
  });

  test('the saved register and email statuses come back with the roster (reload / reopen)', async () => {
    const res = await request(teacher1()).get(`/attendance/roster?slotId=${w.slot1._id}&lectureDate=${w.today}`);
    expect(res.body.data).toMatchObject({ alreadyMarked: true, attendanceId });
    expect(res.body.data.students.map((s) => s.status)).toEqual(['absent', 'absent', 'leave']);
    expect(statusOf(res, w.stu2)).toBe('sent');
  });

  test('without email configuration the attendance is still saved and the email is failed as notConfigured', async () => {
    setEmailTransportForTests(null); // tests run with SMTP_HOST / EMAIL_FROM empty
    const res = await mark(teacher1(), {
      slotId: String(slot2._id), lectureDate: w.today, mode: 'create',
      records: [{ studentId: String(w.stu1._id), status: 'present' }, { studentId: String(w.stu2._id), status: 'absent' }],
    });
    expect(res.status).toBe(201);
    expect(await Attendance.countDocuments({ slotId: slot2._id })).toBe(1);
    expect(statusOf(res, w.stu2)).toBe('failed');
    expect(res.body.data.emailSummary).toMatchObject({ failed: 1, notConfigured: 1 });
    expect((await AttendanceNotification.findOne({ slotId: slot2._id }).lean()).reason).toBe('notConfigured');
  });
});

describe('security', () => {
  test('another teacher cannot mark the lecture or retry its emails; a student cannot either', async () => {
    expect((await mark(teacher2(), { slotId: String(w.slot1._id), lectureDate: w.today, records: [] })).status).toBe(403);
    expect((await request(teacher2()).post(`/attendance/${attendanceId}/notifications/retry`)).status).toBe(404);
    expect((await request(student()).post(`/attendance/${attendanceId}/notifications/retry`)).status).toBe(403);
    expect((await request(teacher1()).post('/attendance/not-an-id/notifications/retry')).status).toBe(400);
  });

  test('payloads are validated on the server', async () => {
    expect((await mark(teacher1(), { slotId: String(w.slot1._id), lectureDate: w.today, mode: 'overwrite', records: [] })).status).toBe(400);
    expect((await mark(teacher1(), { slotId: String(w.slot1._id), lectureDate: w.today, records: [{ studentId: String(w.stu1._id), status: 'late' }] })).status).toBe(400);
    const outsider = new mongoose.Types.ObjectId().toString();
    expect((await mark(teacher1(), { slotId: String(w.slot1._id), lectureDate: w.today, records: [{ studentId: outsider, status: 'present' }] })).status).toBe(400);
    expect((await mark(teacher1(), { slotId: String(w.slot1._id), lectureDate: w.today, teacherUserId: String(w.teacher2._id), records: [] })).status).toBe(400);
  });
});

describe('background recovery', () => {
  test('an email left "pending" by a crash is marked failed so the teacher can retry it', async () => {
    const row = await AttendanceNotification.findOne({ slotId: slot2._id });
    await AttendanceNotification.collection.updateOne({ _id: row._id }, { $set: { status: 'pending', updatedAt: new Date(Date.now() - 60 * 60 * 1000) } });
    const result = await runAbsenceEmailRecoveryJob();
    expect(result.markedFailed).toBe(1);
    expect((await AttendanceNotification.findById(row._id).lean())).toMatchObject({ status: 'failed', reason: 'interrupted' });
  });
});
