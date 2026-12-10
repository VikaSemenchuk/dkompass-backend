import { Schema, model } from "mongoose";
import { PROFILE_CITIES, PROFILE_LANGUAGES } from "#schemas";


const profileSchema = new Schema(
  {
    ownerId: { type: String, required: true, unique: true },
    displayName: { type: String, default: "", maxlength: 50 },
    city: { type: String, enum: ["", ...PROFILE_CITIES], default: "" },
    language: { type: String, enum: PROFILE_LANGUAGES, default: null },
  },
  { timestamps: true },
);

export const Profile = model("Profile", profileSchema, "profiles");
