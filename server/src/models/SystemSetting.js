import mongoose from 'mongoose';

const { Schema } = mongoose;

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
    updatedByUserId: { type: Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true }
);

export default mongoose.model('SystemSetting', systemSettingSchema);
