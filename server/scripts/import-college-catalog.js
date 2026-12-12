// Imports the college catalog that was extracted from the source PDFs into Markdown
// (`server/md/`) and parsed into the JSON files under `server/scripts/data/`:
//
//   • departments   <- website-legacy-content.json  (26 department profiles + their
//                      tagline, description, contact, stats, image and stream)
//   • programs      <- college-programs.json (60 official codes) combined with the
//                      programmes listed on the department pages, so nothing is lost.
//   • subjects      <- college-subjects.json (the parsed syllabus lists)
//
// The importer is deliberately conservative:
//   • Dry run by default. Nothing is written unless you pass --apply.
//   • Refused when NODE_ENV=production.
//   • Add-only by default: an existing department/programme/subject is never
//     overwritten. Pass --update to refresh the catalog fields of matching rows.
//   • Idempotent: safe to run again. Departments match by legacy id / code / name,
//     programmes by code / name, subjects by programme + semester + code.
//
// Subjects are internal academic data and are never exposed by the public catalog.
//
// Run:
//   npm run import:college-catalog                 (dry run, reports only)
//   npm run import:college-catalog -- --apply      (insert missing rows)
//   npm run import:college-catalog -- --apply --update  (also refresh existing rows)
//
// Take a verified database backup before using --apply on real data.
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import mongoose from 'mongoose';
import env from '../src/config/env.js';
import Department from '../src/models/Department.js';
import Program from '../src/models/Program.js';
import Subject from '../src/models/Subject.js';
import Topper from '../src/models/Topper.js';
import { PROGRAM_YEARS } from '../src/utils/constants.js';

const readJson = (name) => JSON.parse(readFileSync(new URL(`./data/${name}`, import.meta.url), 'utf8'));

const legacy = readJson('website-legacy-content.json');
const official = readJson('college-programs.json');
const subjectCatalog = readJson('college-subjects.json');
const pageExtras = readJson('public-page-extras.json');

// legacyId -> { hod, achievements } from the old public department pages.
const extrasByLegacyId = new Map();
for (const group of Object.values(pageExtras.streams ?? {})) {
  for (const department of group.departments ?? []) {
    extrasByLegacyId.set(String(department.legacyId), department);
  }
}

const STREAM_FACULTY = {
  Arts: 'Arts and Humanities',
  Commerce: 'Commerce and Management',
  Science: 'Science and Technology',
};

const LEVEL_CODE = {
  Undergraduate: 'UG',
  'Post Graduate': 'PG',
  'Ph.D.': 'PHD',
  'Post-Doctoral': 'PDOC',
  'UG Diploma': 'UGDIP',
  'PG Diploma': 'PGDIP',
  'Certificate Course': 'CERT',
};

// The department pages call a level "Postgraduate" / "Research" / "Certificate".
const LEGACY_LEVEL = {
  Undergraduate: 'Undergraduate',
  Postgraduate: 'Post Graduate',
  Research: 'Ph.D.',
  Certificate: 'Certificate Course',
};

const norm = (value) => String(value ?? '')
  .toLowerCase()
  .replace(/&/g, ' and ')
  .replace(/[^a-z0-9]+/g, ' ')
  .trim();

const baseName = (value) => norm(String(value ?? '').replace(/\([^)]*\)/g, ' '));

// "Ph.D. English" and "Doctoral Program in English" are the same programme.
const ALIASES = {
  'ph d english': 'DDPAEN',
  'phd english': 'DDPAEN',
  'doctoral program english': 'DDPAEN',
  'ph d sociology': 'DDPASO',
  'phd sociology': 'DDPASO',
  'doctoral program sociology': 'DDPASO',
  'ph d political science': 'DDPAPO',
  'phd political science': 'DDPAPO',
  'doctoral program political science': 'DDPAPO',
  'ph d economics': 'DDPAEC',
  'phd economics': 'DDPAEC',
  'doctoral program economics': 'DDPAEC',
  'ph d chemistry': 'DDPSCH',
  'phd chemistry': 'DDPSCH',
  'ph d in chemistry': 'DDPSCH',
  'phd in chemistry': 'DDPSCH',
  'doctoral program chemistry': 'DDPSCH',
  'ph d microbiology': 'DDPSMB',
  'phd microbiology': 'DDPSMB',
  'doctoral program microbiology': 'DDPSMB',
  'bba ca': 'BDPCBACA',
  'b b a c a': 'BDPCBACA',
  'bba computer application': 'BDPCBACA',
  'b b a computer application': 'BDPCBACA',
  'bca science': 'BDPSCA',
  'b c a science': 'BDPSCA',
};

// The public contact page groups admissions by broad course (B.A., B.Com., ...).
// The same team answers for every programme in that group. These contacts are copied
// onto each matching Programme so the contact page can be database-driven.
const contact = (name, phone) => ({ name, phone });
const ADMISSION_CONTACT_GROUPS = [
  { codes: ['BDPAEN', 'BDPAEC', 'BDPAPO', 'BDPAPS', 'BDPASO', 'BDPAUR'], contacts: [contact('Ms. Shaikh Shabana', '9881024133'), contact('Mr Ajaj Bagwan', '8379927383')] },
  { codes: ['BDPCCA', 'BDPCMK'], contacts: [contact('Ms. Nazia Maldar', '9405954806')] },
  { codes: ['BDPSCH', 'BDPSMI', 'BDPSMT', 'BDPSEV'], contacts: [contact('Dr. Naseem Deshpande', '9420496820'), contact('', '9881325707')] },
  { codes: ['BDPSCA'], contacts: [contact('Mr Mohsin Tamboli', '9096777860'), contact('Ms. Summaiya Tamboli', '9096636862'), contact('Ms. Farzaan Nadaf', '8087611469')] },
  { codes: ['BDPSCS'], contacts: [contact('Ms. Sana Shaikh', '8446451754'), contact('', '9403190799')] },
  { codes: ['BDPCBACA'], contacts: [contact('Ms. Sameena Jamadar', '9175360687'), contact('Ms. Huma Sayyed', '9096450132'), contact('Ms. Ashwini Thopte', '9850912493')] },
  { codes: ['BDPCBAHR', 'BDPCBAFN', 'BDPCBAMK'], contacts: [contact('Ms. Ameena Sabooni', '9561644370'), contact('Dr. Yaseen Shaikh', '9021346007')] },
  { codes: ['MDPCCA', 'MDPCBA'], contacts: [contact('Dr Sadia Merchant', '9850814515'), contact('Dr Aqueel Ahmed', '8483977084')] },
  { codes: ['MDPSMT'], contacts: [contact('Yashwant Madke', '8830726741')] },
  { codes: ['MDPSCHA', 'MDPSCHO'], contacts: [contact('Siraj Shaikh', '9922570014')] },
  { codes: ['MDPSMI'], contacts: [contact('Ms Shilpa Tambe', '8446128170')] },
  { codes: ['MDPSCS'], contacts: [contact('Saba Shaikh', '8329882257'), contact('Soleha Sayyed', '7768027958')] },
  { codes: ['MDPAEN'], contacts: [contact('Dr Mukul Joshi', '9822966161')] },
  { codes: ['MDPAEC'], contacts: [contact('Dr. Aftab Alam', '9011261591')] },
  { codes: ['MDPAUR'], contacts: [contact('Mehjabeen Shaikh', '7263044987')] },
  { codes: ['MDPASO'], contacts: [contact('Shafia Shaikh', '9503676576')] },
  { codes: ['MDPAPO'], contacts: [contact('Ali Malegaonkar', '9049741447')] },
];
const contactsByCode = new Map();
for (const group of ADMISSION_CONTACT_GROUPS) {
  for (const code of group.codes) contactsByCode.set(code, group.contacts);
}

const DEPARTMENT_RULES = [
  [/english/i, 'ENG'],
  [/economics/i, 'ECO'],
  [/political\s*science|pol\.?\s*sci/i, 'POL'],
  [/psychology/i, 'PSY'],
  [/sociology/i, 'SOC'],
  [/urdu/i, 'URD'],
  [/marathi/i, 'MAR'],
  [/hindi/i, 'HIN'],
  [/history/i, 'HIS'],
  [/arabic/i, 'ARA'],
  [/animation|vfx|graphic\s*design|graphics|web\s*design|digital\s*photography|pre-?\s*production|commercial\s*arts/i, 'CSC'],
  [/retail/i, 'COM'],
  [/m\.?\s*com|master of commerce/i, 'MCOM'],
  [/b\.?\s*com|bachelor of commerce/i, 'COM'],
  [/computer\s*application/i, 'BBACA'],
  [/business\s*administration|b\.?\s*b\.?\s*a/i, 'BBA'],
  [/microbiology/i, 'MIC'],
  [/chemistry/i, 'CHE'],
  [/mathematics|maths/i, 'MAT'],
  [/environmental/i, 'ENV'],
  [/computer\s*science/i, 'CSC'],
  [/b\.?\s*c\.?\s*a/i, 'BCA'],
  [/botany/i, 'BOT'],
  [/zoology/i, 'ZOO'],
  [/physics/i, 'PHY'],
  [/electronics/i, 'ELE'],
  [/statistics/i, 'STA'],
  [/biotechnology/i, 'BIO'],
  [/data\s*science/i, 'CSC'],
  [/counselling/i, 'PSY'],
];

const departmentForProgram = (program) => {
  for (const [rule, code] of DEPARTMENT_RULES) if (rule.test(program.name)) return code;
  return STREAM_FACULTY[program.faculty] === 'Arts and Humanities'
    ? 'ENG'
    : STREAM_FACULTY[program.faculty] === 'Science and Technology' ? 'CSC' : 'COM';
};

const durationYears = (level, display) => {
  if (PROGRAM_YEARS[level]) return PROGRAM_YEARS[level];
  const match = String(display ?? '').match(/(\d+)\s*year/i);
  return match ? Number(match[1]) : undefined;
};

const meta = (value) => String(value ?? '').trim();

/** Every department profile from the legacy pages, in a stable order. */
function legacyDepartments() {
  const rows = [];
  for (const [stream, group] of Object.entries(legacy.streams)) {
    group.departments.forEach((department, index) => {
      const legacyId = String(department.legacyId);
      const extras = extrasByLegacyId.get(legacyId) ?? {};
      rows.push({
        stream,
        legacyId,
        code: department.code,
        name: department.name,
        tagline: meta(department.tagline),
        summary: meta(department.summary),
        description: meta(department.profile),
        imageUrl: meta(department.imageUrl) || undefined,
        location: meta(department.location),
        contact: {
          email: meta(department.contact?.email),
          phone: meta(department.contact?.phone),
          location: meta(department.contact?.location || department.location),
        },
        hod: extras.hod
          ? {
            name: meta(extras.hod.name),
            education: meta(extras.hod.education),
            experience: meta(extras.hod.experience),
            email: meta(extras.hod.email),
            phone: meta(extras.hod.phone),
            imageUrl: meta(extras.hod.imageUrl) || undefined,
          }
          : undefined,
        stats: (department.stats ?? []).map((s) => ({ label: meta(s.label) })).filter((s) => s.label),
        achievements: (extras.achievements ?? [])
          .map((a) => ({
            name: meta(a.name),
            cls: meta(a.cls),
            text: meta(a.text),
            imageUrl: meta(a.imageUrl) || undefined,
          }))
          .filter((a) => a.name),
        displayOrder: index,
        isActive: true,
      });
    });
  }
  return rows;
}

/** Programmes listed on the department pages, skipping optional-paper duplicates. */
function legacyProgrammes(departments) {
  const byCode = new Map(departments.map((d) => [d.code, d]));
  const rows = [];
  for (const [stream, group] of Object.entries(legacy.streams)) {
    for (const department of group.departments) {
      for (const program of department.programs ?? []) {
        if (/\(optional\)/i.test(program.name)) continue;
        if (/—/.test(program.name)) continue; // combination label, not a programme
        rows.push({
          name: meta(program.name),
          level: LEGACY_LEVEL[program.level] || program.level,
          displayDuration: meta(program.duration),
          note: meta(program.note),
          stream,
          departmentCode: department.code,
          departmentName: byCode.get(department.code)?.name || department.name,
        });
      }
    }
  }
  return rows;
}

/**
 * Merge the official programme list with the department-page list.
 * Returns rows: { code, name, level, departmentCode, faculty, displayDuration, note }.
 */
function buildProgrammes() {
  const departments = legacyDepartments();
  const departmentByCode = new Map(departments.map((d) => [d.code, d]));
  const legacyRows = legacyProgrammes(departments);

  const officialByCode = new Map(official.programs.map((p) => [p.code, p]));
  const officialByName = new Map(official.programs.map((p) => [baseName(p.name), p]));
  const claimedOfficial = new Set();
  const rows = [];
  const seenNames = new Set();

  const addRow = (row) => {
    const key = norm(row.name);
    if (!key || seenNames.has(key)) return;
    seenNames.add(key);
    rows.push(row);
  };

  // 1. Programmes from the department pages. They decide the department.
  for (const legacyProgram of legacyRows) {
    const key = baseName(legacyProgram.name);
    const alias = ALIASES[norm(legacyProgram.name)] || ALIASES[key];
    const match = (alias && officialByCode.get(alias)) || officialByName.get(key);
    if (match) {
      if (claimedOfficial.has(match.code)) continue; // e.g. Economics (General)/(Special)
      claimedOfficial.add(match.code);
      addRow({
        code: match.code,
        name: match.name,
        level: match.level,
        faculty: match.faculty || STREAM_FACULTY[legacyProgram.stream],
        departmentCode: legacyProgram.departmentCode,
        displayDuration: legacyProgram.displayDuration,
        note: legacyProgram.note,
      });
      continue;
    }
    // A programme that appears on the college page but not in the official OCR list.
    addRow({
      code: `LEG-${legacyProgram.departmentCode}-${LEVEL_CODE[legacyProgram.level] || 'GEN'}`,
      name: legacyProgram.name,
      level: legacyProgram.level,
      faculty: STREAM_FACULTY[legacyProgram.stream],
      departmentCode: legacyProgram.departmentCode,
      displayDuration: legacyProgram.displayDuration,
      note: legacyProgram.note,
    });
  }

  // 2. Official programmes the department pages do not list (diplomas, certificates,
  //    specialisations, doctorates ...). Assign the most sensible department.
  for (const program of official.programs) {
    if (claimedOfficial.has(program.code)) continue;
    addRow({
      code: program.code,
      name: program.name,
      level: program.level,
      faculty: program.faculty,
      departmentCode: departmentForProgram(program),
      displayDuration: '',
      note: '',
    });
  }

  // Generated codes must stay unique even when two legacy programmes share a
  // department and level (for example B.A. Economics (Special)).
  const used = new Set();
  for (const row of rows) {
    let code = row.code;
    if (used.has(code)) {
      let n = 2;
      while (used.has(`${row.code}-${n}`)) n += 1;
      code = `${row.code}-${n}`;
    }
    used.add(code);
    row.code = code;
  }

  // Guard: a generated programme must point at a department we import.
  return rows.filter((row) => departmentByCode.has(row.departmentCode));
}

const targetDescription = () => {
  try {
    const url = new URL(env.mongodbUri);
    return `${url.host}/${url.pathname.replace(/^\//, '') || '?'}`;
  } catch {
    return '(unreadable connection string)';
  }
};

async function importDepartments(rows, { dryRun, update }) {
  const report = { added: 0, kept: 0, updated: 0, ids: new Map() };
  for (const row of rows) {
    const existing = await Department.findOne({
      $or: [{ legacyId: row.legacyId }, { code: row.code }, { name: row.name }],
    });
    if (existing) {
      report.ids.set(row.code, existing._id);
      if (update) {
        for (const [key, value] of Object.entries(row)) if (value !== undefined) existing[key] = value;
        if (!dryRun) await existing.save();
        report.updated += 1;
      } else {
        report.kept += 1;
      }
      continue;
    }
    if (dryRun) {
      report.added += 1;
      // Register a throwaway ObjectId so the programmes for this new department are
      // counted in the dry run too (they would exist after --apply). It is never
      // saved; using a real ObjectId keeps the downstream subject lookup from
      // failing to cast it.
      report.ids.set(row.code, new mongoose.Types.ObjectId());
      continue;
    }
    const created = await Department.create(row);
    report.ids.set(row.code, created._id);
    report.added += 1;
  }
  return report;
}

async function importProgrammes(rows, departmentIds, { dryRun, update }) {
  const report = { added: 0, kept: 0, updated: 0, ids: new Map(), skipped: [] };
  for (const row of rows) {
    const departmentId = departmentIds.get(row.departmentCode);
    if (!departmentId) {
      report.skipped.push(`${row.code} (${row.name}) -> missing department ${row.departmentCode}`);
      continue;
    }
    const payload = {
      code: row.code,
      name: row.name,
      departmentId,
      faculty: row.faculty,
      level: row.level,
      durationYears: durationYears(row.level, row.displayDuration),
      note: row.note,
      displayDuration: row.displayDuration,
      admissionContacts: contactsByCode.get(row.code),
      isActive: true,
    };
    const existing = await Program.findOne({ $or: [{ code: payload.code }, { name: payload.name }] });
    if (existing) {
      report.ids.set(payload.code, existing._id);
      report.ids.set(existing.code, existing._id);
      if (update) {
        for (const [key, value] of Object.entries(payload)) if (value !== undefined) existing[key] = value;
        if (!dryRun) await existing.save();
        report.updated += 1;
      } else {
        report.kept += 1;
      }
      continue;
    }
    if (dryRun) {
      report.added += 1;
      // Throwaway ObjectId so the subjects for this new programme are counted too.
      report.ids.set(payload.code, new mongoose.Types.ObjectId());
      continue;
    }
    const created = await Program.create(payload);
    report.ids.set(payload.code, created._id);
    report.added += 1;
  }
  return report;
}

async function importSubjects(rows, programmeIds, { dryRun, update }) {
  const report = { added: 0, kept: 0, updated: 0, skipped: new Set() };
  for (const row of rows) {
    const programId = programmeIds.get(row.programCode);
    if (!programId) {
      report.skipped.add(row.programCode);
      continue;
    }
    const payload = {
      code: row.code,
      name: row.name,
      programId,
      semester: Number(row.semester),
      category: row.category,
      credits: row.credits,
      isActive: true,
    };
    const existing = await Subject.findOne({ programId, semester: payload.semester, code: payload.code });
    if (existing) {
      if (update) {
        existing.name = payload.name;
        existing.category = payload.category;
        if (payload.credits !== undefined) existing.credits = payload.credits;
        if (!dryRun) await existing.save();
        report.updated += 1;
      } else {
        report.kept += 1;
      }
      continue;
    }
    if (dryRun) {
      report.added += 1;
      continue;
    }
    await Subject.create(payload);
    report.added += 1;
  }
  return report;
}

async function importToppers(rows, { dryRun, update }) {
  const report = { added: 0, kept: 0, updated: 0 };
  for (const [index, row] of rows.entries()) {
    const payload = {
      name: row.name,
      course: row.course,
      rank: row.rank,
      marks: row.marks,
      year: row.year,
      award: row.award,
      imageUrl: row.imageUrl || undefined,
      displayOrder: index,
      isActive: true,
    };
    const existing = await Topper.findOne({ name: payload.name, course: payload.course, year: payload.year });
    if (existing) {
      if (update) {
        for (const [key, value] of Object.entries(payload)) if (value !== undefined) existing[key] = value;
        if (!dryRun) await existing.save();
        report.updated += 1;
      } else {
        report.kept += 1;
      }
      continue;
    }
    if (dryRun) {
      report.added += 1;
      continue;
    }
    await Topper.create(payload);
    report.added += 1;
  }
  return report;
}

export async function importCollegeCatalog({ dryRun = true, update = false } = {}) {
  if (env.nodeEnv === 'production') throw new Error('Refusing to import the college catalog when NODE_ENV=production');

  const departments = legacyDepartments();
  const programmes = buildProgrammes();
  const subjects = subjectCatalog.subjects;

  if (!dryRun) {
    await Promise.all([Department.init(), Program.init(), Subject.init(), Topper.init()]);
  }

  const departmentReport = await importDepartments(departments, { dryRun, update });
  const programmeReport = await importProgrammes(programmes, departmentReport.ids, { dryRun, update });
  const subjectReport = await importSubjects(subjects, programmeReport.ids, { dryRun, update });
  const topperReport = await importToppers(pageExtras.toppers ?? [], { dryRun, update });

  return {
    dryRun,
    update,
    target: targetDescription(),
    departments: departmentReport,
    programmes: programmeReport,
    subjects: subjectReport,
    toppers: topperReport,
  };
}

export { buildProgrammes, legacyDepartments, legacyProgrammes };

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const dryRun = !process.argv.includes('--apply');
  const update = process.argv.includes('--update');
  (async () => {
    await mongoose.connect(env.mongodbUri, { serverSelectionTimeoutMS: 10000 });
    try {
      const report = await importCollegeCatalog({ dryRun, update });
      console.log(`Target database: ${report.target}`);
      console.log(dryRun ? 'Dry run only: nothing was written.' : 'Catalog import finished.');
      console.log(`  departments  ${report.departments.added} added, ${report.departments.kept} kept, ${report.departments.updated} updated`);
      console.log(`  programmes   ${report.programmes.added} added, ${report.programmes.kept} kept, ${report.programmes.updated} updated`);
      console.log(`  subjects     ${report.subjects.added} added, ${report.subjects.kept} kept, ${report.subjects.updated} updated`);
      console.log(`  toppers      ${report.toppers.added} added, ${report.toppers.kept} kept, ${report.toppers.updated} updated`);
      if (report.programmes.skipped.length) {
        console.warn('  Skipped programmes:');
        for (const line of report.programmes.skipped) console.warn(`    - ${line}`);
      }
      if (report.subjects.skipped.size) {
        console.warn(`  Subjects skipped for unknown programme codes: ${[...report.subjects.skipped].join(', ')}`);
      }
    } finally {
      await mongoose.connection.close();
    }
  })().catch((err) => {
    console.error('Importing the college catalog failed:', err.message);
    process.exit(1);
  });
}
