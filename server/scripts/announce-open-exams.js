// One-time catch-up: exam sessions that were opened BEFORE students were notified (bell + email) were never
// announced. This sends each such open session's "Exam form open" notice to the active students of its class,
// once, and marks it as announced, so the reminder job then takes care of it like any new session.
//
// Safe:
//   - Dry run by default: lists the sessions and how many students would be told. Add --apply to send.
//   - Only exams with status "open" whose last date has not passed and that were never announced.
//     Running it again sends nothing new.
//   - Prints exam names and counts only, never student names or addresses.
//
// Run:  npm run announce:open-exams                 (dry run, report only)
//       npm run announce:open-exams -- --apply      (send)
import mongoose from 'mongoose';
import env from '../src/config/env.js';
import '../src/models/index.js';
import Exam from '../src/models/Exam.js';
import Program from '../src/models/Program.js';
import Student from '../src/models/Student.js';
import { announceExam } from '../src/services/examNotices.js';
import { EXAM_STATUS, STUDENT_STATUS } from '../src/utils/constants.js';

const apply = process.argv.includes('--apply');

async function main() {
  await mongoose.connect(env.mongodbUri, { serverSelectionTimeoutMS: 15000 });
  const report = { sessions: 0, studentsNotified: 0, emailsSent: 0, emailsNotSent: 0 };
  try {
    const now = new Date();
    const exams = await Exam.find({ status: EXAM_STATUS.OPEN, formClosesAt: { $gt: now }, 'studentNotices.announcedAt': null }).sort({ formClosesAt: 1 });
    for (const exam of exams) {
      const program = await Program.findById(exam.programId).select('name').lean();
      const label = `${exam.name} (${program?.name || 'unknown program'}, Semester ${exam.semester})`;
      report.sessions += 1;
      if (!apply) {
        const students = await Student.countDocuments({ programId: exam.programId, currentSemester: exam.semester, status: STUDENT_STATUS.ACTIVE });
        console.log(`would announce  ${label}: ${students} student(s)`);
        continue;
      }
      const { notified, emails } = await announceExam(exam, 'opened', { now });
      const mail = await emails;
      report.studentsNotified += notified;
      report.emailsSent += mail.sent;
      report.emailsNotSent += mail.notSent;
      console.log(`announced       ${label}: ${notified} notified, ${mail.sent} email(s) sent, ${mail.notSent} not sent`);
    }
  } finally {
    await mongoose.connection.close();
  }
  console.log(`\n${apply ? 'Done' : 'Dry run'}:`, JSON.stringify(report, null, 2));
  if (!apply && report.sessions) console.log('\nNothing was sent. Run again with --apply to send these notices.');
}

main().catch((err) => {
  console.error('Announcing open exams failed:', err.message);
  process.exit(1);
});
