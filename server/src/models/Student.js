import mongoose from 'mongoose';
import AppError from '../utils/AppError.js';
import { firstSemesterOf } from '../utils/academic.js';
import { decryptField } from '../utils/fieldCrypto.js';
import { STUDENT_STATUS, STUDENT_STATUS_VALUES, ROLES, APPLICATION_STATUS, ENROLLMENT_STATUS } from '../utils/constants.js';

const { Schema } = mongoose;

// An admitted student. Created when the admission is complete (fee paid and hard copy received).
// Personal details stay in the application (applicationId); this record holds what the college keeps going forward.
const studentSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
    applicationId: { type: Schema.Types.ObjectId, ref: 'Application', required: true, unique: true },
    programId: { type: Schema.Types.ObjectId, ref: 'Program', required: true, index: true },
    admissionYearId: { type: Schema.Types.ObjectId, ref: 'AcademicYear', required: true },
    enrollmentNumber: { type: String, required: true, trim: true, unique: true },
    // Roll number in the class (program + year of study) for the admission year, in the order admissions were
    // confirmed: "<program code>-<FY|SY|TY>-<001>", e.g. BDPCCA-FY-001. Given by the system (see nextRollNumber).
    rollNumber: { type: String, trim: true, default: undefined },
    yearOfStudy: { type: Number, default: 1, min: 1, max: 10 }, // year of the program the student joined (1 = F.Y.)
    currentSemester: { type: Number, required: true, default: 1, min: 1, max: 12 },
    // The class division (like A or B) used by the timetable and attendance. Everyone starts in division A.
    division: { type: String, trim: true, uppercase: true, default: 'A', maxlength: 3 },
    // The group choices made at admission (kept as text, like the form).
    groups: { mainGroup: String, majorGroup: String, minorGroup: String },
    status: { type: String, enum: STUDENT_STATUS_VALUES, default: STUDENT_STATUS.ACTIVE, index: true },
    admittedAt: { type: Date, default: Date.now },
    // Student self-service (Examinations section): Academic Bank of Credits ID and a private passport photo.
    abcId: { type: String, trim: true, match: [/^\d{12}$/, 'ABC ID must be 12 digits'], default: undefined },
    photoKey: { type: String, default: undefined, select: false }, // storage key of the passport photo (GridFS "studentFiles", see utils/fileStore.js)
  },
  { timestamps: true }
);

// A roll number is used once per admission year (it already names the class).
studentSchema.index(
  { admissionYearId: 1, rollNumber: 1 },
  { unique: true, partialFilterExpression: { rollNumber: { $type: 'string' } }, name: 'roll_number_per_year' }
);

const YEAR_CODES = { 1: 'FY', 2: 'SY', 3: 'TY' };
const yearCodeOf = (yearOfStudy) => YEAR_CODES[yearOfStudy] || `Y${yearOfStudy}`;

/**
 * The next roll number of a class: one running count per academic year, program and year of study, taken in one
 * atomic step (Counter), so two admissions confirmed at the same moment never get the same number.
 *   await Student.nextRollNumber({ yearLabel: '2026-27', program, yearOfStudy: 1 }) -> "BDPCCA-FY-001"
 */
studentSchema.statics.nextRollNumber = async function nextRollNumber({ yearLabel, program, yearOfStudy }, { session } = {}) {
  const Counter = this.db.model('Counter');
  const seq = await Counter.next(`roll:${yearLabel}:${program._id}:${yearOfStudy}`, { session });
  return `${program.code}-${yearCodeOf(yearOfStudy)}-${String(seq).padStart(3, '0')}`;
};

/**
 * Turn an admitted application into a student:
 *  - the applicant's account becomes a student account and gets the mobile number and Aadhaar for sign-in,
 *  - a student record with an enrollment number, a roll number in its class and its first semester is created,
 *  - semester-1 subjects that match the admission choices are enrolled; names that match no Subject are returned in `unmatched`.
 * Pass { session } to run inside a transaction.
 */
studentSchema.statics.createFromApplication = async function createFromApplication(applicationId, { session } = {}) {
  const db = this.db;
  const Application = db.model('Application');
  const User = db.model('User');
  const Subject = db.model('Subject');
  const Enrollment = db.model('Enrollment');
  const Counter = db.model('Counter');
  const AcademicYear = db.model('AcademicYear');
  const s = session || null;

  const application = await Application.findById(applicationId).select('+aadhaarHash +aadhaarNumber').session(s);
  if (!application) throw new AppError('Application not found', 404);
  if (application.status !== APPLICATION_STATUS.ADMITTED) throw new AppError('Only an admitted application (fee paid and hard copy received) can become a student', 409);
  if (await this.findOne({ applicationId }).session(s)) throw new AppError('This application already has a student record', 409);

  const user = await User.findById(application.applicantUserId).session(s);
  if (!user) throw new AppError('The applicant account was not found', 404);
  const year = await AcademicYear.findById(application.academicYearId).session(s);
  if (!year) throw new AppError('Academic year not found', 404);

  const program = await db.model('Program').findById(application.programId).select('code').session(s);
  if (!program) throw new AppError('Program not found', 404);

  const seq = await Counter.next(`enrollment:${year.label}`, { session });
  const enrollmentNumber = Counter.format({ prefix: 'ENR', yearLabel: year.label, seq });
  const rollNumber = await this.nextRollNumber({ yearLabel: year.label, program, yearOfStudy: application.yearOfStudy || 1 }, { session });

  user.role = ROLES.STUDENT;
  if (application.student && application.student.mobile) user.mobile = application.student.mobile;
  if (application.aadhaarHash) {
    user.aadhaarHash = application.aadhaarHash;
    user.aadhaarLast4 = application.aadhaarLast4;
  } else if (application.aadhaarNumber) {
    // Applications saved before the hash change kept the number encrypted; convert it now.
    user.setAadhaar(decryptField(application.aadhaarNumber));
  }
  await user.save({ session });

  const sub = application.subjects || {};
  const [student] = await this.create(
    [{
      userId: user._id,
      applicationId: application._id,
      programId: application.programId,
      admissionYearId: application.academicYearId,
      enrollmentNumber,
      rollNumber,
      currentSemester: firstSemesterOf(application.yearOfStudy || 1),
      yearOfStudy: application.yearOfStudy || 1,
      groups: { mainGroup: sub.mainGroup, majorGroup: sub.majorGroup, minorGroup: sub.minorGroup },
    }],
    { session }
  );

  // Enrol the subjects picked on the admission form. They are picks from the Subject list, so they match by id.
  const nep = (sub.nep && (sub.nep.toObject ? sub.nep.toObject() : sub.nep)) || {};
  const pickedIds = [...new Set(Object.values(nep).flat().map(String))];
  const semester = firstSemesterOf(application.yearOfStudy || 1);
  const available = pickedIds.length ? await Subject.find({ _id: { $in: pickedIds }, programId: application.programId, semester, isActive: true }).session(s) : [];
  const matched = available;
  const unmatched = pickedIds.filter((id) => !available.some((x) => String(x._id) === id)); // deactivated or moved since the pick
  if (matched.length) {
    await Enrollment.insertMany(
      matched.map((x) => ({ studentId: student._id, subjectId: x._id, semester, academicYearId: application.academicYearId, status: ENROLLMENT_STATUS.ENROLLED })),
      { session }
    );
  }
  return { student, enrolled: matched.length, unmatched };
};

export default mongoose.model('Student', studentSchema);
