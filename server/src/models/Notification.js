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
  },
  { timestamps: true }
);

notificationSchema.index({ userId: 1, createdAt: -1 });
notificationSchema.index({ userId: 1, readAt: 1 });

export default mongoose.model('Notification', notificationSchema);
