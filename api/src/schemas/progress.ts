import { z } from "zod";

export const pvogIdParamSchema = z.string().trim().min(1).max(120);

export const stepStatusSchema = z.enum([
  "not_started",
  "in_progress",
  "completed",
]);

export const toggleStepBodySchema = z.object({
  completed: z.boolean(),
});

export const updateStepBodySchema = z.union([
  z.object({ status: stepStatusSchema }),
  toggleStepBodySchema,
]);

export const updateNavigationBodySchema = z.object({
  lastSituationKey: z.string().trim().min(1).max(120).nullable(),
  lastCategoryKey: z.string().trim().min(1).max(120).nullable(),
});
