import mongoose from 'mongoose';
import { REVALUATION_STATUS, REVALUATION_STATUS_VALUES } from '../utils/constants.js';

const { Schema } = mongoose;

// A student's request to re-check one subject of a published result. The exam office decides it.
const revaluationSchema = new Schema(
  {
    studentId: { type: Schema.Types.ObjectId, ref: 'Student', required: true, index: true },
    studentUserId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    resultId: { type: Schema.Types.ObjectId, ref: 'Result', required: true },
    examId: { type: Schema.Types.ObjectId, ref: 'Exam', required: true },
    subjectId: { type: Schema.Types.ObjectId, ref: 'Subject', required: true },
    code: { type: String, trim: true },
    name: { type: String, trim: true },
    marksBefore: { type: Number, default: null },
    reason: { type: String, required: true, trim: true, minlength: 10, maxlength: 500 },
    feeAmountPaise: { type: Number, required: true, min: 0 },
    status: { type: String, enum: REVALUATION_STATUS_VALUES, default: REVALUATION_STATUS.SUBMITTED, index: true },
    decidedByUserId: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    decidedAt: { type: Date, default: null },
    decisionNote: { type: String, trim: true, maxlength: 300, default: '' },
  },
  { timestamps: true }
);

revaluationSchema.index({ resultId: 1, subjectId: 1 }, { unique: true });

export default mongoose.model('Revaluation', revaluationSchema);
