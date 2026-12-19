// The hall ticket PDF follows the college's printed hall ticket: college header and logo, "Hall Ticket (Mon-YYYY)",
// the programme, seat / enrollment number, candidate and mother's name, college and PUN codes, the student's photo,
// a table of Sub Code / Subject Name / Type / Exam Date / Exam Time, the notes, and the student's signature.
import { hallTicketPdf, jpegInfo } from '../src/utils/hallTicketPdf.js';
import { jpegBuffer } from './helpers/testImages.js';

/** Every string the PDF draws (the text inside "(...) Tj"), unescaped, in drawing order. */
function drawnText(pdf) {
  const source = pdf.toString('latin1');
  return [...source.matchAll(/\(((?:\\.|[^\\)])*)\) Tj/g)].map((m) => m[1].replace(/\\([\\()])/g, '$1'));
}

const ticket = (over = {}) => ({
  examName: 'First Semester Examination',
  programName: 'Bachelor of Science in Computer Application - B.Sc. (CA)',
  enrollmentNumber: '24240078',
  fullName: 'Shaikh Mohammed Bilal',
  seatNumber: 'S-092',
  schedule: [
    { subjectId: 'b', code: '23SBCA42MM', name: 'Object Oriented Programming using Java', date: new Date('2026-04-07T00:00:00Z'), startTime: '14:00', endTime: '16:30' },
    { subjectId: 'a', code: '23ABUR41AE', name: 'Functional Urdu-II', date: new Date('2026-03-25T00:00:00Z'), startTime: '10:00', endTime: '12:30' },
    { subjectId: 'c', code: '23SBCS41CC', name: 'Yoga and Wellness', date: new Date('2026-04-15T00:00:00Z'), startTime: '09:30', endTime: '11:00' },
  ],
  ...over,
});
const context = (over = {}) => ({
  motherName: 'Nazia',
  subjectTypes: new Map([['23SBCA42MM', 'CIE/ESE'], ['23ABUR41AE', 'CIE/ESE'], ['23SBCS41CC', 'CIE']]),
  printedAt: new Date('2026-03-04T12:38:03Z'), // 18:08:03 in India
  ...over,
});

test('the header, title and candidate block read like the college hall ticket', () => {
  const lines = drawnText(hallTicketPdf(ticket(), context()));
  expect(lines).toEqual(expect.arrayContaining([
    "M.C.E. SOCIETY'S",
    'Abeda Inamdar Senior College of Arts, Science and Commerce',
    'Affiliated to Savitribai Phule Pune University',
    'Hall Ticket', ' (Apr-2026)', // the month of the last paper
    'Bachelor of Science in Computer Application - B.Sc. (CA)',
    'Seat No: S-092  Enrollment No: 24240078',
    'Name of Candidate: SHAIKH MOHAMMED BILAL',
    "Mother's Name: NAZIA",
    'College Code: 0221  PUN Code: CAAP010790',
    'Student Signature',
    'Printed: 04-Mar-2026 18:08:03',
  ]));
  expect(lines.join('\n')).not.toMatch(/SAMPLE/);
});

test('the subject table lists the papers by code with type, date and start time; long names are shortened', () => {
  const lines = drawnText(hallTicketPdf(ticket(), context()));
  for (const head of ['Sub Code', 'Subject Name', 'Type', 'Exam Date', 'Exam Time']) expect(lines).toContain(head);
  const codes = lines.filter((l) => /^23[A-Z]{4}\d{2}/.test(l));
  expect(codes).toEqual(['23ABUR41AE', '23SBCA42MM', '23SBCS41CC']);
  expect(lines).toEqual(expect.arrayContaining(['Functional Urdu-II', '25-Mar-26', '10:00 AM', '07-Apr-26', '02:00 PM', '09:30 AM', 'CIE']));
  const javaName = lines.find((l) => l.startsWith('Object Oriented'));
  expect(javaName).toMatch(/\.\.\.$/);
  expect(javaName.length).toBeLessThan('Object Oriented Programming using Java'.length);
});

test('the pattern and the last attempt come from the batch and the course length, and are left out when unknown', () => {
  const lines = drawnText(hallTicketPdf(ticket(), context({ pattern: 2024, durationYears: 3 })));
  expect(lines).toContain('2024 Pattern');
  expect(lines).toContain('Last attempt for this course is valid up to Apr-2029');
  expect(drawnText(hallTicketPdf(ticket(), context())).join('\n')).not.toMatch(/Pattern|Last attempt/);
});

test('a paper without a date is left blank', () => {
  const lines = drawnText(hallTicketPdf(ticket({ schedule: [{ code: '23SBCS41CC', name: 'Yoga and Wellness' }] }), context()));
  expect(lines).toContain('23SBCS41CC');
  expect(lines).not.toContain('-');
});

test('the notes of the printed ticket are on it', () => {
  const text = drawnText(hallTicketPdf(ticket(), context())).join(' ');
  expect(text).toMatch(/Students should ensure that details of Name, Photo, Enrollment No\. and Subjects/);
  expect(text).toMatch(/Students will not be allowed to enter the examination hall without Hall Ticket and valid college ID card\./);
});

test("the student's JPEG photo is placed on the ticket; without one, an empty photo box is drawn", () => {
  const withPhoto = hallTicketPdf(ticket(), context({ photo: jpegBuffer(120, 150) })).toString('latin1');
  expect(withPhoto).toMatch(/\/Subtype \/Image \/Width 120 \/Height 150 \/ColorSpace \/DeviceGray \/BitsPerComponent 8 \/Filter \/DCTDecode/);
  const without = hallTicketPdf(ticket(), context({ photo: null }));
  expect(without.toString('latin1')).not.toMatch(/DCTDecode/);
  expect(drawnText(without)).toContain('Photo');
});

test('a missing mother name or subject type prints a dash, never an invented value', () => {
  const lines = drawnText(hallTicketPdf(ticket(), context({ motherName: '', subjectTypes: new Map() })));
  expect(lines).toContain("Mother's Name: -");
  expect(lines.filter((l) => l === '-').length).toBeGreaterThanOrEqual(3);
});

test('jpegInfo reads the size and colour components of a JPEG, and rejects anything else', () => {
  expect(jpegInfo(jpegBuffer(64, 80))).toEqual({ width: 64, height: 80, components: 1 });
  expect(jpegInfo(Buffer.from('not a jpeg'))).toBeNull();
});
