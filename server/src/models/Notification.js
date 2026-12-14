import mongoose from 'mongoose';
import { NOTIFICATION_CATEGORY_VALUES } from '../utils/constants.js';

const { Schema } = mongoose;

// A message shown in one user's notification bell / notifications page.
const notificationSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    title: { type: String, required: true, trim: true, maxlength: 200 },
    message: { type: String, trim: true, maxlength: 1000, default: '' },
    category: { type: String, enum: NOTIFICATION_CATEGORY_VALUES, default: 'general' },
    link: { type: String, trim: true, maxlength: 300, default: '' },
    readAt: { type: Date, default: null },
    // The record this message is about (application, payment, result ...), when there is one.
    entityType: { type: String, trim: true, maxlength: 40, default: null },
    entityId: { type: Schema.Types.ObjectId, default: null },
    // Optional. With a key, the same user is never given the same notification twice (unique per user + key).
    // Removing the key (see notificationService.releaseDedupeKeys) lets the same condition notify again later.
    dedupeKey: { type: String, trim: true, maxlength: 200, default: undefined, select: false },
  },
  { timestamps: true }
);

notificationSchema.index({ userId: 1, createdAt: -1 });
notificationSchema.index({ userId: 1, readAt: 1 });
notificationSchema.index({ userId: 1, dedupeKey: 1 }, { unique: true, partialFilterExpression: { dedupeKey: { $type: 'string' } } });

export default mongoose.model('Notification', notificationSchema);
