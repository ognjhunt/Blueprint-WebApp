import { dbAdmin as db } from "../../client/src/lib/firebaseAdmin";
import type { InboundRequest } from "../types/inbound-request";
import { listTaskBrowseCards, projectTaskBrowseCard, readTaskCardDetail } from "../utils/taskBrowse";
import { Request, Response, Router } from "express";
import { companyViewerForRequest, libraryAccessForRequest, type CompanyViewer } from "../utils/robotTeamLibraryAccess";
import { thumbnailHidden, loadCompanyJobAccess } from "../utils/teamJobAccess";
import { loadCompanyJobPage } from "../utils/companyJobPage";
import { projectWebsiteCaptureRights } from "../utils/websiteCaptureRights";
import { jobThumbnailBytes, JOB_THUMBNAIL_VERSION } from "../utils/jobThumbnail";
import { jobThumbnailOwnerKey, jobThumbnailViewUrl, verifyJobThumbnailOwnerTicket, verifyJobThumbnailTicket } from "../utils/jobThumbnailTicket";
import { companyMediaRefusal } from "../utils/companyJobPage";
import { STAFF_MEDIA_VIEWER_ID } from "../utils/staffViewer";
import { siteWalkthroughIdentity } from "../utils/siteWalkthrough";
import { companyMaySeeJobs, TERMS_ACCEPTANCE_REQUIRED } from "../utils/companyTerms";
import { TERMS_PROMPT } from "../../client/src/lib/companyResponses";

import { z } from "zod";
import { logger } from "../logger";
import { errorForLog, isContentionError, retryOnContention } from "../utils/contentionRetry";
import verifyFirebaseToken from "../middleware/verifyFirebaseToken";
import { csrfProtection } from "../middleware/csrf";
import { accessRecordId, getAccessRecordForEmail } from "../utils/robotTeamEarlyAccess";
import { ESTIMATE_RULE, VISIT_NOTE_LIMIT } from "../../client/src/lib/companyResponses";
import { COMPANY_QUESTION_LIMIT, COMPANY_RESPONSE_FORM_STATEMENT_VERSIONS, COMPANY_RESPONSE_STATES, FIT_RESPONSE_STATES, INTRODUCIBLE_RESPONSE_STATES, companyResponseNeedsNote, companyFormAnswerNeedsWords, COMPANY_WORDS_MIN, APPROACH_REQUIRED, type CompanyResponseState } from "../../client/src/lib/companyResponses";
import { companyAnswerDetailsSchema, recordCompanyAnswer } from "../utils/companyAnswer";
import { hasInternalTestCompanyMarker, isInternalTestCompanyRow, loadIsInternalTestCompany } from "../utils/internalTestCompany";
import { recordCompanyJobView } from "../utils/companyJobViews";
import { companyJobSummaryPdf } from "../utils/companyJobSummary";
import { companyJobUrl } from "../utils/jobCompanies";
import { jobSummaryFileName } from "../../client/src/lib/companyJobPage";
import type { CompanyJobPage } from "../../client/src/types/taskBrowse";
import { BOOKING_LINK_REFUSED, PILOT_CONFIRM_FAILED, PILOT_OFFER_CURRENT_STATEMENT, PILOT_OFFER_CURRENT_STATEMENT_VERSION, PILOT_SEND_FAILED, PILOT_SEND_REFUSAL_SENTENCES }
  from "../../client/src/lib/pilotOffers";
import { FINAL_TERMS_FAILED, FINAL_TERMS_INVALID } from "../../client/src/lib/finalTerms";
import { STOPPED_EARLY_REASON_CODES, STOPPED_ENDING_CODES } from "../../client/src/lib/deploymentRecord";
import { PROBLEM_INVALID, PROBLEM_REFUSED, pressProblemFor, problemBodyComplete, problemBodySchema, type ProblemRefusal } from "../utils/deploymentProblems";
import { REVIEW_INVALID, REVIEW_REFUSED, companyReviewBodySchema, type ReviewRefusal } from "../utils/deploymentReviews";
import { SITE_VISIT_FAILED, SITE_VISIT_INVALID, SITE_VISIT_REFUSALS } from "../../client/src/lib/siteVisit";
import { askForSimulation } from "../utils/simulationRequest";
import { SIMULATION_ASK_FAILED } from "../../client/src/lib/simulationRequest";
import { VIDEO_ASK_FAILED } from "../../client/src/lib/videoAsk";
import { registerCompanyTextAlertRoutes } from "./site-text-alerts";
import { COMPANY_STATEMENTS_FAILED, COMPANY_STATEMENTS_RELOAD, COMPANY_STATEMENTS_STATEMENT_VERSION, COMPANY_STATEMENTS_UNREADABLE }
  from "../../client/src/lib/standsBehind";
import { companyStatementsOf, saveCompanyStatements } from "../utils/companyStatements";
import { confirmPilotRequest, offerCompanyShownToSite, pilotOfferInputSchema, pilotOfferRefusal, readPilotOffer, savePilotOffer, sendPilotOffer } from "../utils/pilotOffers";
const router = Router();
// A company's optional text alerts (owner, 2026-11-28): every route 404s while the feature is off.
registerCompanyTextAlertRoutes(router);

/**
 * An approved deployment company that has not accepted the current Terms and Privacy Policy: 403 with its own code and
 * the prompt, and nothing of any job (not even a count).
 */
function termsRequired(res: Response, access: { status: string; signedIn: boolean; emailVerified: boolean; staff: boolean }) {
  return res.status(403).json({ code: TERMS_ACCEPTANCE_REQUIRED, error: TERMS_PROMPT,
    access: { status: access.status, signedIn: access.signedIn, emailVerified: access.emailVerified,
      allowed: false, staff: access.staff, termsRequired: true } });
}
// Only an answer the form offers (owner, 2026-11-25): a tested answer can no longer be given, though a stored one still
// reads (stress test, 2026-11-27: a "Tested it: can do" sent to this route was accepted and shown to the site).
const interestSchema = z.object({ state: z.enum(COMPANY_RESPONSE_STATES).refine(state => FIT_RESPONSE_STATES.includes(state)),
  inputs: z.string().trim().max(2000),
  details: companyAnswerDetailsSchema.optional(),
  // The line the company saw under the form (E5); stored on the answer.
  statementVersion: z.enum(COMPANY_RESPONSE_FORM_STATEMENT_VERSIONS) }).strict();
/** A response the form cannot send as it is: unknown fields, or a page that is out of date. */
export const RESPONSE_UNREADABLE = "Your response could not be read. Reload the page and send it again.";
/**
 * Why a response was refused, naming the field that failed (stress test, 2026-11-24: every refusal used to be about the
 * note, even when the estimate or the visit note was the cause). The first failing field is named.
 */
export function interestRefusal(issues: ReadonlyArray<{ code: string; path: ReadonlyArray<PropertyKey> }>): string {
  const issue = issues[0];
  if (!issue || issue.code === "unrecognized_keys") return RESPONSE_UNREADABLE;
  const [field, detail] = issue.path;
  if (field === "state") return "Choose a response.";
  if (field === "inputs") return "Keep your note to 2,000 characters or fewer.";
  if (field === "statementVersion") return "The wording on this page has changed. Reload the page, read it, then send your response again.";
  if (field !== "details") return RESPONSE_UNREADABLE;
  switch (detail) {
    case "question": return `Write your question for the site in 4 to ${COMPANY_QUESTION_LIMIT} characters.`;
    case "verified": return `Keep what you checked to ${COMPANY_QUESTION_LIMIT} characters or fewer.`;
    case "startWindow": return "Choose the earliest start from the list.";
    case "chargeModel": return "Choose how you charge from the list.";
    case "estimate": return ESTIMATE_RULE;
    case "similarJobs": return "Choose how many similar jobs you have done from the list.";
    case "visitMustConfirm": return `Keep what a visit must confirm to ${VISIT_NOTE_LIMIT} characters or fewer.`;
    // The rule on the details as a whole: an estimate is in a unit, so it needs a way of charging that has one.
    case undefined: return "An estimate needs a way of charging. Choose how you charge, other than Not decided yet, or leave the estimate empty.";
    default: return RESPONSE_UNREADABLE;
  }
}
/**
 * The field a refusal names, for the form to mark, focus and scroll to (stress test round 2, 2026-11-24): the note
 * ("inputs") or one of the details ("estimate", "visitMustConfirm", "question", …); none for the rest.
 */
export function interestRefusalField(issues: ReadonlyArray<{ code: string; path: ReadonlyArray<PropertyKey> }>): string | null {
  const issue = issues[0];
  if (!issue || issue.code === "unrecognized_keys") return null;
  const [field, detail] = issue.path;
  if (field === "inputs") return "inputs";
  return field === "details" && typeof detail === "string" ? detail : null;
}
export const ANSWER_NOT_SAVED = "Your response could not be saved just now. Try again.";
router.post("/tasks/:taskId/interest", csrfProtection, verifyFirebaseToken, async (req, res) => {
  const input = interestSchema.safeParse(req.body), user = res.locals.firebaseUser;
  if (!input.success) {
    const field = interestRefusalField(input.error.issues);
    return res.status(400).json({ error: interestRefusal(input.error.issues), ...(field ? { field } : {}) });
  }
  // The form's own answer only: a published offer sent with one press (`applyFromOffer`) records an Apply with no words.
  if (companyFormAnswerNeedsWords(input.data.state) && input.data.inputs.length < COMPANY_WORDS_MIN) {
    return res.status(400).json({ error: companyResponseNeedsNote(input.data.state) ? "Add a few words about what you need or what you tested."
      : APPROACH_REQUIRED, field: "inputs" });
  }
  if (!user?.email || user.email_verified !== true) return res.status(403).json({ error: "Use your approved company's verified account." });
  if (!db) return res.status(503).json({ error: "Your response could not be saved just now. Try again." });
  try {
    const access = await getAccessRecordForEmail(user.email);
    const companyId = accessRecordId(user.email);
    // Fullshift's internal test company answers internal test jobs only, and no Terms are asked of it: it is Fullshift's
    // own (`internalTestCompany.ts`). `recordCompanyAnswer` closes every real job to it.
    const internalTestCompany = isInternalTestCompanyRow(companyId, access);
    if (!internalTestCompany && (access?.status !== "approved" || access.partnerRole === "technology" || hasInternalTestCompanyMarker(access)))
      return res.status(403).json({ error: "Only an approved deployment company can answer." });
    // The current Terms and Privacy Policy first (`companyTerms.ts`).
    if (!internalTestCompany && !companyMaySeeJobs(access as never))
      return res.status(403).json({ error: TERMS_PROMPT, code: TERMS_ACCEPTANCE_REQUIRED });
    const taskId = String(req.params.taskId);
    // A save the store gave up on for contention (companies applying to one job at once) is tried twice more.
    const email = user.email;
    const result = await retryOnContention(() => recordCompanyAnswer({ taskId, companyId, company: access as unknown as Record<string, any>,
      email, submittedBy: user.uid, state: input.data.state, inputs: input.data.inputs,
      statementVersion: input.data.statementVersion, details: input.data.details, internalTestCompany }));
    if (!result.ok) return res.status(409).json({ error: result.error });
    return res.json({ ok: true, state: input.data.state, nextAction: answerNextStep(input.data.state) });
  } catch (error) {
    // The kind of error only: no address, name or message in the log.
    logger.warn({ ...errorForLog(error) }, "A company's answer could not be saved");
    if (isContentionError(error)) return res.status(503).json({ error: ANSWER_NOT_SAVED });
    return res.status(409).json({ error: "The job changed or the answer could not be saved. Reopen the job before trying again." });
  }
});

/**
 * "Ask for a simulation" (owner, 2026-11-28; `simulationRequest.ts`): on a job whose simulation is built only when a
 * company asks, the first press asks for it for every company. The same account checks and refusals as the answer route
 * above; Fullshift's internal test company may press it on an internal test job, as it may answer one. Idempotent.
 */
const simulationRequestSchema = z.object({}).strict();
router.post("/jobs/:taskId/simulation-request", csrfProtection, verifyFirebaseToken, async (req, res) => {
  res.set("Cache-Control", "private, no-store");
  const user = res.locals.firebaseUser;
  if (!simulationRequestSchema.safeParse(req.body ?? {}).success) return res.status(400).json({ error: RESPONSE_UNREADABLE });
  if (!user?.email || user.email_verified !== true) return res.status(403).json({ error: "Use your approved company's verified account." });
  if (!db) return res.status(503).json({ error: SIMULATION_ASK_FAILED });
  try {
    const access = await getAccessRecordForEmail(user.email);
    const companyId = accessRecordId(user.email);
    const internalTestCompany = isInternalTestCompanyRow(companyId, access);
    if (!internalTestCompany && (access?.status !== "approved" || access.partnerRole === "technology" || hasInternalTestCompanyMarker(access)))
      return res.status(403).json({ error: "Only an approved deployment company can ask for a simulation." });
    if (!internalTestCompany && !companyMaySeeJobs(access as never))
      return res.status(403).json({ error: TERMS_PROMPT, code: TERMS_ACCEPTANCE_REQUIRED });
    const result = await askForSimulation({ taskId: String(req.params.taskId), companyId, internalTestCompany });
    if (!result.ok) return res.status(result.status).json({ error: result.error });
    return res.json({ ok: true, already: result.already, askedAtIso: result.askedAtIso, message: result.message });
  } catch { return res.status(503).json({ error: SIMULATION_ASK_FAILED }); }
});

/**
 * "Ask for a video" (owner, 2026-11-29; `videoAsks.ts`): on a described job (listed with no video), one press per company.
 * The first ask on a job emails the site once; later asks only count. The same account checks and refusals as the
 * simulation request above; Fullshift's internal test company never sees a described job. Idempotent.
 */
const videoAskSchema = z.object({}).strict();
router.post("/jobs/:taskId/video-ask", csrfProtection, verifyFirebaseToken, async (req, res) => {
  res.set("Cache-Control", "private, no-store");
  const user = res.locals.firebaseUser;
  if (!videoAskSchema.safeParse(req.body ?? {}).success) return res.status(400).json({ error: RESPONSE_UNREADABLE });
  if (!user?.email || user.email_verified !== true) return res.status(403).json({ error: "Use your approved company's verified account." });
  if (!db) return res.status(503).json({ error: VIDEO_ASK_FAILED });
  try {
    const access = await getAccessRecordForEmail(user.email);
    const companyId = accessRecordId(user.email);
    if (isInternalTestCompanyRow(companyId, access) || access?.status !== "approved" || access.partnerRole === "technology"
      || hasInternalTestCompanyMarker(access))
      return res.status(403).json({ error: "Only an approved deployment company can ask for a video." });
    if (!companyMaySeeJobs(access as never)) return res.status(403).json({ error: TERMS_PROMPT, code: TERMS_ACCEPTANCE_REQUIRED });
    const { askForVideo } = await import("../utils/videoAsks");
    const result = await askForVideo({ taskId: String(req.params.taskId), companyId });
    if (!result.ok) return res.status(result.status).json({ error: result.error, ...(result.code ? { code: result.code } : {}) });
    return res.json({ ok: true, already: result.already, askedAtIso: result.askedAtIso });
  } catch { return res.status(503).json({ error: VIDEO_ASK_FAILED }); }
});

/**
 * The signed-in account as an approved deployment company under the current Terms, refused exactly as the answer route
 * refuses (`/tasks/:taskId/interest`). Fullshift's internal test company has no pilot offer. Null once the refusal is sent.
 */
export async function pilotOfferCompany(res: Response): Promise<{ companyId: string; access: Record<string, any>; email: string; uid: string } | null> {
  const user = res.locals.firebaseUser;
  if (!user?.email || user.email_verified !== true) { res.status(403).json({ error: "Use your approved company's verified account." }); return null; }
  if (!db) { res.status(503).json({ error: "Your deployment offer could not be read just now. Try again." }); return null; }
  const access = await getAccessRecordForEmail(user.email);
  const companyId = accessRecordId(user.email);
  if (access?.status !== "approved" || access.partnerRole === "technology" || hasInternalTestCompanyMarker(access)
    || isInternalTestCompanyRow(companyId, access)) {
    res.status(403).json({ error: "Only an approved deployment company can publish a deployment offer." }); return null;
  }
  if (!companyMaySeeJobs(access as never)) { res.status(403).json({ error: TERMS_PROMPT, code: TERMS_ACCEPTANCE_REQUIRED }); return null; }
  return { companyId, access: access as unknown as Record<string, any>, email: user.email, uid: user.uid };
}

/** The company's own pilot offer (owner, 2026-11-28), with the statement its form shows. */
router.get("/pilot-offer", csrfProtection, verifyFirebaseToken, async (req, res) => {
  res.set("Cache-Control", "private, no-store");
  res.set("Vary", "Authorization");
  try {
    const company = await pilotOfferCompany(res);
    if (!company) return;
    // The company's own website icon, when Fullshift holds a copy for its website (`companyMark.ts`): its digest only.
    const { companyOwnMark } = await import("../utils/companyMark");
    const mark = await companyOwnMark(company.companyId, company.access).catch(() => null);
    // The company's own website, for its own form's booking link check (`acceptedBookingUrl`).
    // One of the company's up to three offers (owner, 2026-11-30): `?offer=2` or `3`, else offer 1; and each in one line.
    const index = req.query.offer === "2" ? 2 : req.query.offer === "3" ? 3 : 1;
    const { readPilotOfferList } = await import("../utils/pilotOffers");
    return res.json({ offer: await readPilotOffer(company.companyId, index), offers: await readPilotOfferList(company.companyId),
      ...(mark ? { mark: { digest: mark.digest } } : {}),
      // The statement the form shows and records now (spec 10: `.2`, which lists the company publicly).
      statement: { version: PILOT_OFFER_CURRENT_STATEMENT_VERSION, text: PILOT_OFFER_CURRENT_STATEMENT },
      website: typeof company.access.website === "string" ? company.access.website : null,
      // The company's name and website exactly as a site sees them beside its offer, for the form's header and mark.
      company: offerCompanyShownToSite(company.access),
      // Its own standing statements as sites see them now, for the block beside its offers (`company-statements` below).
      standsBehind: companyStatementsOf(company.access, Date.now()) });
  } catch { return res.status(503).json({ error: "Your deployment offer could not be read just now. Try again." }); }
});

/**
 * The company's own website icon as Fullshift stores and serves it to sites (`companyMark.ts`), for its own form's header:
 * signed in as that company only, and only its own copy. Anything else is a bare 404 (or the account refusal).
 */
router.get("/pilot-offer/mark", csrfProtection, verifyFirebaseToken, async (_req, res) => {
  res.set("Cache-Control", "private, no-store");
  res.set("Vary", "Authorization");
  try {
    const company = await pilotOfferCompany(res);
    if (!company) return;
    const { COMPANY_MARK_HEADERS, companyOwnMark } = await import("../utils/companyMark");
    const mark = await companyOwnMark(company.companyId, company.access);
    if (!mark) return res.status(404).end();
    res.status(200).set({ ...COMPANY_MARK_HEADERS, "Content-Length": String(mark.bytes.length) });
    return res.end(mark.bytes);
  } catch { return res.status(404).end(); }
});

/** Publish, edit or pause one of the company's up to three deployment offers (owner, 2026-11-30). */
router.put("/pilot-offer", csrfProtection, verifyFirebaseToken, async (req, res) => {
  res.set("Cache-Control", "private, no-store");
  const input = pilotOfferInputSchema.safeParse(req.body);
  if (!input.success) return res.status(400).json({ error: pilotOfferRefusal(input.error.issues) });
  try {
    const company = await pilotOfferCompany(res);
    if (!company) return;
    const result = await savePilotOffer({ companyId: company.companyId, uid: company.uid, offer: input.data });
    if (!result.ok && result.reason === "booking_url_refused") return res.status(400).json({ error: BOOKING_LINK_REFUSED });
    if (!result.ok && result.reason === "offer_index") {
      const { OFFER_INDEX_REFUSED } = await import("../utils/pilotOffers");
      return res.status(400).json({ error: OFFER_INDEX_REFUSED });
    }
    // Spec 10: a robot model or past-work line with a contact detail or a name, or a link off the company's website.
    if (!result.ok && result.reason !== "company_not_approved") {
      const { PROFILE_REFUSAL_SENTENCES } = await import("../../client/src/lib/companyProfiles");
      return res.status(400).json({ error: PROFILE_REFUSAL_SENTENCES[result.reason] });
    }
    if (!result.ok) return res.status(403).json({ error: "Only an approved deployment company can publish a deployment offer." });
    // E-3: saved, but a past-work line the model name check could not read now is shown to nobody yet; the form says so.
    if (result.pastWorkUnchecked) {
      const { PAST_WORK_NOT_CHECKED } = await import("../../client/src/lib/companyProfiles");
      return res.json({ ok: true, offer: result.offer, fieldError: PAST_WORK_NOT_CHECKED });
    }
    return res.json({ ok: true, offer: result.offer });
  } catch { return res.status(503).json({ error: "Your deployment offer could not be saved just now. Try again." }); }
});

/**
 * The company's own standing statements (spec 2026-12-09; `companyStatements.ts`): on its own record, said with its own
 * press under its own statement, apart from its offers. The same account checks as the offer routes; a company with no
 * offer may state them. Saving touches no offer.
 */
router.get("/company-statements", csrfProtection, verifyFirebaseToken, async (_req, res) => {
  res.set("Cache-Control", "private, no-store");
  res.set("Vary", "Authorization");
  try {
    const company = await pilotOfferCompany(res);
    if (!company) return;
    return res.json({ standsBehind: companyStatementsOf(company.access, Date.now()), statementVersion: COMPANY_STATEMENTS_STATEMENT_VERSION });
  } catch { return res.status(503).json({ error: "Your statements could not be read just now. Try again." }); }
});
const companyStatementsSchema = z.object({ statements: z.unknown(), statementVersion: z.string().trim().max(100) }).strict();
router.put("/company-statements", csrfProtection, verifyFirebaseToken, async (req, res) => {
  res.set("Cache-Control", "private, no-store");
  const input = companyStatementsSchema.safeParse(req.body);
  if (!input.success) return res.status(400).json({ error: COMPANY_STATEMENTS_UNREADABLE });
  try {
    const company = await pilotOfferCompany(res);
    if (!company) return;
    const saved = await saveCompanyStatements({ companyId: company.companyId, uid: company.uid, statements: input.data.statements,
      statementVersion: input.data.statementVersion });
    if (!saved.ok) return saved.reason === "statement" ? res.status(409).json({ error: COMPANY_STATEMENTS_RELOAD })
      : res.status(400).json({ error: COMPANY_STATEMENTS_UNREADABLE });
    // The same time-filtered view as the GET (an insurance month already past is not shown as stated).
    return res.json({ standsBehind: companyStatementsOf({ standsBehind: { ...saved.standsBehind, statementVersion: input.data.statementVersion } },
      Date.now()) });
  } catch { return res.status(503).json({ error: COMPANY_STATEMENTS_FAILED }); }
});

/**
 * "Confirm" on a job whose site asked for the company's pilot: an Apply under the company's response line (the page shows
 * it beside the button and sends its version), then the introduction for the site's press (`confirmPilotRequest`).
 * Need more details and Not a fit go through `/tasks/:taskId/interest`, unchanged. `decision: "offer"` is "Send my offer"
 * (Part 1, owner 2026-11-28): the company sends its offer to a job that fits it first, with the same checks
 * (`sendPilotOffer`); the site's Accept then makes the introduction.
 */
const pilotConfirmSchema = z.object({ decision: z.enum(["confirm", "offer"]),
  statementVersion: z.enum(COMPANY_RESPONSE_FORM_STATEMENT_VERSIONS) }).strict();
router.post("/jobs/:taskId/pilot-request", csrfProtection, verifyFirebaseToken, async (req, res) => {
  res.set("Cache-Control", "private, no-store");
  const input = pilotConfirmSchema.safeParse(req.body);
  if (!input.success) return res.status(400).json({ error: input.error.issues[0]?.path[0] === "statementVersion"
    ? "The wording on this page has changed. Reload the page, read it, then confirm again." : RESPONSE_UNREADABLE });
  const user = res.locals.firebaseUser;
  if (!user?.email || user.email_verified !== true) return res.status(403).json({ error: "Use your approved company's verified account." });
  if (!db) return res.status(503).json({ error: PILOT_CONFIRM_FAILED });
  try {
    const access = await getAccessRecordForEmail(user.email);
    const companyId = accessRecordId(user.email);
    if (access?.status !== "approved" || access.partnerRole === "technology" || hasInternalTestCompanyMarker(access)
      || isInternalTestCompanyRow(companyId, access))
      return res.status(403).json({ error: "Only an approved deployment company can answer." });
    if (!companyMaySeeJobs(access as never)) return res.status(403).json({ error: TERMS_PROMPT, code: TERMS_ACCEPTANCE_REQUIRED });
    if (input.data.decision === "offer") {
      const sent = await sendPilotOffer({ taskId: String(req.params.taskId), companyId, company: access as unknown as Record<string, any>,
        email: user.email, uid: user.uid, statementVersion: input.data.statementVersion });
      if (!sent.ok) return res.status(409).json({ reason: sent.reason, error: sent.reason === "answer_refused"
        ? sent.error || PILOT_SEND_FAILED : PILOT_SEND_REFUSAL_SENTENCES[sent.reason] });
      return res.json("confirmed" in sent ? { ok: true, introduced: sent.introduced, ...(sent.refusal ? { refusal: sent.refusal } : {}) }
        : { ok: true, offeredAtIso: sent.offeredAtIso, ...(sent.already ? { already: true } : {}) });
    }
    const result = await confirmPilotRequest({ taskId: String(req.params.taskId), companyId, company: access as unknown as Record<string, any>,
      email: user.email, uid: user.uid, statementVersion: input.data.statementVersion });
    if (!result.ok && result.reason === "no_request")
      return res.status(409).json({ error: "The site has not asked for your deployment offer on this job. Use the form to apply." });
    if (!result.ok) return res.status(409).json({ error: result.error ?? PILOT_CONFIRM_FAILED });
    return res.json({ ok: true, introduced: result.introduced, ...(result.refusal ? { refusal: result.refusal } : {}) });
  } catch { return res.status(409).json({ error: "The job changed or your confirmation could not be saved. Reopen the job before trying again." }); }
});

/**
 * Final terms after the site and the company met (owner, 2026-12-08; `finalTerms.ts`). The same account checks as the
 * deployment-offer press above: a verified, approved deployment company under the current Terms; never Fullshift's internal
 * test company. The company can only act on its own introduction.
 */
async function finalTermsCompany(req: Request, res: Response): Promise<{ companyId: string; taskId: string } | null> {
  res.set("Cache-Control", "private, no-store");
  const user = res.locals.firebaseUser;
  if (!user?.email || user.email_verified !== true) { res.status(403).json({ error: "Use your approved company's verified account." }); return null; }
  if (!db) { res.status(503).json({ error: FINAL_TERMS_FAILED }); return null; }
  const access = await getAccessRecordForEmail(user.email);
  const companyId = accessRecordId(user.email);
  if (access?.status !== "approved" || access.partnerRole === "technology" || hasInternalTestCompanyMarker(access)
    || isInternalTestCompanyRow(companyId, access)) { res.status(403).json({ error: "Only an approved deployment company can answer." }); return null; }
  if (!companyMaySeeJobs(access as never)) { res.status(403).json({ error: TERMS_PROMPT, code: TERMS_ACCEPTANCE_REQUIRED }); return null; }
  return { companyId, taskId: String(req.params.taskId) };
}
const FINAL_TERMS_REFUSALS: Readonly<Record<string, string>> = {
  invalid: FINAL_TERMS_INVALID, statement: "The wording on this page has changed. Reload the page, read it, then press again.",
  not_met: "You can send final terms once the site has agreed to meet you on this job.", withdrawn: "The site withdrew this job.",
  too_many: "This job has reached its limit of versions. Reload the page.", none_open: "There are no open terms to withdraw.",
  not_agreed: "You can mark this once the site has agreed the terms.", closed: "You said you are not going ahead.",
};
router.post("/jobs/:taskId/final-terms", csrfProtection, verifyFirebaseToken, async (req, res) => {
  const body = z.object({ terms: z.unknown(), statementVersion: z.string().trim().max(100) }).strict().safeParse(req.body);
  if (!body.success) return res.status(400).json({ error: FINAL_TERMS_INVALID });
  try {
    const actor = await finalTermsCompany(req, res);
    if (!actor) return;
    const { sendFinalTerms } = await import("../utils/finalTerms");
    const result = await sendFinalTerms({ requestId: actor.taskId, companyId: actor.companyId, terms: body.data.terms, statementVersion: body.data.statementVersion });
    if (!result.ok) return res.status(result.reason === "invalid" ? 400 : 409).json({ reason: result.reason, error: FINAL_TERMS_REFUSALS[result.reason] ?? FINAL_TERMS_FAILED });
    return res.json({ ok: true, n: result.n });
  } catch { return res.status(503).json({ error: FINAL_TERMS_FAILED }); }
});
router.post("/jobs/:taskId/final-terms/withdraw", csrfProtection, verifyFirebaseToken, async (req, res) => {
  if (!z.object({}).strict().safeParse(req.body ?? {}).success) return res.status(400).json({ error: FINAL_TERMS_INVALID });
  try {
    const actor = await finalTermsCompany(req, res);
    if (!actor) return;
    const { withdrawFinalTerms } = await import("../utils/finalTerms");
    const result = await withdrawFinalTerms({ requestId: actor.taskId, companyId: actor.companyId });
    if (!result.ok) return res.status(409).json({ reason: result.reason, error: FINAL_TERMS_REFUSALS[result.reason] ?? FINAL_TERMS_FAILED });
    return res.json({ ok: true });
  } catch { return res.status(503).json({ error: FINAL_TERMS_FAILED }); }
});
router.post("/jobs/:taskId/station-report", csrfProtection, verifyFirebaseToken, async (req, res) => {
  res.set("Cache-Control", "no-store");
  try {
    const actor = await finalTermsCompany(req, res);
    if (!actor) return;
    const { issueReportCode } = await import("../utils/deploymentShifts");
    const result = await issueReportCode({requestId:actor.taskId, companyId:actor.companyId}, req.body);
    return result ? res.json(result) : res.sendStatus(409);
  } catch { return res.sendStatus(503); }
});
router.post("/jobs/:taskId/deployment-shift", csrfProtection, verifyFirebaseToken, async (req, res) => {
  try {
    const actor = await finalTermsCompany(req, res);
    if (!actor) return;
    const { pressShift } = await import("../utils/deploymentShifts");
    const result = await pressShift({ requestId: actor.taskId, companyId: actor.companyId, side: "company",
      uid: res.locals.firebaseUser?.uid }, req.body);
    return res.status(result.ok ? 200 : result.reason === "invalid" ? 400 : 409).json(result);
  } catch { return res.status(503).json({ error: FINAL_TERMS_FAILED }); }
});

router.post("/jobs/:taskId/deployment-mark", csrfProtection, verifyFirebaseToken, async (req, res) => {
  const body = z.object({ state: z.enum(["robot_on_site", "robot_working", "robot_stopped"]), date: z.string().trim().max(10).optional(),
    ending: z.enum(STOPPED_ENDING_CODES).optional(), stoppedReason: z.enum(STOPPED_EARLY_REASON_CODES).optional() }).strict().safeParse(req.body);
  if (!body.success) return res.status(400).json({ error: "Pick a mark and a date." });
  try {
    const actor = await finalTermsCompany(req, res);
    if (!actor) return;
    const { markDeployment } = await import("../utils/finalTerms");
    const result = await markDeployment({ requestId: actor.taskId, companyId: actor.companyId, side: "company", state: body.data.state,
      date: body.data.date, ending: body.data.ending, stoppedReason: body.data.stoppedReason });
    if (!result.ok) return res.status(result.reason === "invalid" ? 400 : 409).json({ reason: result.reason,
      error: result.reason === "invalid" ? "Pick a date that is not in the future." : FINAL_TERMS_REFUSALS[result.reason] ?? FINAL_TERMS_FAILED });
    return res.json({ ok: true, atIso: result.atIso });
  } catch { return res.status(503).json({ error: FINAL_TERMS_FAILED }); }
});

/** Once agreed, the company reports a problem, says "We're on it" or marks one fixed (`deploymentProblems.ts`). */
const COMPANY_PROBLEM_REFUSALS: Readonly<Record<Exclude<ProblemRefusal, "invalid">, string>> = { ...PROBLEM_REFUSED,
  not_met: "You can report a problem once the site has agreed to meet you on this job.", withdrawn: "The site withdrew this job.",
  not_agreed: "You can report a problem once the site has agreed the terms." };
router.post("/jobs/:taskId/deployment-problem", csrfProtection, verifyFirebaseToken, async (req, res) => {
  const body = problemBodySchema.safeParse(req.body ?? {});
  if (!body.success || !problemBodyComplete(body.data)) return res.status(400).json({ error: PROBLEM_INVALID });
  try {
    const actor = await finalTermsCompany(req, res);
    if (!actor) return;
    const result = await pressProblemFor({ requestId: actor.taskId, companyId: actor.companyId, side: "company" }, body.data);
    if (!result.ok) return res.status(result.reason === "invalid" ? 400 : 409).json({ reason: result.reason,
      error: result.reason === "invalid" ? PROBLEM_INVALID : COMPANY_PROBLEM_REFUSALS[result.reason] });
    return res.json({ problems: result.problems });
  } catch { return res.status(503).json({ error: FINAL_TERMS_FAILED }); }
});

/** The end questions, once the deployment stopped or its agreed end passed (`deploymentReviews.ts`). */
const COMPANY_REVIEW_REFUSALS: Readonly<Record<Exclude<ReviewRefusal, "invalid">, string>> = { ...REVIEW_REFUSED,
  not_met: "You can answer once the site has agreed to meet you on this job.", withdrawn: "The site withdrew this job." };
router.post("/jobs/:taskId/deployment-review", csrfProtection, verifyFirebaseToken, async (req, res) => {
  const body = companyReviewBodySchema.safeParse(req.body ?? {});
  if (!body.success) return res.status(400).json({ code: "deployment_review_invalid", error: REVIEW_INVALID });
  try {
    const actor = await finalTermsCompany(req, res);
    if (!actor) return;
    const { recordReview, reviewViewOf } = await import("../utils/deploymentReviews");
    const target = { requestId: actor.taskId, companyId: actor.companyId, side: "company" as const };
    const result = await recordReview({ ...target, again: body.data.again, statementVersion: body.data.statementVersion });
    if (result.ok) return res.json({ review: await reviewViewOf(target) });
    if (result.reason === "invalid") return res.status(400).json({ code: "deployment_review_invalid", error: REVIEW_INVALID });
    return res.status(409).json({ code: "deployment_review_refused", reason: result.reason, error: COMPANY_REVIEW_REFUSALS[result.reason] });
  } catch { return res.status(503).json({ error: FINAL_TERMS_FAILED }); }
});

/**
 * The site visit after the site and the company met (owner, 2026-12-08; `siteVisit.ts`). The same account checks as final
 * terms (`finalTermsCompany`); the company can only act on its own introduction.
 */
const VISIT_ACTIONS = ["propose", "pick", "record", "cancel", "happened"] as const;
router.post("/jobs/:taskId/site-visit/:action", csrfProtection, verifyFirebaseToken, async (req, res) => {
  const action = String(req.params.action);
  if (!(VISIT_ACTIONS as readonly string[]).includes(action)) return res.status(404).json({ error: "Not found." });
  const body = z.object({ proposal: z.unknown().optional(), start: z.string().max(40).optional(), agreed: z.unknown().optional(),
    answer: z.enum(["yes", "no"]).optional() }).strict().safeParse(req.body ?? {});
  if (!body.success) return res.status(400).json({ error: SITE_VISIT_INVALID });
  try {
    const actor = await finalTermsCompany(req, res);
    if (!actor) return;
    const visit = await import("../utils/siteVisit");
    const base = { requestId: actor.taskId, companyId: actor.companyId };
    const result = action === "propose" ? await visit.proposeVisit({ ...base, proposal: body.data.proposal })
      : action === "pick" ? await visit.pickSuggestedTime({ ...base, startIso: body.data.start ?? "" })
      : action === "record" ? await visit.recordAgreedVisit({ ...base, side: "company", agreed: body.data.agreed })
      : action === "cancel" ? await visit.cancelVisit({ ...base, side: "company" })
      : await visit.answerVisitHappened({ ...base, side: "company", answer: body.data.answer ?? "yes" });
    if (!result.ok) return res.status(result.reason === "invalid" ? 400 : 409).json({ reason: result.reason, error: SITE_VISIT_REFUSALS[result.reason] ?? SITE_VISIT_FAILED });
    return res.json({ ok: true });
  } catch { return res.status(503).json({ error: SITE_VISIT_FAILED }); }
});

/** After an answer, one sentence saying what happens next. */
function answerNextStep(state: CompanyResponseState): string {
  // Who acts next, roughly when, and how the company is told (C2-10, owner-approved 2026-11-30): the site's one reminder
  // three days after an application (`siteApplicationReminders.ts`) and the introduction email when it accepts.
  if (INTRODUCIBLE_RESPONSE_STATES.includes(state))
    return "Saved. The site decides. We remind it after three days and email you if it accepts.";
  if (state === "needs_something") return "Saved. If the site answers your question, its answer shows on this page.";
  return "Saved. The site sees this answer with your company's name, and you can change it on this page.";
}

/**
 * The company's page for one job as this request's viewer may read it, under every check the page has: a signed-in
 * approved deployment company under the current Terms (or Fullshift's internal test company, on an internal test job
 * only), and the whole sharing rule, so a withdrawn site closes it (`loadCompanyJobPage`). Null once the refusal is sent.
 */
async function companyJobPageForRequest(req: Request, res: Response): Promise<{ page: CompanyJobPage; viewer: CompanyViewer;
  access: Awaited<ReturnType<typeof companyViewerForRequest>>["access"] } | null> {
  const asked0 = await companyViewerForRequest(req);
  const { access } = asked0;
  // Staff the library lists jobs to (`resolveViewerAccess`) open them too, even when the sign-in has no verified email to
  // name a company: the list and the page agree on who may see a listed job.
  const viewer = asked0.viewer ?? (access.staff && access.allowed
    ? { uid: "", email: "", companyId: STAFF_MEDIA_VIEWER_ID, staff: true } : null);
  if (access.termsRequired) { termsRequired(res, access); return null; }
  // Fullshift's internal test company is shown no library, and opens an internal test job's page only: the page itself
  // reads the company and closes every real job to it (`loadCompanyJobPage`).
  const internalTestCompany = Boolean(viewer) && !access.allowed && await loadIsInternalTestCompany(db, viewer!.companyId);
  if ((!access.allowed && !internalTestCompany) || !viewer) { res.status(404).json({ error: "This job is not available.", access }); return null; }
  // A public live job's reference (`publicLiveJobRef`) opens its job for an approved company, and only for one.
  const asked = String(req.params.taskId);
  const { PUBLIC_LIVE_JOB_REF, resolvePublicLiveJobRef } = await import("../utils/taskBrowse");
  // A job's public page address (`publicJobPages.ts`, owner 2026-12-08) opens the same job for an approved company, from the cached index.
  const { PUBLIC_JOB_SLUG, jobIdForPublicSlug } = await import("../utils/publicJobPages");
  const taskId = PUBLIC_LIVE_JOB_REF.test(asked) ? await resolvePublicLiveJobRef(asked)
    : PUBLIC_JOB_SLUG.test(asked) ? await jobIdForPublicSlug(asked) : asked;
  const page = taskId ? await loadCompanyJobPage(taskId, { companyId: viewer.companyId, staff: viewer.staff }) : null;
  if (!page) { res.status(404).json({ error: "This job is not available.", access }); return null; }
  // Final terms and the site's count of agreed deployments, once this company has met the site on the job.
  if (!viewer.staff) Object.assign(page, await import("../utils/finalTerms").then(({ companyFinalTermsFor }) =>
    companyFinalTermsFor(page.id, viewer.companyId)).catch(() => ({})));
  // The site visit, on the same condition (`siteVisit.ts`): the site's rules show once it met the site, visit or none.
  if (!viewer.staff) Object.assign(page, await import("../utils/siteVisit").then(({ companySiteVisitFor }) =>
    companySiteVisitFor(page.id, viewer.companyId)).catch(() => ({})));
  return { page, viewer, access };
}

// The company's page for one job (E3): signed-in, approved accounts only, whatever the early-access switch says.
router.get("/jobs/:taskId", async (req, res) => {
  res.set("Cache-Control", "private, no-store");
  res.set("Vary", "Authorization");
  try {
    const found = await companyJobPageForRequest(req, res);
    if (!found) return;
    if (!found.viewer.staff) await recordCompanyJobView(found.page.id, found.viewer.companyId);
    return res.json({ item: found.page, access: found.access });
  } catch { return res.status(503).json({ error: "This job could not be loaded." }); }
});

/**
 * "Download the job summary (PDF)" (owner, 2026-11-25): the page's words as a PDF a company can forward inside its own
 * team (`companyJobSummary.ts`), built from the very payload the page gets, under the same checks, so it holds nothing
 * the page does not show. Saved as `job-summary-<short job ref>.pdf`, a name that names nothing of the site.
 */
router.get("/jobs/:taskId/summary.pdf", async (req, res) => {
  res.set("Cache-Control", "private, no-store");
  res.set("Vary", "Authorization");
  res.set("X-Content-Type-Options", "nosniff");
  try {
    const found = await companyJobPageForRequest(req, res);
    if (!found) return;
    const pdf = companyJobSummaryPdf(found.page, companyJobUrl(found.page.id));
    res.status(200).set({ "Content-Type": "application/pdf", "Content-Length": String(pdf.length),
      "Content-Disposition": `attachment; filename="${jobSummaryFileName(found.page.id)}"` });
    return res.end(pdf);
  } catch { return res.status(503).json({ error: "The job summary could not be made just now. Try again." }); }
});


router.get("/tasks/:taskId/thumbnail", async (req, res) => {
  res.set("Cache-Control", "no-store");
  res.set("X-Content-Type-Options", "nosniff");
  if (!db) return res.status(503).end();
  try {
    const id = String(req.params.taskId);
    // An image or a video poster sends no sign-in token: its address carries the company's ticket instead
    // (`jobThumbnailViewUrl`), and the company and the job are checked again on every read.
    const viewer = typeof req.query.viewer === "string" ? req.query.viewer : null;
    // The site's own list ("Your jobs") loads its own job's picture with the account's ticket (`jobThumbnailOwnerUrl`).
    const owner = typeof req.query.owner === "string" ? req.query.owner : null;
    if (owner) {
      if (!verifyJobThumbnailOwnerTicket(id, owner, req.query.expires, req.query.signature)) return res.status(404).end();
      const stored = (await db.collection("inboundRequests").doc(id).get()).data() as Record<string, any> | undefined;
      const uid = typeof stored?.account_owner_uid === "string" ? stored.account_owner_uid : "";
      if (!stored || !uid || jobThumbnailOwnerKey(uid) !== owner || projectWebsiteCaptureRights(stored).consent_revoked)
        return res.status(404).end();
      return await sendJobThumbnail(res, id, stored as unknown as InboundRequest, "private, max-age=600");
    }
    if (viewer) {
      if (!verifyJobThumbnailTicket(id, viewer, req.query.expires, req.query.signature)) return res.status(404).end();
      // The record alone here: `companyMediaRefusal` reads the company and checks the whole sharing rule.
      const record = (await db.collection("inboundRequests").doc(id).get()).data() as Record<string, any> | undefined;
      if (!record || await companyMediaRefusal(id, siteWalkthroughIdentity(id, record).captureId, viewer, record))
        return res.status(404).end();
      return await sendJobThumbnail(res, id, record as unknown as InboundRequest, "private, max-age=600");
    }
    // The same check as the card: a signed-in approved viewer, and the whole sharing rule. An approved deployment company
    // without the current Terms gets the same 403 as every other surface, before any job is read (G5).
    const viewerAccess = await libraryAccessForRequest(req);
    if (viewerAccess.termsRequired) return termsRequired(res, viewerAccess);
    if (!viewerAccess.allowed) return res.status(404).end();
    const { record, access } = await loadCompanyJobAccess(id);
    if (!record || !projectTaskBrowseCard(id, record as InboundRequest, access)?.thumbnailUrl) return res.status(404).end();
    return await sendJobThumbnail(res, id, record as InboundRequest, "no-store");
  } catch { return res.status(503).end(); }
});

/** The stored thumbnail the listing names (`jobThumbnail.ts`, or an image stored under the older listing), checked. */
async function sendJobThumbnail(res: Response, id: string, record: InboundRequest, cache: string) {
  const image = (await db!.collection("taskThumbnails").doc(id).get()).data();
  const listed = (record as unknown as Record<string, any>).public_task_listing?.thumbnailDigest;
  if (!image || (image.consentVersion !== JOB_THUMBNAIL_VERSION && image.consentVersion !== "public-task-thumbnail-v1")
    || !listed || image.digest !== listed || thumbnailHidden(record)) return res.status(404).end();
  const picture = jobThumbnailBytes(image, res.req.headers.accept);
  if (!picture) return res.status(404).end();
  res.set("Cache-Control", cache);
  res.vary("Accept");
  return res.type(picture.type).send(picture.bytes);
}

/** A card's thumbnail as this company's browser can load it: the ticketed address (`jobThumbnailViewUrl`). */
function withViewerThumbnail<T extends { id: string; thumbnailUrl?: string | null }>(item: T, companyId: string | null): T {
  if (!item.thumbnailUrl) return item;
  return { ...item, thumbnailUrl: (companyId ? jobThumbnailViewUrl(item.id, companyId, item.thumbnailUrl) : null) ?? item.thumbnailUrl };
}

// Site task cards are for robot teams in early access. Anyone else gets no
// items and the access state, which the page turns into the application.
router.get("/tasks", async (req, res) => {
  res.set("Cache-Control", "no-store");
  res.set("Vary", "Authorization");
  try {
    const { access, viewer } = await companyViewerForRequest(req);
    if (access.termsRequired) return termsRequired(res, access);
    if (!access.allowed) return res.json({ items: [], access });
    // No first look on a company's list (owner, 2026-11-25: companies know robots better than a paper check does).
    // A company's own offer is read once for the list; each card then says whether it fits and what passed (Part 1).
    const { companyListOffers } = await import("../utils/pilotOffers");
    // Up to three offers, each matched on its own (owner, 2026-11-30): a card fits when any of them fits.
    const offers = viewer?.companyId && db ? await companyListOffers(viewer.companyId).catch(() => []) : [];
    const marked = Boolean(viewer?.companyId && db);
    // The company's own job preferences, from its own account record (the "first yes" design, 2026-12-14): its home's new
    // jobs read them (`standing`), and Find jobs asks for them once. Never sent with the list, never read for anyone else.
    const { jobPreferencesAskOpen, statedJobPreferencesOf } = await import("../utils/jobPreferences");
    const account = marked && viewer!.uid ? await db!.collection("users").doc(viewer!.uid).get().then(snap => snap.data()).catch(() => undefined) : undefined;
    const preferences = statedJobPreferencesOf(account);
    const company = marked && !access.staff && access.notDeploymentCompany !== true;
    const items = await listTaskBrowseCards(marked ? { offerMarks: { companyId: viewer!.companyId!, offers, preferences },
      siteGroups: { companyId: viewer!.companyId! } } : {});
    // The company's home counts from these very cards (owner-approved, C2-5, 2026-11-30): what waits on it, the jobs that
    // fit and are not answered, the introductions; each count is what Find jobs filtered by `standing` shows.
    const { companyHomeCounts } = await import("../../client/src/lib/companyHome");
    return res.json({ items: items.map(item => withViewerThumbnail(item, access.staff ? STAFF_MEDIA_VIEWER_ID : viewer?.companyId ?? null)), access,
      ...(offers.length ? { offerPublished: true } : {}), ...(marked ? { home: companyHomeCounts(items) } : {}),
      ...(company && preferences ? { jobPreferencesSaved: true } : {}), ...(company && jobPreferencesAskOpen(account) ? { jobPreferencesAsk: true } : {}) });
  } catch { return res.status(503).json({ error: "The job library could not be loaded." }); }
});

// One card, for the same viewers as the library. A job that does not exist and
// one that is not listed are refused alike.
router.get("/tasks/:taskId", async (req, res) => {
  res.set("Cache-Control", "no-store");
  res.set("Vary", "Authorization");
  try {
    const { access, viewer } = await companyViewerForRequest(req);
    if (access.termsRequired) return termsRequired(res, access);
    if (!access.allowed) return res.status(404).json({ error: "This job is not in the job library." });
    const item = await readTaskCardDetail(String(req.params.taskId));
    if (!item) return res.status(404).json({ error: "This job is not in the job library." });
    return res.json({ item: withViewerThumbnail(item, access.staff ? STAFF_MEDIA_VIEWER_ID : viewer?.companyId ?? null) });
  } catch { return res.status(503).json({ error: "This job could not be loaded." }); }
});

export default router;
