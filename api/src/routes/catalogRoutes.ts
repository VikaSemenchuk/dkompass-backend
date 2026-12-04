import { Router } from "express";
import { Situation, Category, Service, ServiceTranslation } from "#models";
import { langQuerySchema } from "#schemas";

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
     const parsed = langQuerySchema.safeParse(req.query);

  if (!parsed.success) {
    res.status(400).json({ error: "Invalid lang. Use de, en or uk." });
    return;
  }

const {lang} = parsed.data

  const service = await Service.findById(id).lean();

  if (!service) {
    res.status(404).json({ error: "Service not found" });
    return;
  }

   if (lang === "de") {
    res.json({ ...service, lang: "de", isAiTranslated: false });
    return;
  }

   const translation = await ServiceTranslation.findOne({
    serviceId: service._id,
    lang,
  }).lean();

if (!translation) {
  res.json({
    ...service,
    lang: "de",
    isAiTranslated: false,
    translationMissing: true,
  });
  return;
}

  res.json({
    ...service,
    name: translation.name,
    teaser: translation.teaser,
    description: translation.description,
    simple: translation.simple,
    lang,
    isAiTranslated: true,
  });
});
