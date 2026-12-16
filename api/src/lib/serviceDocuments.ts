// Required documents of a service (PVOG detail module with code "08").
// This is the ONE place that decides what counts as "a document" and in which
// order, so the checklist, the API and the chat always agree on the numbers.

type Detail = { code?: string; text?: string; filled?: boolean; placeholder?: boolean };

// level 0 = a normal document, 1 = listed inside another one, and so on.
// anyOf:    a group of which ONE item is enough ("zum Beispiel: Reisepass, Personalausweis").
// optional: only needed in some cases ("wenn Sie selbstständig sind:", "gegebenenfalls ...").
// note:     a remark and not a document (see NOTE_RE).
// anyOf and optional are guessed from the German wording, see markKinds below.
export interface ServiceDocument {
  text: string;
  level: number;
  anyOf: boolean;
  optional: boolean;
  // A remark, not a document: "the office may ask for further documents". No checkbox, not counted.
  note: boolean;
}

function decodeEntities(text: string): string {
  return text
    .replace(/&nbsp;|&#xa0;|&#160;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">");
}

function cleanText(html: string): string {
  return decodeEntities(html.replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
}

// Every <li> is one document, also the nested ones. The text of an outer <li>
// is only its own text (without the nested list), so nothing is repeated.
function extractListItems(html: string): ServiceDocument[] {
  const items: ServiceDocument[] = [];
  // One entry per open <li>. "nested" counts the <ul>/<ol> opened inside it.
  const open: { text: string; slot: number; nested: number }[] = [];
  const tokenRe = /<(\/?)(li|ul|ol)\b[^>]*>|([^<]+)|<[^>]*>/gi;

  for (const [, closing, tag, text] of html.matchAll(tokenRe)) {
    const name = tag?.toLowerCase();
    const current = open[open.length - 1];
    if (name === "li" && !closing) {
      // Reserve the place now, so outer items come before their inner ones.
      open.push({ text: "", slot: items.length, nested: 0 });
      items.push({ text: "", level: open.length - 1, anyOf: false, optional: false, note: false });
    } else if (name === "li") {
      const done = open.pop();
      const item = done ? items[done.slot] : undefined;
      if (done && item) item.text = cleanText(done.text);
    } else if (name && current) {
      current.nested += closing ? -1 : 1; // <ul> or <ol>
    } else if (text && current && current.nested === 0) {
      current.text += text;
    }
  }
  return items.filter((item) => item.text !== "");
}

// No list at all: some services write "- item<br>- item" or one paragraph.
function extractLines(html: string): ServiceDocument[] {
  return html
    .split(/<br\s*\/?>|<\/p>/i)
    .map((line) => cleanText(line).replace(/^[-•–*]\s*/, ""))
    .filter(Boolean)
    .map((text) => ({ text, level: 0, anyOf: false, optional: false, note: false }));
}

// Many services have no real list, only one sentence: "keine", "Sie müssen keine
// Unterlagen einreichen", "Fragen Sie bei der zuständigen Stelle, welche Unterlagen ...".
// That is advice, not a document to tick, so such a service gets no checklist
// (the sentence is still shown in the service information).
const ADVICE_RE = /\b(kein|keine|keinen|keiner)\b|\bUnterlagen\b/i;

function extractAll(html: unknown): ServiceDocument[] {
  if (typeof html !== "string" || !html.trim()) return [];
  const listItems = extractListItems(html);
  return listItems.length > 0 ? listItems : extractLines(html);
}

// Wording that means "one of these is enough" / "only in some cases".
// It is a guess from the German text: most groups are recognised, a few may not be.
const ANY_OF_RE =
  /zum beispiel|beispielsweise|z\.\s?b\.|mindestens ein|eines der|einer der|dienen|identitätsnachweis:|ihrer identität:|ausweisdokument:|personaldokumente?:/i;
const OPTIONAL_RE =
  /^(wenn|falls|bei\b|soweit|sofern|gegebenenfalls|ggf|weitere hilfreiche|zusätzlich|umzug|hatte ein|war ein|erfolgte|für (juristische|natürliche)|im ausland|in deutschland|sonstige|je nachdem)/i;

// Remarks that look like a document in the list but are not one: "the office may ask
// for further documents", "in individual cases ...", "please note ...". Only items
// without sub-items can be remarks. A guess from the German wording, like the two above.
const NOTE_RE = new RegExp(
  [
    "nachford|nachzufordern|anfordern|anforderung weitere|auffordern",
    "im einzelfall|je nach einzelfall|hinzukommen|behält sich",
    "kann\\b.*\\bverlangen|können\\b.*\\bverlangen",
    "^(bitte beachten|es kommt auf)",
    "^weiter\\w*\\s+(unterlagen|dokumente)\\b.*\\b(können|kann|werden)\\b",
    "^(eventuell|gegebenenfalls|ggf\\.?)\\s+weiter\\w*\\s+(unterlagen|dokumente|nachweise)\\s*(,.*)?$",
    // How to hand the documents in (copies, translations, online), not a document itself.
    "^(bitte\\s+)?(fügen|legen|reichen)\\s+sie\\s+(die\\s+|alle\\s+)?(unterlagen|nachweise|dokumente)\\b",
    "^sie\\s+müssen\\s+alle\\s+unterlagen",
    "^(fremdsprachige|ausländische)\\s+(unterlagen|dokumente)",
    "^für\\s+(den|die)\\s+(online-?\\s?antrag|unterlagen\\s+in\\s+nicht)",
    "^von\\s+den\\s+unterlagen\\s+sind\\s+übersetzungen",
    "^im\\s+ausland\\s+angefertigte\\s+übersetzungen",
    "^zeugnisse,\\s+die\\s+in\\s+.*(brauchen|müssen)\\s+nicht\\s+übersetzt",
    "^eine\\s+[\"„“]amtliche\\s+beglaubigung",
  ].join("|"),
  "i",
);

// A group whose sub-groups are cases that exclude each other ("bei neuem Kennzeichen:" /
// "bei Beibehaltung des bisherigen Kennzeichens:"): the user needs only one of them,
// so the group works like "one of these is enough". Groups that list extra cases which can
// all apply together ("zusätzlich ist je nach Einzelfall erforderlich: ...") are left out.
const CASE_RE = /^(bei|im fall|im falle|falls|wenn|sofern)\b/i;
const COMBINABLE_RE = /\b(je nach|zusätzlich|gegebenenfalls|ggf)\b/i;

function hasAlternativeCases(items: ServiceDocument[], index: number): boolean {
  const parent = items[index]!;
  if (COMBINABLE_RE.test(parent.text)) return false;
  let cases = 0;
  for (let i = index + 1; i < items.length && items[i]!.level > parent.level; i += 1) {
    const item = items[i]!;
    const isGroup = (items[i + 1]?.level ?? 0) > item.level;
    if (item.level === parent.level + 1 && isGroup && CASE_RE.test(item.text)) cases += 1;
  }
  return cases >= 2;
}

function markKinds(items: ServiceDocument[]): ServiceDocument[] {
  return items.map((item, index) => {
    const hasChildren = (items[index + 1]?.level ?? 0) > item.level;
    // "zusätzlich eine Vollmacht. Weitere Dokumente kann die IHK ...": a real document with a remark.
    const note =
      !hasChildren && !/^zusätzlich/i.test(item.text) && NOTE_RE.test(item.text);
    return {
      ...item,
      note,
      anyOf:
        hasChildren &&
        (ANY_OF_RE.test(item.text) || hasAlternativeCases(items, index)),
      optional: !note && OPTIONAL_RE.test(item.text),
    };
  });
}

// For German text (the original).
export function extractDocuments(html: unknown): ServiceDocument[] {
  const items = extractAll(html);
  const [only] = items;
  return items.length === 1 && only !== undefined && ADVICE_RE.test(only.text)
    ? []
    : markKinds(items);
}

function documentsText(details: Detail[] | undefined): string | undefined {
  return (details ?? []).find(
    (item) => item.code === "08" && item.filled !== false && !item.placeholder,
  )?.text;
}

// What counts as a document (and its level) is always decided on the GERMAN
// original, so the numbers are the same in every language. `details` may be the
// translated details: then we take the translated texts, but only if the
// translation has the same number of items (otherwise the German ones, to stay safe).
export function getServiceDocuments(
  details: Detail[] | undefined,
  germanDetails: Detail[] | undefined = details,
): ServiceDocument[] {
  const german = extractDocuments(documentsText(germanDetails));
  if (german.length === 0 || details === germanDetails) return german;
  const translated = extractAll(documentsText(details));
  if (translated.length !== german.length) return german;
  // Texts come from the translation, everything else from the German original.
  return german.map((item, index) => ({
    ...item,
    text: translated[index]?.text ?? item.text,
  }));
}

// "<pvogId>:<number of the document>", as stored in UserProgress.checkedDocuments.
export function documentKey(pvogId: string, index: number): string {
  return `${pvogId}:${index}`;
}

// ---------------------------------------------------------------------------
// Ticking rules. Only the LOWEST items (no sub-items) are stored in the database.
// A group is never stored: its box is worked out from its sub-items.
//   - a group is ticked when ALL its sub-items are ticked, "partial" when some are
//   - a click on a group ticks all its sub-items (done in the frontend)
// The counter and the chat are a bit smarter: a group marked "one of these is
// enough" counts as satisfied when any of its sub-items is ticked.
// A copy of this logic is in the frontend (documentTree.ts): keep them equal.
// ---------------------------------------------------------------------------

type DocumentShape = Pick<ServiceDocument, "level" | "anyOf" | "optional" | "note">;
export type DocumentState = "done" | "partial" | "open";

export function getDocumentChildren(docs: DocumentShape[]): number[][] {
  const children: number[][] = docs.map(() => []);
  const stack: number[] = [];
  docs.forEach((doc, index) => {
    // A remark belongs to no group: it is never ticked and never blocks a group.
    if (doc.note) return;
    while (stack.length > 0 && docs[stack[stack.length - 1]!]!.level >= doc.level) {
      stack.pop();
    }
    const parent = stack[stack.length - 1];
    if (parent !== undefined) children[parent]!.push(index);
    stack.push(index);
  });
  return children;
}

export function getDocumentStates(
  docs: DocumentShape[],
  isTicked: (index: number) => boolean,
): DocumentState[] {
  const children = getDocumentChildren(docs);
  const done: boolean[] = [];
  const anyTicked: boolean[] = [];

  // Sub-items always come after their group, so going backwards is enough.
  for (let index = docs.length - 1; index >= 0; index--) {
    const kids = children[index]!;
    if (kids.length === 0) {
      done[index] = isTicked(index);
      anyTicked[index] = done[index]!;
    } else {
      // "One of these is enough": satisfied as soon as one alternative is ticked.
      done[index] = docs[index]!.anyOf
        ? kids.some((kid) => done[kid])
        : kids.every((kid) => done[kid]);
      anyTicked[index] = kids.some((kid) => anyTicked[kid]);
    }
  }
  return docs.map((_, index) =>
    done[index] ? "done" : anyTicked[index] ? "partial" : "open",
  );
}

// The numbers for "2 / 5": every lowest item and every anyOf group counts once.
// Optional items ("only if it applies") are not counted until the user has ticked
// something inside them: ticking tells us that they apply. "skipped" = how many
// optional items are still left out.
export function getRequiredProgress(
  docs: DocumentShape[],
  states: DocumentState[],
  // Optional items the user confirmed "this applies to me": they count like required ones.
  applied: ReadonlySet<number> = new Set(),
): { done: number; total: number; skipped: number } {
  const children = getDocumentChildren(docs);
  let done = 0;
  let total = 0;
  let skipped = 0;
  // optionalRoot = the outermost optional item we are inside of (if any)
  const visit = (index: number, optionalRoot: number | null) => {
    const root = optionalRoot ?? (docs[index]!.optional ? index : null);
    const kids = children[index]!;
    if (kids.length === 0 || docs[index]!.anyOf) {
      if (root !== null && states[root] === "open" && !applied.has(root)) {
        skipped += 1;
        return;
      }
      total += 1;
      if (states[index] === "done") done += 1;
      return;
    }
    kids.forEach((kid) => visit(kid, root));
  };
  const hasParent = new Set(children.flat());
  docs.forEach((doc, index) => {
    if (!hasParent.has(index) && !doc.note) visit(index, null);
  });
  return { done, total, skipped };
}
