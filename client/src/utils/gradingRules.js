// The college's grading rules, for showing on screen. The server decides and stores the real result:
// keep these the same as GRADING in server/src/utils/constants.js.
export const MIN_INTERNAL_PERCENT = 35; // 14 out of 40
export const MIN_EXTERNAL_PERCENT = 40; // 24 out of 60

export const GRADE_BANDS = [
  { g: "O", min: 90, pts: 10, label: "Outstanding" },
  { g: "A+", min: 80, pts: 9, label: "Excellent" },
  { g: "A", min: 70, pts: 8, label: "Very good" },
  { g: "B+", min: 55, pts: 7, label: "Good" },
  { g: "B", min: 50, pts: 6, label: "Above average" },
  { g: "C", min: 45, pts: 5, label: "Average" },
  { g: "P", min: 40, pts: 4, label: "Pass" },
  { g: "F", min: 0, pts: 0, label: "Fail" },
];

export const gradeOf = (percent) => GRADE_BANDS.find((band) => percent >= band.min) || GRADE_BANDS.at(-1);

/** Lowest mark (in steps of half a mark) that passes a part with this maximum. */
export const passMark = (max, percent) => Math.ceil((max * percent * 2) / 100) / 2;

const isBlank = (value) => value === "" || value === null || value === undefined;

/**
 * Pass or fail of one subject while its marks are typed.
 * Returns "pass", "fail", or "pending" when marks are missing and nothing entered so far fails the subject.
 */
export function subjectStatus({ internal, external, absent, maxInternal, maxExternal }) {
  if (absent) return "fail";
  if (!isBlank(internal) && Number(internal) < passMark(maxInternal, MIN_INTERNAL_PERCENT)) return "fail";
  if (!isBlank(external) && Number(external) < passMark(maxExternal, MIN_EXTERNAL_PERCENT)) return "fail";
  return isBlank(internal) || isBlank(external) ? "pending" : "pass";
}
