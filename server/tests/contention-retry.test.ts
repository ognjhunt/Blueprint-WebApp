// @vitest-environment node
/** Firestore contention is absorbed by a retry before anyone sees an error (stress test, 2026-12-08). */
import { createServer, type Server } from "node:http";
import express from "express";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sharedFakeFirestore, sharedFakeFirestoreState } from "./helpers/fake-firestore";

vi.mock("../../client/src/lib/firebaseAdmin", async () => {
  const { sharedFakeFirestore, FAKE_FIELD_DELETE } = await import("./helpers/fake-firestore");
  return { default: { firestore: { FieldValue: { serverTimestamp: () => "SERVER_TIMESTAMP", delete: () => FAKE_FIELD_DELETE } } },
    dbAdmin: sharedFakeFirestore };
});
const warn = vi.fn();
vi.mock("../logger", () => ({ logger: { info: vi.fn(), warn: (...args: unknown[]) => warn(...args), error: vi.fn(), debug: vi.fn() } }));

const { isContentionError, retryOnContention, errorForLog } = await import("../utils/contentionRetry");
const { saveJobFactTap, readJobFacts } = await import("../utils/jobFacts");
const router = (await import("../routes/job-facts")).default;
const { createCaptureUploadToken } = await import("../utils/captureUploadToken");

const aborted = () => Object.assign(new Error("10 ABORTED: Too much contention on these documents. Please try again."), { code: 10 });
const noSleep = async () => undefined;

describe("isContentionError", () => {
  it("knows ABORTED, code 10 and the word contention, and nothing else", () => {
    expect(isContentionError({ code: 10 })).toBe(true);
    expect(isContentionError(new Error("Too much contention on these documents"))).toBe(true);
    expect(isContentionError(new Error("10 ABORTED: x"))).toBe(true);
    expect(isContentionError(new Error("permission denied"))).toBe(false);
    expect(isContentionError(Object.assign(new Error("x"), { code: 5 }))).toBe(false);
    expect(isContentionError(null)).toBe(false);
  });
  it("logs the kind of an error, never its text", () => {
    expect(JSON.stringify(errorForLog(Object.assign(new Error("12 Main St, Acme"), { code: 10 })))).not.toContain("Main");
  });
});

describe("retryOnContention", () => {
  it("retries contention up to two more times with a pause, then throws", async () => {
    const sleeps: number[] = [];
    const run = vi.fn(async () => { throw aborted(); });
    await expect(retryOnContention(run, { sleep: async ms => { sleeps.push(ms); }, random: () => 0.5 })).rejects.toThrow("ABORTED");
    expect(run).toHaveBeenCalledTimes(3);
    expect(sleeps).toEqual([100, 200]);
  });
  it("answers after one abort, and does not retry any other error", async () => {
    let calls = 0;
    expect(await retryOnContention(async () => { calls += 1; if (calls === 1) throw aborted(); return "saved"; }, { sleep: noSleep })).toBe("saved");
    const refused = vi.fn(async () => { throw new Error("refused"); });
    await expect(retryOnContention(refused, { sleep: noSleep })).rejects.toThrow("refused");
    expect(refused).toHaveBeenCalledTimes(1);
  });
});

describe("a tap saved under contention", () => {
  let server: Server;
  let baseUrl = "";
  const realRun = sharedFakeFirestore.runTransaction.bind(sharedFakeFirestore);
  beforeEach(async () => {
    sharedFakeFirestoreState.docs.clear();
    sharedFakeFirestoreState.docs.set("inboundRequests/req-1", { requestId: "req-1", request: { buyerType: "site_operator" } });
    const app = express();
    app.use(express.json());
    app.use("/api/job-facts", router);
    server = createServer(app);
    await new Promise<void>(resolve => server.listen(0, "127.0.0.1", () => resolve()));
    const address = server.address();
    baseUrl = `http://127.0.0.1:${typeof address === "object" && address ? address.port : 0}`;
    warn.mockClear();
  });
  afterEach(async () => {
    (sharedFakeFirestore as any).runTransaction = realRun;
    await new Promise<void>(resolve => server.close(() => resolve()));
  });
  const failFirst = (times: number) => {
    let left = times;
    (sharedFakeFirestore as any).runTransaction = (fn: never) => { if (left > 0) { left -= 1; return Promise.reject(aborted()); } return realRun(fn); };
  };

  it("is saved when the store aborts once", async () => {
    failFirst(1);
    const stored = await saveJobFactTap("req-1", { key: "weight", code: "5_15kg" } as never);
    expect(stored).toMatchObject({ weight: "5_15kg" });
    expect(readJobFacts(sharedFakeFirestoreState.docs.get("inboundRequests/req-1"))).toMatchObject({ weight: "5_15kg" });
  });

  it("answers 503 job_facts_unavailable only when every try aborts", async () => {
    const send = () => fetch(`${baseUrl}/api/job-facts/${createCaptureUploadToken({ requestId: "req-1", captureId: "walkthrough-req-1", sceneId: "site-req-1" })}`,
      { method: "POST", body: JSON.stringify({ key: "weight", code: "5_15kg" }),
        headers: { "content-type": "application/json", cookie: "csrf_token=jf", "x-csrf-token": "jf" } });
    failFirst(1);
    expect((await send()).status).toBe(200);
    failFirst(3);
    const refused = await send();
    expect(refused.status).toBe(503);
    expect((await refused.json()).code).toBe("job_facts_unavailable");
  });
});
