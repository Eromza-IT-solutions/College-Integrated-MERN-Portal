import mongoose from 'mongoose';

const { Schema } = mongoose;

// Homework a teacher sets for one class (subject + programme + semester + division).
const submissionSchema = new Schema(
  {
    studentId: { type: Schema.Types.ObjectId, ref: 'Student', required: true },
    submittedAt: { type: Date, default: Date.now }, // null: marked by the teacher without an online submission
    marks: { type: Number, min: 0, default: null },
    gradedAt: { type: Date, default: null },
  },
  { _id: false }
);

const assignmentSchema = new Schema(
  {
    teacherUserId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    departmentId: { type: Schema.Types.ObjectId, ref: 'Department', required: true, index: true },
    subjectId: { type: Schema.Types.ObjectId, ref: 'Subject', required: true },
    programId: { type: Schema.Types.ObjectId, ref: 'Program', required: true },
    academicYearId: { type: Schema.Types.ObjectId, ref: 'AcademicYear', required: true },
    semester: { type: Number, required: true, min: 1, max: 12 },
    division: { type: String, required: true, trim: true, uppercase: true, maxlength: 3 },
    title: { type: String, required: true, trim: true, maxlength: 200 },
    instructions: { type: String, trim: true, maxlength: 2000, default: '' },
    dueDate: { type: String, required: true, match: [/^\d{4}-\d{2}-\d{2}$/, 'Date must look like 2026-11-16'] },
    maxMarks: { type: Number, required: true, min: 1, max: 1000 },
    submissions: { type: [submissionSchema], default: [] },
  },
  { timestamps: true }
);

assignmentSchema.index({ programId: 1, semester: 1, division: 1, subjectId: 1 });

export default mongoose.model('Assignment', assignmentSchema);
