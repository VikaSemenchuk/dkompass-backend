import { z } from "zod";

export const searchQuerySchema = z.object({
  q: z.string().trim().min(2).max(80),
  lang: z.enum(["de", "en", "uk"]).default("de"),
});
