/**
 * The one-click links in the outcome questions (PACKAGE_E E8).
 *
 * `GET /api/job-outcomes/:token` shows a small confirm page and records nothing: email scanners
 * follow links. `POST` (the page's button) records the answer the link carries and redirects to
 * the thank-you page. On a "Not going ahead" link the page has one button per reason
 * (`NOT_GOING_AHEAD_REASONS`, and "Rather not say"), each a form whose action names its reason
 * (`?reason=`), so the reason is one press too. The signed, single-purpose token is the credential, so
 * the page is a plain form with no CSRF header; a forged post would need the token itself, and could
 * only choose among the fixed reasons. A link reveals nothing but the answer it carries: no name, no
 * job, no company. Rate limiting is the global `/api` limiter.
 *
 * On a "Robot stopped" link where both sides agreed the final terms under the `.2` statements, the page asks "How did it
 * end?" instead (`STOPPED_ENDINGS`): "It ran its agreed length" records it (`?ending=`); "It stopped early" opens the same
 * page with `?ending=early` (a GET, recording nothing), which asks why (`STOPPED_EARLY_REASONS`, and "Rather not say"),
 * each a form naming its reason (`?ending=early&stoppedReason=`). Elsewhere "Robot stopped" keeps its one button.
 */
import { Router, type Response } from "express";
import { NOT_GOING_AHEAD_REASONS, NOT_GOING_AHEAD_REASON_LABELS, OUTCOME_STATE_LABELS, RATHER_NOT_SAY_LABEL, isNotGoingAheadReason }
  from "../../client/src/lib/jobOutcomeStates";
import { logger } from "../logger";
import { STOPPED_EARLY_QUESTION, STOPPED_EARLY_REASONS, STOPPED_ENDINGS, STOPPED_ENDING_QUESTION, isStoppedEarlyReason, isStoppedEnding }
  from "../../client/src/lib/deploymentRecord";
import { outcomeLinkAsksEnding, recordOutcomeAnswer } from "../utils/jobOutcomes";
import { JOB_OUTCOME_TOKEN_PATTERN, verifyJobOutcomeToken } from "../utils/jobOutcomeToken";

const router = Router();

export const OUTCOME_LINK_NOT_WORKING = "This link no longer works.";
/** Under the dead-link heading: the one other way to answer. */
export const OUTCOME_LINK_NOT_WORKING_NEXT = "You can email hello@tryblueprint.io instead.";
/** When the answer store cannot be reached: what happened, then what to do. */
export const OUTCOME_NOT_RECORDED = "We couldn't record that just now.";
export const OUTCOME_NOT_RECORDED_NEXT = "Please open the link again shortly.";
export const OUTCOME_CONFIRM_HEADING = "Record your answer";
export const OUTCOME_CONFIRM_BUTTON = "Record this answer";
/** Above the reason buttons on a "Not going ahead" link. */
export const OUTCOME_REASON_QUESTION = "What is the main reason? Press one.";
export const OUTCOME_THANKS_PATH = "/job-outcome/thanks";

const page = (body: string) => `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex">
<title>Blueprint</title><style>
:root{color-scheme:light}body{font-family:"Schibsted Grotesk",system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;font-size:17px;margin:0;padding:32px 16px;line-height:1.5;background:#fff;color:#14201a}h1{font-size:28px;line-height:1.15;letter-spacing:-.02em}a{color:#1c4532}
main{max-width:480px;margin:0 auto}button{font:inherit;font-weight:600;padding:12px 20px;min-height:48px;border-radius:8px;border:1.5px solid #1c4532;background:#1c4532;color:#fff;cursor:pointer}button:hover{background:#153526}button:focus-visible{outline:2px solid #14201a;outline-offset:2px}
</style></head><body><main>${body}</main></body></html>`;

function send(res: Response, status: number, html: string) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("X-Robots-Tag", "noindex");
  return res.status(status).type("html").send(html);
}

const notWorking = (res: Response) => send(res, 404, page(`<h1>${OUTCOME_LINK_NOT_WORKING}</h1><p>${OUTCOME_LINK_NOT_WORKING_NEXT}</p>`));
const notRecorded = (res: Response) => send(res, 503, page(`<h1>${OUTCOME_NOT_RECORDED}</h1><p>${OUTCOME_NOT_RECORDED_NEXT}</p>`));

router.get("/:token", async (req, res) => {
  const token = String(req.params.token || "");
  const payload = verifyJobOutcomeToken(token);
  if (!payload || !JOB_OUTCOME_TOKEN_PATTERN.test(token)) return notWorking(res);
  // Every label is a fixed string and the token matched its character pattern: nothing here needs escaping.
  const answer = `<h1>${OUTCOME_CONFIRM_HEADING}</h1><p>Your answer: <strong>${OUTCOME_STATE_LABELS[payload.state]}</strong></p>`;
  const button = (query: string, label: string) => `<form method="post" action="/api/job-outcomes/${token}${query}" style="margin:0 0 8px"><button type="submit">${label}</button></form>`;
  if (await outcomeLinkAsksEnding(payload)) {
    if (req.query.ending === "early") return send(res, 200, page(`${answer}<p>${STOPPED_EARLY_QUESTION}</p>
${STOPPED_EARLY_REASONS.map(reason => button(`?ending=early&amp;stoppedReason=${reason.code}`, reason.label)).join("\n")}
${button("?ending=early", RATHER_NOT_SAY_LABEL)}`));
    const [agreedLength, early] = STOPPED_ENDINGS;
    return send(res, 200, page(`${answer}<p>${STOPPED_ENDING_QUESTION}</p>
${button(`?ending=${agreedLength.code}`, agreedLength.label)}
<form method="get" action="/api/job-outcomes/${token}" style="margin:0 0 8px"><input type="hidden" name="ending" value="${early.code}"><button type="submit">${early.label}</button></form>`));
  }
  if (payload.state !== "not_going_ahead")
    return send(res, 200, page(`${answer}
<form method="post" action="/api/job-outcomes/${token}"><button type="submit">${OUTCOME_CONFIRM_BUTTON}</button></form>`));
  return send(res, 200, page(`${answer}<p>${OUTCOME_REASON_QUESTION}</p>
${NOT_GOING_AHEAD_REASONS.map(reason => button(`?reason=${reason}`, NOT_GOING_AHEAD_REASON_LABELS[reason])).join("\n")}
${button("", RATHER_NOT_SAY_LABEL)}`));
});

router.post("/:token", async (req, res) => {
  const token = String(req.params.token || "");
  try {
    // The reason a "Not going ahead" page's button names; anything else is not recorded (`recordOutcomeAnswer`).
    const pressed = typeof req.query.reason === "string" ? req.query.reason : (req.body as { reason?: unknown } | undefined)?.reason;
    // How a stopped deployment ended, as a "Robot stopped" page's button names it; recorded only under `.2` terms.
    const field = (name: "ending" | "stoppedReason") => typeof req.query[name] === "string" ? req.query[name]
      : (req.body as Record<string, unknown> | undefined)?.[name];
    const ending = field("ending"), stoppedReason = field("stoppedReason");
    const result = await recordOutcomeAnswer(token, new Date(), { reason: isNotGoingAheadReason(pressed) ? pressed : undefined,
      ending: isStoppedEnding(ending) ? ending : undefined, stoppedReason: isStoppedEarlyReason(stoppedReason) ? stoppedReason : undefined });
    if (!result.ok) {
      if (result.reason === "store_unavailable") return notRecorded(res);
      return notWorking(res);
    }
    res.setHeader("Cache-Control", "no-store");
    if (result.finalAlready) return res.redirect(303, `${OUTCOME_THANKS_PATH}?already=${result.finalAlready}`);
    return res.redirect(303, `${OUTCOME_THANKS_PATH}?answer=${result.state}${result.notGoingAheadReason ? `&reason=${result.notGoingAheadReason}` : ""}`);
  } catch (error) {
    logger.warn({ error }, "Could not record an outcome answer");
    return notRecorded(res);
  }
});

export default router;
