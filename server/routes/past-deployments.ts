/**
 * Past deployments a deployment company adds, done outside Fullshift (owner, 2026-12-16; `utils/pastDeployments.ts`).
 * Signed in as an approved deployment company (the offer routes' account checks, `pilotOfferCompany`), mounted at
 * `/api/past-deployments`:
 * - `GET /`: its entries, or `{ page: false }` before its company page starts;
 * - `PUT /`: `{ entries }`, every entry, screened as the offer form's past work is.
 */
import { Router, type Request, type Response } from "express";
import { logger } from "../logger";
import { csrfProtection } from "../middleware/csrf";
import verifyFirebaseToken from "../middleware/verifyFirebaseToken";
import { PROFILE_REFUSAL_SENTENCES } from "../../client/src/lib/companyProfiles";
import { PAST_DEPLOYMENTS_LOAD_FAILED, PAST_DEPLOYMENTS_PUBLISH_FIRST, PAST_DEPLOYMENTS_SAVE_FAILED } from "../../client/src/lib/pastDeployments";
import { companyPastDeployments, PAST_WORK_NOT_CHECKED, pastDeploymentsInputSchema, pastDeploymentsRefusal, savePastDeployments }
  from "../utils/pastDeployments";

export const companyPastDeploymentsRouter = Router();
companyPastDeploymentsRouter.use(csrfProtection, verifyFirebaseToken);

async function company(res: Response) {
  const { pilotOfferCompany } = await import("./site-worlds");
  return pilotOfferCompany(res);
}

companyPastDeploymentsRouter.get("/", async (_req: Request, res: Response) => {
  res.set("Cache-Control", "private, no-store");
  res.set("Vary", "Authorization");
  try {
    const signedIn = await company(res);
    if (!signedIn) return;
    return res.json(await companyPastDeployments(signedIn.companyId, signedIn.access));
  } catch (error) {
    logger.warn({ error }, "Could not read a company's past deployments");
    return res.status(503).json({ error: PAST_DEPLOYMENTS_LOAD_FAILED });
  }
});

companyPastDeploymentsRouter.put("/", async (req: Request, res: Response) => {
  res.set("Cache-Control", "private, no-store");
  const input = pastDeploymentsInputSchema.safeParse(req.body);
  if (!input.success) return res.status(400).json({ error: pastDeploymentsRefusal(input.error.issues) });
  try {
    const signedIn = await company(res);
    if (!signedIn) return;
    const result = await savePastDeployments({ companyId: signedIn.companyId, entries: input.data });
    if (!result.ok) return result.reason === "no_page" ? res.status(409).json({ error: PAST_DEPLOYMENTS_PUBLISH_FIRST })
      : res.status(400).json({ error: PROFILE_REFUSAL_SENTENCES[result.reason] });
    // E-3: saved, but a line the model name check could not read now is shown to nobody yet; the page says so.
    return res.json({ ok: true, view: result.view, ...(result.unchecked ? { fieldError: PAST_WORK_NOT_CHECKED } : {}) });
  } catch (error) {
    logger.warn({ error }, "Could not save a company's past deployments");
    return res.status(503).json({ error: PAST_DEPLOYMENTS_SAVE_FAILED });
  }
});
