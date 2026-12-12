import mongoose from 'mongoose';
import { PROGRAM_LEVELS, PROGRAM_FACULTIES, PROGRAM_YEARS, YEAR_LABELS } from '../utils/constants.js';

// One admission in-charge shown on the public contact page. The same programme can
// have several people, and a phone may be listed without a name.
const admissionContactSchema = new mongoose.Schema(
  {
    name: { type: String, trim: true, maxlength: 160, default: '' },
    phone: { type: String, trim: true, maxlength: 30, default: '' },
  },
  { _id: false },
);

// A program the college offers, for example "B.A. English" (code BDPAEN) or "M.Sc. Computer Science" (code MDPSCS).
// The catalog comes from the college list "Programs offered under autonomy (NEP)": 59 programs.
// A student studies a program for several years (F.Y., S.Y., T.Y. ...); the year of study is kept on the application, student and fee.
// The portal's read-only "Section" and "Class" fields come from this record, so they are not copied onto each application.
const programSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 160, unique: true },
    code: { type: String, required: true, trim: true, uppercase: true, maxlength: 20, unique: true },
    departmentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Department', required: true, index: true },
    faculty: { type: String, enum: PROGRAM_FACULTIES },
    level: { type: String, required: true, enum: PROGRAM_LEVELS },
    // Number of years of study. Starts from the level (PROGRAM_YEARS) when not given.
    durationYears: { type: Number, min: 1, max: 10, validate: { validator: Number.isInteger, message: 'Duration must be a whole number of years' } },
    isActive: { type: Boolean, default: true },

    // ---- public profile ----
    // What the public programme list and department pages show. Short free text,
    // so the page no longer has to keep a hard-coded copy of the course list.
    note: { type: String, trim: true, maxlength: 500, default: '' },
    description: { type: String, trim: true, maxlength: 5000, default: '' },
    specialisation: { type: String, trim: true, maxlength: 160, default: '' },
    displayDuration: { type: String, trim: true, maxlength: 60, default: '' },
    displayOrder: { type: Number, default: 0 },
    // Who answers admission questions for this programme (the public contact page).
    admissionContacts: { type: [admissionContactSchema], default: [] },
  },
  { timestamps: true },
);

programSchema.pre('validate', function setDuration() {
  if (this.durationYears == null && this.level) this.durationYears = PROGRAM_YEARS[this.level];
});

programSchema.index({ level: 1, faculty: 1 });
programSchema.index({ departmentId: 1, isActive: 1, displayOrder: 1, name: 1 });

/** The college's name for a year of study: "F.Y." for the first year of a degree, "I" for the first year of a master's. */
programSchema.methods.yearLabel = function yearLabel(yearOfStudy) {
  const labels = YEAR_LABELS[this.level];
  return labels && labels[yearOfStudy - 1] ? labels[yearOfStudy - 1] : String(yearOfStudy);
};

/** Is this a valid year of study for the program? */
programSchema.methods.hasYear = function hasYear(yearOfStudy) {
  return Number.isInteger(yearOfStudy) && yearOfStudy >= 1 && yearOfStudy <= this.durationYears;
};

export default mongoose.model('Program', programSchema);
