/**
 * The job's link email, in the words both sides of the site's page read (stress test S-1, owner-approved 2026-11-30).
 *
 * Straight after posting, and on the job page while its poster has not opened the emailed link, the site's own page (the
 * link the start form handed to the posting browser) shows the address the link went to, in full: the site typed it in
 * this browser. Beside it, "Send it again" (the same link email, within the limits one address has) and "Wrong address?
 * Change it" (only while the poster is unproven, only from that page; `server/utils/siteLinkEmail.ts`). Each answer is
 * the same whether an email went or the limits held it back, so a press tells nobody anything about an address.
 */

/** The address the job's link goes to, shown in full on the site's own page. */
export const mailSentTo = (email: string) => `The link goes to ${email}.`;
export const SEND_AGAIN_BUTTON = "Send it again";
/** After "Send it again": true whether or not an email went this time (the route answers the same either way). */
export const sendAgainAsked = (email: string) => `We send the link only to ${email}, a few times an hour at most. Check your spam folder too.`;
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
