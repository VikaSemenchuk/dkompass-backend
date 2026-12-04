import { z } from "zod";

export const langQuerySchema = z.object({
  lang: z.enum(["de", "en", "uk"]).default("de"),
});