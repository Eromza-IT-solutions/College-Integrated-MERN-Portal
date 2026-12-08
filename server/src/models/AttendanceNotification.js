import mongoose from 'mongoose';
import { ABSENCE_EMAIL_STATUS, ABSENCE_EMAIL_STATUS_VALUES } from '../utils/constants.js';

const { Schema } = mongoose;

// The absence email for one student and one lecture. The unique index (slot + date + student) is what makes sure a
// parent is never emailed twice about the same absence, even when attendance is corrected or saved twice at once.
const attendanceNotificationSchema = new Schema(
  {
    attendanceId: { type: Schema.Types.ObjectId, ref: 'Attendance', required: true, index: true },
    slotId: { type: Schema.Types.ObjectId, ref: 'Timetable', required: true },
    lectureDate: { type: String, required: true },
    studentId: { type: Schema.Types.ObjectId, ref: 'Student', required: true },
    teacherUserId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    status: { type: String, enum: ABSENCE_EMAIL_STATUS_VALUES, default: ABSENCE_EMAIL_STATUS.PENDING, index: true },
    // why it is failed / skipped / cancelled: notConfigured, unreachable, sendFailed, noParentEmail, noLongerAbsent, interrupted
    reason: { type: String, default: null },
    recipient: { type: String, default: null, select: false }, // the parent address used for the last attempt
    attempts: { type: Number, default: 0 },
    lastAttemptAt: { type: Date, default: null },
    sentAt: { type: Date, default: null },
  },
  { timestamps: true }
);

attendanceNotificationSchema.index({ slotId: 1, lectureDate: 1, studentId: 1 }, { unique: true });

export default mongoose.model('AttendanceNotification', attendanceNotificationSchema);
