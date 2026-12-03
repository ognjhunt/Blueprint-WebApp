import type { Page } from "@playwright/test";

/** WebKit's name for a request the page cancelled (a poll replaced, a navigation); Chromium's is net::ERR_ABORTED. */
export const WEBKIT_CANCELLED = /^Load request cancelled$/;

/**
 * The page's errors, as Playwright reports them, into `errors` (each message's first 300 characters).
 *
 * WebKit (Safari's engine) also logs a read the page cancelled as "Fetch API cannot load <url> due to access control
 * checks.", which Playwright's WebKit reports as a page error although the page's own code caught it (stress test
 * 2026-12-03: the start form's status read, cancelled by the move to the job page; no unhandled rejection, nothing sent
 * to /api/errors). Such a message is left out only once that same request is seen cancelled; any other page error, and
 * that message for a request not seen cancelled, stays an error. Chromium reports no such message: nothing changes there.
 */
export function collectPageErrors(page: Page, errors: string[]) {
  const cancelled = new Set<string>();
  const held = new Map<string, string>();
  page.on("pageerror", error => {
    const message = error.message.slice(0, 300);
    const url = /Fetch API cannot load (\S+) due to access control checks\./.exec(error.stack ?? "")?.[1];
    if (url && cancelled.has(url)) return;
    errors.push(message);
    if (url) held.set(url, message);
  });
  page.on("requestfailed", request => {
    if (!WEBKIT_CANCELLED.test(request.failure()?.errorText ?? "")) return;
    cancelled.add(request.url());
    const message = held.get(request.url());
    if (message === undefined) return;
    held.delete(request.url());
    const at = errors.indexOf(message);
    if (at >= 0) errors.splice(at, 1);
  });
}
