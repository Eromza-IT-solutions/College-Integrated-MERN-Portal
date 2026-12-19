import { decryptField, isEncrypted } from '../../utils/fieldCrypto.js';

// List reads use .lean(), which skips the model's decrypt getters; never send ciphertext to the browser.
const plainText = (value) => {
  try {
    return decryptField(value);
  } catch {
    return null;
  }
};

const ok = (req, res, data, status = 200, meta = {}) =>
  res.status(status).json({ success: true, data, meta: { ...meta, requestId: req.id } });

const paged = ({ total, page, limit }) => ({
  page,
  limit,
  total,
  totalPages: Math.ceil(total / limit),
});

const skipOf = ({ page, limit }) => (page - 1) * limit;

const both = (client, scope) => ({ $and: [client, scope] });

const clean = (obj) => Object.fromEntries(Object.entries(obj).filter(([, value]) => value !== undefined));

const idOf = (value) => (value && value._id ? value._id : value);

/**
 * One row of an application list. `extras` may carry the program ({ name, code }) and the document counts
 * ({ total, pending, verified, rejected }) that the list query looked up for the page.
 */
function summary(application, extras = {}) {
  const student = application.student || {};
  const address = student.address || {};
  const lastExam = application.lastExam || {};
  return {
    id: String(application._id),
    applicationNumber: application.applicationNumber,
    status: application.status,
    applicantUserId: application.applicantUserId,
    academicYearId: idOf(application.academicYearId),
    programId: idOf(application.programId),
    program: extras.program || null,
    yearOfStudy: application.yearOfStudy,
    student: {
      fullName: student.fullName,
      surname: student.surname,
      firstName: student.firstName,
      email: student.email,
      mobile: plainText(student.mobile),
      gender: student.gender,
      casteCategory: student.casteCategory,
      city: address.location || address.taluka || address.district || null,
    },
    lastExam: {
      qualifiedExam: lastExam.qualifiedExam || lastExam.lastClass || null,
      percentage: lastExam.percentage,
    },
    feesCategory: application.feesCategory,
    feeAmountPaise: application.feeAmountPaise,
    feeDueAt: application.feeDueAt,
    feePaidAt: application.feePaidAt,
    hardCopyDueAt: application.hardCopyDueAt,
    hardCopyReceivedAt: application.hardCopyReceivedAt,
    submittedAt: application.submittedAt,
    subjectsApprovedAt: application.subjectsApprovedAt,
    documentsApprovedAt: application.documentsApprovedAt,
    approvedAt: application.approvedAt,
    waitlistedAt: application.waitlistedAt,
    admittedAt: application.admittedAt,
    cancelledAt: application.cancelledAt,
    reviewNote: application.reviewNote,
    documents: extras.documents || null,
    // The student record made when the admission was confirmed: { enrollmentNumber, rollNumber } or null.
    studentRecord: extras.studentRecord || null,
    createdAt: application.createdAt,
    updatedAt: application.updatedAt,
  };
}

/** The Registration ID printed on the admission form (see utils/admissionPdf.js). */
const registrationIdOf = (applicationId) => String(applicationId).slice(-12).toUpperCase();

function detail(application) {
  const data = application.toObject ? application.toObject() : { ...application };
  // Only the last four digits ever leave the server (for the printed form). New rows store just those digits;
  // older rows carried an encrypted number, which is decrypted here only long enough to read its last four.
  let last4 = typeof data.aadhaarLast4 === 'string' && /^\d{4}$/.test(data.aadhaarLast4) ? data.aadhaarLast4 : null;
  if (!last4 && data.aadhaarNumber) {
    const legacy = isEncrypted(data.aadhaarNumber) ? decryptField(data.aadhaarNumber) : data.aadhaarNumber;
    if (typeof legacy === 'string' && /^\d{12}$/.test(legacy)) last4 = legacy.slice(-4);
  }
  data.aadhaarMasked = last4 ? `XXXX XXXX ${last4}` : null;
  delete data.aadhaarNumber;
  delete data.aadhaarHash;
  if (data.student) delete data.student.mobileHash;
  delete data.__v;
  data.isEditable = application.isEditable ? application.isEditable() : false;
  data.missingForSubmit = application.missingForSubmit ? application.missingForSubmit() : [];
  return data;
}

function documentView(document) {
  const data = document.toObject ? document.toObject() : { ...document };
  delete data.__v;
  return data;
}

export { registrationIdOf, ok, paged, skipOf, both, clean, summary, detail, documentView };
