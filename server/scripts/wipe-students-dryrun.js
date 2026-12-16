import mongoose from 'mongoose';
import env from '../src/config/env.js';
import Student from '../src/models/Student.js';
import User from '../src/models/User.js';
import Application from '../src/models/Application.js';
import AdmissionDocument from '../src/models/AdmissionDocument.js';
import Enrollment from '../src/models/Enrollment.js';
import Attendance from '../src/models/Attendance.js';
import AttendanceNotification from '../src/models/AttendanceNotification.js';
import Marks from '../src/models/Marks.js';
import ExamForm from '../src/models/ExamForm.js';
import HallTicket from '../src/models/HallTicket.js';
import Result from '../src/models/Result.js';
import Revaluation from '../src/models/Revaluation.js';
import Assignment from '../src/models/Assignment.js';
import Payment from '../src/models/Payment.js';
import Refund from '../src/models/Refund.js';
import Notification from '../src/models/Notification.js';
import AuthToken from '../src/models/AuthToken.js';
import { existsInSharedStorage, readLocalFile, storageMode, SHARED_BUCKET } from '../src/utils/fileStore.js';

// DRY RUN ONLY: reports how many student-related records exist. It makes NO changes.
// Run:  node scripts/wipe-students-dryrun.js
// Optional: --sample-storage  (also checks whether admission files exist in GridFS/local; slower)

const sampleStorage = process.argv.includes('--sample-storage');

const idStrings = (docs, field = '_id') => docs.map((d) => String(d[field])).filter(Boolean);
const uniq = (arr) => [...new Set(arr)];

async function main() {
  if (process.argv.includes('--apply')) {
    console.error('REFUSED: this script is dry-run only. It never deletes data.');
    console.error('If you want an apply script later, create it separately after a verified backup and explicit confirmation.');
    process.exit(2);
  }

  await mongoose.connect(env.mongodbUri, { serverSelectionTimeoutMS: 15000 });
  const db = mongoose.connection;
  const report = {
    mode: 'DRY_RUN_NO_CHANGES',
    database: db.name,
    host: db.host,
    storageMode: storageMode(),
    students: 0,
    studentUserIds: 0,
    applicationIdsFromStudents: 0,
    studentRoleUsers: 0,
    applicationsOwnedByStudentUsers: 0,
    related: {},
    notes: [],
  };

  try {
    const students = await Student.find({}).select('_id userId applicationId photoKey').lean();
    const studentIds = idStrings(students, '_id');
    const studentUserIds = uniq(idStrings(students, 'userId'));
    const applicationIds = uniq(idStrings(students, 'applicationId'));

    report.students = studentIds.length;
    report.studentUserIds = studentUserIds.length;
    report.applicationIdsFromStudents = applicationIds.length;

    report.studentRoleUsers = await User.countDocuments({ role: 'student' });
    report.applicationsOwnedByStudentUsers = studentUserIds.length
      ? await Application.countDocuments({ applicantUserId: { $in: studentUserIds } })
      : 0;

    const studentObjectIds = studentIds.map((id) => new mongoose.Types.ObjectId(id));
    const applicationObjectIds = applicationIds.map((id) => new mongoose.Types.ObjectId(id));
    const userObjectIds = studentUserIds.map((id) => new mongoose.Types.ObjectId(id));

    const examForms = studentIds.length
      ? await ExamForm.find({ studentId: { $in: studentObjectIds } }).select('_id').lean()
      : [];
    const examFormIds = examForms.map((f) => f._id);

    const admissionPayments = applicationIds.length
      ? await Payment.find({ applicationId: { $in: applicationObjectIds } }).select('_id').lean()
      : [];
    const examPayments = examFormIds.length
      ? await Payment.find({ examFormId: { $in: examFormIds } }).select('_id').lean()
      : [];
    const paymentIds = uniq([...admissionPayments, ...examPayments].map((p) => String(p._id))).map((id) => new mongoose.Types.ObjectId(id));

    const docs = applicationIds.length
      ? await AdmissionDocument.find({ applicationId: { $in: applicationObjectIds } }).select('_id storageKey applicationId type').lean()
      : [];

    // Attendance stores student references inside records[].
    let attendanceDocsContainingStudents = 0;
    let attendanceRecordEntriesForStudents = 0;
    if (studentIds.length) {
      const agg = await Attendance.aggregate([
        { $match: { 'records.studentId': { $in: studentObjectIds } } },
        { $project: { count: { $size: { $filter: { input: '$records', as: 'r', cond: { $in: ['$$r.studentId', studentObjectIds] } } } } } },
        { $group: { _id: null, docs: { $sum: 1 }, entries: { $sum: '$count' } } },
      ]);
      attendanceDocsContainingStudents = agg[0]?.docs || 0;
      attendanceRecordEntriesForStudents = agg[0]?.entries || 0;
    }

    // Assignment stores submissions[] with studentId.
    let assignmentDocsContainingStudents = 0;
    let assignmentSubmissionEntriesForStudents = 0;
    if (studentIds.length) {
      const agg = await Assignment.aggregate([
        { $match: { 'submissions.studentId': { $in: studentObjectIds } } },
        { $project: { count: { $size: { $filter: { input: '$submissions', as: 's', cond: { $in: ['$$s.studentId', studentObjectIds] } } } } } },
        { $group: { _id: null, docs: { $sum: 1 }, entries: { $sum: '$count' } } },
      ]);
      assignmentDocsContainingStudents = agg[0]?.docs || 0;
      assignmentSubmissionEntriesForStudents = agg[0]?.entries || 0;
    }

    report.related = {
      enrollments: studentIds.length ? await Enrollment.countDocuments({ studentId: { $in: studentObjectIds } }) : 0,
      examForms: examFormIds.length,
      hallTickets: studentIds.length ? await HallTicket.countDocuments({ studentId: { $in: studentObjectIds } }) : 0,
      results: studentIds.length ? await Result.countDocuments({ studentId: { $in: studentObjectIds } }) : 0,
      revaluations: studentIds.length ? await Revaluation.countDocuments({ studentId: { $in: studentObjectIds } }) : 0,
      marks: studentIds.length ? await Marks.countDocuments({ studentId: { $in: studentObjectIds } }) : 0,
      attendanceDocsContainingStudents,
      attendanceRecordEntriesForStudents,
      attendanceNotifications: studentIds.length ? await AttendanceNotification.countDocuments({ studentId: { $in: studentObjectIds } }) : 0,
      assignmentDocsContainingStudents,
      assignmentSubmissionEntriesForStudents,
      admissionDocuments: docs.length,
      admissionPayments: admissionPayments.length,
      examPayments: examPayments.length,
      refundsForThosePayments: paymentIds.length ? await Refund.countDocuments({ paymentId: { $in: paymentIds } }) : 0,
      notificationsForStudentUsers: userObjectIds.length ? await Notification.countDocuments({ userId: { $in: userObjectIds } }) : 0,
      authTokensForStudentUsers: userObjectIds.length ? await AuthToken.countDocuments({ userId: { $in: userObjectIds } }) : 0,
      studentPhotosWithKey: students.filter((s) => s.photoKey).length,
    };

    if (sampleStorage && docs.length) {
      let shared = 0;
      let local = 0;
      let missing = 0;
      for (const doc of docs) {
        const inShared = await existsInSharedStorage(doc.storageKey).catch(() => false);
        const inLocal = inShared ? false : Boolean(await readLocalFile(doc.storageKey).catch(() => null));
        if (inShared) shared += 1;
        else if (inLocal) local += 1;
        else missing += 1;
      }
      report.related.admissionDocumentFiles = { shared, localOnly: local, missing, bucket: SHARED_BUCKET };
    } else if (docs.length) {
      report.notes.push('Admission document file existence was not checked (run with --sample-storage to check GridFS/local presence).');
    }

    report.notes.push('No data was changed. This is a report only.');
    report.notes.push('A real wipe must delete in dependency order and also handle GridFS/local files; take a verified backup first.');
    report.notes.push('Deleting Attendance/Assignment whole documents would affect non-student class records when records are embedded; an apply script should remove only matching student entries or handle carefully.');
    report.notes.push('AuditLog/Revision are append-only and were not counted as deletable targets.');
  } finally {
    await mongoose.connection.close();
  }

  console.log(JSON.stringify(report, null, 2));
}

main().catch((err) => {
  console.error('Dry-run failed:', err.message);
  process.exit(1);
});
