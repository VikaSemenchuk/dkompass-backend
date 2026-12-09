import { Schema, model } from "mongoose";

const serviceSchema = new Schema(
  {
    pvogId: { type: String, required: true, unique: true },
    name: { type: String, required: true },
    teaser: String,
    description: String,
    details: [Schema.Types.Mixed],
    onlineServiceLinks: [Schema.Types.Mixed],
    categoryIds: {
      type: [{ type: Schema.Types.ObjectId, ref: "Category" }],
      required: true,
      index: true,
    },
    previousStep: Schema.Types.Mixed,
    mayBeRelevant: [String],
    fetchedAt: Date,
  },
  { strict: false }
);

export const Service = model("Service", serviceSchema, "services");