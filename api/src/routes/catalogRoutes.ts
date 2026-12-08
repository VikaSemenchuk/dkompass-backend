import mongoose from "mongoose";
import { Router } from "express";
import {
  Situation,
  Category,
  Service,
  ServiceTranslation,
  GraphTranslation,
} from "#models";
import { langQuerySchema } from "#schemas";

type DetailItem = { code?: string; text?: string; [key: string]: unknown };
type LinkItem = { title?: string; uri?: string; [key: string]: unknown };

function mergeDetails(original: DetailItem[] = [], translated: DetailItem[] = []) {
  return original.map((detail) => {
    const match = translated.find((item) => item.code === detail.code);
    return match?.text ? { ...detail, text: match.text } : detail;
  });
}

function mergeLinks(original: LinkItem[] = [], translated: LinkItem[] = []) {
  if (original.length !== translated.length) return original;
  return original.map((link, index) => ({
    ...link,
    title: translated[index]?.title || link.title,
  }));
}

export const catalogRoutes = Router();

function buildTeaserFallback(description?: unknown): string {
  if (typeof description !== "string" || !description.trim()) return "";
  const plain = description
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\s+/g, " ")
    .trim();
  if (plain.length <= 200) return plain;
  return `${plain.slice(0, 199).trimEnd()}…`;
}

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
      {
        pvogId: 1,
        name: 1,
        teaser: 1,
        description: 1,
        categoryId: 1,
        previousStep: 1,
        mayBeRelevant: 1,
        fetchedAt: 1,
      },
    ).lean(),
  ]);

  const graphServices = services.map(({ description, teaser, ...rest }) => ({
    ...rest,
    teaser:
      typeof teaser === "string" && teaser.trim()
        ? teaser
        : buildTeaserFallback(description),
  }));

  if (lang === "de") {
    res.json({
      lang: "de",
      isAiTranslated: false,
      situations,
      categories,
      services: graphServices,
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
      services: graphServices,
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
    services: graphServices.map((s) => {
      const t = serviceMap.get(String(s._id));
      return t
        ? {
            ...s,
            name: t.name,
            teaser: t.teaser?.trim() ? t.teaser : s.teaser,
          }
        : s;
    }),
  });
});

catalogRoutes.get("/services/:_id", async (req, res) => {
  const id = req.params._id;
  if (!mongoose.isValidObjectId(id)) {
    res.status(400).json({ error: "Invalid service id" });
    return;
  }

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
    details: mergeDetails(service.details, translation.details),
    onlineServiceLinks: mergeLinks(
      service.onlineServiceLinks,
      translation.onlineServiceLinks,
    ),
    lang,
    isAiTranslated: true,
  });
});
