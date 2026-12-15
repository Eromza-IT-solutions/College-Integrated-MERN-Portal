// One-time catch-up: makes the student record for every admission that was confirmed (status "admitted") before the
// system made student records automatically. Each gets the student role, an enrollment number, its class roll number,
// the first semester of its year of study and the subjects chosen on the admission form - the same as confirmation.
//
// Safe:
//   - Dry run by default: prints how many admissions have no student record. Add --apply to create them.
//   - Never touches an application that already has a student record; running it again finds nothing more to do.
//   - Prints counts, class codes and numbers only, never names.
//
// Run:  npm run create:missing-students                 (dry run, report only)
//       npm run create:missing-students -- --apply      (create)
import mongoose from 'mongoose';
import env from '../src/config/env.js';
import '../src/models/index.js';
import Program from '../src/models/Program.js';
import { admittedWithoutStudent, createMissingStudents } from '../src/services/studentCatchUp.js';

const apply = process.argv.includes('--apply');

async function main() {
  await mongoose.connect(env.mongodbUri, { serverSelectionTimeoutMS: 15000 });
  try {
    const pending = await admittedWithoutStudent();
    const codes = new Map((await Program.find({ _id: { $in: pending.map((a) => a.programId) } }).select('code').lean()).map((p) => [String(p._id), p.code]));
    for (const a of pending) console.log(`no student record   ${codes.get(String(a.programId)) || 'unknown program'} year ${a.yearOfStudy || 1} (application ...${String(a._id).slice(-6)})`);

    const report = await createMissingStudents({ apply });
    for (const c of report.created) console.log(`created             roll ${c.rollNumber}, ${c.enrollmentNumber}, semester ${c.semester}, ${c.enrolled} subject(s) enrolled`);
    for (const f of report.failed) console.log(`NOT created         application ...${f.applicationId.slice(-6)}: ${f.reason}`);

    console.log(`\n${apply ? 'Done' : 'Dry run'}: ${report.found} admission(s) without a student record` +
      (apply ? `, ${report.created.length} created, ${report.failed.length} failed.` : '.'));
    if (!apply && report.found) console.log('Nothing was saved. Run again with --apply to create them.');
    if (report.failed.length) process.exitCode = 1;
  } finally {
    await mongoose.connection.close();
  }
}

main().catch((err) => {
  console.error('Creating missing student records failed:', err.message);
  process.exit(1);
});
