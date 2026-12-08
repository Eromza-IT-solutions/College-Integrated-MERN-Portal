// The one-time import of the existing public pages into website content.
import { jest } from '@jest/globals';
import mongoose from 'mongoose';
import { createTestMongo } from './helpers/memoryMongo.js';
import User from '../src/models/User.js';
import WebsiteContent from '../src/models/WebsiteContent.js';
import { seedWebsiteLegacyContent } from '../scripts/seed-website-legacy-content.js';

let mongod;
let author;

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

const EXPECTED = {
  departments: 26,
  courses: 43,
  faculty: 63,
  events: 111,
  gallery: 9,
};

test('imports the legacy departments, courses, faculty, events and gallery, and is safe to run again', async () => {
  const preview = await seedWebsiteLegacyContent({ authorUserId: author._id, dryRun: true });
  expect(preview.dryRun).toBe(true);
  for (const [type, count] of Object.entries(EXPECTED)) {
    expect(preview.stats[type]).toMatchObject({ added: count, kept: 0 });
  }
  expect(await WebsiteContent.countDocuments()).toBe(0);

  const first = await seedWebsiteLegacyContent({ authorUserId: author._id });
  expect(first.dryRun).toBe(false);
  for (const [type, count] of Object.entries(EXPECTED)) {
    expect(first.stats[type]).toMatchObject({ added: count, kept: 0 });
  }

  const second = await seedWebsiteLegacyContent({ authorUserId: author._id });
  for (const type of Object.keys(EXPECTED)) {
    expect(second.stats[type]).toMatchObject({ added: 0, kept: EXPECTED[type] });
  }

  // Everything imported is published, public, authored and therefore visible on the site now.
  const total = Object.values(EXPECTED).reduce((a, b) => a + b, 0);
  expect(await WebsiteContent.countDocuments()).toBe(total);
  expect(await WebsiteContent.countDocuments(WebsiteContent.visibleFilter({}))).toBe(total);
  expect(await WebsiteContent.countDocuments({ authorUserId: author._id })).toBe(total);
}, 120000);

test('the imported courses and events point at their department', async () => {
  await seedWebsiteLegacyContent({ authorUserId: author._id });

  const departments = await WebsiteContent.find({ type: 'department' }).lean();
  const ids = new Set(departments.map((d) => String(d._id)));
  expect(new Set(departments.map((d) => d.category))).toEqual(new Set(['Arts', 'Commerce', 'Science']));

  const links = await WebsiteContent.find({ type: { $in: ['course', 'event'] } }).lean();
  expect(links.length).toBe(EXPECTED.courses + EXPECTED.events);
  for (const item of links) {
    expect(ids.has(item.meta.departmentRef)).toBe(true);
  }

  const video = await WebsiteContent.findOne({ type: 'gallery', 'meta.mediaType': 'video' }).lean();
  expect(video).toBeTruthy();
  expect(video.meta.provider).toBeTruthy();
  expect(video.meta.videoId).toBeTruthy();
}, 120000);
