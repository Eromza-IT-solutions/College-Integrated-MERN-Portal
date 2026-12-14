// Assigns each academic department to one of the three public department pages
// (Arts / Commerce / Science) by filling in `Department.stream`.
//
// The public pages filter the catalogue by stream:
//   GET /api/v1/public-catalog/departments?stream=Arts|Commerce|Science
// so a department whose stream is empty never appears on the website. This script
// fills the gap for the departments that were created before the stream field
// existed, without touching anything else.
//
// The mapping below was derived from each department's programmes:
//   ART  Arts                   -> Arts         (17 programmes, Arts and Humanities)
//   COM  Commerce               -> Commerce     (11 programmes, Commerce and Management)
//   BBM  Bcom BM                -> Commerce     (no programmes; name indicates Commerce)
//   SCI  Science                -> Science      (13 programmes, Science and Technology)
//   CSC  Computer Science       -> Science      (19 programmes, Science and Technology)
//   ANM  Animation and Effects  -> Science      (chosen by the college: Animation under Science)
//
// A department is only changed when its stream is empty. A department that already
// has a DIFFERENT stream is reported as a conflict and left alone, so a manual
// choice made in the admin screen is never overwritten.
//
// Safety:
//   • Refused when NODE_ENV=production.
//   • Dry run by default; nothing is written unless you pass --apply.
//   • Idempotent: a department already on the right stream is left untouched.
//   • Prints the target database host so you can confirm you are on the right data.
//
// Run (from the server folder):
//   node scripts/assign-department-streams.js           (dry run, reports only)
//   node scripts/assign-department-streams.js --apply   (write the streams)
//
// Take a verified database backup before using --apply on real data.
import { pathToFileURL } from 'url';
import mongoose from 'mongoose';
import env from '../src/config/env.js';
import Department from '../src/models/Department.js';

export const STREAM_BY_CODE = Object.freeze({
  ART: 'Arts',
  COM: 'Commerce',
  BBM: 'Commerce',
  SCI: 'Science',
  CSC: 'Science',
  ANM: 'Science',
});

const sameStream = (a, b) => String(a ?? '').toLowerCase() === String(b ?? '').toLowerCase();

/**
 * Decide what to do for each department, without touching the database.
 * `rows` is [{ _id, code, name, stream, isActive }].
 * Returns [{ id, code, name, from, to, action }] where action is one of:
 *   'set'      - stream is empty and will be filled
 *   'kept'     - already on the target stream
 *   'conflict' - already on a different stream (left alone)
 *   'missing'  - the mapped department code does not exist
 */
export function planStreamAssignments(rows, mapping = STREAM_BY_CODE) {
  const byCode = new Map(rows.map((row) => [String(row.code ?? '').toUpperCase(), row]));
  const plan = [];
  for (const [code, target] of Object.entries(mapping)) {
    const row = byCode.get(code);
    if (!row) {
      plan.push({ id: null, code, name: null, from: null, to: target, action: 'missing' });
      continue;
    }
    const from = row.stream ?? null;
    const action = !from ? 'set' : sameStream(from, target) ? 'kept' : 'conflict';
    plan.push({ id: row._id ? String(row._id) : null, code, name: row.name, from, to: target, action });
  }
  return plan;
}

/** Departments that are not in the mapping (reported, never changed). */
export function unmappedDepartments(rows, mapping = STREAM_BY_CODE) {
  return rows
    .filter((row) => !Object.prototype.hasOwnProperty.call(mapping, String(row.code ?? '').toUpperCase()))
    .map((row) => ({ code: row.code, name: row.name, stream: row.stream ?? null, isActive: row.isActive !== false }));
}

export async function assignDepartmentStreams({ dryRun = true, mapping = STREAM_BY_CODE } = {}) {
  const departments = await Department.find({}).select('code name stream isActive').lean();
  const plan = planStreamAssignments(departments, mapping);
  const unmapped = unmappedDepartments(departments, mapping);

  if (!dryRun) {
    for (const item of plan) {
      if (item.action !== 'set' || !item.id) continue;
      await Department.updateOne({ _id: item.id }, { $set: { stream: item.to } });
    }
  }

  return { dryRun, plan, unmapped };
}

// Print the host/database but never credentials.
function redact(uri) {
  return String(uri).replace(/\/\/([^@/]+)@/, '//***@').split('?')[0];
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (process.env.NODE_ENV === 'production') {
    console.error('Refusing to run: NODE_ENV=production. This script writes real data.');
    process.exit(1);
  }

  const dryRun = !process.argv.includes('--apply');

  (async () => {
    await mongoose.connect(env.mongodbUri, { serverSelectionTimeoutMS: 10000 });
    try {
      const { plan, unmapped } = await assignDepartmentStreams({ dryRun });
      const labels = { set: 'SET    ', kept: 'KEPT   ', conflict: 'CONFLICT', missing: 'MISSING' };
      for (const item of plan) {
        const from = item.from ?? '(empty)';
        console.log(`${labels[item.action]}  ${item.code.padEnd(4)} ${String(item.name ?? '').padEnd(32)} ${from} -> ${item.to}`);
      }
      if (unmapped.length) {
        console.log('\nNot in this mapping (left unchanged):');
        for (const item of unmapped) {
          console.log(`  ${String(item.code).padEnd(4)} ${String(item.name).padEnd(32)} stream=${item.stream ?? '(empty)'}${item.isActive ? '' : ' [inactive]'}`);
        }
      }
      const conflicts = plan.filter((item) => item.action === 'conflict');
      if (conflicts.length) {
        console.log(`\n${conflicts.length} department(s) already have a different stream and were skipped.`);
      }
      console.log(dryRun ? '\nDRY RUN - nothing was written.' : '\nStreams updated.');
      console.log(`Target database: ${redact(env.mongodbUri)}`);
      if (dryRun) console.log('Re-run with --apply to write these streams (after a verified backup).');
    } finally {
      await mongoose.connection.close();
    }
  })().catch((err) => {
    console.error('Assigning department streams failed:', err.message);
    process.exit(1);
  });
}
