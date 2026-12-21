import mongoose from 'mongoose';
import { EXAM_STATUS, EXAM_STATUS_VALUES } from '../utils/constants.js';

const timePattern = /^([01]\d|2[0-3]):[0-5]\d$/;
const scheduleItemSchema = new mongoose.Schema(
  {
    subjectId: { type: mongoose.Schema.Types.ObjectId, ref: 'Subject', required: true },
    date: { type: Date, required: true },
    startTime: { type: String, required: true, match: [timePattern, 'Start time must be HH:mm'] },
    endTime: { type: String, required: true, match: [timePattern, 'End time must be HH:mm'] },
    room: { type: String, trim: true },
  },
  { _id: false }
);

// One exam session for one class and semester, for example "End Semester Exam, Nov 2026".
// Students can fill the exam form only while the exam is "open" and today is inside the form dates.
const examSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    academicYearId: { type: mongoose.Schema.Types.ObjectId, ref: 'AcademicYear', required: true },
    programId: { type: mongoose.Schema.Types.ObjectId, ref: 'Program', required: true },
    semester: { type: Number, required: true, min: 1, max: 12, validate: { validator: Number.isInteger, message: 'Semester must be a whole number' } },
    formOpensAt: { type: Date, required: true },
    formClosesAt: { type: Date, required: true },
    // The examination period (first and last day of papers), set by the Examination Admin on the Exam Timetable page.
    // Optional; once set, every paper of the timetable must fall inside it.
    examStartsAt: { type: Date, default: null },
    examEndsAt: { type: Date, default: null },
    // A backlog exam (made on the Backlog Management page): its papers are subjects of this semester that students of
    // the program still have to clear. Only those students see it, whatever semester they are in now.
    isBacklog: { type: Boolean, default: false },
    status: { type: String, enum: EXAM_STATUS_VALUES, default: EXAM_STATUS.DRAFT, index: true },
    schedule: { type: [scheduleItemSchema], default: [] },
    // What the students of this class were already told (bell + email), so each notice goes out once.
    // Set only by the server (services/examNotices.js), never from a request body.
    studentNotices: {
      announcedAt: { type: Date, default: null }, // first "Exam form open" notice (the reminder job skips exams without it)
      openingSentFor: { type: Date, default: null }, // the formOpensAt students were told "the form is open now" for
      closingSentFor: { type: Date, default: null }, // the formClosesAt students were reminded "last date soon" for
    },
  },
  { timestamps: true }
);

examSchema.index({ academicYearId: 1, programId: 1, semester: 1, name: 1 }, { unique: true });

examSchema.pre('validate', function checkDates() {
  if (this.formOpensAt && this.formClosesAt && this.formClosesAt <= this.formOpensAt) {
    this.invalidate('formClosesAt', 'The form must close after it opens');
  }

  // The exam period is compared by calendar day: dates are stored as the day's midnight UTC (from "YYYY-MM-DD").
  const day = (value) => (value ? new Date(value).toISOString().slice(0, 10) : null);
  const starts = day(this.examStartsAt);
  const ends = day(this.examEndsAt);
  if (starts && ends && ends < starts) this.invalidate('examEndsAt', 'The exam end date cannot be before the start date');
  if ((starts || ends) && !(starts && ends)) this.invalidate('examEndsAt', 'Give both the exam start date and the end date');

  const seen = new Set();
  for (const item of this.schedule || []) {
    const paperDay = day(item.date);
    if (paperDay && starts && ends && (paperDay < starts || paperDay > ends)) {
      this.invalidate('schedule', `Every paper must be between the exam start date (${starts}) and end date (${ends}); a paper is on ${paperDay}`);
    }
    if (item.startTime && item.endTime && item.endTime <= item.startTime) {
      this.invalidate('schedule', 'Each paper must end after it starts');
    }
    const key = String(item.subjectId);
    if (seen.has(key)) this.invalidate('schedule', 'A subject can appear only once in the schedule');
    seen.add(key);
  }
});

/** True when students may fill or submit the form right now. */
examSchema.methods.isOpen = function isOpen(now = new Date()) {
  return this.status === EXAM_STATUS.OPEN && now >= this.formOpensAt && now <= this.formClosesAt;
};

export default mongoose.model('Exam', examSchema);
