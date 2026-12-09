// The full admission application, grouped the same way as the student's admission form.
// The Admission Admin "View" panel and the PDF both use these labels so the office sees
// every detail the applicant submitted, not just the few columns shown in the table.
import { DOCUMENT_LABELS } from "./admissionData";

const clean = (value) => {
  if (value === undefined || value === null) return "";
  return String(value).trim();
};

export const display = (value) => {
  if (Array.isArray(value)) {
    const items = value.map(display).filter((item) => item !== "—");
    return items.length ? items.join(", ") : "—";
  }
  const text = clean(value);
  return text ? text : "—";
};

const yesNo = (value) => (value === true ? "Yes" : value === false ? "No" : "—");

const titleCase = (value) => {
  const text = clean(value);
  return text ? text.charAt(0).toUpperCase() + text.slice(1) : "—";
};

export function formatDate(value) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return display(value);
  return date.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
}

export function formatDateTime(value) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return display(value);
  return date.toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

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
      file
        ? `Uploaded — ${file.fileName || file.originalName || "file"} (${titleCase(file.status)})`
        : "Not uploaded",
    ]);
  };
  for (const item of documents.required || []) add(item.type);
  for (const doc of documents.documents || []) add(doc.type);
  return rows;
}

/** Every submitted detail, in the same order and with the same labels as the student's form. */
export function applicationSections(application = {}, { program, academicYear, documents } = {}) {
  const student = application.student || {};
  const address = student.address || {};
  const parent = application.parent || {};
  const parentAddress = parent.address || {};
  const exam = application.lastExam || {};
  const passport = application.passport || {};
  const subjects = application.subjects || {};

  const classLabel = [program?.name, program?.code ? `(${program.code})` : ""].filter(Boolean).join(" ");
  const yearLabel = academicYear?.label || academicYear || "";

  const sections = [
    {
      id: "admission",
      title: "Admission Form Information",
      rows: [
        ["Application Number", display(application.applicationNumber)],
        ["Application Status", titleCase(application.status)],
        ["Select Class", display(classLabel || application.programId)],
        ["Academic Year", display(yearLabel)],
        ["Year of Study", application.yearOfStudy ? `Year ${application.yearOfStudy}` : "—"],
        ["Admission Type", display(application.admissionType)],
        ["Division Type", display(application.divisionType)],
        ["Fees Category", display(application.feesCategory)],
        ["Acad. Bank of Credits (ABC ID) / APAAR ID", display(application.abcId)],
        ["Aadhaar Card Number", "Protected — see the uploaded Aadhaar card"],
      ],
    },
    {
      id: "student",
      title: "Student's Information",
      rows: [
        ["Student's Surname", display(student.surname)],
        ["Student's First Name", display(student.firstName)],
        ["Student's Middle Name", display(student.middleName)],
        ["No Middle Name", yesNo(student.noMiddleName)],
        ["Full Name Format", display(student.nameCombination)],
        ["Student's Full Name (As per last mark sheet)", display(student.fullName)],
        ["Gender", display(student.gender)],
        ["Student's Address Line One (Local Address)", display(address.line1)],
        ["Student's Address Line Two (Local Address)", display(address.line2)],
        ["Country", display(address.country)],
        ["Pincode", display(address.pincode)],
        ["State", display(address.state)],
        ["District", display(address.district)],
        ["Taluka", display(address.taluka)],
        ["Location", display(address.location)],
        ["Student's Mobile No.", display(student.mobile)],
        ["Student's Email ID", display(student.email)],
        ["Birth Date", formatDate(student.birthDate)],
        ["Birth Place", display(student.birthPlace)],
        ["Birth Place Country", display(student.birthPlaceCountry)],
        ["Nationality", display(student.nationality)],
        ["Mother Tongue", display(student.motherTongue)],
        ["Marital Status", display(student.maritalStatus)],
        ["Blood Group", display(student.bloodGroup)],
        ["Handicap", display(student.handicap)],
        ["Religion", display(student.religion)],
        ["Caste", display(student.caste)],
        ["Sub Caste", display(student.subCaste)],
        ["Caste Category", display(student.casteCategory)],
        ["Caste Validity No.", display(student.casteValidityNo)],
        ["Is Minority?", display(student.isMinority)],
        ["Minority Detail", display(student.minorityDetail)],
      ],
    },
    {
      id: "parent",
      title: "Parent's Information",
      rows: [
        ["Father's Full Name (As per documents)", display(parent.fatherFullName)],
        ["Student's Mother Name (Only First Name)", display(parent.motherFirstName)],
        ["Same as Student's Address", yesNo(parent.sameAddressAsStudent)],
        ["Parent Address (Permanent Address) Line 1", display(parentAddress.line1)],
        ["Parent Address (Permanent Address) Line 2", display(parentAddress.line2)],
        ["Country", display(parentAddress.country)],
        ["Pincode", display(parentAddress.pincode)],
        ["State", display(parentAddress.state)],
        ["District", display(parentAddress.district)],
        ["Taluka", display(parentAddress.taluka)],
        ["Location", display(parentAddress.location)],
        ["Father's Mobile No.", display(parent.fatherMobile)],
        ["Mother's Mobile No.", display(parent.motherMobile)],
        ["Parent Email Id", display(parent.email)],
        ["Is Parent Alumni?", yesNo(parent.isAlumni)],
      ],
    },
    {
      id: "lastExam",
      title: "Last Year's Details (TC/LC) / Migration / Eligibility",
      rows: [
        ["Last Attended Class", display(exam.lastClass)],
        ["Last Attended Institute Name", display(exam.instituteName)],
        ["Last Attended Board/University Name", display(exam.boardName)],
        ["Eligibility", display(exam.eligibility)],
        ["State Of Residence", display(exam.stateOfResidence)],
        ["Last Qualified Examination", display(exam.qualifiedExam)],
        ["Last Exam Passing Month", display(exam.passingMonth)],
        ["Last Exam Passing Year", display(exam.passingYear)],
        ["Last Exam Obtained Marks", display(exam.obtainedMarks)],
        ["Last Exam Out of Marks", display(exam.outOfMarks)],
        ["Last Exam Percentage", exam.percentage !== undefined && exam.percentage !== null ? `${exam.percentage}%` : "—"],
        ["Last Exam Result", display(exam.result)],
        ["Last Exam Attempt", display(exam.attempt)],
        ["Last Exam Seat No.", display(exam.seatNo)],
        ["T.C/L.C. No.", display(exam.tcLcNo)],
        ["T.C/L.C. Issue Date", formatDate(exam.tcLcIssueDate)],
        ["Migration Cert. No.", display(exam.migrationCertNo)],
        ["Migration Issue Date", formatDate(exam.migrationIssueDate)],
        ["Gap", yesNo(exam.hasGap)],
      ],
    },
  ];

  if (passport.notApplicable === false) {
    sections.push({
      id: "passport",
      title: "Passport Information",
      rows: [
        ["Passport Type", display(passport.passportType)],
        ["Country", display(passport.country)],
        ["Country Code", display(passport.countryCode)],
        ["Passport Number", display(passport.number)],
        ["Place Of Issue", display(passport.placeOfIssue)],
        ["Issue Date", formatDate(passport.issueDate)],
        ["Expiry Date", formatDate(passport.expiryDate)],
        ["Visa No.", display(passport.visaNo)],
        ["Nature Of Visa", display(passport.visaNature)],
        ["Issued At", display(passport.visaIssuedAt)],
        ["No. Of Entries", display(passport.visaEntries)],
        ["Visa Issue Date", formatDate(passport.visaIssueDate)],
        ["Visa Expiry Date", formatDate(passport.visaExpiryDate)],
        ["University Letter No.", display(passport.universityLetterNo)],
        ["University Letter Date", formatDate(passport.universityLetterDate)],
        ["University ID No.", display(passport.universityIdNo)],
        ["R.P. No.", display(passport.residencePermitNo)],
        ["R.P. Valid From", formatDate(passport.residencePermitFrom)],
        ["R.P. Valid Till", formatDate(passport.residencePermitTill)],
        ["FSIS ID", display(passport.fsisId)],
      ],
    });
  }

  sections.push({
    id: "subjects",
    title: "Subject's Information",
    rows: [
      ["Main Group", display(subjects.mainGroup)],
      ["Major Groups", display(subjects.majorGroup)],
      ["Minor Groups", display(subjects.minorGroup)],
    ],
  });

  const files = documentRows(documents);
  if (files.length) sections.push({ id: "documents", title: "Uploaded Documents", rows: files });

  return sections;
}
