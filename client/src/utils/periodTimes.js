// The one place the client turns a timetable period into clock times.
// Must match the server (server/src/utils/academic.js defaultPeriodTimes): period p runs (8+p):00 to (9+p):00,
// so period 1 is 09:00-10:00 and period 12 is 20:00-21:00. Saved start/end times always win.
const pad2 = (n) => String(n).padStart(2, "0");

export const TEACHING_DAYS = [1, 2, 3, 4, 5, 6]; // Monday to Saturday; Sunday is a holiday

export function defaultPeriodTimes(period) {
  const p = Number(period) || 1;
  return { start: `${pad2(8 + p)}:00`, end: `${pad2(9 + p)}:00` };
}

/** { start, end } of a timetable slot: its saved times, or the period's default for whichever is missing. */
export function slotTimes(slot = {}) {
  const fallback = defaultPeriodTimes(slot.period);
  return { start: slot.startTime || fallback.start, end: slot.endTime || fallback.end };
}

/** "09:30" -> 570 */
export function toMinutes(hhmm) {
  const [h, m] = String(hhmm || "0:0").split(":").map(Number);
  return (h || 0) * 60 + (m || 0);
}

/** "13:05" -> "1:05 PM" */
export function to12h(hhmm) {
  const [h, m] = String(hhmm || "0:0").split(":").map(Number);
  return `${((h + 11) % 12) + 1}:${pad2(m || 0)} ${h >= 12 ? "PM" : "AM"}`;
}

/** Distinct time ranges in start order, for the rows of a week grid. Each: { key: "09:30-10:30", start, end }. */
export function timeRows(entries) {
  const map = new Map();
  entries.forEach(({ start, end }) => { const key = `${start}-${end}`; if (!map.has(key)) map.set(key, { key, start, end }); });
  return [...map.values()].sort((a, b) => toMinutes(a.start) - toMinutes(b.start) || toMinutes(a.end) - toMinutes(b.end));
}
