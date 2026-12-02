import mongoose from 'mongoose';
import { FACULTY_ATTENDANCE_STATUS, FACULTY_ATTENDANCE_STATUS_VALUES } from '../utils/constants.js';

const { Schema } = mongoose;

// Monthly attendance of one teacher, kept by the HOD of the department.
const facultyAttendanceSchema = new Schema(
  {
    teacherUserId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    departmentId: { type: Schema.Types.ObjectId, ref: 'Department', required: true, index: true },
    month: { type: String, required: true, match: [/^\d{4}-(0[1-9]|1[0-2])$/, 'Month must look like 2026-11'] },
    workingDays: { type: Number, required: true, min: 1, max: 31 },
    daysPresent: { type: Number, required: true, min: 0, max: 31 },
    status: { type: String, enum: FACULTY_ATTENDANCE_STATUS_VALUES, default: FACULTY_ATTENDANCE_STATUS.DRAFT },
    recordedByUserId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true }
);

facultyAttendanceSchema.pre('validate', function checkDays() {
  if (this.daysPresent > this.workingDays) this.invalidate('daysPresent', 'Days present cannot be more than working days');
});
facultyAttendanceSchema.index({ teacherUserId: 1, month: 1 }, { unique: true });

export default mongoose.model('FacultyAttendance', facultyAttendanceSchema);
