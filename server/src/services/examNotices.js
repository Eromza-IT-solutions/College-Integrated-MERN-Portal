import env from '../config/env.js';
import Exam from '../models/Exam.js';
import ExamForm from '../models/ExamForm.js';
import Program from '../models/Program.js';
import Student from '../models/Student.js';
import User from '../models/User.js';
import { notify } from './notificationService.js';
import { sendEmail } from './emailService.js';
import { EXAM_STATUS, EXAM_FORM_STATUS, STUDENT_STATUS, USER_STATUS } from '../utils/constants.js';

/**
 * Exam form notices for the students of an exam's class (its program and semester): a notification in their bell and
 * an email to their account address (demo addresses are printed in the console, never sent; see emailService.js).
 *
 * Kinds:
 *   opened        the exam office opened the session          (sent by updateExam)
 *   reopened      a closed session was opened again           (sent by updateExam)
 *   datesChanged  an open session got new form dates         (sent by updateExam)
 *   nowOpen       a session opened in advance reached its opening date      (reminder job)
 *   closingSoon   the last date is near; only students who have not submitted  (reminder job)
 *
 * Exam.studentNotices records what was sent, so each notice goes out once; new dates make the reminders due again.
 * Nothing here throws: a failure is logged without personal details and never undoes the exam change.
 */

const LINK = '/student/examinations';
const COLLEGE = 'Abeda Inamdar Senior College';
const TITLES = {
  opened: 'Exam form open',
  reopened: 'Exam form reopened',
  datesChanged: 'Exam form dates changed',
  nowOpen: 'Exam form is now open',
  closingSoon: 'Last date for exam form approaching',
};

const dayText = (date) => new Date(date).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', year: 'numeric' });
const time = (date) => (date ? new Date(date).getTime() : null);
const closingWindowMs = () => env.jobs.examClosingReminderHours * 60 * 60 * 1000;
const inClosingWindow = (exam, now) => now.getTime() >= time(exam.formClosesAt) - closingWindowMs();
const noEmails = () => Promise.resolve({ sent: 0, notSent: 0 });

function messageFor(kind, exam, programName, now) {
  const forClass = `${programName || 'your class'}, Semester ${exam.semester}`;
  if (kind === 'closingSoon') {
    return `The last date to fill the examination form for ${exam.name} (${forClass}) is ${dayText(exam.formClosesAt)}. You have not submitted it yet.`;
  }
  const when = time(exam.formOpensAt) > now.getTime()
    ? `The form opens on ${dayText(exam.formOpensAt)} and closes on ${dayText(exam.formClosesAt)}.`
    : `You can fill it now; the last date is ${dayText(exam.formClosesAt)}.`;
  return `The examination form for ${exam.name} (${forClass}) is available. ${when}`;
}

/** Active students of the exam's class. For "closingSoon", only those whose form is not submitted or approved yet. */
async function recipients(exam, kind) {
  const students = await Student.find({ programId: exam.programId, currentSemester: exam.semester, status: STUDENT_STATUS.ACTIVE })
    .select('_id userId').lean();
  if (kind !== 'closingSoon' || !students.length) return students;
  const done = await ExamForm.find({
    examId: exam._id,
    studentId: { $in: students.map((s) => s._id) },
    status: { $in: [EXAM_FORM_STATUS.SUBMITTED, EXAM_FORM_STATUS.APPROVED] },
  }).distinct('studentId');
  const finished = new Set(done.map(String));
  return students.filter((s) => !finished.has(String(s._id)));
}

/** Email the notice to each student's account address, one by one. Resolves to counts; never rejects. */
async function emailStudents(userIds, { title, message }) {
  const counts = { sent: 0, notSent: 0 };
  try {
    const users = await User.find({ _id: { $in: userIds }, status: USER_STATUS.ACTIVE, email: { $nin: [null, ''] } })
      .select('email fullName').lean();
    for (const user of users) {
      const result = await sendEmail({
        to: user.email,
        subject: `${title} - ${COLLEGE}`,
        text: [
          `Dear ${user.fullName || 'Student'},`,
          '',
          message,
          '',
          `Sign in to the college portal to fill the form: ${env.clientOrigin}${LINK}`,
          '',
          `Examination Office, ${COLLEGE}`,
        ].join('\n'),
      });
      if (result.sent) counts.sent += 1;
      else counts.notSent += 1;
    }
  } catch (err) {
    console.error('[exam] could not email students:', err.message);
  }
  return counts;
}

/**
 * Send one notice to the class. Resolves to { notified, emails } once the bell notices are saved; `emails` is a
 * promise for the email counts (the emails go out in the background, so a slow mail server holds nobody up).
 */
async function sendExamNotice(exam, kind, { now = new Date() } = {}) {
  try {
    const [program, students] = await Promise.all([
      Program.findById(exam.programId).select('name').lean(),
      recipients(exam, kind),
    ]);
    if (!students.length) return { notified: 0, emails: noEmails() };
    const userIds = students.map((s) => s.userId);
    const title = `${TITLES[kind]}: ${exam.name}`;
    const message = messageFor(kind, exam, program?.name, now);
    const notified = await notify(userIds, { title, message, category: 'exam', link: LINK });
    return { notified, emails: emailStudents(userIds, { title, message }) };
  } catch (err) {
    console.error('[exam] could not notify students:', err.message);
    return { notified: 0, emails: noEmails() };
  }
}

/** Which notice (if any) an exam change should send. `before` holds the exam's values before the change. */
function examNoticeKind(before, exam) {
  if (exam.status !== EXAM_STATUS.OPEN) return null; // drafts and closed exams are not announced
  if (before.status !== EXAM_STATUS.OPEN) return before.status === EXAM_STATUS.CLOSED ? 'reopened' : 'opened';
  // Still open: a class change reaches a new set of students; new dates are announced to the same students.
  if (String(before.programId) !== String(exam.programId) || before.semester !== exam.semester) return 'opened';
  if (time(before.formOpensAt) !== time(exam.formOpensAt) || time(before.formClosesAt) !== time(exam.formClosesAt)) return 'datesChanged';
  return null;
}

/**
 * Announce an open exam to its class (opened / reopened / datesChanged) and record it, so the reminder job neither
 * repeats what the students were just told nor skips what is still to come.
 */
async function announceExam(exam, kind, { now = new Date() } = {}) {
  const result = await sendExamNotice(exam, kind, { now });
  const set = {};
  if (!exam.studentNotices?.announcedAt) set['studentNotices.announcedAt'] = now;
  if (now.getTime() >= time(exam.formOpensAt)) set['studentNotices.openingSentFor'] = exam.formOpensAt; // told "fill it now"
  if (inClosingWindow(exam, now)) set['studentNotices.closingSentFor'] = exam.formClosesAt; // just told the last date
  await Exam.updateOne({ _id: exam._id }, { $set: set }).catch((err) => console.error('[exam] could not record the notice:', err.message));
  return result;
}

/**
 * The reminder job: "the form is open now" for announced sessions that reached their opening date, and "last date
 * soon" (EXAM_CLOSING_REMINDER_HOURS before closing) for students who have not submitted. Each exam is claimed with
 * an atomic update before sending, so two runs at once never send the same reminder twice.
 */
async function sendDueExamReminders({ now = new Date(), limit = env.jobs.batchSize } = {}) {
  const totals = { opening: 0, closing: 0, studentsNotified: 0, emailsSent: 0, emailsNotSent: 0 };
  const due = { status: EXAM_STATUS.OPEN, 'studentNotices.announcedAt': { $ne: null }, formOpensAt: { $lte: now }, formClosesAt: { $gt: now } };

  const run = async (exam, kind, claim) => {
    const claimed = await Exam.updateOne(claim.filter, { $set: claim.set });
    if (!claimed.modifiedCount) return; // another run got there first, or the exam changed meanwhile
    const { notified, emails } = await sendExamNotice(exam, kind, { now });
    const mail = await emails;
    totals[kind === 'nowOpen' ? 'opening' : 'closing'] += 1;
    totals.studentsNotified += notified;
    totals.emailsSent += mail.sent;
    totals.emailsNotSent += mail.notSent;
  };

  const opening = await Exam.find({ ...due, $expr: { $ne: ['$studentNotices.openingSentFor', '$formOpensAt'] } }).limit(limit).lean();
  for (const exam of opening) {
    await run(exam, 'nowOpen', {
      filter: { _id: exam._id, formOpensAt: exam.formOpensAt, 'studentNotices.openingSentFor': exam.studentNotices?.openingSentFor ?? null },
      // The "now open" notice already gives the last date, so inside the closing window it replaces that reminder.
      set: { 'studentNotices.openingSentFor': exam.formOpensAt, ...(inClosingWindow(exam, now) ? { 'studentNotices.closingSentFor': exam.formClosesAt } : {}) },
    });
  }

  const closing = await Exam.find({
    ...due,
    formClosesAt: { $gt: now, $lte: new Date(now.getTime() + closingWindowMs()) },
    $expr: { $ne: ['$studentNotices.closingSentFor', '$formClosesAt'] },
  }).limit(limit).lean();
  for (const exam of closing) {
    await run(exam, 'closingSoon', {
      filter: { _id: exam._id, formClosesAt: exam.formClosesAt, 'studentNotices.closingSentFor': exam.studentNotices?.closingSentFor ?? null },
      set: { 'studentNotices.closingSentFor': exam.formClosesAt },
    });
  }
  return totals;
}

export { sendExamNotice, announceExam, examNoticeKind, sendDueExamReminders, TITLES as EXAM_NOTICE_TITLES };
