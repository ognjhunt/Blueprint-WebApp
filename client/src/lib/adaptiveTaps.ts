/**
 * Which of a site's quick questions are asked, where and in what order (owner, 2026-12-02: "remove friction"; 2026-12-07:
 * the business questions and the brief's own after the fact taps). Pure functions, read by the focused taps after posting
 * (`QuickTaps`) and the job page's quick questions (`JobFacts`).
 *
 * Right after posting, in this order: first at most three fact taps (`postingTapKeys`), only the facts deployment-offer
 * matching reads (`pilotOfferFit.ts`) that are still unknown: the heaviest item, how often, the hours and the size, for the
 * kinds of job whose questions ask them (`jobFactKeysFor`, and the brief's catalog questions). Then ONE screen with the
 * business questions still unanswered (`postingBusinessTapKeys`, `BUSINESS_JOB_FACT_KEYS`): when, whether the job is
 * approved, the site's part in the decision and how many people do the job, in that order, a row each, each tap saved at
 * once and one "Next" (counted as one step; no screen when none is left, so at most six screens in all). Then, when the job's brief is
 * ready, up to two of its own questions (`postingBriefTapQuestions`): its `ask_site` rows and the catalog rows the fact
 * taps do not ask (route, route obstacles), in its order, without follow-ups. What the site's description already states
 * is read from it (`descriptionFacts.ts`), shown as "We read", and never asked. Every question is optional, and "Skip for now" ends the step in one press. Nothing waits for the brief, and a brief that lands after the step
 * is over is asked on the job page.
 *
 * The order of the fact taps, `FIT_FACT_GROUPS`, is the order that most often rules an offer in or out. The weight first:
 * every robot has a weight it can lift, so a published offer almost always states one (`maxKg`), and a stated item heavier
 * than it is out outright. Then how often: the smallest job a company takes by rate (`minRate`) rules out the many jobs done
 * fewer than 60 times an hour, and the rate is half of what a deployment is measured against. Then the hours: a minimum of
 * one shift rules out nothing, so only an offer that asks for two shifts or around the clock is settled by it. The size
 * last: it is asked only of jobs whose questions ask it (picking and placing), and a band rules an offer out only past its
 * gripper's largest side. It is also the owner's own order for a job's key facts (2026-12-01: "heaviest item, rate,
 * shifts") and the early order the site was asked in since 2026-11-28. The business questions are never in the fit rule.
 *
 * On the job page (`jobPageQuestions`), optional and one at a time, for every job whether or not a company has applied:
 * the fit questions first, then the business questions and where else the job is done, then the brief's questions (its own with their follow-ups,
 * and its catalog ones), or without a brief the rest of the job kind's own questions. No question twice (when is also in
 * many kinds' own lists).
 *
 * Each question carries one short line saying why companies ask it: the catalog's fixed line (`JOB_FACT_WHY`), or the
 * brief's own for its questions (`why`, checked in `jobBrief.ts`), or none.
 */
import {
  BUSINESS_JOB_FACT_KEYS, JOB_FACT_KEYS, JOB_FACT_WHY, elsewhereCountAsked, isBusinessJobFactKey, jobFactKeysFor, jobFactQuestion, sanitizeJobFacts,
  type JobFactKey, type JobReading,
} from "./jobFacts";
import { JOB_BRIEF_QUESTIONS_MAX, type JobBriefQuestion, type SiteJobBrief } from "./jobBrief";

/** The most fact questions the taps after posting ask (owner, 2026-12-02). */
export const TAPS_MAX = 3;
/** The most of the brief's own questions that follow the fact taps (owner, 2026-12-07). */
export const BRIEF_TAPS_MAX = 2;

/**
 * The facts offer matching reads that a site can tap, in the order the taps ask them (see above), each with the catalog
 * questions that answer it (either one: `pilotOfferFit` reads the typed weight before the range, and times an hour before
 * items a minute).
 */
export const FIT_FACT_GROUPS = [
  { fact: "weight", keys: ["maxLoadedWeightKg", "weight"] },
  { fact: "rate", keys: ["perHour", "peakPerMinute"] },
  { fact: "hours", keys: ["hours"] },
  { fact: "size", keys: ["size"] },
] as const satisfies ReadonlyArray<{ fact: string; keys: readonly JobFactKey[] }>;
export type FitFact = (typeof FIT_FACT_GROUPS)[number]["fact"];

/** The fit fact a catalog question answers, or null for a question offer matching does not read. */
export function fitFactOf(key: JobFactKey): FitFact | null {
  return FIT_FACT_GROUPS.find(group => (group.keys as readonly JobFactKey[]).includes(key))?.fact ?? null;
}

/** A question's place on the page: a catalog key ("weight"), or one of the brief's own by its id ("custom:label_side"). */
export type TapSlot = JobFactKey | `custom:${string}`;
export type TapQuestion =
  | { slot: JobFactKey; kind: "catalog"; key: JobFactKey; why: string }
  | { slot: `custom:${string}`; kind: "custom"; id: string; question: string; choices: string[]; why: string | null;
    /** The brief question this one follows up, or null for one of its own questions. */
    followUpOf: string | null };
/** The site's answers by slot: a catalog code, or for one of the brief's own the index of the choice tapped ("1") or "unsure". */
export type TapAnswers = Readonly<Partial<Record<string, string>>>;

export const customSlot = (id: string): `custom:${string}` => `custom:${id}`;

/** The stored answers (`job_facts`) by slot. */
export function slotAnswersOf(facts: unknown): Record<string, string> {
  const clean = sanitizeJobFacts(facts);
  const answers: Record<string, string> = {};
  if (clean) for (const key of JOB_FACT_KEYS) if (clean[key]) answers[key] = clean[key] as string;
  for (const [id, answer] of Object.entries(clean?.custom ?? {})) answers[customSlot(id)] = String(answer);
  return answers;
}

/** A catalog question as the page asks it, with its fixed line on why companies ask it. */
export const catalogTapQuestion = (key: JobFactKey): TapQuestion => ({ slot: key, kind: "catalog", key, why: JOB_FACT_WHY[key] });
const catalog = catalogTapQuestion;

type QuestionsInput = { taskFamily?: string; reading?: Pick<JobReading, "kind" | "object"> | null; brief?: SiteJobBrief | null;
  answers: TapAnswers;
  /** The job has a start date (owner, 2026-12-08; `jobDates.ts`): it answers "when", so that question is not asked. */
  startDate?: boolean };

/** The business questions the site is asked: all of them, less "when" when the job has a start date (it answers it). */
const businessKeysAsked = (startDate: boolean | undefined) => BUSINESS_JOB_FACT_KEYS.filter(key => !(startDate && key === "timing"));

/** Whether the site has answered the fact a question asks, in either of its ways ("Not sure" is an answer). */
export function factKnown(key: JobFactKey, answers: TapAnswers): boolean {
  const group = FIT_FACT_GROUPS.find(item => (item.keys as readonly JobFactKey[]).includes(key));
  return (group ? group.keys as readonly JobFactKey[] : [key]).some(item => answers[item] !== undefined);
}

/**
 * The fit questions this job is asked, in the fit order: each fact the job kind's questions (`jobFactKeysFor`, with the
 * brief's reading when there is no video reading) or the brief's catalog questions ask, as the key already answered when
 * there is one (so "Change" shows that answer), else the brief's, else the kind's.
 */
export function fitQuestionKeys(input: QuestionsInput): JobFactKey[] {
  const kindKeys = jobFactKeysFor(input.taskFamily, input.reading ?? input.brief?.reading ?? null);
  const briefKeys = (input.brief?.questions.slice(0, JOB_BRIEF_QUESTIONS_MAX) ?? []).flatMap(question => question.kind === "catalog" ? [question.key] : []);
  const keys: JobFactKey[] = [];
  for (const group of FIT_FACT_GROUPS) {
    const groupKeys = group.keys as readonly JobFactKey[];
    const asked = groupKeys.filter(key => kindKeys.includes(key) || briefKeys.includes(key));
    if (!asked.length) continue;
    keys.push(groupKeys.find(key => input.answers[key] !== undefined) ?? groupKeys.find(key => briefKeys.includes(key)) ?? asked[0]);
  }
  return keys;
}

/** The taps after posting: at most three fit questions still unknown, in the fit order. */
export function postingTapKeys(input: QuestionsInput): JobFactKey[] {
  return fitQuestionKeys(input).filter(key => !factKnown(key, input.answers)).slice(0, TAPS_MAX);
}

/**
 * The business questions the taps after posting ask (owner, 2026-12-07 and 2026-12-08): each of the five still unanswered, in
 * their order (when, approved, the site's part in the decision, people on a job, the site's rough budget); "when" is not
 * asked once the job has a start date.
 * An answer read from the description is an answer, so a fact it states is never asked. They follow the fact taps and come
 * before the brief's own questions.
 */
export function postingBusinessTapKeys(answers: TapAnswers, startDate?: boolean): JobFactKey[] {
  return businessKeysAsked(startDate).filter(key => answers[key] === undefined);
}

/**
 * The job page's quick questions, in order: the fit questions; the four business questions (when, approved, the site's part
 * in the decision, people on a job), always; then the brief's questions in its order (a catalog question by its key, its own with their choices, a
 * follow-up straight after its question once the site tapped a choice that asks it), or without a brief the job kind's
 * other questions. No question twice, and no fact asked in a second way.
 */
export function jobPageQuestions(input: QuestionsInput): TapQuestion[] {
  const out: TapQuestion[] = fitQuestionKeys(input).map(catalog);
  const has = (slot: string) => out.some(question => question.slot === slot);
  const covered = (key: JobFactKey) => has(key) || (fitFactOf(key) !== null
    && out.some(question => question.kind === "catalog" && fitFactOf(question.key) === fitFactOf(key)));
  for (const key of businessKeysAsked(input.startDate)) if (!has(key)) out.push(catalog(key));
  // Where else the same job is done, and how many others once that answer asks it (design 2026-12-14).
  out.push(catalog("elsewhere"));
  if (elsewhereCountAsked(input.answers.elsewhere)) out.push(catalog("elsewhereCount"));
  const asked = input.brief?.questions.slice(0, JOB_BRIEF_QUESTIONS_MAX) ?? [];
  if (!asked.length) {
    for (const key of jobFactKeysFor(input.taskFamily, input.reading ?? input.brief?.reading ?? null))
      if (!covered(key) && !isBusinessJobFactKey(key)) out.push(catalog(key));
    return out;
  }
  for (const question of asked) {
    if (question.kind === "catalog") {
      // The four business questions are asked once, after the fit questions, whatever the brief says.
      if (!covered(question.key) && !isBusinessJobFactKey(question.key)) out.push(catalog(question.key));
      continue;
    }
    pushCustomQuestion(out, question, input.answers, true);
  }
  return out;
}

/**
 * One of the brief's own questions as the page asks it, pushed once; with `followUps`, its follow-up straight after it once
 * the site tapped a choice that asks it. Shared by the job page and the taps after posting (which ask no follow-up).
 */
function pushCustomQuestion(out: TapQuestion[], question: Extract<JobBriefQuestion, { kind: "custom" }>, answers: TapAnswers, followUps: boolean) {
  const has = (slot: string) => out.some(item => item.slot === slot);
  if (has(customSlot(question.id))) return;
  out.push({ slot: customSlot(question.id), kind: "custom", id: question.id, question: question.question, choices: [...question.choices],
    why: question.why ?? null, followUpOf: null });
  const follow = question.followUp;
  const tapped = answers[customSlot(question.id)];
  if (followUps && follow && tapped !== undefined && /^\d+$/.test(tapped) && follow.on.includes(Number(tapped)) && !has(customSlot(follow.id)))
    out.push({ slot: customSlot(follow.id), kind: "custom", id: follow.id, question: follow.question, choices: [...follow.choices],
      why: follow.why ?? null, followUpOf: question.id });
}

/**
 * The brief's own questions the taps after posting add after the fact taps (owner, 2026-12-07): up to `BRIEF_TAPS_MAX`, in
 * the brief's order, still unanswered. Its `ask_site` rows, and the catalog rows no fact tap owns (route, route obstacles:
 * not a fit fact, not a business question). A fit fact is the fact taps' (asked there, answered or read from the
 * description, else left to the job page), and `askedFactKeys` are the catalog keys the fact taps ask. No follow-ups: the job
 * page asks them. Pure: the step takes the list once, when the brief is read, so it never reorders under the site.
 */
export function postingBriefTapQuestions(brief: SiteJobBrief | null | undefined, answers: TapAnswers, askedFactKeys: readonly JobFactKey[] = []): TapQuestion[] {
  const out: TapQuestion[] = [];
  for (const question of brief?.questions.slice(0, JOB_BRIEF_QUESTIONS_MAX) ?? []) {
    if (out.length >= BRIEF_TAPS_MAX) break;
    if (question.kind === "catalog") {
      if (fitFactOf(question.key) !== null || askedFactKeys.includes(question.key) || isBusinessJobFactKey(question.key)
        || answers[question.key] !== undefined || out.some(item => item.slot === question.key)) continue;
      out.push(catalog(question.key));
      continue;
    }
    if (answers[customSlot(question.id)] !== undefined) continue;
    pushCustomQuestion(out, question, answers, false);
  }
  return out;
}

/**
 * The body of a save, as the job page and the taps send it: a catalog question by its key and code; one of the brief's own
 * by its row id, with the index of the choice tapped or "unsure", and the version of the brief shown, so a brief written
 * again since refuses the tap (409 `job_facts_brief_changed`) rather than record another answer under the same index.
 */
export function tapSaveBody(slot: TapSlot, code: string, briefVersion?: string): Record<string, unknown> {
  return slot.startsWith("custom:") ? { custom: slot.slice(7), code: code === "unsure" ? "unsure" : Number(code), version: briefVersion }
    : { key: slot, code };
}

/** A question in the site's words: a catalog question naming the job's object once one is read, or the brief's own. */
export function tapQuestionText(question: TapQuestion, reading?: Pick<JobReading, "object"> | null): string {
  return question.kind === "catalog" ? jobFactQuestion(question.key, reading ?? null) : question.question;
}
