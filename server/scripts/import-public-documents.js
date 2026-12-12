// Imports public PDFs that used to live as hard-coded arrays on the website into the
// Section PDF Library (WebsiteContent type "document"). The first dataset is the
// Syllabus grid: both year sets, every faculty/programme/year cell.
//
//   • Dry run by default. Nothing is written unless you pass --apply.
//   • Refused when NODE_ENV=production.
//   • Add-only by default; pass --update to refresh an existing document.
//   • Idempotent: documents are matched by their deterministic slug.
//
// Run:
//   npm run import:public-documents                 (dry run, reports only)
//   npm run import:public-documents -- --apply      (insert missing documents)
//   npm run import:public-documents -- --apply --update
//
// Take a verified database backup before using --apply on real data.
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import mongoose from 'mongoose';
import env from '../src/config/env.js';
import WebsiteContent from '../src/models/WebsiteContent.js';
import User from '../src/models/User.js';
import { ROLES, USER_STATUS, WEBSITE_CONTENT_STATUS } from '../src/utils/constants.js';

const readJson = (name) => JSON.parse(readFileSync(new URL(`./data/${name}`, import.meta.url), 'utf8'));
const syllabus = readJson('syllabus-documents.json');

const YEAR_LABEL = { fy: 'First Year', sy: 'Second Year', ty: 'Third Year' };

const targetDescription = () => {
  try {
    const url = new URL(env.mongodbUri);
    return `${url.host}/${url.pathname.replace(/^\//, '') || '?'}`;
  } catch {
    return '(unreadable connection string)';
  }
};

const documentTitle = (doc) => {
  const year = YEAR_LABEL[doc.year] || doc.year || '';
  if (!doc.label || doc.label === 'Download') return `${doc.programme}${year ? ` — ${year}` : ''}`;
  return `${doc.programme} — ${doc.label}`;
};

async function findAuthor() {
  return User.findOne({
    role: { $in: [ROLES.SUPER_ADMIN, ROLES.WEBSITE_ADMIN] },
    status: USER_STATUS.ACTIVE,
  }).sort({ role: 1 }).select('_id').lean();
}

export async function importPublicDocuments({ dryRun = true, update = false } = {}) {
  if (env.nodeEnv === 'production') throw new Error('Refusing to import public documents when NODE_ENV=production');

  const author = dryRun ? null : await findAuthor();
  if (!dryRun && !author) {
    throw new Error('No active Super Admin or Website Admin found. Create one first so the documents have an author.');
  }

  if (!dryRun) await WebsiteContent.init();

  const report = { added: 0, kept: 0, updated: 0 };
  for (const doc of syllabus.documents ?? []) {
    const title = documentTitle(doc);
    const payload = {
      type: 'document',
      title,
      slug: doc.slug,
      summary: '',
      category: 'Syllabus',
      attachments: [{
        name: `${doc.programme} ${doc.year || ''} syllabus`.trim(),
        url: doc.url,
        mimeType: 'application/pdf',
      }],
      meta: {
        section: doc.section,
        subsection: doc.subsection,
        programme: doc.programme,
        year: doc.year,
        order: String(doc.order),
        faculty: doc.faculty,
        linkLabel: doc.label || 'Download',
      },
      isPublic: true,
      status: WEBSITE_CONTENT_STATUS.PUBLISHED,
      authorUserId: author?._id,
    };

    const existing = await WebsiteContent.findOne({ type: 'document', slug: doc.slug });
    if (existing) {
      if (update) {
        existing.title = payload.title;
        existing.category = payload.category;
        existing.attachments = payload.attachments;
        existing.meta = payload.meta;
        existing.isPublic = true;
        existing.status = payload.status;
        existing.publishedAt = existing.publishedAt || new Date();
        if (!dryRun) await existing.save();
        report.updated += 1;
      } else {
        report.kept += 1;
      }
      continue;
    }
    if (dryRun) {
      report.added += 1;
      continue;
    }
    await WebsiteContent.create({ ...payload, publishedAt: new Date() });
    report.added += 1;
  }

  return { dryRun, update, target: targetDescription(), report };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const dryRun = !process.argv.includes('--apply');
  const update = process.argv.includes('--update');
  (async () => {
    await mongoose.connect(env.mongodbUri, { serverSelectionTimeoutMS: 10000 });
    try {
      const result = await importPublicDocuments({ dryRun, update });
      console.log(`Target database: ${result.target}`);
      console.log(dryRun ? 'Dry run only: nothing was written.' : 'Public documents import finished.');
      console.log(`  documents  ${result.report.added} added, ${result.report.kept} kept, ${result.report.updated} updated`);
    } finally {
      await mongoose.connection.close();
    }
  })().catch((err) => {
    console.error('Importing public documents failed:', err.message);
    process.exit(1);
  });
}
