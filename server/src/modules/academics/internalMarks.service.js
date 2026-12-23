import Marks from '../../models/Marks.js';
import Result from '../../models/Result.js';
import SubjectAllocation from '../../models/SubjectAllocation.js';
import Timetable from '../../models/Timetable.js';
import { GRADING, INTERNAL_MARKS_SOURCE as SOURCE, REVIEW_STATUS } from '../../utils/constants.js';

// Where the internal marks of a result sheet come from. The Examination Admin does not type them:
//   teacher  - the teacher's marks for this subject, approved by the HOD
//   waiting  - a teacher has the subject, but the marks are not entered (waitingFor "teacher") or not approved ("hod") yet
//   default  - nobody teaches the subject this year: 30 out of 40, which the Examination Admin may change
//   previous - backlog paper: internal marks the student already passed with are kept
//   manual   - backlog paper whose internal part was failed: the Examination Admin enters the new marks

const halfMark = (value) => Math.round(value * 2) / 2;
const passes = (marks, max) => marks != null && marks * 100 >= GRADING.minCiePercent * max;

/** The teacher's components added up to the subject's maximum, or what they are still waiting for. */
function teacherTotal(rows, max) {
  const outOf = rows.reduce((sum, r) => sum + r.outOf, 0);
  if (outOf < Math.min(max, GRADING.defaultMaxInternal)) return { waitingFor: 'teacher' };
  if (rows.some((r) => r.status === REVIEW_STATUS.DRAFT || r.status === REVIEW_STATUS.RETURNED)) return { waitingFor: 'teacher' };
  if (rows.some((r) => r.status !== REVIEW_STATUS.APPROVED)) return { waitingFor: 'hod' };
  return { marks: halfMark((rows.reduce((sum, r) => sum + r.obtained, 0) * max) / outOf) };
}

/**
 * The internal marks of every subject on a result sheet: [{ subjectId, source, marks, waitingFor }].
 * marks is null while waiting, and for "manual". The sheet must have its academicYearId (see Result.classOfExam).
 */
async function internalMarksFor(sheet) {
  const { studentId, academicYearId } = sheet;
  const subjectIds = sheet.lines.map((l) => l.subjectId);
  const ofYear = { academicYearId, subjectId: { $in: subjectIds } };
  const [markRows, allocated, onTimetable, earlier] = await Promise.all([
    Marks.find({ studentId, subjectId: { $in: subjectIds } }).lean(),
    SubjectAllocation.distinct('subjectId', ofYear),
    Timetable.distinct('subjectId', { ...ofYear, isActive: true }),
    sheet.lines.some((l) => l.isBacklog)
      ? Result.find({ studentId, isPublished: true, _id: { $ne: sheet._id } }).sort({ publishedAt: -1 }).select('lines').lean()
      : [],
  ]);
  const taught = new Set([...allocated, ...onTimetable].map(String));

  return sheet.lines.map((line) => {
    const id = String(line.subjectId);
    const max = line.maxInternal;
    const of = (source, marks = null, waitingFor = null) => ({ subjectId: id, source, marks, waitingFor });
    const nobodyTeaches = () => of(SOURCE.DEFAULT, halfMark(max * GRADING.defaultInternalShare));
    const rows = markRows.filter((m) => String(m.subjectId) === id);
    const thisYear = rows.filter((m) => String(m.academicYearId) === String(academicYearId));

    if (line.isBacklog) {
      const current = teacherTotal(thisYear, max);
      if (thisYear.length && passes(current.marks, max)) return of(SOURCE.TEACHER, current.marks);
      const before = earlier.flatMap((r) => r.lines).find((l) => String(l.subjectId) === id && l.internalMarks != null);
      if (before && passes(before.internalMarks, before.maxInternal)) return of(SOURCE.PREVIOUS, halfMark((before.internalMarks * max) / (before.maxInternal || 1)));
      return before || rows.length || taught.has(id) ? of(SOURCE.MANUAL) : nobodyTeaches();
    }
    if (!thisYear.length) return taught.has(id) ? of(SOURCE.WAITING, null, 'teacher') : nobodyTeaches();
    const total = teacherTotal(thisYear, max);
    return total.waitingFor ? of(SOURCE.WAITING, null, total.waitingFor) : of(SOURCE.TEACHER, total.marks);
  });
}

/** The internal marks to save for one entry: fetched ones win over what was sent; only default and manual ones can be typed. */
function internalMarksToSave(found, typed) {
  if (found.source === SOURCE.MANUAL) return typed;
  if (found.source === SOURCE.DEFAULT) return typed ?? found.marks;
  return found.marks ?? undefined;
}

export { internalMarksFor, internalMarksToSave };
