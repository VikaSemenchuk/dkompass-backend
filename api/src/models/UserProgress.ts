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
    // Set when the service was taken into work from a ready-made scenario (flow):
    // which flow, and which step of the user's route it is.
    flowKey: { type: String, default: undefined },
    flowOrder: { type: Number, default: undefined },
    flowTotal: { type: Number, default: undefined },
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
    // Documents the user ticked, as "<pvogId>:<number of the document>".
    checkedDocuments: { type: [String], default: [] },
    // Situational documents the user confirmed apply to them ("<pvogId>:<index>").
    appliedDocuments: { type: [String], default: [] },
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
