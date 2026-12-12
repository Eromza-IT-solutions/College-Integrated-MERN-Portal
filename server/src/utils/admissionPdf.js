import { PAGE_WIDTH, PAGE_HEIGHT, buildPdfPages } from './pdf.js';

/**
 * The admission form PDF, in the same six-page format as the college's printed form:
 *   1. Registration information, student's information and previous year's details.
 *   2. Subjects chosen and the student's signature.
 *   3. Admission rules and regulations, with the parent's name and address.
 *   4. Anti-drug declaration (always attached).
 *   5. Undertaking by parent (always attached).
 *   6. Undertaking by student (always attached).
 *
 * The layout is drawn directly in PDF operators so the server keeps its zero-dependency PDF writer.
 */

const MARGIN = 38;
const LEFT = MARGIN;
const RIGHT = PAGE_WIDTH - MARGIN;
const CONTENT_WIDTH = RIGHT - LEFT;
const LINE = 0.4;
const GRID = [0.78, 0.8, 0.86];
const INK = [0.08, 0.09, 0.16];
const MUTED = [0.35, 0.37, 0.45];
const NAVY = [0.06, 0.11, 0.34];
const BAR = [0.91, 0.93, 0.98];

const COLLEGE_LINES = [
  "M.C.E. SOCIETY'S",
  'ABEDA INAMDAR SENIOR COLLEGE OF ARTS, SCIENCE & COMMERCE, (AUTONOMOUS)',
  'Affiliated to Savitribai Phule Pune University',
  "(Accredated with 'A' grade by NAAC)",
  '2390-B, K.B. Hidaytullah Road, Azam Campus, Camp, Pune - 411001',
  'Tel:020-26446970, (R) 26448629, Fax : 26457577, Email ID : prin-aisc@azamcampus.org',
];

const YEAR_WORDS = ['', 'F.Y.', 'S.Y.', 'T.Y.', 'Fourth Year', 'Fifth Year', 'Sixth Year'];
const LEVEL_WORDS = {
  Undergraduate: 'U.G.',
  'Post Graduate': 'P.G.',
  'Ph.D.': 'Ph.D.',
  'Post-Doctoral': 'Post-Doctoral',
  'UG Diploma': 'U.G. Diploma',
  'PG Diploma': 'P.G. Diploma',
  'Certificate Course': 'Certificate',
};
const GROUP_ORDER = ['major', 'minor', 'openElective', 'vsc', 'sec', 'aec', 'iks', 'vec', 'ccProject'];
const GROUP_LABELS = {
  major: 'Major',
  minor: 'Minor',
  openElective: 'Open Elective',
  vsc: 'VSC',
  sec: 'SEC',
  aec: 'AEC',
  iks: 'IKS',
  vec: 'VEC',
  ccProject: 'CC Project',
};

function safeText(value) {
  return String(value == null ? '' : value)
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u20B9/g, 'Rs.')
    .replace(/[^\x20-\x7E]/g, '?');
}

function escapeText(value) {
  return safeText(value).replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
}

function textWidth(value, size, bold = false) {
  let width = 0;
  for (const ch of safeText(value)) {
    if (ch === ' ') width += 0.28;
    else if ("il.,:;!'`|".includes(ch)) width += 0.28;
    else if ('mwMW@%'.includes(ch)) width += 0.86;
    else if (ch >= 'A' && ch <= 'Z') width += 0.69;
    else if (ch >= '0' && ch <= '9') width += 0.56;
    else width += 0.52;
  }
  return width * size * (bold ? 1.06 : 1);
}

function text(x, y, value, { size = 8.4, font = 'F1', color = INK } = {}) {
  const rgb = color.map((n) => n.toFixed(3)).join(' ');
  return `q ${rgb} rg BT /${font} ${size} Tf 1 0 0 1 ${x.toFixed(2)} ${(PAGE_HEIGHT - y).toFixed(2)} Tm (${escapeText(value)}) Tj ET Q`;
}

function line(x1, y1, x2, y2, { width = LINE, color = GRID } = {}) {
  const rgb = color.map((n) => n.toFixed(3)).join(' ');
  return `q ${rgb} RG ${width} w ${x1.toFixed(2)} ${(PAGE_HEIGHT - y1).toFixed(2)} m ${x2.toFixed(2)} ${(PAGE_HEIGHT - y2).toFixed(2)} l S Q`;
}

function box(x, y, w, h, color = BAR) {
  const rgb = color.map((n) => n.toFixed(3)).join(' ');
  return `q ${rgb} rg ${x.toFixed(2)} ${(PAGE_HEIGHT - y - h).toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)} re f Q`;
}

function wrap(value, maxWidth, size, bold = false) {
  const source = safeText(value);
  if (!source) return [''];
  const words = source.split(/\s+/);
  const lines = [];
  let current = '';
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (textWidth(candidate, size, bold) <= maxWidth) {
      current = candidate;
      continue;
    }
    if (current) lines.push(current);
    if (textWidth(word, size, bold) <= maxWidth) {
      current = word;
      continue;
    }
    let piece = '';
    for (const ch of word) {
      if (textWidth(piece + ch, size, bold) > maxWidth && piece) {
        lines.push(piece);
        piece = ch;
      } else {
        piece += ch;
      }
    }
    current = piece;
  }
  if (current) lines.push(current);
  return lines.length ? lines : [''];
}

const valueOf = (value) => (value === undefined || value === null || value === '' ? '-' : String(value));
const upper = (value) => (value ? String(value).toUpperCase() : value);
const money = (paise) => Number(((Number(paise) || 0) / 100).toFixed(2)).toLocaleString('en-IN', { minimumFractionDigits: 2 });

function day(value) {
  if (!value) return '-';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return valueOf(value);
  const dd = String(date.getDate()).padStart(2, '0');
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  return `${dd}/${mm}/${date.getFullYear()}`;
}

function stamp(value) {
  if (!value) return '-';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return valueOf(value);
  const time = date.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true });
  return `${day(date)} ${time}`;
}

function addressText(address = {}, { pincode = true } = {}) {
  return [address.line1, address.line2, address.location, address.taluka, address.district, address.state, pincode ? address.pincode : '']
    .filter(Boolean)
    .join(', ') || '-';
}

function roman(number) {
  const n = Number(number) || 0;
  const table = [[10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']];
  let out = '';
  let left = n;
  for (const [v, s] of table) {
    while (left >= v) {
      out += s;
      left -= v;
    }
  }
  return out || valueOf(number);
}

function drawHeader(ops) {
  let y = 46;
  const sizes = [10, 11, 8, 7.6, 7.6, 7];
  const fonts = ['F2', 'F2', 'F1', 'F1', 'F1', 'F1'];
  COLLEGE_LINES.forEach((textLine, index) => {
    const size = sizes[index];
    const font = fonts[index];
    const x = (PAGE_WIDTH - textWidth(textLine, size, font === 'F2')) / 2;
    ops.push(text(x, y, textLine, { size, font }));
    y += index === 0 ? 12 : 10;
  });
  ops.push(line(LEFT, y + 2, RIGHT, y + 2, { width: 1, color: [0.15, 0.17, 0.28] }));
  return y + 12;
}

function centre(ops, y, value, size = 9, font = 'F1', color = INK) {
  const x = (PAGE_WIDTH - textWidth(value, size, font === 'F2')) / 2;
  ops.push(text(x, y, value, { size, font, color }));
  return y;
}

function sectionBar(ops, y, title) {
  const height = 15;
  ops.push(box(LEFT, y, CONTENT_WIDTH, height));
  ops.push(text(LEFT + 5, y + 10.6, title, { size: 8, font: 'F2', color: NAVY }));
  return y + height + 4;
}

function drawRow(ops, y, label, value, { labelWidth = 150, size = 8, leading = 9.8 } = {}) {
  const lines = wrap(valueOf(value), CONTENT_WIDTH - labelWidth - 10, size);
  ops.push(text(LEFT + 4, y + 8.4, label, { size: 7.9, font: 'F2', color: [0.20, 0.22, 0.31] }));
  lines.forEach((part, index) => ops.push(text(LEFT + labelWidth, y + 8.4 + index * leading, part, { size })));
  const rowHeight = Math.max(11.6, 2 + lines.length * leading);
  ops.push(line(LEFT, y + rowHeight, RIGHT, y + rowHeight));
  return y + rowHeight;
}

function paragraph(ops, y, value, { x = LEFT, width = CONTENT_WIDTH, size = 8.2, leading = 10, font = 'F1', color = INK } = {}) {
  const lines = wrap(value, width, size, font === 'F2');
  lines.forEach((part, index) => ops.push(text(x, y + index * leading, part, { size, font, color })));
  return y + lines.length * leading;
}

function numberedRule(ops, y, number, value, { size = 8, leading = 9.7, indent = 16 } = {}) {
  const lines = wrap(value, CONTENT_WIDTH - indent, size);
  ops.push(text(LEFT + 2, y, `${number}.`, { size, font: 'F2' }));
  lines.forEach((part, index) => ops.push(text(LEFT + indent, y + index * leading, part, { size })));
  return y + lines.length * leading + 1.4;
}

function pairRow(ops, y, leftLabel, leftValue, rightLabel, rightValue, { half = CONTENT_WIDTH / 2, size = 8 } = {}) {
  const split = LEFT + half;
  ops.push(text(LEFT + 4, y + 8.4, leftLabel, { size: 7.9, font: 'F2', color: [0.20, 0.22, 0.31] }));
  ops.push(text(split + 4, y + 8.4, rightLabel, { size: 7.9, font: 'F2', color: [0.20, 0.22, 0.31] }));
  ops.push(text(LEFT + 92, y + 8.4, valueOf(leftValue), { size }));
  ops.push(text(split + 92, y + 8.4, valueOf(rightValue), { size }));
  ops.push(line(LEFT, y + 12.4, RIGHT, y + 12.4));
  ops.push(line(split, y, split, y + 12.4));
  return y + 13;
}

function subjectTable(ops, y, subjects = []) {
  const columns = [
    { label: 'Sr.', width: 26 },
    { label: 'Sem.', width: 34 },
    { label: 'Subject Group', width: 66 },
    { label: 'Subject (Code - Name)', width: CONTENT_WIDTH - 26 - 34 - 66 },
  ];
  const headerHeight = 16;
  ops.push(box(LEFT, y, CONTENT_WIDTH, headerHeight, [0.94, 0.95, 0.98]));
  let x = LEFT;
  columns.forEach((col) => {
    ops.push(text(x + 4, y + 11, col.label, { size: 7.5, font: 'F2', color: NAVY }));
    ops.push(line(x, y, x, y + headerHeight));
    x += col.width;
  });
  ops.push(line(RIGHT, y, RIGHT, y + headerHeight));
  ops.push(line(LEFT, y, RIGHT, y));
  ops.push(line(LEFT, y + headerHeight, RIGHT, y + headerHeight));
  y += headerHeight;

  const rows = subjects.length ? subjects : [];
  if (!rows.length) rows.push({ empty: true });
  rows.forEach((subject, index) => {
    const rowHeight = subject.empty ? 22 : 12;
    const subjectLabel = [valueOf(subject.code), valueOf(subject.name)]
      .filter((part) => part !== '-')
      .join(' - ') || '-';
    const values = subject.empty
      ? ['', '', '', 'No subjects chosen.']
      : [
          String(index + 1),
          roman(subject.semester),
          GROUP_LABELS[subject.category] || valueOf(subject.category),
          subjectLabel,
        ];
    let colX = LEFT;
    values.forEach((value, colIndex) => {
      ops.push(text(colX + 4, y + 8.4, value, { size: 7.8 }));
      ops.push(line(colX, y, colX, y + rowHeight));
      colX += columns[colIndex].width;
    });
    ops.push(line(RIGHT, y, RIGHT, y + rowHeight));
    ops.push(line(LEFT, y + rowHeight, RIGHT, y + rowHeight));
    y += rowHeight;
  });
  return y;
}

function signatureArea(ops, y, application) {
  const student = application.student || {};
  const name = upper(student.fullName) || [student.firstName, student.middleName, student.surname].filter(Boolean).join(' ') || '-';
  const leftX = LEFT + 14;
  const rightX = RIGHT - 220;
  ops.push(text(leftX, y + 10, "Student's Uploaded Signature", { size: 7.6, font: 'F2', color: MUTED }));
  ops.push(text(leftX, y + 22, 'Signature on file', { size: 7.6, color: MUTED }));

  ops.push(line(rightX, y + 44, rightX + 190, y + 44, { width: 0.6, color: [0.25, 0.27, 0.36] }));
  ops.push(text(rightX + 58, y + 55, "Student's Signature", { size: 7.8, font: 'F2' }));
  ops.push(text(rightX, y + 67, name, { size: 7.8, font: 'F2' }));
  return y + 76;
}

function applicationRows(application, context) {
  const student = application.student || {};
  const parent = application.parent || {};
  const address = student.address || {};
  const parentAddress = parent.address || {};
  const exam = application.lastExam || {};
  const program = context.program || {};
  const year = context.academicYear || {};
  const name = upper(student.fullName) || [student.firstName, student.middleName, student.surname].filter(Boolean).join(' ') || '-';
  const className = [YEAR_WORDS[application.yearOfStudy] || '', program.name || ''].filter(Boolean).join(' ') || '-';

  return {
    student,
    parent,
    address,
    parentAddress,
    exam,
    program,
    year,
    name,
    className,
    registration: {
      formNumber: valueOf(application.applicationNumber),
      registrationId: String(application._id || application.id || application.applicationNumber || '-').slice(-12).toUpperCase(),
      fatherName: upper(parent.fatherFullName),
      motherName: upper(parent.motherFirstName),
      mobile: valueOf(student.mobile),
      email: valueOf(student.email),
      gender: valueOf(student.gender),
      admissionType: valueOf(application.admissionType),
      casteCategory: valueOf(student.casteCategory),
      fillDate: stamp(application.submittedAt || application.createdAt),
      printDate: stamp(new Date()),
    },
  };
}

function pageOne(application, context) {
  const ops = [];
  const data = applicationRows(application, context);
  const { student, address, exam, program, year, name, className, registration } = data;
  let y = drawHeader(ops);

  centre(ops, y + 14, `Admission Form Details (Academic Year : ${valueOf(year.label)})`, 9.5, 'F2');
  const level = LEVEL_WORDS[program.level] || program.level || '';
  const faculty = program.faculty ? String(program.faculty).toUpperCase() : '';
  centre(ops, y + 28, [level, faculty, upper(program.name)].filter(Boolean).join(' - '), 8.8, 'F2');
  centre(ops, y + 41, className, 8.6, 'F2');
  y += 58;

  y = sectionBar(ops, y, 'Registration Information');
  ops.push(text(LEFT + 4, y + 8, `Fill Date : ${registration.fillDate}    -    Print Date : ${registration.printDate}`, { size: 7.5, color: MUTED }));
  y += 16;

  const regRows = [
    ['Admission Form Number', registration.formNumber],
    ['Registration ID', registration.registrationId],
    ["Student's Name", name],
    ["Father's Name", registration.fatherName],
    ["Mother's Name", registration.motherName],
    ['Mobile No', registration.mobile],
    ['Email ID', registration.email],
    ['Gender', registration.gender],
    ['Admission Type', registration.admissionType],
    ['Caste Category', registration.casteCategory],
  ];
  regRows.forEach(([label, value]) => { y = drawRow(ops, y, label, value); });

  y = sectionBar(ops, y + 2, "Student's Information");
  const studentRows = [
    ['Local Address', address.line1],
    ['Address Line 2', address.line2],
    ['Location', [address.location, address.taluka, address.district, address.state].filter(Boolean).join(', ') || '-'],
    ['Country', upper(address.country)],
    ['Pin Code', address.pincode],
    ['Birth Date', day(student.birthDate)],
    ['Birth Place', upper(student.birthPlace)],
    ['Nationality', upper(student.nationality)],
    ['Mother Tongue', student.motherTongue],
    ['Blood Group', student.bloodGroup],
    ['Handicap', student.handicap],
    ['Religion', upper(student.religion)],
    ['Caste', upper(student.caste)],
    ['Caste Validity No.', student.casteValidityNo],
    ['Is Minority', student.isMinority],
    ['Minority Detail', student.minorityDetail],
  ];
  studentRows.forEach(([label, value]) => { y = drawRow(ops, y, label, value); });

  y = sectionBar(ops, y + 2, "Previous Year's Information with (TC/LC)/Migration/Eligibility Details");
  const examRows = [
    ['Last Attended Institute', upper(exam.instituteName)],
    ['Last Attended Class', upper(exam.lastClass)],
    ['Last Qualified Examination', exam.qualifiedExam],
    ['Board / University', upper(exam.boardName)],
    ['Percentage', exam.percentage == null ? '-' : `${exam.percentage}%`],
    ['Result', exam.result],
    ['Seat No.', exam.seatNo],
    ['T.C./L.C. No.', exam.tcLcNo],
    ['T.C./L.C. Issue Date', day(exam.tcLcIssueDate)],
    ['Migration Cert. No.', exam.migrationCertNo],
    ['Migration Issue Date', day(exam.migrationIssueDate)],
    ['Eligibility', exam.eligibility],
    ['Gap', exam.hasGap === true ? 'Yes' : exam.hasGap === false ? 'No' : '-'],
  ];
  examRows.forEach(([label, value]) => { y = drawRow(ops, y, label, value); });

  if (y < 790) {
    ops.push(text(LEFT + 4, 808, `Application ${registration.formNumber}  -  submitted ${registration.fillDate}`, { size: 7, color: MUTED }));
  }
  return ops.join('\n');
}

function pageTwo(application, context) {
  const ops = [];
  const data = applicationRows(application, context);
  const { year } = data;
  let y = 42;
  centre(ops, y, "M.C.E. Society's Abeda Inamdar Senior College of Arts, Science & Commerce (Autonomous)", 8.2, 'F2');
  centre(ops, y + 11, `Admission Form Details (contd.)  -  Academic Year : ${valueOf(year.label)}`, 7.8, 'F1', MUTED);
  y += 27;

  y = sectionBar(ops, y, 'Subject Information');
  const subjects = [];
  for (const group of GROUP_ORDER) {
    for (const subject of context.subjects || []) {
      if ((subject.category || 'major') === group) subjects.push(subject);
    }
  }
  for (const subject of context.subjects || []) {
    if (!GROUP_ORDER.includes(subject.category)) subjects.push(subject);
  }
  y = subjectTable(ops, y, subjects);

  // The college form keeps the signature block at the foot of the subject page.
  signatureArea(ops, Math.min(Math.max(y + 24, 720), 748), application);
  return ops.join('\n');
}

function parentBlock(ops, y, data) {
  const { parent, parentAddress, name, className, year } = data;
  y = sectionBar(ops, y, 'Name and Address of Parent');
  y = pairRow(ops, y, "Father's Name", upper(parent.fatherFullName), 'Student Name', name);
  y = drawRow(ops, y, 'Address', addressText(parentAddress), { labelWidth: 150 });
  y = pairRow(ops, y, "Father's Mobile", parent.fatherMobile, "Father's Email", parent.email);
  y = drawRow(ops, y, 'Class', `${className}  (Academic Year ${valueOf(year.label)})`, { labelWidth: 150 });

  const signY = y + 34;
  ops.push(line(LEFT + 10, signY, LEFT + 190, signY, { width: 0.6, color: [0.25, 0.27, 0.36] }));
  ops.push(text(LEFT + 62, signY + 11, "Father's Sign.", { size: 7.8, font: 'F2' }));
  ops.push(line(RIGHT - 200, signY, RIGHT - 20, signY, { width: 0.6, color: [0.25, 0.27, 0.36] }));
  ops.push(text(RIGHT - 158, signY + 11, "Student's Sign.", { size: 7.8, font: 'F2' }));
  return signY + 18;
}

function pageThree(application, context) {
  const ops = [];
  const data = applicationRows(application, context);
  let y = drawHeader(ops);
  centre(ops, y + 16, 'ADMISSION RULES & REGULATIONS', 11, 'F2');
  y += 30;

  const rules = [
    'All admissions to first year programs are provisional subject to verification of the document and finalization of the eligibility by the college and Savitribai Phule Pune University. During verification if a student is found ineligible for admission, provisional admission will be cancelled and the college will not be responsible for any academic and financial loss to such student arising due to such cancellation of admission.',
    'I undertake that I will strictly follow the rules of admissions of State Govt. of Maharashtra, Savitribai Phule Pune University and M.C.E. Society\'s Abeda Inamdar Senior College, Camp, Pune.',
    'I am aware of the rules and conditions of attendance in the theory and practical sessions, as implemented by the Govt. of Maharashtra. If my attendance is less than required, then I will be solely responsible for my academic loss.',
    'I will behave with the teaching and non-teaching staff of the College in a cultured and disciplined manner.',
    'I will strictly follow the rules of examinations conducted by the College as well as Savitribai Phule Pune University.',
    'I will maintain the college campus and entire Azam campus neat and clean.',
    'I will strictly avoid the following: Roaming in groups in the Campus; sitting in prohibited areas; filling of time gossiping, etc.',
    'I will act with discipline and good manners in the College and hostel premises and I will behave everywhere as a responsible student of Abeda Inamdar Senior College, Pune.',
    'I am aware that Tobacco Chewing, Cigarette Smoking, Gutka Eating and other drugs are strictly prohibited in the campus and I will strictly follow the rules and norms laid down by the College and Management authorities in this regard. I further undertake that I will not do any addiction in the College and outside the College premises.',
    'Without Identity Card, I will not enter the Azam Campus and College premises.',
    'I will park my vehicle in the parking area at my own risk.',
    'If my address or contact no. is changed, I will immediately inform the College Office.',
    'I am aware of the Maharashtra Govt. / Savitribai Phule Pune University Order No. PGS/542 dated 17.02.2011. If I cancel my admission within 10 days of commencement of course, my 20% fees will be deducted. If I cancel my admission within 20 days of commencement of course, my 40% fees will be deducted. If I cancel my admission after 30 days of commencement of course, I will get back only the deposit amount. (Date of commencement of various courses is given in the University Circular and is uploaded on the University Website.)',
    'To prevent Ragging, I will obey the guidelines of Hon\'ble Supreme Court of India and will not indulge in any such practices leading to Ragging as per the definition of Ragging by Hon\'ble Supreme Court. I will not give physical or mental trouble to anyone. If I am found indulging in any such ragging activity or any indiscipline, I may be penalized for the same and my parents and I know this completely.',
    'If I have any genuine difficulty I will contact the Principal / Vice Principal or other concerned authorities.',
  ];
  rules.forEach((rule, index) => { y = numberedRule(ops, y, index + 1, rule); });

  y = paragraph(ops, y + 4, 'We have carefully read all the rules and regulations of discipline before seeking admission and we accept these rules and we hereby undertake that we will strictly obey all the rules and regulations.', { size: 8, leading: 9.8 });
  y = numberedRule(ops, y + 4, 16, 'I have received a copy of Ordinance 157.');
  y += 6;
  parentBlock(ops, y, data);
  return ops.join('\n');
}

function pageFour(application, context) {
  const ops = [];
  const data = applicationRows(application, context);
  const { name, parent, year } = data;
  let y = 78;
  centre(ops, y, 'ANTI-DRUG DECLARATION FORM', 12, 'F2');
  centre(ops, y + 14, 'TO BE SIGNED BY THE STUDENT', 9.5, 'F2');
  y += 36;

  y = paragraph(ops, y, `I, ${name}, son/daughter/ward of Mr./Mrs./Ms. ${upper(parent.fatherFullName) || '-'}, a student of Abeda Inamdar Senior College of Arts, Sciences & Commerce (Autonomous), Pune during the year ${valueOf(year.label)} hereby agree to the following terms:`, { size: 9, leading: 12 });
  y += 8;

  const clauses = [
    'I am aware that the possession, use, sale and distribution of alcohol/tobacco/any psychoactive substances are wrong and harmful.',
    'I shall refrain from using, being under the influence of possessing, furnishing, distributing, selling, or conspiring to sell or possess, or being in the chain of sale or distribution of alcohol/tobacco/any psychoactive substances within the premises of the institute/university or during any sponsored activities by the institute/university.',
    'I shall report to the authorities of the institution any irregular behaviour that I observe in relation to the possession, use, sale and distribution of alcohol/tobacco/any psychoactive substances which may have occurred at the institution or during any activities conducted by any students or institution.',
    'I shall support and actively participate in any substance use prevention education programmes which may be organized by the institution/government which would enable me to be a better student and citizen of India.',
    'I shall co-operate with the authorities of the institution and other relevant authorities in their investigation of any substance related incident of which I may have information, and to prevent the possession, use, sale and distribution of any psychoactive substances in or around my institution.',
  ];
  clauses.forEach((clause, index) => { y = numberedRule(ops, y, index + 1, clause, { size: 9, leading: 11.5, indent: 18 }); y += 4; });

  y += 28;
  ops.push(text(LEFT + 4, y, `Date : ${stamp(new Date()).split(' ')[0]}`, { size: 9 }));
  ops.push(line(LEFT + 70, y + 2, LEFT + 250, y + 2, { width: 0.6, color: [0.25, 0.27, 0.36] }));
  y += 24;
  ops.push(text(LEFT + 4, y, 'Signature :', { size: 9 }));
  ops.push(line(LEFT + 70, y + 2, LEFT + 250, y + 2, { width: 0.6, color: [0.25, 0.27, 0.36] }));
  y += 24;
  ops.push(text(LEFT + 4, y, `Name of the Student : ${name}`, { size: 9 }));
  ops.push(line(LEFT + 135, y + 2, RIGHT - 30, y + 2, { width: 0.6, color: [0.25, 0.27, 0.36] }));
  return ops.join('\n');
}

function pageFive(application, context) {
  const ops = [];
  const data = applicationRows(application, context);
  const { parent, parentAddress, className, year, program, name } = data;
  let y = 58;
  centre(ops, y, "M.C.E. Society's", 10, 'F2');
  centre(ops, y + 13, 'ABEDA INAMDAR SENIOR COLLEGE', 11, 'F2');
  centre(ops, y + 26, 'OF ARTS, SCIENCE AND COMMERCE (AUTONOMOUS)', 9.5, 'F2');
  centre(ops, y + 38, '2390-B, K.B. Hidayatullah Road, Azam Campus, Camp, Pune - 411001', 8, 'F1', MUTED);
  y += 60;

  centre(ops, y, 'UNDERTAKING BY PARENT', 12, 'F2');
  ops.push(line((PAGE_WIDTH - textWidth('UNDERTAKING BY PARENT', 12, true)) / 2, y + 4, (PAGE_WIDTH + textWidth('UNDERTAKING BY PARENT', 12, true)) / 2, y + 4, { width: 0.8, color: [0.15, 0.17, 0.28] }));
  y += 26;

  y = paragraph(ops, y, 'I the undersigned', { size: 9.5, leading: 13 });
  y += 4;
  y = paragraph(ops, y, `NAME : ${upper(parent.fatherFullName) || '-'}`, { size: 9.5, leading: 14 });
  y = paragraph(ops, y, `Address : ${addressText(parentAddress)}`, { size: 9.5, leading: 14 });
  y = paragraph(ops, y, `Mobile : ${valueOf(parent.fatherMobile)}        Email : ${valueOf(parent.email)}`, { size: 9.5, leading: 14 });
  y += 10;
  y = paragraph(ops, y, 'Hereby give the following undertaking:', { size: 9.5, leading: 14, font: 'F2' });
  y += 8;
  const fee = application.feeAmountPaise == null
    ? 'as per the college fee structure'
    : `Rs. ${money(application.feeAmountPaise)}`;
  y = paragraph(ops, y, `My Son/Daughter is admitted in your college in ${className} class. The fee is ${fee} for academic year ${valueOf(year.label)}.`, { size: 9.5, leading: 15 });
  y += 8;
  y = paragraph(ops, y, 'Further I know this is likely to be increased as per your college rules. I therefore undertake to pay such increased fees regularly.', { size: 9.5, leading: 15 });
  y += 8;
  y = paragraph(ops, y, 'I have noted that under no circumstance will concession in fee be granted to me in respect of my ward.', { size: 9.5, leading: 15 });
  y += 8;
  y = paragraph(ops, y, 'I also therefore undertake not to seek any extension of time in respect of payment of yearly fees.', { size: 9.5, leading: 15 });
  y += 8;
  y = paragraph(ops, y, `This undertaking is given today dated ${stamp(new Date()).split(' ')[0]}. Based on this undertaking admission of my ward is granted.`, { size: 9.5, leading: 15 });
  y += 46;
  ops.push(text(RIGHT - 150, y, 'Parents Signature', { size: 8.5, font: 'F2' }));
  ops.push(line(RIGHT - 155, y - 5, RIGHT - 35, y - 5, { width: 0.6, color: [0.25, 0.27, 0.36] }));
  ops.push(text(LEFT, y + 22, `Student : ${name}    Class : ${className}`, { size: 8, color: MUTED }));
  ops.push(text(LEFT, y + 34, `Course : ${valueOf(program.name)}`, { size: 8, color: MUTED }));
  return ops.join('\n');
}

function pageSix(application, context) {
  const ops = [];
  const data = applicationRows(application, context);
  const { name, className, year, program, student } = data;
  const level = LEVEL_WORDS[data.program.level] || data.program.level || '';
  let y = 62;
  centre(ops, y, 'UNDERTAKING', 13, 'F2');
  centre(ops, y + 15, '(to be submitted by the student)', 9, 'F1', MUTED);
  y += 36;

  const toLines = ['To,', 'The Principal', 'Abeda Inamdar Senior College', 'Of Arts, Science & Commerce', 'Azam Campus, Camp,', 'Pune 411001'];
  toLines.forEach((toLine, index) => { ops.push(text(LEFT + 4, y + index * 12, toLine, { size: 9 })); });
  y += toLines.length * 12 + 10;

  y = paragraph(ops, y, `SUB: Non-Submission of Original Documents for Admission ${valueOf(year.label)}.`, { size: 9.5, leading: 13, font: 'F2' });
  y += 10;
  y = paragraph(ops, y, 'Respected Sir,', { size: 9.5, leading: 14 });
  y += 4;
  y = paragraph(ops, y, `I, the Undersigned Mr./Ms. ${name} seeking admission to ${level || '-'} section in Class ${className} Course ${valueOf(program.name)} for the academic year ${valueOf(year.label)} at Abeda Inamdar Senior College of Arts, Science & Commerce, Camp, Pune 411001.`, { size: 9.3, leading: 14 });
  y += 6;
  y = paragraph(ops, y, 'I hereby state that, I understand and accept that for confirmation of my admission in this college, I have to submit the original documents. Due to some technical problem, at present I am not able to submit the following original documents along with Admission form.', { size: 9.3, leading: 14 });
  y += 8;

  const documents = [
    'Original Leaving Certificate',
    'Original Migration Certificate',
    'Original Income Certificate',
    'Gap Certificate / Affidavit',
    'Aadhar Card',
    'Bank Passbook',
  ];
  documents.forEach((document, index) => { ops.push(text(LEFT + 18, y + index * 13, `${index + 1}. ${document}`, { size: 9.3 })); });
  y += documents.length * 13 + 8;

  y = paragraph(ops, y, 'You are therefore requested to kindly accept my admission form and allow me to submit the above original documents within __________ (days). I hereby undertake that in case I fail to submit the original documents on or before time stipulated, the College authorities are free to take any action against me including cancellation of admission or I will have to pay whatever fine will be charged by the university/College in this regard.', { size: 9.3, leading: 14 });
  y += 18;

  ops.push(text(LEFT + 4, y, 'Yours Sincerely', { size: 9.3, font: 'F2' }));
  y += 34;
  ops.push(line(LEFT + 4, y, LEFT + 190, y, { width: 0.6, color: [0.25, 0.27, 0.36] }));
  ops.push(line(RIGHT - 200, y, RIGHT - 20, y, { width: 0.6, color: [0.25, 0.27, 0.36] }));
  ops.push(text(LEFT + 52, y + 11, 'Signature of Principal', { size: 8, font: 'F2' }));
  ops.push(text(RIGHT - 160, y + 11, 'Signature of Student', { size: 8, font: 'F2' }));
  y += 26;
  ops.push(text(RIGHT - 200, y, `Name of the Student : ${name}`, { size: 8 }));
  y += 13;
  ops.push(text(RIGHT - 200, y, `Contact No : ${valueOf(student.mobile)}`, { size: 8 }));
  y += 13;
  ops.push(text(RIGHT - 200, y, `Email Id : ${valueOf(student.email)}`, { size: 8 }));
  return ops.join('\n');
}

/**
 * Build the six-page admission form for one application.
 * `context` carries { program, academicYear, subjects }.
 */
function admissionFormPdf(application = {}, context = {}) {
  const pages = [
    pageOne(application, context),
    pageTwo(application, context),
    pageThree(application, context),
    pageFour(application, context),
    pageFive(application, context),
    pageSix(application, context),
  ];
  return buildPdfPages(pages);
}

export { admissionFormPdf };
