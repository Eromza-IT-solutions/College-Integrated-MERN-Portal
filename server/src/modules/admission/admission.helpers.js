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
      mobile: student.mobile,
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
    createdAt: application.createdAt,
    updatedAt: application.updatedAt,
  };
}

function detail(application) {
  const data = application.toObject ? application.toObject() : { ...application };
  // Only the last four digits ever leave the server (for the printed form); the number itself stays encrypted.
  const aadhaar = typeof data.aadhaarNumber === 'string' && /^\d{12}$/.test(data.aadhaarNumber) ? data.aadhaarNumber : null;
  data.aadhaarMasked = aadhaar ? `XXXX XXXX ${aadhaar.slice(-4)}` : null;
  delete data.aadhaarNumber;
  if (data.student) delete data.student.mobileHash;
  delete data.__v;
  data.isEditable = application.isEditable ? application.isEditable() : false;
  if (!application.isSelected || application.isSelected('aadhaarNumber')) {
    data.missingForSubmit = application.missingForSubmit ? application.missingForSubmit() : [];
  } else {
    delete data.missingForSubmit;
  }
  return data;
}

function documentView(document) {
  const data = document.toObject ? document.toObject() : { ...document };
  delete data.__v;
  return data;
}

export { ok, paged, skipOf, both, clean, summary, detail, documentView };
