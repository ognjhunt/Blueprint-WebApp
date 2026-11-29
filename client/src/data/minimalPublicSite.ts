/** One small public website; existing account, capture, and result URLs remain supported. */
export const minimalMarketingRedirects: Record<string, string> = {
  "/pricing": "/beta",
  "/for-site-operators": "/contact/site-operator",
  "/for-robot-teams": "/contact/robot-team",
  "/robot-team/eval": "/contact/robot-team",
  "/vision": "/",
  "/faq": "/beta",
  "/proof": "/#how-it-works",
  "/governance": "/privacy",
  "/capture-visit": "/contact/site-operator",
  "/site-task": "/contact/site-operator",
  "/robot-intake": "/contact/robot-team",
  // The capturer network and Blueprint filming visits are retired: sites film their own job.
  "/beta/capturer-guide": "/contact/site-operator",
  // Bare bones (2026-11-11): "Jobs we support" folded into How it works, "About" into the Questions page.
  "/jobs-we-support": "/#how-it-works",
  // How it works is part of the home page (2026-11-23): its three steps live there.
  "/how-it-works": "/#how-it-works",
  "/about": "/beta#who-we-are",
  // The job packet frame (2026-11-12): surfaces it does not need are gone; their old URLs land here.
  "/internal/opportunity-board": "/",
  "/internal/opportunity-board/:id": "/",
  "/internal/opportunity-board/:id/anonymous": "/",
  "/internal/opportunity-board/:id/package": "/",
  "/internal/opportunity-board/:id/offer": "/",
  "/internal/opportunity-board/:id/offers": "/",
  "/partners/deployment": "/partners",
  "/partners/technology": "/partners",
  "/sites": "/partners",
  "/sites/:slug": "/partners",
  "/beta/buyer-guide": "/partners",
  "/requests/:requestId": "/",
  "/requests/:requestId/evidence": "/",
  "/requests/:requestId/qualification": "/",
  "/requests/:requestId/preview": "/",
  // Where robot teams ran their own software, and the old account history page.
  "/app/history": "/",
  "/app/library": "/partners",
  "/app/opportunities": "/partners",
  "/app/opportunities/:opportunityId": "/partners",
  "/app/evaluations/:evaluationId": "/partners",
  "/app/runs": "/partners",
  "/app/runs/new": "/partners",
  "/app/advanced/runs/new": "/partners",
  "/app/runs/:runId": "/partners",
  "/app/runs/:runId/policy-candidate/new": "/partners",
  "/app/packs": "/partners",
  "/app/packs/policy-packet": "/partners",
  "/app/packs/:sourceLaunchId/evaluate": "/partners",
  "/app/packs/:sourceLaunchId/policy-canary": "/partners",
  "/app/packs/:siteId": "/partners",
  "/app/policies": "/partners",
  "/app/data": "/partners",
  "/app/entitlements": "/partners",
  // Operator pages V1 does not need: the designers' reference.
  "/ops/spend": "/",
  "/internal/design-system": "/",
  // The last removal round (2026-11-12): one "Your jobs" list at /app replaces the signed-in job pages (every site email
  // sent before then links /app/tasks/<id>; the list opens the job page), and the printed readiness brief is gone.
  "/app/tasks": "/app",
  "/app/tasks/new": "/contact/site-operator",
  "/app/tasks/:taskId": "/app",
  "/readiness-brief/:briefToken": "/",
  // Terms 2026-11-21.1 (owner, 2026-11-21: no outside customer ever bought a pre-beta balance): the refunds page and the
  // Terms' refund clauses are gone; the old address lands on the Terms.
  "/refunds": "/terms",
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

export const minimalPublicPaths = ["/", "/jobs", "/partners", "/beta", "/companies", "/contact/site-operator", "/contact/robot-team", "/privacy", "/terms", "/privacy/previous", "/terms/previous"] as const;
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
