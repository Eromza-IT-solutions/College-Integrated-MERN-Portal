// U.G. / P.G. academic sections: registration, approval routing and the HOD's data limits,
// through the real app with real cookie logins (the section is read from the database on every request).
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
import Student from '../src/models/Student.js';
import Enrollment from '../src/models/Enrollment.js';
import AcademicYear from '../src/models/AcademicYear.js';
import Timetable from '../src/models/Timetable.js';
import SubjectAllocation from '../src/models/SubjectAllocation.js';
import Attendance from '../src/models/Attendance.js';
import Marks from '../src/models/Marks.js';
import TeachingPlan from '../src/models/TeachingPlan.js';
import Leave from '../src/models/Leave.js';
import Exam from '../src/models/Exam.js';
import ExamForm from '../src/models/ExamForm.js';
import Permission from '../src/models/Permission.js';
import { hashPassword } from '../src/utils/password.js';
import { clearPermissionCache } from '../src/services/permissionService.js';
import { setEmailTransportForTests } from '../src/services/emailService.js';
import { PROGRAM_LEVELS, SECTION_LEVELS } from '../src/utils/constants.js';

jest.setTimeout(60000);
const PASSWORD = 'Correct-Horse-Battery-9';
const matrix = JSON.parse(readFileSync(new URL('../scripts/data/permission-matrix.json', import.meta.url), 'utf8'));
const api = (path) => `/api/v1${path}`;
const ids = (rows) => rows.map((r) => String(r._id));

let mongod;
let w;
let logs;
let spy;
let mobileSeq = 0;
const nextMobile = () => `97765${String(++mobileSeq).padStart(5, '0')}`;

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
function codesFor(email) {
  const all = logs.filter((l) => l.includes(`To: ${email}`) && l.includes('Email OTP:'));
  const last = all[all.length - 1] || '';
  return { emailOtp: last.match(/Email OTP:\s+(\d{6})/)?.[1] };
}
const form = (over = {}) => ({
  userType: 'teacher', departmentId: String(w.com._id), section: 'UG', fullName: 'New Staff',
  designation: 'Assistant Professor', email: 'new@demo.example', mobile: nextMobile(), dateOfBirth: '21/05/1990',
  password: PASSWORD, ...over,
});
const register = (body) => request(app).post(api('/auth/staff-register')).send(body);
async function registerAndVerify(over) {
  const body = form(over);
  const r = await register(body);
  expect(r.status).toBe(201);
  const v = await request(app).post(api('/auth/staff-register/verify')).send({ email: body.email, ...codesFor(body.email) });
  expect(v.status).toBe(200);
  return User.findOne({ email: body.email });
}

beforeAll(async () => {
  mongod = await createTestMongo();
  await mongoose.connect(mongod.getUri(), { dbName: 'section_access_test' });
  await Promise.all([User, Permission, Teacher, Timetable, Attendance, Marks, TeachingPlan, Student, Enrollment].map((m) => m.init()));
  await Permission.insertMany(matrix);
  clearPermissionCache();
  const hash = await hashPassword(PASSWORD);

  const [com, sci] = await Department.create([{ code: 'COM', name: 'Commerce' }, { code: 'SCI', name: 'Science' }]);
  const year = await AcademicYear.create({ label: '2026-27', startDate: new Date('2026-06-01'), endDate: new Date('2027-05-31'), status: 'current' });
  const [bcom, mcom, bsc] = await Program.create([
    { name: 'B.Com. Accounting', code: 'BCOMAC', departmentId: com._id, level: 'Undergraduate' },
    { name: 'M.Com. Business Administration', code: 'MCOMBA', departmentId: com._id, level: 'Post Graduate' },
    { name: 'B.Sc. Physics', code: 'BSCPH', departmentId: sci._id, level: 'Undergraduate' },
  ]);
  const [subUG, subPG, subSci] = await Subject.create([
    { code: 'BC101', name: 'Financial Accounting', programId: bcom._id, semester: 1, category: 'major' },
    { code: 'MC101', name: 'Managerial Economics', programId: mcom._id, semester: 1, category: 'major' },
    { code: 'PH101', name: 'Mechanics', programId: bsc._id, semester: 1, category: 'major' },
  ]);

  const mk = (key, role, departmentId = null, academicSection = undefined) => User.create({
    fullName: `${key} Name`, email: `${key}@demo.example`, passwordHash: hash, role, departmentId, academicSection, status: 'active', emailVerifiedAt: new Date(),
  });
  const superAdmin = await mk('super', 'superAdmin');
  const hodUG = await mk('hod.ug', 'hod', com._id, 'UG');
  const hodPG = await mk('hod.pg', 'hod', com._id, 'PG');
  const hodSci = await mk('hod.sci', 'hod', sci._id, 'ALL');
  const tUG = await mk('t.ug', 'teacher', com._id, 'UG');
  const tPG = await mk('t.pg', 'teacher', com._id, 'PG');
  const tOld = await mk('t.old', 'teacher', com._id); // created before sections existed: counts as ALL
  const tSci = await mk('t.sci', 'teacher', sci._id, 'UG');
  await Department.updateOne({ _id: com._id }, { hodUserId: hodUG._id });
  await Department.updateOne({ _id: sci._id }, { hodUserId: hodSci._id });
  let emp = 0;
  for (const u of [hodUG, hodPG, hodSci, tUG, tPG, tOld, tSci]) {
    await Teacher.create({ userId: u._id, employeeNumber: `EMP9${String(++emp).padStart(4, '0')}`, departmentId: u.departmentId, designation: 'Professor', status: 'active' });
  }

  const mkStudent = async (key, program, subject, n) => {
    const user = await mk(key, 'student');
    const student = await Student.create({
      userId: user._id, applicationId: new mongoose.Types.ObjectId(), programId: program._id, admissionYearId: year._id,
      enrollmentNumber: `SEC00${n}`, currentSemester: 1, division: 'A',
    });
    await Enrollment.create({ studentId: student._id, subjectId: subject._id, semester: 1, academicYearId: year._id });
    return student;
  };
  const stuUG = await mkStudent('stu.ug', bcom, subUG, 1);
  const stuPG = await mkStudent('stu.pg', mcom, subPG, 2);
  const stuSci = await mkStudent('stu.sci', bsc, subSci, 3);

  const slot = (program, subject, teacher, period) => Timetable.addSlot({
    academicYearId: year._id, programId: program._id, semester: 1, division: 'A', subjectId: subject._id, teacherUserId: teacher._id, dayOfWeek: 1, period,
  });
  const slotUG = await slot(bcom, subUG, tUG, 1);
  const slotPG = await slot(mcom, subPG, tPG, 2);
  const slotSci = await slot(bsc, subSci, tSci, 3);

  const att = (s, program, subject, teacher, student) => Attendance.create({
    slotId: s._id, lectureDate: '2026-11-16', academicYearId: year._id, programId: program._id, departmentId: program.departmentId,
    semester: 1, division: 'A', subjectId: subject._id, period: s.period, teacherUserId: teacher._id,
    records: [{ studentId: student._id, status: 'present' }], markedByUserId: teacher._id,
  });
  const attUG = await att(slotUG, bcom, subUG, tUG, stuUG);
  const attPG = await att(slotPG, mcom, subPG, tPG, stuPG);

  const mark = (program, subject, teacher, student) => Marks.create({
    studentId: student._id, subjectId: subject._id, programId: program._id, departmentId: program.departmentId, semester: 1,
    academicYearId: year._id, component: 'Internal Test 1', obtained: 15, outOf: 20, enteredByUserId: teacher._id, status: 'submitted',
  });
  const marksUG = await mark(bcom, subUG, tUG, stuUG);
  const marksPG = await mark(mcom, subPG, tPG, stuPG);

  const plan = (program, subject, teacher) => TeachingPlan.create({
    teacherUserId: teacher._id, subjectId: subject._id, programId: program._id, departmentId: program.departmentId, semester: 1, academicYearId: year._id,
    topics: [{ weekNo: 1, title: 'Introduction' }],
  });
  const planUG = await plan(bcom, subUG, tUG);
  const planPG = await plan(mcom, subPG, tPG);

  const leave = (u) => Leave.create({ userId: u._id, departmentId: u.departmentId, type: 'casual', fromDate: '2026-12-21', toDate: '2026-12-21', days: 1, reason: 'Family function' });
  const leaveUG = await leave(tUG);
  const leavePG = await leave(tPG);

  const exam = (program, subject) => Exam.create({
    name: `End Sem ${program.code}`, academicYearId: year._id, programId: program._id, semester: 1,
    formOpensAt: new Date('2026-10-01'), formClosesAt: new Date('2026-10-20'), status: 'open',
    schedule: [{ subjectId: subject._id, date: new Date('2026-11-20'), startTime: '10:00', endTime: '12:00', room: '101' }],
  });
  const examUG = await exam(bcom, subUG);
  const examPG = await exam(mcom, subPG);

  w = {
    com, sci, year, bcom, mcom, bsc, subUG, subPG, subSci, superAdmin, hodUG, hodPG, hodSci, tUG, tPG, tOld, tSci,
    stuUG, stuPG, stuSci, slotUG, slotPG, slotSci, attUG, attPG, marksUG, marksPG, planUG, planPG, leaveUG, leavePG, examUG, examPG,
  };
  w.cookie = {};
  for (const key of ['super', 'hod.ug', 'hod.pg', 'hod.sci', 't.ug', 't.pg']) w.cookie[key] = await login(`${key}@demo.example`);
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

const hodUG = () => as(w.cookie['hod.ug']);
const hodPG = () => as(w.cookie['hod.pg']);
const hodSci = () => as(w.cookie['hod.sci']);
const superAdmin = () => as(w.cookie.super);

test('every program level belongs to exactly one section', () => {
  for (const level of PROGRAM_LEVELS) {
    expect(Number(SECTION_LEVELS.UG.includes(level)) + Number(SECTION_LEVELS.PG.includes(level))).toBe(1);
  }
});

describe('registration and approval', () => {
  test('the section must be All Sections, U.G. or P.G.; nothing else is accepted', async () => {
    for (const section of ['', 'Commerce', 'ug', undefined]) {
      const res = await register(form({ email: `bad${String(section)}@demo.example`, section }));
      expect(res.status).toBe(400);
    }
    expect(await User.countDocuments({ email: /^bad/ })).toBe(0);
  });

  test('the chosen section is saved on the account and returned in the registration view', async () => {
    const user = await registerAndVerify({ email: 'pg.teacher@demo.example', section: 'PG' });
    expect(user.academicSection).toBe('PG');
    expect(user.registration.section).toBe('PG');
    expect(user.status).toBe('pending');
    const list = await hodPG().get('/staff-registrations');
    const row = list.body.data.find((r) => r.email === 'pg.teacher@demo.example');
    expect(row.section).toBe('PG');
  });

  test('a P.G. teacher request goes to the P.G. HOD only; the U.G. HOD cannot see or decide it', async () => {
    const user = await User.findOne({ email: 'pg.teacher@demo.example' });
    const ugList = await hodUG().get('/staff-registrations');
    expect(ugList.body.data.map((r) => r.email)).not.toContain('pg.teacher@demo.example');
    expect((await hodUG().post(`/staff-registrations/${user._id}/approve`, {})).status).toBe(404);
    const ok = await hodPG().post(`/staff-registrations/${user._id}/approve`, {});
    expect(ok.status).toBe(200);
    expect((await User.findById(user._id)).status).toBe('active');
  });

  test('a teacher cannot register for a section that has no approved HOD', async () => {
    const res = await register(form({ email: 'sci.pg@demo.example', departmentId: String(w.sci._id), section: 'PG' }));
    // Science has an All Sections HOD, so a P.G. teacher is fine there ...
    expect(res.status).toBe(201);
    // ... but a department whose only HOD is U.G. cannot take a P.G. teacher.
    const arts = await Department.create({ code: 'ART', name: 'Arts' });
    await User.create({ fullName: 'Arts HOD', email: 'hod.art@demo.example', passwordHash: 'x'.repeat(60), role: 'hod', departmentId: arts._id, academicSection: 'UG', status: 'active' });
    const blocked = await register(form({ email: 'art.pg@demo.example', departmentId: String(arts._id), section: 'PG' }));
    expect(blocked.status).toBe(409);
    expect(blocked.body.error.code).toBe('NO_DEPARTMENT_HOD');
  });

  test('one HOD per section: a P.G. HOD may join a U.G.-only department, an All Sections HOD may not', async () => {
    const dept = await Department.create({ code: 'MGT', name: 'Management' });
    await User.create({ fullName: 'Mgt UG HOD', email: 'hod.mgt.ug@demo.example', passwordHash: 'x'.repeat(60), role: 'hod', departmentId: dept._id, academicSection: 'UG', status: 'active' });
    const all = await register(form({ userType: 'hod', email: 'hod.mgt.all@demo.example', departmentId: String(dept._id), section: 'ALL' }));
    expect(all.status).toBe(409);
    expect(all.body.error.code).toBe('DEPARTMENT_HAS_HOD');
    const pg = await registerAndVerify({ userType: 'hod', email: 'hod.mgt.pg@demo.example', departmentId: String(dept._id), section: 'PG' });
    expect(pg.academicSection).toBe('PG');
    const approve = await superAdmin().post(`/staff-registrations/${pg._id}/approve`, {});
    expect(approve.status).toBe(200);
    expect((await User.findById(pg._id)).status).toBe('active');
  });

  test('the public department list says which sections already have a HOD', async () => {
    const res = await request(app).get(api('/auth/staff-register/departments'));
    const com = res.body.data.find((d) => d.code === 'COM');
    expect(com.hodSections.sort()).toEqual(['PG', 'UG']);
  });
});

describe('profile and who may change the section', () => {
  test('the session profile returns the section from the database', async () => {
    const me = await hodUG().get('/auth/me');
    expect(me.body.data.user.academicSection).toBe('UG');
  });

  test('a HOD cannot change their own section; the Super Admin can, but not onto a section another HOD holds', async () => {
    const self = await hodUG().patch(`/admin/users/${w.hodUG._id}`, { academicSection: 'ALL' });
    expect(self.status).toBe(403);
    expect((await User.findById(w.hodUG._id)).academicSection).toBe('UG');
    const clash = await superAdmin().patch(`/admin/users/${w.hodUG._id}`, { academicSection: 'ALL' });
    expect(clash.status).toBe(409);
    const bad = await superAdmin().patch(`/admin/users/${w.tOld._id}`, { academicSection: 'Science' });
    expect(bad.status).toBe(400);
    const ok = await superAdmin().patch(`/admin/users/${w.tOld._id}`, { academicSection: 'ALL' });
    expect(ok.status).toBe(200);
    expect((await User.findById(w.tOld._id)).academicSection).toBe('ALL');
  });
});

describe('HOD data is limited to the department AND the section', () => {
  test('timetable classes: U.G. HOD only U.G., P.G. HOD only P.G., other department none', async () => {
    const ug = await hodUG().get('/timetable/reference');
    expect(ids(ug.body.data.programs)).toEqual([String(w.bcom._id)]);
    const pg = await hodPG().get('/timetable/reference');
    expect(ids(pg.body.data.programs)).toEqual([String(w.mcom._id)]);
    const sci = await hodSci().get('/timetable/reference');
    expect(ids(sci.body.data.programs)).toEqual([String(w.bsc._id)]);
    // Asking for the other section's class directly gives no subjects and no teachers.
    const sneaky = await hodUG().get(`/timetable/reference?programId=${w.mcom._id}&semester=1`);
    expect(sneaky.body.data.subjects).toEqual([]);
    expect(sneaky.body.data.teachers).toEqual([]);
  });

  test('timetable teachers for a P.G. class exclude U.G.-only teachers', async () => {
    const res = await hodPG().get(`/timetable/reference?programId=${w.mcom._id}&semester=1`);
    const teacherIds = ids(res.body.data.teachers);
    expect(teacherIds).toContain(String(w.tPG._id));
    expect(teacherIds).toContain(String(w.tOld._id));
    expect(teacherIds).not.toContain(String(w.tUG._id));
  });

  test('timetable slots: listed, created and changed only inside the section', async () => {
    expect(ids((await hodUG().get('/timetable?limit=100')).body.data)).toEqual([String(w.slotUG._id)]);
    expect(ids((await hodPG().get('/timetable?limit=100')).body.data)).toEqual([String(w.slotPG._id)]);
    // Even naming the P.G. class in the query gives nothing to the U.G. HOD.
    expect((await hodUG().get(`/timetable?programId=${w.mcom._id}`)).body.data).toEqual([]);
    const create = await hodUG().post('/timetable', {
      academicYearId: String(w.year._id), programId: String(w.mcom._id), semester: 1, division: 'A',
      subjectId: String(w.subPG._id), teacherUserId: String(w.tPG._id), dayOfWeek: 2, period: 1,
    });
    expect(create.status).toBe(404);
    expect((await hodUG().patch(`/timetable/${w.slotPG._id}`, { room: 'X1' })).status).toBe(404);
    expect((await hodUG().patch(`/timetable/${w.slotPG._id}`, { isActive: false })).status).toBe(404);
    expect((await Timetable.findById(w.slotPG._id)).isActive).toBe(true);
  });

  test('a teacher is given lectures only in their own section', async () => {
    const base = { academicYearId: String(w.year._id), semester: 1, division: 'A', dayOfWeek: 3 };
    const wrong = await hodPG().post('/timetable', { ...base, programId: String(w.mcom._id), subjectId: String(w.subPG._id), teacherUserId: String(w.tUG._id), period: 4 });
    expect(wrong.status).toBe(400);
    expect(wrong.body.error.code).toBe('SECTION_MISMATCH');
    const changeTeacher = await hodPG().patch(`/timetable/${w.slotPG._id}`, { teacherUserId: String(w.tUG._id) });
    expect(changeTeacher.body.error.code).toBe('SECTION_MISMATCH');
    await SubjectAllocation.create({ ...base, programId: w.mcom._id, departmentId: w.mcom.departmentId, subjectId: w.subPG._id, teacherUserId: w.tOld._id });
    const ok = await hodPG().post('/timetable', { ...base, programId: String(w.mcom._id), subjectId: String(w.subPG._id), teacherUserId: String(w.tOld._id), period: 6 });
    expect(ok.status).toBe(201);
    await Timetable.deleteOne({ _id: ok.body.data._id });
  });

  test('students: list and detail', async () => {
    expect(ids((await hodUG().get('/students?limit=100')).body.data)).toEqual([String(w.stuUG._id)]);
    expect(ids((await hodPG().get('/students?limit=100')).body.data)).toEqual([String(w.stuPG._id)]);
    expect((await hodUG().get(`/students/${w.stuPG._id}`)).status).toBe(404);
    expect((await hodUG().get(`/students?programId=${w.mcom._id}`)).body.data).toEqual([]);
    expect((await hodUG().get(`/attendance/summary?studentId=${w.stuPG._id}`)).status).toBe(404);
  });

  test('attendance registers', async () => {
    expect(ids((await hodUG().get('/attendance?limit=100')).body.data)).toEqual([String(w.attUG._id)]);
    expect(ids((await hodPG().get('/attendance?limit=100')).body.data)).toEqual([String(w.attPG._id)]);
    expect((await hodUG().get(`/attendance?slotId=${w.slotPG._id}`)).body.data).toEqual([]);
  });

  test('marks: list, detail and approval', async () => {
    expect(ids((await hodUG().get('/marks?limit=100')).body.data)).toEqual([String(w.marksUG._id)]);
    expect((await hodUG().get(`/marks/${w.marksPG._id}`)).status).toBe(404);
    const decide = await hodUG().post('/marks/decision', { ids: [String(w.marksPG._id)], approve: true });
    expect(decide.body.data.decided).toBe(0);
    expect((await Marks.findById(w.marksPG._id)).status).toBe('submitted');
    const own = await hodPG().post('/marks/decision', { ids: [String(w.marksPG._id)], approve: true });
    expect(own.body.data.decided).toBe(1);
  });

  test('teaching plans', async () => {
    expect(ids((await hodUG().get('/teaching-plans?limit=100')).body.data)).toEqual([String(w.planUG._id)]);
    expect((await hodUG().get(`/teaching-plans/${w.planPG._id}`)).status).toBe(404);
    expect((await hodPG().get(`/teaching-plans/${w.planPG._id}`)).status).toBe(200);
  });

  test('teachers, staff users and leaves follow the staff member\'s section', async () => {
    const teachers = (await hodUG().get('/admin/teachers?limit=100')).body.data.map((t) => String(t.userId?._id || t.userId));
    expect(teachers).toEqual(expect.arrayContaining([String(w.tUG._id), String(w.tOld._id), String(w.hodUG._id)]));
    expect(teachers).not.toContain(String(w.tPG._id));
    expect(teachers).not.toContain(String(w.hodPG._id));
    expect(teachers).not.toContain(String(w.tSci._id));
    const users = ids((await hodUG().get('/admin/users?limit=100')).body.data);
    expect(users).not.toContain(String(w.tPG._id));
    expect(users).toContain(String(w.tUG._id));
    expect(ids((await hodUG().get('/leaves?limit=100')).body.data)).toEqual([String(w.leaveUG._id)]);
    expect((await hodUG().post(`/leaves/${w.leavePG._id}/decision`, { approve: true })).status).toBe(404);
    expect((await Leave.findById(w.leavePG._id)).status).toBe('pending');
  });

  test('exam forms of the other section are excluded from lists and not found by id', async () => {
    const formPG = await ExamForm.create({
      examId: w.examPG._id, studentId: w.stuPG._id, status: 'approved',
      details: { enrollmentNumber: 'SEC002', fullName: 'stu.pg Name', semester: 1 },
      subjects: [{ subjectId: w.subPG._id, code: 'MC101', name: 'Managerial Economics', category: 'major' }],
    });
    expect((await hodUG().get(`/exams/${w.examPG._id}/forms`)).body.data).toEqual([]);
    expect((await hodUG().get('/exam-forms?limit=100')).body.data).toEqual([]);
    expect((await hodUG().get(`/exam-forms/${formPG._id}`)).status).toBe(404);
    expect(ids((await hodPG().get(`/exams/${w.examPG._id}/forms`)).body.data)).toEqual([String(formPG._id)]);
    expect((await hodPG().get(`/exam-forms/${formPG._id}`)).status).toBe(200);
  });

  test('department report counts only the section', async () => {
    const ug = (await hodUG().get('/reports/department')).body.data.rows[0];
    expect(ug).toMatchObject({ department: 'Commerce', programs: 1, activeStudents: 1, attendanceEntries: 1 });
    const pg = (await hodPG().get('/reports/department')).body.data.rows[0];
    expect(pg).toMatchObject({ department: 'Commerce', programs: 1, activeStudents: 1, attendanceEntries: 1 });
  });

  test('an All Sections HOD sees U.G. and P.G. of the own department, never another department', async () => {
    // The section is read from the database on each request: changing it takes effect at once.
    await User.updateOne({ _id: w.hodPG._id }, { academicSection: 'ALL' });
    try {
      expect(ids((await hodPG().get('/timetable/reference')).body.data.programs).sort()).toEqual([String(w.bcom._id), String(w.mcom._id)].sort());
      expect(ids((await hodPG().get('/students?limit=100')).body.data).sort()).toEqual([String(w.stuUG._id), String(w.stuPG._id)].sort());
      expect(ids((await hodPG().get('/timetable?limit=100')).body.data)).not.toContain(String(w.slotSci._id));
      expect(ids((await hodPG().get('/students?limit=100')).body.data)).not.toContain(String(w.stuSci._id));
      const report = (await hodPG().get('/reports/department')).body.data.rows[0];
      expect(report).toMatchObject({ programs: 2, activeStudents: 2 });
    } finally {
      await User.updateOne({ _id: w.hodPG._id }, { academicSection: 'PG' });
    }
  });
});

describe('only the HOD changes the timetable', () => {
  const slotBody = () => ({
    academicYearId: String(w.year._id), programId: String(w.bcom._id), semester: 1, division: 'A',
    subjectId: String(w.subUG._id), teacherUserId: String(w.tUG._id), dayOfWeek: 4, period: 7,
  });
  const refused = async () => {
    for (const res of [
      await superAdmin().get('/timetable/reference'),
      await superAdmin().post('/timetable', slotBody()),
      await superAdmin().patch(`/timetable/${w.slotUG._id}`, { room: 'SA-1' }),
      await superAdmin().patch(`/timetable/${w.slotUG._id}`, { isActive: false }),
    ]) expect(res.status).toBe(403);
    const slot = await Timetable.findById(w.slotUG._id);
    expect(slot.isActive).toBe(true);
    expect(slot.room).not.toBe('SA-1');
  };

  test('the Super Admin cannot create, change or remove lectures (no such rule in the permission matrix)', refused);

  test('... even if an older database still holds the old Super Admin timetable create/update rules', async () => {
    await Permission.insertMany([
      { roleKey: 'superAdmin', resource: 'timetable', action: 'create', scope: 'all' },
      { roleKey: 'superAdmin', resource: 'timetable', action: 'update', scope: 'all' },
    ]);
    clearPermissionCache();
    try {
      await refused();
    } finally {
      await Permission.deleteMany({ roleKey: 'superAdmin', resource: 'timetable', action: { $in: ['create', 'update'] } });
      clearPermissionCache();
    }
  });

  test('the Super Admin can still view every timetable', async () => {
    expect((await superAdmin().get('/timetable?limit=100')).status).toBe(200);
  });
});

describe('Super Admin manages the academic section of existing staff', () => {
  let his;
  beforeAll(async () => {
    // A department with one U.G. HOD, a U.G. and a P.G. class with one student each, and a teacher without lectures.
    const dept = await Department.create({ code: 'HIS', name: 'History' });
    const [ba, ma] = await Program.create([
      { name: 'B.A. History', code: 'BAHIS', departmentId: dept._id, level: 'Undergraduate' },
      { name: 'M.A. History', code: 'MAHIS', departmentId: dept._id, level: 'Post Graduate' },
    ]);
    const hash = await hashPassword(PASSWORD);
    const mkStaff = (key, role, academicSection) => User.create({
      fullName: `${key} Name`, email: `${key}@demo.example`, passwordHash: hash, role, departmentId: dept._id, academicSection, status: 'active', emailVerifiedAt: new Date(),
    });
    const hod = await mkStaff('hod.his', 'hod', 'UG');
    const teacher = await mkStaff('t.his', 'teacher', 'UG');
    const mkStudent = async (key, program, n) => {
      const user = await User.create({ fullName: `${key} Name`, email: `${key}@demo.example`, passwordHash: hash, role: 'student', status: 'active', emailVerifiedAt: new Date() });
      return Student.create({ userId: user._id, applicationId: new mongoose.Types.ObjectId(), programId: program._id, admissionYearId: w.year._id, enrollmentNumber: `HIS00${n}`, currentSemester: 1, division: 'A' });
    };
    his = {
      dept, hod, teacher, stuBA: await mkStudent('stu.ba', ba, 1), stuMA: await mkStudent('stu.ma', ma, 2),
      hodCookie: await login('hod.his@demo.example'), teacherCookie: await login('t.his@demo.example'),
    };
  });
  const setSection = (user, academicSection) => superAdmin().patch(`/admin/users/${user._id}`, { academicSection });
  const studentsOf = async (cookie) => ids((await as(cookie).get('/students?limit=100')).body.data).sort();

  test('the Super Admin sees the saved section in the user list; accounts without one come back without a value (shown as All Sections)', async () => {
    const list = (await superAdmin().get('/admin/users?limit=100')).body.data;
    expect(list.find((u) => String(u._id) === String(his.hod._id)).academicSection).toBe('UG');
    const legacy = await User.create({ fullName: 'Legacy Teacher', email: 'legacy@demo.example', passwordHash: 'x'.repeat(60), role: 'teacher', departmentId: his.dept._id, status: 'active' });
    const again = (await superAdmin().get('/admin/users?limit=100')).body.data;
    expect(again.find((u) => String(u._id) === String(legacy._id)).academicSection).toBeUndefined();
  });

  test('HOD: U.G. -> P.G. -> U.G. -> All Sections; saved, department unchanged, and enforced on the next request', async () => {
    expect(await studentsOf(his.hodCookie)).toEqual([String(his.stuBA._id)]);

    const toPG = await setSection(his.hod, 'PG');
    expect(toPG.status).toBe(200);
    expect(toPG.body.data.academicSection).toBe('PG');
    expect(await studentsOf(his.hodCookie)).toEqual([String(his.stuMA._id)]); // same session, new limits at once

    expect((await setSection(his.hod, 'UG')).status).toBe(200);
    expect(await studentsOf(his.hodCookie)).toEqual([String(his.stuBA._id)]);

    expect((await setSection(his.hod, 'ALL')).status).toBe(200);
    expect(await studentsOf(his.hodCookie)).toEqual([String(his.stuBA._id), String(his.stuMA._id)].sort());

    const saved = await User.findById(his.hod._id);
    expect(saved.academicSection).toBe('ALL');
    expect(String(saved.departmentId)).toBe(String(his.dept._id));
    expect((await as(his.hodCookie).get('/auth/me')).body.data.user.academicSection).toBe('ALL');
  });

  test('Teacher: U.G. -> P.G. -> All Sections, enforced at once', async () => {
    expect(await studentsOf(his.teacherCookie)).toEqual([String(his.stuBA._id)]);
    expect((await setSection(his.teacher, 'PG')).status).toBe(200);
    expect(await studentsOf(his.teacherCookie)).toEqual([String(his.stuMA._id)]);
    expect((await setSection(his.teacher, 'ALL')).status).toBe(200);
    expect(await studentsOf(his.teacherCookie)).toEqual([String(his.stuBA._id), String(his.stuMA._id)].sort());
    expect(String((await User.findById(his.teacher._id)).departmentId)).toBe(String(his.dept._id));
  });

  test('a section change that would strand active lectures is refused; timetable and attendance stay untouched', async () => {
    const before = { slots: await Timetable.countDocuments(), att: await Attendance.countDocuments(), slot: await Timetable.findById(w.slotUG._id).lean() };
    const res = await setSection(w.tUG, 'PG'); // t.ug teaches the U.G. B.Com. lecture
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('SECTION_HAS_LECTURES');
    expect((await User.findById(w.tUG._id)).academicSection).toBe('UG');
    expect(await Timetable.countDocuments()).toBe(before.slots);
    expect(await Attendance.countDocuments()).toBe(before.att);
    const slot = await Timetable.findById(w.slotUG._id).lean();
    expect(slot.isActive).toBe(true);
    expect(String(slot.teacherUserId)).toBe(String(w.tUG._id));
    // Widening to All Sections keeps every lecture valid, so it is allowed.
    expect((await setSection(w.tUG, 'ALL')).status).toBe(200);
    expect((await setSection(w.tUG, 'UG')).status).toBe(200);
  });

  test('two HODs of one department cannot end up covering the same section', async () => {
    const res = await setSection(w.hodPG, 'UG');
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('DEPARTMENT_HAS_HOD');
    expect((await User.findById(w.hodPG._id)).academicSection).toBe('PG');
  });

  test('a HOD, a Teacher or another admin cannot change any section, their own included', async () => {
    const hash = await hashPassword(PASSWORD);
    await User.create({ fullName: 'Web Admin', email: 'web.admin@demo.example', passwordHash: hash, role: 'websiteAdmin', status: 'active', emailVerifiedAt: new Date() });
    const web = as(await login('web.admin@demo.example'));
    expect((await as(his.hodCookie).patch(`/admin/users/${his.hod._id}`, { academicSection: 'UG' })).status).toBe(403);
    expect((await as(his.teacherCookie).patch(`/admin/users/${his.teacher._id}`, { academicSection: 'UG' })).status).toBe(403);
    expect((await as(his.hodCookie).patch(`/admin/users/${his.teacher._id}`, { academicSection: 'UG' })).status).toBe(404);
    expect((await web.patch(`/admin/users/${his.teacher._id}`, { academicSection: 'UG' })).status).toBe(404);
    expect((await User.findById(his.hod._id)).academicSection).toBe('ALL');
    expect((await User.findById(his.teacher._id)).academicSection).toBe('ALL');
  });

  test('only Teachers and HODs have a section; bad values are refused', async () => {
    expect((await superAdmin().patch(`/admin/users/${w.superAdmin._id}`, { academicSection: 'UG' })).status).toBe(400);
    expect((await setSection(his.teacher, 'Science')).status).toBe(400);
    expect((await setSection(his.teacher, null)).status).toBe(400);
  });
});

describe('other roles are not changed', () => {
  test('the Super Admin still sees every department and section', async () => {
    const slots = ids((await superAdmin().get('/timetable?limit=100')).body.data);
    expect(slots).toEqual(expect.arrayContaining([String(w.slotUG._id), String(w.slotPG._id), String(w.slotSci._id)]));
    const students = ids((await superAdmin().get('/students?limit=100')).body.data);
    expect(students).toEqual(expect.arrayContaining([String(w.stuUG._id), String(w.stuPG._id), String(w.stuSci._id)]));
  });

  test('a teacher still sees their own lectures, and only students of their section', async () => {
    expect(ids((await as(w.cookie['t.pg']).get('/timetable?limit=100')).body.data)).toEqual([String(w.slotPG._id)]);
    expect(ids((await as(w.cookie['t.ug']).get('/students?limit=100')).body.data)).toEqual([String(w.stuUG._id)]);
  });
});
