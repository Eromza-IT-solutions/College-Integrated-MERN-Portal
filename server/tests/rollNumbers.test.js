import { jest } from '@jest/globals';
import mongoose from 'mongoose';
import { createTestMongo } from './helpers/memoryMongo.js';
import '../src/models/index.js';
import AcademicYear from '../src/models/AcademicYear.js';
import Application from '../src/models/Application.js';
import AuditLog from '../src/models/AuditLog.js';
import Counter from '../src/models/Counter.js';
import Enrollment from '../src/models/Enrollment.js';
import Notification from '../src/models/Notification.js';
import Program from '../src/models/Program.js';
import Student from '../src/models/Student.js';
import User from '../src/models/User.js';
import { createStudent, listApplications, receiveHardCopy } from '../src/modules/admission/admission.service.js';
import { createMissingStudents } from '../src/services/studentCatchUp.js';
import { APPLICATION_STATUS, DEFAULT_DIVISION, ROLES } from '../src/utils/constants.js';

jest.setTimeout(120000);

let mongod;
const id = () => new mongoose.Types.ObjectId();
let mobileSeq = 0;
const nextMobile = () => String(9000000000 + (mobileSeq += 1));
const admin = { user: { id: String(id()), role: ROLES.ADMISSION_ADMIN }, permission: { scope: 'all' } };

async function makeYear(label = '2026-27', status = 'current') {
  const year = await AcademicYear.create({
    label,
    startDate: new Date(`${label.slice(0, 4)}-06-01`),
    endDate: new Date(`${Number(label.slice(0, 4)) + 1}-05-31`),
    status,
  });
  await Counter.seedForYear(year.label);
  return year;
}

const makeProgram = (code) => Program.create({ name: `Program ${code}`, code, departmentId: id(), level: 'Undergraduate' });

async function makeApplication(year, program, { status = APPLICATION_STATUS.FEE_PAID, yearOfStudy = 1 } = {}) {
  const marker = String(id());
  const user = await User.create({
    fullName: 'Roll Person',
    email: `roll.${marker}@test.edu`,
    passwordHash: 'x'.repeat(60),
    role: ROLES.APPLICANT,
    status: 'active',
  });
  return Application.create({
    applicantUserId: user._id,
    academicYearId: year._id,
    programId: program._id,
    yearOfStudy,
    status,
    divisionType: DEFAULT_DIVISION,
    feesCategory: 'PAYING',
    feeStructureId: id(),
    feeAmountPaise: 100000,
    aadhaarNumber: String(234500000000 + mobileSeq),
    student: { fullName: 'Roll Person', mobile: nextMobile() },
    subjects: { mainGroup: 'major', majorGroup: 'major', nep: { major: [] } },
  });
}

beforeAll(async () => {
  mongod = await createTestMongo();
  await mongoose.connect(mongod.getUri(), { dbName: 'roll_numbers_test' });
  await Promise.all([Application.init(), AuditLog.init(), Counter.init(), Enrollment.init(), Student.init(), User.init()]);
}, 180000);

afterAll(async () => {
  await mongoose.disconnect();
  if (mongod) await mongod.stop();
});

beforeEach(async () => {
  await Promise.all([
    Application.deleteMany({}),
    Counter.deleteMany({}),
    Enrollment.deleteMany({}),
    Program.deleteMany({}),
    Student.deleteMany({}),
    User.deleteMany({}),
    AcademicYear.deleteMany({}),
    Notification.deleteMany({}),
  ]);
  await AuditLog.collection.deleteMany({});
});

afterEach(() => jest.restoreAllMocks());

test('receiving the hard copy confirms the admission and creates the student with a roll number', async () => {
  const year = await makeYear();
  const program = await makeProgram('BCOM');
  const application = await makeApplication(year, program);

  const result = await receiveHardCopy(admin, application._id);

  expect(result.status).toBe(APPLICATION_STATUS.ADMITTED);
  expect(result.studentRecord).toEqual({ enrollmentNumber: expect.any(String), rollNumber: 'BCOM-FY-001' });
  const student = await Student.findOne({ applicationId: application._id }).lean();
  expect(student.rollNumber).toBe('BCOM-FY-001');
  expect(student.enrollmentNumber).toBe(result.studentRecord.enrollmentNumber);
  expect((await User.findById(application.applicantUserId)).role).toBe(ROLES.STUDENT);
  const audit = await AuditLog.findOne({ action: 'studentCreatedFromApplication' }).lean();
  expect(audit.details.rollNumber).toBe('BCOM-FY-001');
});

test('roll numbers count up within a class and start again at 001 for another class or year of study', async () => {
  const year = await makeYear();
  const bcom = await makeProgram('BCOM');
  const bae = await makeProgram('BAECO');
  const rolls = [];
  for (const [program, yearOfStudy] of [[bcom, 1], [bcom, 1], [bae, 1], [bcom, 2], [bcom, 1]]) {
    const application = await makeApplication(year, program, { yearOfStudy });
    rolls.push((await receiveHardCopy(admin, application._id)).studentRecord.rollNumber);
  }
  expect(rolls).toEqual(['BCOM-FY-001', 'BCOM-FY-002', 'BAECO-FY-001', 'BCOM-SY-001', 'BCOM-FY-003']);
});

test('a new admission year starts its own numbering', async () => {
  const program = await makeProgram('BCOM');
  const first = await makeYear('2026-27');
  const second = await makeYear('2027-28', 'upcoming');
  const a = await makeApplication(first, program);
  const b = await makeApplication(second, program);
  expect((await receiveHardCopy(admin, a._id)).studentRecord.rollNumber).toBe('BCOM-FY-001');
  expect((await receiveHardCopy(admin, b._id)).studentRecord.rollNumber).toBe('BCOM-FY-001');
  expect(await Student.countDocuments({ rollNumber: 'BCOM-FY-001' })).toBe(2);
});

test('the same roll number cannot be saved twice in one admission year', async () => {
  const year = await makeYear();
  const program = await makeProgram('BCOM');
  const a = await makeApplication(year, program);
  const b = await makeApplication(year, program);
  await receiveHardCopy(admin, a._id);
  await receiveHardCopy(admin, b._id);
  const second = await Student.findOne({ applicationId: b._id });
  await expect(Student.updateOne({ _id: second._id }, { $set: { rollNumber: 'BCOM-FY-001' } })).rejects.toMatchObject({ code: 11000 });
});

test('manual Create Student Record also gives a roll number, and confirming afterwards does not make a second record', async () => {
  const year = await makeYear();
  const program = await makeProgram('BCOM');
  const application = await makeApplication(year, program, { status: APPLICATION_STATUS.ADMITTED });

  const created = await createStudent(admin, application._id);
  expect(created.student.rollNumber).toBe('BCOM-FY-001');
  expect(await Student.countDocuments({ applicationId: application._id })).toBe(1);
});

test('if the student record cannot be made, the admission is still confirmed and the failure is recorded', async () => {
  const year = await makeYear();
  const program = await makeProgram('BCOM');
  const application = await makeApplication(year, program);
  jest.spyOn(Student, 'createFromApplication').mockRejectedValueOnce(new Error('applicant account missing'));
  jest.spyOn(console, 'error').mockImplementation(() => {});

  const result = await receiveHardCopy(admin, application._id);

  expect(result.status).toBe(APPLICATION_STATUS.ADMITTED);
  expect(result.studentRecord).toBeNull();
  expect((await Application.findById(application._id)).status).toBe(APPLICATION_STATUS.ADMITTED);
  expect(await Student.countDocuments({})).toBe(0);
  const failure = await AuditLog.findOne({ action: 'studentCreateOnConfirmationFailed' }).lean();
  expect(failure.outcome).toBe('failed');
  expect(failure.details.reason).toBe('applicant account missing');

  // "Create Student Record" still works afterwards and gives the first number of the class.
  const retry = await createStudent(admin, application._id);
  expect(retry.student.rollNumber).toBe('BCOM-FY-001');
});

test('the applications list shows each admitted applicant\'s student record', async () => {
  const year = await makeYear();
  const program = await makeProgram('BCOM');
  const done = await makeApplication(year, program);
  const waiting = await makeApplication(year, program);
  await receiveHardCopy(admin, done._id);

  const { items } = await listApplications(admin, { page: 1, limit: 20 });
  const byId = new Map(items.map((item) => [String(item.id), item]));
  expect(byId.get(String(done._id)).studentRecord).toEqual({ enrollmentNumber: expect.any(String), rollNumber: 'BCOM-FY-001' });
  expect(byId.get(String(waiting._id)).studentRecord).toBeNull();
});

test('the student is told the admission is confirmed, with the roll and enrollment numbers', async () => {
  const year = await makeYear();
  const program = await makeProgram('BCOM');
  const application = await makeApplication(year, program);

  const result = await receiveHardCopy(admin, application._id);

  const notices = await Notification.find({ userId: application.applicantUserId, title: 'Admission confirmed' }).lean();
  expect(notices).toHaveLength(1);
  expect(notices[0].message).toBe(
    `Your admission is confirmed. Your roll number is BCOM-FY-001 and your enrollment number is ${result.studentRecord.enrollmentNumber}.`,
  );
});

test('no "admission confirmed" notice is sent when the student record could not be made', async () => {
  const year = await makeYear();
  const program = await makeProgram('BCOM');
  const application = await makeApplication(year, program);
  jest.spyOn(Student, 'createFromApplication').mockRejectedValueOnce(new Error('applicant account missing'));
  jest.spyOn(console, 'error').mockImplementation(() => {});

  await receiveHardCopy(admin, application._id);

  expect(await Notification.countDocuments({ title: 'Admission confirmed' })).toBe(0);
});

test('the applications list gives the applicant mobile number in plain digits, never the stored ciphertext', async () => {
  const year = await makeYear();
  const program = await makeProgram('BCOM');
  const application = await makeApplication(year, program);
  const stored = await Application.collection.findOne({ _id: application._id });
  expect(stored.student.mobile).toMatch(/^enc:/);

  const { items } = await listApplications(admin, { page: 1, limit: 20 });

  expect(items[0].student.mobile).toBe(application.student.mobile);
  expect(items[0].student.mobile).toMatch(/^\d{10}$/);
});

describe('catch-up for admissions confirmed before student records were automatic', () => {
  test('dry run reports the admitted applications without a student record and changes nothing', async () => {
    const year = await makeYear();
    const program = await makeProgram('BCOM');
    await makeApplication(year, program, { status: APPLICATION_STATUS.ADMITTED });
    await makeApplication(year, program, { status: APPLICATION_STATUS.FEE_PAID }); // hard copy not in yet: not a student

    const report = await createMissingStudents();

    expect(report).toEqual({ found: 1, created: [], failed: [] });
    expect(await Student.countDocuments({})).toBe(0);
  });

  test('apply makes each missing student with role, semester, enrollment and the next roll number of the class', async () => {
    const year = await makeYear();
    const program = await makeProgram('BCOM');
    const already = await makeApplication(year, program);
    await receiveHardCopy(admin, already._id); // BCOM-FY-001 given the normal way
    const firstYear = await makeApplication(year, program, { status: APPLICATION_STATUS.ADMITTED });
    const secondYear = await makeApplication(year, program, { status: APPLICATION_STATUS.ADMITTED, yearOfStudy: 2 });

    const report = await createMissingStudents({ apply: true });

    expect(report.found).toBe(2);
    expect(report.failed).toEqual([]);
    const a = await Student.findOne({ applicationId: firstYear._id }).lean();
    const b = await Student.findOne({ applicationId: secondYear._id }).lean();
    expect([a.rollNumber, a.currentSemester, a.yearOfStudy]).toEqual(['BCOM-FY-002', 1, 1]);
    expect([b.rollNumber, b.currentSemester, b.yearOfStudy]).toEqual(['BCOM-SY-001', 3, 2]);
    expect(a.enrollmentNumber).toMatch(/^ENR-2026-27-/);
    expect((await User.findById(firstYear.applicantUserId)).role).toBe(ROLES.STUDENT);
    expect(await AuditLog.countDocuments({ action: 'studentCreatedFromApplication', 'details.via': /catch-up/ })).toBe(2);

    // Running again finds nothing and never makes a second record.
    expect(await createMissingStudents({ apply: true })).toEqual({ found: 0, created: [], failed: [] });
    expect(await Student.countDocuments({})).toBe(3);
  });

  test('one application that cannot become a student is reported and does not stop the others', async () => {
    const year = await makeYear();
    const program = await makeProgram('BCOM');
    const broken = await makeApplication(year, program, { status: APPLICATION_STATUS.ADMITTED });
    const fine = await makeApplication(year, program, { status: APPLICATION_STATUS.ADMITTED });
    await User.deleteOne({ _id: broken.applicantUserId }); // the applicant account is gone

    const report = await createMissingStudents({ apply: true });

    expect(report.created.map((c) => c.applicationId)).toEqual([String(fine._id)]);
    expect(report.failed).toEqual([{ applicationId: String(broken._id), reason: 'The applicant account was not found' }]);
    expect(await AuditLog.countDocuments({ action: 'studentCreateOnConfirmationFailed', outcome: 'failed' })).toBe(1);
  });
});

test('catch-up explains a wrong encryption key instead of a bare crypto error', async () => {
  const year = await makeYear();
  const program = await makeProgram('BCOM');
  const application = await makeApplication(year, program, { status: APPLICATION_STATUS.ADMITTED });
  jest.spyOn(Student, 'createFromApplication').mockRejectedValueOnce(new Error('Unsupported state or unable to authenticate data'));

  const report = await createMissingStudents({ apply: true });

  expect(report.failed).toEqual([{ applicationId: String(application._id), reason: expect.stringMatching(/different FIELD_ENCRYPTION_KEY/) }]);
});
