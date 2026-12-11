import { Schema, model } from "mongoose";

// A registration that is waiting for the email link ("pending registration").
// The User account is created only when the link is opened, so nobody can
// take over an address they do not own. The record deletes itself after expiresAt.
const emailVerificationSchema = new Schema({
  email: { type: String, required: true, lowercase: true, trim: true, index: true },
  passwordHash: { type: String, required: true },
  tokenHash: { type: String, required: true, unique: true },
  expiresAt: { type: Date, required: true },
});

emailVerificationSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const EmailVerification = model("EmailVerification", emailVerificationSchema, "emailVerifications");
