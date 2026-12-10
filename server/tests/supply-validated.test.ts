// @vitest-environment node
/**
 * The "Validated" line (owner-approved, 2026-11-30: make it much easier for deployment companies to find real, validated
 * jobs). Every Find jobs card and the company's job page carry the facts of one short line of what makes the job real,
 * read only from what a company may already read: the poster's email verified only where the listing rule already says it
 * (a job posted from its description), the site's own answers its page shows ("Approved to go ahead", its part in the
 * decision, when it is wanted), whether there is a video and how many questions it answered. OFFLINE: the real routes
 * against the fake Firestore.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Server } from "node:http";
import { sharedFakeFirestoreState as state } from "./helpers/fake-firestore";
import { AT, SITE, company, putCompanies, putDescribedJob, signInWith, startApp, type Seams } from "./helpers/supplyHarness";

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
const seams = vi.hoisted((): Seams & { received: boolean } => ({ tokens: new Map(), received: false }));
vi.mock("../utils/robotTeamLibraryAccess", async () => {
  const { sharedFakeFirestore } = await import("./helpers/fake-firestore");
  const { accessRecordId } = await import("../utils/robotTeamEarlyAccess");
  const viewerFor = async (req: import("express").Request) => {
    const account = seams.tokens.get(String(req.headers.authorization ?? "").replace(/^Bearer /, ""));
    if (!account) return { access: { status: "none", signedIn: false, emailVerified: false, allowed: false, staff: false }, viewer: null };
    const companyId = accessRecordId(account.email);
    const record = (await sharedFakeFirestore.collection("robotTeamAccess").doc(companyId).get()).data();
    const { companyMaySeeJobs } = await import("../utils/companyTerms");
    return { access: { status: record?.status ?? "none", signedIn: true, emailVerified: true, allowed: companyMaySeeJobs(record), staff: false },
      viewer: { uid: account.uid, email: account.email, companyId, staff: false } };
  };
  return { companyViewerForRequest: viewerFor, libraryAccessForRequest: async (req: import("express").Request) => (await viewerFor(req)).access };
});
vi.mock("../middleware/verifyFirebaseToken", () => ({ default: (req: import("express").Request, res: import("express").Response, next: () => void) => {
  const account = seams.tokens.get(String(req.headers.authorization ?? "").replace(/^Bearer /, ""));
  res.locals.firebaseUser = account ? { uid: account.uid, email: account.email, email_verified: true } : undefined;
  next();
} }));
vi.mock("../utils/email", () => ({ sendEmail: vi.fn(async () => { throw new Error("No email is sent from this test"); }) }));
vi.mock("../utils/siteWalkthrough", async importOriginal => ({ ...await importOriginal<typeof import("../utils/siteWalkthrough")>(),
  savedWalkthrough: vi.fn(async () => ({ received: seams.received, uploadState: seams.received ? "processing_ready" : "none" })) }));

const { resetFreeTextScreeningForTests, useFreeTextRedactor } = await import("../utils/freeTextScreening");
const { buildJobSharedListing } = await import("../utils/jobSharedListing");

const ID = "req-validated";
const NORTH = company("North");
let server: Server;
let base = "";
const realFetch = globalThis.fetch;
async function list() {
  const response = await realFetch(`${base}/api/site-worlds/tasks`, { headers: signInWith(seams, NORTH) });
  return JSON.parse(await response.text()) as Record<string, any>;
}
async function page() {
  const response = await realFetch(`${base}/api/site-worlds/jobs/${ID}`, { headers: signInWith(seams, NORTH) });
  const body = JSON.parse(await response.text()) as Record<string, any>;
  return { status: response.status, body: (body.item ?? body) as Record<string, any> };
}

beforeEach(async () => {
  resetFreeTextScreeningForTests();
  useFreeTextRedactor(async () => []);
  state.docs.clear();
  seams.tokens.clear();
  seams.received = false;
  vi.stubEnv("TASK_EVALUATION_RESULT_DOWNLOAD_SIGNING_SECRET", "fixture-ticket-secret");
  vi.stubEnv("BLUEPRINT_DESCRIBED_JOB_NAME_CHECK", "off");
  putCompanies(NORTH);
  ({ server, base } = await startApp());
});
afterEach(async () => {
  vi.unstubAllEnvs();
  await new Promise<void>((resolve, reject) => server.close(error => (error ? reject(error) : resolve())));
});

describe("the Validated line's facts on a Find jobs card and the company's job page", () => {
  it("a described job: its poster's email verified, the site's own answers its page shows, no video, and how many it answered", async () => {
    await putDescribedJob(ID, { job_facts: { weight: "5_15kg", perHour: "60_300", funding: "approved", deciderRole: "decide",
      timing: "3_months", hours: "unsure", updatedAtIso: AT } });
    const card = (await list()).items.find((item: Record<string, any>) => item.id === ID);
    const expected = { emailVerified: true, approved: true, decider: "decide", wanted: "3_months", answered: 5, video: false };
    expect(card.validated).toEqual(expected);
    const { status, body } = await page();
    expect(status).toBe(200);
    expect(body.validated).toEqual(expected);
  });

  // Owner, 2026-12-02: a described job is listed before its poster is proven; companies read that the email is not verified
  // yet, and it flips once the poster opens the emailed link or types its code.
  it("a described job whose poster is not proven yet: its email not verified yet, flipping once it is", async () => {
    await putDescribedJob(ID, {}, { unproven: true });
    expect((await list()).items[0].validated).toEqual({ emailVerified: false, answered: 0, video: false });
    expect((await page()).body.validated).toEqual({ emailVerified: false, answered: 0, video: false });
    await putDescribedJob(ID);
    expect((await list()).items[0].validated).toEqual({ emailVerified: true, answered: 0, video: false });
    expect((await page()).body.validated).toEqual({ emailVerified: true, answered: 0, video: false });
  });

  it("says nothing it cannot back: no answers gives no answer facts, and \"Not yet\", \"Just looking\" or gathering options are left out", async () => {
    await putDescribedJob(ID, { job_facts: { funding: "not_yet", deciderRole: "gathering", timing: "just_looking", updatedAtIso: AT } });
    expect((await list()).items[0].validated).toEqual({ emailVerified: true, answered: 3, video: false });
    await putDescribedJob(ID);
    expect((await list()).items[0].validated).toEqual({ emailVerified: true, answered: 0, video: false });
  });

  it("a video job listed before the described-job rule says nothing of its poster's email (never wider than is shared)", async () => {
    const { sharedCompanyClip } = await import("./helpers/sharedJob");
    await putDescribedJob(ID, { job_facts: { funding: "approved", updatedAtIso: AT } });
    const job = state.docs.get(`inboundRequests/${ID}`) as Record<string, any>;
    const { description_authority: _authority, ...request } = job.request;
    state.docs.set(`inboundRequests/${ID}`, { ...job, request: { ...request,
      consent_attestation: { granted: true, statement_version: "2026-11-23.v6", recorded_at_iso: AT } },
      public_task_listing: buildJobSharedListing({ taskStatement: "Stack cartons onto the pallet", atIso: AT, recordingStatementVersion: "2026-11-23.v6" }) });
    seams.received = true;
    state.docs.set(`captureUploadSessions/walkthrough-${ID}`, { company_clip: sharedCompanyClip(`walkthrough-${ID}`) });
    const card = (await list()).items.find((item: Record<string, any>) => item.id === ID);
    expect(card.validated).toEqual({ approved: true, answered: 1, video: true });
    expect((await page()).body.validated).toEqual({ approved: true, answered: 1, video: true });
    // Nothing of the site rides on it.
    expect(JSON.stringify(card.validated)).not.toMatch(new RegExp([SITE.name, "QUOKKA", SITE.email, "Austin"].join("|")));
  });
});

// Owner, 2026-12-01: "make the card do the work with key facts beside the picture (heaviest item, rate, shifts)".
describe("a Find jobs card's key facts", () => {
  it("are up to three of the answers its job page shows at a glance, and none when the site answered none", async () => {
    await putDescribedJob(ID, { job_facts: { weight: "5_15kg", perHour: "60_300", funding: "approved", deciderRole: "decide",
      timing: "3_months", hours: "unsure", updatedAtIso: AT } });
    const card = (await list()).items.find((item: Record<string, any>) => item.id === ID);
    // The heaviest item and the rate ("Not sure" is no fact), then the business answers the site gave (owner, 2026-12-07),
    // in their order, never in place of a fit fact.
    expect(card.keyFacts).toEqual([{ label: "Weight", value: "5 to 15 kg (11 to 33 lb)" }, { label: "Times an hour", value: "60 to 300" },
      { label: "When", value: "Within three months", kind: "business", key: "timing" }, { label: "Approval", value: "Yes, approved", kind: "business", key: "funding" },
      { label: "Who you're talking to", value: "I decide", kind: "business", key: "deciderRole" }]);
    // Each one is a row the job's own page shows, in the same words: nothing a company does not already read there.
    const shown = (await page()).body.fitSummary.map((row: Record<string, unknown>) => `${row.label}: ${row.value}`);
    for (const fact of card.keyFacts) expect(shown).toContain(`${fact.label}: ${fact.value}`);
    // Only an answered business fact is on the card, never "Not sure" or "Not stated".
    await putDescribedJob(ID, { job_facts: { funding: "approved", deciderRole: "unsure", hours: "unsure", updatedAtIso: AT } });
    expect((await list()).items[0].keyFacts).toEqual([{ label: "Approval", value: "Yes, approved", kind: "business", key: "funding" }]);
    await putDescribedJob(ID, { job_facts: { hours: "unsure", updatedAtIso: AT } });
    expect((await list()).items[0]).not.toHaveProperty("keyFacts");
    await putDescribedJob(ID);
    expect((await list()).items[0]).not.toHaveProperty("keyFacts");
  });
});
