import { Router } from "express";
import { Flow, Service } from "#models";
import { langQuerySchema } from "#schemas";

export const flowRoutes = Router();

type Text = { de: string; en: string; uk: string };
type Lang = keyof Text;

// GET /api/flows?lang=uk  -> list of flows (key, title, description)
flowRoutes.get("/", async (req, res) => {
  const { lang } = langQuerySchema.parse(req.query);
  const flows = await Flow.find().lean();
  res.json({
    flows: flows.map((flow) => ({
      key: flow.key,
      categoryKey: flow.categoryKey ?? null,
      title: (flow.title as Text)[lang],
      description: (flow.description as Text)[lang],
    })),
  });
});

// GET /api/flows/:key?lang=uk  -> one flow with all texts in one language
flowRoutes.get("/:key", async (req, res) => {
  const parsed = langQuerySchema.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid language" });
    return;
  }
  const lang: Lang = parsed.data.lang;

  const flow = await Flow.findOne({ key: String(req.params.key) }).lean();
  if (!flow) {
    res.status(404).json({ error: "Flow not found" });
    return;
  }

  // Link steps to services: the app opens the service by its _id and shows fetchedAt.
  const pvogIds = flow.steps.flatMap((step) => (step.serviceId ? [step.serviceId] : []));
  const services = await Service.find({ pvogId: { $in: pvogIds } })
    .select("pvogId fetchedAt")
    .lean();
  const serviceByPvogId = new Map(services.map((service) => [service.pvogId, service]));

  res.json({
    key: flow.key,
    categoryKey: flow.categoryKey ?? null,
    title: (flow.title as Text)[lang],
    description: (flow.description as Text)[lang],
    startStepId: flow.startStepId,
    lang,
    // The app must show "AI translation" when this is true.
    aiTranslated: lang !== "de",
    steps: flow.steps.map((step) => {
      const service = step.serviceId ? serviceByPvogId.get(step.serviceId) : undefined;
      return {
        id: step.id,
        kind: step.kind,
        title: (step.title as Text)[lang],
        text: (step.text as Text)[lang],
        serviceId: service ? String(service._id) : null,
        fetchedAt: service?.fetchedAt ?? null,
        sourceUrls: step.sourceUrls,
        verifiedAt: step.verifiedAt ?? null,
        next: step.next.map((option) => ({
          to: option.to,
          condition: option.condition ? (option.condition as Text)[lang] : null,
        })),
      };
    }),
  });
});
