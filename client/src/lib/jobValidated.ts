/**
 * The "Validated" line (owner-approved, 2026-11-30): on each Find jobs card and the company's job page, one short line of
 * what makes the job real, so a deployment company sees at a glance that it is a real, recent job worth opening.
 *
 * Only facts a company may already read, or that the listing itself implies (never wider than what is shared):
 * - "Poster's email verified", or "Poster's email not verified yet" (owner, 2026-12-02: a job is listed as it is posted,
 *   before its poster is proven), for a job posted from its description (`describedJob.posterProven`); it flips once the
 *   poster opens the emailed link or types its code. Never "verified site": only the email is checked. A video job
 *   posted before that rule says nothing here.
 * - the site's own answers "Approved to go ahead" (`funding`), the poster's part in the decision (`deciderRole`) and when
 *   it is wanted (`timing`); each only when the answer says so (an answer that does not, "Not sure" or none, is simply not
 *   in the line). A view that already shows the same answer in its facts (a card's key facts, the job page's "At a glance")
 *   leaves it out of the line (`omitAnswers`, `answersShownIn`), so it is said once;
 * - "Video" when the job has one; how many of the quick questions the page shows were answered (`jobFactsInWords`,
 *   "Not sure" not counted);
 * - how long ago it was shared with companies (the page's "Shared" date).
 * Not here, because no company reads it today: when the site last changed its job or answers.
 *
 * The server sends the facts (`ValidatedFacts`); the page words them with its own clock.
 */
import { NOT_SURE_LABEL, jobFactsInWords, sanitizeJobFacts, type JobReading } from "./jobFacts";

export interface ValidatedFacts {
  /** Whether the poster proved its email (a job posted from its description); absent for a job that says nothing of it. */
  emailVerified?: boolean;
  /** The site answered "Yes, approved" to "Is this job approved to go ahead?". */
  approved?: true;
  /** The poster's part in the decision, when it decides or recommends. */
  decider?: "decide" | "recommend";
  /** When the site wants it, when it gave a time. */
  wanted?: "asap" | "3_months" | "this_year";
  /** How many quick questions shown to companies the site answered ("Not sure" not counted). */
  answered: number;
  /** The job has a video a company can watch now or soon. */
  video: boolean;
}

/** The facts from what the job record holds; `emailVerified` is decided by the caller (`server/utils/jobValidated.ts`). */
export function validatedFactsOf(input: { facts: unknown; taskFamily: string; reading?: Pick<JobReading, "kind" | "object"> | null;
  emailVerified: boolean | null; video: boolean }): ValidatedFacts {
  const facts = sanitizeJobFacts(input.facts);
  const answered = jobFactsInWords(input.facts, input.taskFamily, input.reading ?? null)
    .filter(line => !line.endsWith(`: ${NOT_SURE_LABEL}`)).length;
  const decider = facts?.deciderRole === "decide" || facts?.deciderRole === "recommend" ? facts.deciderRole : null;
  const wanted = facts?.timing === "asap" || facts?.timing === "3_months" || facts?.timing === "this_year" ? facts.timing : null;
  return { ...(typeof input.emailVerified === "boolean" ? { emailVerified: input.emailVerified } : {}),
    ...(facts?.funding === "approved" ? { approved: true as const } : {}),
    ...(decider ? { decider } : {}), ...(wanted ? { wanted } : {}), answered, video: input.video };
}

/** A cheap shape check for the page: anything else is no line. */
export function sanitizeValidatedFacts(value: unknown): ValidatedFacts | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as Record<string, unknown>;
  if (typeof raw.answered !== "number" || !Number.isInteger(raw.answered) || raw.answered < 0 || typeof raw.video !== "boolean") return null;
  return { ...(typeof raw.emailVerified === "boolean" ? { emailVerified: raw.emailVerified } : {}),
    ...(raw.approved === true ? { approved: true as const } : {}),
    ...(raw.decider === "decide" || raw.decider === "recommend" ? { decider: raw.decider } : {}),
    ...(raw.wanted === "asap" || raw.wanted === "3_months" || raw.wanted === "this_year" ? { wanted: raw.wanted } : {}),
    answered: raw.answered, video: raw.video };
}

export const VALIDATED_LABEL = "Validated";
export const EMAIL_VERIFIED_WORDS = "Poster's email verified";
/** A job posted from its description whose poster has not proven its email yet (owner, 2026-12-02). */
export const EMAIL_NOT_VERIFIED_WORDS = "Poster's email not verified yet";
/** The poster's email as a company reads it: verified, not verified yet, or nothing for a job that says nothing of it. */
export const posterEmailWords = (verified: boolean | null | undefined): string | null =>
  verified === true ? EMAIL_VERIFIED_WORDS : verified === false ? EMAIL_NOT_VERIFIED_WORDS : null;
/** The line's word for a job with a video; a Find jobs card says it once, as its "Video" label, and leaves it out here. */
export const VALIDATED_VIDEO_WORDS = "Video";
const DECIDER_WORDS = { decide: "Poster decides", recommend: "Poster recommends" } as const;
const WANTED_WORDS = { asap: "Wanted as soon as possible", "3_months": "Wanted within three months", this_year: "Wanted this year" } as const;

/** The line's three answers of the site's. */
export type ValidatedAnswer = "approved" | "decider" | "wanted";
const NO_ANSWERS: ReadonlySet<ValidatedAnswer> = new Set();
const ANSWER_OF_FACT: Readonly<Record<string, ValidatedAnswer>> = { funding: "approved", deciderRole: "decider", timing: "wanted" };
/**
 * Which of the line's answers a view already shows in its facts, from the questions those facts answer (a card's business
 * key facts, the job page's stated "At a glance" rows, by their catalog key, never by their words): the line leaves those out.
 */
export function answersShownIn(factKeys: Iterable<string | null | undefined>): Set<ValidatedAnswer> {
  const shown = new Set<ValidatedAnswer>();
  for (const key of factKeys) if (key && ANSWER_OF_FACT[key]) shown.add(ANSWER_OF_FACT[key]);
  return shown;
}

const DAY_MS = 86_400_000;
/** "Posted today", "Posted yesterday", "Posted 5 days ago", "Posted 3 months ago"; null without a date. */
export function postedAgoInWords(iso: string | null | undefined, nowMs: number): string | null {
  const at = Date.parse(String(iso ?? ""));
  if (!Number.isFinite(at)) return null;
  const days = Math.max(0, Math.floor((nowMs - at) / DAY_MS));
  if (days === 0) return "Posted today";
  if (days === 1) return "Posted yesterday";
  if (days < 60) return `Posted ${days} days ago`;
  return `Posted ${Math.floor(days / 30)} months ago`;
}

/** The line's parts, in this order: the one thing Blueprint checked, then the site's own answers, then the job's own facts. */
export function validatedLineParts(validated: ValidatedFacts, publishedAtIso: string | null | undefined, nowMs: number,
  omitAnswers: ReadonlySet<ValidatedAnswer> = NO_ANSWERS): string[] {
  const posted = postedAgoInWords(publishedAtIso, nowMs);
  const email = posterEmailWords(validated.emailVerified);
  return [
    ...(email ? [email] : []),
    ...(validated.approved && !omitAnswers.has("approved") ? ["Approved to go ahead"] : []),
    ...(validated.decider && !omitAnswers.has("decider") ? [DECIDER_WORDS[validated.decider]] : []),
    ...(validated.wanted && !omitAnswers.has("wanted") ? [WANTED_WORDS[validated.wanted]] : []),
    ...(validated.video ? [VALIDATED_VIDEO_WORDS] : []),
    ...(validated.answered > 0 ? [`${validated.answered} ${validated.answered === 1 ? "question" : "questions"} answered`] : []),
    ...(posted ? [posted] : []),
  ];
}
