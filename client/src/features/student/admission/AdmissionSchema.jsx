/* ------------------------------------------------------------------ */
/* Admission form schema — the 104 fields, grouped in the 8 steps.     */
/* The dropdown values are the ones the server accepts                 */
/* (server/src/utils/constants.js); the class list is the programmes   */
/* open for admission, loaded from the server.                         */
/* ------------------------------------------------------------------ */

// Programmes open for admission: [{ id, name, section, mainGroup }]. Filled from the server by setAdmissionClasses().
// mainGroup is the class's Main Group as the server sets it (its faculty, or its department's name).
export const CLASSES = [];
export function setAdmissionClasses(list) {
  CLASSES.splice(0, CLASSES.length, ...(list || []));
}

// Admission form "Select Program" categories -> program levels coming from the server.
// Ph.D. / Post-Doctoral are research programmes, so they appear under PG.
export const PROGRAM_LEVELS = [
  { value: "UG", label: "UG (Undergraduate)", levels: ["Undergraduate"] },
  { value: "PG", label: "PG (Post Graduate)", levels: ["Post Graduate", "Ph.D.", "Post-Doctoral"] },
  { value: "Certificate", label: "Certificate", levels: ["Certificate Course"] },
  { value: "Diploma", label: "Diploma", levels: ["UG Diploma", "PG Diploma"] },
];
const levelOfProgram = (programLevel) => PROGRAM_LEVELS.find((p) => p.value === programLevel)?.levels || [];
export const programLevelOfClass = (className) => {
  const level = CLASSES.find((c) => c.name === className)?.level;
  return PROGRAM_LEVELS.find((p) => p.levels.includes(level))?.value || "";
};
const classesForProgram = (programLevel) => {
  const levels = levelOfProgram(programLevel);
  if (!levels.length) return [];
  return CLASSES.filter((c) => levels.includes(c.level)).map((c) => c.name);
};
// The documents this applicant must / may upload, exactly as the server's document rules say: from
// GET /admissions/document-rules while the form is filled in, and from the application's own checklist afterwards.
// [{ type, label, required, why, image: { width, height } | null }]. Filled by setDocumentRules().
export const DOCUMENT_RULES = [];
export function setDocumentRules(list) {
  DOCUMENT_RULES.splice(0, DOCUMENT_RULES.length, ...(list || []));
}

// The subjects offered for the chosen class in its first semester, grouped by NEP category, from the server's Subject
// list: { major: [{ _id, code, name, credits }], ... }. Filled by setOfferedSubjects().
export const OFFERED_SUBJECTS = {};
export function setOfferedSubjects(groups) {
  for (const key of Object.keys(OFFERED_SUBJECTS)) delete OFFERED_SUBJECTS[key];
  Object.assign(OFFERED_SUBJECTS, groups || {});
}
const offeredCount = () => Object.values(OFFERED_SUBJECTS).reduce((n, list) => n + (list?.length || 0), 0);
const subjectId = (s) => String(s?._id || s?.id);
/** The compulsory subjects of the chosen class: every major subject that is not an elective (the server's rule too). */
export const compulsorySubjects = () => (OFFERED_SUBJECTS.major || []).filter((s) => !s.isElective);
export const isCompulsory = (group, subject) => group === "major" && compulsorySubjects().some((s) => subjectId(s) === subjectId(subject));
/** The picks with every compulsory subject of the class added (nothing else changes). */
export function withCompulsory(nep = {}) {
  const major = [...(nep.major || [])];
  for (const s of compulsorySubjects()) {
    if (!major.some((x) => x.id === subjectId(s))) major.push({ id: subjectId(s), code: s.code, name: s.name });
  }
  return { ...nep, major };
}

// NEP subject categories (server SUBJECT_CATEGORIES), in the order the form lists them.
export const SUBJECT_GROUP_LABELS = {
  major: "Major", minor: "Minor", openElective: "Open Elective (OE)", vsc: "Vocational Skill Course (VSC)",
  sec: "Skill Enhancement Course (SEC)", aec: "Ability Enhancement Course (AEC)", iks: "Indian Knowledge System (IKS)",
  vec: "Value Education Course (VEC)", ccProject: "Co-curricular / Project (CC)",
};
export const nepCount = (nep) => Object.values(nep || {}).reduce((n, list) => n + (list?.length || 0), 0);

// Form field id of each document type. The first seven keep the ids the form has always used.
const DOC_FIELD_IDS = {
  aadhaar: "docAadhaar", addressProof: "docAddress", originalLc: "docLc", marksheet10: "docMark10", marksheet12: "docMark12",
  photo: "photo", signature: "signature",
};
export const docFieldId = (type) => DOC_FIELD_IDS[type] || `doc_${type}`;
export const docTypeOf = (fieldId) =>
  Object.keys(DOC_FIELD_IDS).find((type) => DOC_FIELD_IDS[type] === fieldId) || (String(fieldId).startsWith("doc_") ? String(fieldId).slice(4) : null);
export const isDocField = (fieldId) => !!docTypeOf(fieldId);
const PHOTO_TYPES = ["photo", "signature"];

// Same departments as the college website's Departments pages
export const DEPARTMENTS = {
  Arts: ["English", "Political Science", "Sociology", "Psychology", "Economics", "Marathi", "Hindi", "Urdu", "Arabic", "History"],
  Commerce: ["B.Com.", "BBA", "BBA (CA)", "M.Com."],
  Science: ["BCA (Science)", "Computer Science", "Chemistry", "Microbiology", "Statistics", "Electronics", "Physics", "Zoology", "Biotechnology", "Mathematics", "Botany", "Environmental Science"],
};

// Server enums (server/src/utils/constants.js).
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const ADMISSION_TYPES = ["Provisional"];
const DIVISION_TYPES = ["P.N.G.", "Grantable"];
const FEES_CATEGORIES = ["PAYING", "OTHER STATE", "N.R.I.", "SAARC", "FOREIGNER", "PM J&K SCH."];
// Foreign students (server PASSPORT_REQUIRED_FEES_CATEGORIES): the passport details are compulsory for them.
export const PASSPORT_REQUIRED_FEES_CATEGORIES = ["N.R.I.", "SAARC", "FOREIGNER"];
export const passportRequired = (v) => PASSPORT_REQUIRED_FEES_CATEGORIES.includes(v?.feesCategory);
// Server ADDRESS_PROOF_TYPES: what the Local Address Proof upload is.
export const ADDRESS_PROOF_TYPES = ["Light Bill", "Aadhaar", "Ration Card"];
// Server NAME_COMBINATIONS.
export const NAME_FORMATS = ["Surname First Middle", "First Middle Surname", "Surname First (no middle)", "First Surname (no middle)"];
const GENDERS = ["Male", "Female", "Transgender"];
const MARITAL_STATUSES = ["Single", "Married", "Divorced", "Separated", "Widow/Widower"];
const HANDICAPS = ["No", "Acid Attack Victim", "Autism Spectrum Disorder", "Blind", "Cerebral Palsy", "Chronic Neurological Conditions", "Deaf", "Dumb", "Dwarfism", "Hearing Imairment", "Hemophilia", "Intellectual Disability - Mentally", "L.D.", "Leprosy Cured Persons", "Locomotor Disability", "Low Vision/Partial Blind", "Mental Illness", "Multiple Disabilities", "Multiple Sclerosis", "Muscular Dystrophy", "Orthopedic", "Orthopedic Disability", "Parkinsons Disease", "Sickle Cell Disease", "Spastic", "Specific Learning Disability", "Speech and Language Disability", "Thalassemia / Cancer"];
const RELIGIONS = ["BUDDHIST", "CHRISTIAN", "HINDU", "ISLAM", "ISLAM-MUSLIM", "JAIN", "JUDAISM", "MUSLIM", "PARSI", "SIKH"];
const CASTE_CATEGORIES = ["OPEN", "EWS", "NT-B", "NT-C", "NT-D", "OBC", "SBC", "SC", "SEBC", "ST", "VJ-A"];
const MINORITY_TYPES = ["Religious", "Linguistic", "No"];
const MINORITY_DETAILS = ["Buddhist", "Christian", "Jain", "Muslim", "Navbodh", "Parsi", "Sikh"];
const ELIGIBILITIES = ["Foreigner", "J & K Quota", "N.R.I.", "Other Board/Other University", "Other Institute/College", "Other State", "P.I.O.", "SAARC", "Same Institute/College"];
const STATES_OF_RESIDENCE = ["Maharashtra", "Out Of Maharastra"];
const EXAM_RESULTS = ["-", "A Grade", "A.T.K.T.", "A+ Grade", "Appeared", "B Grade", "B+ Grade", "C Grade", "C+ Grade", "D Grade", "D+ Grade", "Distinction", "Fail", "I Class", "II Class", "O Grade", "Pass Class"];
const EXAM_ATTEMPTS = ["1st", "2nd", "3rd", "4th", "5th"];
const PASSPORT_TYPES = ["P"];
const VISA_NATURES = ["-", "Business", "Conference", "Employment", "Entry", "Journalist", "Other", "Student", "Tourist", "Transit"];
const VISA_ENTRIES = ["Double", "Multiple", "Single", "Triple"];
const YN = ["Yes", "No"];
const COUNTRIES = ["India", "Other"];
const TALUKAS = ["Haveli", "Pune City", "Mulshi", "Maval", "Khed", "Baramati", "Other"];
const LOCATIONS = ["Urban", "Rural"];

const P12 = /^\d{12}$/, P10 = /^[6-9]\d{9}$/, P6 = /^\d{6}$/, P4 = /^\d{4}$/;
const EMAIL = /^\S+@\S+\.\S+$/;

const f = (id, label, type = "text", o = {}) => ({ id, label, type, req: true, ...o });
const sel = (id, label, options, o = {}) => f(id, label, "select", { options, ...o });
const dt = (id, label, o = {}) => f(id, label, "date", o);
const file = (id, label, o = {}) => f(id, label, "file", o);

export const sectionOf = (v) => CLASSES.find((c) => c.name === v.class)?.section || "";
/** The Main Group of the chosen class, as the server gives it (never chosen by the applicant). */
export const mainGroupOf = (v) => CLASSES.find((c) => c.name === v.class)?.mainGroup || "";

/**
 * The student's full name in the chosen format: "Khan Aafiya Tauhid" (Surname First Middle), "Aafiya Tauhid Khan"
 * (First Middle Surname), "Khan Aafiya" / "Aafiya Khan" (the two formats without the middle name). The middle name is
 * left out when "I don't have middle name" is ticked. Empty parts and extra spaces are dropped.
 */
export function composeName(v = {}) {
  const clean = (x) => String(x ?? "").trim().replace(/\s+/g, " ");
  const surname = clean(v.surname);
  const first = clean(v.firstName);
  const middle = v.noMiddle ? "" : clean(v.middleName);
  const order = {
    "Surname First Middle": [surname, first, middle],
    "First Middle Surname": [first, middle, surname],
    "Surname First (no middle)": [surname, first],
    "First Surname (no middle)": [first, surname],
  }[v.nameFormat] || [surname, first, middle];
  return order.filter(Boolean).join(" ");
}
// The fields the generated full name is built from: changing one of them builds the name again.
export const NAME_PARTS = ["surname", "firstName", "middleName", "noMiddle", "nameFormat"];
/** The full name to show and save: the applicant's own correction once they edited it, otherwise the generated one. */
export const fullNameOf = (v = {}) => (v.fullNameEdited ? String(v.fullName ?? "") : composeName(v));

const notNA = (v) => passportRequired(v) || !v.passportNA;
const pp = (field) => ({ ...field, showIf: notNA });

export const STEPS = [
  {
    id: "admission", title: "Admission Form Information", short: "Admission",
    fields: [
      sel("programLevel", "Select Program", PROGRAM_LEVELS.map((p) => p.label), { hint: "Choose UG / PG / Certificate / Diploma first" }),
      sel("class", "Select Class", (v) => {
        const code = PROGRAM_LEVELS.find((p) => p.label === v.programLevel)?.value;
        return code ? classesForProgram(code) : [];
      }, { hint: "Select a program first" }),
      sel("admissionType", "Admission Type", ADMISSION_TYPES),
      f("section", "Section", "text", { readOnly: true, auto: (v) => sectionOf(v) }),
      f("classShown", "Class", "text", { readOnly: true, auto: (v) => v.class || "" }),
      sel("divisionType", "Division Type", DIVISION_TYPES),
      sel("feesCategory", "Fees Category", FEES_CATEGORIES),
      f("abcId", "Acad. Bank of Credits (ABC ID) / APAAR ID", "text", { pattern: P12, msg: "ABC ID / APAAR ID must be 12 digits", inputMode: "numeric", maxLength: 12 }),
      f("aadhaar", "Aadhaar Card Number", "text", {
        pattern: P12, msg: "Aadhaar must be 12 digits", inputMode: "numeric", maxLength: 12,
        // Always required. A number already saved on the server (it is never sent back) counts as filled in, so it is
        // only typed again to change it.
        savedIf: (v) => !!v.aadhaarMasked,
        hintIf: (v) => (v.aadhaarMasked ? `Saved as ${v.aadhaarMasked}. Leave empty to keep it.` : ""),
      }),
    ],
  },
  {
    id: "student", title: "Student's Information", short: "Student",
    fields: [
      f("surname", "Student's Surname"),
      f("firstName", "Student's First Name"),
      f("middleName", "Student's Middle Name", "text", { reqIf: (v) => !v.noMiddle, disabledIf: (v) => v.noMiddle }),
      f("noMiddle", "I don't have middle name", "checkbox", { req: false }),
      sel("nameFormat", "Full Name Format (name as per last mark sheet)", NAME_FORMATS),
      f("fullName", "Student's Full Name (As per last mark sheet)", "text", { auto: fullNameOf, editable: true, hint: "Filled automatically — edit if it differs from your mark sheet" }),
      sel("gender", "Gender", GENDERS),
      f("addr1", "Student's Address Line One (Local Address)", "text", { wide: true }),
      f("addr2", "Student's Address Line Two (Local Address)", "text", { wide: true }),
      sel("country", "Country", COUNTRIES),
      f("pincode", "Pincode", "text", { pattern: P6, msg: "Pincode must be 6 digits", inputMode: "numeric", maxLength: 6 }),
      f("state", "State"),
      f("district", "District"),
      sel("taluka", "Taluka", TALUKAS),
      sel("location", "Location", LOCATIONS),
      f("mobile", "Student's Mobile No.", "tel", { pattern: P10, msg: "Enter a valid 10-digit mobile number", inputMode: "numeric", maxLength: 10 }),
      f("email", "Student's Email ID", "email", { pattern: EMAIL, msg: "Enter a valid email address" }),
      dt("dob", "Birth Date"),
      f("birthPlace", "Birth Place"),
      sel("birthCountry", "Birth Place Country", COUNTRIES),
      sel("nationality", "Nationality", ["Indian", "Other"]),
      sel("motherTongue", "Mother Tongue", ["Marathi", "Hindi", "Urdu", "English", "Gujarati", "Kannada", "Other"]),
      sel("marital", "Marital Status", MARITAL_STATUSES),
      sel("bloodGroup", "Blood Group", ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"]),
      sel("handicap", "Handicap", HANDICAPS),
      sel("religion", "Religion", RELIGIONS),
      sel("caste", "Caste", ["Not Applicable", "Other (as per certificate)"]),
      sel("subCaste", "Sub Caste", ["Not Applicable", "Other (as per certificate)"]),
      sel("casteCategory", "Caste Category", CASTE_CATEGORIES),
      f("casteValidity", "Caste Validity No.", "text", { hint: "Enter NA if not applicable" }),
      sel("isMinority", "Is Minority?", MINORITY_TYPES),
      sel("minorityDetail", "Minority Detail", MINORITY_DETAILS, { showIf: (v) => !!v.isMinority && v.isMinority !== "No" }),
    ],
  },
  {
    id: "parent", title: "Parent's Information", short: "Parent",
    fields: [
      f("fatherName", "Father's Full Name (As per documents)"),
      f("motherName", "Student's Mother Name (Only First Name)"),
      f("sameAddress", "Click here if Same as Student's Address Details", "checkbox", { req: false }),
      f("pAddr1", "Parent Address (Permanent Address) Line 1", "text", { wide: true, copyFrom: "addr1" }),
      f("pAddr2", "Parent Address (Permanent Address) Line 2", "text", { wide: true, req: false, copyFrom: "addr2" }),
      sel("pCountry", "Country", COUNTRIES, { copyFrom: "country" }),
      f("pPincode", "Pincode", "text", { pattern: P6, msg: "Pincode must be 6 digits", inputMode: "numeric", maxLength: 6, copyFrom: "pincode" }),
      f("pState", "State", "text", { copyFrom: "state" }),
      f("pDistrict", "District", "text", { copyFrom: "district" }),
      sel("pTaluka", "Taluka", TALUKAS, { copyFrom: "taluka" }),
      sel("pLocation", "Location", LOCATIONS, { copyFrom: "location" }),
      f("fatherMobile", "Father's Mobile No.", "tel", { pattern: P10, msg: "Enter a valid 10-digit mobile number", inputMode: "numeric", maxLength: 10 }),
      f("motherMobile", "Mother's Mobile No.", "tel", { pattern: P10, msg: "Enter a valid 10-digit mobile number", inputMode: "numeric", maxLength: 10 }),
      f("parentEmail", "Parent Email Id", "email", { pattern: EMAIL, msg: "Enter a valid email address" }),
      f("parentAlumni", "Is Parent Alumni?", "radio", { options: YN }),
    ],
  },
  {
    id: "last", title: "Last Year's Details (TC/LC) / Migration / Eligibility", short: "Last Year",
    fields: [
      f("lastClass", "Last Attended Class"),
      f("lastInstitute", "Last Attended Institute Name", "text", { wide: true }),
      f("lastBoard", "Last Attended Board/University Name", "text", { wide: true }),
      sel("eligibility", "Eligibility", ELIGIBILITIES),
      sel("stateOfResidence", "State Of Residence", STATES_OF_RESIDENCE),
      f("lastExam", "Last Qualified Examination"),
      sel("passMonth", "Last Exam Passing Month", MONTHS),
      f("passYear", "Last Exam Passing Year", "text", { pattern: P4, msg: "Enter a 4-digit year", inputMode: "numeric", maxLength: 4 }),
      f("obtained", "Last Exam Obtained Marks", "text", { inputMode: "decimal", pattern: /^\d+(\.\d+)?$/, msg: "Enter marks as a number" }),
      f("outOf", "Last Exam Out of Marks", "text", { inputMode: "decimal", pattern: /^\d+(\.\d+)?$/, msg: "Enter marks as a number" }),
      f("percentage", "Last Exam Percentage", "text", {
        readOnly: true,
        auto: (v) => (+v.outOf > 0 && v.obtained !== undefined && v.obtained !== "" ? ((+v.obtained / +v.outOf) * 100).toFixed(2) + "%" : ""),
      }),
      sel("result", "Last Exam Result", EXAM_RESULTS),
      sel("attempt", "Last Exam Attempt", EXAM_ATTEMPTS),
      f("seatNo", "Last Exam Seat No."),
      f("tcNo", "T.C/L.C. No.", "text", { req: false }),
      dt("tcDate", "T.C/L.C. Issue Date", { req: false }),
      f("migNo", "Migration Cert. No.", "text", { req: false }),
      dt("migDate", "Migration Issue Date", { req: false }),
      sel("gap", "Gap", ["No Gap", "1 Year", "2 Years", "3 Years", "More than 3 Years"]),
    ],
  },
  {
    id: "passport", title: "Passport Information", short: "Passport",
    fields: [
      // Foreign students (fees category N.R.I. / SAARC / FOREIGNER) must fill in the passport: no "not applicable" box for them.
      f("passportNA", "Click Here if Not Applicable to You", "checkbox", { req: false, showIf: (v) => !passportRequired(v) }),
      pp(sel("passportType", "Passport Type", PASSPORT_TYPES)),
      pp(sel("passCountry", "Country", COUNTRIES)),
      pp(f("countryCode", "Country Code")),
      pp(f("passportNo", "Passport Number")),
      pp(f("placeOfIssue", "Place Of Issue")),
      pp(dt("ppIssue", "Issue Date")),
      pp(dt("ppExpiry", "Expiry Date")),
      pp(f("visaNo", "Visa No.")),
      pp(sel("visaNature", "Nature Of Visa", VISA_NATURES)),
      pp(f("visaIssuedAt", "Issued At")),
      pp(sel("visaEntries", "No. Of Entries", VISA_ENTRIES)),
      pp(dt("visaIssue", "Visa Issue Date")),
      pp(dt("visaExpiry", "Visa Expiry Date")),
      pp(f("uniLetterNo", "University Letter No.")),
      pp(dt("uniLetterDate", "University Letter Date")),
      pp(f("uniIdNo", "University ID No.")),
      pp(f("rpNo", "R.P. No.")),
      pp(dt("rpFrom", "R.P. Valid From")),
      pp(dt("rpTill", "R.P. Valid Till")),
      pp(f("fsisId", "FSIS ID")),
    ],
  },
  {
    id: "subjects", title: "Subject's Information", short: "Subjects",
    fields: [
      sel("mainGroup", "Main Group", (v) => DEPARTMENTS[sectionOf(v)] || [], { hint: "Select your class first" }),
      sel("majorGroup", "Major Groups", (v) => (DEPARTMENTS[sectionOf(v)] || []).filter((d) => d !== v.mainGroup)),
      sel("minorGroup", "Minor Groups", (v) => (DEPARTMENTS[sectionOf(v)] || []).filter((d) => d !== v.mainGroup && d !== v.majorGroup)),
    ],
  },
  {
    id: "documents", title: "Upload Required Documents", short: "Documents",
    fields: [
      file("docAadhaar", "1) Aadhar Card", { req: false }),
      file("docAddress", "2) Local Address Proof"),
      file("docLc", "3) Original L.C."),
      file("docMark10", "4) Xerox Mark Sheet (10th)"),
      file("docMark12", "5) Xerox Mark Sheet (12th)"),
    ],
  },
  {
    id: "photo", title: "Photo & Signature", short: "Photo",
    fields: [
      file("photo", "Upload Passport Size Photo", { req: false, photo: true }),
      file("signature", "Upload Scanned Signature", { req: false, photo: true }),
    ],
  },
  // The upload fields come from the server's document rules (DOCUMENT_RULES): only the documents that apply to this
  // applicant, required ones marked, optional ones allowed.
  { id: "documents", title: "Upload Required Documents", short: "Documents", docs: "documents", fields: [] },
  { id: "photo", title: "Photo & Signature", short: "Photo", docs: "photo", fields: [] },
];

function documentFields(step, rules) {
  const photoStep = step.docs === "photo";
  return rules
    .filter((rule) => PHOTO_TYPES.includes(rule.type) === photoStep)
    .map((rule, i) =>
      file(docFieldId(rule.type), photoStep ? `Upload ${rule.label}` : `${i + 1}) ${rule.label}`, {
        req: !!rule.required, docType: rule.type, image: rule.image || null, photo: photoStep,
      }),
    );
}

/** The fields of a step; the two document steps are built from the document rules. */
export const fieldsOf = (step, rules = DOCUMENT_RULES) => (step.docs ? documentFields(step, rules) : step.fields);

export const INITIAL_VALUES = {
  country: "India", birthCountry: "India", nationality: "Indian", marital: "Single", handicap: "No",
  nameFormat: "Surname First Middle", passportNA: true, sameAddress: false, noMiddle: false,
  programLevel: "",
};

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

export const isVisible = (fld, v) => !fld.showIf || fld.showIf(v);
export const optionsOf = (fld, v) => (typeof fld.options === "function" ? fld.options(v) : fld.options || []);
export const isRequired = (fld, v) => fld.req && !fld.readOnly && (!fld.reqIf || fld.reqIf(v));
export const isDisabled = (fld, v) => !!(fld.readOnly || fld.disabledIf?.(v) || (fld.copyFrom && v.sameAddress));

export function getValue(fld, v) {
  if (fld.copyFrom && v.sameAddress) return v[fld.copyFrom] ?? "";
  if (fld.readOnly && fld.auto) return fld.auto(v);
  // Generated but editable (the full name): auto() itself returns the applicant's correction once they made one.
  if (fld.editable && fld.auto) return fld.auto(v);
  if (fld.auto) return v[fld.id] ?? fld.auto(v);
  if (fld.type === "checkbox") return !!v[fld.id];
  return v[fld.id] ?? "";
}

export const stepFields = (step, v, rules = DOCUMENT_RULES) => fieldsOf(step, rules).filter((x) => isVisible(x, v));
const empty = (val) => val === "" || val == null || val === false;
const emptyFor = (fld, val) => (fld.type === "nep" ? nepCount(val) === 0 : empty(val));

/** What is wrong with the chosen subjects (the server checks the same on submit), or "". */
export function subjectProblem(nep = {}) {
  const major = new Set((nep.major || []).map((s) => s.id));
  const missing = compulsorySubjects().filter((s) => !major.has(subjectId(s)));
  if (missing.length) return `Compulsory subject${missing.length > 1 ? "s" : ""} missing: ${missing.map((s) => s.code).join(", ")}`;
  if ((OFFERED_SUBJECTS.minor || []).length && !(nep.minor || []).length) return "Choose at least one minor subject";
  return "";
}

/**
 * The Local Address Proof must say which document it is. A file already on the server keeps its type; choosing another
 * type means the matching document has to be uploaded again.
 */
export function addressProofProblem(file, proofType) {
  if (!file) return "";
  if (!ADDRESS_PROOF_TYPES.includes(proofType)) return "Select the Local Address Proof document type";
  if (!file.file && file.proofType !== proofType) {
    return file.proofType
      ? `This file was uploaded as ${file.proofType}. Choose the ${proofType} file to replace it.`
      : `Choose the ${proofType} file again so its document type is saved.`;
  }
  return "";
}

export function validateStep(step, v) {
  const errors = {};
  for (const fld of stepFields(step, v)) {
    if (fld.type === "checkbox" || isDisabled(fld, v)) continue;
    const val = getValue(fld, v);
    if (isRequired(fld, v) && emptyFor(fld, val) && !fld.savedIf?.(v)) {
      errors[fld.id] = fld.type === "file" ? "Please upload this document" : fld.type === "nep" ? "Choose your subjects" : "This field is required";
      continue;
    }
    if (emptyFor(fld, val)) continue;
    if (fld.type === "nep") {
      const problem = subjectProblem(val);
      if (problem) errors[fld.id] = problem;
      continue;
    }
    // A document the admission office rejected must be replaced before the form is sent again.
    if (fld.type === "file") {
      if (val.status === "rejected" && !val.file) errors[fld.id] = `Rejected${val.reviewNote ? `: ${val.reviewNote}` : ""}. Please upload a new file.`;
      else if (fld.docType === "addressProof") {
        const problem = addressProofProblem(val, v.addressProofType);
        if (problem) errors[fld.id] = problem;
      }
      continue;
    }
    if (fld.pattern && !fld.pattern.test(String(val).replace(/\s/g, ""))) errors[fld.id] = fld.msg || "Invalid value";
    else if (fld.type === "select" && !optionsOf(fld, v).includes(val)) errors[fld.id] = "Please select a valid option";
    else if (fld.id === "dob" && new Date(val) >= new Date()) errors[fld.id] = "Birth date must be in the past";
  }
  if (step.id === "last" && !errors.obtained && !errors.outOf && +v.obtained > +v.outOf) {
    errors.obtained = "Obtained marks cannot exceed total marks";
  }
  return errors;
}

export const validateAll = (v) => STEPS.reduce((acc, s) => ({ ...acc, ...validateStep(s, v) }), {});

export function completion(v) {
  let filled = 0, total = 0;
  for (const s of STEPS) {
    for (const fld of stepFields(s, v)) {
      if (fld.type === "checkbox" || fld.readOnly || isDisabled(fld, v)) continue;
      if (fld.type === "nep" && !isRequired(fld, v) && !nepCount(getValue(fld, v))) continue;
      total += 1;
      if (!emptyFor(fld, getValue(fld, v)) || fld.savedIf?.(v)) filled += 1;
    }
  }
  return { filled, total, pct: total ? Math.round((filled / total) * 100) : 0 };
}

const maskAadhaar = (value) => (/^\d{12}$/.test(String(value || "").replace(/\s/g, "")) ? `XXXX XXXX ${String(value).replace(/\s/g, "").slice(-4)}` : "");

/** The chosen subjects as rows: one row per NEP category that has picks. */
function subjectRows(nep) {
  const rows = Object.keys(SUBJECT_GROUP_LABELS)
    .filter((group) => nep?.[group]?.length)
    .map((group) => [
      `${SUBJECT_GROUP_LABELS[group]} subjects`,
      nep[group].map((s) => [s.code, s.name].filter(Boolean).join(" – ")).join(", "),
    ]);
  return rows.length ? rows : [["Subjects", "—"]];
}

/**
 * Human-readable rows for the print / download sheet, the review step and the admission office's view.
 * `rules` are the document rules of the application shown (defaults to the form's current rules).
 */
export function sheetRows(values, rules = DOCUMENT_RULES) {
  return STEPS.map((s) => ({
    id: s.id,
    title: s.title,
    rows: stepFields(s, values, rules)
      .filter((x) => x.type !== "checkbox" && x.type !== "file")
      .flatMap((x) => {
        if (x.type === "nep") return subjectRows(values.nep);
        // The Aadhaar number is never printed in full.
        if (x.id === "aadhaar") return [[x.label, maskAadhaar(values.aadhaar) || values.aadhaarMasked || "—"]];
        return [[x.label, getValue(x, values) || "—"]];
      }),
    files: stepFields(s, values, rules)
      .filter((x) => x.type === "file")
      .map((x) => {
        const val = values[x.id] || null;
        // The Local Address Proof shows which document it is.
        const shown = val && x.docType === "addressProof" && values.addressProofType ? { ...val, name: `${val.name} (${values.addressProofType})` } : val;
        return [`${x.label}${x.req ? "" : " (optional)"}`, shown];
      }),
  }));
}
