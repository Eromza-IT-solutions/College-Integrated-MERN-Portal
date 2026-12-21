import Exam from '../models/Exam.js';
import Student from '../models/Student.js';
import { emailStudents } from './studentEmails.js';
import { notifyResultsPublished, RESULT_AVAILABLE } from './notificationService.js';

const LINK = '/student/results';

/**
 * Tell students their result was published: a notification in their bell, and an email to their account address.
 * results: [{ _id, studentId, examId, semester, publishedAt }]. A result already announced for this publication sends
 * nothing again. Resolves to { notified, emails } once the bell notices are saved; `emails` is a promise for the email
 * counts (they go out in the background). Never throws. The email holds no marks, only that the result is out.
 */
export async function announceResults(results) {
  const notified = await notifyResultsPublished(results);
  return { notified, emails: notified ? emailResults(results) : Promise.resolve({ sent: 0, notSent: 0 }) };
}

async function emailResults(results) {
  const totals = { sent: 0, notSent: 0 };
  try {
    const [students, exams] = await Promise.all([
      Student.find({ _id: { $in: results.map((r) => r.studentId) } }).select('userId').lean(),
      Exam.find({ _id: { $in: results.map((r) => r.examId) } }).select('name').lean(),
    ]);
    const userOf = new Map(students.map((s) => [String(s._id), s.userId]));
    const examOf = new Map(exams.map((e) => [String(e._id), e.name]));
    for (const result of results) {
      const exam = examOf.get(String(result.examId));
      const counts = await emailStudents([userOf.get(String(result.studentId))], {
        title: exam ? `${RESULT_AVAILABLE.title}: ${exam}` : RESULT_AVAILABLE.title,
        message: `Your result${exam ? ` for ${exam}` : ''}${result.semester ? ` (Semester ${result.semester})` : ''} has been published.`,
        action: 'view it',
        link: LINK,
      });
      totals.sent += counts.sent;
      totals.notSent += counts.notSent;
    }
  } catch (err) {
    console.error('[result] could not email students:', err.message);
  }
  return totals;
}
