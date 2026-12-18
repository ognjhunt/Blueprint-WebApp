// @vitest-environment node
import { once } from "node:events";
import express from "express";
import { expect, it, vi } from "vitest";
import { ADVICE_VERSION } from "../../client/src/lib/jobAdvice";
import { logger } from "../logger";
import router from "../routes/job-advice";

vi.mock("../logger", () => ({ logger: { info: vi.fn(), warn: vi.fn() } }));
vi.mock("../utils/taskUpdateRuntime", () => ({ productionUpdatesEnabled: () => true }));
vi.mock("../utils/durableDailyCaps", () => ({ consumeDailyCaps: async () => ({ allowed: true }) }));

// A provider credit failure was observed in production. Recreate the failure
// class only, using invented inputs. A retry must be a fresh customer action.
it("recovers after exhausted credits and logs only fixed labels for discarded inputs", async () => {
  const task = "We are based in Arizona. At a customer site we inspect ceramic tiles. Pay is $21 per hour.";
  const post = globalThis.fetch;
  const app = express().use(express.json()).use("/api/job-check", router);
  const server = app.listen(0, "127.0.0.1");
  try {
    await once(server, "listening");
    const address = server.address();
    if (!address || typeof address === "string") throw Error("Missing test port");
    const check = () => post("http://127.0.0.1:" + address.port + "/api/job-check", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ consent: ADVICE_VERSION, task }),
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
      .mockResolvedValueOnce(Response.json({ status: "completed", output: [
        { type: "message", content: [{ type: "output_text", text: JSON.stringify(model) }] },
      ] }));
    vi.stubEnv("OPENAI_API_KEY", "test-only");
    vi.stubEnv("OPENAI_BASE_URL", "");
    vi.stubGlobal("fetch", provider);

    expect((await check()).status).toBe(503);
    expect(provider).toHaveBeenCalledTimes(1);
    expect(vi.mocked(logger.warn).mock.calls).toEqual([[
      { event: "job_review_failed", timeout: false, reason: "credits", providerStatus: 429 }, "Job review unavailable",
    ]]);
    const response = await check();
    expect(response.status).toBe(200);
    const review = await response.json();
    expect(provider).toHaveBeenCalledTimes(2);
    expect(review).toMatchObject({ basis: { pay: 21 }, siteState: null, approach: model.approach });
    expect(review.basis.maximum).toBeUndefined();
    expect(review.target).toBeUndefined();
    expect(review.flags).toBeUndefined();
    expect(vi.mocked(logger.info).mock.calls).toEqual([[
      { event: "job_review_completed", flags: ["target", "service_limit", "match"], clarification: false,
        overTenSeconds: false }, "Job review completed",
    ]]);
  } finally {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    server.close();
    server.closeAllConnections();
  }
});
