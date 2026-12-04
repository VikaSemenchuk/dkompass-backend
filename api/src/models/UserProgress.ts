import { Schema, model } from "mongoose";

const userProgressSchema = new Schema(
  {
    ownerId: { type: String, required: true, unique: true },
    ownerType: { type: String, enum: ["guest", "user"], required: true },
    completedSteps: { type: [String], default: [] },
    lastSituationKey: { type: String, default: null },
    lastCategoryKey: { type: String, default: null },
  },
  { timestamps: true },
);

export const UserProgress = model(
  "UserProgress",
  userProgressSchema,
  "userprogress",
);
