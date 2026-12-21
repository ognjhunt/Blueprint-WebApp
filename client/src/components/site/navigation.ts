// The public chrome's links, in one place: the header, its phone menu and the footer of `MinimalSiteLayout` (every
// public page). Launch copy, 2026-11-20: one name per link, "Find jobs" for the company job list. The Bench look
// (2026-12-11): signed in, the header is the account's own, as the signed-in pages (`AppShell`) draw it.
import { FIND_JOBS, FIND_JOBS_PATH, FOR_ROBOT_PROVIDERS_LABEL, POST_JOB, POST_PATH, QUESTIONS_PATH } from "@/lib/publicCopy";
import { BROWSE_JOBS_PATH } from "@/lib/robotTeamAccess";

export type NavLink = { href: string; label: string };

/**
 * The header's link beside the account: signed out, "For robot providers", the page with the application (site audit,
 * 2026-12-17: named for who it is for); signed in, "Find jobs", the job list. "How it works" left the header on
 * 2026-12-09 (it only jumped down the home page); on a phone the header keeps the brand, "Post a job" and the menu, and
 * the menu and the footer carry this link.
 */
export function primaryNavLinks(signedIn: boolean): NavLink[] {
  return [signedIn ? { href: BROWSE_JOBS_PATH, label: FIND_JOBS } : { href: FIND_JOBS_PATH, label: FOR_ROBOT_PROVIDERS_LABEL }];
}

/** Signed in, every account's home: /app takes each account to its own place. A site's is its list of jobs. */
export const OVERVIEW_LINK: NavLink = { href: "/app", label: "Overview" };
export const YOUR_JOBS_LINK: NavLink = { href: "/app", label: "Your jobs" };
/** Signed in, the account's settings. */
export const SETTINGS_LINK: NavLink = { href: "/settings", label: "Settings" };
/** A deployment company's offers, in its phone menu. */
export const OFFERS_LINK: NavLink = { href: "/settings/deployment-offer", label: "Deployment offers" };
export const SIGN_IN_LABEL = "Sign in";
/** The header's one filled button (2026-12-06 redesign): the site's action, the same words on every public page. */
export const POST_JOB_LINK: NavLink = { href: POST_PATH, label: POST_JOB };
export const HOME_LINK: NavLink = { href: "/", label: "Home" };
export const QUESTIONS_LINK: NavLink = { href: QUESTIONS_PATH, label: "Questions" };

/**
 * Signed in, the header's links before Settings, as the signed-in pages' header (`AppShell`) draws them for the
 * account: a site's "Your jobs"; a deployment company's Overview and Find jobs; any other account (one still being set
 * up) Overview. Each home link is /app, which sends the account on (d-069).
 */
export function signedInLinks(buyerType: unknown): NavLink[] {
  if (buyerType === "site_operator") return [YOUR_JOBS_LINK];
  if (buyerType === "robot_team") return [OVERVIEW_LINK, ...primaryNavLinks(true)];
  return [OVERVIEW_LINK];
}

/** The company directory is unlisted during outreach. Staff can open it from Company applications. */
export function headerLinks(signedIn: boolean, signInHref: string, onPostingForm: boolean, buyerType?: unknown): { main: NavLink[]; account: NavLink[]; post: NavLink | null } {
  return signedIn
    ? { main: signedInLinks(buyerType), account: [SETTINGS_LINK], post: null }
    : { main: primaryNavLinks(false), account: [{ href: signInHref, label: SIGN_IN_LABEL }], post: onPostingForm ? null : POST_JOB_LINK };
}

/** The phone menu's links (Bench's menu): every page a visitor may want, one per row; a company's offers too. */
export function menuLinks(signedIn: boolean, signInHref: string, onPostingForm: boolean, buyerType?: unknown): NavLink[] {
  return signedIn
    ? [...signedInLinks(buyerType), ...(buyerType === "robot_team" ? [OFFERS_LINK] : []), SETTINGS_LINK]
    : [HOME_LINK, ...primaryNavLinks(false), ...(onPostingForm ? [] : [POST_JOB_LINK]), QUESTIONS_LINK, { href: signInHref, label: SIGN_IN_LABEL }];
}

export function footerLinks(signedIn: boolean): NavLink[] {
  return [
    ...primaryNavLinks(signedIn),
    QUESTIONS_LINK,
    { href: `${QUESTIONS_PATH}#who-we-are`, label: "About" },
    { href: "/privacy", label: "Privacy" },
    { href: "/terms", label: "Terms" },
  ];
}
