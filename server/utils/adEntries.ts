/** Meta's own results for one ad and one exact period, as staff entered them. Imports no part of the server, so the daily report can read them. */
import { z } from "zod";
import type { ReportWindow } from "../../client/src/lib/reportWindow";
import type { AdEntry, CostRevision } from "../../client/src/types/measurementReport";
import { numericAd, testCampaign } from "../../client/src/lib/paidSource";

const count = z.number().int().nonnegative().safe();
export const entrySchema = z.strictObject({
  ad: z.string().regex(numericAd), cents: count.max(1000000000), revision: count,
  impressions: count.optional(), clicks: count.optional(), outbound: count.optional(), landings: count.optional(), reach: count.optional(),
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
    const history = previous ? [...(previous.history ?? []), costRevision(previous)].slice(-20) : [];
    tx.set(ref, { ...entry, history, revision: entry.revision + 1, key, start: range.start, end: range.end, updatedAt: Date.now() });
    return true;
  });
}
function costRevision(data: FirebaseFirestore.DocumentData): CostRevision {
  const { key, start, end, updatedAt, history, ...entry } = data;
  return { ...entrySchema.parse(entry), updatedAt: count.parse(updatedAt) };
}
export async function readAdEntries(db: FirebaseFirestore.Firestore, range: ReportWindow) {
  const snapshot = await db.collection("campaignCostEntries").where("key", "==", rangeKey(range)).limit(101).get();
  const history: CostRevision[] = [];
  const entries = snapshot.docs.slice(0, 100).map(doc => {
    const data = doc.data();
    for (const row of data.history ?? []) history.push(costRevision(row));
    const { updatedAt, ...entry } = costRevision(data);
    return entry;
  });
  return { entries, history: history.sort((a, b) => b.updatedAt - a.updatedAt), truncated: snapshot.size > 100 };
}
