/**
 * Only jobs with shift-sharing data get a due time. A pass reads one bounded page of due jobs, then only
 * the earliest expiring introductions on each. The sweep never needs the shift reports or contact details.
 */
import admin, { dbAdmin as db } from "../../client/src/lib/firebaseAdmin";
import { logger } from "../logger";
import { INTRODUCTIONS_SUBCOLLECTION } from "./introductionRecord";

export const SHIFT_RETENTION_DUE = "deployment_shift_due_at_ms";
const JOBS_PER_PASS = 10;
const INTRODUCTIONS_PER_JOB = 8;
const HOLD_RECHECK_MS = 6 * 60 * 60_000;
type Data = Record<string, any>;

/** Called with the job already read in the shift transaction. A later deadline must not bury an earlier one. */
export function scheduleShiftRetention(tx: FirebaseFirestore.Transaction, requestId: string, job: Data, expiresAt: number) {
  if (!db || !Number.isFinite(expiresAt)) throw new Error("shift_retention_unavailable");
  const current = job[SHIFT_RETENTION_DUE];
  if (typeof current === "number" && current <= expiresAt) return;
  tx.update(db.collection("inboundRequests").doc(requestId), { [SHIFT_RETENTION_DUE]: expiresAt });
}

/** A job closure can shorten the window. A withdrawal ends use immediately. Recheck either next pass. */
export function shiftRetentionOnClose(job?: Data) {
  return typeof job?.[SHIFT_RETENTION_DUE] === "number" ? { [SHIFT_RETENTION_DUE]: 0 } : {};
}

export async function sweepShiftRetention(nowMs = Date.now()): Promise<number> {
  if (!db) return 0;
  const store = db;
  const jobs = await store.collection("inboundRequests").where(SHIFT_RETENTION_DUE, "<=", nowMs)
    .orderBy(SHIFT_RETENTION_DUE).limit(JOBS_PER_PASS).select().get();
  let removed = 0;
  for (const { ref } of jobs.docs) {
    try {
      const { deploymentShiftExpiryMs } = await import("./deploymentShifts");
      removed += await store.runTransaction(async tx => {
        // The query above is a hint only. Re-read the job and current deadlines together before any deletion.
        const job = (await tx.get(ref)).data();
        if (!job || typeof job[SHIFT_RETENTION_DUE] !== "number" || job[SHIFT_RETENTION_DUE] > nowMs) return 0;
        if (job.capture_withdrawal?.legalHold === true) {
          tx.update(ref, { [SHIFT_RETENTION_DUE]: nowMs + HOLD_RECHECK_MS });
          return 0;
        }
        // orderBy excludes introductions without an expiry. UTC ISO instants sort earliest first.
        const page = await tx.get(ref.collection(INTRODUCTIONS_SUBCOLLECTION).orderBy("deploymentShiftsExpireAtIso")
          .limit(INTRODUCTIONS_PER_JOB).select("deploymentShiftsExpireAtIso", "cancelledAtIso"));
        const remove = admin.firestore.FieldValue.delete();
        let next = Infinity, expired = 0;
        for (const row of page.docs) {
          const intro = row.data();
          if (typeof intro.deploymentShiftsExpireAtIso !== "string") continue;
          const expires = deploymentShiftExpiryMs(job, intro);
          if (expires === null || expires > nowMs) {
            next = Math.min(next, expires ?? nowMs + HOLD_RECHECK_MS);
            continue;
          }
          // Keep deploymentShiftRevision so a stale confirmation cannot match a future opt-in.
          tx.update(row.ref, { deploymentShifts: remove, deploymentShiftPermissions: remove, deploymentShiftsExpireAtIso: remove });
          expired++;
        }
        if (expired === INTRODUCTIONS_PER_JOB) next = nowMs;
        tx.update(ref, { [SHIFT_RETENTION_DUE]: Number.isFinite(next) ? next : remove });
        return expired;
      });
    } catch (error) {
      logger.warn({ err: error }, "Could not clear expired shift records. The next pass will retry.");
    }
  }
  return removed;
}
