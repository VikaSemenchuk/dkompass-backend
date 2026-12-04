import { Router } from "express";
import { UserProgress } from "#models";
import {
  pvogIdParamSchema,
  toggleStepBodySchema,
  updateNavigationBodySchema,
} from "#schemas";
import { resolveOwner, type OwnedRequest } from "../middleware/resolveOwner.ts";

export const progressRoutes = Router();

progressRoutes.use(resolveOwner);

interface ProgressDocLike {
  completedSteps?: string[];
  lastSituationKey?: string | null;
  lastCategoryKey?: string | null;
  updatedAt?: Date | null;
}

function serializeProgress(doc: ProgressDocLike | null | undefined) {
  return {
    completedSteps: doc?.completedSteps ?? [],
    lastSituationKey: doc?.lastSituationKey ?? null,
    lastCategoryKey: doc?.lastCategoryKey ?? null,
    updatedAt: doc?.updatedAt ?? null,
  };
}

progressRoutes.get("/", async (req: OwnedRequest, res) => {
  const owner = req.owner!;
  const doc = await UserProgress.findOne({ ownerId: owner.id }).lean();
  res.json(serializeProgress(doc));
});

progressRoutes.patch("/steps/:pvogId", async (req: OwnedRequest, res) => {
  const owner = req.owner!;
  const rawPvogId = Array.isArray(req.params.pvogId)
    ? req.params.pvogId[0]
    : req.params.pvogId;
  const pvogParsed = pvogIdParamSchema.safeParse(rawPvogId);

  if (!pvogParsed.success) {
    res.status(400).json({ error: "Invalid pvogId." });
    return;
  }

  const bodyParsed = toggleStepBodySchema.safeParse(req.body);
  if (!bodyParsed.success) {
    res.status(400).json({ error: "Invalid body. Expected { completed: boolean }." });
    return;
  }

  const pvogId = pvogParsed.data;
  const { completed } = bodyParsed.data;

  const doc = completed
    ? await UserProgress.findOneAndUpdate(
        { ownerId: owner.id },
        {
          $setOnInsert: { ownerId: owner.id, ownerType: owner.type },
          $addToSet: { completedSteps: pvogId },
        },
        { upsert: true, returnDocument: "after" },
      ).lean()
    : await UserProgress.findOneAndUpdate(
        { ownerId: owner.id },
        { $pull: { completedSteps: pvogId } },
        { returnDocument: "after" },
      ).lean();

  res.json(serializeProgress(doc));
});

progressRoutes.patch("/navigation", async (req: OwnedRequest, res) => {
  const owner = req.owner!;
  const parsed = updateNavigationBodySchema.safeParse(req.body);

  if (!parsed.success) {
    res.status(400).json({
      error: "Invalid body. Expected { lastSituationKey, lastCategoryKey }.",
    });
    return;
  }

  const doc = await UserProgress.findOneAndUpdate(
    { ownerId: owner.id },
    {
      $setOnInsert: {
        ownerId: owner.id,
        ownerType: owner.type,
        completedSteps: [],
      },
      $set: {
        lastSituationKey: parsed.data.lastSituationKey,
        lastCategoryKey: parsed.data.lastCategoryKey,
      },
    },
    { upsert: true, returnDocument: "after" },
  ).lean();

  res.json(serializeProgress(doc));
});
