import mongoose from 'mongoose';
import { TEACHING_RULES } from '../utils/constants.js';

const { Schema } = mongoose;

// The HOD's decision of who teaches what: this teacher takes this subject for this class division in this academic year.
// It is made on the Subject Allocation screen, before the timetable: a lecture can be given only to a teacher who has
// the subject allocated (see modules/academics/allocations.service.js). Two teachers may share a subject.
const subjectAllocationSchema = new Schema(
  {
    academicYearId: { type: Schema.Types.ObjectId, ref: 'AcademicYear', required: true },
    programId: { type: Schema.Types.ObjectId, ref: 'Program', required: true },
    departmentId: { type: Schema.Types.ObjectId, ref: 'Department', required: true, index: true }, // the class's department
    semester: { type: Number, required: true, min: 1, max: 12 },
    division: { type: String, required: true, trim: true, uppercase: true, maxlength: TEACHING_RULES.maxDivisionLength, default: 'A' },
    subjectId: { type: Schema.Types.ObjectId, ref: 'Subject', required: true },
    teacherUserId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    allocatedByUserId: { type: Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true }
);

subjectAllocationSchema.index({ academicYearId: 1, programId: 1, semester: 1, division: 1, subjectId: 1, teacherUserId: 1 }, { unique: true });

export default mongoose.model('SubjectAllocation', subjectAllocationSchema);
