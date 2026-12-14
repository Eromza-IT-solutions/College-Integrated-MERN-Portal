import mongoose from 'mongoose';
import { DEPARTMENT_STREAMS } from '../utils/constants.js';

// Mirrors the URL rule used by WebsiteContent: https, or a path on our own site.
const SAFE_URL = /^(https:\/\/[^\s]+|\/(?!\/)[^\s]*)$/;
const safeUrl = {
  type: String,
  trim: true,
  validate: { validator: (v) => !v || SAFE_URL.test(v), message: 'Links must start with https:// or /' },
};

const contactSchema = new mongoose.Schema(
  {
    email: { type: String, trim: true, maxlength: 254, default: '' },
    phone: { type: String, trim: true, maxlength: 30, default: '' },
    location: { type: String, trim: true, maxlength: 200, default: '' },
  },
  { _id: false },
);

const statSchema = new mongoose.Schema(
  { label: { type: String, required: true, trim: true, maxlength: 120 } },
  { _id: false },
);

// The Head of Department as shown on the public profile. The portal link is
// `hodUserId`; this editorial copy is what the public page displays.
const hodSchema = new mongoose.Schema(
  {
    name: { type: String, trim: true, maxlength: 160, default: '' },
    education: { type: String, trim: true, maxlength: 200, default: '' },
    experience: { type: String, trim: true, maxlength: 120, default: '' },
    email: { type: String, trim: true, maxlength: 254, default: '' },
    phone: { type: String, trim: true, maxlength: 30, default: '' },
    imageUrl: safeUrl,
  },
  { _id: false },
);

// A student achievement shown in the department's "Hall of Fame".
const achievementSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 160 },
    cls: { type: String, trim: true, maxlength: 120, default: '' }, // class / programme
    text: { type: String, trim: true, maxlength: 1000, default: '' }, // award / rank text
    imageUrl: safeUrl,
  },
  { _id: false },
);

// An academic department that is also the single source of truth for the public
// department pages (Arts / Commerce / Science). The profile fields below are the
// editorial content the old hard-coded pages carried.
const departmentSchema = new mongoose.Schema(
  {
    code: { type: String, required: true, unique: true, uppercase: true, trim: true },
    name: { type: String, required: true, trim: true, maxlength: 160 },
    // Which public department page (Arts / Commerce / Science) lists it. Optional so
    // existing departments keep working; a new one should set it to appear publicly.
    stream: { type: String, enum: DEPARTMENT_STREAMS, default: null },
    // The department's HOD (proposed default: one HOD per department, stored here).
    hodUserId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    // Deactivate, never delete: other records point to departments.
    isActive: { type: Boolean, required: true, default: true },

    // ---- public profile ----
    // Kept on the department so the public page no longer needs a hard-coded copy.
    tagline: { type: String, trim: true, maxlength: 300, default: '' },
    summary: { type: String, trim: true, maxlength: 2000, default: '' },
    description: { type: String, trim: true, maxlength: 20000, default: '' },
    imageUrl: safeUrl, // hero / cover image
    profileImageUrl: safeUrl, // small profile picture
    location: { type: String, trim: true, maxlength: 200, default: '' },
    contact: { type: contactSchema, default: () => ({}) },
    hod: { type: hodSchema, default: () => ({}) },
    stats: { type: [statSchema], default: [] },
    achievements: { type: [achievementSchema], default: [] },
    displayOrder: { type: Number, default: 0 },
    // The numeric id the old public pages used (101, 201, 301 ...), kept so old
    // links keep working after the move to the database.
    legacyId: { type: String, trim: true, default: null, index: true },
  },
  { timestamps: true },
);

departmentSchema.index({ stream: 1, isActive: 1, displayOrder: 1, name: 1 });

export default mongoose.model('Department', departmentSchema);
