// Small rules shared by the college's printed documents (hall ticket, examination and admission fee receipts).

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

// A student may appear up to this many years after the normal length of the course (the "N + 2" rule).
const EXTRA_ATTEMPT_YEARS = 2;

/**
 * The examination month printed on a document, e.g. "Apr-2026": the month of the LAST paper (papers that start at the
 * end of March belong to the April examination), else the end of the exam period. null when neither is known.
 */
function examMonth({ schedule = [], examEndsAt } = {}) {
  const days = (schedule || []).map((s) => (s.date ? new Date(s.date).getTime() : NaN)).filter(Number.isFinite);
  const time = days.length ? Math.max(...days) : examEndsAt ? new Date(examEndsAt).getTime() : NaN;
  if (!Number.isFinite(time)) return null;
  const date = new Date(time);
  return `${MONTHS[date.getUTCMonth()]}-${date.getUTCFullYear()}`;
}

/** The syllabus pattern of a student: the year their batch started F.Y. (a direct S.Y. admission of 2026 is the 2025 batch). */
function patternYear(admissionYearLabel, yearOfStudy = 1) {
  const start = /^(\d{4})/.exec(String(admissionYearLabel || ''));
  return start ? Number(start[1]) - ((Number(yearOfStudy) || 1) - 1) : null;
}

/** "Apr-2029": the same month, in the last year the student may appear. null when a part is not known. */
function lastAttempt(month, pattern, durationYears) {
  if (!month || !pattern || !durationYears) return null;
  return `${month.slice(0, 3)}-${pattern + durationYears + EXTRA_ATTEMPT_YEARS}`;
}

const UNITS = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen',
  'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
function words(n) {
  if (n < 20) return UNITS[n];
  if (n < 100) return `${TENS[Math.floor(n / 10)]} ${UNITS[n % 10]}`.trim();
  for (const [size, name] of [[10000000, 'Crore'], [100000, 'Lakh'], [1000, 'Thousand'], [100, 'Hundred']]) {
    if (n >= size) return `${words(Math.floor(n / size))} ${name} ${words(n % size)}`.trim();
  }
  return '';
}

/** 228550 paise -> "Two Thousand Two Hundred Eighty Five And Fifty Paise". */
function amountInWords(paise) {
  const rupees = Math.floor((paise || 0) / 100);
  const rest = (paise || 0) % 100;
  return `${words(rupees) || 'Zero'}${rest ? ` And ${words(rest)} Paise` : ''}`;
}

/** Day, month, year and time of a moment in India, each as two digits (year: four). */
function indiaParts(value) {
  const date = value ? new Date(value) : null;
  if (!date || Number.isNaN(date.getTime())) return null;
  return Object.fromEntries(new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
  }).formatToParts(date).map((p) => [p.type, p.value]));
}

// The lines of the college's standard examination fee (Rs 2,285), as printed on its own fee receipt.
const STANDARD_EXAM_FEE_HEADS = [
  { key: 'formFee', label: 'Form Fee', amountPaise: 4000 },
  { key: 'capFee', label: 'CAP Fee', amountPaise: 17500 },
  { key: 'statementOfMarksFee', label: 'Statement of Marks Fee', amountPaise: 17500 },
  { key: 'examFee', label: 'Exam Fee', amountPaise: 162000 },
  { key: 'cieAssessment', label: 'CIE Assessment', amountPaise: 27500 },
];

export { MONTHS, examMonth, patternYear, lastAttempt, amountInWords, indiaParts, STANDARD_EXAM_FEE_HEADS };
