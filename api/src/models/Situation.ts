import {Schema, model} from "mongoose";

const situationSchema = new Schema({
    key: { type: String, required: true, unique: true },
    name: { type: String, required: true },
     description: String,
  intentExamples: [String],
})

export const Situation = model("Situation", situationSchema, "situations");