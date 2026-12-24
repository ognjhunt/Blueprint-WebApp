// @vitest-environment node
/**
 * The sign-in link route's new asks (C-3, X-21, owner-approved 2026-11-30), in a file of their own so the route's limit of
 * five asks a minute per address (`applyLimiter`) starts empty: a link that opens the job its page names, and "Email me a
 * new sign-in link" sent with a used or expired link instead of an address.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import express from "express";
import { createServer, type Server } from "node:http";
import { sharedFakeFirestoreState as state } from "./helpers/fake-firestore";

const auth = vi.hoisted(() => ({ getUserByEmail: vi.fn(), createUser: vi.fn(), createCustomToken: vi.fn(), updateUser: vi.fn(), revokeRefreshTokens: vi.fn() }));
vi.mock("../../client/src/lib/firebaseAdmin", async () => ({ dbAdmin: (await import("./helpers/fake-firestore")).sharedFakeFirestore,
  authAdmin: auth, storageAdmin: null, default: { firestore: { FieldValue: { serverTimestamp: () => "SERVER_TIMESTAMP" } } } }));
// A sign-in link also starts its own send as it is queued (`outbox-delivery-order.test.ts`). Here the test drives delivery.
vi.mock("../utils/captureOutbox", async importOriginal => ({ ...await importOriginal<typeof import("../utils/captureOutbox")>(),
  deliverOutboxRow: vi.fn(async () => undefined) }));
vi.mock("../logger", () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }));

const { createAccountSignInToken, verifyAccountSignInToken } = await import("../utils/request-review-auth");
const { accessRecordId } = await import("../utils/robotTeamEarlyAccess");
const { default: router, signInLinkRequestSchema } = await import("../routes/robot-team-access");
const { csrfProtection } = await import("../middleware/csrf");

const email = "team@robot.example";
const id = accessRecordId(email);
const approved = { name: "Team Person", email, company: "Robot Co", website: null, status: "approved",
  appliedAtIso: "2026-11-01T00:00:00.000Z", updatedAtIso: "2026-11-02T00:00:00.000Z", decidedAtIso: "2026-11-02T00:00:00.000Z",
  decidedBy: "ops@example.com", decisionNote: null };
const outbox = () => [...state.docs.entries()].filter(([key]) => key.startsWith("captureOutbox/"))
  .map(([, row]) => row as { kind: string; to: string; subject: string; body: string });
const linkFrom = (body: string) => decodeURIComponent(/\/sign-in\?link=(\S+)/.exec(body)![1]);

beforeEach(() => {
  state.docs.clear(); vi.clearAllMocks();
  vi.stubEnv("BLUEPRINT_REQUEST_REVIEW_TOKEN_SECRET", "test-sign-in-link-secret");
  state.docs.set(`robotTeamAccess/${id}`, structuredClone(approved) as never);
});
afterEach(() => vi.unstubAllEnvs());

describe("the sign-in link route's job and new-link asks", () => {
  let server: Server, base: string;
  beforeEach(async () => {
    const app = express(); app.use(express.json()); app.use(csrfProtection); app.use("/api/robot-team-access", router);
    server = createServer(app);
    await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
    base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  });
  afterEach(async () => { await new Promise<void>(resolve => server.close(() => resolve())); });
  const post = (path: string, body: unknown) => fetch(`${base}/api/robot-team-access/${path}`, { method: "POST",
    headers: { "content-type": "application/json", cookie: "csrf_token=proof", "x-csrf-token": "proof" }, body: JSON.stringify(body) });

  it("names the job a sign-in page's next is, and only a job's page", async () => {
    await post("sign-in-link", { email, next: "/jobs/req-e2" });
    expect(verifyAccountSignInToken(linkFrom(outbox()[0].body))).toMatchObject({ job: "req-e2" });
    // Five asks a minute per address in all (`applyLimiter`): this test makes three, the next two.
    for (const next of ["/contact/robot-team", "https://outside.example/jobs/x"]) {
      for (const key of [...state.docs.keys()]) if (key.startsWith("captureOutbox/")) state.docs.delete(key);
      expect((await post("sign-in-link", { email, next })).status).toBe(202);
      expect(outbox().map(row => verifyAccountSignInToken(linkFrom(row.body))?.job)).toEqual([undefined]);
    }
  });

  it("answers a new link asked with an old one the same for any link, and wants an address or a link, not both", async () => {
    const used = createAccountSignInToken({ email, sourceId: id, revision: approved.decidedAtIso, job: "req-e2" }, 7 * 24 * 3600);
    const known = await post("sign-in-link", { link: used, next: "/jobs/req-e2" });
    const unknown = await post("sign-in-link", { link: "not-a-link-we-made" });
    expect(known.status).toBe(202);
    expect({ status: unknown.status, body: await unknown.json() }).toEqual({ status: 202, body: await known.json() });
    expect(outbox().map(row => row.to)).toEqual([email]);
    // An address or a link, never both, never neither; a job path only as a job's page.
    const ok = (body: unknown) => signInLinkRequestSchema.safeParse(body).success;
    expect([ok({ email }), ok({ link: used }), ok({ email, link: used }), ok({}), ok({ email, next: "/jobs/req-e2" }), ok({ email, extra: 1 })])
      .toEqual([true, true, false, false, true, false]);
    const { signInLinkJobOf } = await import("../utils/companySignInLink");
    expect(["/jobs/req-e2", "/jobs/../admin", "/contact/robot-team", "https://outside.example/jobs/x", undefined].map(signInLinkJobOf))
      .toEqual(["req-e2", null, null, null, null]);
  });
});
