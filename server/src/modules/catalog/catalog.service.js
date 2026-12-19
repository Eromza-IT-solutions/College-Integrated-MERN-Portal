import Department from '../../models/Department.js';
import Program from '../../models/Program.js';
import Topper from '../../models/Topper.js';

// Fields the public website may see. The academic ids stay private; the page uses
// the legacy number (101, 201, 301 ...) or the department code in its links.
const departmentView = (d) => ({
  id: String(d._id),
  legacyId: d.legacyId || null,
  code: d.code,
  name: d.name,
  stream: d.stream || null,
  tagline: d.tagline || '',
  summary: d.summary || '',
  description: d.description || '',
  imageUrl: d.imageUrl || null,
  profileImageUrl: d.profileImageUrl || null,
  location: d.location || d.contact?.location || '',
  contact: {
    email: d.contact?.email || '',
    phone: d.contact?.phone || '',
    location: d.contact?.location || d.location || '',
  },
  hod: d.hod?.name
    ? {
      name: d.hod.name,
      education: d.hod.education || '',
      experience: d.hod.experience || '',
      email: d.hod.email || '',
      phone: d.hod.phone || '',
      imageUrl: d.hod.imageUrl || null,
    }
    : null,
  stats: (d.stats || []).map((s) => ({ label: s.label })),
  achievements: (d.achievements || []).map((a) => ({
    name: a.name,
    cls: a.cls || '',
    text: a.text || '',
    imageUrl: a.imageUrl || null,
  })),
  displayOrder: d.displayOrder || 0,
  programs: [],
  toppers: [],
});

const topperView = (t) => ({
  id: String(t._id),
  name: t.name,
  subName: t.subName || '',
  course: t.course || '',
  stream: t.stream || null,
  departmentId: t.departmentId ? String(t.departmentId) : null,
  academicYear: t.academicYear || '',
  semester: t.semester || '',
  rank: t.rank || '',
  marks: t.marks || '',
  year: t.year || '',
  award: t.award || '',
  imageUrl: t.imageUrl || null,
  displayOrder: t.displayOrder || 0,
});

const programView = (p) => ({
  id: String(p._id),
  code: p.code,
  name: p.name,
  level: p.level,
  faculty: p.faculty || null,
  durationYears: p.durationYears ?? null,
  displayDuration: p.displayDuration || '',
  note: p.note || '',
  description: p.description || '',
  specialisation: p.specialisation || '',
  displayOrder: p.displayOrder || 0,
  admissionContacts: (p.admissionContacts || []).map((contact) => ({
    name: contact.name || '',
    phone: contact.phone || '',
  })),
  departmentId: String(p.departmentId),
});

/**
 * The published academic catalog: active departments with their active programmes.
 * This is the only source the public department pages read.
 */
export async function publicCatalog({ stream } = {}) {
  const departmentFilter = { isActive: true };
  if (stream) departmentFilter.stream = stream;

  const departments = await Department.find(departmentFilter)
    .select('code name stream tagline summary description imageUrl profileImageUrl location contact hod stats achievements displayOrder legacyId')
    .sort({ displayOrder: 1, name: 1 })
    .lean();

  if (!departments.length) return { departments: [] };

  const ids = departments.map((d) => d._id);
  const [programs, toppers] = await Promise.all([
    Program.find({ departmentId: { $in: ids }, isActive: true })
      .select('code name departmentId level faculty durationYears displayDuration note description specialisation displayOrder admissionContacts')
      .sort({ displayOrder: 1, name: 1 })
      .lean(),
    Topper.find({ departmentId: { $in: ids }, isActive: true })
      .sort({ displayOrder: 1, academicYear: -1, year: -1, name: 1 })
      .lean(),
  ]);

  const byDepartment = new Map(departments.map((d) => [String(d._id), departmentView(d)]));
  for (const program of programs) {
    const target = byDepartment.get(String(program.departmentId));
    if (target) target.programs.push(programView(program));
  }
  for (const topper of toppers) {
    const target = byDepartment.get(String(topper.departmentId));
    if (target) target.toppers.push(topperView(topper));
  }

  return { departments: [...byDepartment.values()] };
}

/** One department by its public identifier: legacy number (101) first, then code (ENG). */
export async function publicDepartment(identifier) {
  const key = String(identifier || '').trim();
  if (!key) return null;
  const department = await Department.findOne({
    isActive: true,
    $or: [{ legacyId: key }, { code: key.toUpperCase() }],
  })
    .select('code name stream tagline summary description imageUrl profileImageUrl location contact hod stats achievements displayOrder legacyId')
    .lean();
  if (!department) return null;

  const programs = await Program.find({ departmentId: department._id, isActive: true })
    .select('code name departmentId level faculty durationYears displayDuration note description specialisation displayOrder admissionContacts')
    .sort({ displayOrder: 1, name: 1 })
    .lean();

  const toppers = await Topper.find({ departmentId: department._id, isActive: true })
    .sort({ displayOrder: 1, academicYear: -1, year: -1, name: 1 })
    .lean();

  return {
    ...departmentView(department),
    programs: programs.map(programView),
    toppers: toppers.map(topperView),
  };
}

/**
 * Stream toppers shown on the home page and on the faculty pages. Department
 * toppers are deliberately excluded here; they appear only inside their own
 * department profile. Toppers saved before streams existed (no stream) stay
 * visible on every stream page, as they always were.
 */
export async function publicToppers({ stream } = {}) {
  const filter = { isActive: true, departmentId: null };
  if (stream) filter.$or = [{ stream }, { stream: null }];
  const toppers = await Topper.find(filter)
    .sort({ displayOrder: 1, academicYear: -1, year: -1, name: 1 })
    .lean();
  return { toppers: toppers.map(topperView) };
}
