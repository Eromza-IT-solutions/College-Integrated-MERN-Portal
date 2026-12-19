import mongoose from 'mongoose';
import { INSTALLMENT_REQUEST_STATUS, INSTALLMENT_REQUEST_STATUS_VALUES, INSTALLMENT_RULES } from '../utils/constants.js';

const { Schema } = mongoose;

// An applicant's message to the Admission Admin asking to pay the admission fee in installments.
// Approving it writes the plan on the application (Application.installmentPlan); this record keeps who asked and decided.
const installmentRequestSchema = new Schema(
  {
    applicationId: { type: Schema.Types.ObjectId, ref: 'Application', required: true },
    applicantUserId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    installments: { type: Number, required: true, min: INSTALLMENT_RULES.min, max: INSTALLMENT_RULES.max },
    feeAmountPaise: { type: Number, required: true, min: 1 }, // the admission fee when the request was made
    subject: { type: String, required: true, trim: true, maxlength: 150 },
    message: { type: String, required: true, trim: true, maxlength: 2000 },
    status: { type: String, enum: INSTALLMENT_REQUEST_STATUS_VALUES, default: INSTALLMENT_REQUEST_STATUS.REQUESTED },
    decidedByUserId: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    decidedAt: Date,
    decisionNote: { type: String, trim: true, maxlength: 500 },
  },
  { timestamps: true }
);

// Only one request of an application can be waiting for a decision.
installmentRequestSchema.index(
  { applicationId: 1, status: 1 },
  { unique: true, name: 'one_open_installment_request', partialFilterExpression: { status: INSTALLMENT_REQUEST_STATUS.REQUESTED } }
);
installmentRequestSchema.index({ status: 1, createdAt: -1 }, { name: 'installment_request_status_created' });

export default mongoose.model('InstallmentRequest', installmentRequestSchema);
