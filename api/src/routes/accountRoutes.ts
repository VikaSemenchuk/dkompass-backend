import { Router } from "express";
import { ChatSession, Profile, UserProgress } from "#models";
import { resolveOwner, type OwnedRequest } from "../middleware/resolveOwner.ts";

export const accountRoutes = Router();

accountRoutes.use(resolveOwner);

// Account deletion, the data part: removes everything this service stores
// about the user. The account itself is deleted by the auth service.
accountRoutes.delete("/", async (req: OwnedRequest, res) => {
  const owner = req.owner!;

  await Promise.all([
    Profile.deleteOne({ ownerId: owner.id }),
    UserProgress.deleteOne({ ownerId: owner.id }),
    ChatSession.deleteMany({ ownerId: owner.id }),
  ]);

  res.status(204).end();
});
