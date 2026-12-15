import { z } from "zod";

export const helpBodySchema = z.object({
  lang: z.enum(["de", "en", "uk"]).default("uk"),
  message: z.string().trim().min(1).max(300),
  // Earlier messages of this conversation (kept only in the browser).
  history: z
    .array(
      z.object({
        role: z.enum(["user", "assistant"]),
        content: z.string().max(1500),
      }),
    )
    .max(10)
    .default([]),
});
