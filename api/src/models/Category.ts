import { Schema, model } from "mongoose";

const categorySchema = new Schema({
  key: { type: String, required: true, unique: true },
  name: { type: String, required: true },
  description: String,
  intentExamples: [String],
  situationId: { type: Schema.Types.ObjectId, ref: "Situation", required: true },
});

export const Category = model("Category", categorySchema, "categories");