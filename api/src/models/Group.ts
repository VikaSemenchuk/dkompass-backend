import { Schema, model } from "mongoose";

const groupSchema = new Schema({
  key: { type: String, required: true, unique: true },
  parentKey: { type: String, required: true },
  name: { type: String, required: true },
  description: String,
  order: { type: Number, default: 0 },
  serviceIds: { type: [String], default: [] },
});

export const Group = model("Group", groupSchema, "groups");
