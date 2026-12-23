// @vitest-environment node
import { expect, it } from "vitest";
import { sharedFakeFirestore as db, sharedFakeFirestoreState as state } from "./helpers/fake-firestore";
import { DAY, parseWindow } from "../../client/src/lib/reportWindow";
import { billShare, costMetrics, estimateCost, type MonthBill } from "../../client/src/lib/campaignCosts";
import { MODEL_PRICES } from "../../client/src/lib/modelPrices";
import { costUsd } from "../../scripts/qa/job-advice-benchmark";
import { billSchema, entrySchema, readAdEntries, readBills, readUsage, saveAdEntry, saveBill, summarizeUsage, taskMix } from "../utils/campaignCosts";
import { reviewModel } from "../utils/jobAdvice";
import { JOB_CHECK_VIDEO_MODEL } from "../utils/jobCheckVideo";
import { buildMeasurementReport } from "../utils/measurementReport";
import { completeness, opportunityDecision } from "../../client/src/lib/opportunityReview";

const now = Date.UTC(2026, 2, 14);
const zone = "America/Chicago";
const range = parseWindow({ from: "2026-03-08T00:00", until: "2026-03-09T00:00", zone }, now)!;
it("groups by local day, honors exclusive ends and rejects ambiguous or stale inputs", () => {
  expect(range.end - range.start).toBe(23 * 3600000);
  expect(parseWindow({ from: "2026-03-08T02:30", until: range.until, zone }, now)).toBeUndefined();
  expect(parseWindow({ from: "2026-11-01T01:30", until: "2026-11-02T00:00", zone }, Date.UTC(2026,10,3))).toBeUndefined();
  expect(parseWindow(range, now + 31 * DAY)).toBeUndefined();
  const events = [range.start - 1, range.start, range.end - 1, range.end].map((at, i) => ({
    at, name: "page_view" as const, id: String(i), visitor: "v", session: "s", page: "home" as const, analytics: true, marketing: false, replay: false,
  }));
  const r = buildMeasurementReport({ events, now, days: 1, range, truncated: false });
  expect(r.daily).toHaveLength(1);
  expect(r.daily[0]).toMatchObject({ views: 2, date: "2026-03-08" });
});
it("stores cents once per exact window and rejects concurrent overwrites", async () => {
  state.docs.clear();
  const entry = { ad: "120252725164200564", cents: 10000, impressions: 1000, clicks: 50, revision: 0 };
  expect(entrySchema.safeParse({ ...entry, cents: -1 }).success).toBe(false);
  expect(entrySchema.safeParse({ ...entry, ad: "123456789012345678" }).success).toBe(false);
  expect(entrySchema.safeParse({ ...entry, email: "private" }).success).toBe(false);
  expect(await saveAdEntry(db, range, entry)).toBe(true);
  expect(await saveAdEntry(db, range, entry)).toBe(false);
  expect(await saveAdEntry(db, range, { ...entry, revision: 1, cents: 15000 })).toBe(true);
  expect((await readAdEntries(db, range)).history).toMatchObject([{ ...entry, revision: 1 }]);
  expect((await readAdEntries(db, range)).entries).toEqual([{ ...entry, revision: 2, cents: 15000 }]);
  expect((await readAdEntries(db, { ...range, start: range.start - 1 })).entries).toEqual([]);
  expect(costMetrics(entry, { waitlistJoined: 4, verified: 5 }, false)).toEqual({ ctr: .05, cpc: 2, cpm: 100, perWaitlistSignup: 25, perVerified: 20 });
  expect(costMetrics(entry, { waitlistJoined: 4, verified: 5 }, true)).toMatchObject({ perWaitlistSignup: null, perVerified: null });
  expect(costMetrics(entry, { waitlistJoined: 0, verified: 0 }, false)).toMatchObject({ perWaitlistSignup: null, perVerified: null });
});
it("separates unmetered attempts, cached tokens and missing prices", () => {
  const usage = summarizeUsage([{ model: "model", status: "completed", inputTokens: 1000, cachedTokens: 100, outputTokens: 50, private: "secret" },
    { model: "model", status: "failed", source: "retry", overTenSeconds: true }]);
  expect(usage).toMatchObject({ attempts: 2, failed: 1, retries: 1, slow: 1, models: [{ metered: 1 }] });
  expect(JSON.stringify(usage)).not.toContain("secret");
  expect(estimateCost(usage.models[0], { input: 2, cached: 1, written: 3, output: 4 })).toBeCloseTo(.0021, 7);
  expect(estimateCost(usage.models[0], { input: 2, cached: NaN, written: 3, output: 4 })).toBeNull();
  // Input stored in the cache has its own rate; counts that cannot add up are an unknown cost, not a wrong one.
  const written = summarizeUsage([{ model: "m", inputTokens: 1000, cachedTokens: 100, cacheWriteTokens: 400, outputTokens: 50 },
    { model: "m", inputTokens: 100, cachedTokens: 60, cacheWriteTokens: 60, outputTokens: 50 }]).models[0];
  expect(written).toMatchObject({ attempts: 2, metered: 1, written: 400 });
  expect(estimateCost(written, { input: 2, cached: 1, written: 3, output: 4 })).toBeCloseTo(.0025, 7);
});
it("scores content independently of qualification and rejects duplicate points", () => {
  expect(completeness(["state", "state"])).toBe(10);
  const record = { stage: "ready", mechanism: "mobile", gain: "recovery", horizon: "near", constraintsChecked: true,
    facility: "FS-0123456789abcdef", responsibility: "confirmed", reason: "confirmed",
    evidence: ["recurring", "item", "workflow", "volume", "state", "exceptions", "objective"] };
  expect(completeness(opportunityDecision.parse(record).evidence)).toBe(100);
  expect(opportunityDecision.safeParse({ ...record, horizon: "unknown" }).success).toBe(false);
  expect(opportunityDecision.safeParse({ ...record, mechanism: "none" }).success).toBe(false);
  expect(opportunityDecision.safeParse({ ...record, responsibility: "unknown" }).success).toBe(false);
  expect(opportunityDecision.safeParse({ ...record, evidence: [...record.evidence, "item"] }).success).toBe(false);
});

it("counts actual task categories without using private details, test records or video supplements", () => {
  const ad = "120252725164200564";
  const data = { kind: "palletizing", status: "completed", goal: "secret", sealedTask: "secret" };
  const rows = [data, { ...data, source: "retry" }, { ...data, internalTest: true }, { ...data, source: "video" },
    { ...data, status: "failed", kind: "confidential" }, { ...data }].map((item, i) => ({ id: String(i), data: item }));
  const result = taskMix(rows, new Map(rows.slice(0, -1).map(row => [row.id, ad])));
  expect(result).toEqual([
    { ad, category: "Palletizing", checks: 2, failures: 0, retries: 1 },
    { ad, category: "Unclassified", checks: 1, failures: 1, retries: 0 },
  ]);
  const timings = summarizeUsage([{ durationMs: 5500 }, { durationMs: 1200, internalTest: true }, { durationMs: 17999 }, {}]);
  expect(timings).toMatchObject({ staff: 1, attempts: 4, p50Ms: 5500, p95Ms: 17999 });
});

it("has a price for each model a job check calls, and agrees with the benchmark", () => {
  // When a model changes, add its price to client/src/lib/modelPrices.ts, or the Numbers page shows no cost.
  expect(MODEL_PRICES).toHaveProperty([reviewModel.model]);
  expect(MODEL_PRICES).toHaveProperty([JOB_CHECK_VIDEO_MODEL]);
  const usage = { model: reviewModel.model, attempts: 1, metered: 1, input: 7500, cached: 1000, written: 2000, output: 600 };
  expect(estimateCost(usage, MODEL_PRICES[reviewModel.model])).toBeCloseTo(costUsd(reviewModel.model, "responses", { input_tokens: 7500,
    output_tokens: 600, input_tokens_details: { cached_tokens: 1000, cache_write_tokens: 2000 } })!, 10);
});

it("counts a check once: not its video pass, not a failure, and our own tests apart", () => {
  const done = { status: "completed", source: "home" };
  expect(summarizeUsage([done, { ...done, source: "video" }, { ...done, source: "retry" }, { ...done, internalTest: true }, { status: "failed" }, { status: "pending" }]))
    .toMatchObject({ attempts: 6, completed: 4, checks: 3, visitorChecks: 2 });
});

const bill = (month: string, cents: number): MonthBill => ({ month, revision: 1, render: cents, google: 0, workspace: 0, other: 0 });
it("spreads each month's bills by time, and uses the last entered month until one arrives", () => {
  const nov = bill("2026-11", 3000), dec = bill("2026-12", 6200);
  // Ten of November's thirty days.
  expect(billShare([nov], Date.UTC(2026, 10, 1), Date.UTC(2026, 10, 11))).toEqual({ share: 1000, used: [{ month: "2026-11", from: "2026-11" }] });
  // Two days of November at 100 a day, three of December at 200.
  const both = billShare([dec, nov], Date.UTC(2026, 10, 29), Date.UTC(2026, 11, 4));
  expect(both.share).toBeCloseTo(800, 6);
  expect(both.used.map(row => row.from)).toEqual(["2026-11", "2026-12"]);
  // No December bill yet: November's stands in, and says so.
  expect(billShare([nov], Date.UTC(2026, 11, 1), Date.UTC(2027, 0, 1))).toEqual({ share: 3000, used: [{ month: "2026-12", from: "2026-11" }] });
  // A later bill is never used for an earlier month, and a part of the window with no bill leaves the whole unknown.
  expect(billShare([dec], Date.UTC(2026, 10, 29), Date.UTC(2026, 11, 4))).toEqual({ share: null, used: [] });
  expect(billShare([], 0, DAY)).toEqual({ share: null, used: [] });
});

it("keeps one set of bills a month, and refuses a stale edit or an odd amount", async () => {
  state.docs.clear();
  const first = { ...bill("2026-02", 7526), workspace: 840, revision: 0 };
  expect(billSchema.safeParse({ ...first, month: "2026-13" }).success).toBe(false);
  expect(billSchema.safeParse({ ...first, render: 1.5 }).success).toBe(false);
  expect(billSchema.safeParse({ ...first, note: "private" }).success).toBe(false);
  expect(await saveBill(db, first)).toBe(true);
  expect(await saveBill(db, first)).toBe(false);
  expect(await saveBill(db, { ...first, revision: 1, other: 100 })).toBe(true);
  const report = await readBills(db, { start: Date.UTC(2026, 1, 1), end: Date.UTC(2026, 2, 1) });
  expect(report).toEqual({ months: [{ ...first, revision: 2, other: 100 }], share: 8466, used: [{ month: "2026-02", from: "2026-02" }] });
});

it("reads checks and video readings from the same window", async () => {
  state.docs.clear();
  const at = Date.UTC(2026, 11, 10);
  const check = { startedAt: at, status: "completed", source: "home", model: "gpt-6.2-sol", inputTokens: 7500, cachedTokens: 0, outputTokens: 600 };
  state.docs.set("privateJobChecks/a", check);
  state.docs.set("privateJobChecks/b", { ...check, startedAt: at + DAY });
  const seen = { at, model: "gemini-4-neon", inputTokens: 17000, cachedTokens: 0, outputTokens: 900 };
  state.docs.set("privateJobCheckVideoUsage/a", seen);
  state.docs.set("privateJobCheckVideoUsage/b", { at, model: "gemini-4-neon" });
  state.docs.set("privateJobCheckVideoUsage/c", { ...seen, at: at - 1 });
  const usage = await readUsage(db, { start: at, end: at + DAY }, false);
  expect(usage).toMatchObject({ attempts: 1, checks: 1, models: [{ metered: 1, input: 7500 }],
    videos: [{ model: "gemini-4-neon", attempts: 2, metered: 1, input: 17000, output: 900 }] });
  expect(usage).not.toHaveProperty("tasks");
});
