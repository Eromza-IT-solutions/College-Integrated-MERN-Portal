// Copies the College Website files (gallery photos, faculty / department pictures, notice attachments, downloadable
// documents) from this machine's <UPLOAD_DIR>/website/ into the shared storage (MongoDB GridFS, bucket
// "websiteFiles"), so every developer and server can show them.
//
// Why: the website content RECORDS were always in the shared database, but the uploaded FILES were written to the disk
// of whoever uploaded them. Each person who has uploaded website files should run this once on their own machine.
//
// Safe:
//   - Dry run by default: only reports. Add --apply to copy.
//   - Never deletes or changes a file or a content record. A file already in GridFS is skipped.
//   - Prints file names (random ids) and counts only, never file contents.
//
// Run:  npm run migrate:website-files                 (dry run, report only)
//       npm run migrate:website-files -- --apply      (copy)
import mongoose from 'mongoose';
import env from '../src/config/env.js';
import WebsiteContent from '../src/models/WebsiteContent.js';
import { copyLocalWebsiteFilesToShared, fileNameFromUrl, websiteFileExists } from '../src/modules/website/website.files.js';

const apply = process.argv.includes('--apply');

async function main() {
  await mongoose.connect(env.mongodbUri, { serverSelectionTimeoutMS: 15000 });
  try {
    const report = await copyLocalWebsiteFilesToShared({ apply });
    for (const name of report.names) console.log(`${apply ? 'copied     ' : 'would copy '} ${name}`);
    for (const f of report.failures) console.error(`FAILED      ${f.name}: ${f.error}`);

    // Which files the website content points to that nobody can see yet (neither shared nor on this machine).
    const items = await WebsiteContent.find({}).select('imageUrl images.url attachments.url').lean();
    const referenced = new Set(
      items.flatMap((i) => [i.imageUrl, ...(i.images || []).map((x) => x.url), ...(i.attachments || []).map((x) => x.url)]).map(fileNameFromUrl).filter(Boolean)
    );
    let missing = 0;
    for (const name of referenced) if (!(await websiteFileExists(name))) missing += 1;

    const counts = { localFiles: report.localFiles, alreadyShared: report.alreadyShared, copied: report.copied, wouldCopy: report.wouldCopy, failed: report.failed };
    console.log(`\n${apply ? 'Migration' : 'Dry run'} report:`, JSON.stringify({ ...counts, referencedByContent: referenced.size, referencedButNotFound: missing }, null, 2));
    if (!apply && report.wouldCopy) console.log('\nNothing was copied. Run again with --apply to copy these files.');
    if (missing) {
      console.log(`\n${missing} file(s) used by website content are neither in shared storage nor on this machine: the person who uploaded them must run this script on their computer (or re-upload them).`);
    }
    if (report.failed) process.exitCode = 1;
  } finally {
    await mongoose.connection.close();
  }
}

main().catch((err) => {
  console.error('Website file migration failed:', err.message);
  process.exit(1);
});
