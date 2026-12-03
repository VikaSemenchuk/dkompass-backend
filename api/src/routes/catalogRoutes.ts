import { Router } from "express";
import { Situation, Category, Service } from "#models";

export const catalogRoutes = Router();

catalogRoutes.get("/graph", async (_req, res) => {
  const [situations, categories, services] = await Promise.all([
    Situation.find().lean(),
    Category.find().lean(),
    Service.find(
      {},
      { pvogId: 1, name: 1, teaser: 1, categoryId: 1, fetchedAt: 1 },
      //   {},
    ).lean(),
  ]);

  res.json({ situations, categories, services });
});

catalogRoutes.get("/services/:_id", async (req, res) => {
    const id = req.params._id
  const service = await Service.findById(id).lean();

  if (!service) {
    res.status(404).json({ error: "Service not found" });
    return;
  }

  res.json(service);
});
