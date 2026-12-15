// Runs the exam form reminder job once (the server also runs it on its own, every EXAM_REMINDER_INTERVAL_MS).
// Run: npm run job:exam-reminders
import mongoose from 'mongoose';
import env from '../src/config/env.js';
import '../src/models/index.js';
import { runExamReminderJob } from '../src/jobs/examReminders.js';

async function main() {
  await mongoose.connect(env.mongodbUri, { serverSelectionTimeoutMS: 10000 });
  try {
    const result = await runExamReminderJob();
    console.log('Exam form reminders:', JSON.stringify(result));
  } finally {
    await mongoose.connection.close();
  }
}

main().catch((err) => {
  console.error('Exam reminder job failed:', err.message);
  process.exit(1);
});
