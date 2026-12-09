import { Schema, model } from "mongoose";

const stepProgressSchema = new Schema(
  {
    pvogId: { type: String, required: true },
    status: {
      type: String,
      enum: ["in_progress", "completed"],
      required: true,
    },
    updatedAt: { type: Date, required: true, default: Date.now },
  },
  { _id: false },
);

const userProgressSchema = new Schema(
  {
    ownerId: { type: String, required: true, unique: true },
    ownerType: { type: String, enum: ["guest", "user"], required: true },
    completedSteps: { type: [String], default: [] },
    inProgressSteps: { type: [String], default: [] },
    steps: { type: [stepProgressSchema], default: [] },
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
