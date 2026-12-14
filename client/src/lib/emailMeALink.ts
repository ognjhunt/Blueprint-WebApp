/**
 * "Email me a link", the one email box at the top of the sign-in page (owner-approved 2026-11-30; friction audit S2-4,
 * X2-5). A site that lost its job link used to meet a box that only ever emailed a deployment company's sign-in link, and
 * got nothing; its own "Lost your job link?" box sat a screen further down. Now one box serves any address, and the server
 * (`server/utils/emailMeALink.ts`) sends what the address holds: an approved deployment company's address its sign-in
 * link, an address with jobs its "Your jobs" email, an address with a waiting or declined application its private link to
 * follow it (owner, 2026-12-02), each when several, and nothing otherwise. No imports: the server reads
 * these words too.
 */
export const YOUR_EMAIL_LABEL = "Your email";
export const EMAIL_ME_A_LINK_LABEL = "Email me a link";
/** The one answer, for every address: it never says whether an address is a company's, has jobs or exists. */
export const EMAIL_ME_A_LINK_ANSWER = "If that address has a Blueprint account, an access request or jobs, we've emailed it a link. Check your inbox.";
/** At the bottom of the page, for a site that scrolled down looking for its lost link: a quiet line to the one box. */
export const LOST_JOB_LINK_LEAD = "Lost your job link?";
export const LOST_JOB_LINK_TO_THE_BOX = "Enter your email at the top";
