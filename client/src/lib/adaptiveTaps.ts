/**
 * The order a site's quick questions are asked in (owner, 2026-11-30: "yes lets create this now - best practices/best
 * ui/ux and implement": the quick questions adapt to the job, from the moment it posts). One pure function, read by the
 * focused taps after posting (`QuickTaps`) and the job page's quick questions (`JobFacts`), so both walk and count the
 * same list (J-25).
 *
 * With the job's brief (`client/src/lib/jobBrief.ts`, written at posting from the site's description and place):
 * - first, one question every job is asked that needs no model, when it would be wanted: when the site wants it
 *   (`timing`). The taps show it at once, so the few seconds the brief takes are spent on it;
 * - then the brief's questions, two to five, in its order: a catalog question by its key (offer matching reads those
 *   answers) and its own questions with their choices. A follow-up comes straight after its question, only once the
 *   site tapped one of the choices that ask it (at most two in a brief, written in the same model call);
 * - last, the three a company's first call asks (`DECISION_JOB_FACT_KEYS`, fixed: owner, 2026-11-28).
 *
 * Without one (the brief is off, failed, or the job's cap or the daily limit left no room), today's questions for the
 * job's kind, exactly as before (`siteAskOrder`). `warmUp` (the taps, while the brief is still being chosen and after
 * it did not come in time): the same questions with `timing` first.
 *
 * Each question carries one short line saying why companies ask it: the catalog's fixed line (`JOB_FACT_WHY`), or the
 * brief's own for its questions (`why`, checked in `jobBrief.ts`), or none.
 */
import {
  DECISION_JOB_FACT_KEYS, JOB_FACT_KEYS, JOB_FACT_WHY, jobFactKeysFor, jobFactQuestion, sanitizeJobFacts, siteAskOrder,
  withDecisionJobFactKeys, type JobFactKey, type JobReading,
} from "./jobFacts";
import { JOB_BRIEF_QUESTIONS_MAX, type SiteJobBrief } from "./jobBrief";

/** The question asked first while the brief is chosen: every job's, and no model is needed for it. */
export const WARM_UP_KEY: JobFactKey = "timing";
/** How long the taps wait, after the first question, for the brief before asking today's questions for that visit. */
export const BRIEF_WAIT_MS = 3_000;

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
const isDecision = (key: JobFactKey) => (DECISION_JOB_FACT_KEYS as readonly JobFactKey[]).includes(key);

/** Today's questions for the job (no brief): its kind's own and the three, in the site's order. */
export function fallbackTapKeys(taskFamily: string | undefined, reading?: Pick<JobReading, "kind" | "object"> | null): JobFactKey[] {
  return siteAskOrder(withDecisionJobFactKeys(jobFactKeysFor(taskFamily, reading ?? null)), key => key);
}

export function adaptiveTapSequence(input: { taskFamily?: string; reading?: Pick<JobReading, "kind" | "object"> | null;
  brief: SiteJobBrief | null | undefined; answers: TapAnswers; warmUp?: boolean }): TapQuestion[] {
  const asked = input.brief?.questions.slice(0, JOB_BRIEF_QUESTIONS_MAX) ?? [];
  if (!asked.length) {
    const keys = fallbackTapKeys(input.taskFamily, input.reading);
    return (input.warmUp ? [WARM_UP_KEY, ...keys.filter(key => key !== WARM_UP_KEY)] : keys).map(catalog);
  }
  const out: TapQuestion[] = [catalog(WARM_UP_KEY)];
  const has = (slot: string) => out.some(question => question.slot === slot);
  for (const question of asked) {
    if (question.kind === "catalog") {
      // `timing` is asked first already; the three are asked last, whatever the brief says.
      if (!has(question.key) && !isDecision(question.key)) out.push(catalog(question.key));
      continue;
    }
    if (has(customSlot(question.id))) continue;
    out.push({ slot: customSlot(question.id), kind: "custom", id: question.id, question: question.question, choices: [...question.choices],
      why: question.why ?? null, followUpOf: null });
    const follow = question.followUp;
    const tapped = input.answers[customSlot(question.id)];
    if (follow && tapped !== undefined && /^\d+$/.test(tapped) && follow.on.includes(Number(tapped)) && !has(customSlot(follow.id)))
      out.push({ slot: customSlot(follow.id), kind: "custom", id: follow.id, question: follow.question, choices: [...follow.choices],
        why: follow.why ?? null, followUpOf: question.id });
  }
  for (const key of DECISION_JOB_FACT_KEYS) if (!has(key)) out.push(catalog(key));
  return out;
}

/** A question in the site's words: a catalog question naming the job's object once one is read, or the brief's own. */
export function tapQuestionText(question: TapQuestion, reading?: Pick<JobReading, "object"> | null): string {
  return question.kind === "catalog" ? jobFactQuestion(question.key, reading ?? null) : question.question;
}
