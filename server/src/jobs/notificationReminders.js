import Application from '../models/Application.js';
import Attendance from '../models/Attendance.js';
import AcademicYear from '../models/AcademicYear.js';
import Payment from '../models/Payment.js';
import Student from '../models/Student.js';
import Subject from '../models/Subject.js';
import env from '../config/env.js';
import { notify, notifyEach, releaseDedupeKeys } from '../services/notificationService.js';
import { ACADEMIC_YEAR_STATUS, APPLICATION_STATUS, ATTENDANCE_STATUS, PAYMENT_PURPOSE, PAYMENT_STATUS, STUDENT_STATUS } from '../utils/constants.js';

/*
 * Scheduled in-app reminders (started by jobs/scheduler.js, the one scheduler of this project).
 *   Fee reminder:        an approved application whose admission fee is still unpaid, shortly before its due date.
 *   Low attendance:      a student whose attendance in a subject is under the college threshold.
 * Both are safe to run twice or on two servers: every message carries a dedupeKey (unique per user), and each
 * job refuses to start while a previous run of it is still going in this process.
 * Exam fees have no due date in this project, so there is nothing to remind about for them.
 */

const DAY_MS = 24 * 60 * 60 * 1000;
const running = new Set();
const once = (name, fn) => async (opts) => {
  if (running.has(name)) return { skipped: 'already running' };
  running.add(name);
  try { return await fn(opts); } finally { running.delete(name); }
};

const dueText = (d) => new Date(d).toLocaleString('en-IN', { day: 'numeric', month: 'long', year: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' });
const rupees = (paise) => `₹${(paise / 100).toLocaleString('en-IN')}`;

/**
 * Of the configured "days before" steps, the most urgent one that has already begun (smallest step that covers the
 * time left). One reminder per step per application; a server that was down never sends the earlier steps late.
 */
export function reminderStep(dueAt, now, daysBefore) {
  const left = new Date(dueAt).getTime() - now.getTime();
  if (left <= 0) return null;
  return [...daysBefore].sort((a, b) => a - b).find((d) => left <= d * DAY_MS) ?? null;
}

async function feeReminders({ now = new Date(), daysBefore = env.jobs.feeReminderDaysBefore } = {}) {
  const horizon = new Date(now.getTime() + Math.max(...daysBefore) * DAY_MS);
  const due = await Application.find({ status: APPLICATION_STATUS.APPROVED, feeDueAt: { $gt: now, $lte: horizon }, installmentRequestedAt: null })
    .select('applicantUserId applicationNumber feeAmountPaise feeDueAt installmentPlan').lean();
  if (!due.length) return { checked: 0, sent: 0, skippedPaid: 0 };

  // Latest payment information: anyone with a paid admission payment is left alone even if the application row lags.
  const paid = new Set((await Payment.find({ purpose: PAYMENT_PURPOSE.ADMISSION, status: PAYMENT_STATUS.PAID, applicationId: { $in: due.map((a) => a._id) } }).select('applicationId').lean())
    .map((p) => String(p.applicationId)));

  const items = [];
  let skippedPaid = 0;
  for (const app of due) {
    if (paid.has(String(app._id))) { skippedPaid += 1; continue; }
    const step = reminderStep(app.feeDueAt, now, daysBefore);
    if (step == null) continue;
    const firstPart = app.installmentPlan?.amountsPaise?.[0];
    const amount = firstPart ?? app.feeAmountPaise;
    items.push({
      userId: app.applicantUserId,
      title: 'Admission fee due soon',
      message: `Your ${firstPart ? 'first admission fee installment' : 'admission fee'}${amount != null ? ` of ${rupees(amount)}` : ''} for application ${app.applicationNumber || ''} is due by ${dueText(app.feeDueAt)}. Please pay it from the Payments page.`.replace(/\s+/g, ' '),
      category: 'payment', link: '/student/payments/pay-admission-fee', entityType: 'application', entityId: app._id,
      dedupeKey: `feeReminder:${app._id}:${firstPart ? 'installment:' : ''}${step}`,
    });
  }
  return { checked: due.length, sent: await notifyEach(items), skippedPaid };
}

async function lowAttendance({ threshold = env.jobs.attendanceThresholdPercent, minLectures = env.jobs.attendanceMinLectures } = {}) {
  const year = await AcademicYear.findOne({ status: ACADEMIC_YEAR_STATUS.CURRENT }).select('_id').lean();
  if (!year) return { checked: 0, sent: 0, recovered: 0 };

  // Same rule as the student's attendance summary: percentage = present / lectures held (leave does not count as present).
  const rows = await Attendance.aggregate([
    { $match: { academicYearId: year._id } },
    { $unwind: '$records' },
    { $group: {
      _id: { studentId: '$records.studentId', subjectId: '$subjectId' },
      held: { $sum: 1 },
      present: { $sum: { $cond: [{ $eq: ['$records.status', ATTENDANCE_STATUS.PRESENT] }, 1, 0] } },
    } },
    { $match: { held: { $gte: minLectures } } },
  ]);
  if (!rows.length) return { checked: 0, sent: 0, recovered: 0 };

  const students = await Student.find({ _id: { $in: [...new Set(rows.map((r) => String(r._id.studentId)))] }, status: STUDENT_STATUS.ACTIVE }).select('userId').lean();
  const userOf = new Map(students.map((s) => [String(s._id), s.userId]));
  const subjects = await Subject.find({ _id: { $in: [...new Set(rows.map((r) => String(r._id.subjectId)))] } }).select('code name').lean();
  const subjectOf = new Map(subjects.map((s) => [String(s._id), s]));

  const low = new Map(); // userId -> [{ key, text }]
  const recovered = [];
  for (const r of rows) {
    const userId = userOf.get(String(r._id.studentId));
    if (!userId) continue;
    const percentage = Math.round((r.present * 10000) / r.held) / 100;
    const key = `lowAttendance:${year._id}:${r._id.subjectId}`;
    if (percentage >= threshold) { recovered.push({ userId, dedupeKey: key }); continue; }
    const subject = subjectOf.get(String(r._id.subjectId));
    const list = low.get(String(userId)) || [];
    list.push({ key, subjectId: r._id.subjectId, text: `${subject?.name || subject?.code || 'Subject'}: ${percentage}% (${r.present} of ${r.held} lectures)` });
    low.set(String(userId), list);
  }

  // Back above the threshold: free the key, so a later drop is told again but a steady low figure is not.
  const released = await releaseDedupeKeys(recovered);

  let sent = 0;
  for (const [userId, list] of low) {
    // One message per subject that newly fell below the threshold (already-told subjects are skipped by the unique key).
    for (const item of list) {
      sent += await notify(userId, {
        title: 'Low attendance',
        message: `Your attendance is below the required ${threshold}%. ${item.text}. Please attend your lectures regularly.`,
        category: 'general', link: '/student/attendance', entityType: 'subject', entityId: item.subjectId, dedupeKey: item.key,
      });
    }
  }
  return { checked: rows.length, studentsBelow: low.size, sent, recovered: released };
}

export const runFeeReminderJob = once('feeReminders', feeReminders);
export const runLowAttendanceJob = once('lowAttendance', lowAttendance);
export { feeReminders, lowAttendance };
