/**
 * Where a deployment company stands on a job, as its own pages say it. Read from the company's own records only: never
 * anything of the site, whose details go to the company by email only.
 */
import type { IntroductionPath } from "./siteIntroductions";
import { OFFER_TAG_LABELS, type CompanyPilotRequest, type OfferTag } from "./pilotOffers";

/**
 * What a company already did on a job, in one tag (owner-approved, C-13, 2026-11-30): its Find jobs card and its job
 * page's response section say the same.
 */
export const JOB_ACTIVITY_TAGS = ["applied", "not_a_fit", "asked_question", "asked_video", "introduced"] as const;
export type JobActivityTag = (typeof JOB_ACTIVITY_TAGS)[number];
/** One tag a card: what the company did, else what passed on its deployment offer, else that the offer fits. */
export type JobCardTag = JobActivityTag | OfferTag;
export const JOB_CARD_TAG_LABELS: Readonly<Record<JobCardTag, string>> = {
  ...OFFER_TAG_LABELS,
  applied: "Applied", not_a_fit: "Not a fit", asked_question: "Asked a question", asked_video: "Asked for a video", introduced: "Agreed to meet",
};

/**
 * The company's stored answer as its tag: Apply is "Applied", Need more details "Asked a question". An answer from before
 * 2026-11-25, when the form offered tested answers, reads as the application or the no it was.
 */
export function answerActivity(state: string): JobActivityTag | null {
  if (state === "interested" || state === "tested_can_do") return "applied";
  if (state === "declined" || state === "tested_cannot_yet") return "not_a_fit";
  if (state === "needs_something") return "asked_question";
  return null;
}

const instantMs = (iso: string | null | undefined) => { const ms = Date.parse(String(iso ?? "")); return Number.isFinite(ms) ? ms : -Infinity; };

/**
 * The one tag, and when it happened. An introduction outranks everything: it is where the job ends up (made once the
 * company's introduction email has gone, as the site's page counts it: `introductionMadeAtIso`). Otherwise the
 * latest of the company's answer, its "Ask for a video", the offer it sent (an Apply sent with its offer reads "You sent
 * your offer") and the site's open request for its offer. With none of these, "Fits your offer" when its offer fits.
 */
export function jobCardTagOf(input: { introduced: boolean; answer?: { state: string; atIso: string | null } | null;
  videoAskedAtIso?: string | null; offer?: { state: "asked" | "sent"; atIso: string | null } | null; fits?: boolean }):
  { tag: JobCardTag; atIso: string | null } | null {
  if (input.introduced) return { tag: "introduced", atIso: null };
  const seen: Array<{ tag: JobCardTag; atIso: string | null }> = [];
  const answered = input.answer ? answerActivity(input.answer.state) : null;
  if (answered && input.answer) seen.push({ tag: answered === "applied" && input.offer?.state === "sent" ? "sent" : answered,
    atIso: input.answer.atIso });
  if (input.videoAskedAtIso) seen.push({ tag: "asked_video", atIso: input.videoAskedAtIso });
  if (input.offer) seen.push({ tag: input.offer.state, atIso: input.offer.atIso });
  const latest = seen.reduce<{ tag: JobCardTag; atIso: string | null } | null>((best, next) =>
    !best || instantMs(next.atIso) > instantMs(best.atIso) ? next : best, null);
  return latest ?? (input.fits ? { tag: "fits", atIso: null } : null);
}

/**
 * An application the site has not decided on (owner-approved 2026-11-30, C2-10): it stayed "Applied" for ever. From this
 * many days after the company's Apply, with no introduction, its Find jobs card and its job page say so, with no promise.
 * The same days a site's request waits on a company before it ends (`PILOT_REQUEST_ENDS_AFTER_DAYS`).
 */
export const APPLICATION_NO_ANSWER_AFTER_DAYS = 14;
export const NO_SITE_ANSWER_YET = "No answer from the site yet.";
/** The tag is an application given at least `APPLICATION_NO_ANSWER_AFTER_DAYS` days before `nowMs` (an introduction reads `introduced`). */
export function noSiteAnswerYet(tagged: { tag: JobCardTag; atIso: string | null } | null | undefined, nowMs = Date.now()): boolean {
  if (tagged?.tag !== "applied" || !tagged.atIso) return false;
  const atMs = Date.parse(tagged.atIso);
  return Number.isFinite(atMs) && nowMs - atMs >= APPLICATION_NO_ANSWER_AFTER_DAYS * 24 * 60 * 60 * 1000;
}

/**
 * The company's deployment offer on a job as its page holds it (`CompanyJobPage.pilotRequest`), for the tag: the offer it
 * sent and the site has not answered, or the site's request it has not confirmed. Its list reads the same from the stored
 * request (`companyListMarks`).
 */
export function offerActivityOf(request: CompanyPilotRequest | null | undefined): { state: "asked" | "sent"; atIso: string | null } | null {
  if (!request) return null;
  if (request.origin === "company") return request.state === "offered" ? { state: "sent", atIso: request.offeredAtIso ?? null } : null;
  return ["requested", "question", "declined"].includes(request.state) ? { state: "asked", atIso: request.requestedAtIso ?? null } : null;
}

/**
 * The introduction email's subject, by how the introduction was made (`introductionCompanyEmail`): the job page names it
 * so the company can find the email (owner-approved, C-2, 2026-11-30).
 */
export const INTRODUCTION_COMPANY_SUBJECTS: Readonly<Record<IntroductionPath, string>> = {
  accepted: "A site accepted your application", sent: "A site agreed to meet about your deployment offer",
  asked: "You agreed to meet a site that asked for your offer", auto: "You agreed to meet a site that asked for your offer",
};
/** The job page once the company is introduced (C-2): "Introduced on <date>." and then, in the introduction email's words: */
export const INTRODUCED_EMAILED_LINE = "We emailed you the site's contact details.";
/**
 * After the site's press and before the company's introduction email has gone (it goes first, then the site's): the
 * introduction is made once it has (`jobIntroductionGate.ts`), and until then the company may still change its answer.
 */
export const INTRODUCTION_PENDING_LINE = "You and the site agreed to meet.";
export const INTRODUCED_EMAILING_LINE = "We are emailing you the site's contact details.";
export const introductionSubjectLine = (path: IntroductionPath) => `Look for the email “${INTRODUCTION_COMPANY_SUBJECTS[path]}”.`;
/** Where the Apply form was, once introduced: what the company sent, read-only. */
export const WHAT_YOU_SENT_LABEL = "What you sent";

/** Under a company's response: the site opened its job page and saw its application (owner, 2026-12-07). */
export const siteSawApplicationLine = (atIso: string) => {
  const date = new Date(atIso);
  return Number.isNaN(date.getTime()) ? null : `The site saw your application on ${date.toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" })}.`;
};
/** The company's overview marks an application the site saw. */
export const SITE_SAW_APPLICATION_TAG = "Seen";
