/**
 * The one-press answers in the day-after email "Did the visit happen?" (owner, 2026-12-08), as `job-outcomes.ts` does for the
 * outcome questions: `GET /api/site-visit/:token` shows a small confirm page and records nothing (email scanners follow
 * links); its button (`POST`) records the answer the signed link carries, then redirects to a thank-you page. The signed,
 * single-purpose token (`siteVisitToken.ts`) is the credential. A link reveals nothing but the answer it carries.
 */
import { Router, type Response } from "express";
import { logger } from "../logger";
import { answerVisitHappened } from "../utils/siteVisit";
import { SITE_VISIT_TOKEN_PATTERN, verifySiteVisitToken } from "../utils/siteVisitToken";

const router = Router();
export const VISIT_LINK_NOT_WORKING = "This link no longer works.";
export const VISIT_LINK_NOT_WORKING_NEXT = "Open your job page to answer, or email hello@tryblueprint.io.";
export const VISIT_CONFIRM_HEADING = "Record your answer";
export const VISIT_CONFIRM_BUTTON = "Record this answer";
export const VISIT_THANKS_YES = "Thanks. We recorded that the site visit happened. The company can now send final terms from its job page.";
export const VISIT_THANKS_NO = "Thanks. We recorded that the site visit did not happen. You can propose or record a new time on your job page.";

export const VISIT_THANKS_STANDS = "Thanks. We recorded your answer. The other side said the visit happened.";

const page = (body: string) => `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex">
<title>Fullshift</title><style>
:root{color-scheme:light}body{font-family:"Schibsted Grotesk",system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;font-size:17px;margin:0;padding:32px 16px;line-height:1.5;background:#fff;color:#181a19}h1{font-size:28px;line-height:1.15;letter-spacing:-.02em}a{color:#181a19}
main{max-width:480px;margin:0 auto}button{font:inherit;font-weight:600;padding:12px 20px;min-height:48px;border-radius:8px;border:1.5px solid #181a19;background:#181a19;color:#fff;cursor:pointer}button:hover{background:#3a3d3b}button:focus-visible{outline:2px solid #181a19;outline-offset:2px}
</style></head><body><main>${body}</main></body></html>`;

function send(res: Response, status: number, html: string) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("X-Robots-Tag", "noindex");
  return res.status(status).type("html").send(html);
}
const notWorking = (res: Response) => send(res, 404, page(`<h1>${VISIT_LINK_NOT_WORKING}</h1><p>${VISIT_LINK_NOT_WORKING_NEXT}</p>`));

router.get("/:token", (req, res) => {
  const token = String(req.params.token || "");
  const payload = verifySiteVisitToken(token);
  if (!payload || !SITE_VISIT_TOKEN_PATTERN.test(token)) return notWorking(res);
  return send(res, 200, page(`<h1>${VISIT_CONFIRM_HEADING}</h1><p>Did the site visit happen? Your answer: <strong>${payload.a === "yes" ? "Yes" : "No"}</strong></p>
<form method="post" action="/api/site-visit/${token}"><button type="submit">${VISIT_CONFIRM_BUTTON}</button></form>`));
});

router.post("/:token", async (req, res) => {
  const token = String(req.params.token || "");
  const payload = verifySiteVisitToken(token);
  if (!payload) return notWorking(res);
  try {
    const result = await answerVisitHappened({ requestId: payload.r, companyId: payload.c, side: payload.by, answer: payload.a, rev: payload.v });
    if (!result.ok) {
      const next = result.reason === "stale" || result.reason === "wrong_state" ? "The visit changed since this email was sent. Open your job page to see where it stands."
        : result.reason === "past" ? "The visit has not started yet." : VISIT_LINK_NOT_WORKING_NEXT;
      return send(res, result.reason === "withdrawn" || result.reason === "not_met" ? 404 : 409, page(`<h1>${VISIT_LINK_NOT_WORKING}</h1><p>${next}</p>`));
    }
    return send(res, 200, page(`<h1>${payload.a === "yes" ? VISIT_THANKS_YES : result.stands ? VISIT_THANKS_STANDS : VISIT_THANKS_NO}</h1>`));
  } catch (error) {
    logger.warn({ error }, "Could not record a site visit answer");
    return send(res, 503, page("<h1>We couldn't record that just now.</h1><p>Please open the link again shortly.</p>"));
  }
});

export default router;
