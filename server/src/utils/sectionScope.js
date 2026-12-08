import Program from '../models/Program.js';
import User from '../models/User.js';
import { getActor } from '../middleware/requirePermission.js';
import { STAFF_SECTION, SECTION_LEVELS } from './constants.js';

/*
 * Academic section limits (U.G. / P.G.) on top of the department scope.
 *
 * A Teacher or HOD registers with a section: ALL, UG or PG (User.academicSection, read from the database on
 * every request, never from the browser). When such a user acts with the "department" permission scope,
 * every academic record they reach must belong to a program of their department AND of their section:
 *   UG -> programs whose level is in SECTION_LEVELS.UG     PG -> SECTION_LEVELS.PG     ALL -> both
 * Users with "all" scope (Super Admin, other admins) and "own" scope are not changed here.
 * An account without a section (created before sections existed) counts as ALL.
 */

const { ALL, UG, PG } = STAFF_SECTION;
const MATCH_NOTHING = Object.freeze({ _id: { $in: [] } });

/** ALL, UG or PG. Anything else (missing, legacy free text) is ALL. */
export const normalizeSection = (section) => (section === UG || section === PG ? section : ALL);

/** UG or PG for a program level. */
export const sectionOfLevel = (level) => (SECTION_LEVELS.PG.includes(level) ? PG : UG);

/** The program levels a section may reach, or null for ALL. */
export const levelsOf = (section) => {
  const s = normalizeSection(section);
  return s === ALL ? null : [...SECTION_LEVELS[s]];
};

/** May someone of `staffSection` work with a program of `programLevel`? */
export const sectionAllowsLevel = (staffSection, programLevel) => {
  const levels = levelsOf(staffSection);
  return !levels || levels.includes(programLevel);
};

/** Do two staff sections share at least one of UG / PG? (ALL shares with everything.) */
export const sectionsOverlap = (a, b) => {
  const x = normalizeSection(a);
  const y = normalizeSection(b);
  return x === ALL || y === ALL || x === y;
};

/** Staff sections that overlap with `section` (a Mongo $in list; null also matches accounts without a section). */
export const overlappingSections = (section) => {
  const s = normalizeSection(section);
  return s === ALL ? null : [s, ALL, null];
};

/** The caller's section when it limits this request (department scope and UG/PG), else null. */
export function restrictedSection(req) {
  if (req.permission?.scope !== 'department') return null;
  const s = normalizeSection(getActor(req)?.section);
  return s === ALL ? null : s;
}

/** Filter for Program queries: { level: { $in: [...] } } or {}. */
export function programLevelFilter(req) {
  const s = restrictedSection(req);
  return s ? { level: { $in: levelsOf(s) } } : {};
}

/** Ids of the department programs the caller's section may reach, or null when the section does not limit. */
export async function sectionProgramIds(req) {
  const s = restrictedSection(req);
  if (!s) return null;
  const { departmentId } = getActor(req);
  if (!departmentId) return [];
  return Program.distinct('_id', { departmentId, level: { $in: levelsOf(s) } });
}

/** Filter for records that carry a program: { [field]: { $in: ids } } or {}. */
export async function sectionProgramFilter(req, field = 'programId') {
  const ids = await sectionProgramIds(req);
  return ids ? { [field]: { $in: ids } } : {};
}

/** Is this program (document with a level, or an id) inside the caller's section? */
export async function isProgramInSection(req, program) {
  const s = restrictedSection(req);
  if (!s) return true;
  if (!program) return false;
  const doc = program.level ? program : await Program.findById(program._id || program).select('level').lean();
  return !!doc && levelsOf(s).includes(doc.level);
}

/**
 * Ids of the department's teachers and HODs whose section overlaps the caller's, or null when the section
 * does not limit. Used for staff records (teacher list, leaves, duties, faculty attendance).
 */
export async function sectionStaffIds(req) {
  const s = restrictedSection(req);
  if (!s) return null;
  const { departmentId } = getActor(req);
  if (!departmentId) return [];
  return User.distinct('_id', { departmentId, role: { $in: ['teacher', 'hod'] }, academicSection: { $in: overlappingSections(s) } });
}

/** Filter for staff records: { [field]: { $in: ids } } or {}. */
export async function sectionStaffFilter(req, field = 'userId') {
  const ids = await sectionStaffIds(req);
  return ids ? { [field]: { $in: ids } } : {};
}

/** Is this staff member (a user id) inside the caller's section? */
export async function isStaffInSection(req, userId) {
  const ids = await sectionStaffIds(req);
  return !ids || ids.some((id) => String(id) === String(userId?._id || userId));
}

export { MATCH_NOTHING };
