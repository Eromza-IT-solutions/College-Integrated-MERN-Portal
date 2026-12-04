// Turns API records into the row shapes the Admission Admin screens already render.
// Keeping the shapes the same means the page markup and styling stay exactly as designed.

const AVATAR_COLORS = [
  "bg-blue-100 text-blue-700",
  "bg-pink-100 text-pink-700",
  "bg-amber-100 text-amber-700",
  "bg-purple-100 text-purple-700",
  "bg-green-100 text-green-700",
  "bg-rose-100 text-rose-700",
  "bg-cyan-100 text-cyan-700",
  "bg-indigo-100 text-indigo-700",
];

// Every application status except "draft" (a draft is not submitted yet, so the office does not see it).
export const OFFICE_STATUSES = [
  "submitted",
  "waitlisted",
  "returned",
  "approved",
  "feePaid",
  "admitted",
  "rejected",
  "cancelled",
];

export const DOCUMENT_LABELS = {
  aadhaar: "Aadhaar Card",
  addressProof: "Address Proof",
  originalLc: "Original Leaving Certificate",
  marksheet10: "10th Marksheet",
  marksheet12: "12th Marksheet",
  photo: "Passport Photo",
  signature: "Signature",
  eligibilityForm: "Eligibility Form",
  antiRagingForm: "Anti-Ragging Form",
  undertakingForm: "Undertaking Form",
  gapCertificate: "Gap Certificate",
  concessionForm: "Concession Form",
  incomeCertificate: "Income Certificate",
  bankPassbook: "Bank Passbook",
  domicileCertificate: "Domicile Certificate",
  scholarshipForm: "Scholarship Form",
  casteCertificate: "Caste Certificate",
  casteValidityCertificate: "Caste Validity Certificate",
  migrationCertificate: "Migration Certificate",
  universityAdmissionLetter: "University Admission Letter",
  passportVisa: "Passport & Visa",
  residentialProof: "Residential Proof",
  policeRegistration: "Police Registration",
  cForm: "C-Form",
};

export function studentName(student = {}) {
  return (
    student.fullName ||
    [student.firstName, student.surname].filter(Boolean).join(" ") ||
    student.studentName ||
    "Applicant"
  );
}

export function initialsOf(name = "") {
  const parts = String(name).trim().split(/\s+/).filter(Boolean);
  return (parts[0]?.[0] || "?").toUpperCase() + (parts[1]?.[0] || "").toUpperCase();
}

export function colorFor(key = "") {
  let hash = 0;
  for (const ch of String(key)) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  return AVATAR_COLORS[hash % AVATAR_COLORS.length];
}

// "YYYY-MM-DD" in India time, which is what the screens' date formatters expect.
export function isoDay(value) {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return new Date(date.getTime() + 330 * 60000).toISOString().slice(0, 10);
}

export function formatDay(value) {
  const day = isoDay(value);
  if (!day) return "-";
  return new Date(`${day}T00:00:00`).toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

export const rupeesOf = (paise) => Math.round(Number(paise) || 0) / 100;

/** Label shown on Manage Applications for a server status. */
export function decisionLabel(status) {
  if (status === "submitted") return "Pending";
  if (status === "waitlisted") return "Waitlisted";
  if (status === "returned") return "Returned";
  if (["approved", "feePaid", "admitted"].includes(status)) return "Approved";
  if (status === "rejected") return "Rejected";
  if (status === "cancelled") return "Cancelled";
  return "Draft";
}

/** Server statuses behind each Manage Applications filter option. */
export const DECISION_FILTERS = {
  All: OFFICE_STATUSES,
  Pending: ["submitted"],
  Waitlisted: ["waitlisted"],
  Returned: ["returned"],
  Approved: ["approved", "feePaid", "admitted"],
  Rejected: ["rejected"],
  Cancelled: ["cancelled"],
};

/** Where an application is in the admission journey (Admission Status page). */
export function journeyLabel(row) {
  switch (row.status) {
    case "submitted":
      if (row.documentsApprovedAt) return "Documents Verified";
      if (row.subjectsApprovedAt) return "Under Review";
      return "Application Submitted";
    case "waitlisted":
      return "On Hold";
    case "returned":
      return "Returned for Correction";
    case "approved":
      return "Fee Pending";
    case "feePaid":
      return "Fee Paid";
    case "admitted":
      return "Admitted";
    case "rejected":
      return "Rejected";
    case "cancelled":
      return "Cancelled";
    default:
      return "Draft";
  }
}

/** Server statuses (and document state) behind each Admission Status filter option. */
export const JOURNEY_FILTERS = {
  "Application Submitted": { status: "submitted" },
  "Under Review": { status: "submitted" },
  "Documents Verified": { status: "submitted", documentStatus: "verified" },
  "Fee Pending": { status: "approved" },
  "Fee Paid": { status: "feePaid" },
  Admitted: { status: "admitted" },
  Rejected: { status: "rejected" },
  "On Hold": { status: "waitlisted" },
  "Returned for Correction": { status: "returned" },
  Cancelled: { status: "cancelled" },
};

/** Overall document state of an application (Verify Documents page). */
export function documentState(row) {
  if (row.documentsApprovedAt) return "Verified";
  if ((row.documents?.rejected || 0) > 0) return "Rejected";
  return "Pending";
}

/** The common row every admission page builds on. `raw` keeps the server record for actions. */
export function toApplicationRow(app) {
  const name = studentName(app.student);
  const program = app.program || {};
  const percentage = app.lastExam?.percentage;
  return {
    id: app.applicationNumber || app.id,
    key: app.id,
    applicationId: app.applicationNumber || app.id,
    name,
    email: app.student?.email || "-",
    phone: app.student?.mobile ? `+91 ${app.student.mobile}` : "-",
    city: app.student?.city || "-",
    course: program.code || program.name || "-",
    courseName: program.name || program.code || "-",
    date: isoDay(app.submittedAt || app.createdAt) || isoDay(new Date()),
    qualification: app.lastExam?.qualifiedExam || "-",
    percentage: percentage !== undefined && percentage !== null ? `${percentage}%` : "-",
    category: app.student?.casteCategory || app.feesCategory || "-",
    initials: initialsOf(name),
    color: colorFor(app.id),
    reviewNote: app.reviewNote,
    raw: app,
  };
}

/** Asks for the reason a decision needs. Returns null when the admin cancels or leaves it empty. */
export function askReason(message) {
  const answer = window.prompt(message);
  if (answer === null) return null;
  const text = answer.trim();
  return text ? text : null;
}

export function academicYearLabel(stats, options) {
  if (stats?.academicYear) return stats.academicYear.replace("-", "–");
  const current = options?.academicYears?.find((y) => y.status === "current") || options?.academicYears?.[0];
  return current?.label ? current.label.replace("-", "–") : "—";
}
