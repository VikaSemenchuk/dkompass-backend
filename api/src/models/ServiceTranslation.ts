import { Schema, model } from "mongoose";

const serviceTranslationSchema = new Schema({
  serviceId: { type: Schema.Types.ObjectId, ref: "Service", required: true },
  lang: { type: String, enum: ["en", "uk"], required: true },
  name: { type: String, required: true },
  teaser: String,
  description: String,
  simple: String,
  details: [Schema.Types.Mixed],
  onlineServiceLinks: [Schema.Types.Mixed],
  translatedAt: { type: Date, default: Date.now },
});

serviceTranslationSchema.index({ serviceId: 1, lang: 1 }, { unique: true });

export const ServiceTranslation = model(
  "ServiceTranslation",
  serviceTranslationSchema,
  "servicetranslations",
);
