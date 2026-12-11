import mongoose from 'mongoose';

const { Schema } = mongoose;

// Contact details shown on the public website. Used as defaults so an existing
// settings document keeps working after these fields were added.
export const WEBSITE_SETTING_DEFAULTS = {
  ignouContactName: 'Dr Ibrahim Jahagirdar',
  ignouContactPhone: '9209194303',
  admissionHours: '10:00 AM to 05:00 PM',
  whatsappNumber: '919209194303',
  collegeAddress: 'Abeda Inamdar College, 2390-B, K.B. Hidayatullah Road, Azam Campus, Camp, Pune 411001, Maharashtra, India.',
};

// Portal-wide settings edited by the Super Admin. There is exactly one document (key "system").
const systemSettingSchema = new Schema(
  {
    key: { type: String, required: true, unique: true, default: 'system' },
    general: {
      collegeName: { type: String, trim: true, maxlength: 200, default: 'Abeda Inamdar Senior College' },
      academicYear: { type: String, trim: true, maxlength: 20, default: '' },
      defaultRole: { type: String, trim: true, maxlength: 40, default: 'student' },
    },
    security: {
      twoFactor: { type: Boolean, default: false },
      sessionTimeoutMinutes: { type: Number, enum: [15, 30, 60, 120], default: 30 },
      minPasswordLength: { type: Number, enum: [8, 10, 12], default: 8 },
      lockout: { type: Boolean, default: true },
    },
    notifications: {
      email: { type: Boolean, default: true },
      sms: { type: Boolean, default: false },
      admissions: { type: Boolean, default: true },
      reports: { type: Boolean, default: false },
    },
    backup: {
      autoBackup: { type: Boolean, default: true },
      frequency: { type: String, enum: ['daily', 'weekly', 'monthly'], default: 'daily' },
    },
    // Public contact details, shown on the contact page. Kept with the other settings so
    // they can be edited without a code change.
    website: {
      ignouContactName: { type: String, trim: true, maxlength: 160, default: WEBSITE_SETTING_DEFAULTS.ignouContactName },
      ignouContactPhone: { type: String, trim: true, maxlength: 30, default: WEBSITE_SETTING_DEFAULTS.ignouContactPhone },
      admissionHours: { type: String, trim: true, maxlength: 80, default: WEBSITE_SETTING_DEFAULTS.admissionHours },
      whatsappNumber: { type: String, trim: true, maxlength: 20, default: WEBSITE_SETTING_DEFAULTS.whatsappNumber },
      collegeAddress: { type: String, trim: true, maxlength: 400, default: WEBSITE_SETTING_DEFAULTS.collegeAddress },
    },
    updatedByUserId: { type: Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true }
);

export default mongoose.model('SystemSetting', systemSettingSchema);
