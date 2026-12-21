// @vitest-environment node
/**
 * Review, 2026-11-12: an unknown Pipeline code is recorded where it is ingested: the first time per job, slot and code,
 * one marker and the real ops alert. At most `UNKNOWN_CODE_ALERTS_PER_INGEST` per ingest, one at a time, then one
 * summary line with the count.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { sharedFakeFirestoreState } from "./helpers/fake-firestore";

const seam = vi.hoisted(() => ({ alert: vi.fn(), error: vi.fn(), inFlight: 0, maxInFlight: 0 }));
vi.mock("../../client/src/lib/firebaseAdmin", async () => {
  const { sharedFakeFirestore } = await import("./helpers/fake-firestore");
  return { default: {}, dbAdmin: sharedFakeFirestore };
});
vi.mock("../logger", () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: seam.error, debug: vi.fn() } }));
vi.mock("../utils/opsProcessAlerts", () => ({ sendRateLimitedOpsAlert: seam.alert }));
const { noteUnknownPipelineCode, noteUnknownPipelineCodes, UNKNOWN_CODE_ALERTS_PER_INGEST, UNKNOWN_PIPELINE_CODES_COLLECTION } =
  await import("../utils/unknownPipelineCode");

const markers = () => [...sharedFakeFirestoreState.docs.keys()].filter(key => key.startsWith(`${UNKNOWN_PIPELINE_CODES_COLLECTION}/`));

describe("unknown Pipeline code alerts", () => {
  beforeEach(() => {
    sharedFakeFirestoreState.docs.clear();
    seam.alert.mockReset(); seam.error.mockReset(); seam.inFlight = 0; seam.maxInFlight = 0;
    seam.alert.mockImplementation(async () => { seam.inFlight++; seam.maxInFlight = Math.max(seam.maxInFlight, seam.inFlight);
      await new Promise(resolve => setTimeout(resolve, 1)); seam.inFlight--; });
  });
  it("sends the ops alert once per job, slot and code, and each job gets its own", async () => {
    expect(await noteUnknownPipelineCode("job-1", "screening.flag", "brand_new")).toBe(true);
    expect(await noteUnknownPipelineCode("job-1", "screening.flag", "brand_new")).toBe(false);
    expect(await noteUnknownPipelineCode("job-2", "screening.flag", "brand_new")).toBe(true);
    expect(markers()).toHaveLength(2);
    expect(seam.alert.mock.calls.map(call => call[0])).toEqual(["pipeline_code_unknown:job-1:screening.flag:brand_new",
      "pipeline_code_unknown:job-2:screening.flag:brand_new"]);
    expect(seam.alert.mock.calls[1][1]).toContain("job-2");
  });
  it("still records the marker when the ops alert fails", async () => {
    seam.alert.mockRejectedValueOnce(new Error("slack down"));
    expect(await noteUnknownPipelineCode("job-1", "screening.flag", "other")).toBe(true);
    expect(markers()).toHaveLength(1);
  });
  it("sends an alert Slack did not take when the code is met again, and never one recorded before", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      seam.alert.mockReset().mockResolvedValueOnce({ sent: false }).mockResolvedValue({ sent: true });
      const note = () => noteUnknownPipelineCode("job-1", "screening.flag", "late");
      expect(await note()).toBe(true);
      expect(await note()).toBe(false);
      vi.setSystemTime(Date.now() + 5 * 60_000);
      expect(await note()).toBe(true);
      vi.setSystemTime(Date.now() + 5 * 60_000);
      expect(await note()).toBe(false);
      expect(seam.alert).toHaveBeenCalledTimes(2);
      // A marker as stored before, with nothing about delivery.
      sharedFakeFirestoreState.docs.set(markers()[0], { request_id: "job-1", slot: "screening.flag", code: "late" });
      expect(await note()).toBe(false);
    } finally { vi.useRealTimers(); }
  });
  it("alerts at most 5 NEW codes per ingest, one at a time, then one summary alert naming the rest", async () => {
    expect(UNKNOWN_CODE_ALERTS_PER_INGEST).toBe(5);
    const found = Array.from({ length: 12 }, (_, index) => ["screening.flag", `brand_new_${index}`] as [string, string]);
    await noteUnknownPipelineCodes("job-1", [...found, found[0]]);
    expect(seam.alert).toHaveBeenCalledTimes(6);
    expect(markers()).toHaveLength(12);
    expect(seam.maxInFlight).toBe(1);
    const summary = seam.alert.mock.calls[5][1] as string;
    expect(summary).toMatch(/^The website met 7 more Pipeline codes/);
    expect(summary).toContain("brand_new_11");
  });
  it("counts only codes not yet marked: a later ingest alerts a sixth new code", async () => {
    const first = Array.from({ length: 5 }, (_, index) => ["screening.flag", `old_${index}`] as [string, string]);
    await noteUnknownPipelineCodes("job-1", first);
    seam.alert.mockClear();
    await noteUnknownPipelineCodes("job-1", [...first, ["screening.flag", "sixth"]]);
    expect(seam.alert).toHaveBeenCalledTimes(1);
    expect(seam.alert.mock.calls[0][0]).toBe("pipeline_code_unknown:job-1:screening.flag:sixth");
  });
});
