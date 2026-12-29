// @vitest-environment node
/**
 * The job check has no limit of its own (owner, 2026-12-18), so someone is told when it is down for everyone because the
 * OpenAI account's money or quota ran out, and when it is being run far more than people would. Nobody is refused.
 */
import express from "express";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";

const seams = vi.hoisted(() => ({ alert: vi.fn(async () => ({ sent: true })), advice: vi.fn() }));
vi.mock("../logger", () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }));
vi.mock("../utils/opsProcessAlerts", () => ({ sendRateLimitedOpsAlert: seams.alert }));
vi.mock("../utils/jobAdvice", async importOriginal => ({ ...await importOriginal<typeof import("../utils/jobAdvice")>(),
  getJobAdvice: seams.advice, reviewFailure: (error: Error) => ({ reason: error.message }) }));
vi.mock("../utils/jobCheckArchive", () => ({ beginJobCheck: () => ({ id: "check", flags: new Set(), telemetry: {}, finish: async () => undefined }) }));
vi.mock("../utils/jobCheckVideo", () => ({ JobCheckVideoRefused: class extends Error {}, admitJobCheckVideoTry: vi.fn(),
  claimJobCheckVideo: vi.fn(), deleteJobCheckVideo: vi.fn(), jobCheckVideoReading: vi.fn(), jobCheckVideoStatus: vi.fn(), storeJobCheckVideo: vi.fn() }));
vi.mock("../utils/measurement", () => ({ checkAttribution: () => null, recordOutcome: vi.fn() }));
vi.mock("../utils/taskUpdateRuntime", () => ({ productionUpdatesEnabled: () => true, managedIntakeEnabled: () => false }));
vi.mock("../utils/openaiApiHost", () => ({ getUsableOpenAiApiKey: () => "test-key", OPENAI_API_BASE_URL: "http://unused" }));

const { default: router } = await import("../routes/job-advice");
const { ADVICE_VERSION } = await import("../../client/src/lib/jobAdvice");
const task = "One person packs pre-sorted T-shirts into mailers. We need 350 per shift without hiring.";

let server: Server;
let base = "";
beforeAll(async () => {
  const app = express();
  app.use(express.json());
  app.use("/api/job-check", router);
  server = createServer(app);
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", () => resolve()));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/job-check`;
});
afterAll(async () => { server.closeAllConnections(); await new Promise<void>(resolve => server.close(() => resolve())); });
beforeEach(() => { vi.stubEnv("SLACK_WEBHOOK_URL", "https://hooks.invalid/x"); seams.alert.mockClear(); seams.advice.mockReset().mockResolvedValue({ ok: true }); });
const check = () => fetch(base, { method: "POST", headers: { "content-type": "application/json" },
  body: JSON.stringify({ task, consent: ADVICE_VERSION }) }).then(response => response.status);

it.each(["quota", "credits"])("tells ops when the check is down for every visitor (%s), with none of their words", async reason => {
  seams.advice.mockRejectedValue(new Error(reason));
  expect(await check()).toBe(503);
  expect(seams.alert).toHaveBeenCalledExactlyOnceWith("job_check_provider_exhausted", expect.stringContaining(reason));
  expect(JSON.stringify(seams.alert.mock.calls)).not.toContain("mailers");
});

it("says nothing for an ordinary failure", async () => {
  seams.advice.mockRejectedValue(new Error("rate_limit"));
  expect(await check()).toBe(503);
  expect(seams.alert).not.toHaveBeenCalled();
});

it("tells ops of more than 500 checks in an hour, and still answers every one", async () => {
  const statuses = new Set<number>();
  for (let i = 0; i < 520; i += 1) statuses.add(await check());
  expect([...statuses]).toEqual([200]);
  expect(seams.alert).toHaveBeenCalledWith("job_check_volume", expect.stringContaining("500"));
  expect(JSON.stringify(seams.alert.mock.calls)).not.toContain("mailers");
}, 60_000);
