// Restores a database backup made by `npm run backup` (or any mongodump folder).
//
// It is a dry run unless --apply is passed, and it asks for an extra confirmation
// on production. Restoring drops the collections that are in the dump before
// writing them back, so take a fresh backup first.
//
// Run (from the server folder):
//   npm run restore -- --from ..\backups\eromza_dev-2026-12-10T14-30-05
//   npm run restore -- --from <dir> --apply
//   npm run restore -- --from <dir> --apply --uploads --env
//
// Options:
//   --from DIR    the backup folder to restore (required)
//   --apply       actually write; without it nothing changes
//   --db NAME     restore into this database (default: the name in MONGODB_URI)
//   --uploads     also restore the uploads folder
//   --env         also restore server/.env (the previous .env is saved first)
//   --yes         skip the extra production confirmation
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import mongoose from 'mongoose';
import env from '../src/config/env.js';
import {
  copyFolder,
  maskUri,
  parseDbName,
  repoRoot,
  runToolOrThrow,
  serverDir,
  timestamp,
} from './lib/mongoTools.js';

function arg(flags, name) {
  const i = flags.indexOf(name);
  return i !== -1 ? flags[i + 1] : undefined;
}

function fail(message) {
  console.error(`\nRestore failed: ${message}\n`);
  process.exitCode = 1;
}

function readManifest(from) {
  const file = path.join(from, 'manifest.json');
  if (!fs.existsSync(file)) return null;
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
}

// A mongodump folder holds one sub-folder per database. Return that single folder.
export function findDumpDatabaseDir(from) {
  const dumpRoot = path.join(from, 'db');
  if (!fs.existsSync(dumpRoot)) {
    throw new Error(`No "db" folder inside ${from}. Point --from at a folder created by npm run backup.`);
  }
  const databases = fs.readdirSync(dumpRoot, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name);
  if (databases.length === 0) {
    throw new Error(`The dump folder is empty: ${dumpRoot}`);
  }
  if (databases.length > 1) {
    throw new Error(`The dump has several databases (${databases.join(', ')}); this restore expects exactly one.`);
  }
  return { name: databases[0], dir: path.join(dumpRoot, databases[0]) };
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

function restoreEnv(from) {
  const source = path.join(from, 'env', 'server.env');
  if (!fs.existsSync(source)) {
    console.log('No env/server.env in the backup (skipped)');
    return;
  }
  const target = path.join(serverDir(), '.env');
  if (fs.existsSync(target)) {
    const safety = path.join(repoRoot(), 'backups', `env-before-restore-${timestamp()}`);
    fs.mkdirSync(safety, { recursive: true });
    const saved = path.join(safety, 'server.env');
    fs.copyFileSync(target, saved);
    try { fs.chmodSync(saved, 0o600); } catch { /* best effort on Windows */ }
    console.log(`Saved the current .env to ${saved}`);
  }
  fs.copyFileSync(source, target);
  try { fs.chmodSync(target, 0o600); } catch { /* best effort on Windows */ }
  console.log('Restored server/.env - restart the server so it reloads the values.');
}

async function restoreUploads(from) {
  const source = path.join(from, 'uploads');
  if (!fs.existsSync(source)) {
    console.log('No uploads folder in the backup (skipped)');
    return;
  }
  const target = path.resolve(serverDir(), process.env.UPLOAD_DIR || 'uploads');
  if (fs.existsSync(target)) {
    const safety = path.join(repoRoot(), 'backups', `uploads-before-restore-${timestamp()}`);
    await copyFolder(target, safety);
    console.log(`Saved the current uploads to ${safety}`);
  }
  await copyFolder(source, target);
  console.log(`Restored uploads to ${target}`);
}

export async function restoreDatabase({
  from,
  db,
  apply = false,
  uploads = false,
  restoreEnvFile = false,
  yes = false,
  uri = env.mongodbUri,
} = {}) {
  if (!from) throw new Error('Pass --from <backup folder>.');
  const source = path.resolve(from);
  if (!fs.existsSync(source)) throw new Error(`Backup folder not found: ${source}`);

  const manifest = readManifest(source);
  const dumpDb = findDumpDatabaseDir(source);
  const targetDb = db || parseDbName(uri) || dumpDb.name;
  const production = process.env.NODE_ENV === 'production';

  if (apply && production && !yes) {
    throw new Error('Refusing to restore into production without --yes. Take a fresh backup first.');
  }

  const plan = {
    source,
    createdAt: manifest?.createdAt ?? null,
    dumpDatabase: dumpDb.name,
    targetDatabase: targetDb,
    target: maskUri(uri),
    manifestDocuments: manifest?.documents ?? null,
    production,
    uploads,
    env: restoreEnvFile,
  };

  if (!apply) return { applied: false, plan };

  console.log(`Restoring "${dumpDb.name}" into "${targetDb}" at ${plan.target} ...`);
  await runToolOrThrow('mongorestore', [
    '--uri', uri,
    '--db', targetDb,
    '--drop',
    dumpDb.dir,
    '--quiet',
  ]);

  if (uploads) await restoreUploads(source);
  if (restoreEnvFile) restoreEnv(source);

  let counts = {};
  try {
    counts = await collectionCounts(uri, targetDb);
  } catch (err) {
    console.warn(`Could not read collection counts after restore: ${err.message}`);
  }

  return { applied: true, plan, counts };
}

async function main() {
  const flags = process.argv.slice(2);
  const from = arg(flags, '--from');
  const db = arg(flags, '--db');
  const apply = flags.includes('--apply');

  const result = await restoreDatabase({
    from,
    db,
    apply,
    uploads: flags.includes('--uploads'),
    restoreEnvFile: flags.includes('--env'),
    yes: flags.includes('--yes'),
  });

  if (!result.applied) {
    const { plan } = result;
    console.log('\nDRY RUN - nothing was written.');
    console.log(`  backup folder : ${plan.source}`);
    console.log(`  created       : ${plan.createdAt ?? '(no manifest)'}`);
    console.log(`  dump database : ${plan.dumpDatabase}`);
    console.log(`  target        : ${plan.target}`);
    console.log(`  target db     : ${plan.targetDatabase}`);
    if (plan.manifestDocuments !== null) console.log(`  documents     : ${plan.manifestDocuments}`);
    console.log(`  restore uploads: ${plan.uploads ? 'yes' : 'no'}`);
    console.log(`  restore .env   : ${plan.env ? 'yes' : 'no'}`);
    console.log('\nRe-run with --apply to restore. Take a fresh backup of the current data first.');
    return;
  }

  console.log(`\nRestore complete into "${result.plan.targetDatabase}".`);
  console.log(`  ${Object.keys(result.counts).length} collections`);
  const total = Object.values(result.counts).reduce((n, count) => n + count, 0);
  console.log(`  ${total} documents`);
  if (result.plan.env) console.log('\nThe .env file was replaced. Restart the server now.');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((err) => fail(err.message));
}
