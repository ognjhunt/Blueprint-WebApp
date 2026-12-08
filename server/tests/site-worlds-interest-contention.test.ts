// @vitest-environment node
/** A company's application lost under contention (stress test, 2026-12-08): retried, then 503; genuine refusals stay 409. */
import { createServer, type Server } from "node:http";
import express from "express";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const seams = vi.hoisted(() => ({ record: vi.fn(), warn: vi.fn() }));
vi.mock("../../client/src/lib/firebaseAdmin", async () => {
  const { sharedFakeFirestore, FAKE_FIELD_DELETE } = await import("./helpers/fake-firestore");
  return { default: { firestore: { FieldValue: { serverTimestamp: () => "SERVER_TIMESTAMP", delete: () => FAKE_FIELD_DELETE } } }, dbAdmin: sharedFakeFirestore };
});
vi.mock("../logger", () => ({ logger: { info: vi.fn(), warn: seams.warn, error: vi.fn(), debug: vi.fn() } }));
vi.mock("../middleware/verifyFirebaseToken", () => ({ default: (_req: unknown, res: express.Response, next: () => void) => {
  res.locals.firebaseUser = { uid: "u1", email: "ops@acme-robots.example", email_verified: true }; next(); } }));
vi.mock("../middleware/csrf", () => ({ csrfProtection: (_req: unknown, _res: unknown, next: () => void) => next() }));
vi.mock("../utils/robotTeamEarlyAccess", () => ({ accessRecordId: () => "company-1",
  getAccessRecordForEmail: async () => ({ status: "approved", partnerRole: "deployment" }) }));
vi.mock("../utils/companyTerms", async importOriginal => ({ ...await importOriginal<typeof import("../utils/companyTerms")>(), companyMaySeeJobs: () => true }));
vi.mock("../utils/companyAnswer", async importOriginal => ({ ...await importOriginal<typeof import("../utils/companyAnswer")>(),
  recordCompanyAnswer: seams.record }));

const { default: router } = await import("../routes/site-worlds");
const { COMPANY_RESPONSE_STATEMENT_VERSION } = await import("../../client/src/lib/companyResponses");

let server: Server;
let base = "";
const aborted = () => Object.assign(new Error("10 ABORTED: Too much contention"), { code: 10 });
const apply = () => fetch(`${base}/api/site-worlds/tasks/job-1/interest`, { method: "POST", headers: { "content-type": "application/json" },
  body: JSON.stringify({ state: "interested", inputs: "We palletize cartons like these.", statementVersion: COMPANY_RESPONSE_STATEMENT_VERSION }) });

beforeAll(async () => {
  const app = express();
  app.use(express.json());
  app.use("/api/site-worlds", router);
  server = createServer(app);
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", () => resolve()));
  base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
});
afterAll(async () => { await new Promise<void>(resolve => server.close(() => resolve())); });
beforeEach(() => { seams.record.mockReset(); seams.warn.mockReset(); });

describe("POST /api/site-worlds/tasks/:taskId/interest under contention", () => {
  it("saves after one abort", async () => {
    seams.record.mockRejectedValueOnce(aborted()).mockResolvedValue({ ok: true });
    expect((await apply()).status).toBe(200);
    expect(seams.record).toHaveBeenCalledTimes(2);
  });
  it("answers 503 with the try-again words after three aborts, and logs the kind only", async () => {
    seams.record.mockRejectedValue(aborted());
    const response = await apply();
    expect(response.status).toBe(503);
    expect((await response.json()).error).toBe("Your response could not be saved just now. Try again.");
    expect(seams.record).toHaveBeenCalledTimes(3);
    expect(seams.warn).toHaveBeenCalled();
    expect(JSON.stringify(seams.warn.mock.calls)).not.toContain("Too much contention");
  });
  it("keeps 409 for a refusal and for any other error", async () => {
    seams.record.mockResolvedValueOnce({ ok: false, error: "This job is closed." });
    expect((await apply()).status).toBe(409);
    seams.record.mockRejectedValueOnce(new Error("boom"));
    expect((await apply()).status).toBe(409);
    expect(seams.record).toHaveBeenCalledTimes(2);
  });
});
