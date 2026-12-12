// The public chrome's links, in one place: the header, its phone menu and the footer of `MinimalSiteLayout` (every
// public page). Launch copy, 2026-11-20: one name per link, "Find jobs" for the company job list. The Bench look
// (2026-12-11): signed in, the header is the account's own, as the signed-in pages (`AppShell`) draw it.
import { useEffect, useState, type RefObject } from "react";
import { FIND_JOBS, FIND_JOBS_PATH, POST_JOB, POST_PATH, QUESTIONS_PATH } from "@/lib/publicCopy";
import { BROWSE_JOBS_PATH } from "@/lib/robotTeamAccess";

export type NavLink = { href: string; label: string };

/**
 * The header's link beside the account: Find jobs, the page with the application when signed out, the job list
 * when signed in. "How it works" left the header on 2026-12-09 (it only jumped down the home page); on a phone the
 * header keeps the brand, "Post a job" and the menu, and the menu and the footer carry Find jobs.
 */
export function primaryNavLinks(signedIn: boolean): NavLink[] {
  return [{ href: signedIn ? BROWSE_JOBS_PATH : FIND_JOBS_PATH, label: FIND_JOBS }];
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

/**
 * The header's links, signed out and in (Bench, 2026-12-11). Signed out: Find jobs, Sign in and the filled "Post a job"
 * (not on the posting form itself, where it would lead to the page already open). Signed in: the account's own links
 * (`signedInLinks`) and Settings, as the signed-in pages' own header has them.
 */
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

/** The list of deployment companies anyone may see (spec 10): in the footer, never the header. */
export const COMPANIES_LINK: NavLink = { href: "/companies", label: "Deployment companies" };

/**
 * The footer's links; each layout adds "Cookie settings" and the company line. Find jobs is here so a deployment
 * company on a phone, where the header has no room for it, can always reach it (2026-12-09); it is the header's own link
 * (`primaryNavLinks`), so a signed-in company lands on the job list there too. "Deployment companies"
 * shows only while at least one company is listed (`useCompaniesListed`): an empty list is not linked from every page.
 */
export function footerLinks(signedIn: boolean, companiesListed: boolean): NavLink[] {
  return [
    ...primaryNavLinks(signedIn),
    ...(companiesListed ? [COMPANIES_LINK] : []),
    QUESTIONS_LINK,
    { href: `${QUESTIONS_PATH}#who-we-are`, label: "About" },
    { href: "/privacy", label: "Privacy" },
    { href: "/terms", label: "Terms" },
  ];
}

let companiesListed: Promise<boolean> | null = null;
/**
 * Whether `/companies` lists at least one company, from the list's own read (`/api/public/companies`, its `total`). It is
 * asked once per page load, when the footer (`footer`) comes within a screen of view, so it never competes with the
 * page's first paint or its own requests. False until it answers, and when it fails or the browser cannot tell when the
 * footer is near: the link then waits for the next page. It is a footer link, so nothing above the footer moves when it
 * appears.
 */
export function useCompaniesListed(footer: RefObject<HTMLElement | null>): boolean {
  const [listed, setListed] = useState(false);
  useEffect(() => {
    const element = footer.current;
    if (!element || typeof IntersectionObserver === "undefined") return;
    let live = true;
    const observer = new IntersectionObserver(entries => {
      if (!entries.some(entry => entry.isIntersecting)) return;
      observer.disconnect();
      companiesListed ??= fetch("/api/public/companies")
        .then(response => response.ok ? response.json() : null)
        .then(body => typeof body?.total === "number" && body.total > 0)
        .catch(() => false);
      void companiesListed.then(value => { if (live) setListed(value); });
    }, { rootMargin: "100% 0px" });
    observer.observe(element);
    return () => { live = false; observer.disconnect(); };
  }, [footer]);
  return listed;
}
