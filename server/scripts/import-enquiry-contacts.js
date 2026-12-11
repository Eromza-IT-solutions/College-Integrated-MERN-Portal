// Loads rows into the Contact page's "Course Name / In-charge / Contact" table (collection `enquirycontacts`).
//
// The table used to be hard-coded in ContactPage.jsx. Those rows are kept, unchanged and NOT re-verified, in
// scripts/data/enquiry-contacts-from-contact-page.json. Check the names and numbers with the college first,
// edit the file, then import. Rows can also simply be added by hand in Website Admin > Enquiry Contacts.
//
// Safety:
//   • Dry run by default: nothing is written unless you pass --apply.
//   • Add-only and safe to run again: a row whose level + course name already exists is kept, never overwritten.
//   • Refused when NODE_ENV=production.
//   • Prints the target database host (never the credentials) so you can confirm where it writes.
//   • To undo an import: deactivate the rows in Website Admin, or delete the rows it created
//     (they carry createdBy = the author shown in the report).
//
// Run (from the server folder):
//   node scripts/import-enquiry-contacts.js --file scripts/data/enquiry-contacts-from-contact-page.json            (dry run)
//   node scripts/import-enquiry-contacts.js --file scripts/data/enquiry-contacts-from-contact-page.json --apply    (write)
// Optional: --author <userId>. Without it, the first active Website Admin (or Super Admin) is recorded.
import { readFileSync } from 'fs';
import { pathToFileURL } from 'url';
import mongoose from 'mongoose';
import env from '../src/config/env.js';
import EnquiryContact, { courseKeyOf } from '../src/models/EnquiryContact.js';
import User from '../src/models/User.js';
import { USER_STATUS } from '../src/utils/constants.js';

const SECTIONS = ['UG', 'PG'];
const cleanPhone = (v) => String(v || '').replace(/[\s-]/g, '').replace(/^(\+91|0091)/, '');

/** Checks one row of the input file. Returns the cleaned row or throws with the row number. */
export function validateContactRow(raw, index) {
  const where = `contacts[${index}]`;
  const courseName = String(raw?.courseName || '').trim();
  if (courseName.length < 2 || courseName.length > 160 || /[<>{}]/.test(courseName)) throw new Error(`${where}: invalid courseName`);
  if (!SECTIONS.includes(raw?.section)) throw new Error(`${where}: section must be UG or PG`);
  const inCharges = (raw.inCharges || []).map((n) => String(n).trim()).filter(Boolean);
  const contacts = (raw.contacts || []).map(cleanPhone).filter(Boolean);
  if (!inCharges.length || inCharges.length > 6 || inCharges.some((n) => n.length < 2 || n.length > 120 || /[<>{}]/.test(n))) throw new Error(`${where}: invalid inCharges`);
  if (!contacts.length || contacts.length > 6 || contacts.some((c) => !/^[2-9]\d{9}$/.test(c))) throw new Error(`${where}: every contact must be a 10-digit phone number`);
  const displayOrder = Number.isInteger(raw.displayOrder) && raw.displayOrder >= 0 ? raw.displayOrder : index;
  return { courseName, section: raw.section, inCharges, contacts, displayOrder };
}

async function authorFor(authorUserId) {
  if (authorUserId) {
    if (!mongoose.isValidObjectId(authorUserId)) throw new Error('--author must be a MongoDB user id');
    const chosen = await User.findById(authorUserId).lean();
    if (!chosen) throw new Error('No user found for --author');
    return chosen;
  }
  const user = await User.findOne({ role: { $in: ['websiteAdmin', 'superAdmin'] }, status: USER_STATUS.ACTIVE }).sort({ role: -1 }).lean();
  if (!user) throw new Error('No active Website Admin or Super Admin account found. Create one first, or pass --author <userId>.');
  return user;
}

/** Adds the rows of `payload.contacts` that are missing. `dryRun` only checks and counts. */
export async function importEnquiryContacts({ payload, authorUserId, dryRun = true } = {}) {
  if (env.nodeEnv === 'production') throw new Error('Refusing to import contacts when NODE_ENV=production');
  const rows = payload?.contacts;
  if (!Array.isArray(rows) || rows.length === 0) throw new Error('The input file must contain a non-empty "contacts" array');
  const cleaned = rows.map(validateContactRow); // every row is checked before anything is written

  if (!dryRun) await EnquiryContact.init();
  const author = await authorFor(authorUserId);
  const report = { added: [], kept: [], author: { id: String(author._id), name: author.fullName } };
  for (const row of cleaned) {
    const exists = await EnquiryContact.exists({ section: row.section, courseKey: courseKeyOf(row.courseName) });
    if (exists) { report.kept.push(`${row.section} ${row.courseName}`); continue; }
    if (!dryRun) await EnquiryContact.create({ ...row, isActive: true, createdBy: author._id, updatedBy: author._id });
    report.added.push(`${row.section} ${row.courseName}`);
  }
  return { dryRun, ...report };
}

function argValue(name) {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] : undefined;
}
const redact = (uri) => String(uri).replace(/\/\/([^@/]+)@/, '//***@').split('?')[0];

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const dryRun = !process.argv.includes('--apply');
  const file = argValue('--file');
  if (!file) {
    console.error('Usage: node scripts/import-enquiry-contacts.js --file <path> [--apply] [--author <userId>]');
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
      const r = await importEnquiryContacts({ payload, authorUserId: argValue('--author'), dryRun });
      console.log(dryRun ? 'DRY RUN - nothing was written.' : 'Import finished.');
      console.log(`Target database: ${redact(env.mongodbUri)}`);
      console.log(`Author recorded: ${r.author.name} (${r.author.id})`);
      console.log(`  ${r.added.length} ${dryRun ? 'would be added' : 'added'}: ${r.added.join(', ') || '-'}`);
      console.log(`  ${r.kept.length} already there (kept): ${r.kept.join(', ') || '-'}`);
      if (dryRun) console.log('Re-run with --apply to write these rows.');
    } finally {
      await mongoose.connection.close();
    }
  })().catch((err) => {
    console.error('Importing enquiry contacts failed:', err.message);
    process.exit(1);
  });
}
