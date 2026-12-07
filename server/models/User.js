import mongoose from 'mongoose';
import { toJSONOptions } from './toJSON.js';

export const ROLES = ['user', 'admin'];

// A plausible email: something@something.tld without spaces. The real check is
// whether the person can log in with it; this only rejects obvious mistakes.
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const userSchema = new mongoose.Schema(
  {
    email: {
      type: String,
      required: [true, 'email is required'],
      trim: true,
      lowercase: true, // stored in lower case, so the unique index is case-insensitive in practice
      maxLength: [254, 'email must be at most 254 characters'],
      match: [EMAIL_PATTERN, 'email must be a valid email address'],
    },
    // Only the bcrypt hash is stored; there is no password field anywhere.
    // select: false leaves it out of every query unless a query asks for it with
    // .select('+passwordHash') (only the login route and requireAuth's checks do).
    passwordHash: {
      type: String,
      required: true,
      select: false,
    },
    role: {
      type: String,
      enum: { values: ROLES, message: 'role must be user or admin' },
      default: 'user',
    },
  },
  { timestamps: true, toJSON: toJSONOptions },
);

userSchema.index({ email: 1 }, { unique: true });

export default mongoose.model('User', userSchema);
