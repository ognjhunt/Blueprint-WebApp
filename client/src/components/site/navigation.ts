// The public chrome's links, in one place, so both layouts say the same thing: the paper `MinimalSiteLayout` (every
// public page) and the Runway `Header`/`Footer` (staff operations pages, and a moment on a redirect). Launch copy,
// 2026-11-20: one name per link, "Find jobs" for the company job list and "Your account" for the signed-in link.
import { useEffect, useState, type RefObject } from "react";
import { FIND_JOBS, FIND_JOBS_PATH, POST_JOB, POST_PATH, QUESTIONS_PATH } from "@/lib/publicCopy";
import { BROWSE_JOBS_PATH } from "@/lib/robotTeamAccess";

export type NavLink = { href: string; label: string };

/**
 * The header's one link beside the account: Find jobs, the page with the application when signed out, the job list
 * when signed in. "How it works" left the header on 2026-12-09 (it only jumped down the home page); on a phone the
 * public header keeps only the brand, the account link and "Post a job", and the footer carries Find jobs.
 */
export function primaryNavLinks(signedIn: boolean): NavLink[] {
  return [{ href: signedIn ? BROWSE_JOBS_PATH : FIND_JOBS_PATH, label: FIND_JOBS }];
}

/** The signed-in link, the same for every account: /app takes each account to its own place. */
export const ACCOUNT_LINK: NavLink = { href: "/app", label: "Your account" };
export const SIGN_IN_LABEL = "Sign in";
/** The header's one filled button (2026-12-06 redesign): the site's action, the same words on every page. */
export const POST_JOB_LINK: NavLink = { href: POST_PATH, label: POST_JOB };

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
    { href: QUESTIONS_PATH, label: "Questions" },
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
