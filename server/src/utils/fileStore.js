import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import mongoose from 'mongoose';

/**
 * Where uploaded admission documents (Aadhaar, mark sheets, photo ...) are kept.
 *
 * DOCUMENT_STORAGE=gridfs (default): the file is stored in MongoDB GridFS, in the bucket "admissionFiles" of the same
 *   database as the records. Everyone who uses the database (each developer, every server) sees the same files, and
 *   no other service or account is needed.
 * DOCUMENT_STORAGE=local: the file is written under UPLOAD_DIR on this machine only (tests, offline work).
 *
 * The storage key keeps one shape in both modes: "admissions/<applicationId>/<type>-<time>-<random>.<ext>".
 * In GridFS it is the file name. Files uploaded before GridFS was used are still read from UPLOAD_DIR until
 * scripts/migrate-admission-files-to-gridfs.js has copied them.
 *
 * Files are never served by path: the admission routes check the login, the permission and the application owner
 * first, then read the file through readStoredFile().
 */

const BUCKET = 'admissionFiles';

const storageMode = () => (String(process.env.DOCUMENT_STORAGE || 'gridfs').trim().toLowerCase() === 'local' ? 'local' : 'gridfs');

const root = () => path.resolve(process.env.UPLOAD_DIR || path.join(process.cwd(), 'uploads'));

function fullPathOf(storageKey) {
  const base = root();
  const full = path.resolve(base, ...String(storageKey || '').split('/'));
  if (full !== base && !full.startsWith(base + path.sep)) return null;
  return full;
}

function bucket() {
  const db = mongoose.connection.db;
  if (!db || mongoose.connection.readyState !== 1) {
    throw new Error('Document storage needs the database connection');
  }
  return new mongoose.mongo.GridFSBucket(db, { bucketName: BUCKET });
}

const isSafeKey = (storageKey) => typeof storageKey === 'string' && /^admissions\/[a-f0-9]{24}\/[A-Za-z0-9._-]+$/.test(storageKey);

function newStorageKey({ applicationId, type, extension }) {
  const name = `${type}-${Date.now()}-${crypto.randomBytes(4).toString('hex')}${extension}`;
  return path.posix.join('admissions', String(applicationId), name);
}

async function writeGridFs(storageKey, buffer, metadata) {
  await new Promise((resolve, reject) => {
    const stream = bucket().openUploadStream(storageKey, { metadata });
    stream.once('error', reject);
    stream.once('finish', resolve);
    stream.end(buffer);
  });
}

async function readGridFs(storageKey) {
  const files = await bucket().find({ filename: storageKey }).sort({ uploadDate: -1 }).limit(1).toArray();
  if (!files.length) return null;
  const chunks = [];
  await new Promise((resolve, reject) => {
    const stream = bucket().openDownloadStream(files[0]._id);
    stream.on('data', (chunk) => chunks.push(chunk));
    stream.once('error', reject);
    stream.once('end', resolve);
  });
  return Buffer.concat(chunks);
}

async function readLocal(storageKey) {
  const full = fullPathOf(storageKey);
  if (!full) return null;
  try {
    return await fs.readFile(full);
  } catch (err) {
    if (err.code === 'ENOENT' || err.code === 'EISDIR') return null;
    throw err;
  }
}

/** Save one uploaded file. Returns its storage key. */
async function saveUploadedFile({ applicationId, type, file, extension }) {
  const storageKey = newStorageKey({ applicationId, type, extension });
  if (storageMode() === 'gridfs') {
    await writeGridFs(storageKey, file.buffer, { applicationId: String(applicationId), type, contentType: file.mimetype });
    return storageKey;
  }
  const full = fullPathOf(storageKey);
  await fs.mkdir(path.dirname(full), { recursive: true });
  await fs.writeFile(full, file.buffer, { flag: 'wx' });
  return storageKey;
}

/** Remove a stored file. A file that is already gone is not an error. */
async function deleteStoredFile(storageKey) {
  if (!storageKey) return;
  if (storageMode() === 'gridfs' && isSafeKey(storageKey)) {
    const files = await bucket().find({ filename: storageKey }).project({ _id: 1 }).toArray();
    for (const f of files) await bucket().delete(f._id);
  }
  const full = fullPathOf(storageKey);
  if (!full) return;
  await fs.unlink(full).catch((err) => {
    if (err.code !== 'ENOENT') throw err;
  });
}

/**
 * The bytes of a stored file, or null when the file cannot be found anywhere (the caller answers 404).
 * In GridFS mode an older file that only exists in UPLOAD_DIR on this machine is still found.
 */
async function readStoredFile(storageKey) {
  if (!storageKey || !fullPathOf(storageKey)) return null;
  if (storageMode() === 'gridfs' && isSafeKey(storageKey)) {
    const shared = await readGridFs(storageKey);
    if (shared) return shared;
  }
  return readLocal(storageKey);
}

/** Is this file already in the shared storage? (used by the migration script) */
async function existsInSharedStorage(storageKey) {
  if (!isSafeKey(storageKey)) return false;
  const files = await bucket().find({ filename: storageKey }).limit(1).toArray();
  return files.length > 0;
}

export {
  saveUploadedFile,
  deleteStoredFile,
  readStoredFile,
  readLocal as readLocalFile,
  writeGridFs as copyToSharedStorage,
  existsInSharedStorage,
  storageMode,
  BUCKET as SHARED_BUCKET,
};
