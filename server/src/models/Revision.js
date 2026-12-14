import mongoose from 'mongoose';

// One saved version of a record that can otherwise be overwritten in place (marks, attendance, teaching plans,
// website content). `before` is what it looked like before the change, `after` what it looked like once saved.
// Rows are append-only: the history itself must not be editable.
const revisionSchema = new mongoose.Schema(
  {
    entityType: { type: String, required: true, trim: true, index: true }, // like marks, attendance, teachingPlan, websiteContent
    entityId: { type: mongoose.Schema.Types.ObjectId, required: true, index: true },
    action: { type: String, required: true, trim: true }, // like marksUpdated, attendanceCorrected, websiteContentPublished
    byUserId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    before: { type: mongoose.Schema.Types.Mixed, default: null }, // full snapshot before the change (null when created)
    after: { type: mongoose.Schema.Types.Mixed, default: null }, // full snapshot after the change
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

revisionSchema.index({ entityType: 1, entityId: 1, createdAt: -1 });

// Append-only: block every change or delete that goes through the app.
const blocked = () => {
  throw new Error('revisions are append-only: they cannot be changed or deleted');
};
revisionSchema.pre(
  ['updateOne', 'updateMany', 'findOneAndUpdate', 'replaceOne', 'findOneAndReplace',
   'deleteOne', 'deleteMany', 'findOneAndDelete'],
  { document: false, query: true },
  blocked
);
revisionSchema.pre('deleteOne', { document: true, query: false }, blocked);
revisionSchema.pre('save', function onlyNew() {
  if (!this.isNew) blocked();
});

export default mongoose.model('Revision', revisionSchema);
