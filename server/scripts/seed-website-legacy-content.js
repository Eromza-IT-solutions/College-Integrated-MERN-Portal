// Imports the website content that already exists on the public college pages into the database,
// so the Website Admin screens (departments, courses, faculty, gallery, notices/events dashboard)
// show it and can edit it.
//
// What it adds (only what is missing — nothing is overwritten):
//   • 26 departments, 43 courses and 63 faculty profiles, grouped by Arts / Commerce / Science
//   • 111 department events that have a date (the 18 undated legacy events stay on the page as they are)
//   • 9 gallery entries (7 photos and 2 videos)
//
// The public pages keep their built-in content as a fallback, so nothing disappears if the import
// has not been run yet. Once it is run, the database version is shown.
//
// Safe to run again: items are looked up by their department code / title / slug first.
// Refused in production.
//
// Prerequisites: a Website Admin or Super Admin account must exist (it becomes the author).
// Run:  npm run seed:website-legacy            (writes)
//       npm run seed:website-legacy -- --dry-run  (reports only)
import { readFileSync } from 'fs';
import { pathToFileURL } from 'url';
import mongoose from 'mongoose';
import env from '../src/config/env.js';
import User from '../src/models/User.js';
import WebsiteContent from '../src/models/WebsiteContent.js';
import { slugify } from '../src/utils/slug.js';
import { USER_STATUS, WEBSITE_CONTENT_STATUS } from '../src/utils/constants.js';

const legacy = JSON.parse(readFileSync(new URL('./data/website-legacy-content.json', import.meta.url), 'utf8'));

const PUBLISHED_AT = new Date('2025-06-01T00:00:00.000Z');

// Only keep named details that have a value; the model stores them as short text.
const meta = (values) => Object.fromEntries(
  Object.entries(values)
    .filter(([, value]) => value !== undefined && value !== null && String(value).trim() !== '')
    .map(([key, value]) => [key, String(value)]),
);

const published = (authorUserId, extra) => ({
  status: WEBSITE_CONTENT_STATUS.PUBLISHED,
  isPublic: true,
  isPinned: false,
  publishedAt: PUBLISHED_AT,
  authorUserId,
  ...extra,
});

async function authorFor(authorUserId) {
  if (authorUserId) return authorUserId;
  const user = await User.findOne({
    role: { $in: ['websiteAdmin', 'superAdmin'] },
    status: USER_STATUS.ACTIVE,
  }).sort({ role: 1 });
  if (!user) {
    throw new Error('No active Website Admin or Super Admin account found. Create one first (npm run create-super-admin).');
  }
  return user._id;
}

/**
 * Find an existing item by its natural key, or add it. Returns "added" or "kept".
 * `dryRun` only checks and counts, it never writes.
 */
async function ensure(type, key, payload, dryRun) {
  const existing = await WebsiteContent.findOne({ type, ...key });
  if (existing) return { result: 'kept', doc: existing };
  if (dryRun) return { result: 'added', doc: null };
  return { result: 'added', doc: await WebsiteContent.createWithSlug(payload) };
}

export async function seedWebsiteLegacyContent({ authorUserId, dryRun = false } = {}) {
  if (env.nodeEnv === 'production') throw new Error('Refusing to import legacy website content when NODE_ENV=production');
  if (!dryRun) await WebsiteContent.init();

  const author = await authorFor(authorUserId);
  const stats = {
    departments: { added: 0, kept: 0 },
    courses: { added: 0, kept: 0 },
    faculty: { added: 0, kept: 0 },
    events: { added: 0, kept: 0 },
    gallery: { added: 0, kept: 0 },
  };
  const bump = (bucket, result) => { stats[bucket][result] += 1; };

  for (const [stream, group] of Object.entries(legacy.streams)) {
    for (const department of group.departments) {
      const departmentKey = {
        $or: [{ 'meta.legacyId': department.legacyId }, { slug: slugify(department.name) }],
      };
      const found = await ensure(
        'department',
        departmentKey,
        published(author, {
          type: 'department',
          title: department.name,
          summary: department.summary,
          body: department.profile,
          imageUrl: department.imageUrl || undefined,
          category: stream,
          meta: meta({ code: department.code, legacyId: department.legacyId, profile: department.profile }),
        }),
        dryRun,
      );
      bump('departments', found.result);
      // A dry run has no new id yet, so the children are matched by their
      // department name instead of the link field, and are only counted.
      const departmentRef = found.doc ? String(found.doc._id) : '';

      for (const [index, program] of department.programs.entries()) {
        const course = await ensure(
          'course',
          departmentRef
            ? { title: program.name, 'meta.departmentRef': departmentRef }
            : { title: program.name, category: department.name },
          published(author, {
            type: 'course',
            title: program.name,
            summary: program.note,
            category: department.name,
            meta: meta({
              code: `${department.code}-${index + 1}`,
              level: program.level,
              duration: program.duration,
              departmentRef,
            }),
          }),
          dryRun,
        );
        bump('courses', course.result);
      }

      for (const teacher of department.teachers) {
        const person = await ensure(
          'faculty',
          { title: teacher.name, category: department.name },
          published(author, {
            type: 'faculty',
            title: teacher.name,
            category: department.name,
            meta: meta({ qualification: teacher.education, experience: teacher.experience, departmentRef }),
          }),
          dryRun,
        );
        bump('faculty', person.result);
      }

      for (const [index, event] of department.events.entries()) {
        const item = await ensure(
          'event',
          { slug: `dept-${department.legacyId}-event-${index + 1}` },
          published(author, {
            type: 'event',
            slug: `dept-${department.legacyId}-event-${index + 1}`,
            title: event.name,
            summary: event.details.slice(0, 500),
            body: event.details,
            imageUrl: event.imageUrl || undefined,
            startsAt: new Date(event.date),
            venue: event.venue || undefined,
            category: department.name,
            meta: meta({
              incharge: event.incharge,
              departmentRef,
              legacyId: department.legacyId,
            }),
          }),
          dryRun,
        );
        bump('events', item.result);
      }
    }
  }

  for (const item of legacy.gallery) {
    const isVideo = item.type === 'video';
    const gallery = await ensure(
      'gallery',
      { slug: `gallery-${item.legacyId}` },
      published(author, {
        type: 'gallery',
        slug: `gallery-${item.legacyId}`,
        title: item.caption,
        summary: item.caption,
        imageUrl: item.src,
        images: [{ url: item.src, caption: item.caption }],
        category: isVideo ? 'Videos' : 'Campus Photos',
        meta: meta({
          mediaType: item.type,
          provider: item.provider,
          videoId: item.videoId,
        }),
      }),
      dryRun,
    );
    bump('gallery', gallery.result);
  }

  const totals = Object.fromEntries(
    Object.entries(stats).map(([type, counts]) => [type, counts.added + counts.kept]),
  );
  return { dryRun, stats, totals };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const dryRun = process.argv.includes('--dry-run');
  (async () => {
    await mongoose.connect(env.mongodbUri, { serverSelectionTimeoutMS: 10000 });
    try {
      const report = await seedWebsiteLegacyContent({ dryRun });
      console.log(dryRun ? 'Dry run only: nothing was written.' : 'Legacy website content import finished.');
      for (const [type, counts] of Object.entries(report.stats)) {
        console.log(`  ${type.padEnd(11)} ${counts.added} added, ${counts.kept} already there`);
      }
      console.log(`Total legacy items: ${Object.values(report.totals).reduce((a, b) => a + b, 0)}`);
    } finally {
      await mongoose.connection.close();
    }
  })().catch((err) => { console.error('Importing legacy website content failed:', err.message); process.exit(1); });
}
