/**
 * The website met a code from the Pipeline it does not know (review, 2026-11-12). Recorded where a value is INGESTED
 * or first adopted, never on a read: the first time per job, slot and code, a durable marker is claimed and the ops
 * alert (`sendRateLimitedOpsAlert`) is sent; if Slack does not take it, a later ingest that meets the code sends it again. The read or ingest that met it carries on: the site sees that
 * slot's general sentence and the job keeps its real state.
 */
import { createHash } from "node:crypto";
import { dbAdmin as db } from "../../client/src/lib/firebaseAdmin";
import { logger } from "../logger";
import { claimOpsAlert, opsAlertSendKey } from "./opsAlertClaim";
import { sendRateLimitedOpsAlert } from "./opsProcessAlerts";

export const UNKNOWN_PIPELINE_CODES_COLLECTION = "pipelineUnknownCodes";
/** At most this many unknown codes are alerted per ingest; the rest are counted in one summary line. */
export const UNKNOWN_CODE_ALERTS_PER_INGEST = 5;

const markerRef = (requestId: string, slot: string, code: string) => db!.collection(UNKNOWN_PIPELINE_CODES_COLLECTION)
  .doc(createHash("sha256").update(`${requestId}\u0000${slot}\u0000${code}`).digest("hex").slice(0, 40));
/**
 * Claim the job's marker for this slot and code: which send this is, when an alert is owed (the first time the job met
 * it, or Slack has not taken it yet), else 0.
 */
async function markUnknownPipelineCode(requestId: string, slot: string, code: string): Promise<number> {
  try {
    if (!db) return 0;
    const send = await claimOpsAlert(db, markerRef(requestId, slot, code), { request_id: requestId, slot, code }, Date.now());
    if (send === 1) await markerRef(requestId, slot, code).set({ first_seen_at_iso: new Date().toISOString() }, { merge: true });
    return Math.max(0, send);
  } catch { return 0; }
}
async function markDelivered(requestId: string, found: Array<[slot: string, code: string]>): Promise<void> {
  await Promise.all(found.map(([slot, code]) => Promise.resolve()
    .then(() => markerRef(requestId, slot, code).set({ delivered_at_iso: new Date().toISOString() }, { merge: true }))
    .catch(() => undefined)));
}
const alertKey = (requestId: string, what: string) => `pipeline_code_unknown:${requestId}:${what}`;
/** Whether Slack took it. */
async function alert(key: string, message: string): Promise<boolean> {
  const result = await Promise.resolve().then(() => sendRateLimitedOpsAlert(key, message)).catch(() => undefined);
  return result?.sent === true;
}

/**
 * One unknown code for one job. Call it after the record that carried the code is committed. The alert is keyed by
 * job, slot and code, so every job that meets a code gets its own (review, 2026-11-12).
 */
export async function noteUnknownPipelineCode(requestId: string, slot: string, code: string): Promise<boolean> {
  const send = await markUnknownPipelineCode(requestId, slot, code);
  if (!send) return false;
  const message = `The website met a Pipeline code it does not know: ${slot} = ${code} (job ${requestId}). The site sees a general sentence for it.`;
  logger.error({ requestId, slot, code, alert: "pipeline_code_unknown" }, message);
  if (await alert(opsAlertSendKey(alertKey(requestId, `${slot}:${code}`), send), message)) await markDelivered(requestId, [[slot, code]]);
  return true;
}

/**
 * The unknown codes one ingest met, one at a time, after its record is committed. Only codes this job still owes an
 * alert for count: up to `UNKNOWN_CODE_ALERTS_PER_INGEST` each get an alert, and every further new one is named in
 * one summary alert with the count. Codes already marked are skipped.
 */
export async function noteUnknownPipelineCodes(requestId: string, found: Array<[slot: string, code: string]>): Promise<void> {
  const distinct = [...new Map(found.map(entry => [`${entry[0]}\u0000${entry[1]}`, entry])).values()];
  let alerted = 0;
  const rest: string[] = [], restFound: Array<[string, string]> = [];
  let restSend = 1;
  for (const [slot, code] of distinct) {
    const send = await markUnknownPipelineCode(requestId, slot, code);
    if (!send) continue;
    if (alerted < UNKNOWN_CODE_ALERTS_PER_INGEST) {
      alerted++;
      const message = `The website met a Pipeline code it does not know: ${slot} = ${code} (job ${requestId}). The site sees a general sentence for it.`;
      logger.error({ requestId, slot, code, alert: "pipeline_code_unknown" }, message);
      if (await alert(opsAlertSendKey(alertKey(requestId, `${slot}:${code}`), send), message)) await markDelivered(requestId, [[slot, code]]);
    } else { rest.push(`${slot} = ${code}`); restFound.push([slot, code]); restSend = Math.max(restSend, send); }
  }
  if (rest.length > 0) {
    const message = `The website met ${rest.length} more Pipeline codes it does not know in one ingest (job ${requestId}): ${rest.join(", ").slice(0, 1500)}.`;
    logger.error({ requestId, more: rest.length, alert: "pipeline_code_unknown_summary" }, message);
    const key = alertKey(requestId, `summary:${createHash("sha256").update(rest.join("|")).digest("hex").slice(0, 16)}`);
    if (await alert(opsAlertSendKey(key, restSend), message)) await markDelivered(requestId, restFound);
  }
}
