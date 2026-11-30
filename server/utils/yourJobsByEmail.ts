/**
 * "Email me links to my jobs" on the sign-in page (stress test S-3, owner-approved 2026-11-30). A site that lost both its
 * tab and its emails had no way back but to write to a person. Now it types its email, and Blueprint sends that address
 * the existing "Your jobs" email (`posterJobsToken.ts`: one line and the sealed link to the list of the address's jobs,
 * each with its own fresh private link), only to that address, never to the asker's browser.
 *
 * The asker is answered first, the same words whatever happens (`LOST_JOB_LINK_ANSWER`), so the page tells nobody whether
 * an address has jobs; the work below runs after the answer. It is bounded by a network's asks an hour (durable, keyed by
 * a keyed hash of the network address, never stored in the clear) and by the three emails an hour one address may get from
 * any job page (`siteLinkEmailLimit.ts`). A job counts only as the list shows it (`posterOwnsJob`: the address's keyed
 * hash, a site's job, not withdrawn, not an internal test job). Nothing logs the address or whether it has jobs.
 */
import { dbAdmin as db } from "../../client/src/lib/firebaseAdmin";
import { checkEmail } from "../../client/src/lib/emailAddress";
import { logger } from "../logger";
import { consumeDailyCaps } from "./durableDailyCaps";
import { posterJobsUrlFor, YOUR_JOBS_EMAIL_LINE, YOUR_JOBS_EMAIL_SUBJECT } from "./posterJobsToken";
import { posterOwnsJob } from "./posterJobsList";
import { takeSiteLinkEmail } from "./siteLinkEmailLimit";
import { POSTER_EMAIL_KEY_FIELD, posterEmailKey } from "./sitePoster";
import { CUSTOMER_JOB_EMAIL_IDENTITY } from "./emailLayout";

/** Asks one network may make an hour, whatever address each carries. */
export const YOUR_JOBS_ASKS_PER_NETWORK_PER_HOUR = 5;
/** Jobs read for one address to find one the list would show. */
const READ_LIMIT = 20;

const inFlight = new Set<Promise<void>>();
/** Tests only: wait for the asks answered so far to finish their work. */
export async function settleYourJobsAsksForTests(): Promise<void> { await Promise.all([...inFlight]); }

/** After the asker was answered: email the address its "Your jobs" link, when it has jobs and its limits allow. */
export function emailYourJobsSoon(input: { email: unknown; network: string }, now: () => Date = () => new Date()): void {
  const work = emailYourJobs(input, now).catch(() => {
    logger.warn({ event: "your_jobs_by_email_failed" }, "A lost-link ask by email could not be completed");
  });
  inFlight.add(work);
  void work.finally(() => inFlight.delete(work));
}

const createdMs = (record: Record<string, any>) => {
  const created = record.createdAt;
  const ms = typeof created?.toMillis === "function" ? created.toMillis() : Date.parse(String(created ?? ""));
  return Number.isFinite(ms) ? ms : 0;
};

async function emailYourJobs(input: { email: unknown; network: string }, now: () => Date): Promise<void> {
  if (!db) return;
  const at = now();
  // The network's cap counts every ask, whatever address it carries.
  const byNetwork = await consumeDailyCaps({ scope: "your_jobs_by_email_network", failClosed: true,
    caps: [{ name: `your_jobs_by_email_network_h${String(at.getUTCHours()).padStart(2, "0")}`,
      limit: YOUR_JOBS_ASKS_PER_NETWORK_PER_HOUR, subject: input.network || "unknown" }] }, { now });
  if (!byNetwork.allowed) return;
  const checked = checkEmail(typeof input.email === "string" ? input.email : "");
  const key = checked.ok ? posterEmailKey(checked.email) : null;
  if (!checked.ok || !key) return;
  const snapshot = await db.collection("inboundRequests").where(POSTER_EMAIL_KEY_FIELD, "==", key).limit(READ_LIMIT).get();
  const jobs = snapshot.docs.map(doc => ({ id: doc.id, record: doc.data() as Record<string, any> }))
    .filter(job => posterOwnsJob(job.record, key))
    .sort((a, b) => createdMs(b.record) - createdMs(a.record) || a.id.localeCompare(b.id));
  const newest = jobs[0];
  if (!newest) return;
  const giveBack = await takeSiteLinkEmail(checked.email);
  if (!giveBack) return;
  const { deliverOutbox, enqueueOutbox } = await import("./captureOutbox");
  // The key the job page's "Your jobs" press uses for this job: an ask here and a press there in the same twenty minutes
  // are one email.
  const slot = `${at.toISOString().slice(0, 13)}-${Math.floor(at.getUTCMinutes() / 20)}`;
  const { enqueued } = await enqueueOutbox({
    idempotencyKey: `${newest.id}:your_jobs:${slot}`,
    requestId: newest.id,
    kind: "your_jobs",
    to: checked.email,
    subject: YOUR_JOBS_EMAIL_SUBJECT,
    body: [YOUR_JOBS_EMAIL_LINE, `Open all your jobs:\n${posterJobsUrlFor(key)}`].join("\n\n"),
    replyTo: CUSTOMER_JOB_EMAIL_IDENTITY.replyTo,
  });
  if (!enqueued) { await giveBack(); return; }
  void deliverOutbox({ limit: 5 }).catch(() => undefined);
}
