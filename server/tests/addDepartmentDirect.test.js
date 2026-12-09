// The direct department importer (scripts/add-department-direct.js).
import { jest } from '@jest/globals';
import mongoose from 'mongoose';
import { createTestMongo } from './helpers/memoryMongo.js';
import User from '../src/models/User.js';
import WebsiteContent from '../src/models/WebsiteContent.js';
import { addDepartmentRecords } from '../scripts/add-department-direct.js';

let mongod;
let author;

const payload = {
  departments: [
    {
      title: 'Department of Data Science',
      stream: 'Science',
      code: 'DSC',
      summary: 'Applied data science.',
      profile: 'Full profile paragraph.',
      faculty: [
        { name: 'Dr. Example Faculty', designation: 'Assistant Professor', qualification: 'M.Sc., Ph.D.' },
      ],
      courses: [
        { name: 'B.Sc. Data Science', level: 'Undergraduate', duration: '3 Years', code: 'DSC-1' },
        { name: 'M.Sc. Data Science', level: 'Postgraduate', duration: '2 Years', code: 'DSC-2' },
      ],
    },
  ],
};

beforeAll(async () => {
  mongod = await createTestMongo();
  await mongoose.connect(mongod.getUri());
  await Promise.all([User.init(), WebsiteContent.init()]);
}, 120000);

afterAll(async () => {
  await mongoose.disconnect();
  await mongod.stop();
});

beforeEach(async () => {
  jest.restoreAllMocks();
  await Promise.all([WebsiteContent.deleteMany({}), User.deleteMany({})]);
  author = await User.create({
    fullName: 'Website Admin',
    email: 'website.admin@test.example',
    passwordHash: 'not-used-in-this-test',
    role: 'websiteAdmin',
    status: 'active',
  });
});

test('dry run reports the records without writing, then apply writes them and a re-run keeps them', async () => {
  const preview = await addDepartmentRecords({ payload, authorUserId: author._id, dryRun: true });
  expect(preview.dryRun).toBe(true);
  expect(preview.stats).toEqual({
    departments: { added: 1, kept: 0 },
    faculty: { added: 1, kept: 0 },
    courses: { added: 2, kept: 0 },
  });
  expect(await WebsiteContent.countDocuments()).toBe(0);

  const first = await addDepartmentRecords({ payload, authorUserId: author._id, dryRun: false });
  expect(first.dryRun).toBe(false);
  expect(first.stats).toEqual({
    departments: { added: 1, kept: 0 },
    faculty: { added: 1, kept: 0 },
    courses: { added: 2, kept: 0 },
  });

  const second = await addDepartmentRecords({ payload, authorUserId: author._id, dryRun: false });
  expect(second.stats).toEqual({
    departments: { added: 0, kept: 1 },
    faculty: { added: 0, kept: 1 },
    courses: { added: 0, kept: 2 },
  });

  // Everything is published, public, authored and therefore visible now.
  expect(await WebsiteContent.countDocuments()).toBe(4);
  expect(await WebsiteContent.countDocuments(WebsiteContent.visibleFilter({}))).toBe(4);
  expect(await WebsiteContent.countDocuments({ authorUserId: author._id })).toBe(4);
}, 120000);

test('faculty and courses point at their department and carry the stream', async () => {
  await addDepartmentRecords({ payload, authorUserId: author._id, dryRun: false });

  const department = await WebsiteContent.findOne({ type: 'department' }).lean();
  expect(department.category).toBe('Science');
  expect(department.body).toBe('Full profile paragraph.');
  expect(department.meta.profile).toBe('Full profile paragraph.');
  expect(department.meta.code).toBe('DSC');

  const children = await WebsiteContent.find({ type: { $in: ['faculty', 'course'] } }).lean();
  expect(children).toHaveLength(3);
  for (const child of children) {
    expect(child.category).toBe('Department of Data Science');
    expect(child.meta.departmentRef).toBe(String(department._id));
  }

  const pg = children.find((item) => item.title === 'M.Sc. Data Science');
  expect(pg.meta.level).toBe('Postgraduate');
}, 120000);

test('an unknown stream is rejected before anything is written', async () => {
  const bad = { departments: [{ title: 'Department of Somewhere', stream: 'Law' }] };
  await expect(addDepartmentRecords({ payload: bad, authorUserId: author._id }))
    .rejects.toThrow(/stream must be one of/);
  expect(await WebsiteContent.countDocuments()).toBe(0);
}, 120000);
