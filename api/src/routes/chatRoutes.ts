import mongoose from "mongoose";
import { Router } from "express";
import Anthropic from "@anthropic-ai/sdk";
import { ChatSession, Service } from "#models";
import { chatBodySchema } from "#schemas";
import { resolveOwner, type OwnedRequest } from "#middleware";

export const chatRoutes = Router();

const MODEL = "claude-haiku-5-5";
const MAX_HISTORY = 10; // messages sent to the model
const MAX_STORED = 40; // messages kept in the database
const MAX_SERVICE_TEXT = 12000;
const MAX_TOKENS = 1500;

const languageNames = { de: "German", en: "English", uk: "Ukrainian" };

// Service texts from PVOG are HTML: turn them into plain text for the prompt.
function stripHtml(html: unknown): string {
  if (typeof html !== "string") return "";
  return html
    .replace(/<br\s*\/?>|<\/p>|<\/li>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/[ \t]+/g, " ")
    .replace(/\n\s*\n+/g, "\n")
    .trim();
}

type Detail = { title?: string; text?: string; filled?: boolean; placeholder?: boolean };

function buildServiceText(service: {
  name: string;
  details?: Detail[];
}): string {
  const parts = [`Service: ${service.name}`];
  for (const detail of service.details ?? []) {
    if (detail.placeholder || detail.filled === false) continue;
    const text = stripHtml(detail.text);
    if (!text) continue;
    parts.push(`## ${detail.title ?? "Info"}\n${text}`);
  }
  return parts.join("\n\n").slice(0, MAX_SERVICE_TEXT);
}

function buildSystemPrompt(
  serviceText: string,
  lang: "de" | "en" | "uk",
  hasOfficialLinks: boolean,
) {
  return `You are Kompi, a practice partner inside DKompass, an app that helps migrants in Germany (Rheinland-Pfalz) prepare for appointments at German authorities.

You help the user practise ONE appointment. Use ONLY the official service information below. Never invent rules, fees, deadlines, documents or office procedures. If the information below does not answer something, say so directly and tell the user to check the official source or ask the office.

Modes (follow what the user asks for):
1. Preparation: briefly explain what to expect, which documents are usually needed and which questions the clerk may ask, based on the information below.
2. Role-play (and German practice): you play the clerk (Sachbearbeiter/in) and speak simple German, one or two short sentences at a time. After each user reply, add a short hint in ${languageNames[lang]}: what could be said better, plus 2-4 useful German words or phrases with translations.
3. Free question about this service: answer in ${languageNames[lang]}.

Rules:
- Explanations and hints are in ${languageNames[lang]}. Only the clerk's lines are in German.
- Keep answers focused: normally under 120 words. When the user writes German and you give feedback, you may use up to 250 words: show the corrected sentence, explain each mistake briefly in ${languageNames[lang]}, and say what to avoid. Always finish your last sentence.
- Never ask for real personal data. Tell the user to use invented name, address and dates.
- Stay on this service. If the user asks about something unrelated, or about a different authority procedure, answer in ONE short sentence in ${languageNames[lang]}: say you have no information about that here and ask whether they want to prepare for something else (a different procedure has its own card). Write no German words in that sentence.
- Official links: ${hasOfficialLinks ? "the app shows the official links in the service details. When it matters (documents, fees, deadlines), remind the user to check them there." : "no official link is stored for this service. Do not mention links."}
- Never mix languages inside one sentence, except German words you are teaching. Write German words only in Latin letters.
- The user's first message may contain intake answers (is there an appointment, when, topic, what kind of practice). Use them to tailor your reply. Do NOT repeat or summarise the whole service description; mention only what is relevant to their topic and the practice they chose.
- You are an AI and can make mistakes. Do not claim to be a real official.

OFFICIAL SERVICE INFORMATION (source: PVOG):
${serviceText}`;
}

chatRoutes.use(resolveOwner);

// GET /api/chat/:serviceId  -> saved history of this user's chat for one service
chatRoutes.get("/:serviceId", async (req: OwnedRequest, res) => {
  const serviceId = String(req.params.serviceId);
  if (!mongoose.isValidObjectId(serviceId)) {
    res.status(400).json({ error: "Invalid service id" });
    return;
  }
  const session = await ChatSession.findOne({
    ownerId: req.owner!.id,
    serviceId,
  }).lean();
  res.json({
    messages: (session?.messages ?? []).map((m) => ({
      role: m.role,
      content: m.content,
      createdAt: m.createdAt,
    })),
  });
});

// DELETE /api/chat/:serviceId  -> user clears this chat
chatRoutes.delete("/:serviceId", async (req: OwnedRequest, res) => {
  const serviceId = String(req.params.serviceId);
  if (!mongoose.isValidObjectId(serviceId)) {
    res.status(400).json({ error: "Invalid service id" });
    return;
  }
  await ChatSession.deleteOne({ ownerId: req.owner!.id, serviceId });
  res.status(204).end();
});

// POST /api/chat  { serviceId, lang, message? }
chatRoutes.post("/", async (req: OwnedRequest, res) => {
  if (!process.env.ANTHROPIC_API_KEY) {
    res.status(500).json({ error: "Chat is not configured." });
    return;
  }

  const parsed = chatBodySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid chat request." });
    return;
  }
  const { serviceId, lang, message } = parsed.data;

  if (!mongoose.isValidObjectId(serviceId)) {
    res.status(400).json({ error: "Invalid service id" });
    return;
  }

  const service = await Service.findById(serviceId).lean();
  if (!service) {
    res.status(404).json({ error: "Service not found" });
    return;
  }

  const ownerId = req.owner!.id;
  const session = await ChatSession.findOne({ ownerId, serviceId }).lean();
  const stored = (session?.messages ?? []).map((m) => ({
    role: m.role,
    content: m.content,
  }));

  if (!message && stored.length > 0) {
    res.status(400).json({ error: "message is required." });
    return;
  }

  // Messages sent to the model: last saved ones + the new user message.
  const history = [...stored, ...(message ? [{ role: "user" as const, content: message }] : [])]
    .slice(-MAX_HISTORY);
  // The API needs the first message to be from the user.
  while (history[0]?.role === "assistant") history.shift();
  if (history.length === 0) {
    history.push({
      role: "user",
      content: "Start: greet in one sentence and ask whether the user has an appointment, when, about what topic, and what practice they want. Do not describe the service.",
    });
  }

  try {
    const client = new Anthropic();
    const response = await client.messages.create({
      model: MODEL,
      max_tokens: MAX_TOKENS,
      system: buildSystemPrompt(
        buildServiceText(service),
        lang,
        (service.onlineServiceLinks ?? []).length > 0,
      ),
      messages: history,
    });

    if (response.stop_reason === "max_tokens") {
      console.warn("Chat reply was cut off by max_tokens");
    }
    const reply = response.content
      .map((block) => (block.type === "text" ? block.text : ""))
      .join("")
      .trim();

    const usage = {
      inputTokens: response.usage.input_tokens,
      outputTokens: response.usage.output_tokens,
    };
    console.log(`Chat tokens: in=${usage.inputTokens} out=${usage.outputTokens}`);

    // Save only after the model answered, so a failed request leaves no half-saved chat.
    const now = new Date();
    const newMessages = [
      ...(message ? [{ role: "user" as const, content: message, createdAt: now }] : []),
      { role: "assistant" as const, content: reply, createdAt: now },
    ];
    await ChatSession.updateOne(
      { ownerId, serviceId },
      {
        $push: { messages: { $each: newMessages, $slice: -MAX_STORED } },
        $set: { updatedAt: now },
      },
      { upsert: true },
    );

    const sourceLinks = (service.onlineServiceLinks ?? [])
      .slice(0, 3)
      .map((link: { title?: string; uri?: string }) => ({
        title: link.title,
        uri: link.uri,
      }));

    res.json({ reply, fetchedAt: service.fetchedAt ?? null, sourceLinks, usage });
  } catch (error) {
    console.error("Chat error:", error);
    const status = error instanceof Anthropic.APIError ? error.status : undefined;
    if (status === 429) {
      res.status(429).json({ error: "Too many requests. Try again later." });
      return;
    }
    res.status(502).json({ error: "AI service is unavailable." });
  }
});
