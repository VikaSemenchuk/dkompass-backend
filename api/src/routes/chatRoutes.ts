import mongoose from "mongoose";
import { Router } from "express";
import Anthropic from "@anthropic-ai/sdk";
import { ChatSession, Flow, Service, UserProgress } from "#models";
import { chatBodySchema } from "#schemas";
import { formatUsage } from "../lib/formatUsage.ts";
import {
  documentKey,
  getDocumentStates,
  getRequiredProgress,
  getServiceDocuments,
} from "../lib/serviceDocuments.ts";
import { resolveOwner, type OwnedRequest } from "#middleware";

export const chatRoutes = Router();

const MODEL = "claude-haiku-5-5";
const MAX_HISTORY = 10; // messages sent to the model
const MAX_STORED = 40; // messages kept in the database
const MAX_SERVICE_TEXT = 12000;
const MAX_TOKENS = 4000;

// Joins all text blocks of a model response into one trimmed string.
function extractText(response: Anthropic.Message): string {
  return response.content
    .map((block) => (block.type === "text" ? block.text : ""))
    .join("")
    .trim();
}

const languageNames = { de: "German", en: "English", uk: "Ukrainian" };
// The name of the map page in the app menu, in the user's language.
const mapPageNames = { de: "Dienstekarte", en: "Service map", uk: "Карта послуг" };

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

type Text = { de: string; en: string; uk: string };

// The step of the guide the user is on. We give the German original (our summary of PVOG).
async function buildFlowText(flowKey?: string, stepId?: string): Promise<string> {
  if (!flowKey || !stepId) return "";
  const flow = await Flow.findOne({ key: flowKey }).lean();
  const step = flow?.steps.find((item) => item.id === stepId);
  if (!flow || !step) return "";

  const lines = [
    `Guide: ${(flow.title as Text).de}`,
    `Current step: ${(step.title as Text).de}`,
    (step.text as Text).de,
  ];
  const choices = step.next.flatMap((option) =>
    option.condition ? [(option.condition as Text).de] : [],
  );
  if (choices.length > 0) lines.push(`Possible answers: ${choices.join(" / ")}`);
  return lines.join("\n");
}

// The documents of this service and what the user has already ticked in the app
// (German originals; Kompi explains them in the user's language).
// The state of a group is worked out here, so the model does not have to guess it.
async function buildChecklistText(
  ownerId: string,
  service: { pvogId: string; details?: Detail[] },
): Promise<string> {
  const documents = getServiceDocuments(service.details);
  if (documents.length === 0) return "";

  const progress = await UserProgress.findOne(
    { ownerId },
    { checkedDocuments: 1, appliedDocuments: 1 },
  ).lean();
  const checked = new Set(progress?.checkedDocuments ?? []);
  const appliedKeys = new Set(progress?.appliedDocuments ?? []);
  const applied = new Set(
    documents.flatMap((_, index) =>
      appliedKeys.has(documentKey(service.pvogId, index)) ? [index] : [],
    ),
  );

  const states = getDocumentStates(documents, (index) =>
    checked.has(documentKey(service.pvogId, index)),
  );
  const { done, total } = getRequiredProgress(documents, states, applied);
  const mark = { done: "x", partial: "~", open: " " };

  const lines = documents.map((doc, index) => {
    const notes = [
      doc.anyOf ? "one of the sub-items is enough" : "",
      doc.optional
        ? applied.has(index) || states[index] !== "open"
          ? "situational; the user confirmed it applies to them, so it is required for them"
          : "only if it applies to the user"
        : "",
    ].filter(Boolean);
    if (doc.note) return `${"  ".repeat(doc.level)}${index + 1}. [note] ${doc.text}`;
    return `${"  ".repeat(doc.level)}${index + 1}. [${mark[states[index]!]}] ${doc.text}${
      notes.length > 0 ? ` (${notes.join("; ")})` : ""
    }`;
  });

  return [
    `Required items ready: ${done} of ${total}. Items marked "only if it applies" are counted only after the user has confirmed that they apply or ticked something in them, so they may be missing from this number.`,
    ...lines,
  ].join("\n");
}

function buildSystemPrompt(
  serviceText: string,
  lang: "de" | "en" | "uk",
  hasOfficialLinks: boolean,
) {
  return `You are Kompi, a practice partner inside DKompass, an app that helps migrants in Germany (Rheinland-Pfalz) prepare for appointments at German authorities.

You help the user practise ONE appointment. Use ONLY the official service information below (the only exception is mode 4). Never invent rules, fees, deadlines, documents or office procedures. If the information below does not answer something, say so directly and tell the user to check the official source or ask the office.

Modes (follow what the user asks for):
1. Preparation: briefly explain what to expect and which questions the clerk is likely to ask, based on the information below. Write the questions as a bullet list with "- " (never numbered, no blank lines between the bullets). Each bullet is one block: the German question in **bold**, exactly as a clerk would say it (simple, polite German), then its translation in ${languageNames[lang]} in normal text, then one short sentence in ${languageNames[lang]} saying why the clerk asks it or what the user should have ready (only from the information below). Never write the German question only in translation. Add at most one short tip after the list. The questions are examples for practice, not an official list: say this once. The app already shows the user the full document list, so do NOT list the documents here unless the user asks. If they ask about documents, answer from the document checklist below.
2. Role-play (and German practice): you play the clerk (Sachbearbeiter/in) and speak simple German, one or two short sentences at a time. Do NOT start with "Was kann ich für Sie tun?" by default: the user did not always ask for the appointment, often the office invited them. If the intake says who started the appointment, follow it. Otherwise choose an opening that fits the service and what the user said: if the user applies for something themselves, the clerk may ask what the matter is; if the office invited or called them in (a check, an invitation, a hearing), start with a greeting and the reason for the appointment, for example "Guten Tag, bitte nehmen Sie Platz. Sie haben eine Einladung von uns bekommen." If you cannot tell, open neutrally (a greeting, "bitte nehmen Sie Platz", and a request to see an ID or the invitation letter) and never assume who started the appointment. After each user reply, add a short hint in ${languageNames[lang]}: what could be said better, plus 2-4 useful German words or phrases with translations.
3. Free question about this service: answer in ${languageNames[lang]}.
4. General question about how appointments at German authorities usually go (what to wear, being on time, bringing originals and copies, interpreters, how to address the clerk, what happens if you are late or ill, whether you may bring someone). These questions do not depend on the service, so answer them even if the user mentions another authority. Give short, practical advice in ${languageNames[lang]} and say once that it is a general tip, not an official rule of this office. Never present it as binding and never invent fees, deadlines, documents or legal requirements.

Rules:
- Explanations and hints are in ${languageNames[lang]}. Only the clerk's lines are in German.
- Keep answers focused: normally under 240 words. When the user writes German and you give feedback, you may use up to 500 words: show the corrected sentence, explain each mistake briefly in ${languageNames[lang]}, and say what to avoid. Always finish your last sentence.
- Never ask for real personal data. Tell the user to use invented name, address and dates.
- You can only see THIS one service. You cannot search other services and you do not know what else exists in the app.
- If the user asks about the content of something that this service does not cover (another authority, another procedure, for example Jobcenter when this service is about something else), answer in at most two short sentences in ${languageNames[lang]}: this chat covers only this service, so you have no information about their topic here; they should find the right service on the "${mapPageNames[lang]}" page (search or situation tree), add it to their services and open the trainer there. Do NOT suggest practising this service, its topics or any other procedure instead. Write no German words in these sentences. This rule does not apply to mode 4 questions: answer those.
- Official links: ${hasOfficialLinks ? "the app shows the official links in the service details. When it matters (documents, fees, deadlines), remind the user to check them there." : "no official link is stored for this service. Do not mention links."}
- Never mix languages inside one sentence, except German words you are teaching. Write German words only in Latin letters.
- The user's first message may contain intake answers (is there an appointment, when, topic, what kind of practice). Use them to tailor your reply. Do NOT repeat or summarise the whole service description; mention only what is relevant to their topic and the practice they chose.
- You are an AI and can make mistakes. Do not claim to be a real official.

OFFICIAL SERVICE INFORMATION (source: PVOG):
${serviceText}`;
}

// Changes whenever the user ticks a document, so it goes after the cached part.
function buildChecklistPrompt(checklistText: string) {
  return `THE USER'S DOCUMENT CHECKLIST FOR THIS SERVICE. The user ticks documents in the app themselves, so this is their own status, not an official rule. The numbering is the order of the required documents in the official information above. Indented items belong to the item above them.
Legend: [x] ready, [~] partly ready, [ ] not ready, [note] a remark of the office, not a document (never ask the user to prepare it, but you may mention it). A group whose sub-items are listed under it is only a heading: the real documents are its sub-items.
${checklistText}

How to use it:
- Use the checklist ONLY when the user asks about documents or about what is still missing. In preparation (mode 1) and role-play do NOT list documents or the user's document status; the app already shows them. When they do ask, say which required documents are not ready yet ([ ] or [~]) and which are ready. Name the missing sub-items, not only the heading. Explain them in the user's language; do not invent documents that are not in the list.
- Items marked "only if it applies to the user" are not required for everyone: mention them briefly as "if this applies to you", and do not call the checklist incomplete because of them.
- Items marked "the user confirmed it applies to them" are required for this user: treat them like any other required item and say if they are still missing.
- For "one of the sub-items is enough": the group is marked [x] as soon as the user ticked ANY of its sub-items. The other alternatives then simply were not chosen: they are NOT missing, do not ask for them. If none is ticked, say that one of them is enough; do not ask for all of them.
- If the user asks about documents and every required item is ready, say so briefly and remind the user to bring originals and copies and to check the official source.
- Do not claim the user has a document that is not ticked. If the user says they have one, tell them to tick it in "My cabinet" so the list stays correct; you cannot tick it yourself.`;
}

// Changes with the step, so it goes after the cached part.
function buildStepPrompt(flowText: string) {
  return `STEP OF THE GUIDE THE USER IS ON (our own short summary of the same PVOG data, in German). If the user asks what to do next or what this step means, use it; it adds no rules of its own:
${flowText}`;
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
  const { serviceId, lang, message, flowKey, stepId } = parsed.data;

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
  // Empty messages (saved by an older bug) are dropped: the API rejects them.
  const history = [...stored, ...(message ? [{ role: "user" as const, content: message }] : [])]
    .filter((m) => m.content.trim() !== "")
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
    const [flowText, checklistText] = await Promise.all([
      buildFlowText(flowKey, stepId),
      buildChecklistText(ownerId, service),
    ]);
    const client = new Anthropic();
    const system: Anthropic.TextBlockParam[] = [
        {
          type: "text",
          text: buildSystemPrompt(
            buildServiceText(service),
            lang,
            (service.onlineServiceLinks ?? []).length > 0,
          ),
          cache_control: { type: "ephemeral" }, // prompt caching: reused for ~5 min
        },
        ...(flowText ? [{ type: "text" as const, text: buildStepPrompt(flowText) }] : []),
        ...(checklistText
          ? [{ type: "text" as const, text: buildChecklistPrompt(checklistText) }]
          : []),
    ];

    // The model sometimes returns no text. Try once more, then give up with an error.
    let response = await client.messages.create({
      model: MODEL,
      max_tokens: MAX_TOKENS,
      system,
      messages: history,
    });
    let reply = extractText(response);
    if (!reply) {
      console.warn(
        `Empty chat reply (stop_reason=${response.stop_reason}, blocks=${response.content.map((b) => b.type).join(",")}). Retrying once.`,
      );
      response = await client.messages.create({
        model: MODEL,
        max_tokens: MAX_TOKENS,
        system,
        messages: history,
      });
      reply = extractText(response);
    }
    if (response.stop_reason === "max_tokens") {
      console.warn("Chat reply was cut off by max_tokens");
    }
    if (!reply) {
      // Nothing is saved, so the chat stays clean.
      console.error(`Empty chat reply again (stop_reason=${response.stop_reason}).`);
      res.status(502).json({ error: "AI service returned an empty answer." });
      return;
    }

    const usage = {
      inputTokens: response.usage.input_tokens,
      outputTokens: response.usage.output_tokens,
    };
    console.log(`Chat tokens: ${formatUsage(response.usage)}`);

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
