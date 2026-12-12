import mongoose from 'mongoose';
import { STAFF_SECTION } from '../utils/constants.js';

const { Schema } = mongoose;

/** Lower-case course name without punctuation, used to stop the same course being added twice in a tab. */
export const courseKeyOf = (name) => String(name || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

// One row of the public "Course Name / In-charge / Contact" table on the Contact page. Edited by the Website Admin.
// The in-charge listed here is who visitors may phone; it is NOT who receives form enquiries (that is the HOD).
const enquiryContactSchema = new Schema(
  {
    courseName: { type: String, required: true, trim: true, maxlength: 160 },
    courseKey: { type: String, required: true },
    // Which tab of the table: Undergraduate (UG) or Post Graduate (PG). Taken from the programme when one is linked.
    section: { type: String, enum: [STAFF_SECTION.UG, STAFF_SECTION.PG], required: true },
    // Optional link to the academic programme / department (no programme data is copied here).
    programId: { type: Schema.Types.ObjectId, ref: 'Program', default: null },
    departmentId: { type: Schema.Types.ObjectId, ref: 'Department', default: null },
    // One or more people and numbers, shown in the order entered.
    inCharges: { type: [{ type: String, trim: true, maxlength: 120 }], default: [] },
    contacts: { type: [{ type: String, trim: true, maxlength: 15 }], default: [] },
    displayOrder: { type: Number, default: 0, min: 0, max: 9999 },
    isActive: { type: Boolean, default: true, index: true },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    updatedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true, collection: 'enquirycontacts' }
);

enquiryContactSchema.index({ section: 1, courseKey: 1 }, { unique: true });
enquiryContactSchema.index({ isActive: 1, section: 1, displayOrder: 1 });

enquiryContactSchema.pre('validate', function setKey() {
  this.courseKey = courseKeyOf(this.courseName);
});

export default mongoose.model('EnquiryContact', enquiryContactSchema);
