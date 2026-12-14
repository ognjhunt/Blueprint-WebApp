import { COMPANY_RESPONSE_LABELS } from "../../client/src/lib/companyResponses";
import type { IntroductionPath } from "../../client/src/lib/siteIntroductions";
import { INTRODUCTION_COMPANY_SUBJECTS } from "../../client/src/lib/companyJobActivity";
import { posterEmailWords } from "../../client/src/lib/jobValidated";
import { dbAdmin as db } from "../../client/src/lib/firebaseAdmin";
import { buildOutboxEntry, CAPTURE_OUTBOX_COLLECTION, outboxRecipientMatches, type OutboxStatus } from "./captureOutbox";
import { rowAwaitsDelivery } from "./captureOutboxRetry";
import { EMAIL_SIGN_OFF, emailGreeting } from "./emailLayout";
import { appendCommercialEmailFooter } from "./email-suppression";
import { robotTeamAccountInvitation } from "./accountInvitations";
import { accessRecordId, type RobotTeamAccessRecord } from "./robotTeamEarlyAccess";
import { appOrigin } from "./appOrigin";
import { applicationStatusUrl } from "./companyApplicationLinks";
import { VISIT_WORTH_IT_LINE } from "../../client/src/lib/publicCopy";
import { SUMMARY_LINE_LABEL, SUMMARY_LINE_SLOTS, type JobSummaryFields } from "../../client/src/lib/jobSummaryLine";
import { JOB_PAGE_HEADINGS } from "../../client/src/lib/companyJobPage";


function firstName(name: string): string | null {
  return name.trim().split(/\s+/)[0] || null;
}

/**
 * A company hears of the decision on its application once: when it is approved, or, in one fixed email with no reasons,
 * when it is declined (owner, 2026-11-23). Its receipt and private status link are a separate email
 * (`applicationReceipt.ts`, owner 2026-12-02).
 */
export type AccessEmailKind = "robot_team_access_approved" | "robot_team_access_declined";

/**
 * The one email a declined applicant gets. Fixed: no reasons, nothing from the decision note. It says the company can
 * apply again (owner, 2026-12-02), with its private link: its application page shows the decision, the note when the
 * owner wrote one for the company, and the form to apply again (`/partners/application/:token`).
 */
export const ACCESS_DECLINED_EMAIL_SUBJECT = "Your request for access to Blueprint";
export const ACCESS_DECLINED_EMAIL_LINE = "Thank you for asking for access to jobs on Blueprint. We are not able to approve your company at this time.";
export const ACCESS_DECLINED_APPLY_AGAIN_LINE = "You can request access again at any time. Your request, and the form to send it again:";

export function accessDeclinedEmail(record: RobotTeamAccessRecord) {
  const base = appOrigin();
  return {
    subject: ACCESS_DECLINED_EMAIL_SUBJECT,
    body: [emailGreeting(firstName(record.name)), "", ACCESS_DECLINED_EMAIL_LINE, "", ACCESS_DECLINED_APPLY_AGAIN_LINE,
      applicationStatusUrl(accessRecordId(record.email)), "",
      // The link's lifetime (`APPLICATION_STATUS_LINK_TTL_SECONDS`); the public form takes an application any time.
      `The link works for 30 days. After that, request access again at ${base}/jobs.`, "", EMAIL_SIGN_OFF].join("\n"),
  };
}

export function accessApprovedEmail(record: RobotTeamAccessRecord) {
  const base = appOrigin();
  const invited = record.source === "invite";
  return {
    // The doctrine's words (journey audit, 2026-11-20): an approved deployment company, not a team invited to a beta.
    subject: "Your company is approved to see jobs on Blueprint",
    body: [
      emailGreeting(firstName(record.name)),
      "",
      invited
        ? "Following our conversation, your company is approved as a deployment company on Blueprint."
        : "Your company is approved as a deployment company on Blueprint.",
      "",
      // The reader's own address is said here: the invitation works for it alone (`resolveAccountInvitation`).
      `Use this email address (${record.email}) to create your account, or sign in if you already have one.`,
      "",
      "Set up your account:",
      `${base}/signup/business?invitation=${encodeURIComponent(robotTeamAccountInvitation(record))}`,
      "",
      // The invitation's lifetime (`createAccountInvitationToken`); a new link is asked for on Find jobs (`RobotTeamEarlyAccess`).
      `The link works only for this email address and expires in 7 days. If it expires, get a new one at ${base}/contact/robot-team.`,
      "",
      "Once you are signed in, open Find jobs to see the jobs sites have posted. Open a job to see its job packet and respond.",
      "",
      // What the packet is for (owner, 2026-11-30: "Know if the visit is worth it").
      VISIT_WORTH_IT_LINE,
      "",
      "Find jobs:",
      // Through sign-in (outreach gap 1, 2026-11-27): read signed out, Find jobs itself leads with "Get access to jobs".
      `${base}/sign-in?next=%2Fcontact%2Frobot-team`,
      "",
      EMAIL_SIGN_OFF,
    ].join("\n"),
  };
}

/** A polite "not yet": the application stays on file and nothing is closed. */
export type AccessEmailNotification = {
  status: "queued" | "sent" | "needs_attention" | "not_requested";
  outboxStatus: OutboxStatus | null;
  outboxId: string | null;
};

export const NO_ACCESS_EMAIL: AccessEmailNotification = { status: "not_requested", outboxStatus: null, outboxId: null };

/**
 * Read the deduplicated notice before the business transaction writes anything.
 * Its write() creates the existing outbox intent in that same commit. A storage
 * failure therefore cannot leave a newly approved team without its invitation.
 * Replaying an action also repairs an older decision whose enqueue was lost,
 * without changing the approval revision or resetting an existing delivery.
 */
export async function prepareAccessEmail(transaction: FirebaseFirestore.Transaction, params: {
  kind: AccessEmailKind;
  recordId: string;
  record: RobotTeamAccessRecord;
  /** An approved team asked for a fresh link: at most one per approval an hour. */
  resend?: boolean;
  /**
   * The approval email again, with a fresh link, under its own key: the owner's "Send a new link" (one per minute) or the
   * one reminder before the link lapses (`approvedCompanyLinks.ts`). Approved only; it replaces the hourly key.
   */
  resendKey?: string;
}): Promise<{ notification: AccessEmailNotification; write: () => void; created: boolean }> {
  if (!db) throw new Error("firestore_unavailable");
  // An approval is announced once.
  const keyed = params.resendKey && params.kind === "robot_team_access_approved" ? params.resendKey : null;
  const resendHour = params.resend && params.kind === "robot_team_access_approved" && !keyed
    ? new Date().toISOString().slice(0, 13) : null;
  const revision = params.record.decidedAtIso ?? params.record.updatedAtIso;
  const stamp = keyed ? `resend-${revision}-${keyed}` : resendHour ? `resend-${revision}-${resendHour}` : revision;
  const outboxId = `${params.kind}:${params.recordId}:${stamp}`;
  const ref = db.collection(CAPTURE_OUTBOX_COLLECTION).doc(outboxId);
  let current = await transaction.get(ref);
  let existingOutboxId = outboxId;
  let legacyUnverified = false;
  if (!current.exists && resendHour) {
    const legacyId = `${params.kind}:${params.recordId}:resend-${resendHour}`;
    const legacy = await transaction.get(db.collection(CAPTURE_OUTBOX_COLLECTION).doc(legacyId));
    if (legacy.exists) {
      const context = legacy.data()?.robotTeamAccessNotice;
      const bound = context?.schemaVersion === "robot_team_access_notice.v1"
        && context.recordId === params.recordId && context.status === "approved"
        && typeof context.revision === "string" && Number.isFinite(Date.parse(context.revision));
      // Preserve a prior uncertain send. Only a proven different approval can
      // receive a separate link; an unbound legacy row needs operator review.
      if (!bound || context.revision === revision) {
        current = legacy;
        existingOutboxId = legacyId;
        legacyUnverified = !bound;
      }
    }
  }
  if (current.exists) {
    const row = current.data();
    if (row?.kind !== params.kind || row.requestId !== `robot-team-access:${params.recordId}`
      || !outboxRecipientMatches(row, params.record.email))
      throw new Error("access_notification_identity_conflict");
    const outboxStatus = ["pending", "claimed", "dispatching", "unknown", "sent", "failed", "cancelled", "review_required"]
      .includes(row.status) ? row.status as OutboxStatus : null;
    return {
      // Queued is every state the pump still delivers by itself, including an
      // unknown outcome that is being sent again with its provider key.
      notification: { status: legacyUnverified ? "needs_attention" : outboxStatus === "sent" ? "sent"
        : outboxStatus && rowAwaitsDelivery(row, Date.now()) ? "queued" : "needs_attention",
      outboxStatus, outboxId: existingOutboxId },
      write: () => undefined,
      created: false,
    };
  }
  const message = params.kind === "robot_team_access_declined" ? accessDeclinedEmail(params.record) : accessApprovedEmail(params.record);
  const entry = buildOutboxEntry({
    idempotencyKey: outboxId,
    requestId: `robot-team-access:${params.recordId}`,
    kind: params.kind,
    to: params.record.email,
    subject: message.subject,
    body: message.body,
    replyTo: "hello@tryblueprint.io",
    robotTeamAccessNotice: {
      schemaVersion: "robot_team_access_notice.v1", recordId: params.recordId,
      status: params.kind === "robot_team_access_declined" ? "declined" : "approved", revision: params.record.decidedAtIso!,
    },
  });
  return { notification: { status: "queued", outboxStatus: "pending", outboxId },
    write: () => { transaction.create(ref, entry); }, created: true };
}

/**
 * The new-job email (package E, E4), like a load alert: the job's one title for companies (`companyJobTitle.ts`,
 * owner-approved 2026-11-30, X-10, C2-2: the brief's title once cleared, else its summary line's action and item, else
 * the category title), how often and how long when the site said, and the country; and (owner, 2026-12-02: remove
 * friction) the summary line's chips when there are some, and the description's first lines (`descriptionExcerpt`),
 * only as a company already reads them on the job's page after the name check (`newJobEmailWords`), none until then.
 * Never the site's name, place or contact. A job without a kind ("Other") or a country leaves that line out.
 */
/** About how much of the description a new-job email and the digest carry, cut at a word. */
export const NEW_JOB_EXCERPT_MAX_CHARS = 300;
/**
 * The description's first lines for an email: its words on one line, whole when they fit in `max` characters, else cut
 * at the last word that fits and ended with "…". Empty for none.
 */
export function descriptionExcerpt(text: string | null | undefined, max = NEW_JOB_EXCERPT_MAX_CHARS): string {
  const words = String(text ?? "").replace(/\s+/g, " ").trim();
  if (words.length <= max) return words;
  const cut = words.slice(0, max + 1);
  const space = cut.lastIndexOf(" ");
  const kept = (space > 0 ? cut.slice(0, space) : words.slice(0, max)).replace(/[\s,;:.!?\u2013\u2014-]+$/, "");
  return `${kept}…`;
}
/** The summary line's chips as one email line: "Summary by Blueprint, from the site's words: Action: stack · Item: …". */
export function summaryChipsLine(fields: JobSummaryFields | null | undefined): string | null {
  if (!fields?.action?.trim() || !fields.item?.trim()) return null;
  const chips = (["action", "item", "from", "to"] as const).map(slot => [slot, fields[slot]?.trim()] as const)
    .filter((chip): chip is readonly [keyof JobSummaryFields, string] => Boolean(chip[1]))
    .map(([slot, value]) => `${SUMMARY_LINE_SLOTS[slot]}: ${value}`);
  return `${SUMMARY_LINE_LABEL}: ${chips.join(" · ")}`;
}
export const NEW_JOB_EMAIL_SUBJECT = "New job on Blueprint";
// True of a job sent with its description only as of a filmed one (statement v5 lists both). The answers themselves
// are on the job's page.
export const NEW_JOB_EMAIL_BODY = "A site has posted a new job. Open it to see the job packet and respond.";
const NEW_JOB_ALERTS_LINE = "You get an email like this for each new job. Turn them off in Settings or unsubscribe below.";
/**
 * The line under a new-job email, by the company's choice in Settings (owner-approved, 2026-11-30; finding C-18): only jobs
 * that fit its deployment offer, or that choice with no published offer, so every job, and why.
 */
export const NEW_JOB_FITS_LINE = "You get an email like this for each new job that fits your deployment offer. Change this in Settings or unsubscribe below.";
export const NEW_JOB_FITS_NO_OFFER_LINE = "With no published deployment offer, you get one for each new job. "
  + "Publish your offer, change this in Settings, or unsubscribe below.";
/** Only jobs that match its job preferences (2026-12-14; `jobPreferences.ts`), or that choice with none saved, so every job. */
export const NEW_JOB_PREFERENCES_LINE = "You get an email like this for each new job that matches your job preferences. "
  + "Change them in Settings or unsubscribe below.";
export const NEW_JOB_NO_PREFERENCES_LINE = "With no job preferences saved, you get one for each new job. "
  + "Add them in Settings, change this there, or unsubscribe below.";
export type NewJobEmailScope = "every" | "fits" | "fits_no_offer" | "matches_preferences" | "no_preferences";
const NEW_JOB_SCOPE_LINES: Readonly<Record<NewJobEmailScope, string>> = { every: NEW_JOB_ALERTS_LINE, fits: NEW_JOB_FITS_LINE,
  fits_no_offer: NEW_JOB_FITS_NO_OFFER_LINE, matches_preferences: NEW_JOB_PREFERENCES_LINE, no_preferences: NEW_JOB_NO_PREFERENCES_LINE };
/** The category titles that say nothing about the job: never a subject line on their own. */
const GENERIC_TITLES = new Set(["Automation job", "Job opportunity"]);

/**
 * The email an approved deployment company that asked for job emails gets when a job is shared. `jobUrl` signs the
 * company in on the way when it is not signed in already (`jobEmailUrl`), so the email leads straight to the job.
 */
export function newJobEmail(params: { to: string; jobUrl: string; kind?: string | null; country?: string | null;
  title?: string | null; facts?: readonly string[]; scope?: NewJobEmailScope; sentence?: string | null;
  summary?: JobSummaryFields | null; posterEmailVerified?: boolean | null }) {
  const { facts, headline } = newJobFacts(params);
  return {
    subject: headline ? `${NEW_JOB_EMAIL_SUBJECT}: ${headline}` : NEW_JOB_EMAIL_SUBJECT,
    body: appendCommercialEmailFooter({ text: [NEW_JOB_EMAIL_BODY, ...(facts.length ? ["", ...facts] : []), "", "Open the job:",
      params.jobUrl, "", NEW_JOB_SCOPE_LINES[params.scope ?? "every"]].join("\n"), email: params.to, scope: "optional_updates" }),
  };
}

/**
 * One job's lines, as its new-job email says them: its title (else its kind), how often, the country, for a job posted
 * from its description whether the poster's email is verified as the email is built (owner, 2026-12-02:
 * `posterEmailWords`, as the job's card and page say it; they flip once it is, the email says it as of its sending), the
 * summary line's chips and the description's first lines, each when there is one.
 */
function newJobFacts(params: { kind?: string | null; country?: string | null; title?: string | null; facts?: readonly string[];
  sentence?: string | null; summary?: JobSummaryFields | null; posterEmailVerified?: boolean | null }) {
  const kind = params.kind?.trim() && params.kind.trim() !== "Other" ? params.kind.trim() : null;
  const title = params.title?.trim() && !GENERIC_TITLES.has(params.title.trim()) ? params.title.trim() : null;
  const country = params.country?.trim() || null;
  const often = (params.facts ?? []).map(fact => fact.trim()).filter(Boolean);
  const email = posterEmailWords(params.posterEmailVerified);
  // The title says the kind of job too; the kind alone only when there is no title.
  const chips = summaryChipsLine(params.summary);
  const excerpt = descriptionExcerpt(params.sentence);
  const facts = [...(title ? [`Job: ${title}`] : kind ? [`Kind of job: ${kind}`] : []),
    ...(often.length ? [`How often: ${often.join(", ")}`] : []), ...(country ? [`Country: ${country}`] : []), ...(email ? [email] : []),
    ...(chips ? [chips] : []), ...(excerpt ? [`${JOB_PAGE_HEADINGS.job}: ${excerpt}`] : [])];
  return { facts, headline: title ?? kind };
}

/**
 * The daily digest (owner-approved, 2026-11-30; finding C-18; `jobDigest.ts`): for a company that chose one email a day,
 * the day's new jobs, each in its new-job email's own lines with its own one-use sign-in link to the job, at most
 * `OPEN_JOBS_ALERT_MAX_JOBS` of them, then Find jobs for the rest: the description's first lines and the summary's chips
 * as the new-job email carries them, read again as the digest goes. Never the site's name, place or contact.
 */
export const JOB_DIGEST_SUBJECT = "New jobs on Blueprint";
export const JOB_DIGEST_LINE = "You get one email a day listing the day's new jobs. Change this in Settings or unsubscribe below.";
export const JOB_DIGEST_FITS_LINE = "You get one email a day listing the day's new jobs that fit your deployment offer. Change this in Settings or unsubscribe below.";
export const JOB_DIGEST_PREFERENCES_LINE = "You get one email a day listing the day's new jobs that match your job preferences. "
  + "Change this in Settings or unsubscribe below.";
export function jobDigestEmail(params: { to: string; day: string; jobs: ReadonlyArray<{ jobUrl: string; kind?: string | null;
  country?: string | null; title?: string | null; facts?: readonly string[]; sentence?: string | null; summary?: JobSummaryFields | null;
  posterEmailVerified?: boolean | null }>; more: number; findJobsUrl: string; fits?: boolean; matchesPreferences?: boolean }) {
  const count = params.jobs.length + params.more;
  const day = new Date(`${params.day}T12:00:00.000Z`).toLocaleDateString("en-US", { month: "long", day: "numeric", timeZone: "UTC" });
  const lead = `Sites posted ${count} new ${count === 1 ? "job" : "jobs"} on Blueprint on ${day}. Open one to see its job packet and respond.`;
  const blocks = params.jobs.map(job => [...newJobFacts(job).facts, "Open the job:", job.jobUrl].join("\n"));
  return {
    subject: `${JOB_DIGEST_SUBJECT}: ${count} on ${day}`,
    body: appendCommercialEmailFooter({ text: [lead, "", blocks.join("\n\n"),
      ...(params.more > 0 ? ["", `And ${params.more} more on Find jobs:`, params.findJobsUrl] : []),
      "", params.fits ? JOB_DIGEST_FITS_LINE : params.matchesPreferences ? JOB_DIGEST_PREFERENCES_LINE : JOB_DIGEST_LINE].join("\n"),
      email: params.to, scope: "optional_updates" }),
  };
}

/**
 * The one email to a company that answered or opened a job when that job's simulation becomes ready (owner, 2026-11-25;
 * `simulationReadyNotice.ts`): the job's title as its page leads with it, and its link. Never the site's name, place,
 * contact or sentence.
 */
export const SIMULATION_READY_EMAIL_SUBJECT = "The simulation of the site is ready";
export const SIMULATION_READY_EMAIL_BODY = "The simulation of the site is ready for a job you opened on Blueprint. Open the job to see it.";
const SIMULATION_READY_LINE = "You get this email once for each job you opened. Turn job emails off in Settings or unsubscribe below.";

export function simulationReadyEmail(params: { to: string; jobUrl: string; title?: string | null }) {
  const title = params.title?.trim() && !GENERIC_TITLES.has(params.title.trim()) ? params.title.trim() : null;
  return {
    subject: SIMULATION_READY_EMAIL_SUBJECT,
    body: appendCommercialEmailFooter({ text: [SIMULATION_READY_EMAIL_BODY, ...(title ? ["", `Job: ${title}`] : []), "",
      "Open the job:", params.jobUrl, "", SIMULATION_READY_LINE].join("\n"), email: params.to, scope: "optional_updates" }),
  };
}

/**
 * The one email to each company that asked for a job's simulation once it cannot be built (owner, 2026-12-02: the page
 * says "Ready by <date> at the latest, or we'll tell you it can't be built."; `simulationReadyNotice.ts`): the job's
 * title as its page leads with it, and its link. Never the site's name, place, contact or sentence.
 */
export const SIMULATION_NOT_BUILT_EMAIL_SUBJECT = "The simulation of the site could not be built";
export const SIMULATION_NOT_BUILT_EMAIL_BODY = "The simulation of the site you asked for could not be built for a job on Blueprint. "
  + "You can still answer from the job's page.";
const SIMULATION_NOT_BUILT_LINE = "You get this email once for each job whose simulation you asked for. Turn job emails off in Settings or unsubscribe below.";

export function simulationNotBuiltEmail(params: { to: string; jobUrl: string; title?: string | null }) {
  const title = params.title?.trim() && !GENERIC_TITLES.has(params.title.trim()) ? params.title.trim() : null;
  return {
    subject: SIMULATION_NOT_BUILT_EMAIL_SUBJECT,
    body: appendCommercialEmailFooter({ text: [SIMULATION_NOT_BUILT_EMAIL_BODY, ...(title ? ["", `Job: ${title}`] : []), "",
      "Open the job:", params.jobUrl, "", SIMULATION_NOT_BUILT_LINE].join("\n"), email: params.to, scope: "optional_updates" }),
  };
}

/** Audit B-03: the one email to a company that accepted the Terms after jobs were sent. Nothing about any site. */
export const OPEN_JOBS_EMAIL_SUBJECT = "Jobs on Blueprint you can open now";
export const OPEN_JOBS_EMAIL_BODY = "Sites posted jobs before you could see them. Open Find jobs to see each job packet and respond.";

/**
 * Sent once per company (`emailOpenJobsToCompany`), with the Find jobs link only: the company's one-use sign-in link with
 * Find jobs next (`findJobsEmailUrl`, X-9), else plain sign-in with Find jobs next.
 */
export function openJobsEmail(params: { to: string; findJobsUrl?: string }) {
  return {
    subject: OPEN_JOBS_EMAIL_SUBJECT,
    // Through sign-in, as the approval email's "Find jobs": read signed out, Find jobs leads with "Get access to jobs".
    body: appendCommercialEmailFooter({ text: [OPEN_JOBS_EMAIL_BODY, "", "Find jobs:",
      params.findJobsUrl ?? `${appOrigin()}/sign-in?next=%2Fcontact%2Frobot-team`, "",
      NEW_JOB_ALERTS_LINE].join("\n"), email: params.to, scope: "optional_updates" }),
  };
}

/** The site's details as the introduction gives them to the one company the site chose (E6). */
export interface IntroductionSiteDetails { name: string; contactName: string | null; email: string; phone: string | null; location: string | null }

/**
 * The company's subject and first line, by how the introduction was made (`IntroductionPath`): what happened, once. The
 * subjects are the ones its job page names (`INTRODUCTION_COMPANY_SUBJECTS`, C-2).
 */
function introductionCompanyLead(path: IntroductionPath, answerLabel: string): { subject: string; line: string } {
  const subject = INTRODUCTION_COMPANY_SUBJECTS[path];
  if (path === "asked") return { subject,
    line: "A site asked for your deployment offer on Blueprint, and you confirmed. Here are its details:" };
  if (path === "auto") return { subject,
    line: "A site asked for your deployment offer on Blueprint, and you had already agreed to meet when a site asks. Here are its details:" };
  if (path === "sent") return { subject,
    line: "You sent your deployment offer to a job on Blueprint, and the site agreed to meet. Here are its details:" };
  // A fixed answer label in plain text is quoted: "Tested it: can do" has a colon of its own.
  return { subject, line: answerLabel === COMPANY_RESPONSE_LABELS.interested
    ? "You applied to a job on Blueprint, and the site accepted your application. Here are its details:"
    : `You answered "${answerLabel}" to a job on Blueprint, and the site accepted. Here are its details:` };
}

/** The email to the company when a site asks for an introduction (E6): the job's title, the site's details and the job link. */
export function introductionCompanyEmail(params: { site: IntroductionSiteDetails; jobUrl: string; contactName?: string | null;
  /** The company's stored answer the introduction followed, worded by its fixed label. */
  answerLabel: string;
  /** The word for the site's place, as the sentence the site agreed to says it ("Place" since 2026-11-24). */
  placeLabel?: "Place" | "Address";
  /** How the introduction was made; absent, the site accepted the company's application. */
  path?: IntroductionPath;
  /** The job's one title for companies (`companyJobTitle.ts`), as its new-job email and its page name it (C2-2, C-17). */
  title?: string | null }) {
  const { site } = params;
  const title = params.title?.trim() && !GENERIC_TITLES.has(params.title.trim()) ? params.title.trim() : null;
  // The typed location is said once: a job from the public start form stores it as the site's name too, so the site
  // has no name of its own to give.
  const nameIsAddress = Boolean(site.location) && site.location === site.name;
  const lead = introductionCompanyLead(params.path ?? "accepted", params.answerLabel);
  return {
    subject: lead.subject,
    body: [
      emailGreeting(params.contactName ? firstName(params.contactName) : null),
      "",
      lead.line,
      "",
      ...(title ? [`Job: ${title}`] : []),
      ...(nameIsAddress ? [] : [`Site: ${site.name}`]),
      ...(site.contactName ? [`Contact: ${site.contactName}`] : []),
      `Email: ${site.email}`,
      ...(site.phone ? [`Phone: ${site.phone}`] : []),
      // The word of the statement the site agreed to beside Accept: "the place you gave us", or "address" before.
      ...(site.location ? [`${params.placeLabel ?? "Address"}: ${site.location}`] : []),
      "",
      "Open the job:",
      params.jobUrl,
      "",
      // A reply to this email goes to the site (`outboxSendIdentity`, `captureOutbox.ts`); the email also names its address.
      "We are sending the site your company's name and your contact details now. Write to them at the email above.",
      "",
      EMAIL_SIGN_OFF,
    ].join("\n"),
  };
}
