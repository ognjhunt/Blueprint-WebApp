/**
 * The public job pages (owner, 2026-12-08), unauthenticated and server-rendered so crawlers that run no JavaScript read them:
 *
 * - `GET /jobs/:slug`: 200 for an open job, 410 (noindex) once it is closed, withdrawn or unlisted, 404 for a reference that
 *   names no job. Only a reference of the form `j-<32 hex>` is answered here; every other `/jobs/<id>` is the company's page,
 *   served by the app as before.
 * - `GET /jobs`: the provider page. Only embed listings when SHOW_OPEN_JOBS is enabled.
 * - `GET /jobs.json`: the same public projection as JSON, filtered by `robot`, `state` and `kind` (the kind of job), readable cross-origin.
 * - `GET /sitemap.xml`: the static entries and every open job's page with its lastmod.
 *
 * Every read is the one cached index (`publicJobIndex`, ten minutes, shared in flight); nothing here reads per request. Each
 * route is limited per address (`limiter`), and a failure to read the index answers the page the app would have served.
 */
import type { NextFunction, Request, RequestHandler, Response, Router as ExpressRouter } from "express";
import { Router } from "express";
import { logger } from "../logger";
import { PUBLIC_JOB_SLUG, moreForApprovedCompanies, publicJobIndex, queryPublicJobs } from "../utils/publicJobPages";
import { JOBS_JSON_QUERY_PARAMS, type JobsJsonQueryParam } from "../utils/jobsJsonQueryParams";
import { gonePage, injectPublicPage, jobPage, jobPageJson, jobsJson, jobsListDataScript, jobsListPage, notFoundJobPage, type PublicPage } from "../utils/publicJobPageHtml";
import { buildSitemapXml } from "../utils/public-artifacts";
import { SHOW_OPEN_JOBS } from "../../client/src/lib/publicJobs";
import { shellFor } from "../utils/publicShell";

// Every cache asks again before reusing a page (Codex review, PR 1515): a withdrawn job answers 410 at the next request,
// not after a shared cache's copy runs out. The server's own index keeps the reads cheap.
const PAGE_CACHE = "public, no-cache";
const REFUSAL_CACHE = "public, max-age=60";

const one = (value: unknown): string | null => typeof value === "string" && value.length <= 80 ? value : null;

export function publicJobPagesRouter(options: { limiter?: RequestHandler } = {}): ExpressRouter {
  const router = Router();
  const limited: RequestHandler = options.limiter ?? ((_req, _res, next) => next());

  async function sendPage(req: Request, res: Response, page: PublicPage, shellPath: string) {
    const shell = await shellFor(shellPath, req.originalUrl);
    // No app document to start from (no provider, as in a test that mounts this router alone): the page's own plain document.
    const html = shell ? injectPublicPage(shell, page)
      : injectPublicPage(`<!doctype html><html lang="en"><head><meta charset="UTF-8" /></head><body><div id="root"></div></body></html>`, page);
    if (page.status !== 200) res.set("X-Robots-Tag", "noindex, nofollow");
    res.status(page.status).set("Cache-Control", page.status === 200 ? PAGE_CACHE : REFUSAL_CACHE).type("html").send(html);
  }

  router.get("/jobs.json", limited, async (req, res) => {
    try {
      const index = await publicJobIndex();
      // Read only through the named list, so llms.txt documents exactly what is read (`jobsJsonQueryParams.ts`).
      const param = Object.fromEntries(JOBS_JSON_QUERY_PARAMS.map(name => [name, one(req.query[name])])) as Record<JobsJsonQueryParam, string | null>;
      const wanted = queryPublicJobs(index, { robot: param.robot, state: param.state, kind: param.kind, page: Number(param.page) || 1,
        pageSize: Number(param.limit) || 50 });
      // The count of jobs shown only to approved companies; when it cannot be read the list is still served, with none.
      const more = await moreForApprovedCompanies().catch(error => { logger.warn({ err: error }, "Could not count the jobs shown only to approved companies"); return 0; });
      // Public, read-only data, so a browser-based agent may read it from any page. GET only; nothing else here sends this.
      res.set("Access-Control-Allow-Origin", "*").set("Cache-Control", PAGE_CACHE).json(jobsJson(wanted, Date.now(), more));
    } catch (error) {
      logger.warn({ err: error }, "Could not read the public jobs");
      res.set("Cache-Control", "no-store").status(503).json({ error: "Jobs are not available right now." });
    }
  });

  // One job for the React page (in-app navigation to the same address): the public fields and a few more open jobs.
  router.get("/api/public/job-pages/:slug", limited, async (req, res) => {
    const slug = String(req.params.slug);
    try {
      const index = await publicJobIndex();
      const job = PUBLIC_JOB_SLUG.test(slug) ? index.bySlug.get(slug) : undefined;
      if (!job) {
        res.set("Cache-Control", REFUSAL_CACHE);
        return res.status(index.gone.has(slug) ? 410 : 404).json({ status: index.gone.has(slug) ? "gone" : "missing" });
      }
      res.set("Cache-Control", PAGE_CACHE).json(jobPageJson(job, index));
    } catch (error) {
      logger.warn({ err: error }, "Could not read a public job");
      res.set("Cache-Control", "no-store").status(503).json({ error: "This job is not available right now." });
    }
  });

  // The Find jobs page holds empty space for the list while /jobs.json loads (`data-pj-pending`). With no job to list, or no
  // way to tell, the page is sent as it was prerendered with one style that hides that space from the first paint, so it
  // does not collapse after the read. The elements stay in the document, so hydration still matches.
  const NO_OPEN_JOBS_STYLE = "<style data-no-open-jobs>[data-pj-pending]{display:none}</style>";
  async function sendWithoutList(req: Request, res: Response, next: NextFunction) {
    const shell = await shellFor("/jobs", req.originalUrl);
    if (!shell || !shell.includes("</head>")) return next();
    res.status(200).set("Cache-Control", "no-cache").type("html").send(shell.replace("</head>", () => `${NO_OPEN_JOBS_STYLE}</head>`));
  }

  router.get("/jobs", limited, async (req, res, next) => {
    // During outreach serve just the provider page, without reading or embedding any live listings.
    if (!SHOW_OPEN_JOBS) return next();
    try {
      const index = await publicJobIndex();
      const more = await moreForApprovedCompanies().catch(() => 0);
      // No job open at all (none with a page, none shown only to approved companies): the app's own page, without the held space.
      if (!index.open.length && more <= 0) return await sendWithoutList(req, res, next);
      const now = Date.now();
      const page = jobsListPage(index, { robot: one(req.query.robot), state: one(req.query.state), page: Number(one(req.query.page)) || 1 }, now, more);
      const shell = await shellFor("/jobs", req.originalUrl);
      // Nothing to start from: the app's own page.
      if (!shell) return next();
      // With the list `/jobs.json` would answer for this address, so the browser shows it without asking for it again.
      res.status(200).set("Cache-Control", "no-cache").type("html")
        .send(injectPublicPage(shell, { ...page, bodyHtml: page.bodyHtml + jobsListDataScript(page.data, now, more) }));
    } catch (error) {
      logger.warn({ err: error }, "Could not read the public jobs for /jobs");
      // The index cannot be read, so nothing is known to list: the same page, without the held space.
      try { await sendWithoutList(req, res, next); } catch { next(); }
    }
  });

  router.get("/jobs/:slug", limited, async (req, res, next) => {
    const slug = String(req.params.slug);
    // Every other `/jobs/<id>` is the company's page, served by the app.
    if (!slug.startsWith("j-")) return next();
    try {
      if (!PUBLIC_JOB_SLUG.test(slug)) return await sendPage(req, res, notFoundJobPage(), "/jobs/job-page");
      const index = await publicJobIndex();
      const job = index.bySlug.get(slug);
      if (job) return await sendPage(req, res, jobPage(job, index), "/jobs/job-page");
      return await sendPage(req, res, index.gone.has(slug) ? gonePage() : notFoundJobPage(), "/jobs/job-page");
    } catch (error) {
      logger.warn({ err: error }, "Could not read a public job page");
      res.set("Cache-Control", "no-store").status(503).type("text/plain").send("This job page is not available right now. Try again shortly.");
    }
  });

  router.get("/sitemap.xml", limited, async (req, res, next) => {
    try {
      const index = await publicJobIndex();
      res.set("Cache-Control", "public, max-age=900").type("application/xml")
        .send(buildSitemapXml(undefined, index.open.map(job => ({ path: `/jobs/${job.slug}`, lastmod: job.postedOn }))));
    } catch (error) {
      // The static entries alone, as before, when the open jobs cannot be read.
      logger.warn({ err: error }, "Could not read the public jobs for the sitemap");
      next();
    }
  });

  return router;
}
