/**
 * The site's emails about its job, and nothing else (owner, 2026-11-19: "SIMPLER THE BETTER").
 *
 * A site hears from us rarely, each time when something happens that it acts on or must know:
 * - `task_received`: we have its job, with the private link to its job page (the way back to it), and how to stop. A
 *   described job (owner, 2026-11-29) gets a receipt (owner, 2026-12-02: "post and done"): its subject and first words
 *   say it is posted (and, while true, that no approved company can see it yet), that the site is emailed when a company
 *   applies, with its 6-digit code and the link first (S2-2 and X2-9, `withPosterCodeFirst`); a held description is told
 *   to reword it. Any other job, that it goes to approved deployment companies once its video is in (or, when it is in
 *   by the time the email goes, that we have it). "Email me a code" sends it again with a fresh code (`siteLinkEmail.ts`).
 *   The separate "Your job is posted" email (`job_sent`) is no longer sent (ledger AL38, 2026-11-23);
 * - `company_answered`: a deployment company answered, once per company and answer; the subject says what the answer
 *   is. It names the company (the name and website the company agreed the site sees with its answer,
 *   `applicantShownToSite`) only when the job's poster is proven (owner, 2026-12-02): an unproven address may not be the
 *   site's, so it reads "A deployment company". The first goes at once; the answers given in the 15 minutes after it go
 *   as one email at the end of that window ("3 more companies answered your job", `siteAnswerDigest.ts`; owner-approved
 *   2026-11-30, X-2);
 * - `introduction_made_site`: it asked to meet a company, with that company's details;
 * - `site_reply_reminder`: a company's question is still unanswered at its reply date, once per question
 *   (`siteReplyReminders.ts`);
 * - `site_application_reminder`: companies' applications have waited three days on its press, once per job and waiting
 *   set, naming how many, and which when its poster is proven (`siteApplicationReminders.ts`);
 * - `fresh_link`: a fresh private link, only when it asks for one from an expired link;
 * - `site_action_needed`: its job cannot continue without it (a new video, the job's sentence), once per distinct ask;
 * - `older_job_agreement`: its older job is not fully in front of companies (not at all, or as its card without its
 *   video), once per job, asking it to agree to the current statement on its page (owner, 2026-12-02;
 *   `olderJobAgreementEmail.ts`);
 * - `site_offers_fit`: a deployment offer first fits its job, once per job, naming no company (owner, 2026-11-28;
 *   `siteOfferNotice.ts`). After it, a company that sends its offer is an application like any other (`company_answered`).
 * Everything else (its video arrived, the simulation is ready, the first look is ready, a hold, an ending) is on its job
 * page, which says plainly where the job stands. Each email is read again at dispatch
 * (`taskLifecycleNotificationAuthority.ts`): a job withdrawn, hidden or no longer true by then is cancelled, never sent.
 */
import { dbAdmin as db } from "../../client/src/lib/firebaseAdmin";
import { captureUploadUrlFor } from "./captureUploadToken";
import { CAPTURE_OUTBOX_COLLECTION, enqueueOutbox, type OutboxKind } from "./captureOutbox";
import { decryptFieldValue } from "./field-encryption";
import { finePrintLast, SITE_PRIVATE_LINK_LINE } from "./emailLayout";
import { pressForOffers } from "./siteAcceptPress";
import { bookCallLabel } from "../../client/src/lib/pilotOffers";
import { proofCodeFirstLine } from "../../client/src/lib/jobLinkEmail";
import { withApplicantFirst } from "../../client/src/lib/jobPageSections";
import type { IntroductionPath } from "../../client/src/lib/siteIntroductions";
import { taskLifecycleNotificationIsCurrent } from "./taskLifecycleNotificationAuthority";
import { INTRODUCIBLE_RESPONSE_STATES, SITE_RESPONSE_LABELS, isCompanyResponseState,
  type CompanyResponseState } from "../../client/src/lib/companyResponses";
import { captureRegionHeldNotice, isApprovedCaptureRegion, isCaptureRegion } from "../../client/src/data/captureResidency";

export type TaskLifecycleMilestone = Extract<OutboxKind, "task_received" | "company_answered" | "introduction_made_site">;

/**
 * What the job link email says about sharing: the job goes to approved deployment companies once the video is in, and
 * how to stop. The way to stop is on the job page, whichever name it has there ("Stop using my video" or "Withdraw my
 * job", `jobOutlook.ts`); every company the job was sent to then gets the deletion notice (`withdrawalCompanyNotice.ts`).
 */
const NEVER_SHARED_AND_HOW_TO_STOP = "We share your "
  + "name, address and contact details only with a deployment company you agree to meet. To stop, "
  + "open your job page and withdraw your job there. It then leaves every company's view at once, and each company it "
  + "was sent to is asked to delete any copy it saved.";
/**
 * Where the job goes, true whether or not a deployment company is approved yet (outreach audit D6, 2026-11-27: the
 * email said "Your job goes to approved deployment companies." while none was approved and no company could see any
 * job). `companiesCanSee` is `anyCompanyMaySeeJobs` as read when the email is built: true, false, or unknown when the
 * read failed or the caller did not make it, which takes words true in both cases. False covers two states: no company
 * is approved, or one is approved and has not yet accepted the Terms (`companyMaySeeJobs`). So the "no" words say only
 * that no approved company can see the job yet, as the job page does (`NO_COMPANY_CAN_SEE_LINE`), never "none is approved".
 */
export type CompaniesCanSee = boolean | undefined;
const GOES_TO = {
  yes: "your job goes to approved deployment companies.",
  no: "your job goes to the deployment companies we approve. No approved company can see your job yet; your job page shows when one can.",
  unknown: "your job goes to the deployment companies we have approved. Your job page shows when one can see it.",
} as const;
const goesTo = (companiesCanSee: CompaniesCanSee) => GOES_TO[companiesCanSee === true ? "yes" : companiesCanSee === false ? "no" : "unknown"];
const capitalised = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
const sharingAndHowToStop = (companiesCanSee: CompaniesCanSee) => `Once your video is in, ${goesTo(companiesCanSee)} ${NEVER_SHARED_AND_HOW_TO_STOP}`;
/** The job link email's sharing paragraph before the video is in, when whether a company is approved was not read. */
export const SHARING_AND_HOW_TO_STOP = sharingAndHowToStop(undefined);

/** What the email may say about the site's job page, as the caller read it when it queued the email. */
type CopyContext = { outsideApprovedRegion: boolean; introductionOffered: boolean; questionOnPage: boolean; videoIn: boolean;
  companiesCanSee: CompaniesCanSee; described: DescribedEmailState | null; companyName: string | null; offerOnCard: boolean };

const PRIVATE_LINK = SITE_PRIVATE_LINK_LINE;
/**
 * The job link email's middle, by whether the job's video is saved (`savedWalkthrough`, what every job page reads).
 * The start form saves the job and queues this email before its video uploads, so the email is read again when it
 * goes (`jobLinkBodyNow`): a site whose video is in by then is told so, in its done screen's words, not asked for one.
 */
const videoAsked = (companiesCanSee: CompaniesCanSee) => `Use the link to add your video or check your upload. ${PRIVATE_LINK}\n\n`
  + sharingAndHowToStop(companiesCanSee);
/** The same paragraph as queued before 2026-11-29, so a row queued then is still read again when it goes. */
const videoAskedBefore = (companiesCanSee: CompaniesCanSee) => `A video is required to post your job. Use the link to send one or check your upload. ${PRIVATE_LINK}\n\n`
  + sharingAndHowToStop(companiesCanSee);
/**
 * A described job's receipt (owner, 2026-11-29; owner, 2026-12-02: "post and done"; `describedJob.ts`): the job is posted
 * as it is saved, whether or not its poster is proven, and the site is emailed when a company applies. Whether an
 * approved company can see it yet is said in the middle (`DESCRIBED_NONE_YET`), read again when the email goes. A video
 * is optional and said as such.
 */
export const DESCRIBED_POSTED_SUBJECT = "Your job is posted";
export const DESCRIBED_POSTED = "Your job is posted. We email you when a deployment company applies.";
/** "Email me a code" (`siteLinkEmail.sendJobLinkAgain`): the same email, with a fresh code, under a subject that says so. */
export const CODE_AGAIN_SUBJECT = "Your code for your Blueprint job";
/** The job link email of a described job (no video yet, in the approved region) that is posted: its receipt. */
const describedPosted = ({ outsideApprovedRegion, videoIn: hasVideo, described }: CopyContext) =>
  !outsideApprovedRegion && !hasVideo && Boolean(described) && !described!.held;
/**
 * A described job whose sentence holds a contact detail or a street address (`describedJobSentenceHold`) is posted by no
 * press of the site's until it is reworded (stress test 2026-11-29, lane B: its email said "posted" or "one step left"):
 * the email says so, in the job page's own words (`REWORD_LINE`, `client/src/components/site/DescribedJob.tsx`).
 */
export const DESCRIBED_REWORD_LINE = "Take out phone numbers, emails, links, street addresses, map coordinates, door or gate codes, passwords and card or bank numbers. Then companies can see it.";
const DESCRIBED_HELD = (proven: boolean) => `Your job is saved, not posted yet. ${proven ? "Reword it on your job page."
  : "Open it from this link and reword it."} ${DESCRIBED_REWORD_LINE}`;
/** What a described job's link email says of it: its poster proven (signed in), and its sentence held. */
export type DescribedEmailState = { proven: boolean; held?: boolean };
/** A described job's line while no approved company can see jobs, read again when the email goes (`jobLinkBodyNow`). */
const DESCRIBED_NONE_YET = "No approved company can see your job yet; your job page shows when one can. ";
const describedLead = ({ proven, held }: DescribedEmailState) => held ? `${DESCRIBED_HELD(proven)} ` : `${DESCRIBED_POSTED} `;
const describedMiddle = (state: DescribedEmailState, companiesCanSee: CompaniesCanSee) =>
  `${describedLead(state)}You can add a video any time. ${PRIVATE_LINK}\n\n${companiesCanSee === false ? DESCRIBED_NONE_YET : ""}${NEVER_SHARED_AND_HOW_TO_STOP}`;
const videoIn = (companiesCanSee: CompaniesCanSee) => `We have your video. Next, we watch your video. Your job page shows what we find. ${PRIVATE_LINK}\n\n`
  + `${capitalised(goesTo(companiesCanSee))} ${NEVER_SHARED_AND_HOW_TO_STOP}`;
/** A company's name as an email names it: one line, bounded; empty when there is none. */
const nameLine = (name: string | null | undefined) => typeof name === "string"
  ? name.replace(/[\r\n\t]+/g, " ").replace(/\s{2,}/g, " ").trim().slice(0, 120) : "";
// A fixed answer label in plain text is quoted: "Tested it: can do" has a colon of its own.
const answered = (label: string, who: string) => label === SITE_RESPONSE_LABELS.interested ? `${who} applied to your job.`
  : `${who} answered "${label}" about your job.`;

/**
 * The subject of the site's email about one company's answer: what the answer is (owner-approved 2026-11-30, X-2), and
 * who gave it when the email may name the company (`name`: only for a proven poster, owner 2026-12-02); else "A
 * deployment company".
 */
export function companyAnsweredSubject(state: CompanyResponseState, name?: string | null): string {
  const who = nameLine(name) || "A deployment company";
  return state === "interested" ? `${who} applied to your job`
    : state === "needs_something" ? `${who} asked a question about your job`
    : state === "declined" ? `${who} said your job is not a fit`
    : `${who} answered "${SITE_RESPONSE_LABELS[state]}" about your job`;
}

/**
 * One company's answer as the site's email about it says it: its state, and what the job page offers beside it. `name`:
 * the company's name as the site's page shows it with this answer (`applicantShownToSite`), given only when the job's
 * poster is proven (owner, 2026-12-02); `letter`: its alias letter, so the link opens the page with its card first.
 */
export type AnsweredCompany = { state: CompanyResponseState; introductionOffered: boolean; questionOnPage: boolean;
  name?: string | null; letter?: string | null;
  /**
   * The answer came with the company's deployment offer ("Send my offer"): the site's card for it, which names it, carries
   * the offer and its one press, "Accept this offer", in place of Accept (`offerOfApplicant`, F3). Read only with `name`.
   */
  offer?: boolean };

/** Its card carries the company's offer: only an offer sent with the answer, on a card that names the company. */
const offerOnCard = (answer: Pick<AnsweredCompany, "offer" | "name">) => answer.offer === true && Boolean(nameLine(answer.name));
/** The press for a group of applications: Accept, "Accept this offer", or either when the group holds both. */
function pressFor(group: readonly AnsweredCompany[]): string {
  return pressForOffers(group.filter(offerOnCard).length, group.length);
}

/** The body of the site's email about one company's answer (the `company_answered` email). */
function companyAnsweredBody(url: string, answer: AnsweredCompany): string {
  const { state, introductionOffered, questionOnPage, name } = answer;
  const offered = introductionOffered && INTRODUCIBLE_RESPONSE_STATES.includes(state);
  const who = nameLine(name) || "A deployment company";
  return `${state === "needs_something"
    ? `${who} needs more details about your job. ${questionOnPage
      ? "Read their question and answer it on your job page." : "Your job page has the details."}`
    : `${answered(SITE_RESPONSE_LABELS[state], who)} ${offered ? pressFor([answer]) : "Your job page has the details."}`
  }\n\n${PRIVATE_LINK}\n\nOpen your job:\n${url}`;
}

/** The names of a group of answers, when every one of them may be named; else none. */
const namesOf = (group: readonly AnsweredCompany[]) => group.length && group.every(answer => nameLine(answer.name))
  ? `: ${group.map(answer => nameLine(answer.name)).join(", ")}` : "";

/**
 * The one email for the answers given in the 15 minutes after the site's last answer email (owner-approved 2026-11-30,
 * X-2; `siteAnswerDigest.ts`): one answer reads as its own email, its link opening the page with that company's card
 * first; more say how many companies answered and what, by kind of answer, naming them when every one may be named (a
 * proven poster, owner 2026-12-02), with the link to Applicants.
 */
export function companyAnswersDigestCopy(url: string, answers: readonly AnsweredCompany[]): { subject: string; body: string } {
  if (answers.length === 1) return { subject: companyAnsweredSubject(answers[0].state, answers[0].name),
    body: finePrintLast(companyAnsweredBody(withApplicantFirst(url, answers[0].letter ?? null), answers[0])) };
  const count = (states: readonly CompanyResponseState[]) => answers.filter(answer => states.includes(answer.state));
  const applied = count(["interested"]), asked = count(["needs_something"]), notAFit = count(["declined"]);
  const lines = [
    ...(applied.length ? [`- ${applied.length} applied${namesOf(applied)}.${applied.some(answer => answer.introductionOffered)
      ? ` ${pressFor(applied.filter(answer => answer.introductionOffered))}` : ""}`] : []),
    ...(asked.length ? [`- ${asked.length} asked a question${namesOf(asked)}.${asked.some(answer => answer.questionOnPage)
      ? ` Read ${asked.length === 1 ? "it" : "them"} and answer on your job page.` : ""}`] : []),
    ...(notAFit.length ? [`- ${notAFit.length} said your job is not a fit${namesOf(notAFit)}.`] : []),
    ...(["tested_can_do", "tested_cannot_yet"] as const).flatMap(state => {
      const tested = count([state]);
      return tested.length ? [`- ${tested.length} answered "${SITE_RESPONSE_LABELS[state]}"${namesOf(tested)}.${state === "tested_can_do"
        && tested.some(answer => answer.introductionOffered) ? ` ${pressFor(tested.filter(answer => answer.introductionOffered))}` : ""}`] : [];
    }),
  ];
  return { subject: `${answers.length} more companies answered your job`,
    body: finePrintLast(`Since our last email, ${answers.length} more deployment companies answered your job:\n${lines.join("\n")}\n\n`
      + `${PRIVATE_LINK}\n\nOpen your job:\n${withApplicantFirst(url, null)}`) };
}

// Bare bones (2026-11-11): each notice says one thing in at most three short lines, then one button ("Label:\nURL").
const copy: Record<TaskLifecycleMilestone, { subject: string; body: (url: string, detail: string, context: CopyContext) => string }> = {
  task_received: {
    subject: "Your Blueprint job link",
    // A site outside the approved region saves its job, which is never listed (`captureResidency.ts`): the email says
    // so, in the start form's own words, and nothing of a video (stress test 2026-11-29, J-10).
    body: (url, _detail, context) => { const { outsideApprovedRegion, videoIn: hasVideo, companiesCanSee, described } = context;
      return outsideApprovedRegion
      ? `Your job is saved.\n\n${captureRegionHeldNotice} ${PRIVATE_LINK}\n\nOpen your job:\n${url}`
      // A posted described job's receipt starts with "Your job is posted." (owner, 2026-12-02); a held one keeps its lead.
      : described && !hasVideo ? `${describedPosted(context) ? "" : "Your job link is ready.\n\n"}`
        + `${describedMiddle(described, companiesCanSee)}\n\nOpen your job:\n${url}`
      : `Your job link is ready.\n\n${hasVideo ? videoIn(companiesCanSee) : videoAsked(companiesCanSee)}\n\nOpen your job:\n${url}`; },
  },
  // Only the response label is included. The question and answer stay on the job page. The next step is named only
  // when the job page offers it for this answer: "Introduce us", or the box to answer the company's question.
  // The subject says what the answer is (`companyAnsweredSubject`); this one is only its fallback.
  company_answered: {
    subject: "A deployment company answered",
    body: (url, detail, { introductionOffered, questionOnPage, companyName, offerOnCard: offer }) => {
      const state = (Object.keys(SITE_RESPONSE_LABELS) as CompanyResponseState[]).find(key => SITE_RESPONSE_LABELS[key] === detail);
      return state ? companyAnsweredBody(url, { state, introductionOffered, questionOnPage, name: companyName, offer })
        : `Your job page has the details.\n\n${PRIVATE_LINK}\n\nOpen your job:\n${url}`;
    },
  },
  // The site asked for an introduction (PACKAGE_E E6). Built only by `buildIntroductionMadeSiteNotification`, whose
  // body is the introduced company's details; this entry is its fallback and never names anyone. After an
  // introduction the job page shows the company's details (`projectSiteCompanyActivity`).
  introduction_made_site: {
    subject: "Meet the deployment company",
    body: (url) => `We've given them your details. Their contact details are on your job page.\n\n${PRIVATE_LINK}\n\nOpen your job:\n${url}`,
  },
};

/**
 * Resolve the site's email from the encrypted request and queue one message per request and milestone. Calling this
 * again repairs a missed enqueue while the outbox document id prevents a duplicate.
 */
export async function enqueueTaskLifecycleNotification(params: { requestId: string; milestone: TaskLifecycleMilestone;
  eventId?: string }): Promise<{ enqueued: boolean; reason?: "store_unavailable" | "request_missing" | "contact_missing"
  | "consent_withdrawn" }> {
  if (!db) return { enqueued: false, reason: "store_unavailable" };
  const requestId = params.requestId.trim();
  const snapshot = await db.collection("inboundRequests").doc(requestId).get();
  if (!snapshot.exists) return { enqueued: false, reason: "request_missing" };
  if (!(await taskLifecycleNotificationIsCurrent({ requestId, kind: params.milestone }))) return { enqueued: false, reason: "consent_withdrawn" };
  const to = String(await decryptFieldValue(snapshot.data()?.contact?.email ?? "")).trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) return { enqueued: false, reason: "contact_missing" };
  const videoIn = params.milestone === "task_received" && await jobVideoIsIn(requestId, snapshot.data());
  const companiesCanSee = params.milestone === "task_received" ? await companiesCanSeeJobs() : undefined;
  const described = params.milestone === "task_received" ? await describedJobOf(requestId, snapshot.data()) : null;
  const build = (posterCode: string | null) => buildTaskLifecycleNotification({ ...params, requestId, to,
    captureRegion: snapshot.data()?.request?.capture_region, videoIn, companiesCanSee, described, posterCode });
  // The job's link email carries a 6-digit code (S-2), made only for a row not queued yet, so no code is stored for an
  // email that never goes; never for a job proven by its signed-in account, which needs none.
  const posterCode = params.milestone === "task_received" && isApprovedCaptureRegion(snapshot.data()?.request?.capture_region)
    && !(await import("./describedJob")).posterProvenByAccount(snapshot.data())
    && !(await db.collection(CAPTURE_OUTBOX_COLLECTION).doc(build(null).idempotencyKey).get()).exists
    ? await import("./posterEmailCode").then(({ issuePosterEmailCode }) => issuePosterEmailCode(requestId, to.toLowerCase())) : null;
  return enqueueOutbox(build(posterCode));
}

/**
 * A described job's state for its job link email (owner, 2026-11-29): whether its poster is already proven, and whether
 * its sentence (the brief's, as every company read takes it) is held; else null.
 */
async function describedJobOf(requestId: string, record: Record<string, unknown> | undefined): Promise<DescribedEmailState | null> {
  const { describedJobSentenceHold, describedJobShares, posterProven } = await import("./describedJob");
  if (!describedJobShares(record)) return null;
  const brief = await db?.collection("siteTaskBriefs").doc(requestId).get().then(snapshot => snapshot.data()).catch(() => undefined);
  return { proven: posterProven(record), held: describedJobSentenceHold(typeof brief?.summary === "string" ? brief.summary : null) !== null };
}

/**
 * Whether an approved deployment company may see jobs now (`anyCompanyMaySeeJobs`), a no read again for the email's words;
 * unknown when that cannot be read.
 */
export async function companiesCanSeeJobs(): Promise<CompaniesCanSee> {
  try {
    const { anyCompanyMaySeeJobs } = await import("./jobAutoSend");
    return await anyCompanyMaySeeJobs({ confirmNo: true });
  } catch {
    return undefined;
  }
}

/** Whether the job's video is saved, as every job page reads it. False when that cannot be read: the email then asks. */
async function jobVideoIsIn(requestId: string, record?: Record<string, unknown>): Promise<boolean> {
  try {
    const { savedWalkthrough, siteWalkthroughIdentity } = await import("./siteWalkthrough");
    const known = record ?? (await db?.collection("inboundRequests").doc(requestId).get())?.data();
    return (await savedWalkthrough(siteWalkthroughIdentity(requestId, known)))?.received === true;
  } catch {
    return false;
  }
}

/**
 * The job link email's body as it should read when it goes, or null to send it as queued: once the job's video is
 * saved, the ask for a video becomes "We have your video."; and where the job goes is read again (G-9, owner,
 * 2026-11-30), so "No approved company can see your job yet" is said only while that is still true, and is said once it
 * has become true (`companiesCanSeeJobs`; left as queued when that cannot be read). Only for a row no dispatch has
 * carried yet (no attempt), so a message the provider may already hold under the row's key is never changed.
 */
export async function jobLinkBodyNow(entry: { kind: string; requestId: string; body: string; attempts?: number }): Promise<string | null> {
  if (entry.kind !== "task_received" || (entry.attempts ?? 0) > 0) return null;
  const values: CompaniesCanSee[] = [true, false, undefined];
  const canSeeNow = async (queued: CompaniesCanSee) => { const now = await companiesCanSeeJobs(); return now === undefined ? queued : now; };
  // The words as queued, whichever of the three sharing sentences they carry.
  for (const asked of [videoAsked, videoAskedBefore, videoIn]) {
    const found = values.findIndex(value => entry.body.includes(asked(value)));
    if (found < 0) continue;
    const queued = values[found], now = await canSeeNow(queued);
    const paragraph = asked === videoIn || await jobVideoIsIn(entry.requestId) ? videoIn(now) : asked(now);
    const body = entry.body.replace(asked(queued), paragraph);
    return body === entry.body ? null : body;
  }
  // A described job's email: its line that no approved company can see the job yet, as true when it goes.
  const described = `You can add a video any time. ${PRIVATE_LINK}\n\n`;
  if (!entry.body.includes(described)) return null;
  const said = entry.body.includes(`${described}${DESCRIBED_NONE_YET}`);
  const now = await canSeeNow(said ? false : undefined);
  const body = said && now !== false ? entry.body.replace(`${described}${DESCRIBED_NONE_YET}`, described)
    : !said && now === false ? entry.body.replace(described, `${described}${DESCRIBED_NONE_YET}`) : entry.body;
  return body === entry.body ? null : body;
}

export function buildTaskLifecycleNotification(params: {
  requestId: string;
  milestone: TaskLifecycleMilestone;
  to: string;
  eventId?: string;
  captureUrl?: string;
  /** `company_answered` only: the company's answer; the email states its fixed label, nothing else of the company. */
  companyAnswerState?: CompanyResponseState;
  /** `task_received` only: the job's saved capture region (`request.capture_region`). */
  captureRegion?: unknown;
  /** `task_received` only: the job's video is saved (`savedWalkthrough`), so the email says so and does not ask for one. */
  videoIn?: boolean;
  /** `task_received` only: whether an approved deployment company may see jobs (`companiesCanSeeJobs`); unknown if omitted. */
  companiesCanSee?: CompaniesCanSee;
  /** `task_received` only: a described job (`describedJob.ts`), whether its poster is already proven and its sentence held. */
  described?: DescribedEmailState | null;
  /**
   * `company_answered` only, for "Interested" or "Tested it: can do": the job page offers "Introduce us" beside this
   * answer (an answer that consents to it, `answerConsentsToIntroduction`, from a company not introduced yet).
   */
  introductionOffered?: boolean;
  /** `company_answered` only, for "Need more details": the job page shows the company's question with a box to answer it. */
  questionOnPage?: boolean;
  /**
   * `company_answered` only: the company's name as the site's page shows it with this answer (`applicantShownToSite`),
   * given only when the job's poster is proven (owner, 2026-12-02). Absent, the email says "A deployment company".
   */
  companyName?: string | null;
  /** `company_answered` only: the company's alias letter on the job, so the link opens the page with its card first. */
  companyLetter?: string | null;
  /** `company_answered` only: the answer came with the company's deployment offer (`AnsweredCompany.offer`). */
  companyOffer?: boolean;
  /**
   * `task_received` only: the 6-digit code this email carries (S-2, `posterEmailCode.ts`), whose hash the job holds. Said
   * once, first, with the link (`withPosterCodeFirst`); never for a site outside the approved region (its job is never
   * listed).
   */
  posterCode?: string | null;
}): Parameters<typeof enqueueOutbox>[0] {
  const requestId = params.requestId.trim();
  if (params.milestone === "company_answered" && !isCompanyResponseState(params.companyAnswerState)) {
    throw new Error("company_answer_state_invalid");
  }
  const message = copy[params.milestone];
  const base = params.captureUrl ?? captureUploadUrlFor(requestId, "owner", { via: "email" });
  const url = params.milestone === "company_answered" ? withApplicantFirst(base, params.companyLetter ?? null) : base;
  const context: CopyContext = {
    // Only a known region that is not approved: a missing or unreadable one keeps the usual words.
    outsideApprovedRegion: isCaptureRegion(params.captureRegion) && !isApprovedCaptureRegion(params.captureRegion),
    introductionOffered: params.introductionOffered === true
      && INTRODUCIBLE_RESPONSE_STATES.includes(params.companyAnswerState as CompanyResponseState),
    questionOnPage: params.questionOnPage === true,
    videoIn: params.videoIn === true,
    companiesCanSee: params.companiesCanSee,
    described: params.described ?? null,
    companyName: params.milestone === "company_answered" ? nameLine(params.companyName) || null : null,
    offerOnCard: params.milestone === "company_answered" && params.companyOffer === true,
  };
  const eventId = params.eventId?.trim().replace(/[^A-Za-z0-9._-]/g, "_").slice(0, 120);
  const detail = params.milestone === "company_answered" ? SITE_RESPONSE_LABELS[params.companyAnswerState!]
    : "";
  return {
    idempotencyKey: `${requestId}:${params.milestone}${eventId ? `:${eventId}` : ""}`,
    requestId,
    kind: params.milestone,
    to: params.to,
    subject: params.milestone === "task_received" && eventId?.startsWith("again-") && params.posterCode ? CODE_AGAIN_SUBJECT
      : params.milestone === "task_received" && describedPosted(context) ? DESCRIBED_POSTED_SUBJECT
      : params.milestone === "company_answered" ? companyAnsweredSubject(params.companyAnswerState!, context.companyName) : message.subject,
    body: finePrintLast(withPosterCodeFirst(message.body(url, detail, context), url,
      params.milestone === "task_received" && !context.outsideApprovedRegion ? params.posterCode : null)),
    replyTo: "hello@tryblueprint.io",
  };
}

/**
 * The job link email with its code (S-2): the code and the link first, as one line and the link under it (owner,
 * 2026-11-30; friction audits S2-2, X2-9: they came last, after about 110 words), then the rest as without a code, with
 * neither said again. The body as it was without a code.
 */
export function withPosterCodeFirst(body: string, url: string, code: string | null | undefined): string {
  const link = `\n\nOpen your job:\n${url}`;
  if (!code || !/^\d{6}$/.test(code) || !body.endsWith(link)) return body;
  return `${proofCodeFirstLine(code)}\n\n${url}\n\n${body.slice(0, -link.length)}`;
}

/** One line of a company's details for an email: no line breaks, bounded. */
function detailLine(value: unknown, max = 200): string {
  return typeof value === "string" ? value.replace(/[\r\n\t]+/g, " ").replace(/\s{2,}/g, " ").trim().slice(0, max) : "";
}

/** The `introduction_made_site` email's subject and body (PACKAGE_E E6): the introduced company's own details, nothing else. */
export function introductionMadeSiteCopy(company: { name: string; contactName?: string | null; email: string; website?: string | null;
  /** The company's booking link (`acceptedBookingUrl`), when its offer has one: one more line. */
  bookingUrl?: string | null },
  url: string, answerLabel?: string | null,
  /** How the introduction was made (`IntroductionPath`); absent, the site accepted the company's application. */
  path: IntroductionPath = "accepted"): { subject: string; body: string } {
  const name = detailLine(company.name, 120) || "the deployment company";
  // The company's own stored answer, in its fixed label (review M2); with none, no answer is claimed.
  const label = detailLine(answerLabel, 60);
  const lines = [
    // What happened, once: the site asked first, the company sent first, or the site accepted an application.
    path === "asked" ? `You asked ${name} for their deployment offer, and they confirmed.`
      : path === "auto" ? `You asked ${name} for their deployment offer, and they had already agreed to meet when a site asks.`
      : path === "sent" ? `${name} sent you their deployment offer, and you accepted it.`
      : label === SITE_RESPONSE_LABELS.interested ? `${name} applied to your job, and you accepted them.`
      : label ? `${name} answered "${label}" about your job, and you accepted them.` : `You accepted ${name}.`,
    "",
    ...(detailLine(company.contactName) ? [`Contact: ${detailLine(company.contactName)}`] : []),
    `Email: ${detailLine(company.email)}`,
    ...(detailLine(company.website) ? [`Website: ${detailLine(company.website)}`] : []),
    ...(detailLine(company.bookingUrl, 300) ? [`${bookCallLabel(name)}: ${detailLine(company.bookingUrl, 300)}`] : []),
    "",
    // A reply to this email goes to the company (`outboxSendIdentity`, `captureOutbox.ts`); the email also names its address.
    "We've given them your details. Write to them at the email above.",
    "",
    PRIVATE_LINK,
    "",
    `Open your job:\n${url}`,
  ];
  return { subject: `Meet ${name}`, body: lines.join("\n") };
}

/**
 * The site's email when it asked for an introduction (PACKAGE_E E6), for `requestIntroduction` to queue inside its
 * transaction. One per company and job; read again at dispatch (`taskLifecycleNotificationAuthority.ts`): sent only
 * while the job is visible to companies and the introduction is on record.
 */
export function buildIntroductionMadeSiteNotification(params: { requestId: string; to: string; companyId: string;
  company: { name: string; contactName?: string | null; email: string; website?: string | null }; captureUrl?: string;
  answerLabel?: string | null; path?: IntroductionPath }): Parameters<typeof enqueueOutbox>[0] {
  const requestId = params.requestId.trim();
  const companyId = params.companyId.trim().replace(/[^A-Za-z0-9._-]/g, "_").slice(0, 120);
  if (!companyId) throw new Error("introduction_company_invalid");
  const url = params.captureUrl ?? captureUploadUrlFor(requestId, "owner", { via: "email" });
  const { subject, body } = introductionMadeSiteCopy(params.company, url, params.answerLabel, params.path);
  const companyEmail = detailLine(params.company.email);
  return { idempotencyKey: `${requestId}:introduction_made_site:${companyId}`, requestId, kind: "introduction_made_site",
    to: params.to, subject, body,
    // Recorded on the row; dispatch sends an introduction email with this Reply-To (`outboxSendIdentity`), and the email
    // also says to write to the address it gives.
    replyTo: /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(companyEmail) ? companyEmail : "hello@tryblueprint.io" };
}
