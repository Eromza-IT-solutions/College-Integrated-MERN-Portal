// Adds department profile records directly to the website content collection
// (WebsiteContent), without going through the Website Admin screens.
//
// Use it to load college data you already have (a new department, its faculty and
// its programmes) into the same store the public pages read. Because it writes the
// same documents the admin screens write, the records also appear in
// Website Admin -> Departments & Courses / Faculty Profiles and can be edited there.
//
// What it creates for each department in the input file:
//   • one "department" item (title, tagline/summary, profile, cover image, stream)
//   • one "faculty" item per person, linked by meta.departmentRef
//   • one "course" item per programme, linked by meta.departmentRef
//
// Safety:
//   • Refused when NODE_ENV=production.
//   • Dry run by default; nothing is written unless you pass --apply.
//   • Add-only and idempotent: an existing department/faculty/course is kept, never overwritten.
//   • Prints the target database host so you can confirm you are on scratch data.
//
// Input: a JSON file shaped like scripts/data/departments-to-insert.example.json.
//
// Run (from the server folder):
//   node scripts/add-department-direct.js --file scripts/data/my-departments.json --dry-run
//   node scripts/add-department-direct.js --file scripts/data/my-departments.json --apply
//
// Optional: --author <userId> picks the account recorded as the author. Without it,
// the first active Website Admin (or Super Admin) is used.
import { readFileSync } from 'fs';
import { pathToFileURL } from 'url';
import mongoose from 'mongoose';
import env from '../src/config/env.js';
import User from '../src/models/User.js';
import WebsiteContent from '../src/models/WebsiteContent.js';
import { slugify } from '../src/utils/slug.js';
import { USER_STATUS, WEBSITE_CONTENT_STATUS, WEBSITE_LIMITS } from '../src/utils/constants.js';

const STREAMS = ['Arts', 'Commerce', 'Science'];
const PUBLISHED_AT = new Date();

const cleanString = (value, max) => {
  const text = String(value ?? '').trim();
  return max ? text.slice(0, max) : text;
};

// meta values must be strings, and empty values are left out (the model validates them).
const buildMeta = (values) => Object.fromEntries(
  Object.entries(values)
    .filter(([, value]) => value !== undefined && value !== null && String(value).trim() !== '')
    .map(([key, value]) => [key, String(value)]),
);

const normaliseStream = (value) => {
  const match = STREAMS.find((stream) => stream.toLowerCase() === String(value ?? '').trim().toLowerCase());
  if (!match) throw new Error(`stream must be one of ${STREAMS.join(', ')} (got "${value ?? ''}")`);
  return match;
};

const published = (authorUserId, extra) => ({
  status: WEBSITE_CONTENT_STATUS.PUBLISHED,
  isPublic: true,
  isPinned: false,
  publishedAt: PUBLISHED_AT,
  authorUserId,
  ...extra,
});

/** Validate and normalise one department entry from the input file. */
function validateDepartment(raw, index) {
  const where = `departments[${index}]`;
  const title = cleanString(raw?.title, WEBSITE_LIMITS.titleMax);
  if (!title) throw new Error(`${where}.title is required`);
  const stream = normaliseStream(raw?.stream);
  const profile = cleanString(raw?.profile, WEBSITE_LIMITS.bodyMax);
  const status = raw?.status === WEBSITE_CONTENT_STATUS.DRAFT
    ? WEBSITE_CONTENT_STATUS.DRAFT
    : WEBSITE_CONTENT_STATUS.PUBLISHED;

  const faculty = (raw?.faculty ?? []).map((person, personIndex) => {
    const name = cleanString(person?.name, WEBSITE_LIMITS.titleMax);
    if (!name) throw new Error(`${where}.faculty[${personIndex}].name is required`);
    return {
      name,
      designation: cleanString(person?.designation, 120),
      qualification: cleanString(person?.qualification, 300),
      specialization: cleanString(person?.specialization, 300),
      experience: cleanString(person?.experience, 120),
      email: cleanString(person?.email, 200),
      phone: cleanString(person?.phone, 40),
    };
  });

  const courses = (raw?.courses ?? []).map((course, courseIndex) => {
    const name = cleanString(course?.name, WEBSITE_LIMITS.titleMax);
    if (!name) throw new Error(`${where}.courses[${courseIndex}].name is required`);
    return {
      name,
      code: cleanString(course?.code, 40),
      level: cleanString(course?.level, 80) || 'Undergraduate',
      duration: cleanString(course?.duration, 80),
      summary: cleanString(course?.summary, WEBSITE_LIMITS.summaryMax),
    };
  });

  return {
    title,
    stream,
    summary: cleanString(raw?.summary, WEBSITE_LIMITS.summaryMax),
    profile,
    code: cleanString(raw?.code, 40),
    legacyId: cleanString(raw?.legacyId, 40),
    imageUrl: cleanString(raw?.imageUrl, 500),
    status,
    faculty,
    courses,
  };
}

async function authorFor(authorUserId) {
  if (authorUserId) {
    if (!mongoose.isValidObjectId(authorUserId)) throw new Error('--author must be a MongoDB user id');
    const chosen = await User.findById(authorUserId).lean();
    if (!chosen) throw new Error('No user found for --author');
    return chosen;
  }
  const user = await User.findOne({
    role: { $in: ['websiteAdmin', 'superAdmin'] },
    status: USER_STATUS.ACTIVE,
  }).sort({ role: 1 }).lean();
  if (!user) {
    throw new Error('No active Website Admin or Super Admin account found. Create one first, or pass --author <userId>.');
  }
  return user;
}

/** Find an existing item by its natural key, or add it. Returns "added" or "kept". */
async function ensure(type, key, payload, dryRun) {
  const existing = await WebsiteContent.findOne({ type, ...key });
  if (existing) return { result: 'kept', doc: existing };
  if (dryRun) return { result: 'added', doc: null };
  return { result: 'added', doc: await WebsiteContent.createWithSlug(payload) };
}

/**
 * Add the departments in `payload.departments`. Returns per-type added/kept counts.
 * `dryRun` only checks and counts, it never writes.
 */
export async function addDepartmentRecords({ payload, authorUserId, dryRun = true } = {}) {
  if (env.nodeEnv === 'production') {
    throw new Error('Refusing to write website content when NODE_ENV=production');
  }
  if (!dryRun) await WebsiteContent.init();

  const departments = payload?.departments;
  if (!Array.isArray(departments) || departments.length === 0) {
    throw new Error('The input file must contain a non-empty "departments" array');
  }

  const author = await authorFor(authorUserId);
  const stats = {
    departments: { added: 0, kept: 0 },
    faculty: { added: 0, kept: 0 },
    courses: { added: 0, kept: 0 },
  };
  const bump = (bucket, result) => { stats[bucket][result] += 1; };

  for (const [index, raw] of departments.entries()) {
    const department = validateDepartment(raw, index);

    // Match an existing department by legacy id, web address or title so a re-run
    // (or a department the legacy import already brought in) is never duplicated.
    const match = [{ slug: slugify(department.title) }, { title: department.title }];
    if (department.legacyId) match.unshift({ 'meta.legacyId': department.legacyId });
    const found = await ensure(
      'department',
      { $or: match },
      published(author._id, {
        type: 'department',
        title: department.title,
        summary: department.summary || undefined,
        body: department.profile || undefined,
        imageUrl: department.imageUrl || undefined,
        category: department.stream,
        status: department.status,
        meta: buildMeta({
          code: department.code,
          profile: department.profile,
          legacyId: department.legacyId,
        }),
      }),
      dryRun,
    );
    bump('departments', found.result);

    // A dry run has no new id, so children are matched by the department name instead.
    const departmentRef = found.doc ? String(found.doc._id) : '';

    for (const person of department.faculty) {
      const key = departmentRef
        ? { title: person.name, $or: [{ 'meta.departmentRef': departmentRef }, { category: department.title }] }
        : { title: person.name, category: department.title };
      const created = await ensure(
        'faculty',
        key,
        published(author._id, {
          type: 'faculty',
          title: person.name,
          category: department.title,
          status: department.status,
          meta: buildMeta({
            departmentRef,
            designation: person.designation,
            qualification: person.qualification,
            specialization: person.specialization,
            experience: person.experience,
            email: person.email,
            phone: person.phone,
          }),
        }),
        dryRun,
      );
      bump('faculty', created.result);
    }

    for (const course of department.courses) {
      const key = departmentRef
        ? { title: course.name, $or: [{ 'meta.departmentRef': departmentRef }, { category: department.title }] }
        : { title: course.name, category: department.title };
      const created = await ensure(
        'course',
        key,
        published(author._id, {
          type: 'course',
          title: course.name,
          summary: course.summary || undefined,
          category: department.title,
          status: department.status,
          meta: buildMeta({
            departmentRef,
            code: course.code,
            level: course.level,
            duration: course.duration,
          }),
        }),
        dryRun,
      );
      bump('courses', created.result);
    }
  }

  return { dryRun, stats };
}

function argValue(name) {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

// Print the host/database but never credentials.
function redact(uri) {
  return String(uri).replace(/\/\/([^@/]+)@/, '//***@').split('?')[0];
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const dryRun = !process.argv.includes('--apply');
  const file = argValue('--file');
  if (!file) {
    console.error('Usage: node scripts/add-department-direct.js --file <path> [--apply] [--author <userId>]');
    console.error('Without --apply it only reports what would be added (dry run).');
    process.exit(1);
  }

  let payload;
  try {
    payload = JSON.parse(readFileSync(file, 'utf8'));
  } catch (err) {
    console.error(`Could not read ${file}: ${err.message}`);
    process.exit(1);
  }

  (async () => {
    await mongoose.connect(env.mongodbUri, { serverSelectionTimeoutMS: 10000 });
    try {
      const report = await addDepartmentRecords({ payload, authorUserId: argValue('--author'), dryRun });
      console.log(dryRun ? 'DRY RUN - nothing was written.' : 'Import finished.');
      console.log(`Target database: ${redact(env.mongodbUri)}`);
      for (const [type, counts] of Object.entries(report.stats)) {
        console.log(`  ${type.padEnd(11)} ${counts.added} added, ${counts.kept} already there`);
      }
      if (dryRun) console.log('Re-run with --apply to write these records.');
    } finally {
      await mongoose.connection.close();
    }
  })().catch((err) => {
    console.error('Adding department records failed:', err.message);
    process.exit(1);
  });
}
