import { Schema, model } from "mongoose";

const chatMessageSchema = new Schema(
  {
    role: { type: String, enum: ["user", "assistant"], required: true },
    content: { type: String, required: true },
    createdAt: { type: Date, default: Date.now },
  },
  { _id: false },
);

// One chat per user per service. MongoDB deletes the document automatically
// 30 days after the last message (TTL index on updatedAt).
const chatSessionSchema = new Schema({
  ownerId: { type: String, required: true },
  serviceId: { type: Schema.Types.ObjectId, ref: "Service", required: true },
  messages: { type: [chatMessageSchema], default: [] },
  updatedAt: { type: Date, default: Date.now, expires: 60 * 60 * 24 * 30 },
});

chatSessionSchema.index({ ownerId: 1, serviceId: 1 }, { unique: true });

export const ChatSession = model("ChatSession", chatSessionSchema, "chatsessions");
