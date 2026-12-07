import Program from '../models/Program.js';
import Subject from '../models/Subject.js';
import Student from '../models/Student.js';
import User from '../models/User.js';
import AcademicYear from '../models/AcademicYear.js';
import { notify } from './notificationService.js';
import { ACADEMIC_YEAR_STATUS, STUDENT_STATUS } from '../utils/constants.js';
import { DAY_NAMES, effectiveTimes, time12 } from '../utils/academic.js';

/*
 * In-app notifications when a HOD changes the timetable (existing Notification model + notify()).
 * Who hears about a change:
 *   the teacher of the lecture (and, when the teacher changes, both the previous and the new teacher);
 *   the active students of that class (program + current semester + division), only for the current academic year,
 *   because nobody studies in an older year's timetable any more.
 * Each person gets one notification per change. This never throws: a failure is logged and the timetable
 * change itself is kept.
 */

const TEACHER_LINK = '/teacher/timetable';
const STUDENT_LINK = '/student/timetable';
const escapeRegex = (text) => String(text).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Matches a stored division ignoring case and surrounding spaces ("a", " A " and "A" are the same division). */
export const divisionMatcher = (division) => new RegExp(`^\\s*${escapeRegex(String(division ?? '').trim())}\\s*$`, 'i');

const timeText = (slot) => {
  const t = effectiveTimes(slot);
  return `${time12(t.startTime)}–${time12(t.endTime)}`;
};
const when = (slot) => `${DAY_NAMES[slot.dayOfWeek]}, ${timeText(slot)}`;
const same = (a, b) => String(a ?? '') === String(b ?? '');

async function classStudents(slot) {
  const year = await AcademicYear.findById(slot.academicYearId).select('status').lean();
  if (!year || year.status !== ACADEMIC_YEAR_STATUS.CURRENT) return [];
  return Student.distinct('userId', {
    programId: slot.programId, currentSemester: slot.semester, division: divisionMatcher(slot.division), status: STUDENT_STATUS.ACTIVE,
  });
}

/**
 * kind: 'created' | 'updated'. before: the lecture before the change (updated only). after: the lecture now.
 * Returns the number of notifications saved (0 when nothing relevant changed).
 */
export async function notifyTimetableChange({ kind, before = null, after }) {
  try {
    const [subject, program, students] = await Promise.all([
      Subject.findById(after.subjectId).select('name code').lean(),
      Program.findById(after.programId).select('name').lean(),
      classStudents(after),
    ]);
    const subjectName = subject?.name || subject?.code || 'A lecture';
    const classText = [program?.name, `Semester ${after.semester}`, `Division ${after.division}`].filter(Boolean).join(' · ');
    const room = after.room ? ` · Room ${after.room}` : '';
    const messages = []; // [{ ids, title, message, link }]
    const toTeacher = (id, title) => messages.push({ ids: [id], title, message: `${classText}${room}`, link: TEACHER_LINK });
    const toStudents = (title) => students.length && messages.push({ ids: students, title, message: `${classText}${room}`, link: STUDENT_LINK });

    const reactivated = kind === 'updated' && before.isActive === false && after.isActive !== false;
    if (kind === 'created' || reactivated) {
      toTeacher(after.teacherUserId, `A lecture has been assigned to you: ${subjectName}, ${when(after)}.`);
      toStudents(`New lecture added: ${subjectName}, ${when(after)}, Division ${after.division}.`);
    } else if (before.isActive !== false && after.isActive === false) {
      const title = `Timetable update: ${subjectName} on ${DAY_NAMES[before.dayOfWeek]} (${timeText(before)}) has been removed.`;
      toTeacher(before.teacherUserId, title);
      toStudents(title);
    } else if (after.isActive !== false) {
      const teacherChanged = !same(before.teacherUserId, after.teacherUserId);
      const scheduleChanged = before.dayOfWeek !== after.dayOfWeek || timeText(before) !== timeText(after);
      const roomChanged = !same(before.room, after.room);
      if (teacherChanged) {
        toTeacher(before.teacherUserId, `Lecture reassigned: ${subjectName}, ${when(before)} is no longer assigned to you.`);
        toTeacher(after.teacherUserId, `A lecture has been assigned to you: ${subjectName}, ${when(after)}.`);
      } else if (scheduleChanged || roomChanged) {
        toTeacher(after.teacherUserId, scheduleChanged
          ? `Timetable updated: ${subjectName} has been rescheduled to ${when(after)}.`
          : `Timetable updated: ${subjectName} on ${when(after)} will now be in Room ${after.room || '(not set)'}.`);
      }
      if (scheduleChanged) {
        toStudents(`Timetable updated: ${subjectName} has been rescheduled to ${when(after)}.`);
      } else if (teacherChanged) {
        const teacher = await User.findById(after.teacherUserId).select('fullName').lean();
        toStudents(`Timetable updated: ${subjectName} on ${when(after)} will now be taken by ${teacher?.fullName || 'another teacher'}.`);
      } else if (roomChanged) {
        toStudents(`Timetable updated: ${subjectName} on ${when(after)} will now be in Room ${after.room || '(not set)'}.`);
      }
    }

    let saved = 0;
    for (const m of messages) saved += await notify(m.ids, { title: m.title.slice(0, 200), message: m.message, category: 'general', link: m.link });
    return saved;
  } catch (err) {
    console.error('[timetable] could not send timetable notifications:', err.message);
    return 0;
  }
}
