import { Schema, model } from "mongoose";

// Text in three languages. de is the original, en and uk are AI translations.
const textSchema = new Schema(
  {
    de: { type: String, required: true },
    en: { type: String, required: true },
    uk: { type: String, required: true },
  },
  { _id: false },
);

const nextSchema = new Schema(
  {
    to: { type: String, required: true }, // id of the next step
    condition: textSchema, // answer the user picks; empty if there is only one way forward
  },
  { _id: false },
);

const stepSchema = new Schema(
  {
    id: { type: String, required: true },
    kind: { type: String, enum: ["question", "action", "end"], required: true },
    title: { type: textSchema, required: true },
    text: { type: textSchema, required: true },
    serviceId: String, // pvogId of the service this step is based on
    sourceUrls: { type: [String], default: [] },
    verifiedAt: String, // date (YYYY-MM-DD) when the text was compared with the source
    next: { type: [nextSchema], default: [] },
  },
  { _id: false },
);

const flowSchema = new Schema({
  key: { type: String, required: true, unique: true },
  categoryKey: String,
  title: { type: textSchema, required: true },
  description: { type: textSchema, required: true },
  startStepId: { type: String, required: true },
  steps: { type: [stepSchema], required: true },
});

export const Flow = model("Flow", flowSchema, "flows");
