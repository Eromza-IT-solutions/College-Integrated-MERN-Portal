import { buildPdf } from './pdf.js';
import { admissionFormPdf } from './admissionPdf.js';

const dash = (value) => (value == null || value === '' ? '-' : String(value));
const money = (paise) => `INR ${((Number(paise) || 0) / 100).toFixed(2)}`;
const dateTime = (value) => {
  if (!value) return '-';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return dash(value);
  return `${date.toISOString().slice(0, 10)} ${date.toISOString().slice(11, 19)} UTC`;
};
const dateOnly = (value) => {
  if (!value) return '-';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? dash(value) : date.toISOString().slice(0, 10);
};
const readable = (value) => {
  if (value == null || value === '') return '-';
  if (Array.isArray(value)) return value.map(readable).join(', ');
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
};
const bool = (value) => (value === true ? 'Yes' : value === false ? 'No' : '-');
const dayText = (value) => {
  if (!value) return '-';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return dash(value);
  const day = String(date.getUTCDate()).padStart(2, '0');
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  return `${day}-${month}-${date.getUTCFullYear()}`;
};

// Same labels the applicant sees on the admission form in the student portal.
const DOCUMENT_LABELS = {
  aadhaar: 'Aadhaar Card',
  addressProof: 'Address Proof',
  originalLc: 'Original Leaving Certificate',
  marksheet10: '10th Marksheet',
  marksheet12: '12th Marksheet',
  photo: 'Passport Photo',
  signature: 'Signature',
  eligibilityForm: 'Eligibility Form',
  antiRagingForm: 'Anti-Ragging Form',
  undertakingForm: 'Undertaking Form',
  gapCertificate: 'Gap Certificate',
  concessionForm: 'Concession Form',
  incomeCertificate: 'Income Certificate',
  bankPassbook: 'Bank Passbook',
  domicileCertificate: 'Domicile Certificate',
  scholarshipForm: 'Scholarship Form',
  casteCertificate: 'Caste Certificate',
  casteValidityCertificate: 'Caste Validity Certificate',
  migrationCertificate: 'Migration Certificate',
  universityAdmissionLetter: 'University Admission Letter',
  passportVisa: 'Passport & Visa',
  residentialProof: 'Residential Proof',
  policeRegistration: 'Police Registration',
  cForm: 'C-Form',
};

const titleCase = (value) => {
  const text = dash(value);
  return text === '-' ? text : text.charAt(0).toUpperCase() + text.slice(1);
};

function documentRows(documents) {
  if (!documents) return [];
  const uploaded = new Map((documents.documents || []).map((doc) => [doc.type, doc]));
  const rows = [];
  const seen = new Set();
  const add = (type) => {
    if (seen.has(type)) return;
    seen.add(type);
    const file = uploaded.get(type);
    rows.push([
      DOCUMENT_LABELS[type] || titleCase(type),
      file ? `Uploaded - ${file.fileName || file.originalName || 'file'} (${titleCase(file.status)})` : 'Not uploaded',
    ]);
  };
  for (const item of documents.required || []) add(item.type);
  for (const doc of documents.documents || []) add(doc.type);
  return rows;
}

/** The class as "Name (CODE)", e.g. "Bachelor of Commerce (BCOM)". */
const classText = (program = {}) =>
  program.name ? `${program.name}${program.code ? ` (${program.code})` : ''}` : dash(program.code);

// The subject groups in the order and with the names the admission form uses.
const SUBJECT_GROUP_LABELS = [
  ['major', 'Major subjects'],
  ['minor', 'Minor subjects'],
  ['openElective', 'Open Elective (OE) subjects'],
  ['vsc', 'Vocational Skill Course (VSC) subjects'],
  ['sec', 'Skill Enhancement Course (SEC) subjects'],
  ['aec', 'Ability Enhancement Course (AEC) subjects'],
  ['iks', 'Indian Knowledge System (IKS) subjects'],
  ['vec', 'Value Education Course (VEC) subjects'],
  ['ccProject', 'Co-curricular / Project (CC) subjects'],
];

/** One row per subject group the applicant chose from, listing each subject as "CODE - Name". */
function subjectChoiceRows(choices = {}) {
  return SUBJECT_GROUP_LABELS.filter(([group]) => choices[group] && choices[group].length).map(([group, label]) => [
    label,
    choices[group].map((s) => [s.code, s.name].filter(Boolean).join(' - ')).join('; '),
  ]);
}

/**
 * Every submitted detail, in the same order and with the same labels as the student's admission form.
 * Used by the admission office PDF so it matches what the applicant downloaded.
 */
function applicationSections(application = {}, context = {}) {
  const student = application.student || {};
  const address = student.address || {};
  const parent = application.parent || {};
  const parentAddress = parent.address || {};
  const exam = application.lastExam || {};
  const passport = application.passport || {};
  const subjects = application.subjects || {};
  const program = context.program || {};
  const year = context.academicYear || {};
  const classLabel = classText(program);

  const sections = [
    {
      title: 'Admission Form Information',
      rows: [
        ['Application Number', dash(application.applicationNumber)],
        ['Application Status', titleCase(application.status)],
        ['Select Class', dash(classLabel)],
        ['Academic Year', dash(year.label)],
        ['Year of Study', application.yearOfStudy ? `Year ${application.yearOfStudy}` : '-'],
        ['Admission Type', dash(application.admissionType)],
        ['Division Type', dash(application.divisionType)],
        ['Fees Category', dash(application.feesCategory)],
        ['Acad. Bank of Credits (ABC ID) / APAAR ID', dash(application.abcId)],
        ['Aadhaar Card Number', 'Protected - see the uploaded Aadhaar card'],
      ],
    },
    {
      title: "Student's Information",
      rows: [
        ["Student's Surname", dash(student.surname)],
        ["Student's First Name", dash(student.firstName)],
        ["Student's Middle Name", dash(student.middleName)],
        ['No Middle Name', bool(student.noMiddleName)],
        ['Full Name Format', dash(student.nameCombination)],
        ["Student's Full Name (As per last mark sheet)", dash(student.fullName)],
        ['Gender', dash(student.gender)],
        ["Student's Address Line One (Local Address)", dash(address.line1)],
        ["Student's Address Line Two (Local Address)", dash(address.line2)],
        ['Country', dash(address.country)],
        ['Pincode', dash(address.pincode)],
        ['State', dash(address.state)],
        ['District', dash(address.district)],
        ['Taluka', dash(address.taluka)],
        ['Location', dash(address.location)],
        ["Student's Mobile No.", dash(student.mobile)],
        ["Student's Email ID", dash(student.email)],
        ['Birth Date', dayText(student.birthDate)],
        ['Birth Place', dash(student.birthPlace)],
        ['Birth Place Country', dash(student.birthPlaceCountry)],
        ['Nationality', dash(student.nationality)],
        ['Mother Tongue', dash(student.motherTongue)],
        ['Marital Status', dash(student.maritalStatus)],
        ['Blood Group', dash(student.bloodGroup)],
        ['Handicap', dash(student.handicap)],
        ['Religion', dash(student.religion)],
        ['Caste', dash(student.caste)],
        ['Sub Caste', dash(student.subCaste)],
        ['Caste Category', dash(student.casteCategory)],
        ['Caste Validity No.', dash(student.casteValidityNo)],
        ['Is Minority?', dash(student.isMinority)],
        ['Minority Detail', dash(student.minorityDetail)],
      ],
    },
    {
      title: "Parent's Information",
      rows: [
        ["Father's Full Name (As per documents)", dash(parent.fatherFullName)],
        ["Student's Mother Name (Only First Name)", dash(parent.motherFirstName)],
        ["Same as Student's Address", bool(parent.sameAddressAsStudent)],
        ['Parent Address (Permanent Address) Line 1', dash(parentAddress.line1)],
        ['Parent Address (Permanent Address) Line 2', dash(parentAddress.line2)],
        ['Country', dash(parentAddress.country)],
        ['Pincode', dash(parentAddress.pincode)],
        ['State', dash(parentAddress.state)],
        ['District', dash(parentAddress.district)],
        ['Taluka', dash(parentAddress.taluka)],
        ['Location', dash(parentAddress.location)],
        ["Father's Mobile No.", dash(parent.fatherMobile)],
        ["Mother's Mobile No.", dash(parent.motherMobile)],
        ['Parent Email Id', dash(parent.email)],
        ['Is Parent Alumni?', bool(parent.isAlumni)],
      ],
    },
    {
      title: "Last Year's Details (TC/LC) / Migration / Eligibility",
      rows: [
        ['Last Attended Class', dash(exam.lastClass)],
        ['Last Attended Institute Name', dash(exam.instituteName)],
        ['Last Attended Board/University Name', dash(exam.boardName)],
        ['Eligibility', dash(exam.eligibility)],
        ['State Of Residence', dash(exam.stateOfResidence)],
        ['Last Qualified Examination', dash(exam.qualifiedExam)],
        ['Last Exam Passing Month', dash(exam.passingMonth)],
        ['Last Exam Passing Year', dash(exam.passingYear)],
        ['Last Exam Obtained Marks', dash(exam.obtainedMarks)],
        ['Last Exam Out of Marks', dash(exam.outOfMarks)],
        ['Last Exam Percentage', exam.percentage == null ? '-' : `${exam.percentage}%`],
        ['Last Exam Result', dash(exam.result)],
        ['Last Exam Attempt', dash(exam.attempt)],
        ['Last Exam Seat No.', dash(exam.seatNo)],
        ['T.C/L.C. No.', dash(exam.tcLcNo)],
        ['T.C/L.C. Issue Date', dayText(exam.tcLcIssueDate)],
        ['Migration Cert. No.', dash(exam.migrationCertNo)],
        ['Migration Issue Date', dayText(exam.migrationIssueDate)],
        ['Gap', bool(exam.hasGap)],
      ],
    },
  ];

  if (passport.notApplicable === false) {
    sections.push({
      title: 'Passport Information',
      rows: [
        ['Passport Type', dash(passport.passportType)],
        ['Country', dash(passport.country)],
        ['Country Code', dash(passport.countryCode)],
        ['Passport Number', dash(passport.number)],
        ['Place Of Issue', dash(passport.placeOfIssue)],
        ['Issue Date', dayText(passport.issueDate)],
        ['Expiry Date', dayText(passport.expiryDate)],
        ['Visa No.', dash(passport.visaNo)],
        ['Nature Of Visa', dash(passport.visaNature)],
        ['Issued At', dash(passport.visaIssuedAt)],
        ['No. Of Entries', dash(passport.visaEntries)],
        ['Visa Issue Date', dayText(passport.visaIssueDate)],
        ['Visa Expiry Date', dayText(passport.visaExpiryDate)],
        ['University Letter No.', dash(passport.universityLetterNo)],
        ['University Letter Date', dayText(passport.universityLetterDate)],
        ['University ID No.', dash(passport.universityIdNo)],
        ['R.P. No.', dash(passport.residencePermitNo)],
        ['R.P. Valid From', dayText(passport.residencePermitFrom)],
        ['R.P. Valid Till', dayText(passport.residencePermitTill)],
        ['FSIS ID', dash(passport.fsisId)],
      ],
    });
  }

  sections.push({
    title: "Subject's Information",
    rows: [
      ['Main Group', dash(subjects.mainGroup)],
      ['Major Groups', dash(subjects.majorGroup)],
      ['Minor Groups', dash(subjects.minorGroup)],
      ...subjectChoiceRows(application.subjectChoices),
    ],
  });

  const files = documentRows(context.documents);
  if (files.length) sections.push({ title: 'Uploaded Documents', rows: files });

  return sections;
}


function receiptPdf(receipt) {
  return buildPdf({
    title: 'Payment receipt',
    subtitle: 'SAMPLE / NOT AN OFFICIAL COLLEGE DOCUMENT - PAYMENT RECEIPT',
    lines: [
      `Receipt number: ${dash(receipt.receiptNumber)}`,
      `Payment date: ${dateTime(receipt.paidAt)}`,
      `Payer: ${dash(receipt.payerName)}`,
      `Purpose: ${dash(receipt.purpose)}`,
      `Academic year: ${dash(receipt.academicYear)}`,
      `Amount: ${money(receipt.amountPaise)}`,
      `Currency: ${dash(receipt.currency)}`,
      `Gateway payment ID: ${dash(receipt.gatewayPaymentId)}`,
      `Payment ID: ${dash(receipt.paymentId)}`,
      `Test mode: ${receipt.isTestMode ? 'Yes' : 'No'}`,
      '',
      'This is a sample receipt for demonstration purposes.',
    ],
  });
}

function examFormPdf(form) {
  const details = form.details || {};
  const subjects = form.subjects || [];
  return buildPdf({
    title: 'Examination form',
    subtitle: 'SAMPLE / NOT AN OFFICIAL COLLEGE DOCUMENT - EXAM FORM',
    lines: [
      `Form ID: ${dash(form._id)}`,
      `Exam ID: ${dash(form.examId)}`,
      `Enrollment number: ${dash(details.enrollmentNumber)}`,
      `Student name: ${dash(details.fullName)}`,
      `Semester: ${dash(details.semester)}`,
      `Fees category: ${dash(details.feesCategory)}`,
      `Division type: ${dash(details.divisionType)}`,
      `Status: ${dash(form.status)}`,
      `Exam fee: ${money(form.feeAmountPaise)}`,
      `Submitted at: ${dateTime(form.submittedAt)}`,
      `Decision note: ${dash(form.decisionNote)}`,
      '',
      'Subjects:',
      ...(subjects.length
        ? subjects.map((subject) => `${dash(subject.code)}  ${dash(subject.name)}  (${dash(subject.category)})`)
        : ['No subjects selected.']),
      '',
      'This is a sample examination form for demonstration purposes.',
    ],
  });
}

function hallTicketPdf(ticket) {
  const schedule = ticket.schedule || [];
  return buildPdf({
    title: 'Hall ticket',
    subtitle: 'SAMPLE / NOT AN OFFICIAL COLLEGE DOCUMENT - HALL TICKET',
    lines: [
      `Exam: ${dash(ticket.examName)}`,
      `Enrollment number: ${dash(ticket.enrollmentNumber)}`,
      `Student name: ${dash(ticket.fullName)}`,
      `Program: ${dash(ticket.programName)}`,
      `Semester: ${dash(ticket.semester)}`,
      `Seat number: ${dash(ticket.seatNumber)}`,
      `Room: ${dash(ticket.room)}`,
      `Status: ${dash(ticket.status)}`,
      `Issued at: ${dateTime(ticket.issuedAt)}`,
      '',
      'Paper schedule:',
      ...(schedule.length
        ? schedule.map((item) => `${dateOnly(item.date)}  ${dash(item.startTime)}-${dash(item.endTime)}  ${dash(item.code)} ${dash(item.name)}  Room ${dash(item.room)}`)
        : ['No papers scheduled.']),
      '',
      'Carry this ticket and a photo identity card to every paper.',
      'This is a sample hall ticket for demonstration purposes.',
    ],
  });
}

function resultPdf(result) {
  const lines = result.lines || [];
  return buildPdf({
    title: 'Examination result',
    subtitle: 'SAMPLE / NOT AN OFFICIAL COLLEGE DOCUMENT - MARKSHEET',
    lines: [
      `Enrollment number: ${dash(result.enrollmentNumber)}`,
      `Student name: ${dash(result.fullName)}`,
      `Semester: ${dash(result.semester)}`,
      `Exam ID: ${dash(result.examId)}`,
      `Published: ${result.isPublished ? 'Yes' : 'No'}`,
      `Published at: ${dateTime(result.publishedAt)}`,
      '',
      'Subject marks:',
      ...(lines.length
        ? lines.map((line) => `${dash(line.code)} ${dash(line.name)} | CIE ${dash(line.internalMarks)}/${dash(line.maxInternal)} | SEE ${dash(line.externalMarks)}/${dash(line.maxExternal)} | Total ${dash(line.total)}/${dash(line.max)} | Grade ${dash(line.grade)} | ${dash(line.status)}`)
        : ['No result lines.']),
      '',
      `Total obtained: ${dash(result.totalObtained)} / ${dash(result.totalMax)}`,
      `Percentage: ${result.percentage == null ? '-' : `${result.percentage}%`}`,
      `SGPA: ${dash(result.sgpa)}`,
      `Final grade: ${dash(result.finalGrade)}`,
      `Outcome: ${dash(result.outcome)}`,
      `Failed subjects: ${dash(result.failedSubjects)}`,
      '',
      'This is a sample marksheet for demonstration purposes.',
    ],
  });
}

function applicationPdf(application, context = {}) {
  return admissionFormPdf(application, context);
  const student = application.student || {};
  const name = [student.firstName, student.middleName, student.surname].filter(Boolean).join(' ') || student.fullName;
  const program = context.program || {};
  const year = context.academicYear || {};
  const classLabel = classText(program);

  const lines = [
    `Application number: ${dash(application.applicationNumber)}`,
    `Status: ${dash(application.status)}`,
    `Applicant name: ${dash(name)}`,
    `Class: ${dash(classLabel)}`,
    `Academic year: ${dash(year.label)}`,
    `Fee amount: ${money(application.feeAmountPaise)}`,
    `Submitted at: ${dateTime(application.submittedAt)}`,
    `Approved at: ${dateTime(application.approvedAt)}`,
    '',
  ];

  applicationSections(application, context).forEach((section, index) => {
    lines.push(`${index + 1}. ${section.title}`);
    for (const [label, value] of section.rows) lines.push(`${label}: ${dash(value)}`);
    lines.push('');
  });

  return buildPdf({
    title: 'Admission application',
    subtitle: `Abeda Inamdar Senior College - Application ${dash(application.applicationNumber)}`,
    lines,
  });
}

function reportPdf(report) {
  const summary = Object.entries(report.summary || {}).map(([key, value]) => `${key} = ${readable(value)}`);
  const rows = (report.rows || []).map((row, index) => (
    `Row ${index + 1}: ${Object.entries(row).map(([key, value]) => `${key}=${readable(value)}`).join('; ')}`
  ));
  return buildPdf({
    title: report.title || 'Report',
    subtitle: 'SAMPLE / NOT AN OFFICIAL COLLEGE DOCUMENT - REPORT',
    lines: [
      ...(summary.length ? ['Summary:', ...summary, ''] : []),
      ...(rows.length ? ['Rows:', ...rows] : ['No rows matched the selected filters.']),
      '',
      'This is a sample report for demonstration purposes.',
    ],
  });
}

export { receiptPdf, examFormPdf, hallTicketPdf, resultPdf, applicationPdf, reportPdf };
