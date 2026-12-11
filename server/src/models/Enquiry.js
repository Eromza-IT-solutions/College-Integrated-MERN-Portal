import mongoose from 'mongoose';
import { ENQUIRY_STATUS, ENQUIRY_STATUS_VALUES, ENQUIRY_ROUTING_VALUES, STAFF_SECTION } from '../utils/constants.js';

const { Schema } = mongoose;

// Internal note written by the HOD or an admin while handling the enquiry. Never shown to the visitor.
const noteSchema = new Schema(
  {
    text: { type: String, required: true, trim: true, maxlength: 2000 },
    byUserId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    byName: { type: String, trim: true, maxlength: 160, default: '' },
    at: { type: Date, default: Date.now },
  },
  { _id: true }
);

// A message sent from the public "Contact / Enquiry" form.
const enquirySchema = new Schema(
  {
    // Shown to the visitor after submitting, e.g. "ENQ-2026-000001". Older rows may not have one.
    referenceNumber: { type: String, trim: true, unique: true, sparse: true },
    name: { type: String, required: true, trim: true, maxlength: 120 },
    email: { type: String, required: true, trim: true, lowercase: true, maxlength: 200 },
    phone: { type: String, trim: true, maxlength: 20, default: '' },
    subject: { type: String, trim: true, maxlength: 200, default: '' },
    message: { type: String, required: true, trim: true, maxlength: 3000 },

    // What the visitor chose. Resolved on the server (never trusted from the browser). Both are null for "Other".
    departmentId: { type: Schema.Types.ObjectId, ref: 'Department', default: null, index: true },
    programId: { type: Schema.Types.ObjectId, ref: 'Program', default: null },
    // UG / PG of the chosen programme; null when no programme was chosen (a department-wide enquiry).
    section: { type: String, enum: [STAFF_SECTION.UG, STAFF_SECTION.PG, null], default: null },
    // Names at the time of submitting, so the enquiry still reads correctly if a programme is renamed later.
    departmentName: { type: String, trim: true, maxlength: 160, default: '' },
    programName: { type: String, trim: true, maxlength: 200, default: '' },

    // Who was notified: the department HOD(s) or the fallback admins. Internal only.
    routing: { type: String, enum: ENQUIRY_ROUTING_VALUES, default: null },
    notifiedUserIds: [{ type: Schema.Types.ObjectId, ref: 'User' }],

    status: { type: String, enum: ENQUIRY_STATUS_VALUES, default: ENQUIRY_STATUS.NEW, index: true },
    handledByUserId: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    notes: { type: [noteSchema], default: [] },
  },
  { timestamps: true }
);

enquirySchema.index({ createdAt: -1 });
enquirySchema.index({ email: 1, createdAt: -1 }); // duplicate-submission check

export default mongoose.model('Enquiry', enquirySchema);
