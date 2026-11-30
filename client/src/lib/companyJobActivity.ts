/**
 * Where a deployment company stands on a job, as its own pages say it. Read from the company's own records only: never
 * anything of the site, whose details go to the company by email only.
 */
import type { IntroductionPath } from "./siteIntroductions";

/**
 * The introduction email's subject, by how the introduction was made (`introductionCompanyEmail`): the job page names it
 * so the company can find the email (owner-approved, C-2, 2026-11-30).
 */
export const INTRODUCTION_COMPANY_SUBJECTS: Readonly<Record<IntroductionPath, string>> = {
  accepted: "A site accepted your application", sent: "A site accepted your deployment offer",
  asked: "You're introduced to a site that asked for your offer", auto: "You're introduced to a site that asked for your offer",
};
/** The job page once the company is introduced (C-2), in the introduction email's words. */
export const introducedOnLine = (date: string) => `Introduced on ${date}.`;
export const INTRODUCED_EMAILED_LINE = "We emailed you the site's contact details.";
/**
 * After the site's press and before the company's introduction email has gone (it goes first, then the site's): the
 * introduction is made once it has (`jobIntroductionGate.ts`), and until then the company may still change its answer.
 */
export const INTRODUCTION_PENDING_LINE = "You and the site are being introduced.";
export const INTRODUCED_EMAILING_LINE = "We are emailing you the site's contact details.";
export const introductionSubjectLine = (path: IntroductionPath) => `Look for the email “${INTRODUCTION_COMPANY_SUBJECTS[path]}”.`;
/** Where the Apply form was, once introduced: what the company sent, read-only. */
export const WHAT_YOU_SENT_LABEL = "What you sent";
