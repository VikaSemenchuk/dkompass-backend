import { Schema, model } from "mongoose";

// A password reset link that was sent by email. Only the hash of the token is
// stored. The record deletes itself after expiresAt.
const passwordResetSchema = new Schema({
  userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
  tokenHash: { type: String, required: true, unique: true },
  expiresAt: { type: Date, required: true },
});

passwordResetSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const PasswordReset = model("PasswordReset", passwordResetSchema, "passwordResets");
