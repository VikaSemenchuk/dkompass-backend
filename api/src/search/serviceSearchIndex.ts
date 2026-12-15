import { Service, ServiceTranslation } from "#models";

export type SearchLang = "de" | "en" | "uk";

export interface SearchHit {
  _id: string;
  name: string;
  matchedIn: "title" | "teaser" | "text";
  // Short piece of the card text around the first found word (not for title hits).
  snippet?: string;
}

interface IndexEntry {
  id: string;
  name: string;
  title: string;
  teaser: string;
  body: string;
  // Plain (not lowercased) text, used to cut snippets for the user.
  teaserText: string;
  bodyText: string;
}

const CACHE_TTL_MS = 10 * 60 * 1000;
const MAX_RESULTS = 20;

const TEXT_KEYS = new Set(["title", "text", "textValue", "name"]);

export function normalize(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "");
}

function stripHtml(text: string): string {
  return text
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\s+/g, " ")
    .trim();
}

// Collects every human-readable string from PVOG's nested `details` structure.
function collectText(value: unknown, out: string[] = []): string[] {
  if (typeof value === "string") {
    out.push(value);
  } else if (Array.isArray(value)) {
    for (const item of value) collectText(item, out);
  } else if (value && typeof value === "object") {
    for (const [key, child] of Object.entries(value)) {
      if (typeof child === "string") {
        if (TEXT_KEYS.has(key)) out.push(child);
      } else {
        collectText(child, out);
      }
    }
  }
  return out;
}

function toPlainText(parts: unknown[]): string {
  return parts
    .flatMap((part) => collectText(part))
    .map(stripHtml)
    .join(" ");
}

/** Like normalize(), but keeps a map from each normalized char to its original index. */
function normalizeWithMap(text: string): { norm: string; map: number[] } {
  let norm = "";
  const map: number[] = [];
  for (let i = 0; i < text.length; i += 1) {
    const piece = normalize(text.charAt(i));
    for (let j = 0; j < piece.length; j += 1) {
      norm += piece.charAt(j);
      map.push(i);
    }
  }
  return { norm, map };
}

const SNIPPET_BEFORE = 50;
const SNIPPET_AFTER = 90;

/** Cuts a short piece of `text` around the first occurrence of any word. */
function makeSnippet(text: string, words: string[]): string | undefined {
  const { norm, map } = normalizeWithMap(text);
  let bestIndex = -1;
  for (const word of words) {
    const index = norm.indexOf(word);
    if (index !== -1 && (bestIndex === -1 || index < bestIndex)) {
      bestIndex = index;
    }
  }
  if (bestIndex === -1) return undefined;

  const origin = map[bestIndex] ?? 0;
  const start = Math.max(0, origin - SNIPPET_BEFORE);
  const end = Math.min(text.length, origin + SNIPPET_AFTER);
  let piece = text.slice(start, end);
  // Do not start in the middle of a word.
  if (start > 0) {
    const firstSpace = piece.indexOf(" ");
    if (firstSpace !== -1 && firstSpace < origin - start) {
      piece = piece.slice(firstSpace + 1);
    }
  }
  piece = piece.trim();
  return `${start > 0 ? "… " : ""}${piece}${end < text.length ? " …" : ""}`;
}

async function buildIndex(lang: SearchLang): Promise<IndexEntry[]> {
  const services = await Service.find(
    {},
    { name: 1, teaser: 1, description: 1, details: 1, synonyms: 1 },
  ).lean();

  const translations =
    lang === "de"
      ? []
      : await ServiceTranslation.find({ lang }).lean();
  const translationById = new Map(
    translations.map((item) => [String(item.serviceId), item]),
  );

  return services.map((service) => {
    const translation = translationById.get(String(service._id));
    const name = translation?.name || service.name;
    const teaserText = toPlainText([
      service.teaser,
      // `synonyms` comes from PVOG and is not declared in the schema.
      (service as Record<string, unknown>).synonyms,
      translation?.teaser,
    ]);
    const bodyText = toPlainText([
      service.description,
      service.details,
      translation?.description,
      translation?.details,
    ]);
    
    return {
      id: String(service._id),
      name,
      title: normalize(`${service.name} ${translation?.name ?? ""}`),
      teaser: normalize(teaserText),
      body: normalize(bodyText),
      teaserText,
      bodyText,
    };
  });
}

const cache = new Map<
  SearchLang,
  { builtAt: number; entries: Promise<IndexEntry[]> }
>();

function getIndex(lang: SearchLang): Promise<IndexEntry[]> {
  const cached = cache.get(lang);
  if (cached && Date.now() - cached.builtAt < CACHE_TTL_MS) {
    return cached.entries;
  }
  const entries = buildIndex(lang);
  cache.set(lang, { builtAt: Date.now(), entries });
  entries.catch(() => cache.delete(lang));
  return entries;
}

/** Every word must appear. Title matches rank above teaser, above full text. */
export async function searchServices(
  query: string,
  lang: SearchLang,
): Promise<SearchHit[]> {
  const words = normalize(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];

  const entries = await getIndex(lang);
  const hits: Array<SearchHit & { score: number }> = [];

  for (const entry of entries) {
    const inAll = (text: string) => words.every((word) => text.includes(word));
    if (inAll(entry.title)) {
      hits.push({ _id: entry.id, name: entry.name, matchedIn: "title", score: 3 });
    } else if (inAll(`${entry.title} ${entry.teaser}`)) {
      hits.push({
        _id: entry.id,
        name: entry.name,
        matchedIn: "teaser",
        snippet: makeSnippet(entry.teaserText, words),
        score: 2,
      });
    } else if (inAll(`${entry.title} ${entry.teaser} ${entry.body}`)) {
      hits.push({
        _id: entry.id,
        name: entry.name,
        matchedIn: "text",
        snippet:
          makeSnippet(entry.bodyText, words) ??
          makeSnippet(entry.teaserText, words),
        score: 1,
      });
    }
  }

  return hits
    .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name))
    .slice(0, MAX_RESULTS)
    .map(({ _id, name, matchedIn, snippet }) => ({
      _id,
      name,
      matchedIn,
      ...(snippet ? { snippet } : {}),
    }));
}

/** Id and name of every service in the given language (for the help chat catalogue). */
export async function listServiceNames(
  lang: SearchLang,
): Promise<Array<{ _id: string; name: string }>> {
  const entries = await getIndex(lang);
  return entries.map((entry) => ({ _id: entry.id, name: entry.name }));
}
