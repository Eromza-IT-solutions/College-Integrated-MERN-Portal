// Takes a full backup of the deployment: the whole MongoDB database (a mongodump
// folder), the uploaded files under UPLOAD_DIR, and optionally server/.env — the
// file that holds FIELD_ENCRYPTION_KEY, without which encrypted PII cannot be
// read after a restore.
//
// A backup is only ever written to a new, empty folder; the script never
// overwrites an existing backup. It does not touch the database.
//
// Run (from the server folder):
//   npm run backup
//   npm run backup -- --out D:\backups\before-upgrade
//   npm run backup -- --no-env            (skip the .env copy)
//   npm run backup -- --no-uploads        (skip the uploads copy)
//
// Options:
//   --out DIR      where to write the backup (default: <repo>/backups/<db>-<time>)
//   --db NAME      database to dump (default: from MONGODB_URI)
//   --no-env       do not copy server/.env
//   --no-uploads   do not copy the uploads folder
//   --force        allow writing into an existing folder
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import mongoose from 'mongoose';
import env from '../src/config/env.js';
import {
  copyFolder,
  folderSize,
  maskUri,
  parseDbName,
  repoRoot,
  runToolOrThrow,
  safeFolderName,
  serverDir,
  timestamp,
} from './lib/mongoTools.js';

function arg(flags, name) {
  const i = flags.indexOf(name);
  return i !== -1 ? flags[i + 1] : undefined;
}

function fail(message) {
  console.error(`\nBackup failed: ${message}\n`);
  process.exitCode = 1;
}

async function collectionCounts(uri, dbName) {
  const connection = await mongoose.createConnection(uri, { serverSelectionTimeoutMS: 10000 }).asPromise();
  try {
    const db = connection.getClient().db(dbName);
    const names = (await db.listCollections().toArray()).map((item) => item.name).sort();
    const counts = {};
    for (const name of names) counts[name] = await db.collection(name).countDocuments({});
    return counts;
  } finally {
    await connection.close();
  }
}

export async function backupDatabase({
  out,
  db,
  includeEnv = true,
  includeUploads = true,
  force = false,
  uri = env.mongodbUri,
} = {}) {
  if (!uri) throw new Error('MONGODB_URI is not set.');

  const dbName = db || parseDbName(uri);
  if (!dbName) {
    throw new Error('The connection string has no database name. Pass --db <name>.');
  }

  const stamp = timestamp();
  const target = out
    ? path.resolve(out)
    : path.join(repoRoot(), 'backups', `${safeFolderName(dbName)}-${stamp}`);

  if (fs.existsSync(target) && fs.readdirSync(target).length && !force) {
    throw new Error(`Backup folder already exists and is not empty: ${target}\nPass --out with a new folder, or --force to reuse it.`);
  }
  fs.mkdirSync(target, { recursive: true });

  const dbDir = path.join(target, 'db');
  const version = await runToolOrThrow('mongodump', ['--version']);
  console.log(`Dumping database "${dbName}" from ${maskUri(uri)} ...`);
  await runToolOrThrow('mongodump', ['--uri', uri, '--db', dbName, '--out', dbDir, '--quiet']);

  const included = ['db'];
  if (includeUploads) {
    const uploadRoot = path.resolve(serverDir(), process.env.UPLOAD_DIR || 'uploads');
    const copied = await copyFolder(uploadRoot, path.join(target, 'uploads'));
    if (copied) {
      included.push('uploads');
      console.log(`Copied uploads from ${uploadRoot}`);
    } else {
      console.log(`No uploads folder at ${uploadRoot} (skipped)`);
    }
  }

  if (includeEnv) {
    const envFile = path.join(serverDir(), '.env');
    if (fs.existsSync(envFile)) {
      const envDir = path.join(target, 'env');
      fs.mkdirSync(envDir, { recursive: true });
      const destination = path.join(envDir, 'server.env');
      fs.copyFileSync(envFile, destination);
      try { fs.chmodSync(destination, 0o600); } catch { /* best effort on Windows */ }
      included.push('env');
      console.log(`Copied server/.env to ${path.relative(target, destination)} (contains secrets - keep it private)`);
    } else {
      console.log(`No server/.env found (skipped)`);
    }
  }

  let collections = {};
  try {
    collections = await collectionCounts(uri, dbName);
  } catch (err) {
    console.warn(`Could not read collection counts for the manifest: ${err.message}`);
  }

  const manifest = {
    createdAt: new Date().toISOString(),
    database: dbName,
    source: maskUri(uri),
    included,
    mongodumpVersion: version.output.split('\n')[0] || null,
    collections: Object.keys(collections).length,
    documents: Object.values(collections).reduce((n, count) => n + count, 0),
    counts: collections,
    uploadBytes: included.includes('uploads') ? folderSize(path.join(target, 'uploads')) : 0,
  };
  fs.writeFileSync(path.join(target, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);

  return { target, manifest };
}

async function main() {
  const flags = process.argv.slice(2);
  const out = arg(flags, '--out');
  const db = arg(flags, '--db');
  const result = await backupDatabase({
    out,
    db,
    includeEnv: !flags.includes('--no-env'),
    includeUploads: !flags.includes('--no-uploads'),
    force: flags.includes('--force'),
  });

  console.log(`\nBackup complete: ${result.target}`);
  console.log(`  ${result.manifest.collections} collections, ${result.manifest.documents} documents`);
  console.log(`  included: ${result.manifest.included.join(', ')}`);
  if (result.manifest.included.includes('env')) {
    console.log('\nIMPORTANT: the copy of .env contains FIELD_ENCRYPTION_KEY and other secrets.');
    console.log('Store this backup somewhere private and keep a separate copy of the key.');
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((err) => fail(err.message));
}
