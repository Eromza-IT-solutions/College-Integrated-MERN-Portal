import {
  DOCUMENT_TYPES as T, RESERVED_CASTE_CATEGORIES, CONCESSION_CASTE_CATEGORIES, FOREIGN_FEES_CATEGORIES, OTHER_STATE_FEES_CATEGORY,
  DOCUMENT_LABELS, DOCUMENT_RULES,
} from './constants.js';

/**
 * The documents an applicant must upload, from the college "Documents to be attached with the online admission form" list.
 * Pure: pass what the application says, get back [{ type, why }].
 *  - Everyone: photo, SSC and HSC mark sheets, leaving/transfer certificate, local address proof, Aadhaar.
 *    The eligibility, anti-ragging and undertaking forms are collected with the hard copy: allowed online, not required.
 *    (Foreign students need the leaving/transfer/birth certificate instead of the Aadhaar.)
 *  - A gap certificate / affidavit only when there is a gap.
 *  - Reserved categories (SC/ST/NT/SBC/OBC/SEBC/VJ): scholarship form, caste certificate, caste validity, income certificate, bank passbook, domicile.
 *  - Economically weaker (EWS): concession form, income certificate, bank passbook, domicile.
 *  - Other state: migration certificate (PROPOSED: always, because the form does not say which board).
 *  - Foreign / SAARC / N.R.I.: university admission letter, passport and visa, residential proof, police registration, C-form.
 * The portal also needs a scanned signature from everyone (required since 2026-12).
 */
function requiredDocuments({ casteCategory, feesCategory, hasGap } = {}) {
  const out = [];
  const add = (type, why) => { if (!out.some((d) => d.type === type)) out.push({ type, why }); };
  const foreign = FOREIGN_FEES_CATEGORIES.includes(feesCategory);

  add(T.PHOTO, 'everyone');
  add(T.SIGNATURE, 'everyone');
  add(T.MARKSHEET_10, 'everyone');
  add(T.MARKSHEET_12, 'everyone');
  add(T.ORIGINAL_LC, 'everyone');
  add(T.ADDRESS_PROOF, 'everyone');
  if (!foreign) add(T.AADHAAR, 'everyone');
  if (hasGap) add(T.GAP_CERTIFICATE, 'there is a gap');

  if (RESERVED_CASTE_CATEGORIES.includes(casteCategory)) {
    for (const t of [T.SCHOLARSHIP_FORM, T.CASTE_CERTIFICATE, T.CASTE_VALIDITY_CERTIFICATE, T.INCOME_CERTIFICATE, T.BANK_PASSBOOK, T.DOMICILE_CERTIFICATE]) add(t, 'reserved category');
  }
  if (CONCESSION_CASTE_CATEGORIES.includes(casteCategory)) {
    for (const t of [T.CONCESSION_FORM, T.INCOME_CERTIFICATE, T.BANK_PASSBOOK, T.DOMICILE_CERTIFICATE]) add(t, 'concession category');
  }
  if (feesCategory === OTHER_STATE_FEES_CATEGORY) add(T.MIGRATION_CERTIFICATE, 'student from another state');
  if (foreign) {
    for (const t of [T.UNIVERSITY_ADMISSION_LETTER, T.PASSPORT_VISA, T.RESIDENTIAL_PROOF, T.POLICE_REGISTRATION, T.C_FORM]) add(t, 'foreign student');
  }
  return out;
}

// Allowed online for everyone but never required: a local address proof, and the three forms that are
// collected with the hard copy (see the list above).
const OPTIONAL_FOR_EVERYONE = [T.ADDRESS_PROOF, T.ELIGIBILITY_FORM, T.ANTI_RAGING_FORM, T.UNDERTAKING_FORM];

/**
 * The full upload list for an application, in the order the form shows it: every required document, then the optional
 * ones. This is the one list the applicant form, the verification screen and the server checks all use.
 * Returns [{ type, label, required, why, image: { width, height } | null }].
 */
function documentChecklist(details = {}) {
  const required = requiredDocuments(details);
  const requiredTypes = new Set(required.map((d) => d.type));
  const entry = (type, isRequired, why) => ({
    type,
    label: DOCUMENT_LABELS[type] || type,
    required: isRequired,
    why,
    image: DOCUMENT_RULES.size[type] ? { ...DOCUMENT_RULES.size[type] } : null,
  });
  return [
    ...required.map((d) => entry(d.type, true, d.why)),
    ...OPTIONAL_FOR_EVERYONE.filter((type) => !requiredTypes.has(type)).map((type) => entry(type, false, 'optional')),
  ];
}

/** The details of an application the document rules depend on. */
function documentDetailsOf(application = {}) {
  return {
    casteCategory: application.student && application.student.casteCategory,
    feesCategory: application.feesCategory,
    hasGap: !!(application.lastExam && application.lastExam.hasGap),
  };
}

export { requiredDocuments, documentChecklist, documentDetailsOf };
