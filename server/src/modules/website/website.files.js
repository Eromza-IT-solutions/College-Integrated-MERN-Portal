import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import AppError from '../../utils/AppError.js';
import { storageMode, writeGridFs, readGridFs, deleteGridFs, existsInGridFs } from '../../utils/fileStore.js';

/**
 * Pictures and documents for the public website (gallery photos, faculty photos, department images, downloadable
 * PDFs, notice attachments). Everything the Website Admin uploads, on the dashboard or for the home page, comes here.
 *
 * - Stored with a random name; the original name is only kept as a label. Where, follows DOCUMENT_STORAGE
 *   (the same switch as admission documents, see utils/fileStore.js):
 *     gridfs (default): MongoDB GridFS, bucket "websiteFiles" of the same database, so every developer and server
 *       sees the same pictures. A file uploaded before GridFS was used is still read from <UPLOAD_DIR>/website/
 *       until scripts/migrate-website-files-to-gridfs.js has copied it.
 *     local: <UPLOAD_DIR>/website/ on this machine only (tests, offline work).
 * - Only the kinds listed below are accepted, and the first bytes of the file must match the kind
 *   (a renamed .exe is refused even if it is called photo.jpg).
 * - Served back at /api/v1/website/files/<name>. Anything that is not a picture or a PDF is sent as a download,
 *   so a browser never runs an uploaded file as a page.
 */

const PREFIX = '/api/v1/website/files/';

const ZIP = (b) => b.length >= 4 && b[0] === 0x50 && b[1] === 0x4b && (b[2] === 0x03 || b[2] === 0x05 || b[2] === 0x07);
const OLE = (b) => b.length >= 8 && b.subarray(0, 8).equals(Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]));

// extension -> { mime, kind, check(firstBytes) }
const KINDS = {
  '.jpg': { mime: 'image/jpeg', kind: 'image', check: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  '.jpeg': { mime: 'image/jpeg', kind: 'image', check: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  '.png': { mime: 'image/png', kind: 'image', check: (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) },
  '.webp': { mime: 'image/webp', kind: 'image', check: (b) => b.subarray(0, 4).toString('latin1') === 'RIFF' && b.subarray(8, 12).toString('latin1') === 'WEBP' },
  '.pdf': { mime: 'application/pdf', kind: 'document', check: (b) => b.subarray(0, 5).toString('latin1') === '%PDF-' },
  '.doc': { mime: 'application/msword', kind: 'document', check: OLE },
  '.docx': { mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', kind: 'document', check: ZIP },
  '.xlsx': { mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', kind: 'document', check: ZIP },
  '.ppt': { mime: 'application/vnd.ms-powerpoint', kind: 'document', check: OLE },
  '.pptx': { mime: 'application/vnd.openxmlformats-officedocument.presentationml.presentation', kind: 'document', check: ZIP },
  '.txt': { mime: 'text/plain; charset=utf-8', kind: 'document', check: (b) => !b.includes(0x00) },
};

// Stored names look like 3f9a...(24 hex).ext; nothing else is ever read.
const NAME = /^[a-f0-9]{24}\.(jpg|jpeg|png|webp|pdf|doc|docx|xlsx|ppt|pptx|txt)$/;

const BUCKET = 'websiteFiles';

const root = () => path.resolve(process.env.UPLOAD_DIR || path.join(process.cwd(), 'uploads'), 'website');

const websiteFileUrl = (name) => `${PREFIX}${name}`;

/** The stored name if this link points to one of our uploaded website files, otherwise null. */
function fileNameFromUrl(url) {
  if (typeof url !== 'string' || !url.startsWith(PREFIX)) return null;
  const name = url.slice(PREFIX.length);
  return NAME.test(name) ? name : null;
}

const isName = (name) => NAME.test(String(name || ''));

function pathOf(name) {
  if (!isName(name)) return null;
  return path.join(root(), name);
}

async function readLocal(name) {
  const full = pathOf(name);
  if (!full) return null;
  return fs.readFile(full).catch((err) => {
    if (err.code === 'ENOENT' || err.code === 'EISDIR') return null;
    throw err;
  });
}

/** Check and store one uploaded file (from multer's memory storage). */
async function saveWebsiteFile(file) {
  if (!file || !file.buffer || !file.buffer.length) throw new AppError('Choose a file to upload', 400, [{ field: 'file', message: 'Choose a file to upload' }], 'VALIDATION_ERROR');
  const ext = path.extname(file.originalname || '').toLowerCase();
  const kind = KINDS[ext];
  if (!kind) {
    throw new AppError('This kind of file is not allowed. Use JPG, PNG, WEBP, PDF, DOC, DOCX, XLSX, PPT, PPTX or TXT.', 400, [{ field: 'file', message: 'File type not allowed' }], 'VALIDATION_ERROR');
  }
  if (!kind.check(file.buffer.subarray(0, 4096))) {
    throw new AppError('The file does not match its type. Please upload a real file.', 400, [{ field: 'file', message: 'File content does not match its type' }], 'VALIDATION_ERROR');
  }
  const name = `${crypto.randomBytes(12).toString('hex')}${ext}`;
  // The original name is only a label: drop control characters and characters that could break HTML or headers.
  const label = [...path.basename(String(file.originalname || name))]
    .filter((c) => c.charCodeAt(0) >= 32 && !'<>"\\'.includes(c))
    .join('')
    .slice(0, 200) || name;
  const mimeType = kind.mime.split(';')[0];
  if (storageMode() === 'gridfs') {
    await writeGridFs(name, file.buffer, { contentType: mimeType, kind: kind.kind, originalName: label }, BUCKET);
  } else {
    await fs.mkdir(root(), { recursive: true });
    await fs.writeFile(pathOf(name), file.buffer, { flag: 'wx' });
  }
  return { url: websiteFileUrl(name), name: label, mimeType, sizeBytes: file.buffer.length, kind: kind.kind };
}

/**
 * For serving: the bytes and how to send them, or null when there is no such file.
 * In GridFS mode an older file that only exists in <UPLOAD_DIR>/website/ on this machine is still found.
 */
async function readWebsiteFile(name) {
  if (!isName(name)) return null;
  let data = storageMode() === 'gridfs' ? await readGridFs(name, BUCKET) : null;
  if (!data) data = await readLocal(name);
  if (!data) return null;
  const kind = KINDS[path.extname(name).toLowerCase()];
  const inline = kind.kind === 'image' || kind.mime === 'application/pdf';
  return { data, mime: kind.mime, inline };
}

/** Remove a website file from the shared storage and from this machine. A file that is already gone is not an error. */
async function deleteWebsiteFile(name) {
  if (!isName(name)) return;
  if (storageMode() === 'gridfs') await deleteGridFs(name, BUCKET);
  await fs.unlink(pathOf(name)).catch((err) => {
    if (err.code !== 'ENOENT') throw err;
  });
}

/**
 * Copy the website files of this machine (<UPLOAD_DIR>/website/) into the shared storage (used by
 * scripts/migrate-website-files-to-gridfs.js). Dry run unless apply is true. Never deletes or changes anything;
 * a file already in GridFS is skipped. Returns counts and the names it copied (or would copy).
 */
async function copyLocalWebsiteFilesToShared({ apply = false } = {}) {
  const report = { localFiles: 0, alreadyShared: 0, copied: 0, wouldCopy: 0, failed: 0, names: [], failures: [] };
  const entries = await fs.readdir(root()).catch((err) => {
    if (err.code === 'ENOENT') return [];
    throw err;
  });
  for (const name of entries.filter(isName).sort()) {
    report.localFiles += 1;
    if (await existsInGridFs(name, BUCKET)) {
      report.alreadyShared += 1;
      continue;
    }
    if (!apply) {
      report.wouldCopy += 1;
      report.names.push(name);
      continue;
    }
    try {
      const data = await readLocal(name);
      const kind = KINDS[path.extname(name).toLowerCase()];
      await writeGridFs(name, data, { contentType: kind.mime.split(';')[0], kind: kind.kind }, BUCKET);
      report.copied += 1;
      report.names.push(name);
    } catch (err) {
      report.failed += 1;
      report.failures.push({ name, error: err.message });
    }
  }
  return report;
}

/** Can this uploaded website file be served (shared storage or this machine)? */
async function websiteFileExists(name) {
  if (!isName(name)) return false;
  if (storageMode() === 'gridfs' && (await existsInGridFs(name, BUCKET))) return true;
  return !!(await readLocal(name));
}

export {
  saveWebsiteFile,
  readWebsiteFile,
  deleteWebsiteFile,
  fileNameFromUrl,
  websiteFileUrl,
  copyLocalWebsiteFilesToShared,
  websiteFileExists,
  BUCKET as WEBSITE_BUCKET,
};
