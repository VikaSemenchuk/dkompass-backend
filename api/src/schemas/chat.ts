import { z } from "zod";

export const chatBodySchema = z.object({
  serviceId: z.string().min(1),
  lang: z.enum(["de", "en", "uk"]).default("uk"),
  // Optional: with no message (and no saved history) Kompi opens the conversation.
  message: z.string().trim().min(1).max(600).optional(),
  // Optional: the guide (flow) and step the user is on, so Kompi knows the context.
  flowKey: z.string().max(80).optional(),
  stepId: z.string().max(80).optional(),
});
