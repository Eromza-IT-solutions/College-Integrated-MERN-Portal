import http from "./http";
import { CLASSES, DEPARTMENTS, INITIAL_VALUES, PROGRAM_LEVELS, programLevelOfClass, setAdmissionClasses } from "../features/student/admission/AdmissionSchema";

// The admission form of the student portal, for an applicant (registered, not admitted yet).
// The server keeps one application per applicant: draft -> submitted -> approved -> fee paid -> admitted.
// Every call is limited by the server to the signed-in applicant's own application ("own" scope).

const dataOf = (response) => response.data.data;
const day = (value) => (value ? String(value instanceof Date ? value.toISOString() : value).slice(0, 10) : "");
const rupees = (paise) => Math.round(Number(paise || 0)) / 100;
const str = (value) => (value === undefined || value === null ? "" : String(value));
const blank = (value) => value === undefined || value === null || String(value).trim() === "";

// Form file field -> server document type.
const DOC_FIELDS = {
  docAadhaar: "aadhaar",
  docAddress: "addressProof",
  docLc: "originalLc",
  docMark10: "marksheet10",
  docMark12: "marksheet12",
  photo: "photo",
  signature: "signature",
};

// Arts / Commerce / Science: the section of a department, used for the subject group lists.
function sectionOfDepartment(name = "") {
  if (DEPARTMENTS[name]) return name;
  const found = Object.entries(DEPARTMENTS).find(([, list]) => list.some((d) => d.toLowerCase() === name.toLowerCase()));
  if (found) return found[0];
  const key = Object.keys(DEPARTMENTS).find((k) => name.toLowerCase().includes(k.toLowerCase()));
  return key || name;
}

/** Programmes open for admission and the academic year to apply for. Fills the form's class list. */
export async function loadAdmissionOptions() {
  const [options, departments] = await Promise.all([
    http.get("/admissions/options").then(dataOf),
    http.get("/admin/departments", { params: { limit: 100 } }).then(dataOf).catch(() => []),
  ]);
  const deptName = new Map((departments || []).map((d) => [String(d._id || d.id), d.name || ""]));
  const classes = (options?.programs || []).map((p) => ({
    id: String(p._id || p.id),
    name: p.name,
    level: p.level || "",
    section: sectionOfDepartment(deptName.get(String(p.departmentId)) || ""),
  }));
  setAdmissionClasses(classes);
  const years = options?.academicYears || [];
  const year = years.find((y) => y.status === "current") || years[0] || null;
  return { classes, academicYear: year };
}

// ---------------------------------------------------------------- form values <-> server application
function toServer(v) {
  const name = v.fullName || [v.surname, v.firstName, v.noMiddle ? "" : v.middleName].filter(Boolean).join(" ");
  const obtained = blank(v.obtained) ? undefined : Number(v.obtained);
  const outOf = blank(v.outOf) ? undefined : Number(v.outOf);
  const date = (x) => (blank(x) ? undefined : x);
  const body = {
    admissionType: v.admissionType || undefined,
    divisionType: v.divisionType || undefined,
    feesCategory: v.feesCategory || undefined,
    abcId: v.abcId || undefined,
    student: {
      surname: v.surname, firstName: v.firstName, middleName: v.noMiddle ? "" : v.middleName, noMiddleName: !!v.noMiddle,
      nameCombination: v.nameFormat || undefined, fullName: name, gender: v.gender || undefined,
      address: { line1: v.addr1, line2: v.addr2, country: v.country, pincode: v.pincode, state: v.state, district: v.district, taluka: v.taluka, location: v.location },
      mobile: v.mobile || undefined, email: v.email || undefined, birthDate: date(v.dob),
      birthPlace: v.birthPlace, birthPlaceCountry: v.birthCountry, nationality: v.nationality, motherTongue: v.motherTongue,
      maritalStatus: v.marital || undefined, bloodGroup: v.bloodGroup || undefined, handicap: v.handicap || undefined,
      religion: v.religion || undefined, caste: v.caste, subCaste: v.subCaste, casteCategory: v.casteCategory || undefined,
      casteValidityNo: v.casteValidity, isMinority: v.isMinority || undefined,
      minorityDetail: v.isMinority && v.isMinority !== "No" ? v.minorityDetail || undefined : undefined,
    },
    parent: {
      fatherFullName: v.fatherName, motherFirstName: v.motherName, sameAddressAsStudent: !!v.sameAddress,
      address: v.sameAddress
        ? { line1: v.addr1, line2: v.addr2, country: v.country, pincode: v.pincode, state: v.state, district: v.district, taluka: v.taluka, location: v.location }
        : { line1: v.pAddr1, line2: v.pAddr2, country: v.pCountry, pincode: v.pPincode, state: v.pState, district: v.pDistrict, taluka: v.pTaluka, location: v.pLocation },
      fatherMobile: v.fatherMobile || undefined, motherMobile: v.motherMobile || undefined, email: v.parentEmail || undefined,
      isAlumni: v.parentAlumni ? v.parentAlumni === "Yes" : undefined,
    },
    lastExam: {
      lastClass: v.lastClass, instituteName: v.lastInstitute, boardName: v.lastBoard,
      eligibility: v.eligibility || undefined, stateOfResidence: v.stateOfResidence || undefined, qualifiedExam: v.lastExam,
      passingMonth: v.passMonth || undefined, passingYear: v.passYear, obtainedMarks: obtained, outOfMarks: outOf,
      percentage: obtained !== undefined && outOf > 0 ? Number(((obtained / outOf) * 100).toFixed(2)) : undefined,
      result: v.result || undefined, attempt: v.attempt || undefined, seatNo: v.seatNo,
      tcLcNo: v.tcNo, tcLcIssueDate: date(v.tcDate), migrationCertNo: v.migNo, migrationIssueDate: date(v.migDate),
      hasGap: v.gap ? v.gap !== "No Gap" : undefined,
    },
    passport: v.passportNA
      ? { notApplicable: true }
      : {
          notApplicable: false, passportType: v.passportType || undefined, country: v.passCountry, countryCode: v.countryCode,
          number: v.passportNo, placeOfIssue: v.placeOfIssue, issueDate: date(v.ppIssue), expiryDate: date(v.ppExpiry),
          visaNo: v.visaNo, visaNature: v.visaNature || undefined, visaIssuedAt: v.visaIssuedAt, visaEntries: v.visaEntries || undefined,
          visaIssueDate: date(v.visaIssue), visaExpiryDate: date(v.visaExpiry), universityLetterNo: v.uniLetterNo,
          universityLetterDate: date(v.uniLetterDate), universityIdNo: v.uniIdNo, residencePermitNo: v.rpNo,
          residencePermitFrom: date(v.rpFrom), residencePermitTill: date(v.rpTill), fsisId: v.fsisId,
        },
    subjects: { mainGroup: v.mainGroup, majorGroup: v.majorGroup, minorGroup: v.minorGroup },
  };
  // The Aadhaar number is never sent back by the server; send it only when the applicant typed it.
  if (!blank(v.aadhaar)) body.aadhaarNumber = String(v.aadhaar).replace(/\s/g, "");
  return body;
}

function fromServer(app, programName) {
  const s = app.student || {};
  const a = s.address || {};
  const p = app.parent || {};
  const pa = p.address || {};
  const e = app.lastExam || {};
  const pp = app.passport || {};
  const sub = app.subjects || {};
  return {
    ...INITIAL_VALUES,
    programLevel: PROGRAM_LEVELS.find((p) => p.value === programLevelOfClass(programName))?.label || "",
    class: programName || "",
    admissionType: str(app.admissionType), divisionType: str(app.divisionType), feesCategory: str(app.feesCategory),
    abcId: str(app.abcId), aadhaar: "",
    surname: str(s.surname), firstName: str(s.firstName), middleName: str(s.middleName), noMiddle: !!s.noMiddleName,
    nameFormat: s.nameCombination || INITIAL_VALUES.nameFormat, fullName: str(s.fullName), gender: str(s.gender),
    addr1: str(a.line1), addr2: str(a.line2), country: a.country || "India", pincode: str(a.pincode), state: str(a.state),
    district: str(a.district), taluka: str(a.taluka), location: str(a.location),
    mobile: str(s.mobile), email: str(s.email), dob: day(s.birthDate), birthPlace: str(s.birthPlace),
    birthCountry: s.birthPlaceCountry || "India", nationality: s.nationality || "Indian", motherTongue: str(s.motherTongue),
    marital: s.maritalStatus || "Single", bloodGroup: str(s.bloodGroup), handicap: s.handicap || "No", religion: str(s.religion),
    caste: str(s.caste), subCaste: str(s.subCaste), casteCategory: str(s.casteCategory), casteValidity: str(s.casteValidityNo),
    isMinority: str(s.isMinority), minorityDetail: str(s.minorityDetail),
    fatherName: str(p.fatherFullName), motherName: str(p.motherFirstName), sameAddress: !!p.sameAddressAsStudent,
    pAddr1: str(pa.line1), pAddr2: str(pa.line2), pCountry: str(pa.country), pPincode: str(pa.pincode), pState: str(pa.state),
    pDistrict: str(pa.district), pTaluka: str(pa.taluka), pLocation: str(pa.location),
    fatherMobile: str(p.fatherMobile), motherMobile: str(p.motherMobile), parentEmail: str(p.email),
    parentAlumni: p.isAlumni === true ? "Yes" : p.isAlumni === false ? "No" : "",
    lastClass: str(e.lastClass), lastInstitute: str(e.instituteName), lastBoard: str(e.boardName), eligibility: str(e.eligibility),
    stateOfResidence: str(e.stateOfResidence), lastExam: str(e.qualifiedExam), passMonth: str(e.passingMonth),
    passYear: str(e.passingYear), obtained: str(e.obtainedMarks), outOf: str(e.outOfMarks), result: str(e.result),
    attempt: str(e.attempt), seatNo: str(e.seatNo), tcNo: str(e.tcLcNo), tcDate: day(e.tcLcIssueDate), migNo: str(e.migrationCertNo),
    migDate: day(e.migrationIssueDate), gap: e.hasGap === true ? "1 Year" : e.hasGap === false ? "No Gap" : "",
    passportNA: pp.notApplicable !== false, passportType: str(pp.passportType), passCountry: str(pp.country),
    countryCode: str(pp.countryCode), passportNo: str(pp.number), placeOfIssue: str(pp.placeOfIssue), ppIssue: day(pp.issueDate),
    ppExpiry: day(pp.expiryDate), visaNo: str(pp.visaNo), visaNature: str(pp.visaNature), visaIssuedAt: str(pp.visaIssuedAt),
    visaEntries: str(pp.visaEntries), visaIssue: day(pp.visaIssueDate), visaExpiry: day(pp.visaExpiryDate),
    uniLetterNo: str(pp.universityLetterNo), uniLetterDate: day(pp.universityLetterDate), uniIdNo: str(pp.universityIdNo),
    rpNo: str(pp.residencePermitNo), rpFrom: day(pp.residencePermitFrom), rpTill: day(pp.residencePermitTill), fsisId: str(pp.fsisId),
    mainGroup: str(sub.mainGroup), majorGroup: str(sub.majorGroup), minorGroup: str(sub.minorGroup),
  };
}

// Tracker steps (AdmissionShared TRACKER): 0 submitted, 1 under review, 2 approved, 3 fee payment, 4 documents verified, 5 confirmed.
const STATUS_INDEX = { submitted: 1, waitlisted: 1, returned: 1, rejected: 1, cancelled: 1, approved: 3, feePaid: 4, admitted: 5 };

// The uploaded documents, shown in the file boxes (thumbnail fetched with the applicant's session).
async function documentValues(applicationId) {
  const docs = await http.get(`/admissions/applications/${applicationId}/documents`).then(dataOf).catch(() => null);
  const latest = new Map();
  for (const d of docs?.documents || []) {
    const prev = latest.get(d.type);
    if (!prev || new Date(d.createdAt) > new Date(prev.createdAt)) latest.set(d.type, d);
  }
  const out = {};
  await Promise.all(
    Object.entries(DOC_FIELDS).map(async ([field, type]) => {
      const d = latest.get(type);
      if (!d) return;
      const blob = await http.get(`/admissions/documents/${d._id}/download`, { responseType: "blob" }).then((r) => r.data).catch(() => null);
      out[field] = {
        name: d.originalName || d.fileName || `${type} (${d.status})`,
        size: Math.round(Number(d.sizeBytes || d.size || blob?.size || 0) / 1024),
        data: blob ? URL.createObjectURL(blob) : "",
        documentId: d._id,
        status: d.status,
      };
    }),
  );
  return out;
}

function workspaceApplication(app, values) {
  return {
    id: String(app._id || app.id),
    status: app.status,
    ref: app.applicationNumber || "",
    submittedOn: app.submittedAt || app.createdAt || new Date().toISOString(),
    // "Edited" only when the form changed well after it was submitted (the submit itself saves a moment later).
    updatedOn: app.updatedAt && app.submittedAt && new Date(app.updatedAt) - new Date(app.submittedAt) > 60000 ? app.updatedAt : null,
    statusIndex: STATUS_INDEX[app.status] ?? 1,
    isEditable: Boolean(app.isEditable),
    values,
  };
}

/**
 * Everything the Admission pages need for an applicant: the class list, the academic year,
 * the submitted application (or null) and the draft values of an application not submitted yet.
 */
export async function loadApplicantAdmission() {
  const [{ academicYear }, me, list] = await Promise.all([
    loadAdmissionOptions(),
    http.get("/auth/me").then(dataOf),
    http.get("/admissions/applications", { params: { limit: 1 } }).then(dataOf),
  ]);
  const user = me?.user || me || {};
  const latest = (list || [])[0] || null;
  if (!latest) {
    return {
      student: { name: user.fullName || "Applicant" },
      academicYear: academicYear?.label || "",
      application: null,
      draft: { email: user.email || "", mobile: user.mobile || "" },
      fees: {},
      dates: [],
    };
  }
  const id = latest.id || latest._id;
  const [app, files] = await Promise.all([http.get(`/admissions/applications/${id}`).then(dataOf), documentValues(id)]);
  const programName = latest.program?.name || CLASSES.find((c) => c.id === String(app.programId))?.name || "";
  const values = { ...fromServer(app, programName), ...files };
  const section = CLASSES.find((c) => c.name === programName)?.section || "";
  const fees = app.feeAmountPaise ? { [section]: [["Admission fee (all heads)", rupees(app.feeAmountPaise)]] } : {};
  const dates = [];
  if (app.approvedAt && app.feeDueAt) dates.push({ id: "fee", title: "Admission fee payment", date: day(app.approvedAt), end: day(app.feeDueAt), note: "Pay online from Payments → Pay Admission Fee." });
  if (app.feePaidAt && app.hardCopyDueAt) dates.push({ id: "hardcopy", title: "Hard copy of the form and documents", date: day(app.feePaidAt), end: day(app.hardCopyDueAt), note: "Bring the printed form and original documents to the admission office." });
  return {
    student: { name: user.fullName || app.student?.fullName || "Applicant" },
    academicYear: academicYear?.label || "",
    // A draft is still being filled in: it is offered as the form's starting values, not as a submitted application.
    application: app.status === "draft" ? null : workspaceApplication(app, values),
    draft: app.status === "draft" ? values : null,
    draftId: app.status === "draft" ? String(id) : null,
    fees,
    dates,
  };
}

async function uploadNewFiles(applicationId, values) {
  for (const [field, type] of Object.entries(DOC_FIELDS)) {
    const val = values[field];
    if (!val?.file) continue; // not changed since it was loaded
    const form = new FormData();
    form.append("type", type);
    form.append("file", val.file, val.file.name);
    await http.post(`/admissions/applications/${applicationId}/documents`, form, { headers: { "Content-Type": "multipart/form-data" } });
  }
}

const FORM_ONLY = new Set(Object.keys(DOC_FIELDS));
const formChanged = (before = {}, after = {}) =>
  Object.keys({ ...before, ...after }).some((k) => !FORM_ONLY.has(k) && k !== "aadhaar" && str(before[k]) !== str(after[k]));

/**
 * Saves the admission form for the signed-in applicant and submits it.
 *  - New: creates the application (programme and academic year from the class), uploads the files, submits.
 *  - Draft or returned for correction: saves the changes, uploads changed files, submits again.
 *  - Under review: the form itself is locked, but documents can still be replaced.
 * Answers with the saved application in the shape the Admission pages use.
 */
export async function saveApplicantApplication({ values, previous, draftId }) {
  const { classes, academicYear } = await loadAdmissionOptions();
  const cls = classes.find((c) => c.name === values.class);
  let id = previous?.id || draftId || null;
  let status = previous?.status || (draftId ? "draft" : null);
  const body = toServer(values);

  if (!id) {
    if (!cls) throw new Error("Select the class you are applying for.");
    if (!academicYear) throw new Error("Admissions are not open right now. Please try again later.");
    const created = dataOf(await http.post("/admissions/applications", { ...body, academicYearId: String(academicYear._id || academicYear.id), programId: cls.id, yearOfStudy: 1 }));
    id = String(created._id || created.id);
    status = created.status;
  } else if (["draft", "returned"].includes(status)) {
    await http.patch(`/admissions/applications/${id}`, body);
  } else if (formChanged(previous?.values, values)) {
    throw new Error("Your form is under review, so its details can no longer be changed. You can still replace documents. Contact the admission office for other corrections.");
  }

  await uploadNewFiles(id, values);
  if (["draft", "returned"].includes(status)) await http.post(`/admissions/applications/${id}/submit`);

  const app = dataOf(await http.get(`/admissions/applications/${id}`));
  const files = await documentValues(id);
  return workspaceApplication(app, { ...values, ...files });
}

function applicationIdOf(application) {
  const id = application?.id || application?._id;
  if (!id) throw new Error("The application is not saved yet.");
  return id;
}

/** Fetches the official six-page admission form PDF as an object URL. */
export async function applicantApplicationPdfUrl(application) {
  const response = await http.get(`/admissions/applications/${applicationIdOf(application)}/pdf`, { responseType: "blob" });
  return URL.createObjectURL(response.data);
}

/** Downloads the official six-page admission form PDF (the same form the admission office sees). */
export async function downloadApplicantApplicationPdf(application) {
  const url = await applicantApplicationPdfUrl(application);
  const link = document.createElement("a");
  link.href = url;
  link.download = `Admission-Form-${application.ref || applicationIdOf(application)}.pdf`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** The approved application waiting for its admission fee, if any. */
export async function findApplicationAwaitingFee() {
  const list = dataOf(await http.get("/admissions/applications", { params: { limit: 5 } }));
  return (list || []).find((a) => a.status === "approved" && a.feeAmountPaise > 0) || null;
}
