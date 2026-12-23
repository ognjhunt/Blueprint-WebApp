// @vitest-environment node
import { expect, it } from "vitest";
import { sharedFakeFirestore as db, sharedFakeFirestoreState as state } from "./helpers/fake-firestore";
import { DAY, parseWindow } from "../../client/src/lib/reportWindow";
import { costMetrics, estimateCost } from "../../client/src/lib/campaignCosts";
import { entrySchema, readAdEntries, saveAdEntry, summarizeUsage, taskMix } from "../utils/campaignCosts";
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
  expect(estimateCost(usage.models[0], { input: 2, cached: 1, output: 4 })).toBeCloseTo(.0021, 7);
  expect(estimateCost(usage.models[0], { input: 2, cached: NaN, output: 4 })).toBeNull();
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
