import { z } from "zod";

export const PROFILE_CITIES = [
  "Koblenz",
  "Andernach",
  "Neuwied",
  "Vallendar",
] as const;

export const PROFILE_LANGUAGES = ["de", "en", "uk"] as const;

// PATCH body: every field is optional, but at least one must be sent.
// "" means "not set" (the user cleared the field).
export const updateProfileBodySchema = z
  .object({
    displayName: z.string().trim().max(50),
    city: z.enum(["", ...PROFILE_CITIES]),
    language: z.enum(PROFILE_LANGUAGES),
  })
  .partial()
  .strict()
  .refine((body) => Object.keys(body).length > 0, {
    message: "At least one field is required.",
  });
