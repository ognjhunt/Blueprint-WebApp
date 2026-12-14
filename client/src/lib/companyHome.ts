/**
 * What waits on a deployment company, on its home (`/app`; owner-approved 2026-11-30, friction audit C2-5 and C2-4).
 *
 * The home said "4 live jobs fit your deployment offer" when three of the four were already introduced and the fourth had
 * a question pending, and never said that a site had asked for the company's offer. Now each Find jobs card carries the
 * company's standing on the job (`standing`, set on the server by `companyListMarks` from the records Find jobs reads),
 * the server counts the home's rows from those same cards (`companyHomeCounts`), and each row opens Find jobs filtered
 * to exactly the jobs it counts (`standing=`). No imports: the server reads this file too.
 */

/**
 * The company's standing on one listed job, from its own records only:
 * - `waiting`: the site asked for the company's offer and the company has not answered (no Confirm, question or Not a
 *   fit), and they are not introduced;
 * - `new`: the job fits the company's published offer on paper and nothing has passed between them (Find jobs' "Fits
 *   your offer" tag: no answer, no "Ask for a video", no offer either way, no introduction); or (2026-12-14) it matches the
 *   company's job preferences and nothing has passed (`server/utils/jobPreferences.ts`), with no tag of its own;
 * - `introduced`: the introduction is made (Find jobs' "Introduced" tag).
 * Absent otherwise.
 */
export const COMPANY_JOB_STANDINGS = ["waiting", "new", "introduced"] as const;
export type CompanyJobStanding = (typeof COMPANY_JOB_STANDINGS)[number];

/**
 * Find jobs' filter by standing (`?standing=`); `unanswered` is `new` and `waiting` together; `responded` is the jobs whose
 * card's tag is the company's own response still standing (owner, 2026-12-01: its home's "Responses you sent"): it
 * applied, sent its offer or asked the site a question (`RESPONDED_TAGS`).
 */
export const STANDING_FILTER_PARAM = "standing";
export const STANDING_FILTERS = ["waiting", "new", "introduced", "unanswered", "responded"] as const;
export type StandingFilter = (typeof STANDING_FILTERS)[number];
export const isStandingFilter = (value: unknown): value is StandingFilter =>
  typeof value === "string" && (STANDING_FILTERS as readonly string[]).includes(value);
export const STANDING_FILTER_LABELS: Readonly<Record<StandingFilter, string>> = {
  waiting: "Waiting for you", new: "New, not answered", introduced: "Agreed to meet", unanswered: "Not answered yet",
  responded: "Applied or asked",
};
/** The card tags that are the company's response, still standing (`companyJobActivity.ts`'s tag names). */
export const RESPONDED_TAGS = ["applied", "sent", "asked_question"] as const;
export function standingMatches(card: { standing?: CompanyJobStanding; tag?: string }, filter: StandingFilter): boolean {
  if (filter === "responded") return (RESPONDED_TAGS as readonly string[]).includes(String(card.tag ?? ""));
  return filter === "unanswered" ? card.standing === "new" || card.standing === "waiting" : card.standing === filter;
}

export interface CompanyHomeCounts {
  /** Jobs whose site asked for the company's offer and waits on its Confirm. */
  waiting: number;
  /** The first of them in Find jobs' own order (newest first): the home's Confirm opens its response section. */
  firstWaitingJobId: string | null;
  /** Jobs that fit the offer on paper with nothing passed: "New jobs that fit, not answered". */
  newFits: number;
  introduced: number;
  /** "N live jobs fit your deployment offer": jobs that fit and that the company has not answered or been introduced on. */
  fitsUnanswered: number;
  /** Every listed job that fits the offer on paper, answered or not. */
  fits: number;
}

type CountedCard = { id: string; standing?: CompanyJobStanding; offerFit?: "fits"; publishedAtIso?: string };
const publishedMs = (card: CountedCard) => Date.parse(String(card.publishedAtIso ?? "")) || 0;

/** The home's counts, from Find jobs' own cards for this company (`/api/site-worlds/tasks`). */
export function companyHomeCounts(cards: readonly CountedCard[]): CompanyHomeCounts {
  const newestFirst = [...cards].sort((left, right) => publishedMs(right) - publishedMs(left));
  const waiting = newestFirst.filter(card => card.standing === "waiting");
  return {
    waiting: waiting.length,
    firstWaitingJobId: waiting[0]?.id ?? null,
    newFits: cards.filter(card => card.standing === "new").length,
    introduced: cards.filter(card => card.standing === "introduced").length,
    fitsUnanswered: cards.filter(card => card.offerFit === "fits" && standingMatches(card, "unanswered")).length,
    fits: cards.filter(card => card.offerFit === "fits").length,
  };
}
