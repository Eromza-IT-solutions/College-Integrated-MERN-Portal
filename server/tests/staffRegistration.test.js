// Teacher / HOD registration -> approval -> academic assignment, through the real app with real logins.
import { jest } from '@jest/globals';
import request from 'supertest';
import { readFileSync } from 'fs';
import mongoose from 'mongoose';
import { createTestMongo } from './helpers/memoryMongo.js';
import app from '../src/app.js';
import User from '../src/models/User.js';
import Teacher from '../src/models/Teacher.js';
import Department from '../src/models/Department.js';
import Program from '../src/models/Program.js';
import Subject from '../src/models/Subject.js';
import AcademicYear from '../src/models/AcademicYear.js';
import Notification from '../src/models/Notification.js';
import Permission from '../src/models/Permission.js';
import { hashPassword } from '../src/utils/password.js';
import { clearPermissionCache } from '../src/services/permissionService.js';
import { setEmailTransportForTests } from '../src/services/emailService.js';

jest.setTimeout(60000);
const PASSWORD = 'Correct-Horse-Battery-9';
const matrix = JSON.parse(readFileSync(new URL('../scripts/data/permission-matrix.json', import.meta.url), 'utf8'));
const api = (path) => `/api/v1${path}`;

let mongod;
let w; // the test world
let logs;
let spy;
let mobileSeq = 0;
const nextMobile = () => `98765${String(++mobileSeq).padStart(5, '0')}`;

// The emailed codes of the newest OTP email printed for a demo address.
function codesFor(email) {
  const all = logs.filter((l) => l.includes(`To: ${email}`) && l.includes('Email OTP:'));
  const last = all[all.length - 1] || '';
  return { emailOtp: last.match(/Email OTP:\s+(\d{6})/)?.[1] };
}

async function login(email, password = PASSWORD) {
  const res = await request(app).post(api('/auth/login')).send({ identifier: email, password });
  return { res, cookie: res.headers['set-cookie']?.[0]?.split(';')[0] };
}
const as = (cookie) => ({
  get: (p) => request(app).get(api(p)).set('Cookie', cookie),
  post: (p, body) => request(app).post(api(p)).set('Cookie', cookie).send(body),
  patch: (p, body) => request(app).patch(api(p)).set('Cookie', cookie).send(body),
});

const form = (over = {}) => ({
  userType: 'teacher', departmentId: String(w.deptA._id), section: 'UG', fullName: 'Asha Patil',
  designation: 'Assistant Professor', email: 'asha@demo.example', mobile: nextMobile(), dateOfBirth: '21/05/1990',
  password: PASSWORD, ...over,
});
const register = (body) => request(app).post(api('/auth/staff-register')).send(body);
const verify = (email, codes) => request(app).post(api('/auth/staff-register/verify')).send({ email, ...codes });

/** Register + confirm codes; returns the pending user. */
async function registerAndVerify(over) {
  const body = form(over);
  const r = await register(body);
  expect(r.status).toBe(201);
  const v = await verify(body.email, codesFor(body.email));
  expect(v.status).toBe(200);
  return User.findOne({ email: body.email });
}

beforeAll(async () => {
  mongod = await createTestMongo();
  await mongoose.connect(mongod.getUri(), { dbName: 'staff_registration_test' });
  await Promise.all([User.init(), Permission.init(), Teacher.init()]);
  await Permission.insertMany(matrix);
  clearPermissionCache();
  const hash = await hashPassword(PASSWORD);
  const [deptA, deptB, deptC] = await Department.create([
    { code: 'CSC', name: 'Computer Science' }, { code: 'COM', name: 'Commerce' }, { code: 'SCI', name: 'Science' },
  ]);
  const mk = (email, role, departmentId = null) => User.create({ fullName: `${role} ${email}`, email, passwordHash: hash, role, departmentId, status: 'active', emailVerifiedAt: new Date() });
  const superAdmin = await mk('super@demo.example', 'superAdmin');
  const hodA = await mk('hod.a@demo.example', 'hod', deptA._id);
  const hodB = await mk('hod.b@demo.example', 'hod', deptB._id);
  await Department.updateOne({ _id: deptA._id }, { hodUserId: hodA._id });
  await Department.updateOne({ _id: deptB._id }, { hodUserId: hodB._id });
  const year = await AcademicYear.create({ label: '2026-27', startDate: new Date('2026-06-01'), endDate: new Date('2027-05-31'), status: 'current' });
  const progA = await Program.create({ name: 'F.Y.B.Sc. CS', code: 'FYCS', departmentId: deptA._id, level: 'Undergraduate' });
  const subjectA = await Subject.create({ code: 'CS101', name: 'Programming', programId: progA._id, semester: 1, category: 'major' });
  w = { deptA, deptB, deptC, superAdmin, hodA, hodB, year, progA, subjectA };
  w.superCookie = (await login('super@demo.example')).cookie;
  w.hodACookie = (await login('hod.a@demo.example')).cookie;
  w.hodBCookie = (await login('hod.b@demo.example')).cookie;
}, 120000);
afterAll(async () => {
  setEmailTransportForTests(null);
  await mongoose.disconnect();
  if (mongod) await mongod.stop();
});
beforeEach(() => {
  logs = [];
  spy = ['log', 'warn', 'error'].map((k) => jest.spyOn(console, k).mockImplementation((...a) => { logs.push(a.join(' ')); }));
});
afterEach(() => spy.forEach((s) => s.mockRestore()));

describe('public registration form', () => {
  test('departments come from the database, with whether each has an approved HOD', async () => {
    const res = await request(app).get(api('/auth/staff-register/departments'));
    expect(res.status).toBe(200);
    const byCode = Object.fromEntries(res.body.data.map((d) => [d.code, d.hasHod]));
    expect(byCode).toEqual({ CSC: true, COM: true, SCI: false });
  });

  test('a teacher cannot register for a department without an approved HOD; nothing is created', async () => {
    const res = await register(form({ email: 'nohod@demo.example', departmentId: String(w.deptC._id) }));
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('NO_DEPARTMENT_HOD');
    expect(await User.countDocuments({ email: 'nohod@demo.example' })).toBe(0);
  });

  test('academic / non-teaching staff types, weak passwords, minors and bad input are refused', async () => {
    expect((await register(form({ email: 'x1@demo.example', userType: 'nonTeachingStaff' }))).body.error.code).toBe('USER_TYPE_NOT_SUPPORTED');
    expect((await register(form({ email: 'x2@demo.example', password: 'short' }))).body.error.code).toBe('WEAK_PASSWORD');
    expect((await register(form({ email: 'x3@demo.example', dateOfBirth: '01/01/2015' }))).status).toBe(400);
    expect((await register(form({ email: 'x4@demo.example', role: 'superAdmin' }))).status).toBe(400); // unknown field
    expect(await User.countDocuments({ email: /^x\d@demo\.example$/ })).toBe(0);
  });

  test('wrong codes are refused and counted; the account cannot sign in before approval', async () => {
    const body = form({ email: 'codes@demo.example' });
    expect((await register(body)).status).toBe(201);
    const user = await User.findOne({ email: body.email });
    expect(user.status).toBe('pending');
    expect(user.registration.state).toBe('otpPending');
    const good = codesFor(body.email);
    expect(good.emailOtp).toMatch(/^\d{6}$/);
    const bad = await verify(body.email, { emailOtp: good.emailOtp === '000000' ? '111111' : '000000' });
    expect(bad.status).toBe(400);
    expect(bad.body.error.code).toBe('INVALID_OTP');
    const { res } = await login(body.email);
    expect(res.status).toBe(403);
    expect(res.body.error.message).toMatch(/not confirmed/);
    expect((await verify(body.email, good)).status).toBe(200);
    expect((await login(body.email)).res.body.error.message).toMatch(/waiting for approval by the Head of your department/);
  });

  test('duplicates: an awaiting registration blocks a second one with the same email or mobile', async () => {
    const u = await registerAndVerify({ email: 'dup@demo.example' });
    expect((await register(form({ email: 'dup@demo.example' }))).body.error.code).toBe('REGISTRATION_PENDING');
    expect((await register(form({ email: 'dup2@demo.example', mobile: u.mobile }))).body.error.code).toBe('REGISTRATION_PENDING');
    expect((await register(form({ email: 'hod.a@demo.example' }))).body.error.code).toBe('ALREADY_REGISTERED');
  });

  test('a real address gets its codes by SMTP and nothing is printed; SMTP down -> 503 and no account', async () => {
    const sent = [];
    setEmailTransportForTests({ sendMail: async (m) => { sent.push(m); } });
    expect((await register(form({ email: 'real.teacher@college-mail.in' }))).status).toBe(201);
    expect(sent).toHaveLength(1);
    expect(sent[0].text).toMatch(/Email OTP:\s+\d{6}/);
    expect(logs.join('\n')).not.toMatch(/Email OTP/);
    setEmailTransportForTests(null);
    const res = await register(form({ email: 'real.two@college-mail.in' }));
    expect(res.status).toBe(503);
    expect(await User.countDocuments({ email: 'real.two@college-mail.in' })).toBe(0);
  });
});

describe('teacher approval by the HOD of the selected department', () => {
  let teacher;
  test('only Department A\'s HOD receives the request', async () => {
    teacher = await registerAndVerify({ email: 'teacher.a@demo.example', fullName: 'Teacher A' });
    expect(await Notification.countDocuments({ userId: w.hodA._id, title: /registration/ })).toBeGreaterThan(0);
    expect(await Notification.countDocuments({ userId: w.hodB._id })).toBe(0);
    expect(await Notification.countDocuments({ userId: w.superAdmin._id })).toBe(0);

    const listA = await as(w.hodACookie).get('/staff-registrations');
    expect(listA.status).toBe(200);
    expect(listA.body.data.map((r) => r.email)).toContain('teacher.a@demo.example');
    const listB = await as(w.hodBCookie).get('/staff-registrations');
    expect(listB.body.data.map((r) => r.email)).not.toContain('teacher.a@demo.example');
    // The Super Admin reviews HODs, not teachers.
    expect((await as(w.superCookie).get('/staff-registrations')).body.data.map((r) => r.email)).not.toContain('teacher.a@demo.example');
  });

  test('Department B\'s HOD and the Super Admin cannot approve a Department A teacher', async () => {
    expect((await as(w.hodBCookie).post(`/staff-registrations/${teacher._id}/approve`)).status).toBe(404);
    expect((await as(w.superCookie).post(`/staff-registrations/${teacher._id}/approve`)).status).toBe(404);
    expect((await User.findById(teacher._id)).status).toBe('pending');
  });

  test('the Super Admin cannot activate the pending account through Manage Users either', async () => {
    const res = await as(w.superCookie).patch(`/admin/users/${teacher._id}`, { status: 'active' });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('REGISTRATION_NOT_APPROVED');
  });

  test('Department A\'s HOD approves -> teacher signs in and reaches teacher APIs; profile created', async () => {
    const res = await as(w.hodACookie).post(`/staff-registrations/${teacher._id}/approve`);
    expect(res.status).toBe(200);
    expect(res.body.data.state).toBe('approved');
    const profile = await Teacher.findOne({ userId: teacher._id });
    expect(profile.departmentId.toString()).toBe(String(w.deptA._id));
    expect(profile.designation).toBe('Assistant Professor');
    expect(profile.employeeNumber).toMatch(/^EMP-\d{5}$/);
    expect((await as(w.hodACookie).post(`/staff-registrations/${teacher._id}/approve`)).status).toBe(409); // decided once

    const { res: lr, cookie } = await login('teacher.a@demo.example');
    expect(lr.status).toBe(200);
    expect(lr.body.data.user.role).toBe('teacher');
    expect((await as(cookie).get('/timetable')).status).toBe(200);
    w.teacherCookie = cookie;
    // HOD sees the approved teacher in the department list.
    expect((await as(w.hodACookie).get('/admin/teachers')).body.data.map((t) => String(t.userId))).toContain(String(teacher._id));
  });

  test('a teacher cannot change their own department, role or approval', async () => {
    const profile = await Teacher.findOne({ userId: teacher._id });
    expect((await as(w.teacherCookie).patch(`/admin/teachers/${profile._id}`, { departmentId: String(w.deptB._id) })).status).toBe(403);
    expect((await as(w.teacherCookie).patch(`/admin/teachers/${profile._id}`, { role: 'hod' })).status).toBe(403);
    expect((await as(w.teacherCookie).post(`/staff-registrations/${teacher._id}/approve`)).status).toBe(403);
    expect((await as(w.superCookie).patch(`/admin/teachers/${profile._id}`, { departmentId: String(w.deptB._id) })).status).toBe(403);
    expect((await as(w.superCookie).patch(`/admin/users/${teacher._id}`, { role: 'websiteAdmin' })).status).toBe(400);
  });

  test('HOD assigns a subject and class (timetable) to the approved teacher; the teacher sees it', async () => {
    const slot = { academicYearId: String(w.year._id), programId: String(w.progA._id), semester: 1, division: 'A', subjectId: String(w.subjectA._id), teacherUserId: String(teacher._id), dayOfWeek: 2, period: 1 };
    const { dayOfWeek: _day, period: _period, ...allocation } = slot;
    expect((await as(w.hodACookie).post('/timetable/allocations', allocation)).status).toBe(201);
    const res = await as(w.hodACookie).post('/timetable', slot);
    expect(res.status).toBe(201);
    const mine = await as(w.teacherCookie).get('/timetable');
    expect(mine.body.data.map((s) => s.subjectId?.code || s.subjectId)).toContain('CS101');
    // Department B's HOD cannot assign in Department A.
    expect((await as(w.hodBCookie).post('/timetable', { ...slot, period: 2 })).status).toBe(403);
  });

  test('a pending (not approved) teacher cannot be given lectures', async () => {
    const pending = await registerAndVerify({ email: 'pending.t@demo.example' });
    const slot = { academicYearId: String(w.year._id), programId: String(w.progA._id), semester: 1, division: 'B', subjectId: String(w.subjectA._id), teacherUserId: String(pending._id), dayOfWeek: 3, period: 1 };
    const res = await as(w.hodACookie).post('/timetable', slot);
    expect(res.status).toBe(400);
  });

  test('HOD rejects -> no access; the person may register again later', async () => {
    const t = await registerAndVerify({ email: 'reject.me@demo.example' });
    const res = await as(w.hodACookie).post(`/staff-registrations/${t._id}/reject`, { reason: 'Not on staff list' });
    expect(res.status).toBe(200);
    expect(res.body.data.state).toBe('rejected');
    const { res: lr } = await login('reject.me@demo.example');
    expect(lr.status).toBe(403);
    expect(lr.body.error.message).toMatch(/not approved/);
    expect(await Teacher.countDocuments({ userId: t._id })).toBe(0);
    expect((await register(form({ email: 'reject.me@demo.example' }))).status).toBe(201);
  });

  test('an HOD cannot create teachers directly', async () => {
    const res = await as(w.hodACookie).post('/admin/teachers', { fullName: 'X', email: 'x@demo.example', password: PASSWORD, departmentId: String(w.deptA._id), employeeNumber: 'E1', designation: 'Prof' });
    expect([403]).toContain(res.status);
  });
});

describe('HOD approval by the Super Admin', () => {
  test('HOD registers for a department without an HOD -> Super Admins are notified, HODs are not', async () => {
    const hod = await registerAndVerify({ email: 'new.hod@demo.example', userType: 'hod', departmentId: String(w.deptC._id), fullName: 'New Hod' });
    expect(hod.role).toBe('hod');
    expect(await Notification.countDocuments({ userId: w.superAdmin._id, title: /Head of Department registration/ })).toBe(1);
    expect((await login('new.hod@demo.example')).res.body.error.message).toMatch(/waiting for approval by the Super Admin/);
    const list = await as(w.superCookie).get('/staff-registrations');
    expect(list.body.data.map((r) => r.email)).toContain('new.hod@demo.example');
    // An HOD cannot approve an HOD.
    expect((await as(w.hodACookie).post(`/staff-registrations/${hod._id}/approve`)).status).toBe(404);
    w.newHod = hod;
  });

  test('an HOD cannot register for a department that already has one', async () => {
    expect((await register(form({ email: 'second.hod@demo.example', userType: 'hod' }))).body.error.code).toBe('DEPARTMENT_HAS_HOD');
  });

  test('Super Admin approves -> the HOD signs in, gets HOD APIs and becomes the department HOD', async () => {
    const res = await as(w.superCookie).post(`/staff-registrations/${w.newHod._id}/approve`);
    expect(res.status).toBe(200);
    expect(String((await Department.findById(w.deptC._id)).hodUserId)).toBe(String(w.newHod._id));
    const { res: lr, cookie } = await login('new.hod@demo.example');
    expect(lr.status).toBe(200);
    expect((await as(cookie).get('/staff-registrations')).status).toBe(200);
    // Teachers can now register for that department.
    expect((await register(form({ email: 'sci.teacher@demo.example', departmentId: String(w.deptC._id) }))).status).toBe(201);
  });

  test('Super Admin rejects an HOD -> no access', async () => {
    const dept = await Department.create({ code: 'ENG', name: 'English' });
    const hod = await registerAndVerify({ email: 'rejected.hod@demo.example', userType: 'hod', departmentId: String(dept._id) });
    expect((await as(w.superCookie).post(`/staff-registrations/${hod._id}/reject`, {})).status).toBe(200);
    expect((await login('rejected.hod@demo.example')).res.status).toBe(403);
    expect((await Department.findById(dept._id)).hodUserId).toBeNull();
  });
});

describe('Super Admin account creation', () => {
  test.each(['websiteAdmin', 'admissionAdmin', 'examAdmin', 'superAdmin'])('can create %s', async (role) => {
    const res = await as(w.superCookie).post('/admin/users', { fullName: `New ${role}`, email: `${role}.new@demo.example`, password: PASSWORD, role });
    expect(res.status).toBe(201);
  });

  test.each(['teacher', 'hod', 'student', 'applicant'])('cannot create %s, even by a direct API call', async (role) => {
    const res = await as(w.superCookie).post('/admin/users', { fullName: 'Sneaky', email: `${role}.sneaky@demo.example`, password: PASSWORD, role, departmentId: String(w.deptA._id) });
    expect(res.status).toBe(400);
    expect(await User.countDocuments({ email: `${role}.sneaky@demo.example` })).toBe(0);
  });

  test('cannot create teachers through /admin/teachers', async () => {
    const res = await as(w.superCookie).post('/admin/teachers', { fullName: 'X', email: 'xx@demo.example', password: PASSWORD, role: 'teacher', departmentId: String(w.deptA._id), employeeNumber: 'E2', designation: 'Prof' });
    expect(res.status).toBe(403);
  });

  test('users of other roles cannot review registrations', async () => {
    expect((await request(app).get(api('/staff-registrations'))).status).toBe(401);
    expect((await as(w.teacherCookie).get('/staff-registrations')).status).toBe(403);
  });
});
