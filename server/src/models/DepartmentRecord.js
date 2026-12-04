import mongoose from 'mongoose';
import { DEPARTMENT_RECORD_KIND_VALUES, DEPARTMENT_RECORD_STATUS, DEPARTMENT_RECORD_STATUS_VALUES } from '../utils/constants.js';

const { Schema } = mongoose;

// Records a HOD keeps for the department: facilities (labs, rooms) and activity reports (seminars, workshops ...).
const departmentRecordSchema = new Schema(
  {
    departmentId: { type: Schema.Types.ObjectId, ref: 'Department', required: true, index: true },
    kind: { type: String, required: true, enum: DEPARTMENT_RECORD_KIND_VALUES, index: true },
    name: { type: String, required: true, trim: true, maxlength: 200 },
    category: { type: String, required: true, trim: true, maxlength: 60 },
    location: { type: String, trim: true, maxlength: 120, default: '' },
    period: { type: String, trim: true, maxlength: 120, default: '' },
    preparedBy: { type: String, trim: true, maxlength: 120, default: '' },
    recordDate: { type: String, required: true, match: [/^\d{4}-\d{2}-\d{2}$/, 'Date must look like 2026-11-16'] },
    status: { type: String, enum: DEPARTMENT_RECORD_STATUS_VALUES, default: DEPARTMENT_RECORD_STATUS.DRAFT },
    createdByUserId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    updatedByUserId: { type: Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true }
);

departmentRecordSchema.index({ departmentId: 1, kind: 1, recordDate: -1 });

export default mongoose.model('DepartmentRecord', departmentRecordSchema);
