/**
 * The job brief: the "At a glance" rows chosen for one job (owner, 2026-11-25: "shouldnt this section be more
 * adaptive/custom to the job? many of these seem hard-coded and not specific to this job").
 *
 * A small text model reads what Fullshift already holds about the job (the site's sentence and success rule, the video
 * reading's kind, object, other items and which estimates it made, the site's quick answers and the catalog of quick
 * questions) and names three to six facts that most decide whether a deployment company can do THIS job, each with the
 * one place its value comes from (`server/agents/tasks/job-brief.ts`, `server/utils/jobBrief.ts`). It never writes a
 * value. Every value a company reads is written by the code here, from evidence on the job record:
 *
 * - `site_answer`: the site's answer to a catalog quick question, in the catalog's own words (`jobFactLabel`);
 * - `video_estimate`: Fullshift's estimate from the video reading, formatted from its stored numbers and marked
 *   "estimated from the video";
 * - `site_sentence`: a few words quoted from the site's own sentence, shown only while they still are in it and are not
 *   all or nearly all of it (the page shows the whole sentence just above);
 * - `ask_site`: a question of the brief's own, asked on the site's job page with "Not sure" added; the choice the site
 *   tapped, else "Not stated".
 *
 * The model's words (labels, questions, choices) and the site's quoted words are screened for the site's identity, as
 * every model reading of the site's video and sentence is, before a company reads them (`server/utils/companyJobPage.ts`).
 * A brief with fewer than three rows that can be shown is not used: the catalog's rows are shown instead
 * (`fitSummary` in `companyJobPage.ts`).
 *
 * The site's quick questions adapt to its job (owner, 2026-11-30): the brief is written at posting from the site's
 * description and place, before any video, and its questions are among the site's optional ones on its job page
 * (`jobPageQuestions` in `client/src/lib/adaptiveTaps.ts`); the same call reads what the description states of the facts
 * offer matching reads, so the site is not asked them (owner, 2026-12-02; `descriptionFacts.ts`, kept on the server).
 * So the code also keeps, each checked here: at most five rows that ask the site; a
 * short line under each of its own questions saying why companies ask it (`why`); at most two follow-ups in all, each on
 * one of its own questions and asked only once the site taps one of the choices it names (`follow_up`); for a job with
 * no video reading, the kind of job and its main object read from the description (`sentenceReading`); a concise
 * title for companies (`title`, owner 2026-11-30), screened like the brief's other words before a company reads it; and
 * the line drawing for the job's picture, from a closed list (`drawing`, owner 2026-12-01; `jobDrawings.ts`).
 */
import type { FitSummaryRow } from "./companyJobPage";
import { sanitizeJobDrawingKind, type JobDrawingKind } from "./jobDrawings";
import { isDescriptionOfferJobType, type DescriptionOfferJobType } from "./pilotOffers";
import {
  CUSTOM_JOB_FACT_CHOICES_MAX, companyBusinessJobFactKeys, CUSTOM_JOB_FACT_ID, JOB_FACT_KEYS, JOB_FACT_SHORT_LABELS, READER_JOB_KINDS,
  isBusinessJobFactKey, isJobFactKey, isSiteJobFactKey, jobFactLabel, sameFactKeys, sanitizeJobFacts, siteJobFactRows, type JobFactKey,
  type JobFacts, type ReaderJobKind,
} from "./jobFacts";

export const JOB_BRIEF_SCHEMA_VERSION = "job_brief.v1";
/** The fewest rows a brief must show to be used, and the most it may hold. */
export const JOB_BRIEF_MIN_ROWS = 3;
export const JOB_BRIEF_MAX_ROWS = 6;
export const JOB_BRIEF_LABEL_MAX = 40;
export const JOB_BRIEF_QUESTION_MAX = 120;
export const JOB_BRIEF_CHOICE_MAX = 40;
export const JOB_BRIEF_QUOTE_MAX = 200;
export const JOB_BRIEF_CHOICES_MIN = 2;
export const JOB_BRIEF_CHOICES_MAX = CUSTOM_JOB_FACT_CHOICES_MAX;
/** A row's id: snake_case, at most 32 characters (the key of its answer under `job_facts.custom`). */
export const JOB_BRIEF_ID = CUSTOM_JOB_FACT_ID;
/** The most rows that ask the site something (a catalog question or one of the brief's own): two to five (owner, 2026-11-30). */
export const JOB_BRIEF_QUESTIONS_MAX = 5;
/** The most follow-ups in one brief, each on one of its own questions. */
export const JOB_BRIEF_FOLLOW_UPS_MAX = 2;
/** The longest line under one of the brief's own questions saying why companies ask it. */
export const JOB_BRIEF_WHY_MAX = 90;
/** The longest name of the job's main object read from the site's description. */
export const JOB_BRIEF_OBJECT_MAX = 60;
/** The longest title for companies (owner, 2026-11-30: "the 'title' can be made more concise by AI"). */
export const JOB_BRIEF_TITLE_MAX = 64;
/** The longest draft of what counts as done (design 2026-12-14): one sentence, as long as a short answer. */
export const JOB_BRIEF_DONE_DRAFT_MAX = 300;

/**
 * The video reading's numeric and closed-list estimates a row may name (`job_estimates` in
 * `server/agents/tasks/site-video-evidence.ts`). Never the free-text ones (the object's name, other items, the basis).
 */
export const JOB_BRIEF_ESTIMATE_FIELDS = ["object_largest_side_m", "object_mass_kg_low", "object_mass_kg_high", "object_surface",
  "pick_to_place_m", "pick_height_m", "place_height_m", "front_clearance_m", "cycle_seconds"] as const;
export type JobBriefEstimateField = (typeof JOB_BRIEF_ESTIMATE_FIELDS)[number];

/** Where a row's value comes from. The model names one; it never writes the value. */
export const JOB_BRIEF_EVIDENCE = ["site_answer", "video_estimate", "site_sentence", "ask_site"] as const;
export type JobBriefEvidence = (typeof JOB_BRIEF_EVIDENCE)[number];

/**
 * One more question on one of the brief's own questions, asked only once the site taps one of the choices in `when`
 * (each exactly one of its question's choices). Its answer is kept under `job_facts.custom` by its own id, as its
 * question's is, and a company reads it as a row of its own under that question.
 */
export type JobBriefFollowUp = { id: string; label: string; when: string[]; question: string; choices: string[]; why?: string };

export type JobBriefRow = { id: string; label: string } & (
  | { evidence: "site_answer"; answer_key: JobFactKey }
  | { evidence: "video_estimate"; estimate_fields: JobBriefEstimateField[] }
  | { evidence: "site_sentence"; quote: string }
  | { evidence: "ask_site"; question: string; choices: string[]; why?: string; follow_up?: JobBriefFollowUp });

/** For a job with no video reading: the kind of job and its main object as the brief read them from the site's description. */
export type JobBriefSentenceReading = { kind: ReaderJobKind | null; object: string | null };

/** The brief as the job record stores it (`job_brief`): its rows, when they were written and from which inputs. */
export interface StoredJobBrief {
  schemaVersion: typeof JOB_BRIEF_SCHEMA_VERSION;
  rows: JobBriefRow[];
  generatedAtIso: string;
  /** The digest of the inputs it was written from (`jobBriefDigest` in `server/utils/jobBrief.ts`); a changed input is a new brief. */
  inputDigest: string;
  /** The kind and object read from the description, for a job written without a video reading; absent otherwise. */
  sentenceReading?: JobBriefSentenceReading;
  /**
   * The more exact kind of job read from the description (folding laundry, sorting, packing and kitting, food portioning:
   * `DESCRIPTION_OFFER_JOB_TYPES`), for a job whose video reading names no kind or only "other"; absent otherwise. A
   * deployment offer that names it fits the job (`pilotJobTypeOf`); the job's questions go by `sentenceReading`'s kind.
   */
  descriptionKind?: DescriptionOfferJobType;
  /** A concise title for companies (`sanitizeJobBriefTitle`); absent when none was kept. */
  title?: string;
  /**
   * The line drawing for the job's picture, chosen by the brief from the closed list and kept by the code's check
   * (`checkJobDrawing` in `jobDrawings.ts`); absent when none was kept, and the pages draw the job by today's rules.
   */
  drawing?: JobDrawingKind;
  /**
   * A one-sentence draft of what counts as done, from the site's own description (design 2026-12-14,
   * `sanitizeJobBriefDoneDraft`), for a job with no success rule when it was written; absent otherwise. Shown only to the
   * site, already typed in its box; it is the job's answer only once the site saves it. No company reads it.
   */
  doneDraft?: string;
}

/* ---------------------------------------------------------------------------------------------- words it may not use */

/**
 * Money, in any form: the packet states no price and asks nothing about a budget. It asks whether the job is approved
 * to go ahead (`funding` in `jobFacts.ts`), a choice with no figure; these words stay refused.
 */
const MONEY = /[$€£¥]|\b(?:prices?|priced|pricing|costs?|costing|budgets?|money|pay|pays|paying|paid|payments?|dollars?|euros?|fees?|quotes?|quoted|quotation|invoices?|roi|payback|return on investment|wages?|salar(?:y|ies)|afford\w*|cheap\w*|expensive|spend\w*|spent|capex|opex|financ\w*|funding|leas(?:e|ed|ing)|rent(?:s|al|ed|ing)?|subscriptions?|purchase\w*|buy(?:s|ing)?|bought)\b/i;
/** The site's identity or a way to reach anyone: a company reads none of it before an introduction the site asks for. */
const IDENTITY = /@|https?:|\bwww\.|\b(?:names?|named|surnames?|address(?:es)?|street|phone|telephone|mobile number|e-?mails?|contacts?|contacted|contacting|website|url|zip|postcode|postal|whatsapp|linkedin|instagram|facebook|twitter|your company|company name|business name|who are you)\b/i;
/** Makers and models of robots: the brief describes the job, never a robot. */
const ROBOT_BRANDS = /\b(?:universal robots|ur ?(?:3|5|10|16|20|30)e?|fanuc|abb|kuka|yaskawa|motoman|kawasaki|denso|epson|st[aä]ubli|nachi|omron|doosan|techman|franka|kinova|rethink|sawyer|baxter|boston dynamics|agility robotics|tesla|optimus|unitree|apptronik|sanctuary ai|figure ai|1x technologies|fetch robotics|locus robotics|otto motors|clearpath|vecna|pickle robot|dexterity|covariant|formic|ocado|geek\+|geekplus|hai robotics|exotec|autostore|berkshire grey|plus one robotics|mujin|osaro|righthand robotics|symbotic|amazon robotics|flexiv|aubo|jaka|dobot|ufactory|xarm|hello robot|ubtech|agibot|galbot)\b/i;

/** Why words may not be in a brief, or null when they may: money, the site's identity or contact details, a robot's make. */
export function jobBriefWordsRefused(text: string): "money" | "identity" | "robot_brand" | null {
  if (MONEY.test(text)) return "money";
  if (IDENTITY.test(text)) return "identity";
  if (ROBOT_BRANDS.test(text)) return "robot_brand";
  return null;
}

/* ------------------------------------------------------------------------------------------------ the row's shape */

// Plain checks, not a schema library: this module is in the site's job page, and the library was a third of its script.
/** A string with every run of spaces read as one and trimmed, of 1 to `max` characters; else null. */
function oneLine(value: unknown, max: number): string | null {
  if (typeof value !== "string") return null;
  const text = value.replace(/\s+/g, " ").trim();
  return text.length >= 1 && text.length <= max ? text : null;
}
/** An array of `min` to `max` strings (every index, holes included, must hold one); else null. */
function stringList(value: unknown, min: number, max: number): string[] | null {
  if (!Array.isArray(value) || value.length < min || value.length > max) return null;
  for (let index = 0; index < value.length; index += 1) if (typeof value[index] !== "string") return null;
  return value.slice();
}
type RowShape = { id: string; label: string } & (
  | { evidence: "site_answer"; answer_key: string }
  | { evidence: "video_estimate"; estimate_fields: string[] }
  | { evidence: "site_sentence"; quote: string }
  | { evidence: "ask_site"; question: string; choices: string[]; why?: unknown; follow_up?: unknown });
/** The row's shape, or null: an object with its id and one-line label, and the fields its kind of evidence needs. */
function rowShape(raw: unknown): RowShape | null {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return null;
  const value = raw as Record<string, unknown>;
  const id = typeof value.id === "string" && JOB_BRIEF_ID.test(value.id) ? value.id : null;
  const label = oneLine(value.label, JOB_BRIEF_LABEL_MAX);
  if (id === null || label === null) return null;
  switch (value.evidence) {
    case "site_answer":
      return typeof value.answer_key === "string" ? { id, label, evidence: "site_answer", answer_key: value.answer_key } : null;
    case "video_estimate": {
      const fields = stringList(value.estimate_fields, 1, JOB_BRIEF_ESTIMATE_FIELDS.length * 2);
      return fields ? { id, label, evidence: "video_estimate", estimate_fields: fields } : null;
    }
    case "site_sentence": {
      const quote = oneLine(value.quote, JOB_BRIEF_QUOTE_MAX);
      return quote === null ? null : { id, label, evidence: "site_sentence", quote };
    }
    case "ask_site": {
      const question = oneLine(value.question, JOB_BRIEF_QUESTION_MAX);
      const choices = stringList(value.choices, JOB_BRIEF_CHOICES_MIN, JOB_BRIEF_CHOICES_MAX + 2);
      return question === null || !choices ? null
        : { id, label, evidence: "ask_site", question, choices, why: value.why, follow_up: value.follow_up };
    }
    default:
      return null;
  }
}

/** A choice the code adds itself: the site's page always offers "Not sure". */
const NOT_SURE_LIKE = /^(?:not sure|unsure|don'?t know|do not know|unknown|n\/a|other)$/i;
const folded = (text: string) => text.replace(/\s+/g, " ").trim().toLowerCase();

/**
 * Whether a quote is in the site's sentence as it is stored now: case aside, and any run of spaces read as one. A quote
 * the sentence no longer holds (the site changed it, or the model reworded it) is never shown.
 */
export function quoteInSentence(quote: string, sentence: string): boolean {
  const needle = folded(quote);
  return needle.length >= 3 && folded(sentence).includes(needle);
}

/**
 * The share of the site's sentence a quote may hold and still be shown as a row of its own. The page and the job
 * summary show the whole sentence just above At a glance, so a row that quotes all or nearly all of it only repeats it
 * (lamp-2, 2026-11-25: "From bedside table to wall shelf" quoted the whole sentence).
 */
export const JOB_BRIEF_QUOTE_MAX_SHARE = 0.8;

/** Whether a quote the sentence holds repeats all or nearly all of it (`JOB_BRIEF_QUOTE_MAX_SHARE`). */
export function quoteRepeatsSentence(quote: string, sentence: string): boolean {
  const whole = folded(sentence).replace(/[.!?]+$/u, "");
  return whole.length > 0 && folded(quote).replace(/[.!?]+$/u, "").length >= JOB_BRIEF_QUOTE_MAX_SHARE * whole.length;
}

/** A capitalised word after the first, which reads as a name (a short acronym in capitals aside). */
function capitalisedInside(text: string): boolean {
  const later = text.replace(/^\s*\S+/, "");
  return [...later.matchAll(/\p{Lu}\p{L}*/gu)].some(match => !/^\p{Lu}{2,3}s?$/u.test(match[0]));
}

/**
 * The line under one of the brief's own questions saying why companies ask it, or null: one line of at most 90
 * characters in sentence case, with no figure (a reason, never a number nobody gave) and no money, identity or robot make.
 */
export function sanitizeWhyLine(raw: unknown): string | null {
  if (typeof raw !== "string" || /[\r\n]/.test(raw)) return null;
  const text = raw.replace(/\s+/g, " ").trim();
  if (!text || text.length > JOB_BRIEF_WHY_MAX || /\p{N}/u.test(text) || capitalisedInside(text) || jobBriefWordsRefused(text)) return null;
  return text;
}

/** Two to four distinct short choices with no refused word, "Not sure" left to the code; null when they are not. */
function cleanChoices(raw: unknown): string[] | null {
  if (!Array.isArray(raw) || raw.length < JOB_BRIEF_CHOICES_MIN || raw.length > JOB_BRIEF_CHOICES_MAX + 2) return null;
  const choices: string[] = [];
  for (const choice of raw) {
    const text = typeof choice === "string" ? choice.replace(/\s+/g, " ").trim() : "";
    if (!text || text.length > JOB_BRIEF_CHOICE_MAX || jobBriefWordsRefused(text)) return null;
    if (NOT_SURE_LIKE.test(text) || choices.some(other => folded(other) === folded(text))) continue;
    choices.push(text);
  }
  return choices.length >= JOB_BRIEF_CHOICES_MIN && choices.length <= JOB_BRIEF_CHOICES_MAX ? choices : null;
}

/**
 * A follow-up on one of the brief's own questions, or null: its own snake_case id (not its question's), a label as a
 * row's label is checked, a question and choices as the row's own are, a why-line when one passes, and `when`: the
 * question's choices that ask it, each one of them exactly (case and spacing aside), kept in the question's words.
 */
export function sanitizeJobBriefFollowUp(raw: unknown, parent: { id: string; choices: readonly string[] }): JobBriefFollowUp | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const value = raw as Record<string, unknown>;
  const line = (text: unknown, max: number) => typeof text === "string" ? text.replace(/\s+/g, " ").trim() : "";
  const id = typeof value.id === "string" ? value.id : "";
  if (!JOB_BRIEF_ID.test(id) || id === parent.id) return null;
  const label = line(value.label, JOB_BRIEF_LABEL_MAX), question = line(value.question, JOB_BRIEF_QUESTION_MAX);
  if (!label || label.length > JOB_BRIEF_LABEL_MAX || /\p{N}/u.test(label) || jobBriefWordsRefused(label)) return null;
  if (!question || question.length > JOB_BRIEF_QUESTION_MAX || jobBriefWordsRefused(question)) return null;
  const choices = cleanChoices(value.choices);
  if (!choices) return null;
  const when = (Array.isArray(value.when) ? value.when : []).flatMap(item => {
    const match = typeof item === "string" ? parent.choices.find(choice => folded(choice) === folded(item)) : undefined;
    return match ? [match] : [];
  }).filter((choice, index, list) => list.indexOf(choice) === index);
  if (!when.length || when.length >= parent.choices.length) return null;
  const why = sanitizeWhyLine(value.why);
  return { id, label, when, question, choices, ...(why ? { why } : {}) };
}

/**
 * The kinds the brief may name as `job_kind`: the video reading's own, and the four more exact ones an offer can name
 * (`DESCRIPTION_OFFER_JOB_TYPES`). Each of the four is a narrower case of one of the reading's kinds, which chooses the
 * job's questions as before: folding and portioning are work done to the object ("other"), sorting and packing are
 * picking and placing.
 */
export const JOB_BRIEF_KINDS = [...READER_JOB_KINDS, "laundry_folding", "sorting", "packing_kitting", "food_portioning"] as const;
const READER_KIND_OF: Readonly<Record<DescriptionOfferJobType, ReaderJobKind>> = {
  laundry_folding: "other", sorting: "pick_and_place", packing_kitting: "pick_and_place", food_portioning: "other",
};
/** The brief's `job_kind` as the reading's kind it is a case of; the reading's own kinds as they are; null for anything else. */
export function readerKindOfBriefKind(value: unknown): ReaderJobKind | null {
  if (isDescriptionOfferJobType(value)) return READER_KIND_OF[value];
  return (READER_JOB_KINDS as readonly unknown[]).includes(value) ? value as ReaderJobKind : null;
}
/** The brief's `job_kind` when it is one of the four more exact kinds, else null. */
export const sanitizeDescriptionKind = (value: unknown): DescriptionOfferJobType | null => isDescriptionOfferJobType(value) ? value : null;

/**
 * The kind of job and its main object as the brief read them from the site's description, for a job with no video
 * reading; null when neither passes. The kind is one the video reading can give (`READER_JOB_KINDS`). The object is a
 * short noun phrase in lower case, with no figure and no refused word, that the description holds (case and spacing
 * aside), so it names nothing the site did not write.
 */
export function sanitizeSentenceReading(raw: { kind?: unknown; object?: unknown }, sentence: string): JobBriefSentenceReading | null {
  const kind = (READER_JOB_KINDS as readonly unknown[]).includes(raw.kind) ? raw.kind as ReaderJobKind : null;
  const text = typeof raw.object === "string" ? raw.object.replace(/\s+/g, " ").trim() : "";
  const object = text.length >= 2 && text.length <= JOB_BRIEF_OBJECT_MAX && !/\p{Lu}|\p{N}/u.test(text) && /\p{L}/u.test(text)
    && !jobBriefWordsRefused(text) && quoteInSentence(text, sentence) ? text : null;
  return kind || object ? { kind, object } : null;
}

/**
 * A concise title for the job as companies read it ("Move sealed cartons from conveyor to cart"), or null: one line of
 * three to 64 characters in sentence case, beginning with a letter, with no figure (none the site did not give), no
 * closing full stop, and no money, identity or robot make. The site's identity is screened on the company's page.
 */
/**
 * A draft of what counts as done as the brief may hold it, or null: one line, at most `JOB_BRIEF_DONE_DRAFT_MAX`
 * characters, and no money, identity or robot make (`jobBriefWordsRefused`).
 */
export function sanitizeJobBriefDoneDraft(raw: unknown): string | null {
  if (typeof raw !== "string" || /[\r\n]/.test(raw)) return null;
  const text = raw.replace(/\s+/g, " ").trim();
  if (text.length < 3 || text.length > JOB_BRIEF_DONE_DRAFT_MAX || jobBriefWordsRefused(text)) return null;
  return text;
}

export function sanitizeJobBriefTitle(raw: unknown): string | null {
  if (typeof raw !== "string" || /[\r\n]/.test(raw)) return null;
  const text = raw.replace(/\s+/g, " ").trim().replace(/[.]+$/u, "").trim();
  if (text.length < 3 || text.length > JOB_BRIEF_TITLE_MAX || !/^\p{Lu}/u.test(text) || /\p{N}/u.test(text) || capitalisedInside(text)
    || jobBriefWordsRefused(text)) return null;
  return text;
}

/**
 * One row as the brief may hold it, or null. Every check is plain code: a snake_case id of at most 32 characters, a
 * one-line label of at most 40 characters with no figure in it (a label names a fact; the value is the code's), no
 * money, identity or robot make in any of the model's words, a catalog key the catalog has, estimate fields from the
 * reading's own list (and, when `context.estimates` is given, only those the reading made), a quote the site's sentence
 * holds (when `context.sentence` is given), and a question of at most 120 characters with two to four distinct choices
 * of at most 40 characters, "Not sure" aside (the code adds it).
 */
export function sanitizeJobBriefRow(raw: unknown, context: { sentence?: string; estimates?: ReadonlySet<JobBriefEstimateField> } = {}):
  JobBriefRow | null {
  const row = rowShape(raw);
  if (!row) return null;
  if (/\p{N}/u.test(row.label) || jobBriefWordsRefused(row.label)) return null;
  const base = { id: row.id, label: row.label };
  switch (row.evidence) {
    case "site_answer":
      // Never one of the five about the site, and never one of the four business questions (when, approved, the site's part in
      // the decision, people on a job): the fixed taps ask them of every job, and they are never in the brief's rows.
      return isJobFactKey(row.answer_key) && !isSiteJobFactKey(row.answer_key) && !isBusinessJobFactKey(row.answer_key) ? { ...base, evidence: "site_answer", answer_key: row.answer_key } : null;
    case "video_estimate": {
      const known = [...new Set(row.estimate_fields)].filter((field): field is JobBriefEstimateField =>
        (JOB_BRIEF_ESTIMATE_FIELDS as readonly string[]).includes(field) && (!context.estimates || context.estimates.has(field as JobBriefEstimateField)));
      return known.length ? { ...base, evidence: "video_estimate", estimate_fields: known } : null;
    }
    case "site_sentence":
      if (jobBriefWordsRefused(row.quote) === "money" || jobBriefWordsRefused(row.quote) === "robot_brand") return null;
      if (context.sentence !== undefined && !quoteInSentence(row.quote, context.sentence)) return null;
      return { ...base, evidence: "site_sentence", quote: row.quote };
    case "ask_site": {
      if (jobBriefWordsRefused(row.question)) return null;
      const choices = cleanChoices(row.choices);
      if (!choices) return null;
      // A why-line or a follow-up that does not pass is left out; the question stays.
      const why = sanitizeWhyLine(row.why);
      const followUp = row.follow_up === undefined ? null : sanitizeJobBriefFollowUp(row.follow_up, { id: row.id, choices });
      return { ...base, evidence: "ask_site", question: row.question, choices, ...(why ? { why } : {}),
        ...(followUp ? { follow_up: followUp } : {}) };
    }
  }
}

/**
 * The rows of a model's answer, or of a stored brief, that may be used: each one checked (`sanitizeJobBriefRow`), the
 * first of any repeated id and the first row for each catalog question kept, at most six, in the model's order; of them
 * at most five ask the site (`JOB_BRIEF_QUESTIONS_MAX`), and at most two carry a follow-up (`JOB_BRIEF_FOLLOW_UPS_MAX`).
 */
export function sanitizeJobBriefRows(raw: unknown, context: { sentence?: string; estimates?: ReadonlySet<JobBriefEstimateField> } = {}):
  JobBriefRow[] {
  if (!Array.isArray(raw)) return [];
  const rows: JobBriefRow[] = [];
  const ids = new Set<string>();
  let asks = 0, followUps = 0;
  for (const item of raw.slice(0, JOB_BRIEF_MAX_ROWS * 3)) {
    if (rows.length >= JOB_BRIEF_MAX_ROWS) break;
    let row = sanitizeJobBriefRow(item, context);
    if (!row || ids.has(row.id)) continue;
    const key = row.evidence === "site_answer" ? row.answer_key : null;
    if (key && rows.some(other => other.evidence === "site_answer" && other.answer_key === key)) continue;
    // At most five rows ask the site, and at most two follow-ups in all, each with an id no other row or follow-up has.
    const asksSite = row.evidence === "site_answer" || row.evidence === "ask_site";
    if (asksSite && asks >= JOB_BRIEF_QUESTIONS_MAX) continue;
    // A follow-up whose id another row or follow-up has is left out (an answer under that id would mean two things).
    if (row.evidence === "ask_site" && row.follow_up && (followUps >= JOB_BRIEF_FOLLOW_UPS_MAX || ids.has(row.follow_up.id))) {
      const { follow_up: _dropped, ...rest } = row;
      row = rest;
    }
    if (row.evidence === "ask_site" && row.follow_up) { followUps += 1; ids.add(row.follow_up.id); }
    if (asksSite) asks += 1;
    ids.add(row.id);
    rows.push(row);
  }
  return rows;
}

/** A stored `job_brief`, or null when it is not one: its rows checked again, as any stored value is untrusted. */
export function sanitizeStoredJobBrief(value: unknown): StoredJobBrief | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const raw = value as Record<string, unknown>;
  if (raw.schemaVersion !== JOB_BRIEF_SCHEMA_VERSION || typeof raw.inputDigest !== "string" || !/^[a-f0-9]{64}$/.test(raw.inputDigest)) return null;
  const generatedAtIso = typeof raw.generatedAtIso === "string" && !Number.isNaN(Date.parse(raw.generatedAtIso)) ? raw.generatedAtIso : "";
  const stored = raw.sentenceReading && typeof raw.sentenceReading === "object" ? raw.sentenceReading as Record<string, unknown> : null;
  // The object was checked against the description it was read from when it was written; here its shape again.
  const sentenceReading = stored ? sanitizeSentenceReading(stored, typeof stored.object === "string" ? stored.object : "") : null;
  const title = sanitizeJobBriefTitle(raw.title);
  const drawing = sanitizeJobDrawingKind(raw.drawing);
  const descriptionKind = sanitizeDescriptionKind(raw.descriptionKind);
  const doneDraft = sanitizeJobBriefDoneDraft(raw.doneDraft);
  return { schemaVersion: JOB_BRIEF_SCHEMA_VERSION, rows: sanitizeJobBriefRows(raw.rows), generatedAtIso, inputDigest: raw.inputDigest,
    ...(sentenceReading ? { sentenceReading } : {}), ...(descriptionKind ? { descriptionKind } : {}), ...(title ? { title } : {}),
    ...(drawing ? { drawing } : {}), ...(doneDraft ? { doneDraft } : {}) };
}

/* ------------------------------------------------------------------------------------------- values, written by code */

/** The video reading's estimates in SI, as the server reads them from the stored reading (`videoEvidence` in `siteRobotFit.ts`). */
export interface JobBriefEstimates {
  largestSideM: number | null;
  massKg: { low: number; high: number } | null;
  surface: "matte" | "shiny" | "transparent" | "mixed" | null;
  pickToPlaceM: number | null;
  pickHeightM: number | null;
  placeHeightM: number | null;
  frontClearanceM: number | null;
  cycleSeconds: number | null;
}

/** The estimate fields the reading made, for the model's input and for checking its answer. */
export function estimateFieldsMade(estimates: JobBriefEstimates | null | undefined): JobBriefEstimateField[] {
  if (!estimates) return [];
  const made: Array<[JobBriefEstimateField, boolean]> = [
    ["object_largest_side_m", estimates.largestSideM !== null], ["object_mass_kg_low", estimates.massKg !== null],
    ["object_mass_kg_high", estimates.massKg !== null], ["object_surface", estimates.surface !== null],
    ["pick_to_place_m", estimates.pickToPlaceM !== null], ["pick_height_m", estimates.pickHeightM !== null],
    ["place_height_m", estimates.placeHeightM !== null], ["front_clearance_m", estimates.frontClearanceM !== null],
    ["cycle_seconds", estimates.cycleSeconds !== null],
  ];
  return made.filter(([, present]) => present).map(([field]) => field);
}

/** A length as a site says it: centimetres below a metre, metres with one decimal above (as `lengthText` on the server). */
const length = (metres: number) => metres < 1 ? `${Math.round(metres * 100)} cm` : `${Number(metres.toFixed(1))} m`;
/** A weight, or a range of weights: grams below a kilogram, one decimal below ten kilograms, whole kilograms above. */
function weight(low: number, high: number): string {
  const grams = high < 1;
  const figure = (kg: number) => grams ? String(Math.round(kg * 1000)) : kg < 10 ? String(Number(kg.toFixed(1))) : String(Math.round(kg));
  const [from, to] = [figure(low), figure(high)];
  return `about ${from === to ? from : `${from} to ${to}`} ${grams ? "g" : "kg"}`;
}
const SURFACE_WORDS: Readonly<Record<NonNullable<JobBriefEstimates["surface"]>, string>> = {
  matte: "matte surface", shiny: "shiny surface", transparent: "transparent", mixed: "mixed surfaces",
};

/**
 * The estimates a row names, in fixed words and a fixed order, from the stored numbers: "About 45 cm on its longest
 * side, about 8 to 11 kg". Only fields the reading made are said; null when it made none of them (the row is then not
 * shown). Never a number the reading did not give.
 */
export function estimateInWords(fields: readonly JobBriefEstimateField[], estimates: JobBriefEstimates | null | undefined): string | null {
  if (!estimates) return null;
  const named = new Set(fields);
  const parts: string[] = [];
  if (named.has("object_largest_side_m") && estimates.largestSideM !== null) parts.push(`about ${length(estimates.largestSideM)} on its longest side`);
  if ((named.has("object_mass_kg_low") || named.has("object_mass_kg_high")) && estimates.massKg)
    parts.push(weight(estimates.massKg.low, estimates.massKg.high));
  if (named.has("object_surface") && estimates.surface) parts.push(SURFACE_WORDS[estimates.surface]);
  if (named.has("pick_to_place_m") && estimates.pickToPlaceM !== null) parts.push(`moved about ${length(estimates.pickToPlaceM)}`);
  if (named.has("pick_height_m") && estimates.pickHeightM !== null)
    parts.push(estimates.pickHeightM === 0 ? "picked up from the floor" : `picked up about ${length(estimates.pickHeightM)} above the floor`);
  if (named.has("place_height_m") && estimates.placeHeightM !== null)
    parts.push(estimates.placeHeightM === 0 ? "put down on the floor" : `put down about ${length(estimates.placeHeightM)} above the floor`);
  if (named.has("front_clearance_m") && estimates.frontClearanceM !== null)
    parts.push(estimates.frontClearanceM === 0 ? "no open floor in front" : `about ${length(estimates.frontClearanceM)} of open floor in front`);
  if (named.has("cycle_seconds") && estimates.cycleSeconds !== null) parts.push(estimates.cycleSeconds < 120
    ? `about ${Math.round(estimates.cycleSeconds)} seconds a cycle` : `about ${Math.round(estimates.cycleSeconds / 60)} minutes a cycle`);
  if (!parts.length) return null;
  const text = parts.join(", ");
  return text[0].toUpperCase() + text.slice(1);
}

/**
 * The model's and the site's words in a brief that a company could read, each once, in row order: every label, every
 * quote and every choice of the brief's own questions (all of them, so one screening pass covers the brief whatever the
 * site taps). The server screens these for the site's identity before a company reads any.
 */
export function jobBriefWords(brief: StoredJobBrief): string[] {
  const words: string[] = [];
  const add = (text: string) => { if (!words.includes(text)) words.push(text); };
  for (const row of brief.rows) {
    add(row.label);
    if (row.evidence === "site_sentence") add(row.quote);
    if (row.evidence === "ask_site") row.choices.forEach(add);
    if (row.evidence === "ask_site" && row.follow_up) { add(row.follow_up.label); row.follow_up.choices.forEach(add); }
  }
  // The title for companies is screened in the same pass (`companyBriefTitle` on the server).
  if (brief.title) add(brief.title);
  return words;
}

/**
 * A brief row as a company reads it, or null when it cannot be shown. `shown` says whether a label, quote or choice
 * passed the screening (`jobBriefWords`). The value is never the model's: the site's answer in the catalog's words, the
 * estimate in fixed words from the stored numbers, the site's quoted words while the sentence still holds them, or the
 * choice the site tapped; "Not sure" and "Not stated" otherwise.
 */
function companyRow(row: JobBriefRow, inputs: JobBriefCompanyInputs, answers: JobFacts | null): FitSummaryRow | null {
  if (!inputs.shown(row.label)) return null;
  const key = `brief:${row.id}` as const;
  switch (row.evidence) {
    case "site_answer": {
      // A fact asked in two ways is read in the way the site answered it (a heaviest item typed, or read from its
      // description, under a "Weight" row).
      const answerKey = answers?.[row.answer_key] ? row.answer_key
        : sameFactKeys(row.answer_key).find(other => answers?.[other]) ?? row.answer_key;
      const code = answers?.[answerKey];
      const estimateBelow = inputs.estimated?.has(row.answer_key) ? { estimateBelow: true } : {};
      const base = { key: answerKey, label: row.label, source: "site" as const };
      if (code === "unsure") return { ...base, value: null, state: "unsure", ...estimateBelow };
      const label = code ? jobFactLabel(answerKey, code) : null;
      return label ? { ...base, value: label, state: "stated" } : { ...base, value: null, state: "not_stated", ...estimateBelow };
    }
    case "video_estimate": {
      const value = estimateInWords(row.estimate_fields, inputs.estimates);
      return value ? { key, label: row.label, value, state: "from_video", source: "video_estimate" } : null;
    }
    case "site_sentence":
      // A quote of nearly the whole sentence only repeats what the page shows above At a glance: the row is left out.
      return quoteInSentence(row.quote, inputs.sentence) && !quoteRepeatsSentence(row.quote, inputs.sentence)
        && inputs.shown(row.quote) ? { key, label: row.label, value: row.quote, state: "stated", source: "site_sentence" } : null;
    case "ask_site": {
      const answer = answers?.custom?.[row.id];
      const base = { key, label: row.label, source: "site" as const };
      if (answer === "unsure") return { ...base, value: null, state: "unsure" };
      if (typeof answer !== "number") return { ...base, value: null, state: "not_stated" };
      const choice = row.choices[answer];
      // A choice the site tapped that cannot be shown leaves the row out: never "Not stated" for an answer it gave.
      return choice !== undefined && inputs.shown(choice) ? { ...base, value: choice, state: "stated" } : null;
    }
  }
}

export interface JobBriefCompanyInputs {
  /** The site's stored quick answers (`job_facts`), with the brief's own under `custom`. */
  facts: unknown;
  /** The video reading's estimates, as stored. */
  estimates: JobBriefEstimates | null;
  /** The site's sentence as it is stored now, for the quotes. */
  sentence: string;
  /** The catalog questions whose Fullshift estimate the packet facts show (`packetFactsForCompany`). */
  estimated?: ReadonlySet<JobFactKey>;
  /** Whether screened words may be shown: a label, a quote or a choice. */
  shown: (words: string) => boolean;
  /** The row naming the job's object from the video reading, shown first as the catalog's rows show it. */
  objectRow?: FitSummaryRow | null;
}

/**
 * The fit summary from the job's brief, or null when fewer than three of its rows can be shown (the caller then shows
 * the catalog's rows, `fitSummary`). The object from the video first, as the catalog's rows have it; then the brief's
 * rows in its order; then any other catalog question the site answered (never "Not sure"), so no answer it gave is lost.
 */
export function jobBriefFitSummary(brief: StoredJobBrief | null, inputs: JobBriefCompanyInputs): FitSummaryRow[] | null {
  if (!brief) return null;
  const answers = sanitizeJobFacts(inputs.facts);
  const shown = brief.rows.map(row => ({ row, shown: companyRow(row, inputs, answers) }));
  if (shown.filter(item => item.shown !== null).length < JOB_BRIEF_MIN_ROWS) return null;
  // A follow-up is read under its question, only once the site tapped a choice that asks it.
  const rows = shown.flatMap(({ row, shown: item }): FitSummaryRow[] => {
    if (!item) return [];
    const follow = row.evidence === "ask_site" ? row.follow_up : undefined;
    const tapped = row.evidence === "ask_site" ? answers?.custom?.[row.id] : undefined;
    if (!follow || typeof tapped !== "number" || !follow.when.includes(row.evidence === "ask_site" ? row.choices[tapped] : "")) return [item];
    const followRow = companyRow({ id: follow.id, label: follow.label, evidence: "ask_site", question: follow.question, choices: follow.choices },
      inputs, answers);
    return followRow ? [item, followRow] : [item];
  });
  // The questions the rows read, in either of a fact's two ways (a row may read the other way's answer).
  const asked = new Set([...brief.rows.flatMap(row => row.evidence === "site_answer" ? [row.answer_key] : []),
    ...rows.flatMap(row => isJobFactKey(row.key) ? [row.key] : [])]);
  const extra = JOB_FACT_KEYS.filter(key => !asked.has(key) && !isBusinessJobFactKey(key) && !isSiteJobFactKey(key) && answers?.[key]
    && answers[key] !== "unsure").flatMap(key => {
    const label = jobFactLabel(key, answers![key]!);
    return label ? [{ key, label: JOB_FACT_SHORT_LABELS[key], value: label, state: "stated" as const, source: "site" as const }] : [];
  });
  // The four business questions (`BUSINESS_JOB_FACT_KEYS`, owner 2026-12-07) last, as the catalog's rows have them: each
  // answered one stated, "Not sure" as such, and a skipped one named as not stated. Values are the site's own answers in the
  // catalog's words, never the brief's.
  // Then where else the job is done, and how many others when that answer asks it (design 2026-12-14).
  const business = companyBusinessJobFactKeys(answers).filter(key => !asked.has(key)).map((key): FitSummaryRow => {
    const code = answers?.[key];
    const label = code && code !== "unsure" ? jobFactLabel(key, code) : null;
    return { key, label: JOB_FACT_SHORT_LABELS[key], value: label, state: code === "unsure" ? "unsure" : label ? "stated" : "not_stated",
      source: "site" };
  });
  // Then the five about the site (`SITE_JOB_FACT_KEYS`), each only once given.
  const site = siteJobFactRows(answers).filter(row => !asked.has(row.key)).map((row): FitSummaryRow => ({ ...row, source: "site" }));
  return [...(inputs.objectRow ? [inputs.objectRow] : []), ...rows, ...extra, ...business, ...site];
}

/**
 * The rows a brief would show without any screening, for the site's own page: whether the brief is used at all, so the
 * site is asked the brief's questions exactly when a company is shown the brief's rows (screening aside).
 */
export function jobBriefShowable(brief: StoredJobBrief | null, inputs: Pick<JobBriefCompanyInputs, "estimates" | "sentence">): boolean {
  if (!brief) return false;
  // The four business questions are named on every page (as not stated when skipped), so they do not make a brief showable.
  const rows = jobBriefFitSummary(brief, { ...inputs, facts: null, shown: () => true }) ?? [];
  return rows.filter(row => !(isJobFactKey(row.key) && isBusinessJobFactKey(row.key))).length >= JOB_BRIEF_MIN_ROWS;
}

/* ------------------------------------------------------------------------------------- the questions the site is asked */

/** A follow-up as the site's page receives it: asked once the site taps a choice whose index is in `on`. */
export type JobBriefFollowUpQuestion = { id: string; question: string; choices: string[]; why?: string; on: number[] };

/** One question on the site's job page: a catalog question by its key, or one of the brief's own with its choices. */
export type JobBriefQuestion = { kind: "catalog"; key: JobFactKey }
  | { kind: "custom"; id: string; question: string; choices: string[]; why?: string; followUp?: JobBriefFollowUpQuestion };

/** The questions a brief asks the site, in its order: the catalog questions it reads answers from, and its own. */
export function jobBriefQuestions(brief: StoredJobBrief): JobBriefQuestion[] {
  return brief.rows.flatMap((row): JobBriefQuestion[] => row.evidence === "site_answer" ? [{ kind: "catalog", key: row.answer_key }]
    : row.evidence === "ask_site" ? [{ kind: "custom", id: row.id, question: row.question, choices: [...row.choices],
      ...(row.why ? { why: row.why } : {}),
      ...(row.follow_up ? { followUp: { id: row.follow_up.id, question: row.follow_up.question, choices: [...row.follow_up.choices],
        ...(row.follow_up.why ? { why: row.follow_up.why } : {}),
        on: row.follow_up.when.map(choice => row.choices.indexOf(choice)).filter(index => index >= 0) } } : {}) }] : []);
}

/**
 * The brief's questions as the site's job page receives them: a short version to key the walk by, the questions, and for
 * a job with no video reading the kind and object the brief read from the description (the catalog's questions name the
 * object, as they name a video reading's).
 */
export interface SiteJobBrief { version: string; questions: JobBriefQuestion[]; reading?: { kind: ReaderJobKind | null; object: string | null; others: string[] } }

/** The site's payload for a current brief (`siteJobBriefOf` on the server). */
export function siteJobBriefPayload(brief: StoredJobBrief): SiteJobBrief {
  return { version: brief.inputDigest.slice(0, 16), questions: jobBriefQuestions(brief),
    ...(brief.sentenceReading ? { reading: { ...brief.sentenceReading, others: [] } } : {}) };
}

/** The status read's `jobBrief`, or null: a short version and well-formed questions only, as any payload is read. */
export function sanitizeSiteJobBrief(value: unknown): SiteJobBrief | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const raw = value as Record<string, unknown>;
  if (typeof raw.version !== "string" || !/^[a-f0-9]{8,64}$/.test(raw.version) || !Array.isArray(raw.questions)) return null;
  const questions: JobBriefQuestion[] = [];
  for (const item of raw.questions.slice(0, JOB_BRIEF_MAX_ROWS)) {
    const question = item as Record<string, unknown> | null;
    if (question?.kind === "catalog" && isJobFactKey(question.key)) {
      if (!questions.some(other => other.kind === "catalog" && other.key === question.key)) questions.push({ kind: "catalog", key: question.key });
      continue;
    }
    if (question?.kind !== "custom") continue;
    const row = sanitizeJobBriefRow({ id: question.id, label: "Question", evidence: "ask_site", question: question.question, choices: question.choices,
      why: question.why });
    if (row?.evidence !== "ask_site" || questions.some(other => other.kind === "custom" && other.id === row.id)) continue;
    const follow = question.followUp as Record<string, unknown> | null | undefined;
    const on = Array.isArray(follow?.on) ? follow!.on.filter((index): index is number => Number.isInteger(index) && (index as number) >= 0
      && (index as number) < row.choices.length) : [];
    const followUp = follow ? sanitizeJobBriefFollowUp({ ...follow, label: "Question", when: on.map(index => row.choices[index]) },
      { id: row.id, choices: row.choices }) : null;
    questions.push({ kind: "custom", id: row.id, question: row.question, choices: row.choices, ...(row.why ? { why: row.why } : {}),
      ...(followUp ? { followUp: { id: followUp.id, question: followUp.question, choices: followUp.choices,
        ...(followUp.why ? { why: followUp.why } : {}), on: followUp.when.map(choice => row.choices.indexOf(choice)) } } : {}) });
  }
  const reading = raw.reading && typeof raw.reading === "object" ? raw.reading as Record<string, unknown> : null;
  const read = reading ? sanitizeSentenceReading(reading, typeof reading.object === "string" ? reading.object : "") : null;
  return { version: raw.version, questions, ...(read ? { reading: { ...read, others: [] } } : {}) };
}
