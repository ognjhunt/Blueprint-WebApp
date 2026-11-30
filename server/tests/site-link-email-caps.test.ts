// @vitest-environment node
/**
 * Owner decision 7 (2026-11-29): the emails a site's own job link sends to its address.
 * 1. While a job's address is unproven, "Your jobs" and fresh-link emails count against the per-address daily message
 *    caps the intake uses for the first job-link email (`admitIntakeMessage`); the per-job limits stay on top.
 * 2. A job whose first job-link email was held back by a cap is told so on its page, with "Email me my link"; the press
 *    sends only if the per-address cap allows, and otherwise says when to try again.
 * 3. An address already proven on another job, or the job's verified account, is exempt from those per-address caps.
 * OFFLINE: the real routes against the fake Firestore; email is a fake. Synthetic addresses only.
 */
import express from "express";
import { createServer, type Server } from "node:http";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sharedFakeFirestoreState as state } from "./helpers/fake-firestore";

vi.mock("../../client/src/lib/firebaseAdmin", async () => {
  const { sharedFakeFirestore, FAKE_FIELD_DELETE } = await import("./helpers/fake-firestore");
  return { default: { firestore: { FieldValue: { serverTimestamp: () => "SERVER_TIMESTAMP", delete: () => FAKE_FIELD_DELETE } } },
    dbAdmin: sharedFakeFirestore, authAdmin: null, storageAdmin: null };
});
vi.mock("../logger", () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }));
vi.mock("../utils/field-encryption", async importOriginal => {
  const actual = await importOriginal<typeof import("../utils/field-encryption")>();
  return { ...actual, decryptFieldValue: vi.fn(async (value: unknown) => typeof value === "string" || value == null
    ? String(value ?? "").replace(/^encrypted:/, "") : actual.decryptFieldValue(value as never)) };
});
vi.mock("../utils/email", () => ({ sendEmail: vi.fn(async () => ({ sent: true, provider: "resend", messageId: "accepted" })) }));
vi.mock("../utils/siteWalkthrough", async importOriginal => ({ ...await importOriginal<typeof import("../utils/siteWalkthrough")>(),
  savedWalkthrough: vi.fn(async () => ({ received: false, uploadState: "none", upload: { captureReceived: false, uploadState: "none" } })) }));

const { resetFreeTextScreeningForTests, useFreeTextRedactor } = await import("../utils/freeTextScreening");
const { default: briefRouter } = await import("../routes/site-task-brief");
const { buildJobSharedListing } = await import("../utils/jobSharedListing");
const { createCaptureUploadToken } = await import("../utils/captureUploadToken");
const { posterEmailKey } = await import("../utils/sitePoster");
const { admitIntakeMessage } = await import("../utils/betaAbuseCaps");
const { __resetDurableDailyCapsForTests } = await import("../utils/durableDailyCaps");

const AT = "2026-11-29T10:00:00.000Z";
const V7 = "2026-11-29.v7";
const ADDRESS = "poster@decision-seven.example.test";

function job(id: string, extra: Record<string, unknown> = {}, email = ADDRESS) {
  return {
    requestId: id, contact: { email: `encrypted:${email}` }, contactEmail: email,
    request: { buyerType: "site_operator", capture_mode: "self_capture", capture_region: "us", siteName: "encrypted:Tulsa",
      siteLocation: "encrypted:Tulsa", siteLocationMetadata: { country: "encrypted:US", state: "encrypted:Oklahoma", city: "encrypted:Tulsa" },
      description_authority: { granted: true, statement_version: V7, recorded_at_iso: AT }, consent_attestation: null },
    public_task_listing: buildJobSharedListing({ taskStatement: "Stack cartons onto the pallet", atIso: AT, descriptionStatementVersion: V7 }),
    poster_email_key: posterEmailKey(email), createdAt: AT, ...extra,
  };
}
const put = (id: string, value: Record<string, unknown>) => {
  state.docs.set(`inboundRequests/${id}`, value);
  state.docs.set(`siteTaskBriefs/${id}`, { requestId: id, summary: "Stack each carton onto the pallet at the end of the line.", confirmedAtIso: AT });
};
const ownerToken = (id: string) => createCaptureUploadToken({ requestId: id, captureId: `walkthrough-${id}`, sceneId: `site-${id}`, scope: "owner" });
const linkEmails = (id?: string) => [...state.docs.entries()].filter(([key]) => key.startsWith("captureOutbox/"))
  .map(([, value]) => value as Record<string, any>)
  .filter(row => ["your_jobs", "fresh_link"].includes(row.kind) && (!id || row.requestId === id));
const held = { schema_version: "intake_message_suppression.v1", kind: "task_received", reason: "recipient_daily_limit",
  day: AT.slice(0, 10), recorded_at_iso: AT };

let server: Server;
let base = "";
const realFetch = globalThis.fetch;
const csrf = { "content-type": "application/json", cookie: "csrf_token=d7-test", "x-csrf-token": "d7-test" };
const press = async (id: string, route: "your-jobs" | "fresh-link") => {
  const response = await realFetch(`${base}/api/site-task-brief/${ownerToken(id)}/${route}`, { method: "POST", headers: csrf, body: "{}" });
  return { status: response.status, body: await response.json() as Record<string, any> };
};
async function described(id: string) {
  const response = await realFetch(`${base}/api/site-task-brief/${ownerToken(id)}/status`);
  return ((await response.json()) as Record<string, any>).companyStatus?.described as Record<string, unknown> | undefined;
}

beforeEach(async () => {
  resetFreeTextScreeningForTests();
  useFreeTextRedactor(async () => []);
  state.docs.clear();
  __resetDurableDailyCapsForTests();
  vi.stubEnv("FIELD_ENCRYPTION_MASTER_KEY", Buffer.alloc(32, 7).toString("base64"));
  vi.stubEnv("FIELD_ENCRYPTION_KMS_KEY_NAME", "");
  vi.stubEnv("BLUEPRINT_DESCRIBED_JOB_NAME_CHECK", "off");
  vi.stubEnv("BLUEPRINT_JOB_SUMMARY_LINE", "off");
  const app = express();
  app.use(express.json());
  app.use("/api/site-task-brief", briefRouter);
  server = createServer(app);
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", () => resolve()));
  const address = server.address();
  base = `http://127.0.0.1:${typeof address === "object" && address ? address.port : 0}`;
});
afterEach(async () => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  await new Promise<void>((resolve, reject) => server.close(error => (error ? reject(error) : resolve())));
});

describe("rule 1: an unproven address's link emails count against the per-address daily caps", () => {
  it("five unproven jobs with one address: Your jobs and fresh-link presses stop at the per-address cap", async () => {
    for (let n = 1; n <= 5; n++) put(`flood-${n}`, job(`flood-${n}`));
    const answers = [];
    for (let n = 1; n <= 5; n++) for (const route of ["your-jobs", "fresh-link"] as const) answers.push(await press(`flood-${n}`, route));
    // The per-address cap (two a day) holds across both kinds and every job of the address.
    expect(linkEmails()).toHaveLength(2);
    const refused = answers.filter(answer => answer.status === 429);
    expect(refused).toHaveLength(8);
    for (const answer of refused) {
      expect(answer.body).toMatchObject({ ok: false, code: "link_email_daily_limit" });
      expect(answer.body.retryAfterSeconds).toBeGreaterThan(0);
      expect(JSON.stringify(answer.body)).not.toContain(ADDRESS);
    }
  });

  it("the first job-link email the intake sent counts too: an address with two today gets no more", async () => {
    for (const id of ["intake-1", "intake-2"]) expect((await admitIntakeMessage({ requestId: id, recipient: ADDRESS, kind: "confirmation" })).send).toBe(true);
    put("late", job("late"));
    expect((await press("late", "your-jobs")).status).toBe(429);
    expect((await press("late", "fresh-link")).status).toBe(429);
    expect(linkEmails()).toEqual([]);
  });

  it("the per-job limits stay: a second press in the same slot sends nothing more and is not charged again", async () => {
    put("one", job("one"));
    expect((await press("one", "your-jobs")).status).toBe(202);
    expect((await press("one", "your-jobs")).status).toBe(202);
    expect(linkEmails("one")).toHaveLength(1);
    put("two", job("two"));
    expect((await press("two", "fresh-link")).status).toBe(202);
    expect(linkEmails()).toHaveLength(2);
  });
});

describe("rule 2: a job whose first job-link email was held", () => {
  it("its status says so, the press sends the link while the cap allows, and the page then says it was sent", async () => {
    put("third", job("third", { intake_message_suppression: held }));
    expect(await described("third")).toMatchObject({ posted: true, listed: false, waiting: "proof", linkEmailHeld: true });
    const sent = await press("third", "fresh-link");
    expect(sent.status).toBe(202);
    expect(linkEmails("third")).toHaveLength(1);
    expect((await described("third"))?.linkEmailHeld).toBeUndefined();
  });

  it("at the cap the press sends nothing and says when to try again", async () => {
    for (const id of ["first", "second"]) expect((await admitIntakeMessage({ requestId: id, recipient: ADDRESS, kind: "confirmation" })).send).toBe(true);
    put("third", job("third", { intake_message_suppression: held }));
    const refused = await press("third", "fresh-link");
    expect(refused.status).toBe(429);
    expect(refused.body.retryAfterSeconds).toBeGreaterThan(0);
    expect(linkEmails("third")).toEqual([]);
    expect((await described("third"))?.linkEmailHeld).toBe(true);
  });
});

describe("rule 3: a proven address and a verified account are not capped", () => {
  it("an address proven on another job: every job of it gets its emails past the cap", async () => {
    put("proven", job("proven", { poster_email_proof: { key: posterEmailKey(ADDRESS), proven_at_iso: AT } }));
    for (let n = 1; n <= 3; n++) put(`more-${n}`, job(`more-${n}`));
    for (let n = 1; n <= 3; n++) for (const route of ["your-jobs", "fresh-link"] as const) expect((await press(`more-${n}`, route)).status).toBe(202);
    expect(linkEmails()).toHaveLength(6);
  });

  it("a proof recorded for another address, or on an internal test job, does not exempt this one", async () => {
    put("other", job("other", { poster_email_proof: { key: posterEmailKey("someone-else@decision-seven.example.test"), proven_at_iso: AT } },
      "someone-else@decision-seven.example.test"));
    put("test-job", job("test-job", { poster_email_proof: { key: posterEmailKey(ADDRESS), proven_at_iso: AT },
      internal_test: { label: "fixture", footage_id: "f-1" } }));
    for (let n = 1; n <= 3; n++) put(`plain-${n}`, job(`plain-${n}`));
    for (let n = 1; n <= 3; n++) await press(`plain-${n}`, "your-jobs");
    expect(linkEmails()).toHaveLength(2);
  });

  it("the job's verified account: not capped", async () => {
    for (let n = 1; n <= 3; n++) put(`acct-${n}`, job(`acct-${n}`, { account_owner_uid: "uid-site", poster_account_verified: true }));
    for (let n = 1; n <= 3; n++) for (const route of ["your-jobs", "fresh-link"] as const) expect((await press(`acct-${n}`, route)).status).toBe(202);
    expect(linkEmails()).toHaveLength(6);
  });

  it("an account that has not verified its email is capped like any unproven address", async () => {
    for (let n = 1; n <= 3; n++) put(`unverified-${n}`, job(`unverified-${n}`, { account_owner_uid: "uid-site" }));
    for (let n = 1; n <= 3; n++) await press(`unverified-${n}`, "your-jobs");
    expect(linkEmails()).toHaveLength(2);
  });
});

describe("rule 3 at the intake's first job-link email", () => {
  it("the intake's check: a verified account, or an address proven on another job, is proven; a typed address alone is not", async () => {
    const { siteAddressProven } = await import("../utils/betaAbuseCaps");
    expect(await siteAddressProven(ADDRESS)).toBe(false);
    expect(await siteAddressProven(ADDRESS, { verifiedAccount: true })).toBe(true);
    put("proven", job("proven", { poster_email_proof: { key: posterEmailKey(ADDRESS), proven_at_iso: AT } }));
    expect(await siteAddressProven(ADDRESS)).toBe(true);
    expect(await siteAddressProven(` ${ADDRESS.toUpperCase()} `)).toBe(true);
    expect(await siteAddressProven("someone-else@decision-seven.example.test")).toBe(false);
  });
});
