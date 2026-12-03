/**
 * The site's side of an introduction (PACKAGE_E E6, 2026-11-12). Beside each deployment company that applied, the site's
 * job page offers one button, "Accept" (owner, 2026-11-23: a company applies, the site sees its applicants and accepts
 * the ones it wants to meet). Pressing it asks Blueprint to give that company the site's details the sentence beside it
 * names (since 2026-11-24, for a job from the start form, its email and the place it gave) and to give the site the
 * company's; nobody at Blueprint is in the loop. One for each company the site wants to meet, with
 * no limit per job (owner, 2026-11-12). Before it accepts, the site sees the company's name and website when the company
 * answered under the current line, else its alias ("Company A"); never its contact details.
 */

export const INTRODUCE_LABEL = "Accept";
/**
 * The sentence beside the button: exactly what pressing it shares, both ways. A recorded statement (planner, 2026-11-12,
 * 18:25Z): pressing the button is the site's agreement, recorded under this version with the introduction. The recorded
 * text is the template; the alias is filled in on the page. Changing a word means a new version.
 */
/**
 * 2026-11-24: the start form asks for no name and only a city or region, and the company receives the site's email and
 * the place it typed (`server/utils/jobIntroductions.ts`, `siteDetailsOf`). The sentence says only that. It is the one a
 * job shows unless its record holds a name the site gave (`introductionStatementVersionFor`). Since 2026-12-01 the place
 * the form asks for is the site's street address (owner), still given to a company only through an introduction.
 */
export const INTRODUCTION_REQUEST_STATEMENT_VERSION = "introduction-request-2026-11-24";
export const INTRODUCTION_REQUEST_STATEMENT = "We give {alias} your email address and the place you gave us, and give you theirs.";
/**
 * The sentence of 2026-11-12, word for word. Every introduction accepted under it stays valid. It is still the one shown
 * for a job whose record holds a name of the site's own or a person's (one started before the start form stopped asking
 * for them), where each word of it is true: the company receives that name, the address it typed and its email.
 */
export const INTRODUCTION_REQUEST_STATEMENT_2026_11_12_VERSION = "introduction-request-2026-11-12";
export const INTRODUCTION_REQUEST_STATEMENT_2026_11_12 = "We give {alias} your name, address and contact details, and give you theirs.";
/** Every version an introduction may be recorded under, with its text. Changing a word means a new version. */
export const INTRODUCTION_REQUEST_STATEMENTS: Readonly<Record<string, string>> = {
  [INTRODUCTION_REQUEST_STATEMENT_VERSION]: INTRODUCTION_REQUEST_STATEMENT,
  [INTRODUCTION_REQUEST_STATEMENT_2026_11_12_VERSION]: INTRODUCTION_REQUEST_STATEMENT_2026_11_12,
};
export const INTRODUCTION_REQUEST_STATEMENT_VERSIONS: readonly string[] = Object.keys(INTRODUCTION_REQUEST_STATEMENTS);
export const isIntroductionStatementVersion = (value: unknown): value is string =>
  typeof value === "string" && INTRODUCTION_REQUEST_STATEMENT_VERSIONS.includes(value);
/**
 * The versions in force (owner, 2026-12-02: a press agrees to the words shown beside it). Keyed by the sentence true for
 * a job (`introductionStatementVersionFor`, server side): every sentence whose words cover what that job's introduction
 * gives, so a press under any of them goes ahead, and is recorded under the version pressed, never rewritten to the true
 * one. A press is refused only when the job would give more than the words it was pressed beside said.
 * - The 2026-11-24 sentence is true for a job that gives the company its email and the place it gave. The 2026-11-12
 *   sentence ("your name, address and contact details") covers that, and both say "and give you theirs": a page opened
 *   under it may still press.
 * - The 2026-11-12 sentence is true for a job that also gives a name. The 2026-11-24 sentence names no name, so a press
 *   under it on such a job is refused, and the page is given the true sentence to show.
 * A change of words that gives and commits the same adds its version to each entry it covers, so open pages keep working.
 */
export const INTRODUCTION_STATEMENTS_IN_FORCE: Readonly<Record<string, readonly string[]>> = {
  [INTRODUCTION_REQUEST_STATEMENT_VERSION]: [INTRODUCTION_REQUEST_STATEMENT_VERSION, INTRODUCTION_REQUEST_STATEMENT_2026_11_12_VERSION],
  [INTRODUCTION_REQUEST_STATEMENT_2026_11_12_VERSION]: [INTRODUCTION_REQUEST_STATEMENT_2026_11_12_VERSION],
};
/** Whether a press under `pressed` agrees to what a job whose true sentence is `trueVersion` gives (`INTRODUCTION_STATEMENTS_IN_FORCE`). */
export function introductionPressInForce(pressed: unknown, trueVersion: string): pressed is string {
  return isIntroductionStatementVersion(pressed) && (INTRODUCTION_STATEMENTS_IN_FORCE[trueVersion] ?? []).includes(pressed);
}
/** The sentence beside Accept for one company, in the version the job's page was given (the current one by default). */
export const introduceSentence = (alias: string, version: string = INTRODUCTION_REQUEST_STATEMENT_VERSION) =>
  (INTRODUCTION_REQUEST_STATEMENTS[version] ?? INTRODUCTION_REQUEST_STATEMENT).replace("{alias}", alias);
/** A page showing another wording (an old tab) is refused before anything is recorded. */
export const INTRODUCTION_STATEMENT_CHANGED = "The wording on this page has changed. Reload the page, read it, then press Accept again.";
export const INTRODUCTION_FAILED = "We could not accept this company just now. Try again shortly.";
/**
 * A press from a browser that has not opened a link we emailed to the job's address (owner, 2026-11-30; finding I-2):
 * Accept, "Request this deployment" and "Accept this offer" are refused before anything is recorded, and this sentence
 * is shown beside that company's button. Opening any emailed link to the job in the same browser lets the page press
 * again. A job proven by its signed-in account, and an internal test job, need no such proof (`server/utils/siteProof.ts`).
 */
export const SITE_PROOF_REQUIRED_CODE = "site_proof_required";
export const SITE_PROOF_REQUIRED = "Open the link we emailed to you to meet this company.";
/** Beside an introduction cancelled before the company's email went: true by construction (H2). */
export const INTRODUCTION_CANCELLED = "This could not go ahead. We did not give them your details.";
/** Right after Accept is pressed: one plain sentence that both sides are being emailed (ledger EL19). */
export const introductionRequested = (alias: string) => `We are emailing you and ${alias} each other's contact details.`;
/**
 * How an introduction was made (owner, 2026-11-28), recorded on it as `path` (absent: "accepted"): the site accepted a
 * company's application under Applicants; the site asked for the company's deployment offer and the company confirmed
 * ("asked"); the company sent its offer and the site accepted it ("sent"); or the site asked and the company's
 * "Introduce me as soon as a site asks" made it ("auto"). Both emails and the Applicants line say which, in one sentence.
 */
export const INTRODUCTION_PATHS = ["accepted", "asked", "sent", "auto"] as const;
export type IntroductionPath = (typeof INTRODUCTION_PATHS)[number];
export const isIntroductionPath = (value: unknown): value is IntroductionPath =>
  typeof value === "string" && (INTRODUCTION_PATHS as readonly string[]).includes(value);
/** The Applicants line for an introduction made, by how it was made. */
export const introducedOn = (company: string, date: string, path: IntroductionPath = "accepted") =>
  path === "asked" ? `You asked ${company} for their deployment offer, and they confirmed on ${date}.`
  : path === "sent" ? `${company} sent you their deployment offer, and you accepted it on ${date}.`
  : path === "auto" ? `You asked ${company} for their deployment offer on ${date}, and they had already agreed to meet when a site asks.`
  : `You accepted ${company} on ${date}.`;

/** The refusal reasons `requestIntroduction` returns (`server/utils/jobIntroductions.ts`), each said in one plain sentence. */
export const INTRODUCTION_REFUSAL_REASONS = [
  "not_listed", "withdrawn", "not_interested", "consent_missing", "answer_changed", "already_introduced", "company_not_approved",
] as const;
export type IntroductionRefusalReason = (typeof INTRODUCTION_REFUSAL_REASONS)[number];

export const INTRODUCTION_REFUSAL_SENTENCES: Readonly<Record<IntroductionRefusalReason, string>> = {
  not_listed: "Your job is not in front of deployment companies right now, so you cannot accept a company.",
  /** A withdrawn job: said for good, never "right now" (review S8). Chosen by the route, not by `requestIntroduction`. */
  withdrawn: "You withdrew this job, so you cannot accept a company.",
  not_interested: "This company has not applied, or has changed its answer since, so you cannot accept it now.",
  consent_missing: "This company needs to apply again before you can accept it.",
  /** The company changed its answer after the page was read (a review of PR #1437): the page shows it as it is now. */
  answer_changed: "This company changed its answer after this page loaded. Read its answer as it is now, then press Accept again.",
  already_introduced: "You have already accepted this company.",
  company_not_approved: "This company can no longer be accepted.",
};

export function isIntroductionRefusalReason(value: unknown): value is IntroductionRefusalReason {
  return typeof value === "string" && (INTRODUCTION_REFUSAL_REASONS as readonly string[]).includes(value);
}

