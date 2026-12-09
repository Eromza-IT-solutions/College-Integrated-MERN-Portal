import { jest } from '@jest/globals';
import request from 'supertest';
import mongoose from 'mongoose';
import { createTestMongo } from './helpers/memoryMongo.js';
import User from '../src/models/User.js';
import Teacher from '../src/models/Teacher.js';
import AcademicYear from '../src/models/AcademicYear.js';
import AuditLog from '../src/models/AuditLog.js';
import WebsiteContent from '../src/models/WebsiteContent.js';
import { prepareDatabase, appFor, buildWorld } from './helpers/academicsWorld.js';

jest.setTimeout(60000);

let mongod;
let w;
const as = (user) => appFor(user);
const superAdmin = () => as({ id: w.superAdmin._id, role: 'superAdmin' });
const examAdmin = () => as({ id: w.examAdmin._id, role: 'examAdmin' });

beforeAll(async () => {
  mongod = await createTestMongo();
  await mongoose.connect(mongod.getUri(), { dbName: 'management_test' });
  await prepareDatabase();
  w = await buildWorld();
}, 180000);

afterAll(async () => {
  await mongoose.disconnect();
  if (mongod) await mongod.stop();
});

describe('Super Admin management routes', () => {
  let departmentId;
  let programId;
  let subjectId;
  let feeId;

  test('permissions are enforced and a department can be created', async () => {
    expect((await request(examAdmin()).get('/admin/programs')).status).toBe(403);
    expect((await request(superAdmin()).get('/admin/programs')).status).toBe(200);

    const created = await request(superAdmin()).post('/admin/departments').send({ code: 'phy', name: 'Physics', stream: 'Science' });
    expect(created.status).toBe(201);
    expect(created.body.data.code).toBe('PHY');
    expect(created.body.data.stream).toBe('Science');
    departmentId = created.body.data._id;

    // The portals and the public website are two stores; creating a department
    // also publishes its website profile so it appears on the Science page.
    const profile = await WebsiteContent.findOne({ type: 'department', 'meta.academicDepartmentId': String(departmentId) });
    expect(profile).toBeTruthy();
    expect(profile.title).toBe('Physics');
    expect(profile.category).toBe('Science');
    expect(profile.status).toBe('published');
  });

  test('a program, subject and fee structure can be created', async () => {
    const program = await request(superAdmin()).post('/admin/programs').send({
      name: 'F.Y.B.Sc. Physics', code: 'FYPH', departmentId, level: 'Undergraduate',
    });
    expect(program.status).toBe(201);
    expect(program.body.data.durationYears).toBe(3);
    programId = program.body.data._id;

    expect((await request(superAdmin()).post('/admin/programs').send({
      name: 'Another Physics', code: 'FYPH', departmentId, level: 'Undergraduate',
    })).status).toBe(409);

    const subject = await request(superAdmin()).post('/admin/subjects').send({
      code: 'PH101', name: 'Mechanics', programId, semester: 1, category: 'major',
    });
    expect(subject.status).toBe(201);
    subjectId = subject.body.data._id;

    const fee = await request(superAdmin()).post('/admin/fee-structures').send({
      purpose: 'admission',
      academicYearId: String(w.year._id),
      programId,
      yearOfStudy: 1,
      feesCategory: 'PAYING',
      heads: [{ key: 'tuitionFee', label: 'Tuition Fee', amountPaise: 500000 }],
    });
    expect(fee.status).toBe(201);
    expect(fee.body.data.amountPaise).toBe(500000);
    feeId = fee.body.data._id;
  });

  test('updates and deactivation work, and an in-use department is protected', async () => {
    const updated = await request(superAdmin()).patch(`/admin/subjects/${subjectId}`).send({ name: 'Classical Mechanics' });
    expect(updated.status).toBe(200);
    expect(updated.body.data.name).toBe('Classical Mechanics');

    // Changing the stream moves the department to the other public page.
    expect((await request(superAdmin()).patch(`/admin/departments/${departmentId}`).send({ stream: 'Arts' })).status).toBe(200);
    expect((await WebsiteContent.findOne({ type: 'department', 'meta.academicDepartmentId': String(departmentId) })).category).toBe('Arts');

    const deactivated = await request(superAdmin()).delete(`/admin/fee-structures/${feeId}`);
    expect(deactivated.status).toBe(200);
    expect(deactivated.body.data.isActive).toBe(false);

    expect((await request(superAdmin()).delete(`/admin/departments/${w.deptA._id}`)).status).toBe(409);
  });

  test('academic year creation makes the new current year the only current one', async () => {
    const created = await request(superAdmin()).post('/admin/academic-years').send({
      label: '2027-28', startDate: '2027-06-01', endDate: '2028-05-31', status: 'current',
    });
    expect(created.status).toBe(201);
    expect(created.body.data.isCurrent).toBe(true);
    expect((await AcademicYear.findById(w.year._id)).status).toBe('closed');
    expect(await AcademicYear.countDocuments({ status: 'current' })).toBe(1);
  });

  test('staff users and teachers are created with a forced password change', async () => {
    const user = await request(superAdmin()).post('/admin/users').send({
      fullName: 'Website Person', email: 'web@test.edu', password: 'Correct-Horse-Battery-9', role: 'websiteAdmin',
    });
    expect(user.status).toBe(201);
    const saved = await User.findById(user.body.data._id);
    expect(saved.mustChangePassword).toBe(true);
    expect(saved.emailVerifiedAt).toBeInstanceOf(Date);

    // Teacher and HOD accounts come only from staff registration: direct creation is refused, even by a Super Admin.
    const teacher = await request(superAdmin()).post('/admin/teachers').send({
      fullName: 'Physics Teacher', email: 'physics@test.edu', password: 'Correct-Horse-Battery-9',
      role: 'teacher', departmentId, employeeNumber: 'EMP-100', designation: 'Assistant Professor',
    });
    expect(teacher.status).toBe(403);
    expect(teacher.body.error.code).toBe('STAFF_CREATION_DISABLED');
    expect(await User.countDocuments({ email: 'physics@test.edu' })).toBe(0);
    for (const role of ['teacher', 'hod']) {
      expect((await request(superAdmin()).post('/admin/users').send({ fullName: 'Sneaky', email: `${role}@test.edu`, password: 'Correct-Horse-Battery-9', role })).status).toBe(400);
    }
  });

  test('a Super Admin cannot change their own role or deactivate the last Super Admin', async () => {
    expect((await request(superAdmin()).patch(`/admin/users/${w.superAdmin._id}`).send({ role: 'examAdmin' })).status).toBe(400);
    expect((await request(superAdmin()).delete(`/admin/users/${w.superAdmin._id}`)).status).toBe(400);
    expect(await User.countDocuments({ role: 'superAdmin', status: 'active' })).toBe(1);
    expect(await AuditLog.countDocuments({ action: 'departmentCreated' })).toBe(1);
  });

  test('bad ids and unknown references are refused', async () => {
    expect((await request(superAdmin()).patch('/admin/programs/not-an-id').send({ name: 'X' })).status).toBe(400);
    expect((await request(superAdmin()).post('/admin/subjects').send({
      code: 'X1', name: 'Missing program', programId: new mongoose.Types.ObjectId().toString(), semester: 1, category: 'major',
    })).status).toBe(400);
  });
});

describe('department-scoped staff management', () => {
  const hodA = () => as({ id: w.hodA._id, role: 'hod', departmentId: w.deptA._id });
  const hodB = () => as({ id: w.hodB._id, role: 'hod', departmentId: w.deptB._id });
  const teacher1 = () => as({ id: w.teacher1._id, role: 'teacher', departmentId: w.deptA._id });
  let teacher1Id;
  let teacher2Id;

  beforeAll(async () => {
    const [t1, t2] = await Teacher.create([
      { userId: w.teacher1._id, employeeNumber: 'EMP-T1', departmentId: w.deptA._id, designation: 'Assistant Professor' },
      { userId: w.teacher2._id, employeeNumber: 'EMP-T2', departmentId: w.deptA._id, designation: 'Assistant Professor' },
      { userId: w.hodA._id, employeeNumber: 'EMP-HA', departmentId: w.deptA._id, designation: 'Head' },
    ]);
    teacher1Id = t1._id;
    teacher2Id = t2._id;
  });

  test('a HOD sees only own department users and cannot update another user', async () => {
    const res = await request(hodA()).get('/admin/users');
    expect(res.status).toBe(200);
    expect(res.body.meta.total).toBe(3);
    expect(res.body.data.map((u) => u.email)).toContain('teacher1@test.edu');
    expect(res.body.data.map((u) => u.email)).not.toContain('superadmin@test.edu');

    expect((await request(hodA()).patch(`/admin/users/${w.teacher1._id}`).send({ fullName: 'Changed' })).status).toBe(404);
    expect((await request(hodA()).patch(`/admin/users/${w.hodA._id}`).send({ fullName: 'HOD A New' })).status).toBe(200);
    expect((await request(hodA()).patch(`/admin/users/${w.hodA._id}`).send({ role: 'superAdmin' })).status).toBe(400);
  });

  test('teacher profiles are department-scoped and self-updates are field-limited', async () => {
    expect((await request(hodA()).get('/admin/teachers')).body.meta.total).toBe(3);
    expect((await request(hodB()).get('/admin/teachers')).body.meta.total).toBe(0);
    expect((await request(teacher1()).get('/admin/teachers')).body.meta.total).toBe(1);

    expect((await request(teacher1()).patch(`/admin/teachers/${teacher1Id}`).send({ phone: '1234567890' })).status).toBe(200);
    expect((await request(teacher1()).patch(`/admin/teachers/${teacher1Id}`).send({ departmentId: String(w.deptB._id) })).status).toBe(403);
    expect((await request(teacher1()).patch(`/admin/teachers/${teacher2Id}`).send({ phone: '1234567890' })).status).toBe(404);
  });

  test('nobody can move a teacher to another department or change their role, not even a Super Admin', async () => {
    const moved = await request(superAdmin()).patch(`/admin/teachers/${teacher1Id}`).send({ departmentId: String(w.deptB._id) });
    expect(moved.status).toBe(403);
    expect((await request(superAdmin()).patch(`/admin/teachers/${teacher1Id}`).send({ role: 'hod' })).status).toBe(403);
    expect(String((await User.findById(w.teacher1._id)).departmentId)).toBe(String(w.deptA._id));
    expect(String((await Teacher.findById(teacher1Id)).departmentId)).toBe(String(w.deptA._id));
    // Other profile details can still be corrected by the Super Admin.
    expect((await request(superAdmin()).patch(`/admin/teachers/${teacher1Id}`).send({ designation: 'Associate Professor' })).status).toBe(200);
  });
});
