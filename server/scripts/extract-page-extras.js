// Reads the editorial content that only lived inside the public React pages
// (the "Hall of Fame" achievements, each department's Head of Department, and the
// university toppers) and writes it to `server/scripts/data/public-page-extras.json`.
//
// The pages are now built from the database, so this is a one-time extraction of the
// old hard-coded values. The importer (`import-college-catalog.js`) reads the JSON.
//
// Run:  node scripts/extract-page-extras.js
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../../client/src/features/public-website/pages');

function read(file) {
  return readFileSync(path.join(root, file), 'utf8');
}

function literalAfter(source, name) {
  const start = source.indexOf(`const ${name} = `);
  if (start === -1) throw new Error(`${name} not found`);
  const from = source.indexOf('{', start);
  const arr = source.indexOf('[', start);
  const begin = arr !== -1 && arr < from ? arr : from;
  const open = source[begin];
  const close = open === '{' ? '}' : ']';
  let depth = 0;
  let quote = null;
  for (let i = begin; i < source.length; i += 1) {
    const ch = source[i];
    if (quote) {
      if (ch === '\\') i += 1;
      else if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === '`') { quote = ch; continue; }
    if (ch === open) depth += 1;
    else if (ch === close) {
      depth -= 1;
      if (depth === 0) return source.slice(begin, i + 1);
    }
  }
  throw new Error(`Could not read ${name}`);
}

function evaluate(literal, { IMG, LOCATION }) {
  // The old page object literals use these two constants; everything else is plain data.
  const fn = new Function('IMG', 'LOCATION', `return (${literal});`);
  return fn(IMG, LOCATION);
}

const IMG = 'https://abedainamdarcollege.org.in/assets/images';
const LOCATION = 'Abeda Inamdar Senior College, Camp, Pune';

const pages = {
  Arts: 'ArtsDepartments.jsx',
  Commerce: 'CommerceDepartments.jsx',
  Science: 'ScienceDepartments.jsx',
};

const clean = (value) => String(value ?? '').trim();
const cleanUrl = (value) => {
  const url = clean(value);
  return /^(https:\/\/[^\s]+|\/(?!\/)[^\s]*)$/.test(url) ? url : '';
};

const extras = { generatedFrom: Object.values(pages), streams: {} };

for (const [stream, file] of Object.entries(pages)) {
  const source = read(file);
  const details = evaluate(literalAfter(source, 'DETAILS'), { IMG, LOCATION });
  const departments = [];
  for (const [legacyId, detail] of Object.entries(details)) {
    if (!detail) continue;
    const hod = detail.hod
      ? {
        name: clean(detail.hod.name),
        education: clean(detail.hod.education),
        experience: clean(detail.hod.experience),
        email: clean(detail.hod.email),
        phone: clean(detail.hod.phone),
        imageUrl: cleanUrl(detail.hod.imageUrl || detail.hod.photo),
      }
      : null;
    const achievements = (detail.achievements ?? [])
      .map((a) => ({
        name: clean(a.name),
        cls: clean(a.cls),
        text: clean(a.text),
        imageUrl: cleanUrl(a.img || a.imageUrl),
      }))
      .filter((a) => a.name);
    if (hod || achievements.length) {
      departments.push({ legacyId: String(legacyId), hod, achievements });
    }
  }
  extras.streams[stream] = { departments };
}

const shared = read('DepartmentsShared.jsx');
extras.toppers = (evaluate(literalAfter(shared, 'TOPPERS'), { IMG, LOCATION }) ?? [])
  .map((t) => ({
    name: clean(t.name),
    course: clean(t.course),
    rank: clean(t.rank),
    marks: clean(t.marks),
    year: clean(t.year),
    award: clean(t.award),
    imageUrl: cleanUrl(t.img || t.imageUrl),
  }))
  .filter((t) => t.name);

const out = path.join(here, 'data', 'public-page-extras.json');
writeFileSync(out, `${JSON.stringify(extras, null, 1)}\n`, 'utf8');

const departmentCount = Object.values(extras.streams)
  .reduce((sum, group) => sum + group.departments.length, 0);
console.log(`Wrote ${out}`);
console.log(`  ${departmentCount} department profiles with an HOD and/or achievements`);
console.log(`  ${extras.toppers.length} toppers`);
