// Shared helpers for the backup / restore commands. They wrap the MongoDB
// Database Tools (`mongodump` / `mongorestore`) so the scripts work whether the
// tools are on PATH, in MONGO_TOOLS_DIR, or in the temporary folder the restore
// drill downloads them into.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const isWindows = process.platform === 'win32';
const TOOL_NAMES = ['mongodump', 'mongorestore'];

/** The database name in a MongoDB connection string, or null when it omits one. */
export function parseDbName(uri) {
  if (!uri || typeof uri !== 'string') return null;
  const scheme = uri.indexOf('://');
  if (scheme === -1) return null;
  const rest = uri.slice(scheme + 3);
  const slash = rest.indexOf('/');
  if (slash === -1) return null;
  const name = rest.slice(slash + 1).split('?')[0].split('/')[0].trim();
  return name || null;
}

/** A connection string with any user:password replaced, safe to print or store. */
export function maskUri(uri) {
  if (!uri || typeof uri !== 'string') return '';
  return uri.replace(/\/\/([^/@]+)@/, '//***@');
}

/** A filesystem-safe folder name from a database name. */
export function safeFolderName(name) {
  return String(name || 'database').replace(/[^A-Za-z0-9._-]+/g, '-').replace(/^-+|-+$/g, '') || 'database';
}

/** The server folder (the working directory every script runs from). */
export function serverDir() {
  return process.cwd();
}

/** The repository root, one level above the server folder. */
export function repoRoot() {
  return path.resolve(process.cwd(), '..');
}

export function timestamp() {
  // 2026-12-10T14-30-05: safe in a folder name on every platform.
  return new Date().toISOString().replace(/\.\d+Z$/, '').replace(/[:]/g, '-');
}

function hasTool(dir, name) {
  return fs.existsSync(path.join(dir, isWindows ? `${name}.exe` : name));
}

/**
 * The folder that holds mongodump and mongorestore, or null to use PATH.
 * Order: MONGO_TOOLS_DIR, MONGODB_TOOLS_DIR, then any `mongodb-database-tools-*`
 * download under the OS temp folder (where the restore drill puts them).
 */
export function findMongoToolsDir() {
  const explicit = [process.env.MONGO_TOOLS_DIR, process.env.MONGODB_TOOLS_DIR];
  for (const dir of explicit) {
    if (dir && fs.existsSync(dir) && hasTool(dir, 'mongodump') && hasTool(dir, 'mongorestore')) {
      return path.resolve(dir);
    }
  }

  const roots = [path.join(os.tmpdir(), 'opencode', 'mongodb-tools')];
  for (const root of roots) {
    if (!fs.existsSync(root)) continue;
    const stack = [root];
    while (stack.length) {
      const dir = stack.pop();
      let entries;
      try {
        entries = fs.readdirSync(dir, { withFileTypes: true });
      } catch {
        continue;
      }
      if (hasTool(dir, 'mongodump') && hasTool(dir, 'mongorestore')) return dir;
      for (const entry of entries) {
        if (entry.isDirectory()) stack.push(path.join(dir, entry.name));
      }
    }
  }
  return null;
}

/** The full path to a Mongo tool when its folder is known, otherwise its bare name. */
export function mongoTool(name) {
  const dir = findMongoToolsDir();
  return dir ? path.join(dir, isWindows ? `${name}.exe` : name) : name;
}

/** Run a Mongo tool and collect its output. Rejects with a clear install hint on ENOENT. */
export function runTool(name, args, { cwd = serverDir(), env = process.env, timeout = 30 * 60 * 1000 } = {}) {
  const command = TOOL_NAMES.includes(name) ? mongoTool(name) : name;
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd, env, shell: false, stdio: ['ignore', 'pipe', 'pipe'] });
    let output = '';
    const collect = (chunk) => { output += chunk.toString(); };
    child.stdout.on('data', collect);
    child.stderr.on('data', collect);

    const timer = timeout ? setTimeout(() => {
      child.kill();
      reject(new Error(`${name} timed out after ${Math.round(timeout / 1000)}s.`));
    }, timeout) : null;

    child.on('error', (err) => {
      if (timer) clearTimeout(timer);
      if (err.code === 'ENOENT') {
        reject(new Error(
          `${name} was not found. Install the MongoDB Database Tools, add their bin folder to PATH, `
          + 'or set MONGO_TOOLS_DIR to that folder. Download: '
          + 'https://www.mongodb.com/try/download/database-tools',
        ));
        return;
      }
      reject(err);
    });
    child.on('close', (code) => {
      if (timer) clearTimeout(timer);
      resolve({ code, output: output.trim() });
    });
  });
}

/** Run a tool and fail loudly when it exits non-zero. */
export async function runToolOrThrow(name, args, options) {
  const result = await runTool(name, args, options);
  if (result.code !== 0) {
    throw new Error(`${name} failed (exit ${result.code}).\n${result.output}`.trim());
  }
  return result;
}

/** Recursively copy a folder, resolving to false when the source does not exist. */
export async function copyFolder(from, to) {
  if (!fs.existsSync(from)) return false;
  await fs.promises.cp(from, to, { recursive: true });
  return true;
}

/** Total size of the files under a folder, in bytes. */
export function folderSize(dir) {
  if (!fs.existsSync(dir)) return 0;
  let total = 0;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) total += folderSize(full);
    else if (entry.isFile()) total += fs.statSync(full).size;
  }
  return total;
}
