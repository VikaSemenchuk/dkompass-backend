import { Schema, model } from "mongoose";

const graphTranslationSchema = new Schema({
  key: { type: String, required: true },
  entityType: { type: String, enum: ["situation", "category", "group"], required: true },
  lang: { type: String, enum: ["en", "uk"], required: true },
  name: { type: String, required: true },
  description: String,
  translatedAt: { type: Date, default: Date.now },
});

graphTranslationSchema.index(
  { key: 1, entityType: 1, lang: 1 },
  { unique: true },
);

export const GraphTranslation = model(
  "GraphTranslation",
  graphTranslationSchema,
  "graphtranslations",
);
