// @vitest-environment node
import { once } from "node:events";
import express from "express";
import { expect, it, vi } from "vitest";
import { ADVICE_VERSION } from "../../client/src/lib/jobAdvice";
import { logger } from "../logger";
import router from "../routes/job-advice";
import { sharedFakeFirestoreState as state } from "./helpers/fake-firestore";
import { CHECK_AD_NOTICE, packingAd } from "../../client/src/lib/paidSource";
import { listJobChecks, readJobCheck } from "../utils/jobCheckArchive";
import { createJobEmailLinks } from "../utils/jobEmailLinks";

vi.mock("../../client/src/lib/firebaseAdmin", async () => ({
  dbAdmin: (await import("./helpers/fake-firestore")).sharedFakeFirestore,
}));
vi.mock("../logger", () => ({ logger: { info: vi.fn(), warn: vi.fn() } }));
vi.mock("../utils/taskUpdateRuntime", () => ({ productionUpdatesEnabled: () => true, managedIntakeEnabled: () => false }));

// A visitor's request: the live site, from a phone browser. Node's own user agent is counted as a bot.
const VISITOR = { host: "tryblueprint.io",
  "user-agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148" };

// A provider credit failure was observed in production. Recreate the failure
// class only, using invented inputs. A retry must be a fresh customer action.
it("recovers after exhausted credits and logs only fixed labels for discarded inputs", async () => {
  state.docs.clear();
  vi.stubEnv("FIELD_ENCRYPTION_MASTER_KEY", Buffer.alloc(32, 8).toString("base64"));
  vi.stubEnv("FIELD_ENCRYPTION_KMS_KEY_NAME", "");
  vi.stubEnv("FULLSHIFT_ANALYTICS", "on");
  vi.stubEnv("FULLSHIFT_META_CAPI_ENABLED", "");
  vi.stubEnv("BLUEPRINT_REQUEST_REVIEW_TOKEN_SECRET", "local-job-check-measurement-secret");
  const task = "We are based in Arizona. At a customer site we inspect ceramic tiles. Pay is $21 per hour.";
  let emailLink: string | undefined;
  const post = globalThis.fetch;
  const app = express().use(express.json()).use("/api/job-check", router);
  const server = app.listen(0, "127.0.0.1");
  try {
    await once(server, "listening");
    const address = server.address();
    if (!address || typeof address === "string") throw Error("Missing test port");
    const check = (source = "home", consent = ADVICE_VERSION, description = task, signal?: AbortSignal) => post("http://127.0.0.1:" + address.port + "/api/job-check", {
      method: "POST", signal, headers: { "Content-Type": "application/json", "X-Job-Check-Source": source, ...VISITOR,
        "X-Fullshift-Visit": JSON.stringify({ analytics: false, marketing: true, replay: false, page: "home" }) },
      body: JSON.stringify({ consent, task: description, emailLink }),
    });
    const model = {
      kind: "other", goal: "quality", uncertain: false, siteState: null, related: false,
      facts: { steps: ["inspect ceramic tiles"], constraints: [], exceptions: [], quantities: [],
        bottlenecks: [], future: [], secondary: [], retained: null },
      basis: { crewNow: null, crewAfter: null, weeklyHours: null, shiftHours: null, shiftsPerWeek: null,
        hourlyWage: "$21 per hour", hourlyLimit: "$76", itemLimit: null, installationLimit: null, payroll: "unknown" },
      target: { quote: "280 tiles per hour", value: 280, period: "hour", unit: "tiles" },
      approach: "A camera could spot chips before packing.", limitation: "Glare can hide cracks.",
      match: null, question: null,
    };
    const provider = vi.fn()
      .mockResolvedValueOnce(Response.json({ error: { code: "credit_balance_exhausted", message: task } }, { status: 429 }))
      .mockResolvedValueOnce(Response.json({ status: "completed", usage: { input_tokens: 101, output_tokens: 42,
        input_tokens_details: { cached_tokens: 33 }, output_tokens_details: { reasoning_tokens: 7 }, extra: "private raw response" }, output: [
        { type: "message", content: [{ type: "output_text", text: JSON.stringify(model) }] },
      ] }));
    vi.stubEnv("OPENAI_API_KEY", "test-only");
    vi.stubEnv("OPENAI_BASE_URL", "");
    vi.stubGlobal("fetch", provider);

    expect((await check("home", "job-advice-2026-12-17.2")).status).toBe(400);
    expect((await check("home", ADVICE_VERSION, task + " Visit me@example.test")).status).toBe(400);
    expect(state.docs.size).toBe(0);
    const failedCheck = await check();
    expect(failedCheck.status).toBe(503);
    expect(failedCheck.headers.has("X-Fullshift-Conversion")).toBe(false);
    expect(provider).toHaveBeenCalledTimes(1);
    expect(vi.mocked(logger.warn).mock.calls).toEqual([[
      { event: "job_review_failed", timeout: false, reason: "credits", providerStatus: 429, compactReview: false,
        evidenceMs: expect.any(Number), modelMs: expect.any(Number), reviewMs: expect.any(Number) }, "Job review unavailable",
    ]]);
    const response = await check("retry");
    expect(response.status).toBe(200);
    expect(JSON.parse(response.headers.get("X-Fullshift-Conversion")!)).toEqual({
      name: "check_completed", id: expect.stringMatching(/^[a-f0-9]{40}$/),
    });
    for (const r of [failedCheck, response]) {
      expect(r.headers.get("server-timing")).toMatch(/^evidence;dur=\d+, model;dur=\d+, review;dur=\d+$/);
    }
    const review = await response.json();
    expect(provider).toHaveBeenCalledTimes(2);
    expect(review).toMatchObject({ basis: { pay: 21 }, siteState: null, approach: model.approach });
    expect(review.basis.maximum).toBeUndefined();
    expect(review.target).toBeUndefined();
    expect(review.flags).toBeUndefined();
    expect(vi.mocked(logger.info).mock.calls).toEqual([[
      { event: "job_review_completed", flags: ["target", "service_limit", "match"], clarification: false,
        overTenSeconds: false, compactReview: false, evidenceMs: expect.any(Number), modelMs: expect.any(Number), reviewMs: expect.any(Number) }, "Job review completed",
    ]]);
    await vi.waitFor(() => expect([...state.docs.values()].map(r => r.status).sort()).toEqual(["completed", "failed"]));
    expect([...state.docs.keys()].every(path => path.startsWith("privateJobChecks/"))).toBe(true);
    expect(JSON.stringify([...state.docs.values()])).not.toMatch(/tiles|\$21|Glare|private raw response|hourlyLimit/);
    for (const [path, row] of state.docs) {
      const record = await readJobCheck(path.split("/")[1]);
      expect(record?.task).toBe(task);
      if (row.status === "failed") {
        expect(record).toMatchObject({ advice: null, metadata: { source: "home", reason: "credits", providerStatus: 429 } });
      } else {
        expect(record?.advice).toEqual(review);
        expect(record?.metadata).toMatchObject({ source: "retry", notice: ADVICE_VERSION, model: "gpt-6.2-sol", effort: "low",
          inputTokens: 101, outputTokens: 42, cachedTokens: 33, reasoningTokens: 7, hasWage: true,
          flags: ["target", "service_limit", "match"], promptHash: expect.stringMatching(/^[a-f0-9]{64}$/) });
      }
    }
    const { links } = await createJobEmailLinks({ destination: "home", recipients: ["recipient@example.test"], label: "Test outreach" });
    emailLink = new URL(links[0]).hash.slice("#job-email=".length);
    // A closed tab must not discard an accepted check or trigger a second model call.
    const tab = new AbortController();
    provider.mockImplementationOnce((_url: string, { signal }: { signal: AbortSignal }) =>
      new Promise((_resolve, reject) => signal.addEventListener("abort", () => reject(signal.reason))));
    const inFlight = check("clarification", ADVICE_VERSION, task, tab.signal);
    const lastRow = () => [...state.docs.values()].find(row => row.source === "clarification");
    await vi.waitFor(() => expect(lastRow()?.status).toBe("pending"));
    const closed = expect(inFlight).rejects.toMatchObject({ name: "AbortError" });
    tab.abort();
    await closed;
    await vi.waitFor(() => expect(lastRow()).toMatchObject({ status: "failed", reason: "disconnected" }));
    const key = [...state.docs.keys()].find(path => state.docs.get(path)?.source === "clarification")!;
    expect(await readJobCheck(key.split("/")[1])).toMatchObject({ task, advice: null,
      outreach: { recipient: "recipient@example.test", label: "Test outreach" } });
    expect(JSON.stringify(provider.mock.calls)).not.toContain(emailLink);
    expect(JSON.stringify(provider.mock.calls)).not.toContain("recipient@example.test");
    expect(provider).toHaveBeenCalledTimes(3);

    vi.stubEnv("FIELD_ENCRYPTION_MASTER_KEY", "");
    provider.mockResolvedValueOnce(Response.json({ status: "completed", output: [
      { type: "message", content: [{ type: "output_text", text: JSON.stringify(model) }] },
    ] }));
    expect(await (await check()).json()).toEqual(review);
    await vi.waitFor(() => expect(logger.warn).toHaveBeenCalledWith(
      { event: "job_check_archive_failed", phase: "finish" }, expect.any(String)));
    expect(state.docs.size).toBe(4);
    expect(JSON.stringify([vi.mocked(logger.warn).mock.calls, vi.mocked(logger.info).mock.calls])).not.toContain(emailLink);
    expect(JSON.stringify(vi.mocked(logger.warn).mock.calls)).not.toMatch(/tiles|\$21|Glare/);

    // Exercise the actual HTTP boundary without an account, email, advertising or vendor calls.
    vi.stubEnv("FIELD_ENCRYPTION_MASTER_KEY", Buffer.alloc(32, 8).toString("base64"));
    vi.stubEnv("FULLSHIFT_ANALYTICS", "on");
    const context = { analytics: true, marketing: false, replay: false, page: "home", returning: false,
      visitor: "d16476b2-997c-420a-8c72-0a7ab38ab4fe", session: "ed113134-4f7f-422f-8253-f630844caae9",
      checkAdNotice: CHECK_AD_NOTICE, device: "mobile", tags: { source: "fb", medium: "paid_social", ad: packingAd } };
    provider.mockResolvedValueOnce(Response.json({ status: "completed", output: [
      { type: "message", content: [{ type: "output_text", text: JSON.stringify(model) }] },
    ] }));
    const fromAd = await post("http://127.0.0.1:" + address.port + "/api/job-check", {
      method: "POST", headers: { "Content-Type": "application/json", "X-Job-Check-Source": "home", ...VISITOR,
        "X-Fullshift-Visit": JSON.stringify(context) }, body: JSON.stringify({ consent: ADVICE_VERSION, task }),
    });
    expect(await fromAd.json()).toEqual(review);
    expect(fromAd.headers.get("X-Fullshift-Conversion")).toBeNull();
    await vi.waitFor(async () => expect((await listJobChecks()).rows)
      .toContainEqual(expect.objectContaining({ status: "completed", ad: packingAd })));
    expect(JSON.stringify(provider.mock.calls)).not.toContain(packingAd);

    // The short-check deadline used to discard slow replies. A real timeout
    // reports the stages and never starts a second inference on its own.
    const before = provider.mock.calls.length;
    provider.mockRejectedValueOnce(new DOMException(task, "TimeoutError"));
    const timeout = await check();
    expect(timeout.status).toBe(504);
    expect(timeout.headers.get("server-timing")).toMatch(/^evidence;dur=\d+, model;dur=\d+, review;dur=\d+$/);
    expect(provider).toHaveBeenCalledTimes(before + 1);
    expect(logger.warn).toHaveBeenCalledWith({
      event: "job_review_failed", timeout: true, reason: "timeout", compactReview: false,
      evidenceMs: expect.any(Number), modelMs: expect.any(Number), reviewMs: expect.any(Number),
    }, "Job review unavailable");
    expect(JSON.stringify(vi.mocked(logger.warn).mock.calls)).not.toContain(task);

    for (const [key, event] of state.docs) if (key.startsWith("websiteMeasurements/")) {
      expect(event).not.toHaveProperty("checkAdNotice");
      expect(JSON.stringify(event)).not.toContain("ceramic tiles");
    }
  } finally {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    server.close();
    server.closeAllConnections();
  }
});
