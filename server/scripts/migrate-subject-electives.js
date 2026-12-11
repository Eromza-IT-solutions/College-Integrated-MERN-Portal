// Marks the major ELECTIVE subjects (Subject.isElective = true) in a database that was seeded before the field existed.
//
// Why: the admission form now always includes every compulsory major subject of the class and the applicant cannot
// remove them. A major subject is compulsory unless it is an elective. Without this migration every major subject
// (including the PG electives such as 26SMCS11MEA / 26SMCS11MEB) counts as compulsory.
//
// What it changes: ONLY the field `isElective` of `subjects` rows whose category is "major":
//   • set to true  when the code ends in ME, MEA, MEB, MEC ... (the syllabus code of a major elective);
//   • set to false when the field is missing on any other subject (same meaning as before: compulsory major).
// Nothing is deleted. Names, codes, credits, programs and active flags are not touched. A row that already has
// isElective = true / false (for example set by hand by the Super Admin) is left as it is unless you pass --recheck.
//
// Safety:
//   • Dry run by default: lists what would change; nothing is written unless you pass --apply.
//   • Refused when NODE_ENV=production.
//   • Prints the target database host (never the credentials).
//   • To undo: set isElective back with the Super Admin subject edit, or rerun with your own correction.
//
// Run (from the server folder):
//   node scripts/migrate-subject-electives.js            (dry run)
//   node scripts/migrate-subject-electives.js --apply    (write)
import { pathToFileURL } from 'url';
import mongoose from 'mongoose';
import env from '../src/config/env.js';
import Subject from '../src/models/Subject.js';

export const ELECTIVE_CODE = /ME[A-Z]?$/;

/** The isElective value a subject row should get, or undefined to leave it as it is. */
export function electiveFor(subject, { recheck = false } = {}) {
  const known = typeof subject.isElective === 'boolean';
  if (known && !recheck) return undefined;
  const elective = subject.category === 'major' && ELECTIVE_CODE.test(String(subject.code || '').toUpperCase());
  return known && subject.isElective === elective ? undefined : elective;
}

export async function migrateSubjectElectives({ apply = false, recheck = false } = {}) {
  const rows = await Subject.collection.find({}, { projection: { code: 1, name: 1, category: 1, isElective: 1, semester: 1 } }).toArray();
  const changes = rows
    .map((row) => ({ row, value: electiveFor(row, { recheck }) }))
    .filter((c) => c.value !== undefined);
  if (apply && changes.length) {
    await Subject.collection.bulkWrite(
      changes.map(({ row, value }) => ({ updateOne: { filter: { _id: row._id }, update: { $set: { isElective: value } } } }))
    );
  }
  return {
    total: rows.length,
    toElective: changes.filter((c) => c.value).map((c) => `${c.row.code} (sem ${c.row.semester}) ${c.row.name}`),
    toCompulsoryOrOther: changes.filter((c) => !c.value).length,
    applied: apply,
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  (async () => {
    if (env.nodeEnv === 'production') throw new Error('Refusing to run when NODE_ENV=production');
    const apply = process.argv.includes('--apply');
    const recheck = process.argv.includes('--recheck');
    await mongoose.connect(env.mongodbUri, { serverSelectionTimeoutMS: 10000 });
    try {
      console.log(`Database host: ${mongoose.connection.host} / ${mongoose.connection.name}`);
      const r = await migrateSubjectElectives({ apply, recheck });
      console.log(`${r.total} subjects checked. ${r.toElective.length} major electives, ${r.toCompulsoryOrOther} other rows get isElective=false.`);
      for (const line of r.toElective.slice(0, 300)) console.log(`  elective: ${line}`);
      console.log(apply ? 'Written.' : 'Dry run: nothing written. Pass --apply to write.');
    } finally {
      await mongoose.connection.close();
    }
  })().catch((err) => { console.error('Migration failed:', err.message); process.exit(1); });
}
