import mongoose from "mongoose";
import { Router } from "express";
import {
  Situation,
  Category,
  Group,
  Service,
  ServiceTranslation,
  GraphTranslation,
} from "#models";
import { langQuerySchema } from "#schemas";
import { buildCatalogTree } from "./catalogTree.ts";
import { getServiceDocuments } from "../lib/serviceDocuments.ts";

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

// The list of required documents, ready for the checklist (same numbers as in
// UserProgress.checkedDocuments, in every language).
function withDocuments<T extends { details?: DetailItem[] }>(
  service: T,
  germanDetails: DetailItem[] | undefined = service.details,
) {
  const documents = getServiceDocuments(service.details, germanDetails);
  return {
    ...service,
    documents: documents.map((item) => item.text),
    // 0 = normal document, 1 = listed inside another one, ...
    documentLevels: documents.map((item) => item.level),
    // true = one item of this group is enough / only needed in some cases
    documentAnyOf: documents.map((item) => item.anyOf),
    documentOptional: documents.map((item) => item.optional),
    // true = a remark (for example "further documents may be requested"), not a document
    documentNotes: documents.map((item) => item.note),
  };
}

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
  const [situations, categories, groups, services] = await Promise.all([
    Situation.find().lean(),
    Category.find().lean(),
    Group.find().lean(),
    Service.find(
      {},
      {
        pvogId: 1,
        name: 1,
        teaser: 1,
        description: 1,
        categoryIds: 1,
        previousStep: 1,
        mayBeRelevant: 1,
        fetchedAt: 1,
      },
    ).lean(),
  ]);

  const graphServices = services.map(({ description, teaser, ...rest }) => ({
    ...rest,
    // Deprecated: first category only, kept until the frontend reads `tree`.
    categoryId: rest.categoryIds?.[0],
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
      groups,
      services: graphServices,
      tree: buildCatalogTree(situations, categories, groups, graphServices),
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
      groups,
      services: graphServices,
      tree: buildCatalogTree(situations, categories, groups, graphServices),
    });
    return;
  }

  const graphMap = new Map(
    graphTranslations.map((t) => [`${t.entityType}:${t.key}`, t]),
  );
  const serviceMap = new Map(
    serviceTranslations.map((t) => [String(t.serviceId), t]),
  );

  const translatedSituations = situations.map((s) => {
    const t = graphMap.get(`situation:${s.key}`);
    return t ? { ...s, name: t.name, description: t.description } : s;
  });
  const translatedCategories = categories.map((c) => {
    const t = graphMap.get(`category:${c.key}`);
    return t ? { ...c, name: t.name, description: t.description } : c;
  });
  const translatedGroups = groups.map((g) => {
    const t = graphMap.get(`group:${g.key}`);
    return t ? { ...g, name: t.name, description: t.description } : g;
  });
  const translatedServices = graphServices.map((s) => {
    const t = serviceMap.get(String(s._id));
    return t
      ? {
          ...s,
          name: t.name,
          // No translated teaser: build one from the translated description,
          // and only then fall back to the German text.
          teaser: t.teaser?.trim()
            ? t.teaser
            : buildTeaserFallback(t.description) || s.teaser,
        }
      : s;
  });

  res.json({
    lang,
    isAiTranslated: true,
    situations: translatedSituations,
    categories: translatedCategories,
    groups: translatedGroups,
    services: translatedServices,
    tree: buildCatalogTree(
      translatedSituations,
      translatedCategories,
      translatedGroups,
      translatedServices,
    ),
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
    res.json(withDocuments({ ...service, lang: "de", isAiTranslated: false }));
    return;
  }

  const translation = await ServiceTranslation.findOne({
    serviceId: service._id,
    lang,
  }).lean();

  if (!translation) {
    res.json(
      withDocuments({
        ...service,
        lang: "de",
        isAiTranslated: false,
        translationMissing: true,
      }),
    );
    return;
  }

  res.json(
    withDocuments({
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
    }, service.details),
  );
});
