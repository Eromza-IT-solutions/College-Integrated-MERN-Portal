// Moves the exam forms that were waiting for payment under the old pay-first order back to the exam office.
//
// Why: the exam form order changed from "submit -> pay -> approve" to "submit -> approve -> pay". A form in
// "pendingPayment" now means "approved, fee due". Forms that reached "pendingPayment" before the change were never
// reviewed, so without this migration the student could pay and the form would count as approved without review.
//
// What it changes: ONLY exam forms with status "pendingPayment" that have no decision (no decidedAt) and no payment.
// Their status becomes "submitted" and submittedAt is set to when the form was last saved (when Continue was
// pressed). Nothing is deleted; subjects, fees and form numbers are not touched. Approved or paid forms are left alone.
//
// Safety:
//   • Dry run by default: lists what would change; nothing is written unless you pass --apply.
//   • Refused when NODE_ENV=production.
//   • Prints the target database host (never the credentials).
//   • Safe to run again: a moved form no longer matches.
//   • To undo for one form: set its status back to "pendingPayment".
//
// Run (from the server folder):
//   npm run migrate:exam-forms-approval-first              (dry run)
//   npm run migrate:exam-forms-approval-first -- --apply   (write)
import { pathToFileURL } from 'url';
import mongoose from 'mongoose';
import env from '../src/config/env.js';
import ExamForm from '../src/models/ExamForm.js';
import { EXAM_FORM_STATUS } from '../src/utils/constants.js';

const NEVER_REVIEWED = {
  status: EXAM_FORM_STATUS.PENDING_PAYMENT,
  $and: [
    { $or: [{ decidedAt: { $exists: false } }, { decidedAt: null }] },
    { $or: [{ paymentId: { $exists: false } }, { paymentId: null }] },
  ],
};

export async function migrateExamFormsApprovalFirst({ apply = false } = {}) {
  const rows = await ExamForm.collection.find(NEVER_REVIEWED, { projection: { formNumber: 1, updatedAt: 1 } }).toArray();
  if (apply && rows.length) {
    await ExamForm.collection.bulkWrite(rows.map((r) => ({
      updateOne: {
        filter: { _id: r._id, ...NEVER_REVIEWED },
        update: { $set: { status: EXAM_FORM_STATUS.SUBMITTED, submittedAt: r.updatedAt || new Date() } },
      },
    })));
  }
  return { toReview: rows.map((r) => r.formNumber || String(r._id)), applied: apply };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  (async () => {
    if (env.nodeEnv === 'production') throw new Error('Refusing to run when NODE_ENV=production');
    const apply = process.argv.includes('--apply');
    await mongoose.connect(env.mongodbUri, { serverSelectionTimeoutMS: 10000 });
    try {
      console.log(`Database host: ${mongoose.connection.host} / ${mongoose.connection.name}`);
      const r = await migrateExamFormsApprovalFirst({ apply });
      console.log(`${r.toReview.length} exam form(s) waiting for payment were never reviewed and go back to the exam office.`);
      for (const line of r.toReview.slice(0, 300)) console.log(`  ${line}`);
      console.log(apply ? 'Written.' : 'Dry run: nothing written. Pass --apply to write.');
    } finally {
      await mongoose.connection.close();
    }
  })().catch((err) => { console.error('Migration failed:', err.message); process.exit(1); });
}
