/**
 * The optional text alerts' routes (owner, 2026-11-28; `server/utils/textAlerts.ts`). Every one answers 404 unless the
 * feature is on (Twilio configured AND `BLUEPRINT_TEXT_ALERTS=on`), before it reads anything.
 *
 * Site, on the router mounted at `/api/site-task-brief` (registered before its other routes):
 * - `GET  /text-alerts`                  whether the feature is on, for the pages that offer "Text me my link";
 * - `POST /find-by-phone`                "Text me my link": always the same answer (`FIND_BY_PHONE_ANSWER`);
 * - `POST /:token/text-alerts`           "Text me a code" (owner link only): `{ phone, statementVersion }`;
 * - `POST /:token/text-alerts/confirm`   `{ code }`;
 * - `DELETE /:token/text-alerts`         "Turn off".
 *
 * Company, on the router mounted at `/api/site-worlds` (signed in, approved deployment company):
 * `GET`, `POST`, `POST /confirm` and `DELETE` on `/text-alerts`.
 *
 * Nothing here logs, echoes or puts in a URL the number: a page gets back only `TextAlertsView`.
 */
import type { Request, Response, Router } from "express";
import { z } from "zod";
import { csrfProtection } from "../middleware/csrf";
import verifyFirebaseToken from "../middleware/verifyFirebaseToken";
import { verifyCaptureUploadToken } from "../utils/captureUploadToken";
import { confirmTextAlerts, findJobsByPhoneSoon, readTextAlertsView, startTextAlerts, textAlertsEnabled, turnOffTextAlerts,
  type TextAlertsRefusal, type TextAlertsResult, type TextAlertsScope } from "../utils/textAlerts";
import { COMPANY_TEXT_ALERTS_STATEMENT, COMPANY_TEXT_ALERTS_STATEMENT_VERSION, FIND_BY_PHONE_ANSWER, SITE_TEXT_ALERTS_STATEMENT,
  SITE_TEXT_ALERTS_STATEMENT_VERSION, TEXT_ALERTS_CODE_ENDED, TEXT_ALERTS_FAILED, TEXT_ALERTS_NOT_US, TEXT_ALERTS_NUMBER_REFUSED,
  TEXT_ALERTS_STATEMENT_CHANGED, TEXT_ALERTS_TOO_MANY_CODES, TEXT_ALERTS_WRONG_CODE } from "../../client/src/lib/textAlerts";

const NOT_FOUND = { error: "Not found." };
const startSchema = z.object({ phone: z.string().max(40), statementVersion: z.string().max(100) }).strict();
const confirmSchema = z.object({ code: z.string().max(20) }).strict();
const findSchema = z.object({ phone: z.string().max(40) }).strict();

const REFUSAL: Readonly<Record<TextAlertsRefusal, { status: number; error: string }>> = {
  statement_changed: { status: 409, error: TEXT_ALERTS_STATEMENT_CHANGED },
  number_invalid: { status: 400, error: TEXT_ALERTS_NOT_US },
  too_many_codes: { status: 429, error: TEXT_ALERTS_TOO_MANY_CODES },
  number_refused: { status: 400, error: TEXT_ALERTS_NUMBER_REFUSED },
  wrong_code: { status: 400, error: TEXT_ALERTS_WRONG_CODE },
  code_ended: { status: 410, error: TEXT_ALERTS_CODE_ENDED },
  not_available: { status: 409, error: TEXT_ALERTS_FAILED },
  unavailable: { status: 503, error: TEXT_ALERTS_FAILED },
};

function answer(res: Response, result: TextAlertsResult) {
  if (result.ok) return res.json({ ok: true, textAlerts: result.view });
  const refusal = REFUSAL[result.reason];
  return res.status(refusal.status).json({ ok: false, code: result.reason, error: refusal.error });
}

/** Feature off: a bare 404, before anything is read. */
function featureOn(_req: Request, res: Response, next: () => void) {
  res.setHeader("Cache-Control", "no-store");
  if (!textAlertsEnabled()) return res.status(404).json(NOT_FOUND);
  return next();
}

/** The site's own job, from its owner link: a film-only link is refused. */
function siteJob(req: Request, res: Response): string | null {
  const payload = verifyCaptureUploadToken(String(req.params.token || ""));
  if (!payload) { res.status(404).json({ error: "That link is not valid any more." }); return null; }
  if (payload.scope !== "owner") { res.status(403).json({ error: "Open the owner's job link to change texts." }); return null; }
  return payload.requestId;
}

async function guarded(res: Response, work: () => Promise<TextAlertsResult>) {
  try { return answer(res, await work()); }
  catch { return res.status(503).json({ ok: false, code: "unavailable", error: TEXT_ALERTS_FAILED }); }
}

export function registerSiteTextAlertRoutes(router: Router) {
  // The start page asks this on every load. While the feature is off it answers a plain "no" (not a 404, which a
  // browser reports as an error on a public page); it says nothing else, and every other route here stays 404.
  router.get("/text-alerts", (_req, res) => textAlertsEnabled()
    ? res.json({ available: true, statement: { version: SITE_TEXT_ALERTS_STATEMENT_VERSION, text: SITE_TEXT_ALERTS_STATEMENT } })
    : res.json({ available: false }));

  // One answer, at once, for every ask: the work (caps, lookup, texts) happens after it, so neither the answer nor its
  // timing says whether the number is on a job.
  router.post("/find-by-phone", featureOn, csrfProtection, (req, res) => {
    const body = findSchema.safeParse(req.body ?? {});
    res.status(202).json({ ok: true, message: FIND_BY_PHONE_ANSWER });
    findJobsByPhoneSoon({ phone: body.success ? body.data.phone : null, address: String(req.ip ?? "") });
  });

  router.post("/:token/text-alerts", featureOn, csrfProtection, async (req, res) => {
    const requestId = siteJob(req, res);
    if (!requestId) return;
    const body = startSchema.safeParse(req.body ?? {});
    if (!body.success) return res.status(400).json({ ok: false, code: "number_invalid", error: TEXT_ALERTS_NOT_US });
    return guarded(res, () => startTextAlerts({ scope: "site", id: requestId, ...body.data }));
  });

  router.post("/:token/text-alerts/confirm", featureOn, csrfProtection, async (req, res) => {
    const requestId = siteJob(req, res);
    if (!requestId) return;
    const body = confirmSchema.safeParse(req.body ?? {});
    if (!body.success) return res.status(400).json({ ok: false, code: "wrong_code", error: TEXT_ALERTS_WRONG_CODE });
    return guarded(res, () => confirmTextAlerts({ scope: "site", id: requestId, code: body.data.code }));
  });

  router.delete("/:token/text-alerts", featureOn, csrfProtection, async (req, res) => {
    const requestId = siteJob(req, res);
    if (!requestId) return;
    return guarded(res, () => turnOffTextAlerts({ scope: "site", id: requestId }));
  });
}

/** The signed-in company: an approved deployment company under the current Terms, never the internal test company. */
async function companyOf(res: Response): Promise<string | null> {
  const user = res.locals.firebaseUser;
  if (!user?.email || user.email_verified !== true) { res.status(403).json({ error: "Use your approved company's verified account." }); return null; }
  const [{ accessRecordId, getAccessRecordForEmail }, { companyMaySeeJobs }, { hasInternalTestCompanyMarker, isInternalTestCompanyRow }]
    = await Promise.all([import("../utils/robotTeamEarlyAccess"), import("../utils/companyTerms"), import("../utils/internalTestCompany")]);
  const access = await getAccessRecordForEmail(user.email);
  const companyId = accessRecordId(user.email);
  if (access?.status !== "approved" || access.partnerRole === "technology" || hasInternalTestCompanyMarker(access)
    || isInternalTestCompanyRow(companyId, access) || !companyMaySeeJobs(access as never)) {
    res.status(403).json({ error: "Only an approved deployment company can turn on texts." });
    return null;
  }
  return companyId;
}

export function registerCompanyTextAlertRoutes(router: Router) {
  const scope: TextAlertsScope = "company";
  router.get("/text-alerts", featureOn, csrfProtection, verifyFirebaseToken, async (_req, res) => {
    res.set("Vary", "Authorization");
    try {
      const companyId = await companyOf(res);
      if (!companyId) return;
      return res.json({ textAlerts: await readTextAlertsView(scope, companyId),
        statement: { version: COMPANY_TEXT_ALERTS_STATEMENT_VERSION, text: COMPANY_TEXT_ALERTS_STATEMENT } });
    } catch { return res.status(503).json({ error: TEXT_ALERTS_FAILED }); }
  });
  router.post("/text-alerts", featureOn, csrfProtection, verifyFirebaseToken, async (req, res) => {
    const body = startSchema.safeParse(req.body ?? {});
    if (!body.success) return res.status(400).json({ ok: false, code: "number_invalid", error: TEXT_ALERTS_NOT_US });
    try {
      const companyId = await companyOf(res);
      if (!companyId) return;
      return guarded(res, () => startTextAlerts({ scope, id: companyId, ...body.data }));
    } catch { return res.status(503).json({ error: TEXT_ALERTS_FAILED }); }
  });
  router.post("/text-alerts/confirm", featureOn, csrfProtection, verifyFirebaseToken, async (req, res) => {
    const body = confirmSchema.safeParse(req.body ?? {});
    if (!body.success) return res.status(400).json({ ok: false, code: "wrong_code", error: TEXT_ALERTS_WRONG_CODE });
    try {
      const companyId = await companyOf(res);
      if (!companyId) return;
      return guarded(res, () => confirmTextAlerts({ scope, id: companyId, code: body.data.code }));
    } catch { return res.status(503).json({ error: TEXT_ALERTS_FAILED }); }
  });
  router.delete("/text-alerts", featureOn, csrfProtection, verifyFirebaseToken, async (_req, res) => {
    try {
      const companyId = await companyOf(res);
      if (!companyId) return;
      return guarded(res, () => turnOffTextAlerts({ scope, id: companyId }));
    } catch { return res.status(503).json({ error: TEXT_ALERTS_FAILED }); }
  });
}
