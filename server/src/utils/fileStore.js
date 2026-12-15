import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import mongoose from 'mongoose';

/**
 * Where uploaded admission documents (Aadhaar, mark sheets, photo ...) and student uploads (profile photo) are kept.
 *
 * DOCUMENT_STORAGE=gridfs (default): the file is stored in MongoDB GridFS of the same database as the records:
 *   admission documents in the bucket "admissionFiles", student uploads in the bucket "studentFiles". Everyone who uses the database (each developer, every server) sees the same files, and
 *   no other service or account is needed.
 * DOCUMENT_STORAGE=local: the file is written under UPLOAD_DIR on this machine only (tests, offline work).
 *
 * The storage key keeps one shape in both modes: "admissions/<applicationId>/<type>-<time>-<random>.<ext>" or
 * "students/<studentId>/photo-<time>-<random>.jpg". In GridFS it is the file name, and its first folder picks the
 * bucket. Files uploaded before GridFS was used are still read from UPLOAD_DIR until
 * scripts/migrate-admission-files-to-gridfs.js / migrate-student-files-to-gridfs.js have copied them.
 *
 * Files are never served by path: the admission and student routes check the login, the permission and the owner
 * first, then read the file through readStoredFile().
 */

const BUCKET = 'admissionFiles';
const STUDENT_BUCKET = 'studentFiles';

const storageMode = () => (String(process.env.DOCUMENT_STORAGE || 'gridfs').trim().toLowerCase() === 'local' ? 'local' : 'gridfs');

const root = () => path.resolve(process.env.UPLOAD_DIR || path.join(process.cwd(), 'uploads'));

function fullPathOf(storageKey) {
  const base = root();
  const full = path.resolve(base, ...String(storageKey || '').split('/'));
  if (full !== base && !full.startsWith(base + path.sep)) return null;
  return full;
}

/** A GridFS bucket of the connected database: admission documents by default; website files use their own bucket. */
function bucket(bucketName = BUCKET) {
  const db = mongoose.connection.db;
  if (!db || mongoose.connection.readyState !== 1) {
    throw new Error('Document storage needs the database connection');
  }
  return new mongoose.mongo.GridFSBucket(db, { bucketName });
}

// Which GridFS bucket a storage key belongs to; null for anything that is not one of our keys.
const KEY_BUCKETS = [
  [/^admissions\/[a-f0-9]{24}\/[A-Za-z0-9._-]+$/, BUCKET],
  [/^students\/[a-f0-9]{24}\/[A-Za-z0-9._-]+$/, STUDENT_BUCKET],
];
const bucketOf = (storageKey) => (typeof storageKey === 'string' ? KEY_BUCKETS.find(([re]) => re.test(storageKey))?.[1] || null : null);
const isSafeKey = (storageKey) => bucketOf(storageKey) !== null;

function newStorageKey({ applicationId, type, extension }) {
  const name = `${type}-${Date.now()}-${crypto.randomBytes(4).toString('hex')}${extension}`;
  return path.posix.join('admissions', String(applicationId), name);
}

async function writeGridFs(storageKey, buffer, metadata, bucketName = BUCKET) {
  await new Promise((resolve, reject) => {
    const stream = bucket(bucketName).openUploadStream(storageKey, { metadata });
    stream.once('error', reject);
    stream.once('finish', resolve);
    stream.end(buffer);
  });
}

async function readGridFs(storageKey, bucketName = BUCKET) {
  const files = await bucket(bucketName).find({ filename: storageKey }).sort({ uploadDate: -1 }).limit(1).toArray();
  if (!files.length) return null;
  const chunks = [];
  await new Promise((resolve, reject) => {
    const stream = bucket(bucketName).openDownloadStream(files[0]._id);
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

/** Save a student's passport photo (JPEG bytes). Returns its storage key ("students/<studentId>/photo-...jpg"). */
async function saveStudentPhoto({ studentId, buffer }) {
  const storageKey = path.posix.join('students', String(studentId), `photo-${Date.now()}-${crypto.randomBytes(4).toString('hex')}.jpg`);
  if (storageMode() === 'gridfs') {
    await writeGridFs(storageKey, buffer, { studentId: String(studentId), type: 'photo', contentType: 'image/jpeg' }, STUDENT_BUCKET);
    return storageKey;
  }
  const full = fullPathOf(storageKey);
  await fs.mkdir(path.dirname(full), { recursive: true });
  await fs.writeFile(full, buffer, { flag: 'wx' });
  return storageKey;
}

/** Remove a stored file. A file that is already gone is not an error. */
async function deleteStoredFile(storageKey) {
  if (!storageKey) return;
  if (storageMode() === 'gridfs' && isSafeKey(storageKey)) await deleteGridFs(storageKey, bucketOf(storageKey));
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
    const shared = await readGridFs(storageKey, bucketOf(storageKey));
    if (shared) return shared;
  }
  return readLocal(storageKey);
}

/** Is this file already in the shared storage? (used by the migration script) */
async function existsInSharedStorage(storageKey) {
  if (!isSafeKey(storageKey)) return false;
  return existsInGridFs(storageKey, bucketOf(storageKey));
}

/** Remove every GridFS copy with this file name from a bucket. */
async function deleteGridFs(fileName, bucketName = BUCKET) {
  const files = await bucket(bucketName).find({ filename: fileName }).project({ _id: 1 }).toArray();
  for (const f of files) await bucket(bucketName).delete(f._id);
}

/** Is a file with this name in the GridFS bucket? */
async function existsInGridFs(fileName, bucketName = BUCKET) {
  const files = await bucket(bucketName).find({ filename: fileName }).limit(1).toArray();
  return files.length > 0;
}

export {
  writeGridFs,
  readGridFs,
  deleteGridFs,
  existsInGridFs,
  saveUploadedFile,
  saveStudentPhoto,
  deleteStoredFile,
  readStoredFile,
  readLocal as readLocalFile,
  writeGridFs as copyToSharedStorage,
  existsInSharedStorage,
  storageMode,
  BUCKET as SHARED_BUCKET,
  STUDENT_BUCKET,
};
