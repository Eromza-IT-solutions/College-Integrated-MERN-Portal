import AuditLog from '../models/AuditLog.js';
import { AUDIT_OUTCOME } from '../utils/constants.js';
import { sendDueExamReminders } from '../services/examNotices.js';

/**
 * Exam form reminders (bell + email), run every EXAM_REMINDER_INTERVAL_MS (default: hourly):
 * - "the form is open now" when a session the exam office opened in advance reaches its opening date;
 * - "last date approaching" EXAM_CLOSING_REMINDER_HOURS (default 48) before the form closes, only to students who
 *   have not submitted. Only sessions already announced to students are handled (see services/examNotices.js).
 */
async function runExamReminderJob({ now = new Date() } = {}) {
  const result = await sendDueExamReminders({ now });
  if (result.opening || result.closing) {
    await AuditLog.record({ action: 'examRemindersSent', entityType: 'exam', outcome: AUDIT_OUTCOME.SUCCESS, details: result });
  }
  return result;
}

export { runExamReminderJob };
export default runExamReminderJob;
