import mongoose from 'mongoose';
import { EXAM_DUTY_ROLE_VALUES } from '../utils/constants.js';

const { Schema } = mongoose;
const time = { type: String, required: true, match: [/^([01]\d|2[0-3]):[0-5]\d$/, 'Time must be HH:mm'] };

// An invigilation / supervision duty given to a teacher by the exam office.
const examDutySchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    departmentId: { type: Schema.Types.ObjectId, ref: 'Department', default: null, index: true },
    examId: { type: Schema.Types.ObjectId, ref: 'Exam', default: null },
    date: { type: String, required: true, match: [/^\d{4}-\d{2}-\d{2}$/, 'Date must look like 2026-11-16'] },
    startTime: time,
    endTime: time,
    venue: { type: String, required: true, trim: true, maxlength: 120 },
    subject: { type: String, required: true, trim: true, maxlength: 200 },
    role: { type: String, required: true, enum: EXAM_DUTY_ROLE_VALUES },
    acknowledgedAt: { type: Date, default: null },
    assignedByUserId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true }
);

examDutySchema.pre('validate', function checkTimes() {
  if (this.startTime && this.endTime && this.endTime <= this.startTime) this.invalidate('endTime', 'The duty must end after it starts');
});
examDutySchema.index({ userId: 1, date: 1, startTime: 1 }, { unique: true });

export default mongoose.model('ExamDuty', examDutySchema);
