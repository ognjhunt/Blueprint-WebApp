/**
 * The job's emails and its 6-digit code, in the words the site's page reads (stress test S-1, owner-approved 2026-11-30;
 * owner, 2026-12-02: "post and done").
 *
 * A job is posted as it is saved; nothing asks the site to open its email first. The site's own page (the link the start
 * form handed to the posting browser) shows the job's address in full while its poster is unproven: the site typed it in
 * this browser, and "Wrong address? Change it" corrects it (only while the poster is unproven, only from that page;
 * `server/utils/siteLinkEmail.ts`). Proof is asked for where it is needed: at Accept, "Ask to meet" and "Accept this
 * offer", a browser without the job's proof is asked for the 6-digit code (`proofCodeAsk`), with "Email me a code" beside
 * it, which emails a fresh code and the job's link to the job's own address. Each answer is the same whether an email went
 * or the limits held it back, so a press tells nobody anything about an address.
 */

/** Where the job's emails go, shown in full on the site's own page while its poster is unproven. */
export const jobEmailsTo = (email: string) => `We email ${email} when a company applies.`;
/** Beside the code field at a press that needs it, on any page without the job's proof (owner, 2026-12-02). */
export const EMAIL_ME_A_CODE = "Email me a code";
/**
 * After "Email me a code": true whether or not an email went this time (the route answers the same either way). The
 * limits one address has stay unsaid (owner, 2026-12-01: no "super depth on how something works").
 */
export const codeAsked = (email: string | null | undefined) => email
  ? `We send the code only to ${email}. Check your spam folder too.`
  : "We send the code only to the email address used for this job. Check your spam folder too.";
export const CODE_SEND_FAILED = "We could not send that just now. Try again shortly.";
export const CHANGE_EMAIL_BUTTON = "Wrong address? Change it";
export const CHANGE_EMAIL_LABEL = "Your email";
export const CHANGE_EMAIL_SAVE = "Use this email";
export const CHANGE_EMAIL_CANCEL = "Cancel";
/** After a change: where the job's emails go now, true whether or not an email went this time. */
export const changedTo = (email: string) => `Changed. We email ${email} now.`;
/** The job's poster opened a link already: its address is proven, and cannot change here. */
export const CHANGE_EMAIL_PROVEN = "This job's email is confirmed, so it can't be changed here.";
/** Only the page the job was posted from changes the address (never an emailed link, never an account's job). */
export const CHANGE_EMAIL_NOT_HERE = "This job's email can be changed only on the page it was posted from.";
export const CHANGE_EMAIL_TOO_MANY = "This job's email can't be changed again. Post the job again with the right address.";
export const CHANGE_EMAIL_FAILED = "Your email could not be changed just now. Try again.";

/** The refusals of a change the page shows as they come, by code. */
export const CHANGE_EMAIL_REFUSALS = {
  contact_email_proven: CHANGE_EMAIL_PROVEN,
  contact_email_not_here: CHANGE_EMAIL_NOT_HERE,
  contact_email_too_many: CHANGE_EMAIL_TOO_MANY,
} as const;
export type ChangeEmailRefusal = keyof typeof CHANGE_EMAIL_REFUSALS;

/*
 * The 6-digit code (stress test S-2, owner-approved 2026-11-30). The job's link email (the first one, and each "Email me a
 * code") carries a code. Typed on the job page, it proves the poster exactly as opening the emailed link does, and marks
 * this browser for the job's presses (`server/utils/posterEmailCode.ts`), so a site that read the email on its phone can
 * press Accept on the laptop it posted from, or on any other device.
 */
/** The field's default label, where nothing beside it says what the code is. */
export const PROOF_CODE_PROMPT = "Enter the 6-digit code from the email";
export const PROOF_CODE_BUTTON = "Use code";
/** The field's label beside a refused press, where the sentence above it already says what it is for. */
export const PROOF_CODE_FIELD = "6-digit code from the email";
/** After a correct code: the page reads the job again. */
export const PROOF_CODE_DONE = "Code accepted.";
/** After a correct code typed beside a refused press. */
export const PROOF_CODE_PRESS_AGAIN = "Code accepted. Press the button again.";
export const PROOF_CODE_WRONG = "That code is not right. Check the newest email from us, or open its link.";
export const PROOF_CODE_TOO_MANY = "Too many tries. Use the link in the email, or try again in an hour.";
export const PROOF_CODE_FAILED = "We could not check that code just now. Try again.";
/** Which press asks for the code: Accept (under Applicants, or "Accept this offer"), or "Ask to meet". */
export type ProofCodeAction = "accept" | "meet";
/**
 * Beside a press refused for lack of proof, next to the code field (owner, 2026-12-02): what the code is for and where it
 * went, the address in full only where the page may show it (the page the job was posted from); with the first email
 * held back by the daily limits, no code went yet, so the line says "Email me a code" sends it.
 */
export function proofCodeAsk(action: ProofCodeAction, to: string | null | undefined, held = false): string {
  const lead = action === "meet" ? "To ask to meet" : "To accept";
  const where = to ? `to ${to}` : "you";
  return held ? `${lead}, press "${EMAIL_ME_A_CODE}" and enter the 6-digit code we email ${where}.`
    : `${lead}, enter the 6-digit code we emailed ${where}.`;
}
/** The default line (no address, a code sent): kept as a name for the tests and the e2e specs. */
export const PROOF_CODE_ASK = proofCodeAsk("accept", null);
/**
 * The job link email's first line (owner, 2026-11-30; friction audits S2-2, X2-9): the code, in two groups of three, and
 * what it is for, then the link on its own. The rest of the email follows, with neither said again.
 */
export const proofCodeFirstLine = (code: string) =>
  `Your code: ${code.slice(0, 3)} ${code.slice(3)}. To accept a company, enter it on your job page, or open your job from this link:`;

/** The code's refusals the page shows as they come, by code. */
export const PROOF_CODE_REFUSALS = {
  poster_code_wrong: PROOF_CODE_WRONG,
  poster_code_too_many: PROOF_CODE_TOO_MANY,
} as const;
