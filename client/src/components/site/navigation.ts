// The public chrome's links, in one place, so both layouts say the same thing: the paper `MinimalSiteLayout` (every
// public page) and the Runway `Header`/`Footer` (staff operations pages, and a moment on a redirect). Launch copy,
// 2026-11-20: one name per link, "Find jobs" for the company job list and "Your account" for the signed-in link.
import { FIND_JOBS, FIND_JOBS_PATH, POST_JOB, POST_PATH, QUESTIONS_PATH } from "@/lib/publicCopy";
import { BROWSE_JOBS_PATH } from "@/lib/robotTeamAccess";

export type NavLink = { href: string; label: string };

/** How it works, and Find jobs: the page with the application when signed out, the job list when signed in. */
export function primaryNavLinks(signedIn: boolean): NavLink[] {
  return [
    { href: "/#how-it-works", label: "How it works" },
    { href: signedIn ? BROWSE_JOBS_PATH : FIND_JOBS_PATH, label: FIND_JOBS },
  ];
}

/** The signed-in link, the same for every account: /app takes each account to its own place. */
export const ACCOUNT_LINK: NavLink = { href: "/app", label: "Your account" };
export const SIGN_IN_LABEL = "Sign in";
/** The header's one filled button (2026-12-06 redesign): the site's action, the same words on every page. */
export const POST_JOB_LINK: NavLink = { href: POST_PATH, label: POST_JOB };

/** The footer's links; each layout adds "Cookie settings" and the company line. */
export const footerLinks: NavLink[] = [
  // Spec 10: the deployment companies anyone may see (in the footer and from the home page, not the header).
  { href: "/companies", label: "Deployment companies" },
  { href: QUESTIONS_PATH, label: "Questions" },
  { href: `${QUESTIONS_PATH}#who-we-are`, label: "About" },
  { href: "/privacy", label: "Privacy" },
  { href: "/terms", label: "Terms" },
];
