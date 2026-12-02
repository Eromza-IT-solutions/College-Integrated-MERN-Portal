import mongoose from 'mongoose';
import { ENQUIRY_STATUS, ENQUIRY_STATUS_VALUES } from '../utils/constants.js';

const { Schema } = mongoose;

// A message sent from the public "Contact us" form.
const enquirySchema = new Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 120 },
    email: { type: String, required: true, trim: true, lowercase: true, maxlength: 200 },
    phone: { type: String, trim: true, maxlength: 20, default: '' },
    subject: { type: String, trim: true, maxlength: 200, default: '' },
    message: { type: String, required: true, trim: true, maxlength: 3000 },
    status: { type: String, enum: ENQUIRY_STATUS_VALUES, default: ENQUIRY_STATUS.NEW, index: true },
    handledByUserId: { type: Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true }
);

enquirySchema.index({ createdAt: -1 });

export default mongoose.model('Enquiry', enquirySchema);
