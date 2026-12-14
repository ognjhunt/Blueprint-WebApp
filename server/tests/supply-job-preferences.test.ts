// @vitest-environment node
/**
 * A deployment company's job preferences on Find jobs and its home (the "first yes" design, section 4, 2026-12-14).
 * OFFLINE: the real Find jobs route against the fake Firestore.
 *
 * What this pins:
 * - Find jobs asks "What jobs should we send you?" only of an approved deployment company with a set-up account that has
 *   neither saved its preferences nor skipped; the list itself is never filtered by them;
 * - its home's "New jobs that fit" (`standing: "new"`) works from its preferences when it has no published offer, and from
 *   either when it has both; a job on which something passed is not new; the "Fits your offer" tag stays the offer's own;
 * - the preferences themselves never ride on the list.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Server } from "node:http";
import { sharedFakeFirestoreState as state } from "./helpers/fake-firestore";
import { AT, company, putCompanies, putDescribedJob, sha, signInWith, startApp, type Seams } from "./helpers/supplyHarness";
import { PILOT_OFFER_STATEMENT_2_VERSION } from "../../client/src/lib/pilotOffers";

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

const NORTH = company("North");
const UID = `uid-${NORTH.email}`;
const offer = (kinds: string[]) => ({ published: true, kinds, limits: { maxKg: null, maxSide: null, minHours: null, states: "all_us" },
  terms: { weeks: 4, sitePays: { kind: "nothing" }, siteProvides: [], earliestStart: "within_month", afterPilot: "undecided" },
  statementVersion: PILOT_OFFER_STATEMENT_2_VERSION });
let server: Server;
let base = "";
const realFetch = globalThis.fetch;
async function tasks() {
  const response = await realFetch(`${base}/api/site-worlds/tasks`, { headers: signInWith(seams, NORTH) });
  return await response.json() as Record<string, any>;
}
const account = (extra: Record<string, unknown>) => state.docs.set(`users/${UID}`, { buyerType: "robot_team", name: "North Person", ...extra });
const standings = (body: Record<string, any>) => Object.fromEntries((body.items as Array<Record<string, any>>).map(item => [item.id, item.standing ?? null]));

beforeEach(async () => {
  resetFreeTextScreeningForTests();
  useFreeTextRedactor(async () => []);
  state.docs.clear();
  seams.tokens.clear();
  vi.stubEnv("TASK_EVALUATION_RESULT_DOWNLOAD_SIGNING_SECRET", "fixture-ticket-secret");
  vi.stubEnv("BLUEPRINT_DESCRIBED_JOB_NAME_CHECK", "off");
  putCompanies(NORTH);
  // A palletizing job and a cleaning job, both in Texas; the cleaning job runs 10 to 20 hours a week.
  await putDescribedJob("req-pallet", { job_facts: { weight: "5_15kg", updatedAtIso: AT } });
  await putDescribedJob("req-clean", { job_facts: { hoursPerWeek: "10_to_20", updatedAtIso: AT } },
    { sentence: "Mop the hard floors of the warehouse every night." });
  ({ server, base } = await startApp());
});
afterEach(async () => {
  vi.unstubAllEnvs();
  await new Promise<void>((resolve, reject) => server.close(error => (error ? reject(error) : resolve())));
});

describe("Find jobs asks once", () => {
  it("asks a set-up deployment company that has neither saved nor skipped", async () => {
    account({});
    expect((await tasks()).jobPreferencesAsk).toBe(true);
  });
  it.each([
    ["saved preferences", { jobPreferences: { kinds: ["cleaning"], updatedAtIso: AT } }],
    ["saved preferences with no row stated", { jobPreferences: { updatedAtIso: AT } }],
    ["skipped", { jobPreferencesAskClosedAtIso: AT }],
    ["cleared them in Settings", { jobPreferences: null, jobPreferencesAskClosedAtIso: AT }],
  ])("does not ask once it has %s", async (_label, extra) => {
    account(extra);
    expect((await tasks()).jobPreferencesAsk).toBeUndefined();
  });
  it("does not ask an account that is not set up as a deployment company", async () => {
    expect((await tasks()).jobPreferencesAsk).toBeUndefined();
    state.docs.set(`users/${UID}`, { buyerType: "site_operator" });
    expect((await tasks()).jobPreferencesAsk).toBeUndefined();
  });
});

describe("the home's new jobs from job preferences", () => {
  it("with no offer, marks only jobs that match as new, and never filters the list", async () => {
    account({ jobPreferences: { kinds: ["palletizing"], updatedAtIso: AT } });
    const body = await tasks();
    expect(body.items).toHaveLength(2);
    expect(standings(body)).toEqual({ "req-pallet": "new", "req-clean": null });
    expect(body.home).toMatchObject({ newFits: 1, fits: 0 });
    expect(body.jobPreferencesSaved).toBe(true);
    expect(body.offerPublished).toBeUndefined();
    // No "Fits your offer" tag without an offer, and the preferences themselves never ride on the list.
    expect(body.items.every((item: Record<string, any>) => item.offerFit === undefined && item.tag === undefined)).toBe(true);
    expect(JSON.stringify(body)).not.toMatch(/"kinds"|jobPreferences"/);
  });

  it("reads the site's hours a week: a minimum the band tops out under rules the job out", async () => {
    account({ jobPreferences: { minHoursPerWeek: 30, updatedAtIso: AT } });
    expect(standings(await tasks())).toEqual({ "req-pallet": "new", "req-clean": null });
  });

  it("with both an offer and preferences, a job is new when it fits either", async () => {
    account({ jobPreferences: { kinds: ["cleaning"], updatedAtIso: AT } });
    state.docs.set(`pilotOffers/${sha(NORTH.email)}`, offer(["palletizing"]));
    const body = await tasks();
    expect(standings(body)).toEqual({ "req-pallet": "new", "req-clean": "new" });
    expect(body.items.find((item: Record<string, any>) => item.id === "req-pallet").offerFit).toBe("fits");
    expect(body.items.find((item: Record<string, any>) => item.id === "req-clean").offerFit).toBeUndefined();
    expect(body.home).toMatchObject({ newFits: 2, fits: 1 });
  });

  it("does not mark a job new once something passed on it", async () => {
    account({ jobPreferences: { kinds: ["cleaning"], updatedAtIso: AT } });
    state.docs.set(`inboundRequests/req-clean/robotTeamInterest/${sha(NORTH.email)}`, { state: "declined", updatedAtIso: AT });
    expect(standings(await tasks())["req-clean"]).toBeNull();
  });

  it("marks nothing new from preferences that state nothing", async () => {
    account({ jobPreferences: { updatedAtIso: AT } });
    const body = await tasks();
    expect(standings(body)).toEqual({ "req-pallet": null, "req-clean": null });
    expect(body.jobPreferencesSaved).toBeUndefined();
  });
});
