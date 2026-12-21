// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sharedFakeFirestore, sharedFakeFirestoreState as state } from "./helpers/fake-firestore";
import { fakeFfmpeg } from "./helpers/fake-ffmpeg";

vi.mock("../../client/src/lib/firebaseAdmin", async () => ({ dbAdmin: (await import("./helpers/fake-firestore")).sharedFakeFirestore, storageAdmin: null }));
vi.mock("../agents/adapters/video-audio-strip", async (importOriginal) =>
  (await import("./helpers/fake-ffmpeg")).withFakeFfmpeg(await importOriginal()));
const publicVideoFetch = vi.hoisted(() => vi.fn());
vi.mock("../agents/adapters/public-video-fetch", () => ({ fetchPublicVideo: publicVideoFetch }));

import { runGeminiVideoTask } from "../agents/adapters/gemini-video";
import { captureCoverageTask } from "../agents/tasks/capture-coverage";
import { accountSpendOverheadMonth } from "../utils/accountSpendOverhead";
import { extractAgentCostTelemetry } from "../utils/agentCostTelemetry";
import { modelReviewHeadroom } from "../utils/betaAbuseCaps";
import { humanDecisionDigest } from "../utils/human-reply-admission";
import { RECORDING_CONSENT_VERSION } from "../utils/recordingConsent";
import { checkWebsiteJobCeiling, transactionJobLedgerReader, websiteJobSpend } from "../utils/websiteJobCeiling";

const HOLD = 1.818624;
const source = { kind: "browser_pending", key: "retained-source" }, brief = { summary: "Move racks" };
const metadata = { capture_id: "walkthrough-one", review_id: "a".repeat(64), coverage_claim_token: "owned-claim" };
const budgetPath = `captureCoverageReviews/budget-${humanDecisionDigest({ capture_id: metadata.capture_id })}`;
const UPLOAD_URL = "https://generativelanguage.googleapis.com/upload/v1beta/files?upload_id=u1";
const answer = JSON.stringify({ covers_scene: true, views: [{ id: "work-area", status: "seen", timestamp_seconds: 1, note: "ok" }],
  missing_views: [], supplement_would_finish: false, unreadable_reasons: [], confidence: 0.9, job_estimates: null });
const usage = { promptTokenCount: 200_000, candidatesTokenCount: 2_000, thoughtsTokenCount: 8_000, totalTokenCount: 210_000 };
const answered = (text = answer, usageMetadata: object | undefined = usage) =>
  Response.json({ candidates: [{ finishReason: "STOP", content: { parts: [
    { tool_call: { tool_type: "MEDIA_PROCESSING" } }, { tool_response: { tool_type: "MEDIA_PROCESSING" } }, { text }] } }], usageMetadata });
const timeout = () => { throw new DOMException("The operation was aborted due to timeout", "TimeoutError"); };
const status = (code: number) => () => new Response("{}", { status: code });

function gemini(steps: { upload?: () => Response; generate?: Array<() => Response> }) {
  const generate = [...(steps.generate ?? [() => answered()])];
  const fetcher = vi.fn(async (url: string, init: RequestInit = {}) => {
    if (init.method === "DELETE") return new Response("{}");
    if (url.endsWith("/upload/v1beta/files")) return steps.upload?.() ?? new Response("{}", { headers: { "x-goog-upload-url": UPLOAD_URL } });
    if (url === UPLOAD_URL) return Response.json({ file: { name: "files/abc", uri: "https://g/files/abc", mimeType: "video/mp4", state: "ACTIVE" } });
    if (url.includes(":generateContent")) return (generate.length > 1 ? generate.shift()! : generate[0])();
    throw new Error(`unexpected ${url}`);
  });
  vi.stubGlobal("fetch", fetcher);
  return fetcher;
}
const run = (overrides: Record<string, unknown> = {}) => runGeminiVideoTask({ kind: "capture_coverage", model: "gemini-3.8-flash",
  input: { taskVideoUrl: "https://example.com/clip.mp4" }, metadata, tool_policy: { mode: "api" },
  definition: { ...captureCoverageTask, build_prompt: () => "Read it." }, ...overrides } as never);
/** The run's cost record as the runtime stores it. */
const record = (result: Awaited<ReturnType<typeof run>>) => extractAgentCostTelemetry({ id: "run", task_kind: "capture_coverage",
  provider: "gemini_video", model: "gemini-3.8-flash", artifacts: result.artifacts as Record<string, unknown>, created_at: new Date().toISOString() });
const jobSpend = async () => (await websiteJobSpend({ record: state.docs.get("inboundRequests/one") as Record<string, any>,
  reader: transactionJobLedgerReader(sharedFakeFirestore, { get: (ref: any) => ref.get() }, "one") })).total_micros / 1e6;
const day = () => ([...state.docs.entries()].find(([key]) => key.startsWith("durableDailyCaps/model_review_spend"))?.[1] as any)?.used / 1e6;
const calls = () => [...state.docs.entries()].filter(([key]) => key.startsWith(`${budgetPath}/calls/`)).map(([, value]) => value as any);

beforeEach(() => {
  state.docs.clear();
  fakeFfmpeg.reset();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(Date.parse("2026-12-21T06:00:00Z"));
  vi.stubEnv("GEMINI_API_KEY", "test-key");
  publicVideoFetch.mockImplementation(async () => new Response(Buffer.from("video!!"),
    { headers: { "content-type": "video/mp4", "content-length": "7" } }));
  state.docs.set(`captureCoverageReviews/${metadata.review_id}`, { state: "running", claim_token: "owned-claim",
    captureId: metadata.capture_id, requestId: "one", binding: { source, brief_digest: humanDecisionDigest(brief) } });
  state.docs.set("siteTaskBriefs/one", brief);
  state.docs.set("inboundRequests/one", { request: { consent_attestation: { granted: true,
    statement_version: RECORDING_CONSENT_VERSION, recorded_at_iso: "2026-10-01T00:00:00Z" } },
    capture_privacy_source_bound_decision: { proceeded: true, capture_id: metadata.capture_id, producer_source: source } });
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); publicVideoFetch.mockReset(); });

describe("a reading that was certainly not billed holds nothing", () => {
  it.each([
    ["the upload answers 503", { upload: status(503) }],
    ["generateContent answers 429", { generate: [status(429)] }],
    ["generateContent answers 500", { generate: [status(500)] }],
  ])("when %s", async (_label, steps) => {
    gemini(steps);
    const result = await run();
    expect(result.status).toBe("failed");
    expect(await jobSpend()).toBe(0);
    expect(day()).toBe(0);
    expect(state.docs.get(budgetPath)).toMatchObject({ calls: 1, exposure_usd: 0, pending_token: null });
    expect(calls()).toMatchObject([{ state: "refused", cost_estimate_usd: 0, reserved_usd: HOLD }]);
    expect(record(result)).toMatchObject({ conservative_spend_usd: 0, spend_accounting_status: "complete", calls: 0 });
  });

  it("so forty retries through an outage leave the reading and the job's scan able to run", async () => {
    gemini({ upload: status(503) });
    for (let n = 0; n < 40; n++) await run();
    expect((await modelReviewHeadroom(HOLD)).available).toBe(true);
    gemini({});
    expect((await run()).status).toBe("completed");
    expect((await checkWebsiteJobCeiling({ record: state.docs.get("inboundRequests/one") as Record<string, any>,
      reader: transactionJobLedgerReader(sharedFakeFirestore, { get: (ref: any) => ref.get() }, "one"),
      additionalCostUsd: 50 })).exceeded).toBe(false);
  });

  it("keeps an earlier answered request at its cost when only the correction round is refused", async () => {
    gemini({ generate: [() => answered("not json"), status(503)] });
    const result = await run();
    expect(result.status).toBe("failed");
    expect(calls().map(call => call.state).sort()).toEqual(["recorded", "refused"]);
    expect(await jobSpend()).toBeCloseTo(0.1875, 9);
    expect(day()).toBeCloseTo(0.1875, 9);
    expect(record(result)).toMatchObject({ cost_estimate_usd: 0.1875, spend_accounting_status: "complete", calls: 1 });
  });
});

describe("a request whose outcome is unknown counts in full, in every book", () => {
  it.each([
    ["timed out after it was sent", { generate: [timeout] }],
    ["was answered with no usage", { generate: [() => answered(answer, {})] }],
  ])("when the reading %s", async (_label, steps) => {
    gemini(steps);
    const result = await run();
    expect(await jobSpend()).toBe(HOLD);
    expect(day()).toBe(HOLD);
    expect(record(result)).toMatchObject({ cost_estimate_usd: null, conservative_spend_usd: HOLD,
      spend_accounting_status: "reserved_unknown", calls: 1 });
  });

  it("is in the account's month at its full reservation, not at nothing", async () => {
    gemini({ generate: [timeout] });
    const telemetry = record(await run());
    state.docs.set("agentRuns/timed-out", { task_kind: "capture_coverage", provider: "gemini_video", status: "failed",
      metadata: { cost_telemetry: telemetry } });
    expect((await accountSpendOverheadMonth(sharedFakeFirestore, "2026-12")).rows)
      .toMatchObject([{ runs: 1, unpriced_runs: 0, usd: HOLD }]);
  });

  it("adds an unanswered correction round to the answered request before it", async () => {
    gemini({ generate: [() => answered("not json"), timeout] });
    const result = await run();
    expect(await jobSpend()).toBeCloseTo(0.1875 + HOLD, 9);
    expect(record(result).conservative_spend_usd).toBeCloseTo(0.1875 + HOLD, 9);
    expect(record(result).spend_accounting_status).toBe("reserved_unknown");
  });

  it("records $0 for a reading that failed while fetching the video", async () => {
    publicVideoFetch.mockImplementation(async () => new Response("gone", { status: 404 }));
    const fetcher = gemini({});
    const result = await run();
    expect(fetcher).not.toHaveBeenCalled();
    expect(result.artifacts).toMatchObject({ inference_not_invoked: true });
    expect(record(result)).toMatchObject({ conservative_spend_usd: 0, spend_accounting_status: "complete", calls: 0 });
  });
});

describe("one price for one reading", () => {
  it.each([["2026-12-31T23:00:00Z", 0.1875], ["2027-01-01T00:00:00Z", 0.375]])("on %s", async (date, cost) => {
    vi.setSystemTime(Date.parse(date));
    gemini({});
    const result = await run();
    expect(result.status).toBe("completed");
    expect(calls()[0].cost_estimate_usd).toBe(cost);
    expect(record(result)).toMatchObject({ cost_estimate_usd: cost, conservative_spend_usd: cost,
      spend_accounting_status: "complete", prompt_tokens: 200_000, completion_tokens: 10_000, calls: 1 });
  });

  it("gives a model with no price no price", async () => {
    gemini({});
    const result = await run({ kind: "site_video_evidence", model: "gemini-9-unpriced" });
    expect(extractAgentCostTelemetry({ id: "run", provider: "gemini_video", model: "gemini-9-unpriced", artifacts: result.artifacts as never }))
      .toMatchObject({ cost_estimate_usd: null, spend_accounting_status: "unresolved" });
  });
});
