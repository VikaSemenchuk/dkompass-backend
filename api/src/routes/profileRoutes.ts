import { Router } from "express";
import { Profile } from "#models";
import { updateProfileBodySchema } from "#schemas";
import { resolveOwner, type OwnedRequest } from "#middleware";

export const profileRoutes = Router();

profileRoutes.use(resolveOwner);

interface ProfileDocLike {
  displayName?: string;
  city?: string;
  language?: string | null;
}

function serializeProfile(doc: ProfileDocLike | null | undefined) {
  return {
    displayName: doc?.displayName ?? "",
    city: doc?.city ?? "",
    language: doc?.language ?? null,
  };
}

profileRoutes.get("/", async (req: OwnedRequest, res) => {
  const owner = req.owner!;
  const doc = await Profile.findOne({ ownerId: owner.id }).lean();
  res.json(serializeProfile(doc));
});

profileRoutes.patch("/", async (req: OwnedRequest, res) => {
  const owner = req.owner!;
  const parsed = updateProfileBodySchema.safeParse(req.body);

  if (!parsed.success) {
    res.status(400).json({
      error:
        "Invalid body. Expected any of { displayName, city, language } (at least one).",
    });
    return;
  }

  const doc = await Profile.findOneAndUpdate(
    { ownerId: owner.id },
    { $set: parsed.data, $setOnInsert: { ownerId: owner.id } },
    { upsert: true, returnDocument: "after", runValidators: true },
  ).lean();

  res.json(serializeProfile(doc));
});

profileRoutes.delete("/", async (req: OwnedRequest, res) => {
  const owner = req.owner!;
  await Profile.deleteOne({ ownerId: owner.id });
  res.status(204).end();
});
