/** One small public website; existing account, capture, and result URLs remain supported. */
export const minimalMarketingRedirects: Record<string, string> = {
  "/pricing": "/questions",
  "/for-site-operators": "/post",
  "/for-robot-teams": "/contact/robot-team",
  "/robot-team/eval": "/contact/robot-team",
  "/vision": "/",
  "/faq": "/questions",
  "/proof": "/#how-it-works",
  "/governance": "/privacy",
  "/capture-visit": "/post",
  "/site-task": "/post",
  "/robot-intake": "/contact/robot-team",
  // The capturer network and Blueprint filming visits are retired: sites film their own job.
  "/beta/capturer-guide": "/post",
  // Bare bones (2026-11-11): "Jobs we support" folded into How it works, "About" into the Questions page.
  "/jobs-we-support": "/#how-it-works",
  // How it works is part of the home page (2026-11-23): its three steps live there.
  "/how-it-works": "/#how-it-works",
  "/about": "/questions#who-we-are",
  // The job packet frame (2026-11-12): surfaces it does not need are gone; their old URLs land here.
  "/internal/opportunity-board": "/",
  "/internal/opportunity-board/:id": "/",
  "/internal/opportunity-board/:id/anonymous": "/",
  "/internal/opportunity-board/:id/package": "/",
  "/internal/opportunity-board/:id/offer": "/",
  "/internal/opportunity-board/:id/offers": "/",
  "/partners/deployment": "/jobs",
  "/partners/technology": "/jobs",
  "/sites": "/jobs",
  "/sites/:slug": "/jobs",
  "/beta/buyer-guide": "/jobs",
  "/requests/:requestId": "/",
  "/requests/:requestId/evidence": "/",
  "/requests/:requestId/qualification": "/",
  "/requests/:requestId/preview": "/",
  // Where robot teams ran their own software, and the old account history page.
  "/app/history": "/",
  "/app/library": "/jobs",
  "/app/opportunities": "/jobs",
  "/app/opportunities/:opportunityId": "/jobs",
  "/app/evaluations/:evaluationId": "/jobs",
  "/app/runs": "/jobs",
  "/app/runs/new": "/jobs",
  "/app/advanced/runs/new": "/jobs",
  "/app/runs/:runId": "/jobs",
  "/app/runs/:runId/policy-candidate/new": "/jobs",
  "/app/packs": "/jobs",
  "/app/packs/policy-packet": "/jobs",
  "/app/packs/:sourceLaunchId/evaluate": "/jobs",
  "/app/packs/:sourceLaunchId/policy-canary": "/jobs",
  "/app/packs/:siteId": "/jobs",
  "/app/policies": "/jobs",
  "/app/data": "/jobs",
  "/app/entitlements": "/jobs",
  // Operator pages V1 does not need: the designers' reference.
  "/ops/spend": "/",
  "/internal/design-system": "/",
  // The last removal round (2026-11-12): one "Your jobs" list at /app replaces the signed-in job pages (every site email
  // sent before then links /app/tasks/<id>; the list opens the job page), and the printed readiness brief is gone.
  "/app/tasks": "/app",
  "/app/tasks/new": "/post",
  "/app/tasks/:taskId": "/app",
  "/readiness-brief/:briefToken": "/",
  // Terms 2026-11-21.1 (owner, 2026-11-21: no outside customer ever bought a pre-beta balance): the refunds page and the
  // Terms' refund clauses are gone; the old address lands on the Terms.
  "/refunds": "/terms",
  // The 2026-12-06 redesign: /partners showed the same page as /jobs; it is now an address that lands there.
  "/partners": "/jobs",
};

/**
 * Retired URLs whose old links carried a credential in the query string (the
 * buyer review console's `?access=` token). Their redirect drops the query so a
 * token never travels onto another page; every other redirect keeps it.
 */
export const queryDroppingRedirects: ReadonlySet<string> = new Set([
  "/requests/:requestId",
  "/requests/:requestId/evidence",
  "/requests/:requestId/qualification",
  "/requests/:requestId/preview",
]);

export const minimalPublicPaths = ["/", "/jobs", "/post", "/questions", "/beta", "/companies", "/contact/site-operator", "/contact/robot-team", "/privacy", "/terms", "/privacy/previous", "/terms/previous"] as const;
/** Public pages with a part of their own (spec 10: one deployment company's page, `/companies/:slug`). */
const minimalPublicPrefixes = ["/companies/"] as const;

/**
 * True when a pathname renders on the minimal public shell. Trailing slashes
 * are ignored.
 */
export function isMinimalPublicPath(pathname: string): boolean {
  const normalized = pathname.split(/[?#]/, 1)[0].replace(/\/+$/, "") || "/";
  return (minimalPublicPaths as readonly string[]).includes(normalized)
    || minimalPublicPrefixes.some(prefix => normalized.startsWith(prefix) && !normalized.slice(prefix.length).includes("/"));
}
