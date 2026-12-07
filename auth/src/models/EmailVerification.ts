import { Schema, model } from "mongoose";

const emailVerificationSchema = new Schema({
  userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
  // We store only the hash of the token, never the token itself
  tokenHash: { type: String, required: true, unique: true },
  expiresAt: { type: Date, required: true },
});

// TTL index: MongoDB deletes the document automatically when expiresAt has passed
emailVerificationSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const EmailVerification = model("EmailVerification", emailVerificationSchema, "emailVerifications");
