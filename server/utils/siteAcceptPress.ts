/**
 * The press beside an application on the site's page, as the site's emails name it (stress test 2026-12-03, M-02). A
 * company that sent its deployment offer with its answer is shown, on a card that names it, with the offer's one press,
 * "Agree to meet" (`offerOfApplicant`, F3); every other application with Accept. The answer email, its digest and the
 * 3-day reminder read the words here. A leaf module: `siteApplicationReminders.ts` and `taskLifecycleNotifications.ts`
 * both read it, and an import between those two closes a cycle through `captureOutbox.ts`. The three sentences are
 * owner-approved (2026-12-03); the offer's press is "Agree to meet" since the first-yes design (2026-12-14).
 */
export const ACCEPT_PRESS = "To meet them, press Accept on your job page.";
export const ACCEPT_OFFER_PRESS = "To meet them, press \"Agree to meet\" on your job page.";
export const EITHER_PRESS = "To meet them, press Accept or \"Agree to meet\" on your job page.";

/** The press for `count` applications of which `offers` show the company's sent offer: one, the other, or either. */
export function pressForOffers(offers: number, count: number): string {
  const shown = Math.min(Math.max(0, offers), count);
  return shown === 0 ? ACCEPT_PRESS : shown === count ? ACCEPT_OFFER_PRESS : EITHER_PRESS;
}
