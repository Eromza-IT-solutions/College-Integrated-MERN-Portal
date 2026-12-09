import mongoose from 'mongoose';
import { DEPARTMENT_STREAMS } from '../utils/constants.js';

const departmentSchema = new mongoose.Schema(
  {
    code: { type: String, required: true, unique: true, uppercase: true, trim: true },
    name: { type: String, required: true, trim: true },
    // Which public department page (Arts / Commerce / Science) lists it. Optional so
    // existing departments keep working; a new one should set it to appear publicly.
    stream: { type: String, enum: DEPARTMENT_STREAMS, default: null },
    // The department's HOD (proposed default: one HOD per department, stored here).
    hodUserId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    // Deactivate, never delete: other records point to departments.
    isActive: { type: Boolean, required: true, default: true },
  },
  { timestamps: true }
);

export default mongoose.model('Department', departmentSchema);
