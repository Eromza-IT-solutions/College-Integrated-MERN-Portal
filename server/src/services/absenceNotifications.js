// Absence emails for daily attendance.
//
// After a lecture's attendance is saved, the parent of every student marked absent gets ONE email about that
// lecture. Each email has a row in AttendanceNotification (unique per slot + date + student), so:
//   - an absence is never emailed twice (a second save, a correction or two saves at once claim the same row),
//   - the status shown to the teacher is what the email service really answered (sent / demo / failed / skipped),
//   - failed emails can be retried, and only failed ones are.
// Email problems never undo or block the attendance itself.
import AttendanceNotification from '../models/AttendanceNotification.js';
import Application from '../models/Application.js';
import Student from '../models/Student.js';
import Subject from '../models/Subject.js';
import Timetable from '../models/Timetable.js';
import User from '../models/User.js';
import { ABSENCE_EMAIL_RULES, ABSENCE_EMAIL_STATUS as S, ATTENDANCE_STATUS } from '../utils/constants.js';
import { checkSmtpReady, emailRouteFor, EMAIL_ROUTE, sendAbsenceNotificationEmail } from './emailService.js';

const DONE = [S.SENT, S.DEMO]; // the parent already got (or, for a demo address, was shown) the email
const RESENDABLE_ON_SAVE = [S.FAILED, S.SKIPPED, S.CANCELLED]; // tried again when the student is saved as absent again

const longDate = (iso) => {
  const [y, m, d] = String(iso).split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
};
const lectureTextOf = (slot) => `Period ${slot.period}${slot.startTime && slot.endTime ? ` (${slot.startTime} - ${slot.endTime})` : ''}`;

/** What the page needs per student: { studentId, status, reason, attempts, lastAttemptAt, sentAt }. */
export function toView(row) {
  return {
    studentId: String(row.studentId),
    status: row.status,
    reason: row.reason || null,
    attempts: row.attempts || 0,
    lastAttemptAt: row.lastAttemptAt || null,
    sentAt: row.sentAt || null,
  };
}

export async function notificationsFor(slotId, lectureDate) {
  const rows = await AttendanceNotification.find({ slotId, lectureDate }).lean();
  return rows.map(toView);
}

/** Runs fn over items, at most `limit` at a time. */
async function inBatches(items, limit, fn) {
  const out = [];
  for (let i = 0; i < items.length; i += limit) out.push(...(await Promise.all(items.slice(i, i + limit).map(fn))));
  return out;
}

/** Everything an email needs that is the same for the whole lecture, plus each student's name and parent email. */
async function contextFor(attendance, studentIds) {
  const [slot, subject, teacher, students] = await Promise.all([
    Timetable.findById(attendance.slotId).lean(),
    Subject.findById(attendance.subjectId).select('code name').lean(),
    User.findById(attendance.teacherUserId).select('fullName').lean(),
    Student.find({ _id: { $in: studentIds } }).select('userId applicationId').lean(),
  ]);
  const [users, applications] = await Promise.all([
    User.find({ _id: { $in: students.map((s) => s.userId) } }).select('fullName').lean(),
    Application.find({ _id: { $in: students.map((s) => s.applicationId) } }).select('parent.email').lean(),
  ]);
  const nameOf = new Map(users.map((u) => [String(u._id), u.fullName]));
  const parentEmailOf = new Map(applications.map((a) => [String(a._id), (a.parent && a.parent.email) || null]));
  const people = new Map(students.map((s) => [String(s._id), {
    studentName: nameOf.get(String(s.userId)) || 'Your ward',
    parentEmail: parentEmailOf.get(String(s.applicationId)) || null,
  }]));
  return {
    lecture: {
      subjectName: subject ? `${subject.name} (${subject.code})` : 'Lecture',
      lectureDate: longDate(attendance.lectureDate),
      lectureText: slot ? lectureTextOf(slot) : `Period ${attendance.period}`,
      teacherName: (teacher && teacher.fullName) || 'Your teacher',
    },
    people,
  };
}

/**
 * Sends the emails of rows this process has claimed (status "pending") and stores what the email service answered.
 * smtp: the result of checkSmtpReady(), checked once per batch so a missing/unreachable mail server fails fast
 * instead of waiting for a timeout per student.
 */
async function deliver(claimed, attendance) {
  if (!claimed.length) return [];
  const ctx = await contextFor(attendance, claimed.map((n) => n.studentId));
  let smtp = null;

  return inBatches(claimed, ABSENCE_EMAIL_RULES.concurrency, async (n) => {
    const person = ctx.people.get(String(n.studentId)) || {};
    const now = new Date();
    const update = { attempts: (n.attempts || 0) + 1, lastAttemptAt: now, recipient: person.parentEmail || null };

    if (!person.parentEmail) {
      Object.assign(update, { status: S.SKIPPED, reason: 'noParentEmail' });
    } else {
      let result;
      if (emailRouteFor(person.parentEmail) === EMAIL_ROUTE.REAL) {
        smtp = smtp || (await checkSmtpReady());
        if (!smtp.ok) result = { sent: false, reason: smtp.reason }; // notConfigured | unreachable: do not even try
      }
      if (!result) {
        result = await sendAbsenceNotificationEmail({ to: person.parentEmail, studentName: person.studentName, ...ctx.lecture });
      }
      if (result.sent) Object.assign(update, { status: S.SENT, reason: null, sentAt: now });
      else if (result.reason === 'demo') Object.assign(update, { status: S.DEMO, reason: 'demo' });
      else Object.assign(update, { status: S.FAILED, reason: result.reason || 'sendFailed' });
    }

    // Only a row this process still owns ("pending") is updated.
    const saved = await AttendanceNotification.findOneAndUpdate({ _id: n._id, status: S.PENDING }, { $set: update }, { new: true }).lean();
    return saved || n;
  });
}

/** Claims one row for sending: moves it from one of `from` to "pending". Null when someone else got it first. */
const claim = (row, from) => AttendanceNotification.findOneAndUpdate(
  { _id: row._id, status: { $in: from } },
  { $set: { status: S.PENDING, reason: null } },
  { new: true }
).lean();

const summarize = (rows, alreadyNotified) => {
  const count = (status, reason) => rows.filter((r) => r.status === status && (!reason || r.reason === reason)).length;
  return {
    sent: count(S.SENT),
    demo: count(S.DEMO),
    pending: count(S.PENDING),
    failed: count(S.FAILED),
    skipped: count(S.SKIPPED),
    notConfigured: count(S.FAILED, 'notConfigured'),
    alreadyNotified,
  };
};

/**
 * Called after attendance was saved. Emails the parents of students now absent who were not emailed yet, and cancels
 * failed/skipped emails of students who are no longer absent. Never throws: problems end up in the summary/log.
 */
export async function notifyAbsentees(attendance) {
  try {
    const absent = attendance.records.filter((r) => r.status === ATTENDANCE_STATUS.ABSENT).map((r) => String(r.studentId));
    const key = { slotId: attendance.slotId, lectureDate: attendance.lectureDate };

    await AttendanceNotification.updateMany(
      { ...key, studentId: { $nin: absent }, status: { $in: [S.FAILED, S.SKIPPED] } },
      { $set: { status: S.CANCELLED, reason: 'noLongerAbsent' } }
    );

    const existing = new Map((await AttendanceNotification.find({ ...key, studentId: { $in: absent } }).lean()).map((r) => [String(r.studentId), r]));
    let alreadyNotified = 0;
    const claimed = [];
    for (const studentId of absent) {
      const row = existing.get(studentId);
      if (!row) {
        try {
          const created = await AttendanceNotification.create({ ...key, attendanceId: attendance._id, studentId, teacherUserId: attendance.teacherUserId });
          claimed.push(created.toObject());
        } catch (err) {
          if (err.code !== 11000) throw err; // 11000: another save created it a moment ago and is sending it
        }
      } else if (DONE.includes(row.status)) {
        alreadyNotified += 1;
      } else if (RESENDABLE_ON_SAVE.includes(row.status)) {
        const got = await claim(row, RESENDABLE_ON_SAVE);
        if (got) claimed.push(got);
      } // "pending": already being sent by another request
    }

    const delivered = await deliver(claimed, attendance);
    return { notifications: await notificationsFor(attendance.slotId, attendance.lectureDate), emailSummary: summarize(delivered, alreadyNotified) };
  } catch (err) {
    console.error('[absence emails] could not process notifications:', err.message);
    return {
      notifications: await notificationsFor(attendance.slotId, attendance.lectureDate).catch(() => []),
      emailSummary: { sent: 0, demo: 0, pending: 0, failed: 0, skipped: 0, notConfigured: 0, alreadyNotified: 0, error: true },
    };
  }
}

/** Retries the FAILED emails of one lecture (only for students who are still absent). Safe to call repeatedly. */
export async function retryFailed(attendance) {
  const absent = new Set(attendance.records.filter((r) => r.status === ATTENDANCE_STATUS.ABSENT).map((r) => String(r.studentId)));
  const failed = await AttendanceNotification.find({ slotId: attendance.slotId, lectureDate: attendance.lectureDate, status: S.FAILED }).lean();
  const claimed = [];
  for (const row of failed) {
    if (!absent.has(String(row.studentId))) continue;
    const got = await claim(row, [S.FAILED]);
    if (got) claimed.push(got);
  }
  const delivered = await deliver(claimed, attendance);
  return {
    retried: claimed.length,
    notifications: await notificationsFor(attendance.slotId, attendance.lectureDate),
    emailSummary: summarize(delivered, 0),
  };
}

/**
 * Background job: a row left "pending" for a long time means the server stopped while sending it. It is not resent
 * automatically (the email may in fact have gone out); it is marked failed so the teacher sees it and can retry.
 */
export async function runAbsenceEmailRecoveryJob({ now = new Date() } = {}) {
  const before = new Date(now.getTime() - ABSENCE_EMAIL_RULES.stuckAfterMinutes * 60 * 1000);
  const res = await AttendanceNotification.updateMany(
    { status: S.PENDING, updatedAt: { $lt: before } },
    { $set: { status: S.FAILED, reason: 'interrupted' } }
  );
  return { markedFailed: res.modifiedCount || 0 };
}
