import mongoose from 'mongoose';
import { DEPARTMENT_STREAMS, TOPPER_SEMESTERS } from '../utils/constants.js';

// A topper is either a stream topper (shown on the home page) or a department
// topper (shown only on that department's profile). The Website Admin edits both.
const SAFE_URL = /^(https:\/\/[^\s]+|\/(?!\/)[^\s]*)$/;

const topperSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 160 },
    // A second name shown under the first one (for example a joint rank holder).
    subName: { type: String, trim: true, maxlength: 160, default: '' },
    course: { type: String, trim: true, maxlength: 160, default: '' },
    // Stream toppers leave departmentId empty. Department toppers always carry
    // the department; the server fills stream from it so both stay consistent.
    stream: { type: String, enum: DEPARTMENT_STREAMS, default: null },
    departmentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Department', default: null },
    // The academic year of the award (one complete year = two semesters).
    academicYear: { type: String, trim: true, maxlength: 20, default: '' },
    semester: { type: String, enum: TOPPER_SEMESTERS, default: 'Full Year' },
    rank: { type: String, trim: true, maxlength: 240, default: '' },
    marks: { type: String, trim: true, maxlength: 40, default: '' },
    year: { type: String, trim: true, maxlength: 20, default: '' },
    award: { type: String, trim: true, maxlength: 240, default: '' },
    imageUrl: {
      type: String,
      trim: true,
      validate: { validator: (v) => !v || SAFE_URL.test(v), message: 'Links must start with https:// or /' },
    },
    displayOrder: { type: Number, default: 0 },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true },
);

topperSchema.index({ isActive: 1, departmentId: 1, stream: 1, displayOrder: 1, year: -1, name: 1 });

export default mongoose.model('Topper', topperSchema);
