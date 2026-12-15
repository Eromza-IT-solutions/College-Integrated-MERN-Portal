// Catch-up for admissions confirmed before the student record was made automatically: every application that is
// "admitted" (fee paid + hard copy received) but has no student record gets one now, exactly as on confirmation -
// student role, enrollment number, class roll number, first semester of the year of study and the subjects chosen on
// the admission form. Each record is made in its own transaction and audited; one failure does not stop the others.
import Application from '../models/Application.js';
import AuditLog from '../models/AuditLog.js';
import Student from '../models/Student.js';
import { withTransaction } from '../config/transactions.js';
import { APPLICATION_STATUS, AUDIT_OUTCOME } from '../utils/constants.js';

/** Admitted applications that still have no student record, oldest admission first. */
export async function admittedWithoutStudent() {
  const withRecord = await Student.distinct('applicationId');
  return Application.find({ status: APPLICATION_STATUS.ADMITTED, _id: { $nin: withRecord } })
    .select('_id programId yearOfStudy academicYearId applicationNumber')
    .sort({ updatedAt: 1, _id: 1 })
    .lean();
}

/**
 * Makes the missing student records. With apply false nothing is written; the list of what would be made is returned.
 * Returns { found, created: [{ applicationId, enrollmentNumber, rollNumber, semester, enrolled }], failed: [{ applicationId, reason }] }.
 */
export async function createMissingStudents({ apply = false } = {}) {
  const pending = await admittedWithoutStudent();
  const report = { found: pending.length, created: [], failed: [] };
  if (!apply) return report;

  for (const application of pending) {
    try {
      const result = await withTransaction(async ({ session }) => {
        const made = await Student.createFromApplication(application._id, { session });
        await AuditLog.record({
          actorUserId: null,
          action: 'studentCreatedFromApplication',
          entityType: 'student',
          entityId: made.student._id,
          outcome: AUDIT_OUTCOME.SUCCESS,
          details: {
            applicationId: String(application._id),
            enrollmentNumber: made.student.enrollmentNumber,
            rollNumber: made.student.rollNumber,
            enrolled: made.enrolled,
            unmatched: made.unmatched,
            via: 'catch-up script (admitted before automatic student records)',
          },
        }, { session });
        return made;
      });
      report.created.push({
        applicationId: String(application._id),
        enrollmentNumber: result.student.enrollmentNumber,
        rollNumber: result.student.rollNumber,
        semester: result.student.currentSemester,
        enrolled: result.enrolled,
      });
    } catch (err) {
      const reason = /unable to authenticate data|No encryption key is configured/i.test(err.message)
        ? 'its personal details were encrypted with a different FIELD_ENCRYPTION_KEY than this server uses; run this where that key is configured'
        : err.message;
      report.failed.push({ applicationId: String(application._id), reason });
      await AuditLog.record({
        actorUserId: null,
        action: 'studentCreateOnConfirmationFailed',
        entityType: 'application',
        entityId: application._id,
        outcome: AUDIT_OUTCOME.FAILED,
        details: { reason, via: 'catch-up script' },
      }).catch(() => {});
    }
  }
  return report;
}
