import { z } from "zod";

export const pvogIdParamSchema = z.string().trim().min(1).max(120);

export const toggleStepBodySchema = z.object({
  completed: z.boolean(),
});

export const updateNavigationBodySchema = z.object({
  lastSituationKey: z.string().trim().min(1).max(120).nullable(),
  lastCategoryKey: z.string().trim().min(1).max(120).nullable(),
});
