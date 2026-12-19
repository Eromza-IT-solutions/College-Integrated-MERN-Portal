import http from "./http";
import {
  CLASSES, DEPARTMENTS, DOCUMENT_RULES, INITIAL_VALUES, PROGRAM_LEVELS, SUBJECT_GROUP_LABELS, composeName, docFieldId, docTypeOf, fullNameOf,
  isDocField, mainGroupOf, passportRequired, programLevelOfClass, setAdmissionClasses, setDocumentRules,
} from "../features/student/admission/AdmissionSchema";

// The admission form of the student portal, for an applicant (registered, not admitted yet).
// The server keeps one application per applicant: draft -> submitted -> approved -> fee paid -> admitted.
// Every call is limited by the server to the signed-in applicant's own application ("own" scope).

const dataOf = (response) => response.data.data;
const day = (value) => (value ? String(value instanceof Date ? value.toISOString() : value).slice(0, 10) : "");
const rupees = (paise) => Math.round(Number(paise || 0)) / 100;
const str = (value) => (value === undefined || value === null ? "" : String(value));
const blank = (value) => value === undefined || value === null || String(value).trim() === "";

/**
 * The documents an applicant with these details must / may upload, from the server's document rules
 * (the same rules the server checks on submit and when the documents are approved).
 */
export async function fetchDocumentRules({ casteCategory, feesCategory, hasGap } = {}) {
  const params = { hasGap: hasGap ? "true" : "false" };
  if (casteCategory) params.casteCategory = casteCategory;
  if (feesCategory) params.feesCategory = feesCategory;
  const data = dataOf(await http.get("/admissions/document-rules", { params }));
  return data?.documents || [];
}

/** The subjects offered for a class in its first semester, grouped by NEP category. */
export async function fetchOfferedSubjects(programId, yearOfStudy = 1) {
  return dataOf(await http.get("/admissions/subjects", { params: { programId, yearOfStudy } })) || {};
}

// The chosen subjects as the server takes them: { major: [subjectId], ... }.
const picksOf = (nep = {}) =>
  Object.fromEntries(Object.keys(SUBJECT_GROUP_LABELS).map((group) => [group, (nep[group] || []).map((s) => s.id)]));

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
    // Main Group of the class, set by the server from the program (shown read-only in step 6).
    mainGroup: p.mainGroup || "",
  }));
  setAdmissionClasses(classes);
  const years = options?.academicYears || [];
  const year = years.find((y) => y.status === "current") || years[0] || null;
  return { classes, academicYear: year };
}

// ---------------------------------------------------------------- form values <-> server application
function toServer(v) {
  // The generated full name, or the applicant's own correction of it.
  const name = fullNameOf(v);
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
    // "Not applicable" is never an answer for a foreign student (fees category N.R.I. / SAARC / FOREIGNER).
    passport: v.passportNA && !passportRequired(v)
      ? { notApplicable: true }
      : {
          notApplicable: false, passportType: v.passportType || undefined, country: v.passCountry, countryCode: v.countryCode,
          number: v.passportNo, placeOfIssue: v.placeOfIssue, issueDate: date(v.ppIssue), expiryDate: date(v.ppExpiry),
          visaNo: v.visaNo, visaNature: v.visaNature || undefined, visaIssuedAt: v.visaIssuedAt, visaEntries: v.visaEntries || undefined,
          visaIssueDate: date(v.visaIssue), visaExpiryDate: date(v.visaExpiry), universityLetterNo: v.uniLetterNo,
          universityLetterDate: date(v.uniLetterDate), universityIdNo: v.uniIdNo, residencePermitNo: v.rpNo,
          residencePermitFrom: date(v.rpFrom), residencePermitTill: date(v.rpTill), fsisId: v.fsisId,
        },
    // The Main Group always follows the class (the server checks it); the Major / Minor Groups follow the chosen subjects.
    subjects: { mainGroup: mainGroupOf(v) || undefined },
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
  const names = {
    surname: str(s.surname), firstName: str(s.firstName), middleName: str(s.middleName), noMiddle: !!s.noMiddleName,
    nameFormat: s.nameCombination || INITIAL_VALUES.nameFormat,
  };
  // A saved name that differs from the generated one is the applicant's own correction: keep it as it is.
  const fullNameEdited = !blank(s.fullName) && str(s.fullName) !== composeName(names);
  // The chosen subjects with their codes and names, as the server resolved them.
  const nep = Object.fromEntries(
    Object.entries(app.subjectChoices || {})
      .filter(([, list]) => list?.length)
      .map(([group, list]) => [group, list.map((x) => ({ id: String(x.id), code: x.code, name: x.name }))]),
  );
  return {
    ...INITIAL_VALUES,
    programLevel: PROGRAM_LEVELS.find((p) => p.value === programLevelOfClass(programName))?.label || "",
   
    class: app.program?.name || programName || "",
    admissionType: str(app.admissionType), divisionType: str(app.divisionType), feesCategory: str(app.feesCategory),
    abcId: str(app.abcId), aadhaar: "", aadhaarMasked: app.aadhaarMasked || "",
    nep,
    ...names, fullName: str(s.fullName), fullNameEdited, gender: str(s.gender),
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

// The document rules of an application, from its checklist (what applies to it, required or optional).
const rulesOf = (checklist = []) =>
  checklist.map(({ type, label, required, why, image }) => ({ type, label, required, why, image: image || null }));

/**
 * The application's documents for the file boxes and the printable form: one value per uploaded document, keyed by
 * its form field, with its review state ("pending" / "verified" / "rejected") and the office's note.
 * `thumbnails` names the document types whose file is fetched for a preview (all of them when true).
 */
async function documentValues(applicationId, { thumbnails = true } = {}) {
  const data = await http.get(`/admissions/applications/${applicationId}/documents`).then(dataOf).catch(() => null);
  const checklist = data?.checklist || [];
  const wanted = (type) => (Array.isArray(thumbnails) ? thumbnails.includes(type) : !!thumbnails);
  const files = {};
  await Promise.all(
    checklist
      .filter((item) => item.uploaded && item.documentId)
      .map(async (item) => {
        const blob = wanted(item.type)
          ? await http.get(`/admissions/documents/${item.documentId}/download`, { responseType: "blob" }).then((r) => r.data).catch(() => null)
          : null;
        files[docFieldId(item.type)] = {
          name: item.fileName || item.label,
          size: Math.round(Number(item.sizeBytes || blob?.size || 0) / 1024),
          data: blob ? URL.createObjectURL(blob) : "",
          documentId: item.documentId,
          proofType: item.proofType || "", // Local Address Proof: which document it is
          status: item.state,
          reviewNote: item.reviewNote || "",
          reviewedAt: item.reviewedAt || null,
        };
      }),
  );
  return { files, rules: rulesOf(checklist), available: !!data };
}

// The form values with the uploaded files, and the Local Address Proof's document type taken from its file.
const withFiles = (values, files) => ({ ...values, ...files, addressProofType: files[docFieldId("addressProof")]?.proofType || "" });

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
 * A student passes the id of the application they were admitted with; an applicant gets their latest one.
 */
export async function loadApplicantAdmission(applicationId) {
  const [{ academicYear }, me, list] = await Promise.all([
    loadAdmissionOptions(),
    http.get("/auth/me").then(dataOf),
    applicationId ? [{ id: applicationId }] : http.get("/admissions/applications", { params: { limit: 1 } }).then(dataOf),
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
  const [app, docs] = await Promise.all([http.get(`/admissions/applications/${id}`).then(dataOf), documentValues(id)]);
  const files = docs.files;
  if (docs.available) setDocumentRules(docs.rules);
  const programName = app.program?.name || latest.program?.name || CLASSES.find((c) => c.id === String(app.programId))?.name || "";
  const values = withFiles(fromServer(app, programName), files);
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
    // The step the draft was saved on, to resume the form there.
    draftProgress: app.status === "draft" ? app.formProgress || null : null,
    fees,
    dates,
  };
}

// Uploads the files chosen in the form since it was loaded, for the documents that apply to this applicant.
async function uploadNewFiles(applicationId, values) {
  const applicable = new Set(DOCUMENT_RULES.map((rule) => rule.type));
  for (const [field, val] of Object.entries(values)) {
    if (!isDocField(field) || !val?.file) continue; // not changed since it was loaded
    const type = docTypeOf(field);
    if (applicable.size && !applicable.has(type)) continue; // no longer applies (category changed)
    const form = new FormData();
    form.append("type", type);
    if (type === "addressProof") form.append("proofType", values.addressProofType || "");
    form.append("file", val.file, val.file.name);
    await http.post(`/admissions/applications/${applicationId}/documents`, form, { headers: { "Content-Type": "multipart/form-data" } });
  }
}

// Saves the subjects the applicant chose (server checks them against the class's offered subjects).
async function saveSubjects(applicationId, nep) {
  await http.put(`/admissions/applications/${applicationId}/subjects`, picksOf(nep));
}

// Not form answers: kept elsewhere (Aadhaar never comes back, subjects have their own call, the address proof's type is
// saved with its file) or only a helper of the form (whether the full name was corrected by hand).
const NOT_FORM = new Set(["aadhaar", "aadhaarMasked", "nep", "addressProofType", "fullNameEdited"]);
const formChanged = (before = {}, after = {}) =>
  Object.keys({ ...before, ...after }).some((k) => !isDocField(k) && !NOT_FORM.has(k) && str(before[k]) !== str(after[k]));

/**
 * Saves the admission form for the signed-in applicant and submits it.
 *  - New: creates the application (programme and academic year from the class), uploads the files, submits.
 *  - Draft or returned for correction: saves the changes, uploads changed files, submits again.
 *  - Under review: the form itself is locked, but documents can still be replaced.
 * Answers with the saved application in the shape the Admission pages use.
 */
/**
 * Creates the application (status draft) or saves the form into the existing one, then its subjects and newly chosen
 * files. Shared by Save draft and Submit; it never submits. A draft may still change its class (the server then
 * clears the old class's subjects); `extra` carries fields that are not form answers (the draft's form progress).
 */
async function persistForm({ values, id, status, extra = {} }) {
  const { classes, academicYear } = await loadAdmissionOptions();
  const cls = classes.find((c) => c.name === values.class);
  const body = { ...toServer(values), ...extra };

  if (!id) {
    if (!cls) throw new Error("Select the class you are applying for.");
    if (!academicYear) throw new Error("Admissions are not open right now. Please try again later.");
    const created = dataOf(await http.post("/admissions/applications", { ...body, academicYearId: String(academicYear._id || academicYear.id), programId: cls.id, yearOfStudy: 1 }));
    id = String(created._id || created.id);
    status = created.status;
  } else if (["draft", "returned"].includes(status)) {
    await http.patch(`/admissions/applications/${id}`, status === "draft" && cls ? { ...body, programId: cls.id } : body);
  }

  if (["draft", "returned"].includes(status)) await saveSubjects(id, values.nep);
  await uploadNewFiles(id, values);
  return { id, status };
}

/**
 * Save draft: stores everything filled in so far on the server (the applicant's own application, status stays
 * "draft"), with the step the applicant is on, so they can sign out and continue later. Nothing is submitted and no
 * required field is checked. Answers with the draft id and the form values as saved (uploaded files become server
 * references, so they are not sent again on the next save).
 */
export async function saveApplicantDraft({ values, draftId, progress }) {
  const extra = progress ? { formProgress: { step: progress.step, furthestStep: progress.furthestStep } } : {};
  const { id } = await persistForm({ values, id: draftId || null, status: draftId ? "draft" : null, extra });
  const app = dataOf(await http.get(`/admissions/applications/${id}`));
  if (app.status !== "draft") throw new Error("This application has already been submitted.");
  const docs = await documentValues(id);
  if (docs.available) setDocumentRules(docs.rules);
  const saved = fromServer(app, values.class);
  return {
    draftId: String(id),
    progress: app.formProgress || null,
    values: withFiles(saved, docs.files),
  };
}

export async function saveApplicantApplication({ values, previous, draftId }) {
  let id = previous?.id || draftId || null;
  let status = previous?.status || (draftId ? "draft" : null);
  if (id && !["draft", "returned"].includes(status) && formChanged(previous?.values, values)) {
    throw new Error("Your form is under review, so its details can no longer be changed. You can still replace documents. Contact the admission office for other corrections.");
  }
  ({ id, status } = await persistForm({ values, id, status }));
  if (["draft", "returned"].includes(status)) await http.post(`/admissions/applications/${id}/submit`);

  const app = dataOf(await http.get(`/admissions/applications/${id}`));
  const docs = await documentValues(id);
  if (docs.available) setDocumentRules(docs.rules);
  return workspaceApplication(app, { ...values, aadhaarMasked: app.aadhaarMasked || values.aadhaarMasked || "", ...docs.files });
}

/**
 * The complete application form for the admission office: the applicant's answers, programme and academic year
 * names, chosen subjects and every document with its review state. Only the photo and signature files are fetched
 * (shown on the form); the other documents are opened from Verify Documents.
 */
export async function loadApplicationForm(applicationId) {
  const [app, docs] = await Promise.all([
    http.get(`/admissions/applications/${applicationId}`).then(dataOf),
    documentValues(applicationId, { thumbnails: ["photo", "signature"] }),
  ]);
  const values = withFiles(fromServer(app, app.program?.name), docs.files);
  return {
    application: {
      id: String(app._id || app.id),
      ref: app.applicationNumber || "",
      status: app.status,
      submittedOn: app.submittedAt || app.createdAt || null,
      values,
    },
    academicYear: app.academicYear?.label || "",
    rules: docs.rules,
    // Revoke the preview URLs when the form is closed.
    release: () => Object.values(docs.files).forEach((f) => f.data && URL.revokeObjectURL(f.data)),
  };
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
