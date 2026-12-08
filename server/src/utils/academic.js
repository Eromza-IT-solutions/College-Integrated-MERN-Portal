import { PROGRAM_YEARS, YEAR_LABELS } from './constants.js';

/** First semester of a year of study: year 1 starts at semester 1, year 2 at semester 3, year 3 at semester 5 ... */
const firstSemesterOf = (yearOfStudy) => (yearOfStudy - 1) * 2 + 1;
/** The year of study a semester belongs to: semesters 1-2 are year 1, 3-4 year 2 ... */
const yearOfSemester = (semester) => Math.ceil(semester / 2);

/* ---- Weekly timetable ---- */
// Lectures run Monday (1) to Saturday (6). Sunday (7) is the weekly holiday: no lecture may be on it.
const TEACHING_DAYS = Object.freeze([1, 2, 3, 4, 5, 6]);
const SUNDAY = 7;
const DAY_NAMES = Object.freeze(['', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']);

/**
 * Times of a lecture saved without start / end time. This is the mapping the timetable pages have always used:
 * period 1 = 09:00-10:00, period 2 = 10:00-11:00 ... period 12 = 20:00-21:00 (one hour per period from 09:00).
 * The client has the same mapping in client/src/utils/periodTimes.js.
 */
const pad2 = (n) => String(n).padStart(2, '0');
const defaultPeriodTimes = (period) => ({ startTime: `${pad2(8 + Number(period))}:00`, endTime: `${pad2(9 + Number(period))}:00` });

/** The real times of a lecture: the saved ones, or the period's default times when none were saved. */
function effectiveTimes(slot) {
  const fallback = defaultPeriodTimes(slot.period);
  return { startTime: slot.startTime || fallback.startTime, endTime: slot.endTime || fallback.endTime };
}

/** "09:30" -> "9:30 AM" */
function time12(hhmm) {
  const [h, m] = String(hhmm).split(':').map(Number);
  return `${((h + 11) % 12) + 1}:${pad2(m || 0)} ${h >= 12 ? 'PM' : 'AM'}`;
}

/**
 * The class a semester belongs to, named the way the college does: "F.Y. B.C.A." for semester 1-2 of a degree,
 * "II M.Com." for a master's second year. A one-year programme is just its name. Same names as the HOD timetable.
 */
function classNameOf(program, semester) {
  if (!program) return `Semester ${semester}`;
  const duration = program.durationYears ?? PROGRAM_YEARS[program.level] ?? 1;
  if (duration <= 1) return program.name;
  const year = yearOfSemester(Number(semester) || 1);
  const label = (YEAR_LABELS[program.level] ?? [])[year - 1] ?? `Year ${year}`;
  return `${label} ${program.name}`;
}

export { classNameOf, firstSemesterOf, yearOfSemester, TEACHING_DAYS, SUNDAY, DAY_NAMES, defaultPeriodTimes, effectiveTimes, time12 };
