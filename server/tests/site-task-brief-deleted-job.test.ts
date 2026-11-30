// @vitest-environment node
/**
 * A genuine owner link to a job whose records Blueprint deleted (retention), or to an id that never existed (stress test
 * I-12, owner-approved 2026-11-30): no route writes anything for it again, and none answers 503 for want of the job.
 * The real router against the fake Firestore; the email transport is counted and nothing leaves.
 */
import express from "express";
import { createServer, type Server } from "node:http";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { sharedFakeFirestoreState as state } from "./helpers/fake-firestore";

const seams = vi.hoisted(() => ({ sendEmail: vi.fn(async () => ({ sent: true, provider: "resend", messageId: "accepted" })) }));
vi.mock("../../client/src/lib/firebaseAdmin", async () => {
  const { sharedFakeFirestore, FAKE_FIELD_DELETE, fakeArrayUnion } = await import("./helpers/fake-firestore");
  return {
    dbAdmin: sharedFakeFirestore, storageAdmin: null, authAdmin: null,
    default: { firestore: { FieldValue: {
      serverTimestamp: () => new Date().toISOString(), delete: () => FAKE_FIELD_DELETE,
      arrayUnion: (...items: unknown[]) => fakeArrayUnion(...items), increment: (n: number) => n,
    } } },
  };
});
vi.mock("../utils/email", () => ({ sendEmail: seams.sendEmail }));
vi.mock("../agents/runtime", () => ({ runAgentTask: vi.fn(() => { throw new Error("No model calls here"); }) }));

const HEX64 = "a".repeat(64);
type Route = { method: string; path: string; body?: unknown };
const ROUTES: Record<string, Route> = {
  "GET brief": { method: "GET", path: "" },
  "GET clarification": { method: "GET", path: "/clarification" },
  "GET follow-up": { method: "GET", path: "/follow-up" },
  "GET film-link": { method: "GET", path: "/film-link" },
  "GET items": { method: "GET", path: "/items" },
  "GET measurements": { method: "GET", path: "/measurements" },
  "POST run-closure": { method: "POST", path: "/run-closure", body: { decision: "conservative_abstention", confirmed: true } },
  "POST clarification": { method: "POST", path: "/clarification", body: { revision: HEX64, explanation: "About ten a minute." } },
  "POST task-target-choice": { method: "POST", path: "/task-target-choice", body: { questionDigest: `sha256:${HEX64}`, choice: { kind: "none_of_these" } } },
  "POST success-thresholds": { method: "POST", path: "/success-thresholds", body: { decision: "confirm" } },
  "POST clarifications": { method: "POST", path: "/clarifications", body: { alias: "A", questionId: HEX64, answer: "About ten a minute." } },
  "POST follow-up": { method: "POST", path: "/follow-up", body: { questionId: "success_target", answer: "Every carton on the cart." } },
  "POST film-link/send": { method: "POST", path: "/film-link/send", body: { channel: "email", to: "filmer@example.test" } },
  "POST your-jobs": { method: "POST", path: "/your-jobs", body: {} },
  "POST description-consent": { method: "POST", path: "/description-consent", body: { statementVersion: "2026-11-29.v7" } },
  "POST summary-line/remove": { method: "POST", path: "/summary-line/remove", body: { key: HEX64 } },
  "POST task-statement": { method: "POST", path: "/task-statement", body: { summary: "Move every carton to the cart." } },
  "POST confirm": { method: "POST", path: "/confirm", body: { confirmedBy: "site", summary: "Move every carton to the cart." } },
  "POST items": { method: "POST", path: "/items", body: { label: "Carton" } },
  "DELETE items": { method: "DELETE", path: "/items/item-1" },
  "PUT measurements": { method: "PUT", path: "/measurements", body: { revision: null, readings: [] } },
};

let server: Server | undefined, base = "";
const csrf = { "content-type": "application/json", cookie: "csrf_token=del-test", "x-csrf-token": "del-test" };

beforeAll(async () => {
  vi.stubEnv("FIELD_ENCRYPTION_KMS_KEY_NAME", "");
  vi.stubEnv("FIELD_ENCRYPTION_MASTER_KEY", Buffer.alloc(32, 7).toString("base64"));
  vi.stubEnv("PIPELINE_SYNC_TOKEN", "fixture-pipeline-sync-secret");
  const { default: brief } = await import("../routes/site-task-brief");
  const app = express();
  app.use(express.json());
  app.use("/api/site-task-brief", brief);
  server = createServer(app);
  await new Promise<void>(resolve => server!.listen(0, "127.0.0.1", resolve));
  base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
});
afterAll(async () => {
  if (server) await new Promise<void>((resolve, reject) => server!.close(error => error ? reject(error) : resolve()));
  vi.unstubAllEnvs();
});
beforeEach(() => { state.docs.clear(); seams.sendEmail.mockClear(); });

describe("a genuine link to a job that is not there", () => {
  it.each(["deleted-job", "never-existed-job"])("writes nothing on any route, sends nothing, and never answers 503 (%s)", async id => {
    // Another job's records, which nothing here may touch.
    state.docs.set("inboundRequests/other-job", { requestId: "other-job", contact: { email: "other@example.test" } });
    const before = JSON.stringify([...state.docs.entries()].sort());
    const { captureUploadUrlFor } = await import("../utils/captureUploadToken");
    const token = captureUploadUrlFor(id, "owner").split("/capture-upload/")[1];
    const answers: Record<string, number> = {};
    for (const [name, route] of Object.entries(ROUTES)) {
      const response = await fetch(`${base}/api/site-task-brief/${token}${route.path}`, { method: route.method, headers: csrf,
        ...(route.body === undefined ? {} : { body: JSON.stringify(route.body) }) });
      answers[name] = response.status;
    }
    await new Promise(resolve => setTimeout(resolve, 30));
    expect(JSON.stringify([...state.docs.entries()].sort()), JSON.stringify(answers)).toBe(before);
    expect(seams.sendEmail).not.toHaveBeenCalled();
    expect(Object.entries(answers).filter(([, status]) => status >= 500)).toEqual([]);
    expect(answers["GET clarification"]).toBe(404);
    expect(answers["POST film-link/send"]).toBe(404);
    // "Your jobs" answers the same whatever happens, so it tells nobody whether a job is there.
    expect(answers["POST your-jobs"]).toBe(202);
  });
});
