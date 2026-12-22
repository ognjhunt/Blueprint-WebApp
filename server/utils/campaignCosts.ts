import { z } from "zod";
import type { CheckUsage, ModelUsage } from "../../client/src/lib/campaignCosts";
import type { ReportWindow } from "../../client/src/lib/reportWindow";
import type { AdEntry } from "../../client/src/types/measurementReport";
import { numericAd, testCampaign } from "../../client/src/lib/paidSource";

const count = z.number().int().nonnegative().safe();
export const entrySchema = z.strictObject({
  ad: z.string().regex(numericAd), cents: count.max(1000000000), revision: count,
  impressions: count.optional(), clicks: count.optional(), landings: count.optional(), reach: count.optional(),
}).refine(row => !testCampaign(row) && (row.impressions === undefined || (row.reach ?? 0) <= row.impressions));
const rangeKey = (range: ReportWindow) => String(range.start) + "_" + range.end;

// Each entry records a complete interval. Never add overlapping snapshots or
// apportion a campaign total across days. Concurrent edits must refresh first.
export async function saveAdEntry(db: FirebaseFirestore.Firestore, range: ReportWindow, entry: AdEntry) {
  const key = rangeKey(range);
  const ref = db.collection("campaignCostEntries").doc(key + "_" + entry.ad);
  return db.runTransaction(async tx => {
    const previous = (await tx.get(ref)).data();
    if ((previous?.revision ?? 0) !== entry.revision) return false;
    tx.set(ref, { ...entry, revision: entry.revision + 1, key, start: range.start, end: range.end, updatedAt: Date.now() });
    return true;
  });
}
export async function readAdEntries(db: FirebaseFirestore.Firestore, range: ReportWindow) {
  const snapshot = await db.collection("campaignCostEntries").where("key", "==", rangeKey(range)).limit(101).get();
  return { entries: snapshot.docs.slice(0, 100).map(doc => {
    const { key, start, end, updatedAt, ...entry } = doc.data();
    return entrySchema.parse(entry);
  }), truncated: snapshot.size > 100 };
}

export const usageFields = ["model", "source", "overTenSeconds", "status", "inputTokens", "cachedTokens", "outputTokens"];
const valid = (n: unknown): n is number => typeof n === "number" && Number.isSafeInteger(n) && n >= 0;
export function summarizeUsage(rows: Record<string, unknown>[], limit = 10000): CheckUsage {
  const models = new Map<string, ModelUsage>();
  const result: CheckUsage = { attempts: 0, failed: 0, completed: 0, slow: 0, retries: 0, videoPasses: 0,
    truncated: rows.length > limit, models: [] };
  for (const row of rows.slice(0, limit)) {
    result.attempts++;
    if (row.status === "failed") result.failed++;
    if (row.status === "completed") result.completed++;
    if (row.overTenSeconds === true) result.slow++;
    if (row.source === "retry") result.retries++;
    if (row.source === "video") result.videoPasses++;
    const model = typeof row.model === "string" && /^[a-z0-9._-]{1,64}$/i.test(row.model) ? row.model : "unknown";
    const group = models.get(model) ?? { model, attempts: 0, metered: 0, input: 0, cached: 0, output: 0 };
    models.set(model, group);
    group.attempts++;
    const { inputTokens, cachedTokens, outputTokens } = row;
    if (!valid(inputTokens) || !valid(cachedTokens) || !valid(outputTokens) || cachedTokens > inputTokens) continue;
    group.metered++;
    group.input += inputTokens;
    group.cached += cachedTokens;
    group.output += outputTokens;
  }
  result.models = [...models.values()];
  return result;
}
export async function readUsage(db: FirebaseFirestore.Firestore, range: ReportWindow) {
  const snapshot = await db.collection("privateJobChecks").where("startedAt", ">=", range.start)
    .where("startedAt", "<", range.end).select(...usageFields).limit(10001).get();
  return summarizeUsage(snapshot.docs.map(doc => doc.data()));
}
