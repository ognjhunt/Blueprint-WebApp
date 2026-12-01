/**
 * The job's link email, in the words both sides of the site's page read (stress test S-1, owner-approved 2026-11-30).
 *
 * Straight after posting, and on the job page while its poster has not opened the emailed link, the site's own page (the
 * link the start form handed to the posting browser) shows the address the link went to, in full: the site typed it in
 * this browser. Under it, the 6-digit code field (`PROOF_CODE_PROMPT`, "Use code" its one solid press), then two quiet
 * links: "Didn't get it? Send it again" (the same link email, within the limits one address has) and "Wrong address?
 * Change it" (only while the poster is unproven, only from that page; `server/utils/siteLinkEmail.ts`). Each answer is
 * the same whether an email went or the limits held it back, so a press tells nobody anything about an address.
 */

/** The address the job's link goes to, shown in full on the site's own page. */
export const mailSentTo = (email: string) => `The link goes to ${email}.`;
/** A quiet link under the code field (owner, 2026-11-30; friction audit S2-1): the code is the one solid press there. */
export const SEND_AGAIN_BUTTON = "Didn't get it? Send it again";
/**
 * After "Send it again": true whether or not an email went this time (the route answers the same either way). The limits
 * one address has stay unsaid (owner, 2026-12-01: no "super depth on how something works").
 */
export const sendAgainAsked = (email: string) => `We send the link only to ${email}. Check your spam folder too.`;
export const SEND_AGAIN_FAILED = "We could not send that just now. Try again shortly.";
export const CHANGE_EMAIL_BUTTON = "Wrong address? Change it";
export const CHANGE_EMAIL_LABEL = "Your email";
export const CHANGE_EMAIL_SAVE = "Send the link here";
export const CHANGE_EMAIL_CANCEL = "Cancel";
/** After a change: where the link goes now, true whether or not an email went this time. */
export const changedTo = (email: string) => `Changed. The link goes to ${email} now.`;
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
 * The 6-digit code (stress test S-2, owner-approved 2026-11-30). The job's link email (the first one, "Send it again"
 * and the reminder) also carries a code. Typed on the job page, it proves the poster exactly as opening the emailed link
 * does, and marks this browser for the job's presses (`server/utils/posterEmailCode.ts`), so a site that read the email on
 * its phone can press Accept on the laptop it posted from.
 */
/**
 * On the page the job was posted from (its posted state and its job page), while this browser has not proven the job's
 * address: one field under the address, "Use code" its one solid press (owner, 2026-11-30; friction audit S2-1).
 */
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
/** Beside a press refused for lack of proof, on a page that can take a code, next to the code field. */
export const PROOF_CODE_ASK = "Enter the 6-digit code from the email, or open its link.";
/**
 * The job link email's first line (owner, 2026-11-30; friction audits S2-2, X2-9): the code, in two groups of three, and
 * where it goes, then the link on its own. The rest of the email follows, with neither said again.
 */
export const proofCodeFirstLine = (code: string) =>
  `Your code: ${code.slice(0, 3)} ${code.slice(3)}. Enter it where you posted your job, or open your job from this link:`;
/** The line in the reminder email, with the code: a code works once, for at most 24 hours. */
export const proofCodeEmailLine = (code: string) =>
  `Got this email on another device? On the page where you posted your job, enter this code: ${code}. It works once, within 24 hours.`;

/** The code's refusals the page shows as they come, by code. */
export const PROOF_CODE_REFUSALS = {
  poster_code_wrong: PROOF_CODE_WRONG,
  poster_code_too_many: PROOF_CODE_TOO_MANY,
} as const;
