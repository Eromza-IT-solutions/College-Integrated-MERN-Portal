import fs from 'node:fs';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { PAGE_HEIGHT, buildPdfPages } from './pdf.js';
import { MONTHS, examMonth, lastAttempt } from './collegePrint.js';

/**
 * The hall ticket PDF, in the format of the college's printed hall ticket (one A4 page):
 *   college logo and header · "Hall Ticket (Mon-YYYY)" · programme · "YYYY Pattern"
 *   Seat No / Enrollment No · Name of Candidate · Mother's Name · College Code / PUN Code · the student's photo
 *   table: Sub Code | Subject Name | Type | Exam Date | Exam Time
 *   the notes · last attempt · Student Signature · "AiscExam" watermark · printed date and time.
 * Drawn in PDF operators with the server's own PDF writer (no extra package). Courier is used, like the printed ticket.
 * Nothing is invented: a missing value prints "-" (a paper without a date is left blank, like the printed ticket),
 * and the pattern / last attempt lines are left out when the student's admission year is not known.
 */

// The college's fixed codes, as printed on its hall tickets.
const COLLEGE = {
  society: "M.C.E. SOCIETY'S",
  name: 'Abeda Inamdar Senior College of Arts, Science and Commerce',
  autonomous: '(Autonomous)',
  idNo: 'ID NO (PU/PN/ASC/088/ (1992))',
  affiliation: 'Affiliated to Savitribai Phule Pune University',
  code: '0221',
  punCode: 'CAAP010790',
  website: 'abedainamdarcollege.org.in',
};

const NOTES = [
  { lead: 'Note:', text: 'Students should ensure that details of Name, Photo, Enrollment No. and Subjects Printed on Hall Ticket are correct. In case of any discrepancy, please immediately contact Office of the Controller of Examination.' },
  { text: `In Case of any discrepancy between Hall ticket & time table published on College Website (${COLLEGE.website}), the time table on website to be followed.` },
  { bold: true, text: 'It is necessary to preserve this hall ticket for collection of Mark sheet otherwise a fine will be levied as per the rule framed by the Board of examination.' },
  { bold: true, text: 'Students are forbidden from taking any material (Mobile, Electronic Devices, Smart watch, Headphone, Bluetooth) into the examination hall, will be treated as a malpractice.' },
  { bold: true, text: 'Students will not be allowed to enter the examination hall without Hall Ticket and valid college ID card.' },
];

const LEFT = 57;
const RIGHT = 570;
const CENTRE = 312;
const INK = [0.1, 0.1, 0.1];
const GRID = [0.55, 0.55, 0.55];
// Table columns: Sub Code | Subject Name | Type | Exam Date | Exam Time.
const COLUMNS = [
  { key: 'code', label: 'Sub Code', x: LEFT },
  { key: 'name', label: 'Subject Name', x: 159 },
  { key: 'type', label: 'Type', x: 340 },
  { key: 'date', label: 'Exam Date', x: 415 },
  { key: 'time', label: 'Exam Time', x: 492 },
];
const PHOTO_BOX = { x: 513, y: 136, w: 57, h: 73 };

// ---------------------------------------------------------------- text and drawing
const dash = (value) => (value === undefined || value === null || String(value).trim() === '' ? '-' : String(value));

function safeText(value) {
  return String(value == null ? '' : value)
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/[^\x20-\x7E]/g, '?');
}
const escapeText = (value) => safeText(value).replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
// Courier: every character is 0.6 of the font size wide.
const widthOf = (value, size) => safeText(value).length * 0.6 * size;
const rgb = (color) => color.map((n) => n.toFixed(3)).join(' ');

function text(x, y, value, { size = 8, bold = false, color = INK } = {}) {
  return `q ${rgb(color)} rg BT /${bold ? 'F4' : 'F3'} ${size} Tf 1 0 0 1 ${x.toFixed(2)} ${(PAGE_HEIGHT - y).toFixed(2)} Tm (${escapeText(value)}) Tj ET Q`;
}
const centred = (y, value, opts = {}) => text(CENTRE - widthOf(value, opts.size || 8) / 2, y, value, opts);

function line(x1, y1, x2, y2, { width = 0.5, color = GRID } = {}) {
  return `q ${rgb(color)} RG ${width} w ${x1.toFixed(2)} ${(PAGE_HEIGHT - y1).toFixed(2)} m ${x2.toFixed(2)} ${(PAGE_HEIGHT - y2).toFixed(2)} l S Q`;
}
function rect(x, y, w, h, { width = 0.5, color = GRID } = {}) {
  return `q ${rgb(color)} RG ${width} w ${x.toFixed(2)} ${(PAGE_HEIGHT - y - h).toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)} re S Q`;
}
function image(name, x, y, w, h) {
  return `q ${w.toFixed(2)} 0 0 ${h.toFixed(2)} ${x.toFixed(2)} ${(PAGE_HEIGHT - y - h).toFixed(2)} cm /${name} Do Q`;
}

/** Shorten a value to fit a width, ending in "..." like the printed ticket. */
function fit(value, width, size) {
  const textValue = safeText(value);
  const max = Math.floor(width / (0.6 * size));
  return textValue.length <= max ? textValue : `${textValue.slice(0, Math.max(0, max - 3)).trimEnd()}...`;
}

/** Split a paragraph into lines of at most `chars` characters (Courier, so characters = width). */
function wrap(value, chars, firstIndent = 0) {
  const words = safeText(value).split(/\s+/).filter(Boolean);
  const lines = [];
  let current = '';
  let limit = chars - firstIndent;
  for (const word of words) {
    const next = current ? `${current} ${word}` : word;
    if (next.length <= limit || !current) current = next;
    else {
      lines.push(current);
      current = word;
      limit = chars;
    }
  }
  if (current) lines.push(current);
  return lines;
}

// ---------------------------------------------------------------- dates
const two = (n) => String(n).padStart(2, '0');
/** "09-Apr-26": a paper's calendar day (stored as midnight UTC). */
function paperDay(value) {
  const date = value ? new Date(value) : null;
  if (!date || Number.isNaN(date.getTime())) return '';
  return `${two(date.getUTCDate())}-${MONTHS[date.getUTCMonth()]}-${String(date.getUTCFullYear()).slice(-2)}`;
}
/** "02:00 PM" from "14:00". */
function clock(value) {
  const match = /^(\d{1,2}):(\d{2})$/.exec(String(value || ''));
  if (!match) return '';
  const hours = Number(match[1]);
  return `${two(hours % 12 || 12)}:${match[2]} ${hours < 12 ? 'AM' : 'PM'}`;
}
/** "04-Mar-2026 18:08:03", in India time. */
function printedStamp(value) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata', day: '2-digit', month: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
  }).formatToParts(value).map((p) => [p.type, p.value]));
  return `${parts.day}-${MONTHS[Number(parts.month) - 1]}-${parts.year} ${parts.hour}:${parts.minute}:${parts.second}`;
}
// ---------------------------------------------------------------- images
/** Width, height and colour components of a JPEG (from its SOF marker), or null when it is not a JPEG. */
function jpegInfo(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 4 || buffer[0] !== 0xff || buffer[1] !== 0xd8) return null;
  let offset = 2;
  while (offset + 4 <= buffer.length) {
    if (buffer[offset] !== 0xff) return null;
    const marker = buffer[offset + 1];
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) { offset += 2; continue; }
    if (marker === 0xd9 || marker === 0xda) return null; // reached the image data without a size
    const length = buffer.readUInt16BE(offset + 2);
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
      if (offset + 10 > buffer.length) return null;
      return { width: buffer.readUInt16BE(offset + 7), height: buffer.readUInt16BE(offset + 5), components: buffer[offset + 9] };
    }
    offset += 2 + length;
  }
  return null;
}

/** The student's JPEG photo as a PDF image (grey or colour), or null if it cannot be used. */
function photoImage(buffer) {
  const info = jpegInfo(buffer);
  const colorSpace = info && ({ 1: 'DeviceGray', 3: 'DeviceRGB' })[info.components];
  if (!info || !colorSpace || !info.width || !info.height) return null;
  return { width: info.width, height: info.height, colorSpace, filter: 'DCTDecode', data: buffer };
}

/**
 * The college logo (an 8-bit RGB / RGBA PNG) as a PDF image on white. The logo file has a navy square behind the
 * round crest; everything outside the circle is turned white, like the crest on the printed ticket.
 */
function logoImage(buffer) {
  if (!buffer || buffer.readUInt32BE(12) !== 0x49484452) return null; // IHDR
  const width = buffer.readUInt32BE(16);
  const height = buffer.readUInt32BE(20);
  const [depth, colorType, interlace] = [buffer[24], buffer[25], buffer[28]];
  const bpp = { 2: 3, 6: 4 }[colorType];
  if (depth !== 8 || !bpp || interlace !== 0) return null;
  const chunks = [];
  for (let offset = 8; offset < buffer.length;) {
    const length = buffer.readUInt32BE(offset);
    if (buffer.toString('latin1', offset + 4, offset + 8) === 'IDAT') chunks.push(buffer.subarray(offset + 8, offset + 8 + length));
    offset += 12 + length;
  }
  const raw = zlib.inflateSync(Buffer.concat(chunks));
  const stride = width * bpp;
  const pixels = Buffer.alloc(height * stride);
  for (let y = 0; y < height; y += 1) {
    const filter = raw[y * (stride + 1)];
    for (let x = 0; x < stride; x += 1) {
      const value = raw[y * (stride + 1) + 1 + x];
      const a = x >= bpp ? pixels[y * stride + x - bpp] : 0;
      const b = y ? pixels[(y - 1) * stride + x] : 0;
      const c = x >= bpp && y ? pixels[(y - 1) * stride + x - bpp] : 0;
      let predictor = 0;
      if (filter === 1) predictor = a;
      else if (filter === 2) predictor = b;
      else if (filter === 3) predictor = (a + b) >> 1;
      else if (filter === 4) {
        const pa = Math.abs(b - c);
        const pb = Math.abs(a - c);
        const pc = Math.abs(a + b - 2 * c);
        predictor = pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      }
      pixels[y * stride + x] = (value + predictor) & 0xff;
    }
  }
  const out = Buffer.alloc(width * height * 3);
  const cx = (width - 1) / 2;
  const cy = (height - 1) / 2;
  // The crest's edge in the college logo file is at 88% of the half-width; the navy background starts just outside it.
  const radius = (Math.min(width, height) / 2) * 0.88;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const from = y * stride + x * bpp;
      const to = (y * width + x) * 3;
      const inside = (x - cx) ** 2 + (y - cy) ** 2 <= radius ** 2;
      const alpha = !inside ? 0 : bpp === 4 ? pixels[from + 3] / 255 : 1;
      for (let k = 0; k < 3; k += 1) out[to + k] = Math.round(pixels[from + k] * alpha + 255 * (1 - alpha));
    }
  }
  return { width, height, colorSpace: 'DeviceRGB', filter: 'FlateDecode', data: zlib.deflateSync(out) };
}

let logoCache;
function collegeLogo() {
  if (logoCache === undefined) {
    try {
      logoCache = logoImage(fs.readFileSync(fileURLToPath(new URL('../assets/college-logo.png', import.meta.url))));
    } catch {
      logoCache = null; // the ticket is still issued without the logo
    }
  }
  return logoCache;
}

// ---------------------------------------------------------------- the page
/**
 * @param ticket an issued HallTicket (examName, programName, enrollmentNumber, fullName, seatNumber, schedule, issuedAt)
 * @param context { motherName, photo (JPEG Buffer or null), subjectTypes (Map code -> "CIE/ESE" | "CIE"), pattern (2024), durationYears, printedAt }
 */
function hallTicketPdf(ticket, { motherName, photo = null, subjectTypes = new Map(), pattern = null, durationYears = null, printedAt = new Date() } = {}) {
  const ops = [];
  const images = {};

  // Watermark first, so everything else is drawn over it.
  const angle = (46 * Math.PI) / 180;
  ops.push(`q 0.945 0.835 0.855 rg BT /F4 95 Tf 22 Tc ${Math.cos(angle).toFixed(4)} ${Math.sin(angle).toFixed(4)} ${(-Math.sin(angle)).toFixed(4)} ${Math.cos(angle).toFixed(4)} 62 200 Tm (AiscExam) Tj ET Q`);

  // College header.
  const logo = collegeLogo();
  if (logo) {
    images.Logo = logo;
    ops.push(image('Logo', LEFT, 24, 50, 50 * (logo.height / logo.width)));
  }
  ops.push(centred(32, COLLEGE.society, { size: 6.5 }));
  ops.push(centred(44, COLLEGE.name, { size: 9.5, bold: true }));
  const autonomousWidth = widthOf(COLLEGE.autonomous, 8);
  const idStart = CENTRE - (autonomousWidth + widthOf(` ${COLLEGE.idNo}`, 6.5)) / 2;
  ops.push(text(idStart, 55, COLLEGE.autonomous, { size: 8, bold: true }));
  ops.push(text(idStart + autonomousWidth, 55, ` ${COLLEGE.idNo}`, { size: 6.5 }));
  ops.push(centred(64, COLLEGE.affiliation, { size: 6.5 }));
  ops.push(line(55, 76, RIGHT, 76, { width: 0.6 }));

  // Title and programme.
  const month = examMonth(ticket);
  const title = 'Hall Ticket';
  const monthText = month ? ` (${month})` : '';
  const titleStart = CENTRE - (widthOf(title, 9.5) + widthOf(monthText, 8.5)) / 2;
  ops.push(text(titleStart, 92, title, { size: 9.5, bold: true }));
  if (month) ops.push(text(titleStart + widthOf(title, 9.5), 92, monthText, { size: 8.5 }));
  const programme = dash(ticket.programName);
  const programmeSize = Math.min(10, (RIGHT - LEFT) / (0.6 * Math.max(1, programme.length)));
  ops.push(centred(107, programme, { size: programmeSize }));
  if (pattern) ops.push(centred(119, `${pattern} Pattern`, { size: 10 }));

  // Candidate.
  ops.push(text(LEFT, 143, `Seat No: ${dash(ticket.seatNumber)}  Enrollment No: ${dash(ticket.enrollmentNumber)}`, { size: 7.5 }));
  ops.push(text(LEFT, 163, `Name of Candidate: ${dash(ticket.fullName).toUpperCase()}`, { size: 7.5 }));
  ops.push(text(LEFT, 183, `Mother's Name: ${dash(motherName).toUpperCase()}`, { size: 7.5 }));
  ops.push(text(LEFT, 202, `College Code: ${COLLEGE.code}  PUN Code: ${COLLEGE.punCode}`, { size: 7.5 }));

  // Photo: fitted inside its box, keeping its shape.
  const picture = photo ? photoImage(photo) : null;
  if (picture) {
    images.Photo = picture;
    const scale = Math.min(PHOTO_BOX.w / picture.width, PHOTO_BOX.h / picture.height);
    const w = picture.width * scale;
    const h = picture.height * scale;
    ops.push(image('Photo', PHOTO_BOX.x + (PHOTO_BOX.w - w) / 2, PHOTO_BOX.y + (PHOTO_BOX.h - h) / 2, w, h));
  } else {
    ops.push(text(PHOTO_BOX.x + (PHOTO_BOX.w - widthOf('Photo', 7)) / 2, PHOTO_BOX.y + PHOTO_BOX.h / 2 + 2, 'Photo', { size: 7, color: GRID }));
  }
  ops.push(rect(PHOTO_BOX.x, PHOTO_BOX.y, PHOTO_BOX.w, PHOTO_BOX.h, { width: 0.8, color: INK }));

  // Subject table, by subject code.
  const rows = [...(ticket.schedule || [])]
    .sort((a, b) => String(a.code || '').localeCompare(String(b.code || ''), 'en', { numeric: true }))
    .map((paper) => ({
      code: dash(paper.code),
      name: dash(paper.name),
      type: dash(subjectTypes.get(paper.code)),
      date: paperDay(paper.date),
      time: clock(paper.startTime),
    }));
  const top = 221;
  const rowHeight = 17;
  const bottom = top + rowHeight * (rows.length + 1);
  COLUMNS.forEach((col, index) => {
    ops.push(text(col.x + 4, top + 12, col.label, { size: 8.5, bold: true }));
    const width = (COLUMNS[index + 1]?.x ?? RIGHT) - col.x - 8;
    rows.forEach((row, r) => ops.push(text(col.x + 4, top + rowHeight * (r + 1) + 12, fit(row[col.key], width, 8), { size: 8 })));
    ops.push(line(col.x, top, col.x, bottom));
  });
  ops.push(line(RIGHT, top, RIGHT, bottom));
  for (let r = 0; r <= rows.length + 1; r += 1) ops.push(line(LEFT, top + r * rowHeight, RIGHT, top + r * rowHeight));

  // Notes.
  const size = 6.5;
  const chars = Math.floor((RIGHT - LEFT) / (0.6 * size));
  let y = bottom + 10;
  for (const note of NOTES) {
    const indent = note.lead ? note.lead.length + 1 : 0;
    if (note.lead) ops.push(text(LEFT, y, note.lead, { size, bold: true }));
    wrap(note.text, chars, indent).forEach((part, index) => {
      ops.push(text(LEFT + (index === 0 ? indent * 0.6 * size : 0), y, part, { size, bold: Boolean(note.bold) }));
      y += 8;
    });
  }

  const last = lastAttempt(month, pattern, durationYears);
  if (last) ops.push(text(LEFT, y + 14, `Last attempt for this course is valid up to ${last}`, { size: 8, bold: true }));
  ops.push(text(LEFT, y + 68, 'Student Signature', { size: 7, bold: true }));
  ops.push(centred(823, `Printed: ${printedStamp(printedAt)}`, { size: 6.5 }));

  return buildPdfPages([{ content: ops.join('\n'), images }]);
}

export { hallTicketPdf, jpegInfo, logoImage, collegeLogo, COLLEGE };
