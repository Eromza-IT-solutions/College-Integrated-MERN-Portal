import mongoose from 'mongoose';
import { LEAVE_TYPE_VALUES, LEAVE_STATUS, LEAVE_STATUS_VALUES } from '../utils/constants.js';

const { Schema } = mongoose;
const dateText = { type: String, required: true, match: [/^\d{4}-\d{2}-\d{2}$/, 'Date must look like 2026-11-16'] };

// A staff member's leave application. The HOD of the same department (or the Super Admin) decides it.
const leaveSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    departmentId: { type: Schema.Types.ObjectId, ref: 'Department', default: null, index: true },
    type: { type: String, required: true, enum: LEAVE_TYPE_VALUES },
    fromDate: dateText,
    toDate: dateText,
    halfDay: { type: Boolean, default: false },
    days: { type: Number, required: true, min: 0.5, max: 365 },
    reason: { type: String, required: true, trim: true, maxlength: 500 },
    substitute: { type: String, trim: true, maxlength: 120, default: '' },
    attachmentName: { type: String, trim: true, maxlength: 200, default: '' },
    status: { type: String, enum: LEAVE_STATUS_VALUES, default: LEAVE_STATUS.PENDING, index: true },
    decidedByUserId: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    decidedAt: { type: Date, default: null },
    remark: { type: String, trim: true, maxlength: 300, default: '' },
  },
  { timestamps: true }
);

leaveSchema.pre('validate', function checkRange() {
  if (this.fromDate && this.toDate && this.toDate < this.fromDate) this.invalidate('toDate', 'The leave must end on or after the day it starts');
});
leaveSchema.index({ departmentId: 1, status: 1, createdAt: -1 });

export default mongoose.model('Leave', leaveSchema);
