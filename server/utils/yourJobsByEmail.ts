/**
 * The "Your jobs" email for an address typed on the sign-in page (stress test S-3, owner-approved 2026-11-30). A site that
 * lost both its tab and its emails had no way back but to write to a person. Now it types its email in the page's one box,
 * "Email me a link" (`emailMeALink.ts`; S2-4 and X2-5, owner-approved 2026-11-30), and Fullshift sends that address the
 * existing "Your jobs" email (`posterJobsToken.ts`: one line and the sealed link to the list of the address's jobs, each
 * with its own fresh private link), only to that address, never to the asker's browser.
 *
 * A fleet request uses the same private link and limits even before the first job.
 * The asker is answered first, the same words whatever happens (`EMAIL_ME_A_LINK_ANSWER`), so the page tells nobody whether
 * an address has jobs; the work below runs after the answer. It is bounded by a network's asks an hour (durable, keyed by
 * a keyed hash of the network address, never stored in the clear) and by the three emails an hour one address may get from
 * any job page (`siteLinkEmailLimit.ts`). A job counts only as the list shows it (`posterOwnsJob`: the address's keyed
 * hash, a site's job, not withdrawn, not an internal test job). Nothing logs the address or whether it has jobs.
 */
import { trackBackgroundWork } from "./gracefulShutdown";
import { dbAdmin as db } from "../../client/src/lib/firebaseAdmin";
import { checkEmail } from "../../client/src/lib/emailAddress";
import { logger } from "../logger";
import { consumeDailyCaps } from "./durableDailyCaps";
import { posterJobsUrlFor, YOUR_JOBS_EMAIL_LINE, YOUR_JOBS_EMAIL_SUBJECT } from "./posterJobsToken";
import { takeSiteLinkEmail } from "./siteLinkEmailLimit";
import { posterEmailKey } from "./sitePoster";
import { CUSTOMER_JOB_EMAIL_IDENTITY } from "./emailLayout";

/** Asks one network may make an hour, whatever address each carries. */
export const YOUR_JOBS_ASKS_PER_NETWORK_PER_HOUR = 5;

const inFlight = new Set<Promise<void>>();
/** Tests only: wait for the asks answered so far to finish their work. */
export async function settleYourJobsAsksForTests(): Promise<void> { await Promise.all([...inFlight]); }

/** After the asker was answered: email the address its "Your jobs" link, when it has jobs and its limits allow. */
export function emailYourJobsSoon(input: { email: unknown; network: string; fleet?: boolean }, now: () => Date = () => new Date()): void {
  const work = emailYourJobs(input, now).catch(() => {
    logger.warn({ event: "your_jobs_by_email_failed" }, "A lost-link ask by email could not be completed");
  });
  inFlight.add(work);
  void work.finally(() => inFlight.delete(work));
}

async function emailYourJobs(input: { email: unknown; network: string; fleet?: boolean }, now: () => Date): Promise<void> {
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
  // Every record of the address, paged, before withdrawn ones are left out (review of #1484: a limit of 20 taken first let
  // withdrawn jobs hide a live one).
  const { posterOwnedJobs } = await import("./posterJobsList");
  const requestId = input.fleet ? `fleet-${key}` : (await posterOwnedJobs(key))[0]?.id;
  if (!requestId) return;
  const giveBack = await takeSiteLinkEmail(checked.email);
  if (!giveBack) return;
  const { deliverOutboxRow, enqueueOutbox } = await import("./captureOutbox");
  // The key the job page's "Your jobs" press uses for this job: an ask here and a press there in the same twenty minutes
  // are one email.
  const slot = `${at.toISOString().slice(0, 13)}-${Math.floor(at.getUTCMinutes() / 20)}`;
  const rowKey = `${requestId}:your_jobs:${slot}`;
  const { enqueued } = await enqueueOutbox({
    idempotencyKey: rowKey,
    requestId,
    kind: "your_jobs",
    to: checked.email,
    subject: input.fleet ? "Your fleet on Fullshift" : YOUR_JOBS_EMAIL_SUBJECT,
    body: input.fleet
      ? `This private link opens your fleet and any jobs at this email address for 30 days. Please don’t forward it.\n\nOpen your fleet:\n${posterJobsUrlFor(key)}?fleet=1`
      : [YOUR_JOBS_EMAIL_LINE, `Open all your jobs:\n${posterJobsUrlFor(key)}`].join("\n\n"),
    replyTo: CUSTOMER_JOB_EMAIL_IDENTITY.replyTo,
  });
  if (!enqueued) { await giveBack(); return; }
  void trackBackgroundWork(deliverOutboxRow(rowKey)).catch(() => undefined);
}
