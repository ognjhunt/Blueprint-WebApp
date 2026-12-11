/**
 * The two emailed links of a deployment company application (owner, 2026-12-02; `utils/companyApplicationLinks.ts`).
 *
 * The owner's one press from email: `GET /api/company-application/decide/:token` shows the application (company,
 * website, work email domain, when it applied, and the automatic check's reasons) and one button, and decides nothing:
 * email scanners follow links. `POST` (the page's button) decides through `decideAccessApplication`, exactly as the
 * approvals page does, with the same approval or decline email, recorded as decided by the owner via the emailed link
 * (`OWNER_EMAIL_LINK_DECIDED_BY`). An application that is no longer waiting, or that changed after the email was
 * written, is refused in plain words. The signed, single-purpose token is the credential, so the page is a plain form
 * with no CSRF header, as the outcome questions' links are (`routes/job-outcomes.ts`); a forged post would need the token
 * itself, and could only make the one decision it carries. Rate limiting is the global `/api` limiter.
 *
 * The applicant's status: `GET /api/company-application/status/:token`, read by `/partners/application/:token`. Where the
 * application stands, in plain words, and for an approved company a fresh set-up link. It decides nothing.
 */
import { Router, type Response } from "express";
import { dbAdmin as db } from "../../client/src/lib/firebaseAdmin";
import { companyCheckReasonWords, domainTieWords } from "../../client/src/lib/companyCheck";
import type { ApplicationStatusView } from "../../client/src/lib/companyApplicationStatus";
import { logger } from "../logger";
import { robotTeamAccountInvitation } from "../utils/accountInvitations";
import { appOrigin } from "../utils/appOrigin";
import { applicationRevision, COMPANY_APPLICATION_TOKEN_PATTERN, OWNER_DECISION_PATH, verifyApplicationStatusToken,
  verifyOwnerDecisionToken, type OwnerDecision } from "../utils/companyApplicationLinks";
import { emailDomain, websiteHost } from "../utils/companyCheck";
import { accessRecordId, decideAccessApplication, lastDecline, OWNER_EMAIL_LINK_DECIDED_BY, ROBOT_TEAM_ACCESS_COLLECTION,
  type RobotTeamAccessRecord } from "../utils/robotTeamEarlyAccess";

const router = Router();

export const DECISION_LINK_NOT_WORKING = "This link no longer works.";
export const DECISION_NOT_WAITING = "This application is no longer waiting.";
export const DECISION_CHANGED = "This application changed after this email was sent.";
export const DECISION_NOT_RECORDED = "We couldn't record that just now.";
const HEADINGS: Record<OwnerDecision, string> = { approved: "Approve this deployment company?", declined: "Decline this deployment company?" };
const BUTTONS: Record<OwnerDecision, string> = { approved: "Approve", declined: "Decline" };
/** Above the decline button: what the note is for. */
export const DECLINE_NOTE_LABEL = "Note for the company (optional). It is shown on its application page, never in the email.";
export const DECIDES_NOTHING_YET = "Nothing is decided until you press the button.";

const escapeHtml = (value: unknown) => String(value ?? "").replace(/[&<>"']/g, (char) =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" })[char]!);

const dateWords = (iso: unknown) => {
  const at = Date.parse(String(iso ?? ""));
  return Number.isFinite(at) ? new Date(at).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" })
    : "an unknown date";
};

const page = (body: string) => `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex">
<title>Blueprint</title><style>
:root{color-scheme:light}body{font-family:"Schibsted Grotesk",system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;font-size:17px;margin:0;padding:32px 16px;line-height:1.5;background:#fff;color:#14201a}h1{font-size:28px;line-height:1.15;letter-spacing:-.02em}a{color:#1c4532}
main{max-width:560px;margin:0 auto}dl{display:grid;grid-template-columns:max-content 1fr;gap:4px 16px}dt{font-weight:600}dd{margin:0;overflow-wrap:anywhere}
button{font:inherit;font-weight:600;padding:12px 20px;min-height:48px;border-radius:8px;border:1.5px solid #1c4532;background:#1c4532;color:#fff;cursor:pointer}button:hover{background:#153526}button:focus-visible{outline:2px solid #14201a;outline-offset:2px}
textarea{font:inherit;width:100%;box-sizing:border-box;min-height:88px;margin:4px 0 12px;padding:12px;border:1.5px solid #7f8c83;border-radius:8px;background:#fff;color:#14201a}label{display:block}
</style></head><body><main>${body}</main></body></html>`;

function send(res: Response, status: number, html: string) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("X-Robots-Tag", "noindex");
  return res.status(status).type("html").send(html);
}

const approvalsLink = () => `<p><a href="${escapeHtml(`${appOrigin()}/admin/robot-team-access`)}">Open the approvals page</a></p>`;
const notWorking = (res: Response) => send(res, 404, page(`<h1>${DECISION_LINK_NOT_WORKING}</h1>${approvalsLink()}`));
const notRecorded = (res: Response) => send(res, 503, page(`<h1>${DECISION_NOT_RECORDED}</h1><p>Open the link again shortly.</p>${approvalsLink()}`));

/** Why a decision link cannot decide: the application is gone, decided, or changed since the email. */
function refusal(res: Response, record: RobotTeamAccessRecord | undefined) {
  if (!record) return notWorking(res);
  if (record.status !== "applied") {
    const how = record.status === "approved" ? "approved" : "declined";
    return send(res, 409, page(`<h1>${DECISION_NOT_WAITING}</h1><p>It was ${how} on ${escapeHtml(dateWords(record.decidedAtIso))}.</p>${approvalsLink()}`));
  }
  return send(res, 409, page(`<h1>${DECISION_CHANGED}</h1><p>Decide it from a newer email or on the approvals page.</p>${approvalsLink()}`));
}

async function readRecord(recordId: string): Promise<RobotTeamAccessRecord | undefined> {
  if (!db) throw new Error("firestore_unavailable");
  return (await db.collection(ROBOT_TEAM_ACCESS_COLLECTION).doc(recordId).get()).data() as RobotTeamAccessRecord | undefined;
}

/** The application as the owner decides it: what it says of itself, and what the automatic check found. */
function applicationDetails(record: RobotTeamAccessRecord): string {
  const website = typeof record.website === "string" ? record.website : null;
  const websiteHtml = website && /^https?:\/\//i.test(website) && websiteHost(website)
    ? `<a href="${escapeHtml(website)}" rel="noreferrer noopener" target="_blank">${escapeHtml(website)}</a>` : escapeHtml(website ?? "None given");
  const declined = lastDecline(record);
  const check = record.companyCheck;
  const tie = domainTieWords(check?.domainTie);
  const checkHtml = check
    ? `<ul>${[check.outcome === "approved" ? "Approved by the published rule." : "Needs you.",
      ...(tie ? [tie] : []), ...check.reasons.map(companyCheckReasonWords),
      ...(check.modelReason ? [`Model (${check.modelAnswer ?? "no answer"}): ${check.modelReason}`] : []),
      ...(check.evidenceQuote ? [`On the website: “${check.evidenceQuote}”`] : [])].map(line => `<li>${escapeHtml(line)}</li>`).join("")}</ul>`
    : `<p>${record.partnerRole === "technology" ? "A technology partner: the automatic rule never approves one." : "Not checked yet."}</p>`;
  return `<dl>
<dt>Company</dt><dd>${escapeHtml(record.company || "None given")}</dd>
<dt>Website</dt><dd>${websiteHtml}</dd>
<dt>Work email domain</dt><dd>${escapeHtml(emailDomain(String(record.email ?? "")))}</dd>
<dt>Applied</dt><dd>${escapeHtml(dateWords(record.appliedAtIso))}</dd>
${declined ? `<dt>Before</dt><dd>${escapeHtml(`Applied again; declined on ${dateWords(declined.decidedAtIso)}.`)}</dd>` : ""}
</dl><h2>Automatic check</h2>${checkHtml}`;
}

router.get("/decide/:token", async (req, res) => {
  const token = String(req.params.token || "");
  const link = verifyOwnerDecisionToken(token);
  if (!link || !COMPANY_APPLICATION_TOKEN_PATTERN.test(token)) return notWorking(res);
  try {
    const record = await readRecord(link.recordId);
    if (!record || record.status !== "applied" || applicationRevision(record) !== link.revision) return refusal(res, record);
    // The token matched its character pattern: safe in the form's action as is.
    const note = link.decision === "declined"
      ? `<label for="note">${DECLINE_NOTE_LABEL}</label><textarea id="note" name="note" maxlength="2000"></textarea>` : "";
    return send(res, 200, page(`<h1>${HEADINGS[link.decision]}</h1>${applicationDetails(record)}
<form method="post" action="${OWNER_DECISION_PATH}/${token}">${note}<button type="submit">${BUTTONS[link.decision]}</button></form>
<p>${DECIDES_NOTHING_YET}</p>${approvalsLink()}`));
  } catch (error) {
    logger.warn({ error }, "Could not show an emailed company application decision");
    return notRecorded(res);
  }
});

router.post("/decide/:token", async (req, res) => {
  const token = String(req.params.token || "");
  const link = verifyOwnerDecisionToken(token);
  if (!link || !COMPANY_APPLICATION_TOKEN_PATTERN.test(token)) return notWorking(res);
  const typed = (req.body as { note?: unknown } | undefined)?.note;
  const note = link.decision === "declined" && typeof typed === "string" ? typed.trim().slice(0, 2000) : "";
  try {
    const decided = await decideAccessApplication({ id: link.recordId, status: link.decision, note: note || null,
      decidedBy: OWNER_EMAIL_LINK_DECIDED_BY, noteForCompany: Boolean(note),
      // Only the application the email was about, still waiting: a replay, a later application or another decision is refused.
      guard: (prior) => prior.status === "applied" && applicationRevision(prior) === link.revision });
    if (!decided) return refusal(res, await readRecord(link.recordId));
    const emailed = decided.notification.status === "needs_attention"
      ? "Its email needs attention: check the outbox before deciding again."
      : link.decision === "approved" ? "The company's approval email, with its set-up link, is on its way."
        : "The company's email, saying it was not approved and that it can apply again, is on its way.";
    return send(res, 200, page(`<h1>${link.decision === "approved" ? "Approved." : "Declined."}</h1><p>${escapeHtml(emailed)}</p>${approvalsLink()}`));
  } catch (error) {
    logger.warn({ error }, "Could not record an emailed company application decision");
    return notRecorded(res);
  }
});

/** Where an application stands, for its own applicant (`/partners/application/:token`). */
export function applicationStatusView(record: RobotTeamAccessRecord): ApplicationStatusView | null {
  const company = String(record.company ?? "");
  if (record.status === "approved") {
    let setUpUrl: string | null = null;
    try { setUpUrl = `${appOrigin()}/signup/business?invitation=${encodeURIComponent(robotTeamAccountInvitation(record))}`; }
    catch { setUpUrl = null; }
    return { state: "approved", company, decidedAtIso: record.decidedAtIso ?? null, setUpUrl };
  }
  if (record.status === "declined") {
    return { state: "declined", company, decidedAtIso: record.decidedAtIso ?? null,
      // Only a note written for the company; an internal one (every note before 2026-12-02) stays internal.
      note: record.noteForCompany && typeof record.decisionNote === "string" && record.decisionNote.trim() ? record.decisionNote.trim() : null,
      application: { name: String(record.name ?? ""), email: String(record.email ?? ""), company,
        website: typeof record.website === "string" ? record.website : "" } };
  }
  if (record.status !== "applied") return null;
  // Not yet checked by the rule: it is being checked now. Checked, or never checked (a technology partner): a person.
  const checking = !record.companyCheck && record.partnerRole !== "technology";
  return { state: checking ? "checking" : "waiting", company, appliedAtIso: record.appliedAtIso };
}

router.get("/status/:token", async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("X-Robots-Tag", "noindex");
  const ended = { error: "This link has expired or does not work.", code: "application_link_invalid" };
  const link = verifyApplicationStatusToken(String(req.params.token || ""));
  if (!link) return res.status(404).json(ended);
  try {
    const record = await readRecord(link.recordId);
    const view = record && typeof record.email === "string" && accessRecordId(record.email) === link.recordId
      ? applicationStatusView(record) : null;
    if (!view) return res.status(404).json(ended);
    return res.json(view);
  } catch (error) {
    logger.warn({ error }, "Could not read an application's status");
    return res.status(503).json({ error: "Your application could not be loaded. Try again shortly.", code: "application_unavailable" });
  }
});

export default router;
