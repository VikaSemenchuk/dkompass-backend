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

// index = position of the document in the list of the service (see lib/serviceDocuments.ts).
// Several numbers at once: ticking a group ticks all its sub-items.
export const setDocumentAppliesBodySchema = z.object({
  pvogId: pvogIdParamSchema,
  index: z.number().int().min(0).max(199),
  applies: z.boolean(),
});

export const toggleDocumentBodySchema = z.object({
  pvogId: pvogIdParamSchema,
  indexes: z.array(z.number().int().min(0).max(199)).min(1).max(200),
  checked: z.boolean(),
});
