import { z } from "zod";
import { billKeys, billShare, type BillReport, type CheckUsage, type ModelUsage, type MonthBill, type TaskMix } from "../../client/src/lib/campaignCosts";
import type { ReportWindow } from "../../client/src/lib/reportWindow";
import type { AdEntry, CostRevision } from "../../client/src/types/measurementReport";
import { PILOT_OFFER_JOB_TYPES, PILOT_OFFER_JOB_TYPE_LABELS } from "../../client/src/lib/pilotOffers";
import { numericAd, testCampaign } from "../../client/src/lib/paidSource";
import { videoUsageCollection } from "./jobCheckVideo";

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

// One record per month. A concurrent edit must reload first, as with an ad entry.
const billCollection = "monthlyBills";
const month = z.string().regex(/^20\d\d-(0[1-9]|1[0-2])$/);
const cents = count.max(100000000);
export const billSchema = z.strictObject({ month, revision: count, render: cents, google: cents, workspace: cents, other: cents });
export async function saveBill(db: FirebaseFirestore.Firestore, bill: MonthBill) {
  const ref = db.collection(billCollection).doc(bill.month);
  return db.runTransaction(async tx => {
    if (((await tx.get(ref)).data()?.revision ?? 0) !== bill.revision) return false;
    tx.set(ref, { ...bill, revision: bill.revision + 1, updatedAt: Date.now() });
    return true;
  });
}
type Span = Pick<ReportWindow, "start" | "end">;
export async function readBills(db: FirebaseFirestore.Firestore, { start, end }: Span): Promise<BillReport> {
  const snapshot = await db.collection(billCollection).orderBy("month", "desc").limit(24).get();
  const months = snapshot.docs.map(doc => {
    const { updatedAt, ...bill } = doc.data();
    return billSchema.parse(bill);
  });
  return { months, ...billShare(months, start, end) };
}

export const usageFields = ["model", "source", "overTenSeconds", "status", "inputTokens", "cachedTokens", "cacheWriteTokens", "outputTokens", "internalTest", "durationMs", "startedAt", "kind"];
const valid = (n: unknown): n is number => typeof n === "number" && Number.isSafeInteger(n) && n >= 0;
/** Token counts by model. A row without complete counts is an attempt whose cost is not known, never one that cost nothing. */
export function modelUsage(rows: Record<string, unknown>[]): ModelUsage[] {
  const models = new Map<string, ModelUsage>();
  for (const row of rows) {
    const model = typeof row.model === "string" && /^[a-z0-9._-]{1,64}$/i.test(row.model) ? row.model : "unknown";
    const group = models.get(model) ?? { model, attempts: 0, metered: 0, input: 0, cached: 0, written: 0, output: 0 };
    models.set(model, group);
    group.attempts++;
    // A check from before cache writes were kept has none recorded, and counts them as plain input.
    const { inputTokens, cachedTokens, cacheWriteTokens = 0, outputTokens } = row;
    if (!valid(inputTokens) || !valid(cachedTokens) || !valid(cacheWriteTokens) || !valid(outputTokens)
      || cachedTokens + cacheWriteTokens > inputTokens) continue;
    group.metered++;
    group.input += inputTokens;
    group.cached += cachedTokens;
    group.written += cacheWriteTokens;
    group.output += outputTokens;
  }
  return [...models.values()];
}
export function summarizeUsage(rows: Record<string, unknown>[], limit = 10000): CheckUsage {
  const elapsed: number[] = [];
  const kept = rows.slice(0, limit);
  const result: CheckUsage = { attempts: 0, staff: 0, failed: 0, completed: 0, slow: 0, retries: 0, videoPasses: 0,
    checks: 0, visitorChecks: 0, truncated: rows.length > limit, models: modelUsage(kept), videos: null };
  for (const row of kept) {
    result.attempts++;
    if (row.internalTest === true) result.staff!++;
    if (valid(row.durationMs)) elapsed.push(row.durationMs);
    if (row.status === "failed") result.failed++;
    if (row.status === "completed") {
      result.completed++;
      if (row.source !== "video") {
        result.checks++;
        if (row.internalTest !== true) result.visitorChecks++;
      }
    }
    if (row.overTenSeconds === true) result.slow++;
    if (row.source === "retry") result.retries++;
    if (row.source === "video") result.videoPasses++;
  }
  if (elapsed.length) {
    elapsed.sort((a, b) => a - b);
    result.p50Ms = elapsed[Math.ceil(elapsed.length * .5) - 1];
    result.p95Ms = elapsed[Math.ceil(elapsed.length * .95) - 1];
  }
  return result;
}
// Aggregate only the closed task categories on existing, consented 30-day
// ad links. Neither a private description nor a browser ID enters this report.
export function taskMix(rows: { id: string; data: FirebaseFirestore.DocumentData }[], ads: Map<string, string>) {
  const groups = new Map<string, TaskMix>();
  for (const { id, data } of rows) {
    const ad = ads.get(id);
    if (!ad || !numericAd.test(ad) || testCampaign({ ad }) || data.internalTest || data.source === "video") continue;
    const kind = PILOT_OFFER_JOB_TYPES.find(value => value === data.kind);
    const category = kind ? PILOT_OFFER_JOB_TYPE_LABELS[kind] : "Unclassified";
    const key = ad + "/" + category;
    const row = groups.get(key) ?? { ad, category, checks: 0, failures: 0, retries: 0 };
    row.checks++;
    if (data.status === "failed") row.failures++;
    if (data.source === "retry") row.retries++;
    groups.set(key, row);
  }
  return [...groups.values()].sort((a, b) => b.checks - a.checks);
}

async function readVideoUsage(db: FirebaseFirestore.Firestore, { start, end }: Span) {
  const snapshot = await db.collection(videoUsageCollection).where("at", ">=", start).where("at", "<", end).limit(10001).get();
  return snapshot.size > 10000 ? null : modelUsage(snapshot.docs.map(doc => doc.data()));
}
/** `tasks` adds which jobs each ad brought, which reads a link for every check. */
export async function readUsage(db: FirebaseFirestore.Firestore, range: Span, tasks = true) {
  const [snapshot, videos] = await Promise.all([
    db.collection("privateJobChecks").where("startedAt", ">=", range.start)
      .where("startedAt", "<", range.end).select(...usageFields).limit(10001).get(),
    readVideoUsage(db, range).catch(() => null),
  ]);
  const rows = snapshot.docs.map(doc => ({ id: doc.id, data: doc.data() }));
  const usage: CheckUsage = { ...summarizeUsage(rows.map(row => row.data)), videos };
  if (usage.truncated || !tasks) return usage;
  try {
    const { checkAds } = await import("./jobCheckArchive");
    const ads = await checkAds(rows.filter(row => !row.data.internalTest && row.data.source !== "video")
      .map(({ id, data }) => ({ id, startedAt: data.startedAt })));
    usage.tasks = taskMix(rows, ads);
  } catch { usage.tasks = null; }
  return usage;
}
