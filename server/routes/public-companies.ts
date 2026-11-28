/**
 * The public list of deployment companies and each one's page (spec 10, owner 2026-11-28; `companyProfiles.ts`). No
 * sign-in; the global /api limit applies. Only a company listed under the offer statement that says so; never its terms,
 * a contact detail or its id. The list is read at most once a minute per process, and emptied when an offer is saved.
 *
 * - `GET /api/public/companies?kind=&robot=&state=&page=`: one page of cards, filtered.
 * - `GET /api/public/companies/:slug`: one company's page; 404 for any other slug.
 * - `GET /api/public/companies/:slug/mark?v=<digest>`: its icon as Blueprint stores it; a bare 404 otherwise.
 */
import { Router, type Request, type Response } from "express";
import { logger } from "../logger";
import { COMPANY_SLUG } from "../../client/src/lib/companyProfiles";
import { companyFiltersOf, listPublicCompanies, publicCompanyMark, publicCompanyProfile } from "../utils/companyProfiles";

const router = Router();

router.get("/", async (req: Request, res: Response) => {
  try {
    const page = Number.parseInt(String(req.query.page ?? "0"), 10);
    const list = await listPublicCompanies(companyFiltersOf(req.query as Record<string, unknown>),
      Number.isInteger(page) && page >= 0 && page < 1000 ? page : 0);
    res.set("Cache-Control", "private, no-cache");
    return res.json(list);
  } catch (error) {
    logger.warn({ error }, "Could not list the public deployment companies");
    res.set("Cache-Control", "no-store");
    return res.status(503).json({ companies: [], total: 0, nextPage: null, error: "The list could not be loaded. Reload the page to try again." });
  }
});

router.get("/:slug", async (req: Request, res: Response) => {
  res.set("Cache-Control", "private, no-cache");
  const slug = String(req.params.slug || "");
  if (!COMPANY_SLUG.test(slug)) return res.status(404).json({ error: "This company page does not exist." });
  try {
    const profile = await publicCompanyProfile(slug);
    if (!profile) return res.status(404).json({ error: "This company page does not exist." });
    return res.json({ profile });
  } catch (error) {
    logger.warn({ error }, "Could not read a public company page");
    return res.status(503).json({ error: "This company's page could not be loaded. Try again shortly." });
  }
});

router.get("/:slug/mark", async (req: Request, res: Response) => {
  res.set("Cache-Control", "no-store");
  const slug = String(req.params.slug || ""), digest = String(req.query.v || "");
  if (!COMPANY_SLUG.test(slug) || !/^[a-f0-9]{64}$/.test(digest)) return res.status(404).end();
  try {
    const bytes = await publicCompanyMark(slug, digest);
    if (!bytes) return res.status(404).end();
    const { COMPANY_MARK_HEADERS } = await import("../utils/companyMark");
    res.status(200).set({ ...COMPANY_MARK_HEADERS, "Content-Length": String(bytes.length) });
    return res.end(bytes);
  } catch {
    return res.status(404).end();
  }
});

export default router;
