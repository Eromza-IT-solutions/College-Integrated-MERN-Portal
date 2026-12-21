// Timetable rules for HOD, Teacher and Student through the real app with real cookie logins:
// no Sunday lectures, real times and overlaps, one academic year at a time, division matching, notifications.
import { jest } from '@jest/globals';
import request from 'supertest';
import { readFileSync } from 'fs';
import mongoose from 'mongoose';
import { createTestMongo } from './helpers/memoryMongo.js';
import app from '../src/app.js';
import User from '../src/models/User.js';
import Department from '../src/models/Department.js';
import Program from '../src/models/Program.js';
import Subject from '../src/models/Subject.js';
import Student from '../src/models/Student.js';
import Enrollment from '../src/models/Enrollment.js';
import AcademicYear from '../src/models/AcademicYear.js';
import Timetable from '../src/models/Timetable.js';
import SubjectAllocation from '../src/models/SubjectAllocation.js';
import Notification from '../src/models/Notification.js';
import Permission from '../src/models/Permission.js';
import { hashPassword } from '../src/utils/password.js';
import { clearPermissionCache } from '../src/services/permissionService.js';
import { findSundayLectures, deactivateSundayLectures } from '../scripts/report-sunday-lectures.js';

jest.setTimeout(60000);
const PASSWORD = 'Correct-Horse-Battery-9';
const matrix = JSON.parse(readFileSync(new URL('../scripts/data/permission-matrix.json', import.meta.url), 'utf8'));
const api = (path) => `/api/v1${path}`;
const ids = (rows) => rows.map((r) => String(r._id)).sort();

let mongod;
let w;

async function login(email) {
  const res = await request(app).post(api('/auth/login')).send({ identifier: email, password: PASSWORD });
  expect(res.status).toBe(200);
  return res.headers['set-cookie'][0].split(';')[0];
}
const as = (cookie) => ({
  get: (p) => request(app).get(api(p)).set('Cookie', cookie),
  post: (p, body) => request(app).post(api(p)).set('Cookie', cookie).send(body),
  patch: (p, body) => request(app).patch(api(p)).set('Cookie', cookie).send(body),
});
const notesOf = (user) => Notification.find({ userId: user._id }).sort({ createdAt: 1 }).lean();

beforeAll(async () => {
  mongod = await createTestMongo();
  await mongoose.connect(mongod.getUri(), { dbName: 'timetable_rules_test' });
  await Promise.all([User, Permission, Timetable, Student, Enrollment, Notification].map((m) => m.init()));
  await Permission.insertMany(matrix);
  clearPermissionCache();
  const hash = await hashPassword(PASSWORD);

  const dept = await Department.create({ code: 'COM', name: 'Commerce' });
  const [oldYear, year] = await AcademicYear.create([
    { label: '2025-26', startDate: new Date('2025-06-01'), endDate: new Date('2026-05-31'), status: 'closed' },
    { label: '2026-27', startDate: new Date('2026-06-01'), endDate: new Date('2027-05-31'), status: 'current' },
  ]);
  const bcom = await Program.create({ name: 'B.Com. Accounting', code: 'BCOMAC', departmentId: dept._id, level: 'Undergraduate' });
  const [sub1, sub2, sub2b] = await Subject.create([
    { code: 'BC101', name: 'Financial Accounting', programId: bcom._id, semester: 1, category: 'major' },
    { code: 'BC201', name: 'Cost Accounting', programId: bcom._id, semester: 2, category: 'major' },
    { code: 'BC202', name: 'Business Law', programId: bcom._id, semester: 2, category: 'major' },
  ]);
  const mk = (key, role, extra = {}) => User.create({
    fullName: `${key} Name`, email: `${key}@demo.example`, passwordHash: hash, role, status: 'active', emailVerifiedAt: new Date(), ...extra,
  });
  const hod = await mk('hod', 'hod', { departmentId: dept._id, academicSection: 'ALL' });
  const t1 = await mk('t1', 'teacher', { departmentId: dept._id, academicSection: 'UG' });
  const t2 = await mk('t2', 'teacher', { departmentId: dept._id, academicSection: 'UG' });
  const mkStudent = async (key, division, n) => {
    const user = await mk(key, 'student');
    const student = await Student.create({
      userId: user._id, applicationId: new mongoose.Types.ObjectId(), programId: bcom._id, admissionYearId: oldYear._id,
      enrollmentNumber: `TT00${n}`, currentSemester: 2, division,
    });
    // Last year they were in semester 1, this year in semester 2.
    await Enrollment.create({ studentId: student._id, subjectId: sub1._id, semester: 1, academicYearId: oldYear._id });
    await Enrollment.create({ studentId: student._id, subjectId: sub2._id, semester: 2, academicYearId: year._id });
    return { user, student };
  };
  const sA = await mkStudent('stu.a', 'A', 1);
  const sLower = await mkStudent('stu.lower', 'A', 2);
  const sB = await mkStudent('stu.b', 'B', 3);
  // An older record saved before divisions were normalised: " a " instead of "A" (bypasses the model's setters).
  await Student.collection.updateOne({ _id: sLower.student._id }, { $set: { division: ' a ' } });
  const newcomer = await mk('stu.new', 'student'); // joined this year: no enrollment last year
  const sNew = await Student.create({ userId: newcomer._id, applicationId: new mongoose.Types.ObjectId(), programId: bcom._id, admissionYearId: year._id, enrollmentNumber: 'TT004', currentSemester: 2, division: 'A' });
  await Enrollment.create({ studentId: sNew._id, subjectId: sub2._id, semester: 2, academicYearId: year._id });

  // Last year's lecture of t1 (semester 1, Division A).
  const oldSlot = await Timetable.addSlot({ academicYearId: oldYear._id, programId: bcom._id, semester: 1, division: 'A', subjectId: sub1._id, teacherUserId: t1._id, dayOfWeek: 1, period: 1 });

  w = { dept, oldYear, year, bcom, sub1, sub2, sub2b, hod, t1, t2, sA, sLower, sB, sNew, newcomer, oldSlot };
  const allocate = (subject, teacher, division = 'A') => ({ academicYearId: year._id, programId: bcom._id, departmentId: dept._id, semester: 2, division, subjectId: subject._id, teacherUserId: teacher._id });
  await SubjectAllocation.create([allocate(sub2, t1), allocate(sub2, t1, 'B'), allocate(sub2, t2), allocate(sub2b, t2)]);
  w.cookie = {};
  for (const key of ['hod', 't1', 't2', 'stu.a', 'stu.lower', 'stu.b', 'stu.new']) w.cookie[key] = await login(`${key}@demo.example`);
}, 120000);

afterAll(async () => {
  await mongoose.disconnect();
  if (mongod) await mongod.stop();
});

const hod = () => as(w.cookie.hod);
const slot = (over = {}) => ({
  academicYearId: String(w.year._id), programId: String(w.bcom._id), semester: 2, division: 'A',
  subjectId: String(w.sub2._id), teacherUserId: String(w.t1._id), dayOfWeek: 1, period: 1, ...over,
});

describe('Sunday is a holiday', () => {
  test('a Sunday lecture cannot be created, and a lecture cannot be moved to Sunday', async () => {
    const create = await hod().post('/timetable', slot({ dayOfWeek: 7 }));
    expect(create.status).toBe(400);
    expect(JSON.stringify(create.body.error)).toMatch(/Sunday is a holiday/);
    const ok = await hod().post('/timetable', slot({ dayOfWeek: 6, period: 5 }));
    expect(ok.status).toBe(201);
    const move = await hod().patch(`/timetable/${ok.body.data._id}`, { dayOfWeek: 7 });
    expect(move.status).toBe(400);
    expect((await Timetable.findById(ok.body.data._id)).dayOfWeek).toBe(6);
    await hod().patch(`/timetable/${ok.body.data._id}`, { isActive: false });
  });

  test('the model refuses an active Sunday lecture even without the API', async () => {
    await expect(Timetable.addSlot({ ...slot({ dayOfWeek: 7, period: 9 }), academicYearId: w.year._id })).rejects.toThrow(/Sunday is a holiday/);
  });

  test('an older Sunday lecture is never shown, can be taken off, cannot be switched back on; the script reports it', async () => {
    const [legacy] = await Timetable.collection.insertMany([{
      academicYearId: w.year._id, programId: w.bcom._id, departmentId: w.dept._id, semester: 2, division: 'A',
      subjectId: w.sub2b._id, teacherUserId: w.t2._id, dayOfWeek: 7, period: 3, isActive: true,
    }]).then((r) => Object.values(r.insertedIds));
    for (const cookie of [w.cookie.hod, w.cookie.t2, w.cookie['stu.a']]) {
      expect(ids((await as(cookie).get('/timetable?limit=100')).body.data)).not.toContain(String(legacy));
    }
    expect((await findSundayLectures()).map((r) => String(r._id))).toEqual([String(legacy)]);
    expect(await deactivateSundayLectures()).toBe(1);
    const kept = await Timetable.findById(legacy);
    expect(kept).not.toBeNull(); // not deleted
    expect(kept.isActive).toBe(false);
    expect((await hod().patch(`/timetable/${legacy}`, { isActive: true })).status).toBe(400);
  });
});

describe('lecture times', () => {
  test('the end must be after the start, also when only one time is saved', async () => {
    expect((await hod().post('/timetable', slot({ startTime: '10:00', endTime: '09:00', period: 2 }))).status).toBe(400);
    // Period 1 ends at 10:00 by default, so a 10:30 start without an end time is not a valid lecture.
    expect((await hod().post('/timetable', slot({ startTime: '10:30', period: 1 }))).status).toBe(400);
  });

  test('overlapping times are refused for the same class or the same teacher even in different periods', async () => {
    const first = await hod().post('/timetable', slot({ dayOfWeek: 2, period: 1, startTime: '09:30', endTime: '10:30' }));
    expect(first.status).toBe(201);
    // Same class, period 2 without times = 10:00-11:00 by default: overlaps 09:30-10:30.
    const sameClass = await hod().post('/timetable', slot({ dayOfWeek: 2, period: 2, subjectId: String(w.sub2b._id), teacherUserId: String(w.t2._id) }));
    expect(sameClass.status).toBe(409);
    expect(sameClass.body.error.code).toBe('TIME_CLASH');
    // Same teacher in Division B at 10:15: overlaps too.
    const sameTeacher = await hod().post('/timetable', slot({ dayOfWeek: 2, period: 3, division: 'B', startTime: '10:15', endTime: '11:00' }));
    expect(sameTeacher.body.error.code).toBe('TIME_CLASH');
    // Back to back is fine.
    const next = await hod().post('/timetable', slot({ dayOfWeek: 2, period: 2, subjectId: String(w.sub2b._id), teacherUserId: String(w.t2._id), startTime: '10:30', endTime: '11:30' }));
    expect(next.status).toBe(201);
    // Moving a lecture into an overlap is refused as well.
    expect((await hod().patch(`/timetable/${next.body.data._id}`, { startTime: '10:00' })).body.error.code).toBe('TIME_CLASH');
    w.slot930 = first.body.data;
    w.slot1030 = next.body.data;
  });

  test('saved times come back as saved (09:30, period 9 and later)', async () => {
    const late = await hod().post('/timetable', slot({ dayOfWeek: 3, period: 9, startTime: '17:00', endTime: '18:30' }));
    expect(late.status).toBe(201);
    const rows = (await as(w.cookie.t1).get('/timetable?limit=100')).body.data;
    const byId = Object.fromEntries(rows.map((r) => [String(r._id), r]));
    expect(byId[w.slot930._id]).toMatchObject({ startTime: '09:30', endTime: '10:30' });
    expect(byId[late.body.data._id]).toMatchObject({ period: 9, startTime: '17:00', endTime: '18:30' });
  });
});

describe('one academic year at a time', () => {
  test('without a year the current year is used, for every role', async () => {
    for (const cookie of [w.cookie.hod, w.cookie.t1]) {
      const rows = (await as(cookie).get('/timetable?limit=100')).body.data;
      expect(rows.length).toBeGreaterThan(0);
      expect(rows.every((r) => String(r.academicYearId) === String(w.year._id))).toBe(true);
    }
  });

  test('a teacher sees last year only when asking for it, and only their own lectures', async () => {
    const old = (await as(w.cookie.t1).get(`/timetable?academicYearId=${w.oldYear._id}`)).body.data;
    expect(ids(old)).toEqual([String(w.oldSlot._id)]);
    expect((await as(w.cookie.t2).get(`/timetable?academicYearId=${w.oldYear._id}`)).body.data).toEqual([]);
  });

  test('the year list: teacher and student get the current year plus years they have a timetable in', async () => {
    const t1 = (await as(w.cookie.t1).get('/timetable/years')).body.data;
    expect(t1.currentYearId).toBe(String(w.year._id));
    expect(t1.years.map((y) => y.label)).toEqual(['2026-27', '2025-26']);
    expect((await as(w.cookie.t2).get('/timetable/years')).body.data.years.map((y) => y.label)).toEqual(['2026-27']);
    expect((await as(w.cookie['stu.a']).get('/timetable/years')).body.data.years.map((y) => y.label)).toEqual(['2026-27', '2025-26']);
    expect((await as(w.cookie['stu.new']).get('/timetable/years')).body.data.years.map((y) => y.label)).toEqual(['2026-27']);
  });

  test('a student sees last year\'s class (semester from their enrollment that year), never mixed with this year', async () => {
    const now = (await as(w.cookie['stu.a']).get('/timetable?limit=100')).body.data;
    expect(now.every((r) => r.semester === 2 && String(r.academicYearId) === String(w.year._id))).toBe(true);
    const old = (await as(w.cookie['stu.a']).get(`/timetable?academicYearId=${w.oldYear._id}`)).body.data;
    expect(ids(old)).toEqual([String(w.oldSlot._id)]);
    // A student with no class that year gets an empty timetable, not someone else's.
    expect((await as(w.cookie['stu.new']).get(`/timetable?academicYearId=${w.oldYear._id}`)).body.data).toEqual([]);
  });
});

describe('division matching', () => {
  test('" a " stored on an older record matches the A timetable; B never sees A', async () => {
    const a = ids((await as(w.cookie['stu.a']).get('/timetable?limit=100')).body.data);
    expect(a.length).toBeGreaterThan(0);
    expect(ids((await as(w.cookie['stu.lower']).get('/timetable?limit=100')).body.data)).toEqual(a);
    const b = (await as(w.cookie['stu.b']).get('/timetable?limit=100')).body.data;
    expect(b.every((r) => r.division === 'B')).toBe(true);
    // Asking for another division or class in the query changes nothing.
    expect((await as(w.cookie['stu.b']).get('/timetable?division=A')).body.data).toEqual([]);
  });

  test('a student with no division gets an empty timetable and a log line, not a guess', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    await Student.collection.updateOne({ _id: w.sNew._id }, { $set: { division: '' } });
    try {
      expect((await as(w.cookie['stu.new']).get('/timetable')).body.data).toEqual([]);
      expect(warn.mock.calls.some((c) => String(c[0]).includes('TT004'))).toBe(true);
    } finally {
      await Student.collection.updateOne({ _id: w.sNew._id }, { $set: { division: 'A' } });
      warn.mockRestore();
    }
  });
});

describe('nobody but the HOD changes the timetable', () => {
  test('teacher and student are refused', async () => {
    expect((await as(w.cookie.t1).post('/timetable', slot({ dayOfWeek: 5 }))).status).toBe(403);
    expect((await as(w.cookie.t1).patch(`/timetable/${w.slot930._id}`, { room: 'X' })).status).toBe(403);
    expect((await as(w.cookie['stu.a']).post('/timetable', slot({ dayOfWeek: 5 }))).status).toBe(403);
    expect((await as(w.cookie['stu.a']).patch(`/timetable/${w.slot930._id}`, { isActive: false })).status).toBe(403);
  });
});

describe('notifications', () => {
  beforeEach(() => Notification.deleteMany({}));

  test('new lecture: the teacher and the students of that class division are told; nobody else', async () => {
    const res = await hod().post('/timetable', slot({ dayOfWeek: 4, period: 1, startTime: '09:00', endTime: '10:00' }));
    expect(res.status).toBe(201);
    const [teacherNote] = await notesOf(w.t1);
    expect(teacherNote.title).toBe('A lecture has been assigned to you: Cost Accounting, Thursday, 9:00 AM–10:00 AM.');
    expect(teacherNote.link).toBe('/teacher/timetable');
    for (const s of [w.sA, w.sLower]) {
      const notes = await notesOf(s.user);
      expect(notes).toHaveLength(1);
      expect(notes[0].title).toBe('New lecture added: Cost Accounting, Thursday, 9:00 AM–10:00 AM, Division A.');
      expect(notes[0].link).toBe('/student/timetable');
    }
    expect(await notesOf(w.sB.user)).toHaveLength(0);
    expect(await notesOf(w.t2)).toHaveLength(0);
    w.thursday = res.body.data;
  });

  test('time change: the teacher and the students; one notification each', async () => {
    await hod().patch(`/timetable/${w.thursday._id}`, { startTime: '11:00', endTime: '12:00', period: 3 });
    const title = 'Timetable updated: Cost Accounting has been rescheduled to Thursday, 11:00 AM–12:00 PM.';
    expect((await notesOf(w.t1)).map((n) => n.title)).toEqual([title]);
    expect((await notesOf(w.sA.user)).map((n) => n.title)).toEqual([title]);
    expect(await notesOf(w.sB.user)).toHaveLength(0);
  });

  test('teacher change: the previous teacher and the new teacher both hear, and the students', async () => {
    await hod().patch(`/timetable/${w.thursday._id}`, { teacherUserId: String(w.t2._id) });
    expect((await notesOf(w.t1))[0].title).toMatch(/^Lecture reassigned: Cost Accounting, Thursday, 11:00 AM–12:00 PM is no longer assigned to you/);
    expect((await notesOf(w.t2))[0].title).toBe('A lecture has been assigned to you: Cost Accounting, Thursday, 11:00 AM–12:00 PM.');
    expect((await notesOf(w.sA.user))[0].title).toMatch(/will now be taken by t2 Name/);
    // The previous teacher no longer sees it; the new teacher does (fetched again, not cached).
    expect(ids((await as(w.cookie.t1).get('/timetable?limit=100')).body.data)).not.toContain(String(w.thursday._id));
    expect(ids((await as(w.cookie.t2).get('/timetable?limit=100')).body.data)).toContain(String(w.thursday._id));
  });

  test('removed: the teacher and the students are told, and it disappears from their timetables', async () => {
    await hod().patch(`/timetable/${w.thursday._id}`, { isActive: false });
    const title = 'Timetable update: Cost Accounting on Thursday (11:00 AM–12:00 PM) has been removed.';
    expect((await notesOf(w.t2)).map((n) => n.title)).toEqual([title]);
    expect((await notesOf(w.sA.user)).map((n) => n.title)).toEqual([title]);
    expect(ids((await as(w.cookie['stu.a']).get('/timetable?limit=100')).body.data)).not.toContain(String(w.thursday._id));
  });

  test('saving with nothing that matters changed sends nothing; last year\'s lectures do not notify students', async () => {
    await hod().patch(`/timetable/${w.slot930._id}`, { startTime: '09:30' });
    expect(await Notification.countDocuments()).toBe(0);
    await hod().patch(`/timetable/${w.oldSlot._id}`, { room: 'R1' });
    expect(await notesOf(w.sA.user)).toHaveLength(0);
    expect(await notesOf(w.t1)).toHaveLength(1); // the teacher still hears about their own lecture
  });

  test('the notifications are listed for the user (existing notification API)', async () => {
    await hod().patch(`/timetable/${w.slot930._id}`, { room: 'B-12' });
    const list = (await as(w.cookie['stu.a']).get('/notifications?unread=true')).body.data;
    expect(list.map((n) => n.title)).toContain('Timetable updated: Cost Accounting on Tuesday, 9:30 AM–10:30 AM will now be in Room B-12.');
  });

  test('if saving notifications fails, the timetable change is still saved', async () => {
    const spy = jest.spyOn(Notification, 'insertMany').mockRejectedValue(new Error('database hiccup'));
    const err = jest.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const res = await hod().patch(`/timetable/${w.slot930._id}`, { room: 'B-14' });
      expect(res.status).toBe(200);
      expect((await Timetable.findById(w.slot930._id)).room).toBe('B-14');
    } finally {
      spy.mockRestore();
      err.mockRestore();
    }
  });
});

describe('daily attendance class list (teacher)', () => {
  test('only the teacher\'s own current-year lectures in their department and section, named by year of study', async () => {
    const mcom = await Program.create({ name: 'M.Com. Advanced', code: 'MCOMAD', departmentId: w.dept._id, level: 'Post Graduate' });
    const otherDept = await Department.create({ code: 'SCI', name: 'Science' });
    const bsc = await Program.create({ name: 'B.Sc. Physics', code: 'BSCPH', departmentId: otherDept._id, level: 'Undergraduate' });
    const pgSub = await Subject.create({ code: 'MC101', name: 'Advanced Accounting', programId: mcom._id, semester: 1, category: 'major' });
    const sciSub = await Subject.create({ code: 'PH101', name: 'Mechanics', programId: bsc._id, semester: 1, category: 'major' });
    // Written straight to the collection: the API would refuse these for a UG Commerce teacher.
    const { insertedIds } = await Timetable.collection.insertMany([
      { academicYearId: w.year._id, programId: mcom._id, departmentId: w.dept._id, semester: 1, division: 'A', subjectId: pgSub._id, teacherUserId: w.t1._id, dayOfWeek: 5, period: 7, isActive: true },
      { academicYearId: w.year._id, programId: bsc._id, departmentId: otherDept._id, semester: 1, division: 'A', subjectId: sciSub._id, teacherUserId: w.t1._id, dayOfWeek: 5, period: 8, isActive: true },
    ]);
    try {
      const { slots } = (await as(w.cookie.t1).get('/attendance/options')).body.data;
      expect(slots.length).toBeGreaterThan(0);
      expect(slots.every((s) => String(s.academicYearId) === String(w.year._id))).toBe(true); // last year's lecture is not offered
      expect(slots.map((s) => String(s.slotId))).not.toContain(String(w.oldSlot._id));
      expect(new Set(slots.map((s) => s.programName))).toEqual(new Set(['B.Com. Accounting'])); // no PG, no other department
      expect(slots.every((s) => s.dayOfWeek >= 1 && s.dayOfWeek <= 6)).toBe(true);
      const sem2 = slots.find((s) => s.semester === 2);
      expect(sem2).toMatchObject({ yearOfStudy: 1, className: 'F.Y. B.Com. Accounting', subjectName: 'Cost Accounting' });
    } finally {
      await Timetable.deleteMany({ _id: { $in: Object.values(insertedIds) } });
    }
  });
});
