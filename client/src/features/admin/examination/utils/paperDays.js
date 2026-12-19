// Places the papers of a new exam session on the timetable: one paper a day from the first paper day, Sundays and
// days that already have a paper skipped, each 10:00-13:00. The Exam Admin then adjusts dates, times and rooms on
// the Exam Timetables page. Days are plain calendar days ("YYYY-MM-DD"), counted in UTC so the time zone cannot
// shift them.

export const PAPER_START = "10:00";
export const PAPER_END = "13:00";

const DAY_MS = 24 * 60 * 60 * 1000;
const toDate = (day) => new Date(`${day}T00:00:00.000Z`);
const toDay = (date) => date.toISOString().slice(0, 10);
const shown = (day) => toDate(day).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" });

/** The free exam days from `from` to `to` (both included): no Sundays, none of `takenDays`. */
function freeDays(from, to, takenDays) {
  const taken = new Set(takenDays);
  const days = [];
  for (let time = toDate(from).getTime(); time <= toDate(to).getTime(); time += DAY_MS) {
    const date = new Date(time);
    const day = toDay(date);
    if (date.getUTCDay() !== 0 && !taken.has(day)) days.push(day);
  }
  return days;
}

/**
 * One paper per subject, in the given order, on the free days from `from` to `to`.
 * Throws an Error with a message for the Exam Admin when there are fewer free days than papers.
 */
export function placePapers(subjectIds, { from, to, takenDays = [] }) {
  if (subjectIds.length === 0) return [];
  const days = freeDays(from, to, takenDays);
  if (days.length < subjectIds.length) {
    const free = days.length === 1 ? "1 exam day (Sundays excluded) is" : `${days.length} exam days (Sundays excluded) are`;
    throw new Error(
      `Only ${free} free between ${shown(from)} and ${shown(to)} for ${subjectIds.length} papers. Choose a later Papers end date or fewer subjects.`,
    );
  }
  return subjectIds.map((subjectId, index) => ({ subjectId, date: days[index], startTime: PAPER_START, endTime: PAPER_END }));
}
