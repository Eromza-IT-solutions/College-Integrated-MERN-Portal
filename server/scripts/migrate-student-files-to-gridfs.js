// Copies student uploads (the profile / passport photo) from this machine's <UPLOAD_DIR>/students/ into the shared
// storage (MongoDB GridFS, bucket "studentFiles"), so every developer and server can show them.
//
// Why: the Student RECORDS were always in the shared database, but the photo FILES were written to the disk of
// whoever's server received the upload. Each person who has uploaded student photos should run this once.
//
// Safe:
//   - Dry run by default: only reports. Add --apply to copy.
//   - Never deletes or changes a file, a Student record or its photoKey. A file already in GridFS is skipped.
//   - Prints storage keys and counts only, never file contents or personal details.
//
// Run:  npm run migrate:student-files                 (dry run, report only)
//       npm run migrate:student-files -- --apply      (copy)
import mongoose from 'mongoose';
import env from '../src/config/env.js';
import Student from '../src/models/Student.js';
import { copyToSharedStorage, existsInSharedStorage, readLocalFile, STUDENT_BUCKET } from '../src/utils/fileStore.js';

const apply = process.argv.includes('--apply');

async function main() {
  await mongoose.connect(env.mongodbUri, { serverSelectionTimeoutMS: 15000 });
  const report = { photos: 0, alreadyShared: 0, copied: 0, wouldCopy: 0, notOnThisMachine: 0, failed: 0 };
  try {
    const cursor = Student.find({ photoKey: { $exists: true, $ne: null } }).select('+photoKey').lean().cursor();
    for await (const student of cursor) {
      const key = student.photoKey;
      report.photos += 1;
      if (await existsInSharedStorage(key)) {
        report.alreadyShared += 1;
        continue;
      }
      const bytes = await readLocalFile(key);
      if (!bytes) {
        report.notOnThisMachine += 1;
        continue;
      }
      if (!apply) {
        report.wouldCopy += 1;
        console.log(`would copy  ${key}`);
        continue;
      }
      try {
        await copyToSharedStorage(key, bytes, { studentId: String(student._id), type: 'photo', contentType: 'image/jpeg' }, STUDENT_BUCKET);
        report.copied += 1;
        console.log(`copied      ${key}`);
      } catch (err) {
        report.failed += 1;
        console.error(`FAILED      ${key}: ${err.message}`);
      }
    }
  } finally {
    await mongoose.connection.close();
  }
  console.log(`\n${apply ? 'Migration' : 'Dry run'} report:`, JSON.stringify(report, null, 2));
  if (!apply && report.wouldCopy) console.log('\nNothing was copied. Run again with --apply to copy these files.');
  if (report.notOnThisMachine) {
    console.log(`\n${report.notOnThisMachine} photo(s) are neither in shared storage nor on this machine: the person whose server received them must run this script (or the student uploads the photo again).`);
  }
  if (report.failed) process.exitCode = 1;
}

main().catch((err) => {
  console.error('Student file migration failed:', err.message);
  process.exit(1);
});
