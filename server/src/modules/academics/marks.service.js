import AppError from '../../utils/AppError.js';
import Marks from '../../models/Marks.js';
import Timetable from '../../models/Timetable.js';
import { AUDIT_OUTCOME, REVIEW_STATUS, ROLES } from '../../utils/constants.js';
import { getActor } from '../../middleware/requirePermission.js';
import { scopeFilter } from '../../utils/scope.js';
import { sectionProgramFilter } from '../../utils/sectionScope.js';
import { auditSafe } from '../../services/auditService.js';
import { recordRevision } from '../../services/revisionService.js';
import { both, clean, isStudent, skipOf, studentOfActor } from './academics.helpers.js';

// Internal marks (test, assignment, practical...). Flow: draft -> submitted -> HOD approve / return.

// Ek component ke marks, kai students ke liye ek saath.
// Har student alag save hota hai: ek galat entry (jaise obtained > outOf) baaki ko nahi rokti, wo "failed" list me aati hai.
async function enterMarks(req, body) {
  const actor = getActor(req);
  const { subjectId, semester, academicYearId, component, outOf, entries } = body;

  // Subject nahi padhate to poori request 403 (har entry ko fail dikhane se behtar).
  if (!(await Timetable.teaches({ teacherUserId: actor.id, subjectId, semester, academicYearId }))) {
    throw new AppError('You can enter marks only for the subjects you teach', 403);
  }

  // Read what is there now once, so every corrected entry keeps the version it replaced.
  const beforeRows = await Marks.find({
    studentId: { $in: entries.map((e) => e.studentId) }, subjectId, semester, academicYearId, component: String(component || '').trim(),
  }).lean();
  const beforeOf = new Map(beforeRows.map((r) => [String(r.studentId), r]));

  const saved = [];
  const failed = [];
  for (const e of entries) {
    try {
      const row = await Marks.enter({ studentId: e.studentId, subjectId, semester, academicYearId, component, obtained: e.obtained, outOf, byUserId: actor.id });
      const before = beforeOf.get(String(e.studentId)) || null;
      await recordRevision({
        entityType: 'marks', entityId: row._id, action: before ? 'marksUpdated' : 'marksEntered',
        byUserId: actor.id, before, after: row,
      });
      saved.push({ markId: row._id, studentId: e.studentId, obtained: row.obtained, outOf: row.outOf, status: row.status });
    } catch (err) {
      if (!err.isOperational && err.name !== 'ValidationError') throw err; // asli bug ho to chhupana nahi
      failed.push({ studentId: e.studentId, message: err.message });
    }
  }
  await auditSafe(req, { action: 'marksEntered', entityType: 'marks', details: { subjectId, semester, component, outOf, saved: saved.length, failed: failed.length } });
  return { saved, failed };
}

// Teacher apne draft / returned marks approval ke liye bhejta hai. Sirf apni entries hi jaati hain (model filter karta hai).
async function submitMarks(req, { ids }) {
  const actor = getActor(req);
  const beforeRows = await Marks.find({ _id: { $in: ids } }).lean();
  const result = await Marks.submitMany(ids, { byUserId: actor.id });
  const afterRows = await Marks.find({ _id: { $in: ids } }).lean();
  const afterOf = new Map(afterRows.map((r) => [String(r._id), r]));
  for (const before of beforeRows) {
    const after = afterOf.get(String(before._id));
    if (after && after.status !== before.status) {
      await recordRevision({ entityType: 'marks', entityId: before._id, action: 'marksSubmitted', byUserId: actor.id, before, after });
    }
  }
  await auditSafe(req, { action: 'marksSubmitted', entityType: 'marks', details: { requested: ids.length, ...result } });
  return result;
}

// HOD approve / return karta hai. The department check is inside Marks.decideMany, so a model call
// cannot approve marks of a department the HOD does not belong to.
async function decideMarks(req, { ids, approve, note }) {
  const actor = getActor(req);
  // A U.G. / P.G. HOD decides only marks of their own section's programs; the rest count as skipped.
  const sectionFilter = await sectionProgramFilter(req);
  const allowedIds = sectionFilter.programId ? (await Marks.distinct('_id', { _id: { $in: ids }, ...sectionFilter })) : ids;
  const beforeRows = allowedIds.length ? await Marks.find({ _id: { $in: allowedIds } }).lean() : [];
  const { decided } = await Marks.decideMany(allowedIds, { approve, byUserId: actor.id, note, departmentId: actor.departmentId });
  const afterRows = allowedIds.length ? await Marks.find({ _id: { $in: allowedIds } }).lean() : [];
  const afterOf = new Map(afterRows.map((r) => [String(r._id), r]));
  for (const before of beforeRows) {
    const after = afterOf.get(String(before._id));
    if (after && after.status !== before.status) {
      await recordRevision({
        entityType: 'marks', entityId: before._id, action: approve ? 'marksApproved' : 'marksReturned',
        byUserId: actor.id, before, after,
      });
    }
  }
  const result = { decided, skipped: ids.length - decided };
  await auditSafe(req, {
    action: approve ? 'marksApproved' : 'marksReturned', entityType: 'marks',
    outcome: decided === 0 ? AUDIT_OUTCOME.DENIED : AUDIT_OUTCOME.SUCCESS,
    details: { requested: ids.length, ...result, note: note || null },
  });
  return result;   // <- ye line zaroor honi chahiye
}

// Marks dekhna.
//   student  -> sirf apne, aur sirf APPROVED (draft / submitted student ko nahi dikhte)
//   teacher  -> jo usne khud enter kiye
//   hod      -> apne department ke
//   examAdmin-> sab, par sirf approved
//   superAdmin -> sab
async function markScope(req) {
  const actor = getActor(req);
  if (isStudent(req)) {
    const student = await studentOfActor(req);
    return { studentId: student._id, status: REVIEW_STATUS.APPROVED };
  }
  if (actor.role === ROLES.EXAM_ADMIN) return { status: REVIEW_STATUS.APPROVED };
  return { ...scopeFilter(req, { ownerField: 'enteredByUserId' }), ...(await sectionProgramFilter(req)) };
}

async function listMarks(req, q) {
  const client = clean({ subjectId: q.subjectId, semester: q.semester, academicYearId: q.academicYearId, studentId: q.studentId, status: q.status });
  const filter = both(client, await markScope(req));
  const [rows, total] = await Promise.all([
    Marks.find(filter).sort({ component: 1, createdAt: -1, _id: -1 }).skip(skipOf(q)).limit(q.limit)
      .populate('subjectId', 'code name').populate('studentId', 'enrollmentNumber rollNumber').lean(),
    Marks.countDocuments(filter),
  ]);
  return { rows, total, page: q.page, limit: q.limit };
}

async function getMark(req, id) {
  const row = await Marks.findOne(both({ _id: id }, await markScope(req)))
    .populate('subjectId', 'code name')
    .populate('studentId', 'enrollmentNumber rollNumber')
    .lean();
  if (!row) throw new AppError('Marks not found', 404, undefined, 'NOT_FOUND');
  return row;
}

export { enterMarks, submitMarks, decideMarks, listMarks, getMark };
