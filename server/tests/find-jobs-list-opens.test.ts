// @vitest-environment node
import express from "express";
import { createHash } from "node:crypto";
import { createServer, type Server } from "node:http";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sharedFakeFirestoreState as state } from "./helpers/fake-firestore";
import { currentTermsAcceptance } from "./helpers/sharedJob";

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
const seams = vi.hoisted(() => ({
  tokens: new Map<string, { uid: string; email: string }>(),
  received: false,
  redactorCalls: 0,
}));
vi.mock("../utils/robotTeamLibraryAccess", async () => {
  const { sharedFakeFirestore } = await import("./helpers/fake-firestore");
  const { accessRecordId } = await import("../utils/robotTeamEarlyAccess");
  const viewerFor = async (req: express.Request) => {
    const account = seams.tokens.get(String(req.headers.authorization ?? "").replace(/^Bearer /, ""));
    if (!account) return { access: { status: "none", signedIn: false, emailVerified: false, allowed: false, staff: false }, viewer: null };
    const companyId = accessRecordId(account.email);
    const record = (await sharedFakeFirestore.collection("robotTeamAccess").doc(companyId).get()).data();
    const { companyMaySeeJobs } = await import("../utils/companyTerms");
    const staff = account.email.endsWith("@blueprint.example");
    // Staff are admitted to the library as staff, with no company approval of their own (`resolveViewerAccess`).
    return { access: { status: staff ? "approved" : record?.status ?? "none", signedIn: true, emailVerified: true,
      allowed: staff || companyMaySeeJobs(record), staff },
      viewer: { uid: account.uid, email: account.email, companyId, staff } };
  };
  return { companyViewerForRequest: viewerFor, libraryAccessForRequest: async (req: express.Request) => (await viewerFor(req)).access };
});
vi.mock("../middleware/verifyFirebaseToken", () => ({ default: (req: express.Request, res: express.Response, next: () => void) => {
  const account = seams.tokens.get(String(req.headers.authorization ?? "").replace(/^Bearer /, ""));
  res.locals.firebaseUser = account ? { uid: account.uid, email: account.email, email_verified: true } : undefined;
  next();
} }));
vi.mock("../utils/email", () => ({ sendEmail: vi.fn(async () => ({ sent: true, provider: "resend", messageId: "accepted" })) }));
vi.mock("../utils/siteWalkthrough", async importOriginal => ({ ...await importOriginal<typeof import("../utils/siteWalkthrough")>(),
  savedWalkthrough: vi.fn(async () => ({ received: seams.received, uploadState: seams.received ? "processing_ready" : "none" })) }));

const { resetFreeTextScreeningForTests, useFreeTextRedactor } = await import("../utils/freeTextScreening");
const { default: worldsRouter } = await import("../routes/site-worlds");
const { buildJobSharedListing } = await import("../utils/jobSharedListing");
const { posterEmailKey } = await import("../utils/sitePoster");
const { posterProven } = await import("../utils/describedJob");

/**
 * Find jobs and the job page agree (owner, 2026-12-02, "post and done": a job is listed as it is posted, before its
 * poster opens any email, and says "Poster's email not verified yet"). Every job `GET /api/site-worlds/tasks` returns
 * for a viewer opens on `GET /api/site-worlds/jobs/:id` for that same viewer: an approved company, and Blueprint staff,
 * who the library admits as staff with no company approval of their own.
 */
const AT = "2026-11-29T10:00:00.000Z";
const V7 = "2026-11-29.v7";
const sha = (email: string) => createHash("sha256").update(email.trim().toLowerCase()).digest("hex");
const SITE_EMAIL = "owner@site-plant.example";
function job(id: string, extra: Record<string, unknown> = {}) {
  return {
    requestId: id,
    contact: { email: `encrypted:${SITE_EMAIL}`, firstName: "encrypted:Pat", lastName: "encrypted:Poster", company: "encrypted:Capsule Works", phone: "+1 415 555 0134" },
    contactEmail: SITE_EMAIL,
    request: { buyerType: "site_operator", capture_mode: "self_capture", capture_region: "us", siteName: "encrypted:1 Harbor St, Baltimore",
      siteLocation: "encrypted:1 Harbor St, Baltimore", siteLocationMetadata: { formattedAddress: "encrypted:1 Harbor St, Baltimore",
        country: "encrypted:US", state: "encrypted:Maryland", city: "encrypted:Baltimore" },
      description_authority: { granted: true, statement_version: V7, recorded_at_iso: AT }, consent_attestation: null },
    public_task_listing: buildJobSharedListing({ taskStatement: "Move a capsule into a container", atIso: AT, descriptionStatementVersion: V7 }),
    poster_email_key: posterEmailKey(SITE_EMAIL),
    job_facts: { weight: "under_1kg", funding: "approved", updatedAtIso: AT },
    ...extra,
  };
}
function company(tag: string) {
  return { partnerRole: "deployment", termsAcceptance: currentTermsAcceptance(), termsAcceptedByUid: `uid-${tag}`, name: `Person ${tag}`,
    email: `contact@${tag.toLowerCase()}.example`, company: `${tag} Robotics`, website: `https://${tag.toLowerCase()}.example`,
    status: "approved", newJobAlertsOptIn: true, appliedAtIso: "2026-11-01T00:00:00.000Z", decidedAtIso: "2026-11-02T00:00:00.000Z" };
}
const NORTH = company("North");
// Blueprint staff: signed in with a verified email, no `robotTeamAccess` record.
const STAFF = { email: "ops@blueprint.example" };
const OUTSIDER = { email: "nobody@elsewhere.example" };

let server: Server;
let base = "";
const realFetch = globalThis.fetch;
function signIn(record: { email: string }) {
  const token = `token-${record.email}`;
  seams.tokens.set(token, { uid: `uid-${record.email}`, email: record.email });
  return { Authorization: `Bearer ${token}` };
}
const get = async (path: string, who: { email: string }) => {
  const response = await realFetch(`${base}/api/site-worlds${path}`, { headers: signIn(who) });
  const raw = await response.text();
  return { status: response.status, raw, body: JSON.parse(raw) as Record<string, any> };
};

beforeEach(async () => {
  resetFreeTextScreeningForTests();
  useFreeTextRedactor(async () => []);
  state.docs.clear();
  seams.tokens.clear();
  seams.received = false;
  vi.stubEnv("TASK_EVALUATION_RESULT_DOWNLOAD_SIGNING_SECRET", "fixture-ticket-secret");
  vi.stubEnv("FIELD_ENCRYPTION_MASTER_KEY", Buffer.alloc(32, 7).toString("base64"));
  vi.stubEnv("FIELD_ENCRYPTION_KMS_KEY_NAME", "");
  vi.stubEnv("BLUEPRINT_DESCRIBED_JOB_NAME_CHECK", "off");
  state.docs.set("siteTaskBriefs/req-a", { requestId: "req-a", summary: "Move a capsule from one side of the table into a small container.", confirmedAtIso: AT });
  state.docs.set("inboundRequests/req-a", job("req-a"));
  // A second job whose poster is proven, so both kinds of poster are in the list.
  state.docs.set("siteTaskBriefs/req-b", { requestId: "req-b", summary: "Stack cartons onto the pallet.", confirmedAtIso: AT });
  state.docs.set("inboundRequests/req-b", job("req-b", { poster_email_proof: { key: posterEmailKey(SITE_EMAIL), proven_at_iso: AT } }));
  state.docs.set(`robotTeamAccess/${sha(NORTH.email)}`, NORTH);
  const app = express();
  app.use(express.json());
  app.use("/api/site-worlds", worldsRouter);
  server = createServer(app);
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", () => resolve()));
  const address = server.address();
  base = `http://127.0.0.1:${typeof address === "object" && address ? address.port : 0}`;
});
afterEach(async () => {
  vi.unstubAllEnvs();
  await new Promise<void>((resolve, reject) => server.close(error => (error ? reject(error) : resolve())));
});

describe("Find jobs and the job page agree", () => {
  it("the fixture holds a job whose poster is not verified", () => {
    expect(posterProven(state.docs.get("inboundRequests/req-a") as Record<string, any>)).toBe(false);
    expect(posterProven(state.docs.get("inboundRequests/req-b") as Record<string, any>)).toBe(true);
  });

  for (const [who, label] of [[NORTH, "an approved company"], [STAFF, "Blueprint staff"]] as const) {
    it(`every job the list returns for ${label} opens on the job page for the same viewer`, async () => {
      const list = await get("/tasks", who);
      expect(list.body.items.map((item: { id: string }) => item.id).sort()).toEqual(["req-a", "req-b"]);
      const unverified = list.body.items.find((item: { id: string }) => item.id === "req-a");
      expect(unverified.validated).toMatchObject({ emailVerified: false });
      for (const item of list.body.items as Array<{ id: string; jobUrl?: string }>) {
        // The card's link names the id the page reads.
        expect(item.jobUrl ?? `/jobs/${item.id}`).toBe(`/jobs/${encodeURIComponent(item.id)}`);
        const opened = await get(`/jobs/${encodeURIComponent(item.id)}`, who);
        expect(opened.status, `${item.id} opens for ${label}`).toBe(200);
        expect(opened.body.item.id).toBe(item.id);
        // Nothing of the site: no name, street address, email or phone.
        for (const planted of ["Capsule Works", "Harbor St", SITE_EMAIL, "415 555", "Poster"]) expect(opened.raw).not.toContain(planted);
      }
    });
  }

  it("a viewer the library does not admit sees no list and no page", async () => {
    expect((await get("/tasks", OUTSIDER)).body.items).toEqual([]);
    expect((await get("/jobs/req-a", OUTSIDER)).status).toBe(404);
  });
});
