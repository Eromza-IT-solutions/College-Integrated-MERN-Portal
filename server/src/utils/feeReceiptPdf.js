import { PAGE_HEIGHT, buildPdfPages } from './pdf.js';
import { MONTHS, amountInWords, indiaParts } from './collegePrint.js';
import { collegeLogo } from './hallTicketPdf.js';

/**
 * The fee receipts, in the formats of the college's printed ones (A4):
 *   exam fee      - "Receipt for Examination Form Fee Oct-2026": personal details, fee lines, total, amount in words.
 *   admission fee - "Online Transaction Acknowledgment Slip", printed twice on the page (two copies).
 * Nothing is invented: a value the portal does not have prints "-" (exam) or "N.A." (admission, as on the printed slip).
 * A payment made in the gateway's test mode, and a refund, are said plainly on the receipt.
 */

const INK = [0, 0, 0];
const WHITE = [1, 1, 1];
const GRID = [0.6, 0.6, 0.6];
const TEST_NOTE = "TEST PAYMENT - made in the payment gateway's test mode, no real money was paid.";
const COLLECT_NOTE = 'Please collect original admission confirmation receipt from your college, this is not admission receipt, this is only online transaction receipt.';

// Character widths (thousandths of the font size, characters 32-126) of the fonts used here.
const WIDTHS = Object.fromEntries(Object.entries({
  F1: '280 280 350 550 550 890 660 190 330 330 390 580 280 330 280 280 550 550 550 550 550 550 550 550 550 550 280 280 580 580 580 550 1010 660 660 720 720 660 610 780 720 280 500 660 550 830 720 780 660 780 720 660 610 720 660 940 660 660 610 280 280 280 470 550 330 550 550 500 550 550 280 550 550 220 220 500 220 830 550 550 550 550 330 500 280 550 500 720 500 500 500 330 260 330 580',
  F2: '280 330 470 550 550 890 720 240 330 330 390 580 280 330 280 280 550 550 550 550 550 550 550 550 550 550 330 330 580 580 580 610 970 720 720 720 720 660 610 780 720 280 550 720 610 830 720 780 660 780 720 660 610 720 660 940 660 660 610 330 280 330 580 550 330 550 610 550 610 550 330 610 610 280 280 550 280 890 610 610 610 610 390 550 330 610 550 780 550 550 500 390 280 390 580',
  F5: '250 330 410 500 500 830 780 180 330 330 500 560 250 330 250 280 500 500 500 500 500 500 500 500 500 500 280 280 560 560 560 440 920 720 660 660 720 610 550 720 720 330 390 720 610 890 720 720 550 720 660 550 610 720 720 940 720 720 610 330 280 330 470 500 330 440 500 440 500 440 330 500 500 280 280 500 280 780 500 500 500 500 330 390 280 500 500 720 500 500 440 480 200 480 540',
  F6: '250 330 550 500 500 1000 830 280 330 330 500 570 250 330 250 280 500 500 500 500 500 500 500 500 500 500 330 330 570 570 570 500 930 720 660 720 720 660 610 780 780 390 500 780 660 940 720 780 610 780 720 550 660 720 720 1000 720 720 660 330 280 330 580 500 330 500 550 440 550 440 330 500 550 280 330 550 280 830 550 500 550 550 440 390 330 550 500 720 500 500 440 390 220 390 520',
}).map(([font, list]) => [font, list.split(' ').map(Number)]));
WIDTHS.F7 = WIDTHS.F2; // the oblique bold is as wide as the bold

// ---------------------------------------------------------------- text and drawing
const blank = (value) => value === undefined || value === null || String(value).trim() === '';
const or = (value, missing) => (blank(value) ? missing : String(value));
const safeText = (value) => String(value ?? '')
  .replace(/[\u2018\u2019]/g, "'").replace(/[\u201C\u201D]/g, '"').replace(/[\u2013\u2014]/g, '-').replace(/[^\x20-\x7E]/g, '?');
const escapeText = (value) => safeText(value).replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
const widthOf = (value, size, font) => ([...safeText(value)].reduce((n, c) => n + WIDTHS[font][c.charCodeAt(0) - 32], 0) * size) / 1000;
const rgb = (color) => color.map((n) => n.toFixed(3)).join(' ');

/** One line of text. align: left (x is the start), right (x is the end) or centre. maxWidth shrinks a long value to fit. */
function text(x, y, value, { size = 9, font = 'F1', color = INK, align = 'left', maxWidth } = {}) {
  const full = widthOf(value, size, font);
  const used = maxWidth && full > maxWidth ? size * (maxWidth / full) : size;
  const width = widthOf(value, used, font);
  const start = align === 'right' ? x - width : align === 'centre' ? x - width / 2 : x;
  return `q ${rgb(color)} rg BT /${font} ${used.toFixed(2)} Tf 1 0 0 1 ${start.toFixed(2)} ${(PAGE_HEIGHT - y).toFixed(2)} Tm (${escapeText(value)}) Tj ET Q`;
}
const line = (x1, y1, x2, y2, { width = 0.6, color = INK } = {}) => (
  `q ${rgb(color)} RG ${width} w ${x1.toFixed(2)} ${(PAGE_HEIGHT - y1).toFixed(2)} m ${x2.toFixed(2)} ${(PAGE_HEIGHT - y2).toFixed(2)} l S Q`
);
const fill = (x, y, w, h) => `q ${rgb(INK)} rg ${x.toFixed(2)} ${(PAGE_HEIGHT - y - h).toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)} re f Q`;

/** 162000 paise -> "1,620.00" */
const money = (paise) => ((paise || 0) / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const isRefunded = (r) => r.status === 'refunded' || r.refundedPaise >= r.amountPaise;

// ---------------------------------------------------------------- examination fee
function examReceiptPdf(r, printedAt) {
  const LEFT = 28;
  const RIGHT = 578;
  const CENTRE = (LEFT + RIGHT) / 2;
  const ROW = 18.6;
  const ops = [];
  const bold = (x, y, value, opts = {}) => text(x, y, value, { font: 'F2', ...opts });
  const date = (value) => {
    const p = indiaParts(value);
    return p ? `${p.day}-${MONTHS[Number(p.month) - 1]}-${p.year}` : '-';
  };

  ops.push(text(CENTRE, 41, "M.C.E. SOCIETY'S", { size: 8.5, align: 'centre' }));
  ops.push(bold(CENTRE, 56, 'Abeda Inamdar Senior College (Autonomous)', { size: 14, align: 'centre' }));
  ops.push(text(RIGHT, 69, `Form No : ${or(r.formNumber, '-')}`, { align: 'right' }));
  ops.push(line(LEFT, 75, RIGHT, 75));
  ops.push(text(CENTRE, 95, `Receipt for Examination Form Fee${r.examMonth ? ` ${r.examMonth}` : ''}`, { size: 11.5, font: 'F7', align: 'centre' }));

  const labelWidth = (label) => widthOf(`${label} : `, 9, 'F2');
  const labelled = (x, y, label, value) => {
    ops.push(bold(x, y, `${label} :`));
    ops.push(text(x + labelWidth(label), y, value, { maxWidth: RIGHT - x - labelWidth(label) }));
  };
  labelled(LEFT, 132, 'Receipt No', or(r.receiptNumber, '-'));
  labelled(RIGHT - labelWidth('Receipt Date') - widthOf(date(r.paidAt), 9, 'F1') - 0.1, 132, 'Receipt Date', date(r.paidAt));
  labelled(LEFT, 150, 'Order Id', or(r.gatewayOrderId, '-'));
  labelled(LEFT, 168, 'Program Name', `${or(r.programName, '-')}${r.pattern ? ` ${r.pattern} NEP Pattern` : ''}`);

  /** A bordered table with one column line at `split`; returns its bottom. */
  const table = (top, right, split, rows) => {
    rows.forEach((row, i) => {
      const y = top + ROW * i;
      const font = row.bold ? 'F2' : 'F1';
      ops.push(text(LEFT + 4, y + 12.5, row.label, { font, maxWidth: split - LEFT - 8 }));
      if (row.amount !== undefined) ops.push(text(right - 4, y + 12.5, row.amount, { font, align: 'right' }));
      else ops.push(text(split + 4, y + 12.5, row.value, { font, maxWidth: right - split - 8 }));
      if (i) ops.push(line(LEFT, y, right, y, { width: 0.4, color: GRID }));
    });
    const bottom = top + ROW * rows.length;
    ops.push(line(split, top, split, bottom, { width: 0.4, color: GRID }));
    ops.push(line(LEFT, top, right, top), line(LEFT, bottom, right, bottom), line(LEFT, top, LEFT, bottom), line(right, top, right, bottom));
    return bottom;
  };

  ops.push(bold(LEFT, 197, '1. Personal Details :'));
  let y = table(202, RIGHT, 303, [
    { label: 'Enrolment No', value: or(r.enrollmentNumber, '-') },
    { label: 'Name of the Applicant', value: or(r.studentName || r.payerName, '-').toUpperCase() },
    { label: "Name of the Applicant's Mother", value: or(r.motherName, '-').toUpperCase() },
  ]);
  ops.push(bold(LEFT, y + 19, '2. Fee Details :'));
  y = table(y + 24, 441, 234, [
    { label: 'Fee Type', amount: 'Fee Amount', bold: true },
    ...r.heads.map((h) => ({ label: h.label, amount: money(h.amountPaise) })),
    { label: 'Total Fee to be paid', amount: money(r.amountPaise), bold: true },
  ]);

  y += 28;
  ops.push(text(LEFT, y, `Received Rupees ${amountInWords(r.amountPaise)} Only`));
  if (r.refundedPaise > 0) {
    y += 18;
    ops.push(bold(LEFT, y, `${isRefunded(r) ? 'REFUNDED' : 'PARTLY REFUNDED'}: Rs. ${money(r.refundedPaise)} was returned to the payer.`));
  }
  if (r.isTestMode) ops.push(bold(LEFT, y + 18, TEST_NOTE));

  const p = indiaParts(printedAt);
  ops.push(text(RIGHT, 822, `Print Date : ${date(printedAt)} ${p.hour}:${p.minute}:${p.second}`, { size: 7, align: 'right' }));
  return buildPdfPages([ops.join('\n')]);
}

// ---------------------------------------------------------------- admission fee
const GATEWAY_NAMES = { razorpay: 'Razorpay Payment Gateway', fake: 'Demo Payment Gateway' };
const LEVELS = { Undergraduate: 'U.G.', 'Post Graduate': 'P.G.', 'UG Diploma': 'U.G. Diploma', 'PG Diploma': 'P.G. Diploma' };
/** "2026-27" -> "2026-2027" */
const longYear = (label) => String(label || '').replace(/^(\d{2})(\d{2})-(\d{2})$/, '$1$2-$1$3');

/** One copy of the slip, drawn from `top`. Returns where it ends. */
function admissionSlip(ops, top, r, printedAt, hasLogo) {
  const COLS = [32, 129, 305, 401, 580]; // label | value | label | value; the fee table uses the 2nd and 4th lines
  const [LEFT, , , , RIGHT] = COLS;
  const LOGO_RIGHT = 112;
  const ROW = 17.4;
  const bold = { font: 'F6' };
  const plain = { font: 'F5' };
  let y = top;

  const endRow = (from = LEFT) => { y += ROW; ops.push(line(from, y, RIGHT, y)); };
  const centred = (value, opts = {}, from = LEFT, to = RIGHT) => {
    ops.push(text((from + to) / 2, y + 12.3, value, { size: 9.2, align: 'centre', maxWidth: to - from - 8, ...bold, ...opts }));
  };
  const blackBar = (value, size = 9.8) => {
    ops.push(fill(LEFT, y, RIGHT - LEFT, ROW));
    centred(value, { size, color: WHITE });
    endRow();
  };
  const columnLines = (xs, from, to) => xs.forEach((x) => ops.push(line(x, from, x, to)));
  const cell = (x, value, opts) => ops.push(text(x + 3, y + 12, value, { size: 8.8, ...opts }));

  // College header, with the crest on the left.
  blackBar(GATEWAY_NAMES[r.gateway] || 'Online Payment', 10.6);
  const headerTop = y;
  for (const [value, opts] of [
    ["M.C.E. Society's", plain],
    ['Abeda Inamdar Senior College Of Arts, Science & Commerce (Autonomous)', { size: 10.4 }],
    ['Affiliated To Savitribai Phule Pune University', plain],
    ['/ prin-aisc@azamcampus.org / Email : abedainamdarseniorcollege@azamcampus.org', plain],
  ]) {
    centred(value, opts, LOGO_RIGHT, RIGHT);
    endRow(LOGO_RIGHT);
  }
  columnLines([LOGO_RIGHT], headerTop, y);
  const side = y - headerTop - 6;
  if (hasLogo) ops.push(`q ${side.toFixed(2)} 0 0 ${side.toFixed(2)} ${((LEFT + LOGO_RIGHT - side) / 2).toFixed(2)} ${(PAGE_HEIGHT - headerTop - 3 - side).toFixed(2)} cm /Logo Do Q`);

  blackBar(`Online Transaction Acknowledgment Slip  (Receipt No : ${or(r.receiptNumber, '-')})`);
  centred([`Academic Year (${longYear(r.academicYear) || 'N.A.'})`, r.divisionType, LEVELS[r.level] || r.level, r.className].filter((v) => !blank(v)).join(' - '));
  endRow();

  // Transaction details.
  const paid = indiaParts(r.paidAt);
  const hour = paid ? Number(paid.hour) : 0;
  const paidAt = paid ? `${paid.day}/${paid.month}/${paid.year} ${String(hour % 12 || 12).padStart(2, '0')}:${paid.minute} ${hour < 12 ? 'AM' : 'PM'}` : null;
  const print = indiaParts(printedAt);
  const gridTop = y;
  for (const cells of [
    ["1. Student's Name", or(r.studentName || r.payerName, 'N.A.').toUpperCase(), '8. Reg.ID', r.enrollmentNumber],
    ['2. Form No.', r.formNumber, '9. Fee Category', r.feesCategory],
    ['3. Transaction Date', paidAt, '10. Receipt Print Date', `${print.day}/${print.month}/${print.year} ${print.hour}:${print.minute}`],
    ['4. Merchant/Order ID', r.gatewayOrderId, '11. Pay. Gateway ID', r.gatewayPaymentId],
    ['5. Bank Tran. ID', null, '12. If Div. Allotted', r.division], // the gateway does not give the portal a bank reference
    ['6. If Roll No. Allotted', r.rollNumber, '13. Mobile No.', r.mobile],
  ]) {
    cells.forEach((value, i) => cell(COLS[i], or(value, 'N.A.'), { ...(i % 2 ? plain : bold), maxWidth: COLS[i + 1] - COLS[i] - 6 }));
    endRow();
  }
  columnLines([COLS[2], COLS[3]], gridTop, y);
  cell(COLS[0], '7. Tran. Status Desc.', { ...bold, maxWidth: COLS[1] - COLS[0] - 6 });
  cell(COLS[1], `Transaction Successful${r.refundedPaise > 0 ? ` (Rs. ${money(r.refundedPaise)} refunded)` : ''}`, plain);
  endRow();
  columnLines([COLS[1]], gridTop, y);

  // Fee details.
  centred('College/Student Copy');
  endRow();
  blackBar('Fee Details');
  const feeTop = y;
  const amount = (paise) => `${((paise || 0) / 100).toFixed(2)}/-`;
  centred('Sr.', { font: 'F1' }, COLS[0], COLS[1]);
  centred('Particulars', { font: 'F1' }, COLS[1], COLS[3]);
  centred('Amount', { font: 'F1' }, COLS[3], COLS[4]);
  endRow();
  r.heads.forEach((head, i) => {
    cell(COLS[0], `${i + 1}.`, bold);
    cell(COLS[1], head.label, { ...plain, maxWidth: COLS[3] - COLS[1] - 6 });
    ops.push(text(RIGHT - 3, y + 12, amount(head.amountPaise), { size: 8.8, align: 'right', ...plain }));
    endRow();
  });
  columnLines([COLS[1], COLS[3]], feeTop, y);
  centred(isRefunded(r) ? 'REFUNDED' : 'PAID', { size: 10 });
  endRow();
  centred(r.isTestMode ? TEST_NOTE : COLLECT_NOTE);
  endRow();
  ops.push(text(COLS[3] - 3, y + 12.3, 'Total', { size: 9.6, align: 'right', ...bold }));
  ops.push(text(RIGHT - 3, y + 12.3, amount(r.amountPaise), { size: 9.6, align: 'right', ...bold }));
  columnLines([COLS[3]], y, y + ROW);
  endRow();

  columnLines([LEFT, RIGHT], top, y);
  return y;
}

function admissionReceiptPdf(r, printedAt) {
  const ops = [];
  const logo = collegeLogo();
  const firstEnds = admissionSlip(ops, 34, r, printedAt, Boolean(logo));
  admissionSlip(ops, firstEnds + 8, r, printedAt, Boolean(logo));
  return buildPdfPages([{ content: ops.join('\n'), images: logo ? { Logo: logo } : {} }]);
}

/** @param receipt getReceipt() with getReceiptPrintDetails() of modules/payments/payments.service.js */
function feeReceiptPdf(receipt, { printedAt = new Date() } = {}) {
  const exam = receipt.purpose === 'exam';
  const heads = receipt.heads?.length ? receipt.heads : [{ label: exam ? 'Exam Fee' : 'Admission Fee', amountPaise: receipt.amountPaise }];
  const r = { ...receipt, heads, refundedPaise: receipt.refundedPaise || 0 };
  return exam ? examReceiptPdf(r, printedAt) : admissionReceiptPdf(r, printedAt);
}

export { feeReceiptPdf };
