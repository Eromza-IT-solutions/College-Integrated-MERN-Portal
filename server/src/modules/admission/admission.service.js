import mongoose from 'mongoose';
import AppError from '../../utils/AppError.js';
import { withTransaction } from '../../config/transactions.js';
import Application from '../../models/Application.js';
import Payment from '../../models/Payment.js';
import Refund from '../../models/Refund.js';
import FeeStructure from '../../models/FeeStructure.js';
import AdmissionDocument from '../../models/AdmissionDocument.js';
import AcademicYear from '../../models/AcademicYear.js';
import Program from '../../models/Program.js';
import Department from '../../models/Department.js';
import Student from '../../models/Student.js';
import { getActor } from '../../middleware/requirePermission.js';
import { isInScope, scopeFilter } from '../../utils/scope.js';
import { audit, auditSafe } from '../../services/auditService.js';
import { saveUploadedFile, deleteStoredFile, readStoredFile } from '../../utils/fileStore.js';
import { validateUploadedFile } from '../../utils/imageValidation.js';
import { hashMobile } from '../../utils/blindIndex.js';
import {
  ACADEMIC_YEAR_STATUS,
  APPLICATION_STATUS,
  APPLICATION_STATUS_VALUES as S_VALUES,
  DOCUMENT_LABELS,
  DOCUMENT_RULES,
  DOCUMENT_STATUS,
  DOCUMENT_TYPES,
  JPEG_ONLY_DOCUMENT_TYPES,
  PAYMENT_PURPOSE,
  PAYMENT_STATUS,
  REFUND_STATUS,
  SUBJECT_CATEGORIES,
  AUDIT_OUTCOME,
  DEFAULT_DIVISION,
} from '../../utils/constants.js';
import { documentChecklist, documentDetailsOf } from '../../utils/documentRules.js';
import Subject from '../../models/Subject.js';
import User from '../../models/User.js';
import { paged, skipOf, both, clean, summary, detail, documentView } from './admission.helpers.js';
import { notifyApplicant } from '../../services/admissionNotifications.js';
import { notify } from '../../services/notificationService.js';
import { closeOpenRequest } from './installments.service.js';

const FORM_ROOTS = [
  'admissionType',
  'divisionType',
  'feesCategory',
  'abcId',
  'aadhaarNumber',
  'student',
  'parent',
  'lastExam',
  'passport',
  'subjects',
  'formProgress', // the step a draft was saved on (resume point), not a form answer
];

const DOCUMENT_CHANGE_STATUSES = [
  APPLICATION_STATUS.DRAFT,
  APPLICATION_STATUS.RETURNED,
  APPLICATION_STATUS.SUBMITTED,
  APPLICATION_STATUS.WAITLISTED,
];

const FORM_PATHS = (() => {
  const paths = new Set();
  function walk(schema, prefix = '') {
    for (const [key, type] of Object.entries(schema.paths)) {
      const path = prefix ? `${prefix}.${key}` : key;
      paths.add(path);
      if (type.schema) walk(type.schema, path);
    }
  }
  walk(Application.schema);
  return paths;
})();

function pickFormFields(input, prefix = '') {
  const out = {};
  for (const [key, value] of Object.entries(input || {})) {
    if (key === '_id' || value === undefined) continue;
    const path = prefix ? `${prefix}.${key}` : key;
    if (!FORM_ROOTS.includes(path.split('.')[0])) continue;
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      Object.assign(out, pickFormFields(value, path));
    } else if (FORM_PATHS.has(path)) {
      out[path] = value;
    }
  }
  return out;
}

// Never taken from the form body: the chosen subjects are saved only through chooseSubjects() (which checks them
// against the class), the Major / Minor Groups text follows those subjects, and the Main Group follows the class.
const DERIVED_PATHS = ['subjects.nep', 'subjects.majorGroup', 'subjects.minorGroup', 'subjects.mainGroup'];
const isDerivedPath = (path) => DERIVED_PATHS.some((root) => path === root || path.startsWith(`${root}.`));

// ABC ID / APAAR ID (one field): 12 digits when sent (an empty value clears it; submit then asks for it again).
function checkIds(body = {}) {
  const value = body.abcId;
  if (value === undefined || value === null || value === '') return;
  if (typeof value !== 'string' || !/^\d{12}$/.test(value.trim())) {
    throw new AppError('Invalid request', 400, [{ field: 'abcId', message: 'ABC ID / APAAR ID must be 12 digits' }], 'VALIDATION_ERROR');
  }
}

function applyForm(application, body) {
  checkIds(body);
  for (const [path, value] of Object.entries(pickFormFields(body))) {
    if (isDerivedPath(path)) continue;
    application.set(path, value);
  }
}

/**
 * The Main Group of a class: its faculty (for example "Arts and Humanities" for B.A. English), or the name of its
 * department when the program has no faculty recorded. null when neither is known.
 */
async function mainGroupOf(program) {
  if (!program) return null;
  if (program.faculty) return program.faculty;
  if (!program.departmentId) return null;
  const department = await Department.findById(program.departmentId).select('name').lean();
  return (department && department.name) || null;
}

/**
 * Sets the application's Main Group from its class. A Main Group sent by the browser must be the class's own:
 * the applicant cannot choose another one.
 */
async function syncMainGroup(application, body = {}, program = null) {
  const sent = body.subjects && typeof body.subjects === 'object' ? body.subjects.mainGroup : undefined;
  const current = program || (await Program.findById(application.programId));
  const derived = await mainGroupOf(current);
  if (typeof sent === 'string' && sent.trim() && derived && sent.trim() !== derived) {
    const message = `The Main Group of this class is "${derived}"`;
    throw new AppError(message, 400, [{ field: 'subjects.mainGroup', message }], 'VALIDATION_ERROR');
  }
  if (derived) application.set('subjects.mainGroup', derived);
}

function assertDocumentsChangeable(application) {
  if (!DOCUMENT_CHANGE_STATUSES.includes(application.status)) {
    throw new AppError(`Documents cannot be changed when the application is ${application.status}`, 409);
  }
  if (application.documentsApprovedAt) {
    throw new AppError('The documents have already been approved', 409);
  }
}

function fileNameOf(file) {
  return String(file.originalname || 'document').split(/[\\/]/).pop();
}

async function loadApplication(req, id, session) {
  const application = await Application.findById(id).select('+aadhaarNumber').session(session || null);
  if (!application || !isInScope(req, application, { ownerField: 'applicantUserId' })) {
    throw new AppError('Application not found', 404);
  }
  return application;
}

async function loadDocument(req, id) {
  const document = await AdmissionDocument.findById(id);
  if (!document) throw new AppError('Document not found', 404);
  const application = await Application.findById(document.applicationId);
  if (!application || !isInScope(req, application, { ownerField: 'applicantUserId' })) {
    throw new AppError('Document not found', 404);
  }
  return { document, application };
}

async function getOptions() {
  const [academicYears, programs] = await Promise.all([
    AcademicYear.find({
      status: { $in: [ACADEMIC_YEAR_STATUS.CURRENT, ACADEMIC_YEAR_STATUS.UPCOMING] },
    })
      .sort({ startDate: 1 })
      .select('label startDate endDate status'),
    Program.find({ isActive: true })
      .sort({ name: 1 })
      .select('name code level durationYears departmentId faculty'),
  ]);
  // Each class with its Main Group (step 6 of the form shows it read-only; the server sets it the same way).
  const departmentIds = [...new Set(programs.filter((p) => !p.faculty && p.departmentId).map((p) => String(p.departmentId)))];
  const departments = departmentIds.length ? await Department.find({ _id: { $in: departmentIds } }).select('name').lean() : [];
  const departmentName = new Map((departments || []).map((d) => [String(d._id), d.name]));
  const withGroup = programs.map((p) => ({
    ...(p.toObject ? p.toObject() : p),
    mainGroup: p.faculty || departmentName.get(String(p.departmentId)) || null,
  }));
  return { academicYears, programs: withGroup };
}

async function listOfferedSubjects({ programId, yearOfStudy }) {
  const program = await Program.findById(programId);
  if (!program || !program.isActive) throw new AppError('Program not found', 404);
  if (!program.hasYear(yearOfStudy)) {
    throw new AppError(`Year ${yearOfStudy} is not offered for this program`, 400);
  }
  // Server is the source of truth: only active subjects of this program + selected year's first semester.
  const offered = await Application.offeredSubjects(programId, yearOfStudy);
  return offered || {};
}

async function createApplication(req, body) {
  const actor = getActor(req);
  const year = await AcademicYear.findById(body.academicYearId);
  if (!year) throw new AppError('Academic year not found', 404);
  if (![ACADEMIC_YEAR_STATUS.CURRENT, ACADEMIC_YEAR_STATUS.UPCOMING].includes(year.status)) {
    throw new AppError('Admission forms are not open for this academic year', 409);
  }

  const program = await Program.findById(body.programId);
  if (!program || !program.isActive) throw new AppError('Program not found', 404);
  if (!program.hasYear(body.yearOfStudy)) {
    throw new AppError(`Year ${body.yearOfStudy} is not offered for this program`, 400);
  }

  const application = new Application({
    applicantUserId: actor.id,
    academicYearId: body.academicYearId,
    programId: body.programId,
    yearOfStudy: body.yearOfStudy,
  });
  applyForm(application, body);
  await syncMainGroup(application, body, program);
  await application.save();

  await auditSafe(req, {
    action: 'applicationCreated',
    entityType: 'application',
    entityId: application._id,
    details: {
      academicYearId: String(application.academicYearId),
      programId: String(application.programId),
      yearOfStudy: application.yearOfStudy,
    },
  });
  return detail(application);
}

/**
 * A draft (never submitted) may move to another class of the same academic year: the subjects picked for the old
 * class no longer apply, so they are cleared. Answers true when the class changed. Once submitted, the class is fixed.
 */
async function changeDraftProgram(application, programId) {
  if (programId === undefined || programId === null || String(programId) === String(application.programId)) return false;
  if (application.status !== APPLICATION_STATUS.DRAFT || application.applicationNumber) {
    throw new AppError('The class cannot be changed after the application was submitted', 409);
  }
  if (!mongoose.isValidObjectId(programId)) throw new AppError('programId is not a valid id', 400);
  const program = await Program.findById(programId);
  if (!program || !program.isActive) throw new AppError('Program not found', 404);
  if (!program.hasYear(application.yearOfStudy || 1)) {
    throw new AppError(`Year ${application.yearOfStudy || 1} is not offered for this program`, 400);
  }
  const other = await Application.exists({
    _id: { $ne: application._id },
    applicantUserId: application.applicantUserId,
    academicYearId: application.academicYearId,
    programId: program._id,
  });
  if (other) throw new AppError('You already have an application for this class', 409);
  application.programId = program._id;
  application.set('subjects.nep', Object.fromEntries(SUBJECT_CATEGORIES.map((g) => [g, []])));
  application.set('subjects.majorGroup', '');
  application.set('subjects.minorGroup', '');
  return true;
}

async function updateApplication(req, id, body) {
  const application = await loadApplication(req, id);
  application.assertEditable();
  const programChanged = await changeDraftProgram(application, body.programId);
  applyForm(application, body);
  await syncMainGroup(application, body);
  await application.save();

  await auditSafe(req, {
    action: 'applicationUpdated',
    entityType: 'application',
    entityId: application._id,
    details: { fields: Object.keys(pickFormFields(body)), ...(programChanged ? { programId: String(application.programId) } : {}) },
  });
  return detail(application);
}

const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Applications that have at least one rejected document (used by the "rejected" document filter and the stats).
async function applicationIdsWithRejectedDocuments() {
  return AdmissionDocument.distinct('applicationId', { status: DOCUMENT_STATUS.REJECTED });
}

async function documentFilter(documentStatus) {
  if (!documentStatus) return null;
  if (documentStatus === 'verified') return { documentsApprovedAt: { $ne: null } };
  const rejected = await applicationIdsWithRejectedDocuments();
  if (documentStatus === 'rejected') return { documentsApprovedAt: null, _id: { $in: rejected } };
  return { documentsApprovedAt: null, _id: { $nin: rejected } };
}

// Program names and document counts for the rows of one page, in two small queries.
async function listExtras(rows) {
  if (!rows.length) return () => ({});
  const programIds = [...new Set(rows.map((row) => String(row.programId)))];
  const [programs, counts, students] = await Promise.all([
    Program.find({ _id: { $in: programIds } }).select('name code').lean(),
    AdmissionDocument.aggregate([
      { $match: { applicationId: { $in: rows.map((row) => row._id) } } },
      { $group: { _id: { a: '$applicationId', s: '$status' }, n: { $sum: 1 } } },
    ]),
    Student.find({ applicationId: { $in: rows.map((row) => row._id) } }).select('applicationId enrollmentNumber rollNumber').lean(),
  ]);
  const studentOf = new Map((students || []).map((s) => [String(s.applicationId), { enrollmentNumber: s.enrollmentNumber, rollNumber: s.rollNumber || null }]));
  const programOf = new Map((programs || []).map((p) => [String(p._id), { name: p.name, code: p.code }]));
  const docsOf = new Map();
  for (const c of counts || []) {
    const key = String(c._id.a);
    if (!docsOf.has(key)) docsOf.set(key, { total: 0, pending: 0, verified: 0, rejected: 0 });
    const entry = docsOf.get(key);
    entry[c._id.s] = (entry[c._id.s] || 0) + c.n;
    entry.total += c.n;
  }
  return (row) => ({
    program: programOf.get(String(row.programId)) || null,
    documents: docsOf.get(String(row._id)) || { total: 0, pending: 0, verified: 0, rejected: 0 },
    studentRecord: studentOf.get(String(row._id)) || null,
  });
}

async function listApplications(req, query) {
  const client = clean({
    status: query.status ? (query.status.length === 1 ? query.status[0] : { $in: query.status }) : undefined,
    academicYearId: query.academicYearId,
    programId: query.programId,
    'student.mobileHash': query.mobile ? hashMobile(query.mobile) : undefined,
  });
  const parts = [client, scopeFilter(req, { ownerField: 'applicantUserId' })];
  if (query.search) {
    const pattern = new RegExp(escapeRegex(query.search), 'i');
    parts.push({
      $or: [
        { applicationNumber: pattern },
        { 'student.fullName': pattern },
        { 'student.firstName': pattern },
        { 'student.surname': pattern },
        { 'student.email': pattern },
      ],
    });
  }
  const documents = await documentFilter(query.documentStatus);
  if (documents) parts.push(documents);
  const filter = parts.length === 2 ? both(parts[0], parts[1]) : { $and: parts };
  const [rows, total] = await Promise.all([
    Application.find(filter)
      .sort({ createdAt: -1 })
      .skip(skipOf(query))
      .limit(query.limit)
      .lean(),
    Application.countDocuments(filter),
  ]);
  const extrasOf = await listExtras(rows);
  return { items: rows.map((row) => summary(row, extrasOf(row))), meta: paged({ total, ...query }) };
}

/**
 * Counts for the admission dashboards, straight from the database. Drafts (not yet submitted) are counted on their own
 * and left out of "total". Limited to the caller's scope like every other admission read.
 */
// Office-wide totals: only for roles whose rule reaches every record (the admission office, Super Admin).
function assertOfficeScope(req) {
  if (!req.permission || req.permission.scope !== 'all') {
    throw new AppError('You do not have permission to do this', 403, undefined, 'FORBIDDEN');
  }
}

async function stats(req, query = {}) {
  assertOfficeScope(req);
  const S = APPLICATION_STATUS;
  const scope = scopeFilter(req, { ownerField: 'applicantUserId' });
  const match = { ...scope, ...(query.academicYearId ? { academicYearId: query.academicYearId } : {}) };
  const reviewable = [S.SUBMITTED, S.WAITLISTED];

  const [byStatusRows, rejectedIds, currentYear] = await Promise.all([
    Application.aggregate([
      { $match: castMatch(match) },
      {
        $group: {
          _id: '$status',
          n: { $sum: 1 },
          subjectsApproved: { $sum: { $cond: [{ $ifNull: ['$subjectsApprovedAt', false] }, 1, 0] } },
          documentsApproved: { $sum: { $cond: [{ $ifNull: ['$documentsApprovedAt', false] }, 1, 0] } },
        },
      },
    ]),
    applicationIdsWithRejectedDocuments(),
    AcademicYear.findOne({ status: ACADEMIC_YEAR_STATUS.CURRENT }).select('label').lean(),
  ]);

  const byStatus = Object.fromEntries(S_VALUES.map((s) => [s, 0]));
  let reviewDocsApproved = 0;
  let reviewSubjectsOnly = 0;
  for (const row of byStatusRows) {
    byStatus[row._id] = row.n;
    if (reviewable.includes(row._id)) {
      reviewDocsApproved += row.documentsApproved;
      reviewSubjectsOnly += Math.max(0, row.subjectsApproved - row.documentsApproved);
    }
  }
  const sum = (list) => list.reduce((n, s) => n + (byStatus[s] || 0), 0);
  const total = sum(S_VALUES.filter((s) => s !== S.DRAFT));
  const inReview = sum(reviewable);

  const [documentsVerified, documentsRejected, awaitingVerification, documentCounts] = await Promise.all([
    Application.countDocuments({ ...match, status: { $ne: S.DRAFT }, documentsApprovedAt: { $ne: null } }),
    Application.countDocuments({ ...match, status: { $ne: S.DRAFT }, documentsApprovedAt: null, _id: { $in: rejectedIds } }),
    Application.countDocuments({ ...match, status: { $in: reviewable }, documentsApprovedAt: null }),
    AdmissionDocument.aggregate([{ $group: { _id: '$status', n: { $sum: 1 } } }]),
  ]);
  const docCount = (status) => ((documentCounts || []).find((d) => d._id === status) || {}).n || 0;

  return {
    academicYear: currentYear ? currentYear.label : null,
    total,
    drafts: byStatus[S.DRAFT],
    byStatus,
    pending: inReview,
    approved: sum([S.APPROVED, S.FEE_PAID, S.ADMITTED]),
    rejected: byStatus[S.REJECTED],
    returned: byStatus[S.RETURNED],
    cancelled: byStatus[S.CANCELLED],
    admitted: byStatus[S.ADMITTED],
    // Where the applications are in the college process (submitted -> reviewed -> documents -> fee -> admitted).
    stages: {
      submitted: Math.max(0, inReview - reviewDocsApproved - reviewSubjectsOnly),
      underReview: reviewSubjectsOnly,
      documentsVerified: reviewDocsApproved,
      feePending: byStatus[S.APPROVED],
      feePaid: byStatus[S.FEE_PAID],
      admitted: byStatus[S.ADMITTED],
    },
    documents: {
      awaitingVerification,
      verifiedApplications: documentsVerified,
      rejectedApplications: documentsRejected,
      pendingApplications: Math.max(0, total - documentsVerified - documentsRejected),
      pendingFiles: docCount(DOCUMENT_STATUS.PENDING),
      verifiedFiles: docCount(DOCUMENT_STATUS.VERIFIED),
      rejectedFiles: docCount(DOCUMENT_STATUS.REJECTED),
    },
  };
}

// Aggregation does not cast ids the way find() does.
function castMatch(match) {
  const out = { ...match };
  for (const key of ['applicantUserId', 'academicYearId']) {
    if (typeof out[key] === 'string' && mongoose.isValidObjectId(out[key])) out[key] = new mongoose.Types.ObjectId(out[key]);
  }
  return out;
}

/**
 * Admission fee money per program, worked out on the server: the fee sheet (FeeStructure) gives the fee a class starts
 * from, the approved applications give the fees that were fixed, and the paid payments give what was really collected.
 * Nothing here comes from the browser. Every active course is listed, with its regular fee (P.N.G., PAYING) for each year of
 * study, so the office sees which fees are still missing: an application cannot be approved without one.
 */
async function feeSummary(req, query = {}) {
  assertOfficeScope(req);
  const S = APPLICATION_STATUS;
  const yearFilter = query.academicYearId ? { academicYearId: new mongoose.Types.ObjectId(query.academicYearId) } : {};
  const feeFixed = [S.APPROVED, S.FEE_PAID, S.ADMITTED];

  const years = query.academicYearId
    ? [query.academicYearId]
    : await AcademicYear.distinct('_id', { status: { $in: [ACADEMIC_YEAR_STATUS.CURRENT, ACADEMIC_YEAR_STATUS.UPCOMING] } });

  // Still to be paid: the whole fee of an approved application, or what is left of an installment plan.
  const duePaise = {
    $cond: [
      { $ifNull: ['$installmentPlan.count', false] },
      { $max: [0, { $subtract: ['$feeAmountPaise', { $ifNull: ['$installmentPlan.paidPaise', 0] }] }] },
      { $cond: [{ $eq: ['$status', S.APPROVED] }, '$feeAmountPaise', 0] },
    ],
  };

  // A fee belongs to one academic year, so the per-year list is for one: the year asked for, else the current one.
  const sheetYearId = query.academicYearId
    || (await AcademicYear.findOne({ status: ACADEMIC_YEAR_STATUS.CURRENT }).select('_id').lean())?._id
    || years[0];

  const [expected, collected, refunded, sheet, payments, regularFees, activePrograms] = await Promise.all([
    Application.aggregate([
      { $match: { ...yearFilter, status: { $in: feeFixed }, feeAmountPaise: { $gt: 0 } } },
      {
        $group: {
          _id: '$programId',
          expectedPaise: { $sum: '$feeAmountPaise' },
          duePaise: { $sum: duePaise },
          dueCount: { $sum: { $cond: [{ $gt: [duePaise, 0] }, 1, 0] } },
        },
      },
    ]),
    Payment.aggregate([
      // "Refunded" is still money that was collected; refunds are shown separately below.
      { $match: { ...yearFilter, purpose: PAYMENT_PURPOSE.ADMISSION, status: { $in: [PAYMENT_STATUS.PAID, PAYMENT_STATUS.REFUNDED] } } },
      { $lookup: { from: Application.collection.name, localField: 'applicationId', foreignField: '_id', as: 'a' } },
      { $unwind: { path: '$a', preserveNullAndEmptyArrays: true } },
      { $group: { _id: '$a.programId', collectedPaise: { $sum: '$amountPaise' }, paidCount: { $sum: 1 } } },
    ]),
    Refund.aggregate([
      { $match: { purpose: PAYMENT_PURPOSE.ADMISSION } },
      { $group: { _id: '$status', n: { $sum: 1 }, paise: { $sum: '$amountPaise' } } },
    ]),
    FeeStructure.aggregate([
      {
        $match: {
          purpose: PAYMENT_PURPOSE.ADMISSION,
          isActive: true,
          academicYearId: { $in: years.map((y) => new mongoose.Types.ObjectId(String(y))) },
        },
      },
      { $group: { _id: '$programId', minPaise: { $min: '$amountPaise' }, maxPaise: { $max: '$amountPaise' }, rows: { $sum: 1 } } },
    ]),
    Payment.aggregate([
      { $match: { ...yearFilter, purpose: PAYMENT_PURPOSE.ADMISSION } },
      { $group: { _id: '$status', n: { $sum: 1 }, paise: { $sum: '$amountPaise' } } },
    ]),
    sheetYearId
      ? FeeStructure.find({
        purpose: PAYMENT_PURPOSE.ADMISSION, isActive: true, academicYearId: sheetYearId, divisionType: DEFAULT_DIVISION, feesCategory: 'PAYING',
      }).select('programId yearOfStudy amountPaise unlistedSubjectIds').lean()
      : [],
    Program.find({ isActive: true }).select('_id').lean(),
  ]);
  const regularFeeOf = new Map(regularFees.map((f) => [`${f.programId}:${f.yearOfStudy}`, f.amountPaise]));
  const unlisted = new Set(regularFees.flatMap((f) => (f.unlistedSubjectIds || []).map(String)));

  const programIds = [...new Set([...expected, ...collected, ...sheet, ...activePrograms].map((r) => String(r._id)).filter((v) => v && v !== 'null'))];
  const [programs, subjects] = await Promise.all([
    Program.find({ _id: { $in: programIds } }).select('name code durationYears').sort({ name: 1 }).lean(),
    Subject.find({ programId: { $in: programIds }, isActive: true }).select('code name programId category').sort({ semester: 1, code: 1 }).lean(),
  ]);
  // The subject names of each class: its major subjects first (the others are mostly shared between classes), each in
  // semester order. A name taught in more than one semester is listed once.
  subjects.sort((a, b) => Number(b.category === 'major') - Number(a.category === 'major'));
  const subjectsOf = new Map();
  for (const subject of subjects) {
    if (unlisted.has(String(subject._id))) continue; // left unticked when the fee was added
    const key = String(subject.programId);
    if (!subjectsOf.has(key)) subjectsOf.set(key, new Map());
    const names = subjectsOf.get(key);
    if (!names.has(subject.name)) names.set(subject.name, { code: subject.code, name: subject.name });
  }
  const byId = (list) => new Map(list.map((r) => [String(r._id), r]));
  const expectedOf = byId(expected);
  const collectedOf = byId(collected);
  const sheetOf = byId(sheet);

  const rows = programs.map((p) => {
    const key = String(p._id);
    const e = expectedOf.get(key) || {};
    const c = collectedOf.get(key) || {};
    const f = sheetOf.get(key) || {};
    return {
      programId: p._id,
      name: p.name,
      code: p.code,
      subjects: [...(subjectsOf.get(key)?.values() || [])],
      feeFromPaise: f.minPaise ?? null,
      feeToPaise: f.maxPaise ?? null,
      // null = not set yet
      yearFees: Array.from({ length: p.durationYears || 1 }, (_, i) => ({ yearOfStudy: i + 1, amountPaise: regularFeeOf.get(`${key}:${i + 1}`) ?? null })),
      expectedPaise: e.expectedPaise || 0,
      collectedPaise: c.collectedPaise || 0,
      duePaise: e.duePaise || 0,
      paidCount: c.paidCount || 0,
      dueCount: e.dueCount || 0,
    };
  });

  const status = (list, s) => (list.find((r) => r._id === s) || { n: 0, paise: 0 });
  // A fully refunded payment is still money that was collected; the refund is reported on its own line.
  const collectedStatuses = [PAYMENT_STATUS.PAID, PAYMENT_STATUS.REFUNDED];
  const collectedOfStatus = (s) => collectedStatuses.reduce((n, one) => n + status(payments, one)[s], 0);
  const totalExpected = rows.reduce((n, r) => n + r.expectedPaise, 0);
  const totalCollected = collectedOfStatus('paise');
  return {
    totals: {
      expectedPaise: Math.max(totalExpected, totalCollected),
      collectedPaise: totalCollected,
      duePaise: rows.reduce((n, r) => n + r.duePaise, 0),
      dueCount: rows.reduce((n, r) => n + r.dueCount, 0),
      paidCount: collectedOfStatus('n'),
      createdCount: status(payments, PAYMENT_STATUS.CREATED).n,
      failedCount: status(payments, PAYMENT_STATUS.FAILED).n,
      refundsRequested: status(refunded, REFUND_STATUS.REQUESTED).n,
      refundsApproved: status(refunded, REFUND_STATUS.APPROVED).n,
      refundedPaise: status(refunded, REFUND_STATUS.APPROVED).paise,
    },
    programs: rows,
  };
}

const semestersOf = (yearOfStudy) => [yearOfStudy * 2 - 1, yearOfStudy * 2];

/** The subjects to tick when a fee is added: the active subjects of this class in the two semesters of the year. */
async function feeSubjects({ programId, yearOfStudy }) {
  const subjects = await Subject.find({ programId, semester: { $in: semestersOf(yearOfStudy) }, isActive: true })
    .select('code name semester category').sort({ semester: 1, code: 1 }).lean();
  return subjects.map(({ _id, ...subject }) => ({ id: String(_id), ...subject }));
}

/**
 * Add the admission fee of a class (Fees & Payments, "+"). The new subjects of the class are added first; a class that
 * has no subjects at all cannot get a fee. Subjects and fee are saved together or not at all.
 */
async function addFeeStructure(req, body) {
  const [year, program] = await Promise.all([AcademicYear.findById(body.academicYearId), Program.findById(body.programId)]);
  if (!year) throw new AppError('Academic year not found', 404);
  if (![ACADEMIC_YEAR_STATUS.CURRENT, ACADEMIC_YEAR_STATUS.UPCOMING].includes(year.status)) {
    throw new AppError('A fee can be added only for the current or an upcoming academic year', 409);
  }
  if (!program || !program.isActive) throw new AppError('Course not found', 404);
  if (!program.hasYear(body.yearOfStudy)) throw new AppError(`Year ${body.yearOfStudy} is not offered for this course`, 400);

  const { subjects: typedSubjects, subjectIds, programId, ...feeFields } = body;
  const semesters = semestersOf(body.yearOfStudy);
  const ids = [...new Set(subjectIds)];
  if (ids.length && (await Subject.countDocuments({ _id: { $in: ids }, programId, isActive: true, semester: { $in: semesters } })) !== ids.length) {
    throw new AppError('Some of the chosen subjects do not belong to this course and year. Choose them again.', 400);
  }
  return withTransaction(async ({ session }) => {
    const subjects = [];
    for (const fields of typedSubjects) {
      try {
        const [subject] = await Subject.create([{ ...fields, programId }], { session });
        subjects.push(subject);
      } catch (err) {
        if (err.code !== 11000) throw err;
        throw new AppError(`The subject code ${fields.code} is already used in semester ${fields.semester} of this course`, 409, undefined, 'SUBJECT_EXISTS');
      }
    }
    if (!(await Subject.exists({ programId, semester: { $in: semesters }, isActive: true }).session(session))) {
      throw new AppError('Add at least one subject to this course before its fee', 409, undefined, 'SUBJECT_REQUIRED');
    }

    // The course keeps its unticked subjects; they are only not listed under this fee.
    const listed = [...ids, ...subjects.map((s) => s._id)];
    const unlistedSubjectIds = listed.length
      ? await Subject.find({ programId, semester: { $in: semesters }, isActive: true, _id: { $nin: listed } }).session(session).distinct('_id')
      : [];

    let fee;
    try {
      [fee] = await FeeStructure.create([{ ...feeFields, programId, unlistedSubjectIds, purpose: PAYMENT_PURPOSE.ADMISSION }], { session });
    } catch (err) {
      if (err.code !== 11000) throw err;
      throw new AppError('This course already has a fee for that year, division and fees category', 409, undefined, 'FEE_EXISTS');
    }
    await audit(req, {
      action: 'feeStructureCreated',
      entityType: 'feeStructure',
      entityId: fee._id,
      details: { purpose: fee.purpose, programId: String(programId), amountPaise: fee.amountPaise, subjectsAdded: subjects.map((s) => s.code) },
    }, { session });
    return { fee, subjects };
  });
}

/**
 * The documents an applicant with these details must or may upload. The applicant form asks this while it is filled
 * in (before anything is saved), so it shows exactly the upload fields the server will later require.
 */
function documentRules(query = {}) {
  return {
    documents: documentChecklist({
      casteCategory: query.casteCategory,
      feesCategory: query.feesCategory,
      hasGap: query.hasGap === true || query.hasGap === 'true',
    }),
    upload: { mimeTypes: DOCUMENT_RULES.mimeTypes, maxBytes: DOCUMENT_RULES.maxBytes },
  };
}

const idText = (value) => (value && value._id ? String(value._id) : value ? String(value) : null);

/**
 * The application with readable names next to the ids: the class (program), the academic year and the chosen
 * subjects. The full application form (applicant print, admission office view and PDF) is built from this.
 */
async function withNames(application) {
  const data = detail(application);
  const chosen = (application.subjects && application.subjects.nep) || {};
  const subjectIds = SUBJECT_CATEGORIES.flatMap((group) => (chosen[group] || []).map(idText)).filter(Boolean);
  const [program, year, subjects] = await Promise.all([
    Program.findById(application.programId).select('name code level faculty').lean(),
    AcademicYear.findById(application.academicYearId).select('label').lean(),
    subjectIds.length ? Subject.find({ _id: { $in: subjectIds } }).select('code name category credits semester').lean() : [],
  ]);
  const byId = new Map((subjects || []).map((s) => [String(s._id), s]));
  data.program = program ? { id: String(program._id), name: program.name, code: program.code, level: program.level, faculty: program.faculty } : null;
  data.academicYear = year ? { id: String(year._id), label: year.label } : null;
  data.subjectChoices = Object.fromEntries(
    SUBJECT_CATEGORIES.map((group) => [
      group,
      (chosen[group] || []).map(idText).filter(Boolean).map((subjectId) => {
        const s = byId.get(subjectId);
        return s
          ? { id: subjectId, code: s.code, name: s.name, credits: s.credits, semester: s.semester }
          : { id: subjectId, code: '', name: 'Subject no longer listed' };
      }),
    ])
  );
  return data;
}

async function getApplication(req, id) {
  return withNames(await loadApplication(req, id));
}

/**
 * Everything the PDF needs: the full stored application with the class, academic year and chosen subjects
 * by name (withNames), and its uploaded documents.
 */
async function applicationPdfData(req, id) {
  const application = await loadApplication(req, id);
  const [data, documents, required] = await Promise.all([
    withNames(application),
    AdmissionDocument.find({ applicationId: application._id }).sort({ type: 1 }),
    AdmissionDocument.requiredFor(application._id),
  ]);
  const subjects = SUBJECT_CATEGORIES.flatMap((group) =>
    (data.subjectChoices?.[group] || []).map((subject) => ({ ...subject, category: group }))
  );
  return {
    application: data,
    documents: { required, documents: documents.map(documentView) },
    program: data.program,
    academicYear: data.academicYear,
    subjects,
  };
}

async function submitApplication(req, id) {
  const application = await loadApplication(req, id);
  // An application saved before the Main Group followed the class gets the class's Main Group now.
  if (application.isEditable()) await syncMainGroup(application);
  // The form fields first (submit() names the empty ones), then the subjects, then the documents this applicant must upload.
  if (application.isEditable() && !application.missingForSubmit().length) {
    const subjectProblems = await application.subjectProblems();
    if (subjectProblems.length) {
      throw new AppError('Some subjects need attention', 400, subjectProblems, 'VALIDATION_ERROR');
    }
    const missing = await AdmissionDocument.missingRequired(application._id);
    if (missing.length) {
      throw new AppError(
        'Some required documents are not uploaded',
        400,
        missing.map((type) => ({ field: `documents.${type}`, message: `${DOCUMENT_LABELS[type] || type} is required` })),
        'VALIDATION_ERROR'
      );
    }
  }
  const wasReturned = application.status === APPLICATION_STATUS.RETURNED;
  const updated = await application.submit();
  await auditSafe(req, {
    action: 'applicationSubmitted',
    entityType: 'application',
    entityId: updated._id,
    details: { applicationNumber: updated.applicationNumber },
  });
  await notifyApplicant(updated, {
    title: wasReturned ? 'Corrected application received' : 'Application submitted',
    message: `Your admission application ${updated.applicationNumber || ''} was ${wasReturned ? 'submitted again after correction' : 'submitted'}. The admission office will review your subjects and documents.`,
  });
  return detail(updated);
}

async function getSubjects(req, id) {
  const application = await loadApplication(req, id);
  const offered = await Application.offeredSubjects(application.programId, application.yearOfStudy || 1);
  return { offered, chosen: application.subjects };
}

async function chooseSubjects(req, id, picks) {
  const application = await loadApplication(req, id);
  const updated = await application.chooseSubjects(picks);
  await auditSafe(req, {
    action: 'applicationSubjectsChosen',
    entityType: 'application',
    entityId: updated._id,
    details: { groups: Object.keys(picks) },
  });
  return detail(updated);
}

async function approveSubjects(req, id) {
  const application = await loadApplication(req, id);
  // Approving the subjects means approving the subjects the applicant actually chose (not only the group names).
  const offered = await Application.offeredSubjects(application.programId, application.yearOfStudy || 1);
  const offersSubjects = Object.values(offered || {}).some((list) => list && list.length);
  const chosen = (application.subjects && application.subjects.nep) || {};
  const hasPicks = SUBJECT_CATEGORIES.some((group) => (chosen[group] || []).length);
  if (offersSubjects && !hasPicks) {
    throw new AppError('The applicant has not chosen any subjects yet. Return the form so the subjects can be chosen.', 409);
  }
  const subjectProblems = await application.subjectProblems();
  if (subjectProblems.length) {
    throw new AppError('Selected subjects are not valid for this class. Return the form for correction.', 409, subjectProblems, 'VALIDATION_ERROR');
  }
  const updated = await application.approveSubjects({ byUserId: getActor(req).id });
  await auditSafe(req, {
    action: 'applicationSubjectsApproved',
    entityType: 'application',
    entityId: updated._id,
  });
  await notify(updated.applicantUserId, {
    title: 'Subject selection approved', message: 'Your subject selection was approved.',
    category: 'admission', link: '/student/dashboard', entityType: 'application', entityId: updated._id,
  });
  return detail(updated);
}

async function listDocuments(req, id) {
  const application = await loadApplication(req, id);
  const [documents, required] = await Promise.all([
    AdmissionDocument.find({ applicationId: application._id }).sort({ type: 1 }),
    AdmissionDocument.requiredFor(application._id),
  ]);
  const byType = new Map(documents.map((document) => [document.type, document]));
  const missing = required.map((item) => item.type).filter((type) => !byType.has(type));
  const notVerified = required
    .map((item) => item.type)
    .filter((type) => byType.has(type) && byType.get(type).status !== DOCUMENT_STATUS.VERIFIED);

  // One line per document of this application: the required ones (from the same rules the server checks), the optional
  // ones, and anything else that was uploaded. An optional document that is not uploaded is listed but never "missing".
  const requiredTypes = new Set(required.map((item) => item.type));
  const rules = documentChecklist(documentDetailsOf(application)).map((item) => ({ ...item, required: requiredTypes.has(item.type) }));
  for (const item of required) {
    if (!rules.some((rule) => rule.type === item.type)) rules.push({ type: item.type, label: DOCUMENT_LABELS[item.type] || item.type, required: true, why: item.why, image: null });
  }
  for (const document of documents) {
    if (!rules.some((rule) => rule.type === document.type)) rules.push({ type: document.type, label: DOCUMENT_LABELS[document.type] || document.type, required: false, why: 'uploaded', image: null });
  }
  const reviewerIds = [...new Set(documents.map((d) => d.reviewedByUserId).filter(Boolean).map(String))];
  const reviewers = reviewerIds.length ? await User.find({ _id: { $in: reviewerIds } }).select('fullName').lean() : [];
  const reviewerName = new Map((reviewers || []).map((u) => [String(u._id), u.fullName]));
  const checklist = rules.map((rule) => {
    const doc = byType.get(rule.type);
    return {
      ...rule,
      uploaded: !!doc,
      state: doc ? doc.status : rule.required ? 'missing' : 'notUploaded',
      documentId: doc ? String(doc._id) : null,
      fileName: doc ? doc.fileName : null,
      proofType: doc ? doc.proofType || null : null,
      mimeType: doc ? doc.mimeType : null,
      sizeBytes: doc ? doc.sizeBytes : null,
      uploadedAt: doc ? doc.updatedAt || doc.createdAt : null,
      reviewNote: doc ? doc.reviewNote || null : null,
      reviewedAt: doc ? doc.reviewedAt || null : null,
      reviewedBy: doc && doc.reviewedByUserId
        ? { id: String(doc.reviewedByUserId), name: reviewerName.get(String(doc.reviewedByUserId)) || null }
        : null,
    };
  });

  return {
    required: required.map((item) => {
      const uploaded = byType.get(item.type);
      return {
        ...item,
        label: DOCUMENT_LABELS[item.type] || item.type,
        uploaded: !!uploaded,
        status: uploaded ? uploaded.status : null,
      };
    }),
    missing,
    notVerified,
    checklist,
    documentsApproved: !!application.documentsApprovedAt,
    documents: documents.map(documentView),
  };
}

async function uploadDocument(req, id, body) {
  if (!req.file) throw new AppError('Choose a file to upload', 400, [{ field: 'file', message: 'Required' }]);
  const verified = validateUploadedFile(req.file);
  if (JPEG_ONLY_DOCUMENT_TYPES.includes(body.type) && verified.mimeType !== 'image/jpeg') {
    const message = `${DOCUMENT_LABELS[body.type] || body.type} must be a JPEG / JPG image`;
    throw new AppError(message, 400, [{ field: 'file', message }], 'VALIDATION_ERROR');
  }
  // The Local Address Proof says which document it is; no other document takes a type.
  if (body.type === DOCUMENT_TYPES.ADDRESS_PROOF && !body.proofType) {
    const message = 'Select the Local Address Proof document type (Light Bill, Aadhaar or Ration Card)';
    throw new AppError(message, 400, [{ field: 'proofType', message }], 'VALIDATION_ERROR');
  }
  if (body.type !== DOCUMENT_TYPES.ADDRESS_PROOF && body.proofType) {
    const message = 'A document type is only chosen for the Local Address Proof';
    throw new AppError(message, 400, [{ field: 'proofType', message }], 'VALIDATION_ERROR');
  }
  const sizeRule = DOCUMENT_RULES.size[body.type];
  if (sizeRule && (verified.width !== sizeRule.width || verified.height !== sizeRule.height)) {
    const message = `${body.type} must be ${sizeRule.width}x${sizeRule.height} pixels`;
    throw new AppError(message, 400, [{ field: 'file', message }], 'VALIDATION_ERROR');
  }

  const application = await loadApplication(req, id);
  assertDocumentsChangeable(application);

  const existing = await AdmissionDocument.findOne({ applicationId: application._id, type: body.type });
  const oldKey = existing && existing.storageKey;
  const storageKey = await saveUploadedFile({
    applicationId: application._id,
    type: body.type,
    file: req.file,
    extension: verified.extension,
  });

  let document;
  try {
    if (existing) {
      existing.set({
        fileName: fileNameOf(req.file),
        mimeType: verified.mimeType,
        sizeBytes: verified.sizeBytes,
        width: verified.width,
        height: verified.height,
        storageKey,
        proofType: body.proofType || undefined,
        status: DOCUMENT_STATUS.PENDING,
        reviewedByUserId: null,
        reviewedAt: null,
        reviewNote: null,
      });
      document = await existing.save();
    } else {
      document = await AdmissionDocument.create({
        applicationId: application._id,
        type: body.type,
        fileName: fileNameOf(req.file),
        mimeType: verified.mimeType,
        sizeBytes: verified.sizeBytes,
        width: verified.width,
        height: verified.height,
        storageKey,
        ...(body.proofType ? { proofType: body.proofType } : {}),
      });
    }
  } catch (err) {
    await deleteStoredFile(storageKey).catch(() => {});
    throw err;
  }

  if (oldKey && oldKey !== storageKey) {
    await deleteStoredFile(oldKey).catch((err) => console.error('[admission] could not delete old document:', err.message));
  }

  await auditSafe(req, {
    action: 'admissionDocumentUploaded',
    entityType: 'admissionDocument',
    entityId: document._id,
    details: { applicationId: String(application._id), type: document.type },
  });
  return documentView(document);
}

async function deleteDocument(req, id) {
  const { document, application } = await loadDocument(req, id);
  assertDocumentsChangeable(application);
  const storageKey = document.storageKey;
  await document.deleteOne();
  await deleteStoredFile(storageKey).catch((err) => console.error('[admission] could not delete document file:', err.message));

  await auditSafe(req, {
    action: 'admissionDocumentDeleted',
    entityType: 'admissionDocument',
    entityId: document._id,
    details: { applicationId: String(application._id), type: document.type },
  });
  return { id: String(document._id) };
}

async function downloadDocument(req, id) {
  const { document, application } = await loadDocument(req, id);
  const buffer = await readStoredFile(document.storageKey);
  if (!buffer) throw new AppError('Document file not found', 404);

  await auditSafe(req, {
    action: 'admissionDocumentDownloaded',
    entityType: 'admissionDocument',
    entityId: document._id,
    details: { applicationId: String(application._id), type: document.type },
  });
  return { document, buffer };
}

async function verifyDocument(req, id, body) {
  const { document, application } = await loadDocument(req, id);
  if (![APPLICATION_STATUS.SUBMITTED, APPLICATION_STATUS.WAITLISTED].includes(application.status)) {
    throw new AppError(`Documents cannot be reviewed when the application is ${application.status}`, 409);
  }

  document.status = body.approve ? DOCUMENT_STATUS.VERIFIED : DOCUMENT_STATUS.REJECTED;
  document.reviewedByUserId = getActor(req).id;
  document.reviewedAt = new Date();
  document.reviewNote = body.note || null;
  await document.save();

  await auditSafe(req, {
    action: body.approve ? 'admissionDocumentVerified' : 'admissionDocumentRejected',
    entityType: 'admissionDocument',
    entityId: document._id,
    details: { applicationId: String(application._id), type: document.type, note: body.note },
  });
  const label = DOCUMENT_LABELS[document.type] || document.type;
  await notifyApplicant(application, {
    title: body.approve ? 'Document verified' : 'Document needs to be uploaded again',
    message: body.approve ? `Your ${label} was verified.` : `Your ${label} was rejected${body.note ? `: ${body.note}` : '.'} Please upload it again.`,
    category: 'document', link: '/student/dashboard',
    // Every verified document would be one email; only a rejection (the applicant must act) is emailed.
    email: !body.approve,
  });
  return documentView(document);
}

async function approveDocuments(req, id) {
  const application = await loadApplication(req, id);
  const updated = await application.approveDocuments({ byUserId: getActor(req).id });
  await auditSafe(req, {
    action: 'applicationDocumentsApproved',
    entityType: 'application',
    entityId: updated._id,
  });
  await notifyApplicant(updated, {
    title: 'Documents approved',
    message: `All required documents of your application ${updated.applicationNumber || ''} were verified and approved.`,
    category: 'document',
  });
  return detail(updated);
}

async function approveApplication(req, id) {
  const application = await loadApplication(req, id);
  const updated = await application.approveForm({ byUserId: getActor(req).id });
  await auditSafe(req, {
    action: 'applicationApproved',
    entityType: 'application',
    entityId: updated._id,
    details: { feeAmountPaise: updated.feeAmountPaise, feeDueAt: updated.feeDueAt },
  });
  await notifyApplicant(updated, {
    title: 'Application approved',
    message: updated.status === APPLICATION_STATUS.FEE_PAID
      ? `Your application ${updated.applicationNumber || ''} was approved. No admission fee is due; bring the printed form and original documents to the college.`
      : `Your application ${updated.applicationNumber || ''} was approved. Please pay the admission fee from the Payments page.`,
    category: 'admission',
    link: '/student/dashboard',
  });
  return detail(updated);
}

async function waitlistApplication(req, id, body) {
  const application = await loadApplication(req, id);
  const updated = await application.waitlist({ byUserId: getActor(req).id, note: body.note });
  await auditSafe(req, {
    action: 'applicationWaitlisted',
    entityType: 'application',
    entityId: updated._id,
    details: { note: body.note },
  });
  await notifyApplicant(updated, { title: 'Application waitlisted', message: body.note || 'Your application has been placed on the waiting list.', category: 'admission', link: '/student/dashboard' });
  return detail(updated);
}

async function returnApplication(req, id, body) {
  const application = await loadApplication(req, id);
  const updated = await application.returnForCorrection({ byUserId: getActor(req).id, note: body.note });
  await auditSafe(req, {
    action: 'applicationReturned',
    entityType: 'application',
    entityId: updated._id,
    details: { note: body.note },
  });
  await notifyApplicant(updated, { title: 'Application returned for correction', message: body.note || 'Please correct your application and submit it again.', category: 'admission', link: '/student/dashboard' });
  return detail(updated);
}

async function rejectApplication(req, id, body) {
  const application = await loadApplication(req, id);
  const updated = await application.reject({ byUserId: getActor(req).id, note: body.note });
  await auditSafe(req, {
    action: 'applicationRejected',
    entityType: 'application',
    entityId: updated._id,
    details: { note: body.note },
  });
  await notifyApplicant(updated, { title: 'Application rejected', message: body.note || 'Your application was not accepted.', category: 'admission', link: '/student/dashboard' });
  return detail(updated);
}

async function cancelApplication(req, id, body) {
  const application = await loadApplication(req, id);
  const updated = await application.cancel({ byUserId: getActor(req).id, reason: body.reason });
  await auditSafe(req, {
    action: 'applicationCancelled',
    entityType: 'application',
    entityId: updated._id,
    details: { reason: body.reason },
  });
  await closeOpenRequest(updated._id);
  await notifyApplicant(updated, { title: 'Application cancelled', message: body.reason || 'Your application was cancelled.', category: 'admission', link: '/student/dashboard' });
  return detail(updated);
}

async function receiveHardCopy(req, id) {
  const application = await loadApplication(req, id);
  const updated = await application.receiveHardCopy({ byUserId: getActor(req).id });
  await auditSafe(req, {
    action: 'applicationHardCopyReceived',
    entityType: 'application',
    entityId: updated._id,
  });
  const data = detail(updated);
  data.studentRecord = await createStudentOnConfirmation(req, updated);
  if (data.studentRecord) {
    const roll = data.studentRecord.rollNumber ? ` Your roll number is ${data.studentRecord.rollNumber}` : '';
    await notifyApplicant(updated, {
      title: 'Admission confirmed',
      message: `Your admission is confirmed.${roll}${roll ? ' and your' : ' Your'} enrollment number is ${data.studentRecord.enrollmentNumber}.`,
      category: 'admission',
      link: '/student/dashboard',
    });
  }
  return data;
}

/**
 * The admission is confirmed (fee paid + hard copy received): the system makes the student record at once, with its
 * enrollment number, roll number and first semester. The confirmation stands even if this fails (for example the
 * applicant account is gone): the reason is logged and "Create Student Record" stays available on the page.
 */
async function createStudentOnConfirmation(req, application) {
  const existing = await Student.findOne({ applicationId: application._id }).select('enrollmentNumber rollNumber').lean();
  if (existing) return { enrollmentNumber: existing.enrollmentNumber, rollNumber: existing.rollNumber || null };
  try {
    const { student } = await createStudent(req, application._id);
    return { enrollmentNumber: student.enrollmentNumber, rollNumber: student.rollNumber || null };
  } catch (err) {
    console.error('[admission] student record not created on confirmation:', err.message);
    await auditSafe(req, {
      action: 'studentCreateOnConfirmationFailed',
      entityType: 'application',
      entityId: application._id,
      outcome: AUDIT_OUTCOME.FAILED,
      details: { reason: err.message },
    });
    return null;
  }
}

async function createStudent(req, id) {
  return withTransaction(async ({ session }) => {
    const application = await loadApplication(req, id, session);
    const result = await Student.createFromApplication(application._id, { session });
    await audit(req, {
      action: 'studentCreatedFromApplication',
      entityType: 'student',
      entityId: result.student._id,
      details: {
        applicationId: String(application._id),
        enrollmentNumber: result.student.enrollmentNumber,
        rollNumber: result.student.rollNumber,
        enrolled: result.enrolled,
        unmatched: result.unmatched,
      },
    }, { session });
    return result;
  });
}

async function overdue(req) {
  const now = new Date();
  const scope = scopeFilter(req, { ownerField: 'applicantUserId' });
  const [fee, hardCopy] = await Promise.all([
    Application.find({ ...scope, status: APPLICATION_STATUS.APPROVED, feeDueAt: { $lt: now }, installmentRequestedAt: null })
      .select('applicationNumber feeDueAt programId academicYearId student.fullName')
      .lean(),
    Application.find({ ...scope, status: APPLICATION_STATUS.FEE_PAID, hardCopyDueAt: { $lt: now } })
      .select('applicationNumber hardCopyDueAt programId academicYearId student.fullName')
      .lean(),
  ]);
  return { fee, hardCopy };
}

function csvCell(value) {
  let text = value === null || value === undefined ? '' : String(value);
  if (/^[=+\-@]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}

async function exportCsv(req) {
  const rows = await Application.find(scopeFilter(req, { ownerField: 'applicantUserId' }))
    .sort({ createdAt: -1 })
    .populate('programId', 'code name')
    .populate('academicYearId', 'label')
    .lean();

  const header = [
    'Application Number',
    'Status',
    'Student',
    'Program',
    'Academic Year',
    'Year of Study',
    'Fees Category',
    'Fee Amount (paise)',
    'Fee Due',
    'Hard Copy Due',
    'Submitted',
  ];
  const lines = rows.map((row) => {
    const student = row.student || {};
    const program = row.programId && typeof row.programId === 'object' ? row.programId : {};
    const year = row.academicYearId && typeof row.academicYearId === 'object' ? row.academicYearId : {};
    return [
      row.applicationNumber,
      row.status,
      student.fullName || [student.surname, student.firstName].filter(Boolean).join(' '),
      program.code || program.name || '',
      year.label || '',
      row.yearOfStudy,
      row.feesCategory,
      row.feeAmountPaise,
      row.feeDueAt ? new Date(row.feeDueAt).toISOString() : '',
      row.hardCopyDueAt ? new Date(row.hardCopyDueAt).toISOString() : '',
      row.submittedAt ? new Date(row.submittedAt).toISOString() : '',
    ].map(csvCell).join(',');
  });

  await auditSafe(req, {
    action: 'applicationsExported',
    entityType: 'application',
    details: { rows: rows.length },
  });
  return [header.map(csvCell).join(','), ...lines].join('\r\n');
}

export {
  getOptions,
  listOfferedSubjects,
  createApplication,
  updateApplication,
  listApplications,
  stats,
  feeSummary,
  feeSubjects,
  addFeeStructure,
  getApplication,
  applicationPdfData,
  documentRules,
  submitApplication,
  getSubjects,
  chooseSubjects,
  approveSubjects,
  listDocuments,
  uploadDocument,
  deleteDocument,
  downloadDocument,
  verifyDocument,
  approveDocuments,
  approveApplication,
  waitlistApplication,
  returnApplication,
  rejectApplication,
  cancelApplication,
  receiveHardCopy,
  createStudent,
  overdue,
  exportCsv,
};
