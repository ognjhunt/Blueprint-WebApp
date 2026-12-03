/**
 * The wait on a company's application (owner-approved 2026-11-30, finding X-6): an application, or any company answer that
 * waits on the site's press (a sent offer is an application too), that the site has not acted on three days after it was
 * given gets one reminder email to the site, naming how many companies are waiting and linking to the job page. When the
 * job's poster is proven it names them too (owner, 2026-12-02: the name each company agreed the site sees with its answer,
 * `applicantShownToSite`), and a reminder about one company opens the page with its card first. Nothing is held or
 * closed: the site can still accept, and the company can still change its answer.
 *
 * A wait is recorded where the answer first becomes an application (`companyAnswer.ts`, in the answer's transaction), in
 * `siteApplicationWaits/{jobId}__{companyId}` (`{ schemaVersion: 1, jobId, companyId, sinceIso, remindAtIso, state }`), so
 * the sweep reads open waits rather than every job's answers. When one of a job's waits is due, the one reminder covers
 * every company still waiting on the site's press on that job, and closes each of their waits: one reminder per job per
 * waiting set (its outbox id is a digest of that set), never a second for the same set.
 *
 * Nothing is sent, and the waits close, when the job is withdrawn, deleted, held or no longer in front of companies, or is
 * an internal test job; an application stops waiting once the site has acted on the job after it was given (it accepted a
 * company, asked for or accepted a deployment offer, or answered a question), was introduced, or the company changed its
 * answer or lost its approval. The outbox reads it all again before it sends (`applicationReminderIsCurrent`).
 */
import { createHash } from "node:crypto";
import { dbAdmin as db } from "../../client/src/lib/firebaseAdmin";
import { logger } from "../logger";
import type { OutboxEntry } from "./captureOutbox";
import { SITE_PRIVATE_LINK_LINE } from "./emailLayout";
import { pressForOffers } from "./siteAcceptPress";
import { isInternalTestJob } from "./internalTestJob";
import { RETRYABLE_CANCEL_REASONS } from "./jobIntroductionGate";
import { loadCompanyJobAccess } from "./teamJobAccess";

export const SITE_APPLICATION_WAITS = "siteApplicationWaits";
export const SITE_APPLICATION_REMINDER_KIND = "site_application_reminder";
/** How long an application waits on the site's press before the one reminder (owner-approved 2026-11-30, X-6). */
export const APPLICATION_REMINDER_AFTER_MS = 3 * 24 * 60 * 60 * 1000;
const JOBS = "inboundRequests";
const RESPONSES = "robotTeamInterest";
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PAGE_SIZE = 200;
const MAX_PAGES = 10;
const PER_PASS = 10;
/** Far above the companies one job is ever sent to; one bounded read of each of the job's records. */
const READ_LIMIT = 1000;
type Tx = FirebaseFirestore.Transaction;
type Data = Record<string, any>;

/**
 * The reminder's words: how many companies wait, never their words, and the private link. `names`: the waiting companies'
 * names, given only when the job's poster is proven and every one of them may be named; else none is.
 */
export function applicationReminderCopy(url: string, count: number, names: readonly string[] = [],
  /** How many of the named companies' cards carry the offer they sent, whose press is "Accept this offer" (M-02). */
  offersSent = 0): { subject: string; body: string } {
  const many = count > 1;
  const named = names.length === count ? names.map(name => name.replace(/[\r\n\t]+/g, " ").replace(/\s{2,}/g, " ").trim().slice(0, 120))
    .filter(Boolean) : [];
  const all = named.length === count && count > 0;
  // A card that names its company and carries its sent offer is pressed with "Accept this offer"; any other with Accept.
  const press = pressForOffers(all ? offersSent : 0, count);
  if (all && !many) return { subject: `${named[0]} is waiting to hear from you`,
    body: `${named[0]} applied to your job and is waiting to hear from you. ${press}`
      + `\n\n${SITE_PRIVATE_LINK_LINE}\n\nOpen your job:\n${url}` };
  return { subject: many ? `${count} deployment companies are waiting to hear from you` : "A deployment company is waiting to hear from you",
    body: `${many ? `${count} deployment companies applied to your job and are waiting` : "A deployment company applied to your job and is waiting"} `
      + `to hear from you${all ? `: ${named.join(", ")}` : ""}. ${press}`
      + `\n\n${SITE_PRIVATE_LINK_LINE}\n\nOpen your job:\n${url}` };
}

/**
 * The waiting companies' names as the site's page shows them (`applicantShownToSite`), in the order given, and the one
 * company's alias letter, for a job whose poster is proven (owner, 2026-12-02); no names for any other job. Reads only.
 */
async function waitingNames(tx: Tx, jobId: string, record: Data, companyIds: readonly string[]): Promise<{ names: string[];
  letter: string | null; offersSent: number }> {
  const [{ posterProven }, { applicantShownToSite, storedAliases }, { ROBOT_TEAM_ACCESS_COLLECTION }, { PILOT_REQUESTS_COLLECTION, pilotRequestStateOf }] =
    await Promise.all([import("./describedJob"), import("./jobCompanies"), import("./robotTeamEarlyAccess"), import("./pilotOffers")]);
  const letter = companyIds.length === 1 ? storedAliases(record)[companyIds[0]] ?? null : null;
  if (!posterProven(record)) return { names: [], letter, offersSent: 0 };
  const jobRef = db!.collection(JOBS).doc(jobId);
  const names: string[] = [];
  let offersSent = 0;
  for (const companyId of companyIds) {
    const answer = (await tx.get(jobRef.collection(RESPONSES).doc(companyId))).data();
    const company = (await tx.get(db!.collection(ROBOT_TEAM_ACCESS_COLLECTION).doc(companyId))).data();
    const shown = applicantShownToSite(answer, company);
    if (!shown) return { names: [], letter, offersSent: 0 };
    names.push(shown.name);
    // The offer it sent stands and waits on the site (`pilotRequestStateOf`): its card's press is "Accept this offer".
    const request = (await tx.get(jobRef.collection(PILOT_REQUESTS_COLLECTION).doc(companyId))).data();
    if (request?.origin === "company" && pilotRequestStateOf(request, answer) === "offered") offersSent += 1;
  }
  return { names, letter, offersSent };
}

/** The wait for an answer that has just become an application: written in the answer's transaction, after its reads. */
export function recordApplicationWait(tx: Tx, input: { jobId: string; companyId: string; sinceIso: string }) {
  if (!db) return;
  const sinceMs = Date.parse(input.sinceIso);
  if (!Number.isFinite(sinceMs)) return;
  tx.set(db.collection(SITE_APPLICATION_WAITS).doc(`${input.jobId}__${input.companyId}`), { schemaVersion: 1, jobId: input.jobId,
    companyId: input.companyId, sinceIso: input.sinceIso, remindAtIso: new Date(sinceMs + APPLICATION_REMINDER_AFTER_MS).toISOString(),
    state: "open" });
}

/** The reminder's outbox id: the job and a digest of the waiting set (each company and when its application was given). */
export function applicationReminderKey(jobId: string, members: ReadonlyArray<{ companyId: string; sinceIso: string }>): string {
  const set = members.map(member => `${member.companyId}@${member.sinceIso}`).sort().join("\n");
  return `${jobId}:${SITE_APPLICATION_REMINDER_KIND}:${createHash("sha256").update(set).digest("hex").slice(0, 32)}`;
}

/**
 * The company's application still waits on the site's press, as the site's page offers Accept for it (`canIntroduce`):
 * an answer that consents to an introduction, no introduction on record (or one cancelled for a reason it may be made
 * again after), and a company that may still act on the job. Reads only.
 */
async function applicationWaits(tx: Tx, jobId: string, record: Data, companyId: string): Promise<boolean> {
  const store = db!;
  const jobRef = store.collection(JOBS).doc(jobId);
  const [{ answerConsentsToIntroduction }, { companyMayActOnJob }, { ROBOT_TEAM_ACCESS_COLLECTION }] = await Promise.all([
    import("./jobCompanies"), import("./companyTerms"), import("./robotTeamEarlyAccess")]);
  const answer = (await tx.get(jobRef.collection(RESPONSES).doc(companyId))).data();
  if (!answerConsentsToIntroduction(answer)) return false;
  const intro = (await tx.get(jobRef.collection("introductions").doc(companyId))).data();
  if (intro && !(typeof intro.cancelledAtIso === "string" && RETRYABLE_CANCEL_REASONS.has(String(intro.cancelReason)))) return false;
  const company = (await tx.get(store.collection(ROBOT_TEAM_ACCESS_COLLECTION).doc(companyId))).data();
  return companyMayActOnJob(record, companyId, company as never);
}

/**
 * The latest time the site pressed something on this job's page that answers a company: Accept (an introduction it made,
 * or a company's sent offer it accepted), Request this deployment, or its reply to a question. Null when it never has.
 */
async function siteLastActedIso(tx: Tx, jobId: string): Promise<string | null> {
  const jobRef = db!.collection(JOBS).doc(jobId);
  const [introductions, requests, replies] = [await tx.get(jobRef.collection("introductions").limit(READ_LIMIT)),
    await tx.get(jobRef.collection("pilotRequests").limit(READ_LIMIT)), await tx.get(jobRef.collection(RESPONSES).limit(READ_LIMIT))];
  const times: string[] = [];
  for (const doc of introductions.docs) {
    const intro = doc.data() ?? {};
    // Made by the site's own press: Accept under Applicants, or Accept this offer. Asked-for offers count by the request.
    if ((intro.path === undefined || intro.path === "sent") && typeof intro.requestedAtIso === "string") times.push(intro.requestedAtIso);
  }
  for (const doc of requests.docs) if (typeof doc.data()?.requestedAtIso === "string") times.push(doc.data()!.requestedAtIso);
  for (const doc of replies.docs) {
    const answered = doc.data()?.siteClarification?.answeredAtIso;
    if (typeof answered === "string") times.push(answered);
  }
  return times.sort().pop() ?? null;
}

/** Whether the job takes the reminder at all: on record, in front of companies, not withdrawn and not an internal test job. */
async function jobTakesReminder(tx: Tx, jobId: string): Promise<Data | null> {
  const { record, access } = await loadCompanyJobAccess(jobId, undefined, tx);
  if (!record || !access.listed || isInternalTestJob(record)) return null;
  const { projectWebsiteCaptureRights } = await import("./websiteCaptureRights");
  return projectWebsiteCaptureRights(record).consent_revoked || record.capture_withdrawal ? null : record;
}

/**
 * The ops monitor's pass (`betaOpsMonitor.ts`): every job with an open wait whose date has come, at most ten jobs a pass,
 * the earliest first. Returns how many reminders were queued.
 */
export async function remindWaitingApplications(nowMs = Date.now()): Promise<number> {
  if (!db) return 0;
  const store = db;
  const due = new Map<string, string>();
  let after: string | null = null;
  for (let page = 0; page < MAX_PAGES; page += 1) {
    let query = store.collection(SITE_APPLICATION_WAITS).where("state", "==", "open").orderBy("__name__").limit(PAGE_SIZE);
    if (after) query = query.startAfter(after);
    const { docs } = await query.get();
    for (const doc of docs) {
      const wait = doc.data();
      if (typeof wait.jobId !== "string" || typeof wait.remindAtIso !== "string" || Date.parse(wait.remindAtIso) > nowMs) continue;
      if (!due.has(wait.jobId) || wait.remindAtIso < due.get(wait.jobId)!) due.set(wait.jobId, wait.remindAtIso);
    }
    if (docs.length < PAGE_SIZE) break;
    after = docs[docs.length - 1].id;
  }
  // Read at call time: the outbox imports this module for its dispatch check.
  const { buildOutboxEntry, CAPTURE_OUTBOX_COLLECTION } = await import("./captureOutbox");
  const { captureUploadUrlFor } = await import("./captureUploadToken");
  const { SITE_RESPONSES_SECTION, toSection, withApplicantFirst } = await import("../../client/src/lib/jobPageSections");
  const { decryptFieldValue } = await import("./field-encryption");
  let queued = 0;
  for (const [jobId] of [...due].sort((a, b) => a[1].localeCompare(b[1])).slice(0, PER_PASS)) {
    try {
      const sent = await store.runTransaction(async (tx): Promise<boolean> => {
        const atIso = new Date(nowMs).toISOString();
        const waits = (await tx.get(store.collection(SITE_APPLICATION_WAITS).where("jobId", "==", jobId))).docs
          .filter(doc => doc.data()?.state === "open");
        if (!waits.length) return false;
        const record = await jobTakesReminder(tx, jobId);
        const lastActed = record ? await siteLastActedIso(tx, jobId) : null;
        const members: Array<{ ref: FirebaseFirestore.DocumentReference; companyId: string; sinceIso: string; due: boolean }> = [];
        const ended: FirebaseFirestore.DocumentReference[] = [];
        for (const doc of waits) {
          const wait = doc.data() ?? {};
          const sinceIso = String(wait.sinceIso ?? "");
          const waiting = record !== null && typeof wait.companyId === "string" && !(lastActed && lastActed >= sinceIso)
            && await applicationWaits(tx, jobId, record, wait.companyId);
          if (waiting) members.push({ ref: doc.ref, companyId: wait.companyId, sinceIso,
            due: Date.parse(String(wait.remindAtIso ?? "")) <= nowMs });
          else ended.push(doc.ref);
        }
        const remind = members.some(member => member.due);
        const key = applicationReminderKey(jobId, members);
        const outboxRef = store.collection(CAPTURE_OUTBOX_COLLECTION).doc(key);
        const already = remind ? (await tx.get(outboxRef)).exists : true;
        const to = remind && !already ? String(await decryptFieldValue(record!.contact?.email ?? "")).trim() : "";
        const shown = remind && !already ? await waitingNames(tx, jobId, record!, members.map(member => member.companyId))
          : { names: [], letter: null, offersSent: 0 };
        // Every read is above; the writes follow.
        for (const ref of ended) tx.set(ref, { state: "closed", closedAtIso: atIso }, { merge: true });
        if (!remind) return false;
        const queue = !already && EMAIL.test(to);
        if (queue) {
          const { subject, body } = applicationReminderCopy(withApplicantFirst(toSection(captureUploadUrlFor(jobId, "owner", { via: "email" }),
            SITE_RESPONSES_SECTION), shown.letter), members.length, shown.names, shown.offersSent);
          tx.create(outboxRef, buildOutboxEntry({ idempotencyKey: key, requestId: jobId, kind: SITE_APPLICATION_REMINDER_KIND, to, subject, body }));
        } else if (!already) {
          logger.warn({ requestId: jobId }, "The site has no usable email; its application reminder is not queued");
        }
        for (const member of members) tx.set(member.ref, { state: "reminded", reminderKey: key, remindedAtIso: atIso }, { merge: true });
        return queue;
      });
      if (sent) queued += 1;
    } catch (error) {
      logger.warn({ error, requestId: jobId }, "Could not remind the site about the companies waiting on its answer");
    }
  }
  return queued;
}

/**
 * At dispatch: an application reminder is still true only while the job takes it and every company it counts still waits
 * on the site's press, with no press of the site's on the job since any of them applied. Every other kind passes.
 */
export async function applicationReminderIsCurrent(entry: Pick<OutboxEntry, "kind" | "requestId" | "idempotencyKey">,
  tx: Tx): Promise<boolean> {
  if (entry.kind !== SITE_APPLICATION_REMINDER_KIND) return true;
  if (!db || !entry.requestId || !entry.idempotencyKey.startsWith(`${entry.requestId}:${SITE_APPLICATION_REMINDER_KIND}:`)) return false;
  const record = await jobTakesReminder(tx, entry.requestId);
  if (!record) return false;
  const members = (await tx.get(db.collection(SITE_APPLICATION_WAITS).where("reminderKey", "==", entry.idempotencyKey))).docs
    .map(doc => doc.data() ?? {}).filter(wait => wait.jobId === entry.requestId && typeof wait.companyId === "string");
  if (!members.length || applicationReminderKey(entry.requestId, members as never) !== entry.idempotencyKey) return false;
  const lastActed = await siteLastActedIso(tx, entry.requestId);
  for (const wait of members) {
    if (lastActed && lastActed >= String(wait.sinceIso ?? "")) return false;
    if (!await applicationWaits(tx, entry.requestId, record, wait.companyId)) return false;
  }
  return true;
}
