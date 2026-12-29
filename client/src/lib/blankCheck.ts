import { POSTING_OPEN } from "./client-env";

/** How long a draft counts, as `SITE_CAPTURE_DRAFT_TTL_MS` has it (pinned together in `blankCheck.test.ts`). */
export const KEPT_CHECK_MS = 7 * 24 * 60 * 60 * 1000;

/** Whether a saved copy (`siteCaptureDraft.ts`) holds anything to show: a saved job, or a draft with something in it. */
function keepsSomething(raw: string | null): boolean {
  try {
    const { draft, pending, savedAt } = JSON.parse(raw ?? "null") ?? {};
    if (pending) return true;
    return Date.now() - savedAt < KEPT_CHECK_MS && (Object.keys(draft?.details ?? {}).length > 0
      || ["task", "location", "email", "startDate", "endDate"].some(field => String(draft?.[field] ?? "").trim() !== ""));
  } catch { return false; }
}

/**
 * Whether this visit to the check page (`/post`, and its older address) has nothing to show there (owner, 2026-12-29:
 * "why do we have this page instead of just directing them back to home page?", then "Send them home"). The home page's
 * box is the same check. The page stays for a press on that box, a link that carries a job, every link we email, and a
 * check or a job this browser keeps, whichever account it was kept for. With posting open it is the posting form.
 *
 * Read when the app starts (`main.tsx`) and when a link inside it opens the page (`PostJob.tsx`), so it imports nothing
 * the first load does not have. A first visit does not wait for that: index.html's first script sends it home before
 * anything is drawn, on a page built with `data-check-only` (`scripts/prerender.tsx`).
 */
export function blankCheckVisit(): boolean {
  if (POSTING_OPEN || typeof window === "undefined") return false;
  const { pathname, search, hash } = window.location;
  if (!/^\/(post|contact\/site-operator)\/?$/i.test(pathname) || hash) return false;
  // index.html's script has already taken the emailed links out of the address.
  const page = window as Window & { __fullshiftReview?: string };
  if (page.__jobEmailLink || page.__fullshiftReview || page.__fullshiftEdit !== undefined || page.__fullshiftPrivateEdit) return false;
  const query = new URLSearchParams(search), state = window.history.state ?? {};
  if (["job", "example", "authoring"].some(key => query.has(key)) || state.bpJob || state.bpSuggestion || state.bpCheck) return false;
  if (document.querySelector<HTMLTextAreaElement>("#start-task")?.value.trim()) return false;
  try {
    return !Object.keys(window.localStorage).some(key => key.startsWith("bp-site-capture:v1:") && keepsSomething(window.localStorage.getItem(key)));
  } catch { return true; }
}
