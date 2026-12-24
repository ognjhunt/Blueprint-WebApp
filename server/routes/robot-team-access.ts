/**
 * The robot-team early-access application.
 *
 * Public and CSRF-protected. It records the application, checks a new deployment
 * company against the published rule (`utils/companyCheck.ts`: approved at once
 * when the rule settles it) and rings the team's Slack with the result. A person
 * decides everything else with one press: in `/admin/robot-team-access`, or from
 * the owner's email (`routes/company-application.ts`). The applicant follows its
 * application through a private link emailed to its own address
 * (`utils/applicationReceipt.ts`); the form's answer is the same for every address.
 */
import { Router, type Request, type Response } from "express";
import rateLimit from "express-rate-limit";
import { z } from "zod";

import { logger } from "../logger";
import {
  accessRecordId,
  recordAccessApplication,
  requestAccessInvitation,
} from "../utils/robotTeamEarlyAccess";
import { recordCompanyTermsAcceptance } from "../utils/companyTerms";
import { CompanySignInLinkError, redeemCompanySignInLink, requestCompanySignInLink, requestCompanySignInLinkAgain, signInLinkJobOf }
  from "../utils/companySignInLink";
import { emailYourJobsSoon } from "../utils/yourJobsByEmail";
import { emailMeALinkSoon } from "../utils/emailMeALink";
import { emailApplicationLinkSoon } from "../utils/applicationReceipt";
import { EMAIL_ME_A_LINK_ANSWER } from "../../client/src/lib/emailMeALink";
import { shownVersionsCount } from "../../client/src/lib/legalAcceptance";
import verifyFirebaseToken from "../middleware/verifyFirebaseToken";
import { libraryAccessForRequest } from "../utils/robotTeamLibraryAccess";
import { SIGN_IN_UNAVAILABLE } from "../utils/signInCheck";
import { notifyOwnerOfApplication } from "../utils/ownerApplicationNotice";
import { checkNewCompanyApplication } from "../utils/companyCheck";
import { companyJobReturnPath } from "../../client/src/lib/authReturnPath";
import { allowedArrivalSource } from "../../client/src/lib/arrivalSource";
import { clientIpRateLimitKey } from "../utils/clientIp";
import { APPLICATION_NAME_HOLDS_CONTACT, APPLICATION_WEBSITE_NOT_OWN, applicantNameHoldsContactDetails, applicantWebsiteProblem,
  applicantWebsiteWithScheme }
  from "../../client/src/lib/companyApplicant";

const router = Router();

/** Seconds until a limiter's window lets this caller in again, from the limiter's own reset time. */
function limiterWaitSeconds(req: Request, windowMs: number): number {
  const reset = (req as Request & { rateLimit?: { resetTime?: Date } }).rateLimit?.resetTime;
  return Math.max(1, Math.ceil((reset instanceof Date ? reset.getTime() - Date.now() : windowMs) / 1000));
}

/** A 429 that says how long to wait (stress test round 2, 2026-11-24: "Too many requests" said nothing of when). */
const tooManyTries = (windowMs: number) => (req: Request, res: Response) => {
  const seconds = limiterWaitSeconds(req, windowMs);
  res.set("Retry-After", String(seconds));
  return res.status(429).json({ code: "rate_limited", retryAfterSeconds: seconds,
    error: `Too many tries in a short time. Wait ${waitInWords(seconds)} and try again.` });
};

/** Applications, sign-in links and invitations from one address: five a minute. */
const applyLimiter = rateLimit({ windowMs: 60_000, limit: 5, standardHeaders: true, legacyHeaders: false, handler: tooManyTries(60_000) });
/**
 * Pressing "I agree" has its own limit, by the signed-in account, never by address (stress test round 2: an office that
 * asked for its sign-in link a few times then could not accept the Terms, as both shared one bucket per address).
 */
const acceptTermsLimiter = rateLimit({ windowMs: 60_000, limit: 10, standardHeaders: true, legacyHeaders: false,
  keyGenerator: (_req: Request, res: Response) => `account:${String(res.locals.firebaseUser?.uid ?? "unknown")}`,
  handler: tooManyTries(60_000) });

const text = (max: number) => z.string().trim().min(1).max(max);

export const applicationSchema = z
  .object({
    name: text(120),
    email: z.string().trim().email().max(320),
    company: text(160),
    // Typed without https:// ("acme.example"), it is read and stored as https (owner, 2026-11-30; C-6), then held to the
    // same public-host rule (I-15).
    website: text(300).transform(applicantWebsiteWithScheme).refine(value => /^https?:\/\//i.test(value) && URL.canParse(value), {
      message: "Check your company website's address, such as example.com.",
    }).refine(value => applicantWebsiteProblem(value) === null, { message: APPLICATION_WEBSITE_NOT_OWN }),
    partnerRole: z.enum(["deployment", "technology"]).optional(),
    returnToJob: z.string().max(130).transform(path => companyJobReturnPath(path) ?? undefined).optional(),
    // Where the company arrived from (`arrivalSource.ts`): only its five keys are kept, each cleaned; anything else is
    // dropped, never refused, so a bad tag never stops an application.
    arrivalSource: z.unknown().optional().transform(value => allowedArrivalSource(value) ?? undefined),
  })
  .strict()
  // The site reads the company's name before it presses Accept, so the name carries no contact detail (stress test
  // round 2, 2026-11-24: "Zed Robotics · call 415 555 0199").
  .superRefine((value, context) => {
    if (applicantNameHoldsContactDetails(value.company, value.website))
      context.addIssue({ code: z.ZodIssueCode.custom, path: ["company"], message: APPLICATION_NAME_HOLDS_CONTACT });
  });

/** What the application form is told when it cannot be recorded as sent: the field that failed, plainly. */
export function applicationRefusal(issues: ReadonlyArray<{ code: string; path: ReadonlyArray<PropertyKey>; message: string }>): string {
  const own = issues.find(issue => issue.message === APPLICATION_NAME_HOLDS_CONTACT || issue.message === APPLICATION_WEBSITE_NOT_OWN);
  if (own) return own.message;
  if (issues.some(issue => issue.path[0] === "email")) return "Enter a valid email address, such as name@example.com.";
  return "Check the form. Every field is needed, and the website is your company's own, such as example.com.";
}

/**
 * New applications from one client address in a UTC day (stress test round 2, 2026-11-24: a hundred junk applications
 * from a handful of addresses). The in-memory limiter bounds a minute; this bounds a day across restarts. Each email
 * counts once a day, so an application sent again is not charged twice. The automatic check has its own share per
 * email domain (`companyCheck.ts`).
 */
export const APPLICATIONS_PER_ADDRESS_DAILY = 20;

/** "a minute", "12 minutes", "3 hours": how long to wait, rounded up. */
export function waitInWords(seconds: number): string {
  const minutes = Math.max(1, Math.ceil(seconds / 60));
  if (minutes === 1) return "a minute";
  if (minutes < 90) return `${minutes} minutes`;
  const hours = Math.ceil(minutes / 60);
  return `${hours} hours`;
}

router.post("/apply", applyLimiter, async (req: Request, res: Response) => {
  const parsed = applicationSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: applicationRefusal(parsed.error.issues), code: "application_invalid" });
  }
  // The same answer for every application from an address over its day, decided or not, so it reveals nothing.
  const { consumeDailyCaps } = await import("../utils/durableDailyCaps");
  const admitted = await consumeDailyCaps({ scope: "company_application", failClosed: false,
    caps: [{ name: "company_application_address", limit: APPLICATIONS_PER_ADDRESS_DAILY, subject: clientIpRateLimitKey(req) }],
    idempotencyKey: parsed.data.email.trim().toLowerCase() });
  if (!admitted.allowed) {
    res.set("Retry-After", String(admitted.retryAfterSeconds));
    return res.status(429).json({ code: "application_rate_limited", retryAfterSeconds: admitted.retryAfterSeconds,
      error: `Too many requests from this network today. Try again in ${waitInWords(admitted.retryAfterSeconds)}.` });
  }
  const { returnToJob, arrivalSource, ...fields } = parsed.data;
  const application = { ...fields, ...(returnToJob ? { returnToJob } : {}), ...(arrivalSource ? { arrivalSource } : {}) };
  try {
    // Nothing is agreed on this unsigned form (owner, 2026-11-23): every company agrees once, signed in, on its first
    // visit, before it sees any job (G1).
    const { record, created, reapplied, unchanged, notification } = await recordAccessApplication(application);
    // An approved company's record, or a technology partner's, is left as it is, and the answer is the same as for a new
    // application (G1). A declined company's applies again (owner, 2026-12-02).
    res.status(202).json(unchanged ? { status: "applied", notificationStatus: "not_requested" }
      : { status: record.status, notificationStatus: notification.status });
    // After the answer, the same for every address: the receipt goes to the address's own inbox, a private link to follow
    // the application, or an approved company's sign-in link (owner, 2026-12-02; `applicationReceipt.ts`).
    emailApplicationLinkSoon({ email: parsed.data.email, reason: "applied" });
    // Every application waits for a human decision. Deployment requests also get a website check.
    if (!unchanged && (created || reapplied)) {
      if (record.partnerRole === "technology") {
        void notifyOwnerOfApplication({ email: record.email, autoApproved: false }).catch(() => undefined);
      } else {
        void checkNewCompanyApplication(record).catch(() => undefined);
      }
    }
    return;
  } catch (error) {
    logger.error({ error }, "Could not record a robot-team application");
    return res.status(503).json({ error: "The request could not be saved. Try again shortly.", code: "application_unavailable" });
  }
});

const invitationRequestSchema = z.object({ email: z.string().trim().email().max(320) }).strict();

/**
 * An approved team whose invitation link is lost or expired asks for a new
 * one. The link goes only to the approved address, and the answer is the same
 * whether or not the address is approved.
 */
router.post("/invitation", applyLimiter, async (req: Request, res: Response) => {
  const parsed = invitationRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: "Enter the email address your company was approved with.", code: "invitation_request_invalid" });
  }
  try {
    await requestAccessInvitation(parsed.data.email);
  } catch (error) {
    logger.warn({ error }, "Could not queue a fresh robot-team invitation");
    return res.status(503).json({ error: "The link could not be sent. Try again shortly.", code: "invitation_request_unavailable" });
  }
  return res.status(202).json({ ok: true, message: "If that address is approved, check its inbox for your invitation. If it does not arrive, contact hello@tryblueprint.io." });
});

/**
 * "Email me a sign-in link" (owner, 2026-11-23): the same answer whether or not the address is an approved company's,
 * and the same rate limit as the application. The link itself is single use and lasts 15 minutes. `next`, a job's page,
 * is the job the link opens (C-3, X-21). "Email me a new sign-in link" on a used or expired emailed link sends `link`
 * instead of an address: the new one goes to the address that link was made for, with the same answer for any link.
 */
export const SIGN_IN_LINK_ANSWER = { ok: true,
  message: "If that address belongs to an approved deployment company, we have emailed it a sign-in link. It works once, for 15 minutes." };
export const SIGN_IN_LINK_AGAIN_ANSWER = { ok: true,
  message: "If the address this link was sent to still belongs to an approved deployment company, we have emailed it a new sign-in link. It works once, for 15 minutes." };
export const signInLinkRequestSchema = z.object({
  email: z.string().trim().email().max(320).optional(),
  link: z.string().min(1).max(2000).optional(),
  next: z.string().max(130).optional(),
}).strict().refine(value => (value.email === undefined) !== (value.link === undefined));
router.post("/sign-in-link", applyLimiter, async (req: Request, res: Response) => {
  res.set("Cache-Control", "no-store");
  const parsed = signInLinkRequestSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Enter a valid email address.", code: "sign_in_link_request_invalid" });
  const job = signInLinkJobOf(parsed.data.next);
  try {
    if (parsed.data.link !== undefined) {
      await requestCompanySignInLinkAgain(parsed.data.link, Date.now(), { job });
      return res.status(202).json(SIGN_IN_LINK_AGAIN_ANSWER);
    }
    await requestCompanySignInLink(parsed.data.email!, Date.now(), { job });
  } catch (error) {
    logger.warn({ error }, "Could not queue a company sign-in link");
    return res.status(503).json({ error: "The link could not be sent. Try again shortly.", code: "sign_in_link_unavailable" });
  }
  return res.status(202).json(SIGN_IN_LINK_ANSWER);
});

/**
 * "Email me a link", the one email box at the top of the sign-in page (owner-approved 2026-11-30; friction audit S2-4,
 * X2-5): for any address. The answer goes first, the same for every address, and the work after it
 * (`utils/emailMeALink.ts`): an approved deployment company's address gets its sign-in link (as `/sign-in-link` sends it,
 * opening the job `next` names), an address with jobs its "Your jobs" email, an address with a waiting or declined application its link to follow it, each when several, any other nothing. The same
 * client limit as the company link (`applyLimiter`); each email keeps its own per-address and per-network limits.
 * `/sign-in-link` stays for a company's own pages (a job page's "Email me a new sign-in link").
 */
export const EMAIL_ME_A_LINK_ANSWER_BODY = { ok: true, message: EMAIL_ME_A_LINK_ANSWER };
export const emailMeALinkSchema = z.object({ fleet: z.literal(true).optional(), email: z.string().trim().email().max(320), next: z.string().max(130).optional() }).strict();
router.post("/email-link", applyLimiter, (req: Request, res: Response) => {
  res.set("Cache-Control", "no-store");
  const parsed = emailMeALinkSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Enter a valid email address.", code: "email_link_request_invalid" });
  if (parsed.data.fleet) {
    res.status(202).json({ ok: true, message: "Check your inbox for a private link to your fleet." });
    emailYourJobsSoon({ email: parsed.data.email, network: clientIpRateLimitKey(req), fleet: true });
    return;
  }
  res.status(202).json(EMAIL_ME_A_LINK_ANSWER_BODY);
  // The network the "Your jobs" email has always been counted by.
  emailMeALinkSoon({ email: parsed.data.email, network: clientIpRateLimitKey(req), job: signInLinkJobOf(parsed.data.next) });
});

const signInLinkRedeemSchema = z.object({ link: z.string().min(1).max(2000) }).strict();
router.post("/sign-in-link/redeem", applyLimiter, async (req: Request, res: Response) => {
  res.set("Cache-Control", "no-store");
  res.set("Referrer-Policy", "no-referrer");
  const parsed = signInLinkRedeemSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "This sign-in link no longer works. Ask for a new one on this page.", code: "sign_in_link_invalid" });
  try {
    return res.json(await redeemCompanySignInLink(parsed.data.link));
  } catch (error) {
    if (error instanceof CompanySignInLinkError) return res.status(error.status).json({ error: error.message, code: error.code });
    logger.warn({ error }, "Could not redeem a company sign-in link");
    return res.status(503).json({ error: "Sign-in is temporarily unavailable. Try again shortly.", code: "sign_in_link_unavailable" });
  }
});

/**
 * An approved deployment company accepts the current Terms and Privacy Policy before it sees any job. Recorded on its
 * account and its access record (`companyTerms.ts`), with the versions taken from the server, never the client.
 */
const TERMS_ACCEPTANCE_INVALID = { error: "Agree to the current Terms and Privacy Policy.", code: "terms_acceptance_invalid" };
const acceptTermsSchema = z.object({ acceptedTerms: z.literal(true), termsVersion: z.string().max(40),
  privacyVersion: z.string().max(40) }).strict();
router.post("/accept-terms", verifyFirebaseToken, acceptTermsLimiter, async (req: Request, res: Response) => {
  const user = res.locals.firebaseUser;
  const body = acceptTermsSchema.safeParse(req.body);
  // The versions the prompt showed, recorded exactly when they still count as current; refused otherwise.
  const shown = body.success ? shownVersionsCount(body.data.termsVersion, body.data.privacyVersion) : null;
  if (!shown) return res.status(400).json(TERMS_ACCEPTANCE_INVALID);
  if (!user?.uid || !user.email || user.email_verified !== true)
    return res.status(403).json({ error: "Use your approved company's verified account.", code: "terms_acceptance_account_required" });
  try {
    const recorded = await recordCompanyTermsAcceptance({ uid: user.uid, email: user.email }, accessRecordId(user.email), shown);
    if (!recorded) return res.status(403).json({ error: "Only an approved deployment company can accept here.", code: "terms_acceptance_not_approved" });
    // Jobs sent before this company could see them: one email about them, once (audit B-03). Best effort.
    const companyId = accessRecordId(user.email);
    await import("../utils/jobAutoSend").then(({ emailOpenJobsToCompany }) => emailOpenJobsToCompany(companyId))
      .catch(() => false);
    return res.json({ ok: true, termsVersion: shown.terms_version, privacyVersion: shown.privacy_version });
  } catch (error) {
    logger.warn({ error }, "Could not record a company's Terms acceptance");
    return res.status(503).json({ error: "Your agreement could not be saved. Try again shortly.", code: "terms_acceptance_unavailable" });
  }
});

/** The caller's own access state, for the page to decide what to show. */
router.get("/me", async (req: Request, res: Response) => {
  res.set("Cache-Control", "no-store");
  res.set("Vary", "Authorization");
  try { return res.json({ access: await libraryAccessForRequest(req) }); }
  catch { return res.status(503).json({ error: SIGN_IN_UNAVAILABLE }); }
});

export default router;
