import { Router } from "express";
import { UserProgress } from "#models";
import {
  pvogIdParamSchema,
  setDocumentAppliesBodySchema,
  toggleDocumentBodySchema,
  updateNavigationBodySchema,
  updateStepBodySchema,
} from "#schemas";
import { resolveOwner, type OwnedRequest } from "../middleware/resolveOwner.ts";
import { documentKey } from "../lib/serviceDocuments.ts";

export const progressRoutes = Router();

progressRoutes.use(resolveOwner);

type StoredStepStatus = "in_progress" | "completed";

interface StepProgressLike {
  pvogId: string;
  status: StoredStepStatus;
  updatedAt?: Date | string | null;
  flowKey?: string | null;
  flowOrder?: number | null;
  flowTotal?: number | null;
}

interface StepFlow {
  key: string;
  order: number;
  total: number;
}

function toStepFlow(entry: StepProgressLike | undefined): StepFlow | null {
  if (!entry?.flowKey || !entry.flowOrder || !entry.flowTotal) return null;
  return { key: entry.flowKey, order: entry.flowOrder, total: entry.flowTotal };
}

interface ProgressDocLike {
  completedSteps?: string[];
  inProgressSteps?: string[];
  steps?: StepProgressLike[];
  checkedDocuments?: string[];
  appliedDocuments?: string[];
  lastSituationKey?: string | null;
  lastCategoryKey?: string | null;
  updatedAt?: Date | string | null;
}

function toIsoStringOrNull(value?: Date | string | null): string | null {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function buildNormalizedSteps(
  doc: ProgressDocLike | null | undefined,
): Array<{
  pvogId: string;
  status: StoredStepStatus;
  updatedAt: string | null;
  flow: StepFlow | null;
}> {
  const completedSet = new Set(doc?.completedSteps ?? []);
  const inProgressSet = new Set(doc?.inProgressSteps ?? []);
  const fallbackUpdatedAt = toIsoStringOrNull(doc?.updatedAt);
  const byId = new Map<
    string,
    {
      pvogId: string;
      status: StoredStepStatus;
      updatedAt: string | null;
      flow: StepFlow | null;
    }
  >();

  for (const entry of doc?.steps ?? []) {
    if (!entry?.pvogId) continue;
    if (entry.status !== "in_progress" && entry.status !== "completed") continue;
    byId.set(entry.pvogId, {
      pvogId: entry.pvogId,
      status: entry.status,
      updatedAt: toIsoStringOrNull(entry.updatedAt) ?? fallbackUpdatedAt,
      flow: toStepFlow(entry),
    });
  }

  // Synthesize missing entries for legacy docs that only stored ID arrays.
  for (const pvogId of inProgressSet) {
    if (!completedSet.has(pvogId) && !byId.has(pvogId)) {
      byId.set(pvogId, {
        pvogId,
        status: "in_progress",
        updatedAt: fallbackUpdatedAt,
        flow: null,
      });
    }
  }
  for (const pvogId of completedSet) {
    if (!byId.has(pvogId)) {
      byId.set(pvogId, {
        pvogId,
        status: "completed",
        updatedAt: fallbackUpdatedAt,
        flow: null,
      });
    }
  }

  return Array.from(byId.values());
}

function serializeProgress(doc: ProgressDocLike | null | undefined) {
  const completedSteps = doc?.completedSteps ?? [];
  const inProgressSteps = doc?.inProgressSteps ?? [];
  return {
    completedSteps,
    inProgressSteps,
    steps: buildNormalizedSteps(doc),
    checkedDocuments: doc?.checkedDocuments ?? [],
    appliedDocuments: doc?.appliedDocuments ?? [],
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

  const bodyParsed = updateStepBodySchema.safeParse(req.body);
  if (!bodyParsed.success) {
    res.status(400).json({
      error:
        "Invalid body. Expected { status: 'not_started' | 'in_progress' | 'completed' } or { completed: boolean }.",
    });
    return;
  }

  const pvogId = pvogParsed.data;
  const targetStatus =
    "status" in bodyParsed.data
      ? bodyParsed.data.status
      : bodyParsed.data.completed
        ? "completed"
        : "not_started";

  let doc = await UserProgress.findOne({ ownerId: owner.id });
  if (!doc) {
    if (targetStatus === "not_started") {
      res.json(serializeProgress(null));
      return;
    }
    doc = new UserProgress({
      ownerId: owner.id,
      ownerType: owner.type,
      completedSteps: [],
      inProgressSteps: [],
      steps: [],
    });
  }

  const nextCompleted = (doc.completedSteps ?? []).filter((id) => id !== pvogId);
  const nextInProgress = (doc.inProgressSteps ?? []).filter(
    (id) => id !== pvogId,
  );
  const fallbackDate = doc.updatedAt instanceof Date ? doc.updatedAt : new Date();

  // A step keeps its scenario when its status changes; a new scenario replaces it.
  const previousFlow = toStepFlow(
    (doc.steps ?? []).find((entry) => entry?.pvogId === pvogId),
  );
  const newFlow = "status" in bodyParsed.data ? bodyParsed.data.flow : undefined;
  const flowToSave = newFlow ?? previousFlow;
  const previousEntry = (doc.steps ?? []).find((entry) => entry?.pvogId === pvogId);
  // A card that joins a scenario with the same status keeps its own date.
  const keepDate =
    Boolean(newFlow) &&
    previousEntry?.status === targetStatus &&
    previousEntry.updatedAt instanceof Date;
  const savedDate = keepDate ? (previousEntry!.updatedAt as Date) : new Date();

  const stepsById = new Map<
    string,
    {
      pvogId: string;
      status: StoredStepStatus;
      updatedAt: Date;
      flowKey?: string;
      flowOrder?: number;
      flowTotal?: number;
    }
  >();
  for (const entry of doc.steps ?? []) {
    if (!entry?.pvogId || entry.pvogId === pvogId) continue;
    if (entry.status !== "in_progress" && entry.status !== "completed") continue;
    stepsById.set(entry.pvogId, {
      pvogId: entry.pvogId,
      status: entry.status,
      updatedAt: entry.updatedAt instanceof Date ? entry.updatedAt : fallbackDate,
      flowKey: entry.flowKey ?? undefined,
      flowOrder: entry.flowOrder ?? undefined,
      flowTotal: entry.flowTotal ?? undefined,
    });
  }

  for (const id of nextInProgress) {
    if (!stepsById.has(id)) {
      stepsById.set(id, {
        pvogId: id,
        status: "in_progress",
        updatedAt: fallbackDate,
      });
    }
  }
  for (const id of nextCompleted) {
    if (!stepsById.has(id)) {
      stepsById.set(id, {
        pvogId: id,
        status: "completed",
        updatedAt: fallbackDate,
      });
    }
  }

  if (targetStatus === "completed") {
    nextCompleted.push(pvogId);
    stepsById.set(pvogId, {
      pvogId,
      status: "completed",
      updatedAt: savedDate,
      flowKey: flowToSave?.key,
      flowOrder: flowToSave?.order,
      flowTotal: flowToSave?.total,
    });
  } else if (targetStatus === "in_progress") {
    nextInProgress.push(pvogId);
    stepsById.set(pvogId, {
      pvogId,
      status: "in_progress",
      updatedAt: savedDate,
      flowKey: flowToSave?.key,
      flowOrder: flowToSave?.order,
      flowTotal: flowToSave?.total,
    });
  }

  doc.completedSteps = nextCompleted;
  doc.inProgressSteps = nextInProgress;
  doc.set("steps", Array.from(stepsById.values()));
  await doc.save();

  res.json(serializeProgress(doc.toObject()));
});

// Tick or untick one or more required documents of a service.
// $addToSet / $pull change only this one value in the database, so two quick
// clicks cannot overwrite each other.
progressRoutes.patch("/documents", async (req: OwnedRequest, res) => {
  const owner = req.owner!;
  const parsed = toggleDocumentBodySchema.safeParse(req.body);

  if (!parsed.success) {
    res.status(400).json({
      error: "Invalid body. Expected { pvogId, indexes, checked }.",
    });
    return;
  }

  const { pvogId, indexes, checked } = parsed.data;
  const keys = [...new Set(indexes)].map((index) => documentKey(pvogId, index));

  const doc = checked
    ? await UserProgress.findOneAndUpdate(
        { ownerId: owner.id },
        {
          $setOnInsert: {
            ownerId: owner.id,
            ownerType: owner.type,
            completedSteps: [],
            inProgressSteps: [],
            steps: [],
          },
          $addToSet: { checkedDocuments: { $each: keys } },
        },
        { upsert: true, returnDocument: "after" },
      ).lean()
    // Unticking needs no new document: with no progress there is nothing to untick.
    : await UserProgress.findOneAndUpdate(
        { ownerId: owner.id },
        { $pull: { checkedDocuments: { $in: keys } } },
        { returnDocument: "after" },
      ).lean();

  res.json(serializeProgress(doc));
});

// "This situational document applies to me" on or off. Same idea as /documents:
// one atomic $addToSet / $pull on a single value.
progressRoutes.patch("/documents/applies", async (req: OwnedRequest, res) => {
  const owner = req.owner!;
  const parsed = setDocumentAppliesBodySchema.safeParse(req.body);

  if (!parsed.success) {
    res.status(400).json({
      error: "Invalid body. Expected { pvogId, index, applies }.",
    });
    return;
  }

  const { pvogId, index, applies } = parsed.data;
  const key = documentKey(pvogId, index);

  const doc = applies
    ? await UserProgress.findOneAndUpdate(
        { ownerId: owner.id },
        {
          $setOnInsert: {
            ownerId: owner.id,
            ownerType: owner.type,
            completedSteps: [],
            inProgressSteps: [],
            steps: [],
          },
          $addToSet: { appliedDocuments: key },
        },
        { upsert: true, returnDocument: "after" },
      ).lean()
    : await UserProgress.findOneAndUpdate(
        { ownerId: owner.id },
        { $pull: { appliedDocuments: key } },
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
        inProgressSteps: [],
        steps: [],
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
