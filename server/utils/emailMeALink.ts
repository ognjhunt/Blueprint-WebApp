/**
 * "Email me a link", the one email box at the top of the sign-in page (owner-approved 2026-11-30; friction audit S2-4,
 * X2-5). Words in `client/src/lib/emailMeALink.ts`.
 *
 * Any address may be typed. The route answers first, the same words, status and time for every address
 * (`EMAIL_ME_A_LINK_ANSWER`), and only then this work runs, so nothing the asker sees says what an address holds:
 * - an approved deployment company's address gets its sign-in link, exactly as "Email me a sign-in link" sent it
 *   (`requestCompanySignInLink`: one per address each five minutes; with the page's `next`, the link opens that job);
 * - an address with jobs gets its "Your jobs" email, exactly as "Email me links to my jobs" sent it (`emailYourJobsSoon`:
 *   a network's five asks an hour and the three emails an hour one address may get, `siteLinkEmailLimit.ts`);
 * - an address with a waiting or declined deployment company application gets the email with its private link to follow
 *   it (`applicationReceipt.ts`, owner 2026-12-02: at most three of those a day to one address);
 * - an address that holds several gets each, and any other address gets nothing.
 * The client's five asks a minute are the route's (`applyLimiter`, the limit the company link had). Nothing logs the
 * address or what it holds.
 */
import { logger } from "../logger";
import { requestCompanySignInLink } from "./companySignInLink";
import { emailYourJobsSoon, settleYourJobsAsksForTests } from "./yourJobsByEmail";
import { emailApplicationLinkSoon, settleApplicationEmailsForTests } from "./applicationReceipt";

const inFlight = new Set<Promise<void>>();
/** Tests only: wait for the asks answered so far to finish their work, both emails. */
export async function settleEmailMeALinkForTests(): Promise<void> {
  await Promise.all([...inFlight]);
  await settleYourJobsAsksForTests();
  await settleApplicationEmailsForTests();
}

/** After the asker was answered: email the address what it holds, within each email's own limits. */
export function emailMeALinkSoon(input: { email: string; network: string; job: string | null }, nowMs = Date.now()): void {
  const work = requestCompanySignInLink(input.email, nowMs, { job: input.job }).catch(() => {
    logger.warn({ event: "email_me_a_link_company_failed" }, "A sign-in page ask could not queue a company sign-in link");
  });
  inFlight.add(work);
  void work.finally(() => inFlight.delete(work));
  emailYourJobsSoon({ email: input.email, network: input.network });
  emailApplicationLinkSoon({ email: input.email, reason: "asked" }, nowMs);
}
