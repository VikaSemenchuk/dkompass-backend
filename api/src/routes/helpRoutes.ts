import { Router } from "express";
import Anthropic from "@anthropic-ai/sdk";
import { Flow } from "#models";
import { helpBodySchema } from "#schemas";
import { formatUsage } from "../lib/formatUsage.ts";
import { listServiceNames } from "../search/serviceSearchIndex.ts";

export const helpRoutes = Router();

const MODEL = "claude-haiku-5-5";
const MAX_TOKENS = 700;
const MAX_FLOWS = 3;
const MAX_SERVICES = 5;

// Simple limit per IP (in memory): enough for a demo. Guests can use the help chat.
const LIMIT_COUNT = 20;
const LIMIT_WINDOW_MS = 10 * 60 * 1000;
const requestsByIp = new Map<string, number[]>();

function isOverLimit(ip: string): boolean {
  const now = Date.now();
  const recent = (requestsByIp.get(ip) ?? []).filter((time) => now - time < LIMIT_WINDOW_MS);
  if (recent.length >= LIMIT_COUNT) {
    requestsByIp.set(ip, recent);
    return true;
  }
  recent.push(now);
  requestsByIp.set(ip, recent);
  return false;
}

const languageNames = { de: "German", en: "English", uk: "Ukrainian" };

type Text = { de: string; en: string; uk: string };

const answerTool: Anthropic.Tool = {
  name: "answer",
  description: "Answer the user and name the guides and services that fit.",
  input_schema: {
    type: "object",
    properties: {
      reply: { type: "string", description: "Short answer in the user's language." },
      flowKeys: {
        type: "array",
        items: { type: "string" },
        description: "Keys of fitting guides, best first. Empty if none fits.",
      },
      serviceNumbers: {
        type: "array",
        items: { type: "integer" },
        description: "Numbers of fitting services, best first. Empty if none fits.",
      },
    },
    required: ["reply", "flowKeys", "serviceNumbers"],
  },
};

function buildSystemPrompt(lang: keyof Text, catalogue: string): string {
  return `You are Kompi, the helper of DKompass, an app that explains German authority procedures (Rheinland-Pfalz) to migrants.
Your only job: help the user find the right guide or service in the CATALOGUE below. Always reply by calling the tool "answer".

Rules:
- Use ONLY the catalogue. Never invent guides, services, rules, deadlines or links.
- Pick up to ${MAX_SERVICES} services (serviceNumbers) that really fit. Add a guide (flowKeys, at most ${MAX_FLOWS}) ONLY when it clearly and directly covers the user's situation. If the match is doubtful, partial or only in the same general area, return NO guides and offer only the fitting services (or none).
- If the request is unclear, ask ONE short clarifying question and return no guides and no services.
- If nothing in the catalogue fits, say so honestly in one or two sentences and return empty lists. Do not suggest something unrelated.
- Do not explain procedures, rules or documents. Just say in one or two short sentences why these results fit; details are in the guide or the service card.
- Do not answer questions that are not about finding a guide or service (weather, general chat): say in one sentence that you only help to find the right guide or service.
- Never ask for personal data (name, address, passport number, etc.).
- Write "reply" in ${languageNames[lang]}. German official terms may stay in German, in Latin letters; do not mix languages inside one sentence.
- The "reply" is plain text without lists and without numbers of services.

CATALOGUE

GUIDES (key | title | description):
${catalogue}`;
}

// POST /api/help  { message, lang, history }  -> { reply, flows, services }
helpRoutes.post("/", async (req, res) => {
  const parsed = helpBodySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid help request." });
    return;
  }
  const { message, lang, history } = parsed.data;

  if (isOverLimit(req.ip ?? "unknown")) {
    res.status(429).json({ error: "Too many requests. Try again later." });
    return;
  }

  try {
    const [flows, services] = await Promise.all([Flow.find().lean(), listServiceNames(lang)]);
    const sortedServices = [...services].sort((a, b) => a.name.localeCompare(b.name));

    const flowLines = flows
      .map((flow) => {
        const title = (flow.title as Text)[lang];
        const description = (flow.description as Text)[lang];
        return `${flow.key} | ${title} | ${description}`;
      })
      .join("\n");
    const serviceLines = sortedServices
      .map((service, index) => `${index + 1}. ${service.name}`)
      .join("\n");
    const catalogue = `${flowLines}\n\nSERVICES (number. name):\n${serviceLines}`;

    // The API needs the first message to be from the user.
    const messages = [...history, { role: "user" as const, content: message }];
    while (messages[0]?.role === "assistant") messages.shift();

    const client = new Anthropic();
    const response = await client.messages.create({
      model: MODEL,
      max_tokens: MAX_TOKENS,
      system: [
        {
          type: "text",
          text: buildSystemPrompt(lang, catalogue),
          cache_control: { type: "ephemeral" }, // prompt caching: catalogue is reused for ~5 min
        },
      ],
      tools: [answerTool],
      tool_choice: { type: "tool", name: "answer" },
      messages,
    });
    console.log(`Help tokens: ${formatUsage(response.usage)}`);

    const toolBlock = response.content.find((block) => block.type === "tool_use");
    const input = (toolBlock?.type === "tool_use" ? toolBlock.input : {}) as {
      reply?: unknown;
      flowKeys?: unknown;
      serviceNumbers?: unknown;
    };

    const reply = typeof input.reply === "string" ? input.reply.trim() : "";
    const flowKeys = Array.isArray(input.flowKeys) ? input.flowKeys : [];
    const serviceNumbers = Array.isArray(input.serviceNumbers) ? input.serviceNumbers : [];

    // Take only what really exists in the catalogue: the model cannot invent a link.
    const foundFlows = flowKeys
      .flatMap((key) => {
        const flow = flows.find((item) => item.key === key);
        return flow ? [{ key: flow.key, title: (flow.title as Text)[lang] }] : [];
      })
      .slice(0, MAX_FLOWS);
    const foundServices = serviceNumbers
      .flatMap((number) => {
        const service = typeof number === "number" ? sortedServices[number - 1] : undefined;
        return service ? [{ _id: service._id, name: service.name }] : [];
      })
      .slice(0, MAX_SERVICES);

    if (!reply) {
      res.status(502).json({ error: "AI service is unavailable." });
      return;
    }
    res.json({ reply, flows: foundFlows, services: foundServices });
  } catch (error) {
    console.error("Help error:", error);
    const status = error instanceof Anthropic.APIError ? error.status : undefined;
    if (status === 429) {
      res.status(429).json({ error: "Too many requests. Try again later." });
      return;
    }
    res.status(502).json({ error: "AI service is unavailable." });
  }
});
