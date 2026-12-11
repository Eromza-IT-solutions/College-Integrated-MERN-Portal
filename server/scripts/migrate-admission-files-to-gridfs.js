// Copies admission document files from this machine's UPLOAD_DIR into the shared storage (MongoDB GridFS, bucket
// "admissionFiles"), so every developer and server can open them.
//
// Why: the document RECORDS were always in the shared database, but the FILES were written to the disk of whoever
// uploaded them. Each person who has uploaded documents should run this once on their own machine.
//
// Safe:
//   - Dry run by default: only reports. Add --apply to copy.
//   - Never deletes or changes a file, a document record or its storage key. A file already in GridFS is skipped.
//   - Prints storage keys and counts only, never file contents or personal details.
//
// Run:  npm run migrate:admission-files                 (dry run, report only)
//       npm run migrate:admission-files -- --apply      (copy)
import mongoose from 'mongoose';
import env from '../src/config/env.js';
import AdmissionDocument from '../src/models/AdmissionDocument.js';
import { copyToSharedStorage, existsInSharedStorage, readLocalFile } from '../src/utils/fileStore.js';

const apply = process.argv.includes('--apply');

async function main() {
  await mongoose.connect(env.mongodbUri, { serverSelectionTimeoutMS: 15000 });
  const report = { documents: 0, alreadyShared: 0, copied: 0, wouldCopy: 0, notOnThisMachine: 0, failed: 0 };
  try {
    const cursor = AdmissionDocument.find({}).select('applicationId type storageKey mimeType').lean().cursor();
    for await (const doc of cursor) {
      report.documents += 1;
      if (await existsInSharedStorage(doc.storageKey)) {
        report.alreadyShared += 1;
        continue;
      }
      const bytes = await readLocalFile(doc.storageKey);
      if (!bytes) {
        report.notOnThisMachine += 1;
        continue;
      }
      if (!apply) {
        report.wouldCopy += 1;
        console.log(`would copy  ${doc.storageKey}`);
        continue;
      }
      try {
        await copyToSharedStorage(doc.storageKey, bytes, { applicationId: String(doc.applicationId), type: doc.type, contentType: doc.mimeType });
        report.copied += 1;
        console.log(`copied      ${doc.storageKey}`);
      } catch (err) {
        report.failed += 1;
        console.error(`FAILED      ${doc.storageKey}: ${err.message}`);
      }
    }
  } finally {
    await mongoose.connection.close();
  }
  console.log(`\n${apply ? 'Migration' : 'Dry run'} report:`, JSON.stringify(report, null, 2));
  if (!apply && report.wouldCopy) console.log('\nNothing was copied. Run again with --apply to copy these files.');
  if (report.notOnThisMachine) {
    console.log(`\n${report.notOnThisMachine} file(s) are neither in shared storage nor on this machine: the person who uploaded them must run this script on their computer.`);
  }
  if (report.failed) process.exitCode = 1;
}

main().catch((err) => {
  console.error('Admission file migration failed:', err.message);
  process.exit(1);
});
