// The backup / restore helpers without touching a real database.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  findMongoToolsDir,
  maskUri,
  parseDbName,
  safeFolderName,
} from '../scripts/lib/mongoTools.js';
import { findDumpDatabaseDir } from '../scripts/restore-database.js';

function tempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'backup-helpers-'));
}

describe('parseDbName', () => {
  test('reads the database from a standard connection string', () => {
    expect(parseDbName('mongodb://localhost:27017/eromza_dev')).toBe('eromza_dev');
    expect(parseDbName('mongodb://user:secret@host:27017/eromza_dev?retryWrites=true')).toBe('eromza_dev');
  });

  test('reads the database from an Atlas (srv) string', () => {
    expect(parseDbName('mongodb+srv://user:pass@cluster.mongodb.net/eromza_dev?retryWrites=true&w=majority'))
      .toBe('eromza_dev');
  });

  test('returns null when the string has no database', () => {
    expect(parseDbName('mongodb://localhost:27017')).toBeNull();
    expect(parseDbName('mongodb://localhost:27017/?authSource=admin')).toBeNull();
    expect(parseDbName('not-a-uri')).toBeNull();
    expect(parseDbName(undefined)).toBeNull();
  });
});

describe('maskUri', () => {
  test('hides user and password but keeps the host', () => {
    expect(maskUri('mongodb+srv://user:secret@cluster.mongodb.net/eromza_dev'))
      .toBe('mongodb+srv://***@cluster.mongodb.net/eromza_dev');
    expect(maskUri('mongodb://localhost:27017/eromza_dev')).toBe('mongodb://localhost:27017/eromza_dev');
  });
});

describe('safeFolderName', () => {
  test('turns a database name into a folder-safe name', () => {
    expect(safeFolderName('eromza_dev')).toBe('eromza_dev');
    expect(safeFolderName('my db/name')).toBe('my-db-name');
    expect(safeFolderName('')).toBe('database');
  });
});

describe('findMongoToolsDir', () => {
  const original = process.env.MONGO_TOOLS_DIR;

  afterEach(() => {
    if (original === undefined) delete process.env.MONGO_TOOLS_DIR;
    else process.env.MONGO_TOOLS_DIR = original;
  });

  test('uses MONGO_TOOLS_DIR when it holds the tools', () => {
    const dir = tempDir();
    try {
      fs.writeFileSync(path.join(dir, process.platform === 'win32' ? 'mongodump.exe' : 'mongodump'), '');
      fs.writeFileSync(path.join(dir, process.platform === 'win32' ? 'mongorestore.exe' : 'mongorestore'), '');
      process.env.MONGO_TOOLS_DIR = dir;
      expect(findMongoToolsDir()).toBe(path.resolve(dir));
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  test('ignores MONGO_TOOLS_DIR that does not contain both tools', () => {
    const dir = tempDir();
    try {
      fs.writeFileSync(path.join(dir, process.platform === 'win32' ? 'mongodump.exe' : 'mongodump'), '');
      process.env.MONGO_TOOLS_DIR = dir;
      // Not the incomplete folder; it may fall back to a temp download or PATH.
      expect(findMongoToolsDir()).not.toBe(path.resolve(dir));
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('findDumpDatabaseDir', () => {
  test('returns the single database folder inside a dump', () => {
    const dir = tempDir();
    try {
      const dbDir = path.join(dir, 'db', 'eromza_dev');
      fs.mkdirSync(dbDir, { recursive: true });
      fs.writeFileSync(path.join(dbDir, 'users.bson'), '');

      const found = findDumpDatabaseDir(dir);
      expect(found.name).toBe('eromza_dev');
      expect(found.dir).toBe(dbDir);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  test('rejects a folder that is not a backup', () => {
    const dir = tempDir();
    try {
      expect(() => findDumpDatabaseDir(dir)).toThrow(/No "db" folder/);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  test('rejects a dump with several databases', () => {
    const dir = tempDir();
    try {
      fs.mkdirSync(path.join(dir, 'db', 'one'), { recursive: true });
      fs.mkdirSync(path.join(dir, 'db', 'two'), { recursive: true });
      expect(() => findDumpDatabaseDir(dir)).toThrow(/several databases/);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
