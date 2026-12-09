/**
 * One small public website; existing account, capture, and result URLs remain supported. Every static old address
 * and where it lands: the server answers each with a 301 that carries the query string (`server/utils/
 * legacyPublicRedirects.ts`), and the client router sends a person reaching one inside the app to the same place.
 */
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
  // Older addresses the server and the client router once listed apart (merged 2026-12-09).
  "/product": "/",
  "/readiness": "/",
  "/readiness-pack": "/",
  "/quality-standard": "/",
  "/for-robot-integrators": "/jobs",
  "/world-models": "/jobs",
  "/world-models/:slug": "/jobs",
  "/world-models/:slug/start": "/jobs",
  "/world-models/:slug/workspace": "/jobs",
  "/agents": "/contact/robot-team?persona=robot-team&source=server-redirect",
  // The capturer network and its app pages are retired for now: sites film
  // their own tasks. Every old entry point lands on the site start page.
  "/capture": "/post",
  "/capture-app": "/post",
  "/capture-app/account": "/post",
  "/capture-app/launch-access": "/post",
  "/signup/capturer": "/post",
  "/capture-jobs": "/post",
  "/capture-network": "/post",
  "/capturer": "/post",
  "/capturers": "/post",
  "/capturer-access": "/post",
  "/become-a-capturer": "/post",
  "/for-capturers": "/post",
  "/earn": "/post",
  "/sample-deliverables": "/#how-it-works",
  "/launch-map": "/post",
  "/updates": "/",
  "/careers": "/contact/robot-team?persona=robot-team&source=server-redirect",
  // Help lands on the site start page (sites are the primary audience).
  "/help": "/post",
  "/help/contact": "/post",
  "/help/category/:categorySlug": "/post",
  "/help/article/:articleSlug": "/post",
  // Every legacy target is a final destination: one 301, never a chain
  // through another legacy path such as /proof or /pricing.
  "/pilot-exchange": "/#how-it-works",
  "/pilot-exchange-guide": "/#how-it-works",
  "/qualified-opportunities": "/#how-it-works",
  "/qualified-opportunities-guide": "/#how-it-works",
  "/solutions": "/",
  "/docs": "/#how-it-works",
  "/exact-site-hosted-review": "/",
  "/sample-evaluation": "/#how-it-works",
  "/case-studies": "/#how-it-works",
  "/book-exact-site-review": "/contact/robot-team?persona=robot-team&buyerType=robot_team&interest=task-evaluation-run&path=task-evaluation-run&requestedOutputs=Task%20Evaluation%20Run&source=book-exact-site-review",
  "/policy-shortlist": "/questions",
  "/robot-match": "/questions",
  "/policy-improvement-run": "/questions",
  "/post-training-data-package": "/questions",
  "/post-training-policy-improvement-package": "/questions",
  "/data-packages": "/questions",
  "/blog": "/",
  "/environments": "/#how-it-works",
  "/marketplace": "/jobs",
  "/site-worlds": "/jobs",
  "/site-worlds/:slug": "/jobs",
  "/site-worlds/:slug/start": "/jobs",
  "/site-worlds/:slug/workspace": "/jobs",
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
