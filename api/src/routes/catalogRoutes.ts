import { Router } from "express";
import {
  Situation,
  Category,
  Service,
  ServiceTranslation,
  GraphTranslation,
} from "#models";
import { langQuerySchema } from "#schemas";

export const catalogRoutes = Router();

catalogRoutes.get("/graph", async (req, res) => {
  const parsed = langQuerySchema.safeParse(req.query);

  if (!parsed.success) {
    res.status(400).json({ error: "Invalid lang. Use de, en or uk." });
    return;
  }

  const { lang } = parsed.data;
  const [situations, categories, services] = await Promise.all([
    Situation.find().lean(),
    Category.find().lean(),
    Service.find(
      {},
      { pvogId: 1, name: 1, teaser: 1, categoryId: 1, fetchedAt: 1 },
      //   {},
    ).lean(),
  ]);

  if (lang === "de") {
    res.json({
      lang: "de",
      isAiTranslated: false,
      situations,
      categories,
      services,
    });
    return;
  }

  const [graphTranslations, serviceTranslations] = await Promise.all([
    GraphTranslation.find({ lang }).lean(),
    ServiceTranslation.find({ lang }).lean(),
  ]);

  if (graphTranslations.length === 0 && serviceTranslations.length === 0) {
    res.json({
      lang: "de",
      isAiTranslated: false,
      translationMissing: true,
      situations,
      categories,
      services,
    });
    return;
  }

  const graphMap = new Map(
    graphTranslations.map((t) => [`${t.entityType}:${t.key}`, t]),
  );
  const serviceMap = new Map(
    serviceTranslations.map((t) => [String(t.serviceId), t]),
  );

  res.json({
    lang,
    isAiTranslated: true,
    situations: situations.map((s) => {
      const t = graphMap.get(`situation:${s.key}`);
      return t ? { ...s, name: t.name, description: t.description } : s;
    }),
    categories: categories.map((c) => {
      const t = graphMap.get(`category:${c.key}`);
      return t ? { ...c, name: t.name, description: t.description } : c;
    }),
    services: services.map((s) => {
      const t = serviceMap.get(String(s._id));
      return t ? { ...s, name: t.name, teaser: t.teaser } : s;
    }),
  });
});

catalogRoutes.get("/services/:_id", async (req, res) => {
  const id = req.params._id;
  const parsed = langQuerySchema.safeParse(req.query);

  if (!parsed.success) {
    res.status(400).json({ error: "Invalid lang. Use de, en or uk." });
    return;
  }

  const { lang } = parsed.data;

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
