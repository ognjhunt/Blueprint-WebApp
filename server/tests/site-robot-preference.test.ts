// @vitest-environment node
/**
 * The kind of robot a site wants (owner, 2026-12-01, "lets go with your recs"; `client/src/lib/robotPreference.ts`).
 * OFFLINE: the real routes, the site's offer read, Find jobs and the automatic send, against the fake Firestore; no email
 * is delivered.
 *
 * What this pins:
 * - a job whose site wants a kind does not fit an offer that lists only other kinds (the offer's own robots, else its
 *   company's), in every place the fit is read: the site's offers that fit, the company's "Fits your offer" tag and filter
 *   and its home's counts, its "Send my offer" banner, and its new-job email when it chose only jobs that fit;
 * - an offer that lists no robot is unknown on robots (owner, 2026-12-02): it fits, flagged "Robots not listed.";
 * - nothing changes for a job without a preference;
 * - companies read it beside the site's other answers ("Robot wanted: Humanoid on wheels") on the job's page and its card,
 *   only when the site chose; the site sees the same row under "What companies read".
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Server } from "node:http";
import { sharedFakeFirestoreState as state } from "./helpers/fake-firestore";
import { AT, company, putCompanies, putDescribedJob, sha, signInWith, startApp, type Seams } from "./helpers/supplyHarness";
import { PILOT_OFFER_STATEMENT_2_VERSION, PILOT_OFFER_STATEMENT_VERSION } from "../../client/src/lib/pilotOffers";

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
const seams = vi.hoisted((): Seams => ({ tokens: new Map() }));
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
  savedWalkthrough: vi.fn(async () => ({ received: false, uploadState: "none", upload: { captureReceived: false, uploadState: "none" } })) }));

const { resetFreeTextScreeningForTests, useFreeTextRedactor } = await import("../utils/freeTextScreening");
const { pilotOffersForSite } = await import("../utils/pilotOffers");
const { offerChosenForJob, offerRobotsForFit, publishedOffersOf } = await import("../utils/companyOffers");
const { loadCompanyJobAccess } = await import("../utils/teamJobAccess");
const { sendJobToApprovedCompanies } = await import("../utils/jobAutoSend");
const { createCaptureUploadToken } = await import("../utils/captureUploadToken");

const fitsOnly = { updatePreferences: { newsletter: false, newJobAlerts: true, jobEmailJobs: "fits_offer", source: "settings",
  updatedAtIso: "2026-11-20T00:00:00.000Z", version: "optional-updates-v3" } };
/** Uses a humanoid on wheels: its company's robots, its offer saying none of its own. */
const WHEELS = company("Wheels", fitsOnly);
/** Its company lists a humanoid on wheels, but this offer says its own robot: a fixed arm. */
const ARM = company("Arm", fitsOnly);
/** An older offer that names no robot at all. */
const QUIET = company("Quiet", fitsOnly);
/** An offer under the first statement, which lists no robots: its robots are never read. */
const FIRST = company("First", fitsOnly);
const TERMS = { weeks: 4, sitePays: { kind: "nothing" }, siteProvides: ["floor_space"], earliestStart: "within_month", afterPilot: "undecided" };
const offer = (extra: Record<string, unknown> = {}) => ({ schemaVersion: 1, published: true, kinds: ["palletizing"],
  limits: { maxKg: null, maxSide: null, minHours: null, states: "all_us" }, terms: TERMS, statementVersion: PILOT_OFFER_STATEMENT_2_VERSION,
  ...extra });
const NAMES = { [sha(WHEELS.email)]: "Wheels", [sha(ARM.email)]: "Arm", [sha(QUIET.email)]: "Quiet", [sha(FIRST.email)]: "First" };

let server: Server;
let base = "";
const realFetch = globalThis.fetch;
async function list(record: { email: string }) {
  const response = await realFetch(`${base}/api/site-worlds/tasks`, { headers: signInWith(seams, record) });
  return await response.json() as { items: Array<Record<string, any>>; home?: Record<string, number | string | null> };
}
async function page(record: { email: string }, id: string) {
  const response = await realFetch(`${base}/api/site-worlds/jobs/${id}`, { headers: signInWith(seams, record) });
  const body = await response.json() as Record<string, any>;
  return { status: response.status, item: (body.item ?? body) as Record<string, any> };
}
async function siteOfferNames(id: string) {
  const { record, access } = await loadCompanyJobAccess(id);
  const read = await pilotOffersForSite(id, record as Record<string, any>, { taskFamily: access.details!.taskFamily, listed: true });
  return (read?.offers ?? []).map(entry => entry.company.name.replace(/ Robotics$/, "")).sort();
}
const outboxTo = (record: { email: string }) => [...state.docs.entries()]
  .filter(([key, value]) => key.startsWith("captureOutbox/") && (value as Record<string, any>).to === record.email);

beforeEach(async () => {
  resetFreeTextScreeningForTests();
  useFreeTextRedactor(async () => []);
  state.docs.clear();
  seams.tokens.clear();
  vi.stubEnv("TASK_EVALUATION_RESULT_DOWNLOAD_SIGNING_SECRET", "fixture-ticket-secret");
  vi.stubEnv("BLUEPRINT_DESCRIBED_JOB_NAME_CHECK", "off");
  putCompanies(WHEELS, ARM, QUIET, FIRST);
  state.docs.set(`pilotOffers/${sha(WHEELS.email)}`, offer({ robots: { kinds: ["humanoid_wheeled"], models: [] } }));
  state.docs.set(`pilotOffers/${sha(ARM.email)}`, offer({ robots: { kinds: ["humanoid_wheeled"], models: [] }, robotKinds: ["arm"] }));
  state.docs.set(`pilotOffers/${sha(QUIET.email)}`, offer());
  state.docs.set(`pilotOffers/${sha(FIRST.email)}`, offer({ statementVersion: PILOT_OFFER_STATEMENT_VERSION,
    robots: { kinds: ["humanoid_wheeled"], models: [] } }));
  // Three palletizing jobs in Texas: one wants a humanoid on wheels, one a fixed arm or a cobot, one any kind.
  await putDescribedJob("req-wheels", { job_facts: { weight: "5_15kg", updatedAtIso: AT }, robot_kinds_wanted: ["humanoid_wheeled"] });
  await putDescribedJob("req-arms", { job_facts: { weight: "5_15kg", updatedAtIso: AT }, robot_kinds_wanted: ["cobot", "arm"] });
  await putDescribedJob("req-any", { job_facts: { weight: "5_15kg", updatedAtIso: AT } });
  ({ server, base } = await startApp());
});
afterEach(async () => {
  vi.unstubAllEnvs();
  await new Promise<void>((resolve, reject) => server.close(error => (error ? reject(error) : resolve())));
});

describe("an offer that lists other kinds of robot does not fit a job with a robot preference; one that lists none is unknown", () => {
  it("reads each offer's robots: its own, else its company's, only under a statement that lists them; none for an offer that says none", () => {
    const robotsOf = (record: { email: string }) => {
      const stored = state.docs.get(`pilotOffers/${sha(record.email)}`) as Record<string, any>;
      return offerRobotsForFit(stored, publishedOffersOf(stored)[0]);
    };
    expect(robotsOf(WHEELS)).toEqual(["humanoid_wheeled"]);
    expect(robotsOf(ARM)).toEqual(["arm"]);
    expect(robotsOf(QUIET)).toEqual([]);
    expect(robotsOf(FIRST)).toEqual([]);
    const job = { kind: "palletizing", taskFamily: "Palletizing", facts: null, usState: "TX" } as const;
    const stored = (record: { email: string }) => state.docs.get(`pilotOffers/${sha(record.email)}`) as Record<string, any>;
    // No preference: every offer fits, as before.
    for (const record of [WHEELS, ARM, QUIET, FIRST]) expect(offerChosenForJob(stored(record), job)).not.toBeNull();
    // A preference: an offer that uses one of the kinds fits; one that lists only other kinds does not; one that lists
    // none is unknown on robots and still fits (owner, 2026-12-02).
    const wants = (robotKinds: string[]) => ({ ...job, robotKinds: robotKinds as never });
    expect(offerChosenForJob(stored(WHEELS), wants(["humanoid_wheeled"]))?.fit).toMatchObject({ fits: true, why: null, unknown: [] });
    expect(offerChosenForJob(stored(ARM), wants(["humanoid_wheeled"]))).toBeNull();
    for (const record of [QUIET, FIRST])
      expect(offerChosenForJob(stored(record), wants(["humanoid_wheeled"]))?.fit).toMatchObject({ fits: true, why: null, unknown: ["robot"] });
    expect(offerChosenForJob(stored(ARM), wants(["cobot", "arm"]))).not.toBeNull();
    expect(offerChosenForJob(stored(WHEELS), wants(["cobot", "arm"]))).toBeNull();
  });

  it("the site sees the offers that fit its preference and those that list no robots; a job without one sees every offer", async () => {
    expect(await siteOfferNames("req-wheels")).toEqual(["First", "Quiet", "Wheels"]);
    expect(await siteOfferNames("req-arms")).toEqual(["Arm", "First", "Quiet"]);
    // The card of an offer that lists no robots says so ("Robots not listed."): the fact the fit could not check.
    const { record, access } = await loadCompanyJobAccess("req-wheels");
    const read = await pilotOffersForSite("req-wheels", record as Record<string, any>, { taskFamily: access.details!.taskFamily, listed: true });
    const unknownOf = (name: string) => read!.offers.find(entry => entry.company.name.startsWith(name))!.unknown;
    expect(unknownOf("Quiet")).toEqual(["robot"]);
    expect(unknownOf("Wheels")).toEqual([]);
    expect(await siteOfferNames("req-any")).toEqual(["Arm", "First", "Quiet", "Wheels"]);
  });

  it("Find jobs marks \"Fits your offer\" and the home counts the jobs that fit by the same rule", async () => {
    const fits = async (record: { email: string }) => {
      const body = await list(record);
      return { fits: Object.fromEntries(body.items.map(item => [item.id, item.offerFit ?? null])), home: body.home };
    };
    const wheels = await fits(WHEELS);
    expect(wheels.fits).toEqual({ "req-wheels": "fits", "req-arms": null, "req-any": "fits" });
    expect(wheels.home).toMatchObject({ fits: 2, newFits: 2 });
    expect((await fits(ARM)).fits).toEqual({ "req-wheels": null, "req-arms": "fits", "req-any": "fits" });
    expect((await fits(QUIET)).fits).toEqual({ "req-wheels": "fits", "req-arms": "fits", "req-any": "fits" });
    expect((await fits(QUIET)).home).toMatchObject({ fits: 3, newFits: 3 });
    expect((await fits(FIRST)).fits).toEqual({ "req-wheels": "fits", "req-arms": "fits", "req-any": "fits" });
  });

  it("the company's job page offers \"Send my offer\" only where its offer fits the preference", async () => {
    expect((await page(WHEELS, "req-wheels")).item.pilotOfferFit).toBeTruthy();
    expect((await page(ARM, "req-wheels")).item.pilotOfferFit).toBeUndefined();
    expect((await page(QUIET, "req-wheels")).item.pilotOfferFit).toBeTruthy();
    expect((await page(QUIET, "req-any")).item.pilotOfferFit).toBeTruthy();
  });

  it("a company that chose only jobs that fit is not emailed a job with a preference its offer's robots rule out", async () => {
    await sendJobToApprovedCompanies("req-wheels", () => new Date("2026-11-29T15:00:00.000Z"));
    for (const record of [WHEELS, QUIET, FIRST]) expect(outboxTo(record)).toHaveLength(1);
    expect(outboxTo(ARM)).toEqual([]);
    // Every company still has the job in front of it on Find jobs.
    for (const record of [WHEELS, ARM, QUIET, FIRST])
      expect(state.docs.has(`inboundRequests/req-wheels/companySends/system-${sha(record.email)}`)).toBe(true);
    await sendJobToApprovedCompanies("req-any", () => new Date("2026-11-29T16:00:00.000Z"));
    for (const record of [WHEELS, ARM, QUIET, FIRST]) expect(outboxTo(record).length).toBeGreaterThanOrEqual(1);
    expect(outboxTo(ARM)).toHaveLength(1);
  });
});

describe("companies read the preference with the site's other answers, only when it is set", () => {
  it("on the job's page as one At a glance row, and on its Find jobs card after its key facts", async () => {
    const rowsOf = async (id: string) => ((await page(QUIET, id)).item.fitSummary as Array<Record<string, any>>);
    expect((await rowsOf("req-wheels")).find(row => row.key === "robots"))
      .toEqual({ key: "robots", label: "Robot wanted", value: "Humanoid on wheels", state: "stated" });
    expect((await rowsOf("req-arms")).find(row => row.key === "robots"))
      .toMatchObject({ label: "Robots wanted", value: "Fixed robot arm, Collaborative arm (cobot)" });
    expect((await rowsOf("req-any")).some(row => row.key === "robots")).toBe(false);
    const cards = Object.fromEntries((await list(QUIET)).items.map(item => [item.id, item.keyFacts ?? []]));
    expect(cards["req-wheels"]).toContainEqual({ label: "Robot wanted", value: "Humanoid on wheels", kind: "robots" });
    expect(cards["req-wheels"].at(-1)).toMatchObject({ kind: "robots" });
    expect(cards["req-any"].some((fact: Record<string, unknown>) => fact.kind === "robots" || /Robot/.test(String(fact.label)))).toBe(false);
  });

  // Design 2026-12-14: what the site would be open to reads the same way, a row with its business answers, before the robots.
  it("what the site would be open to: one At a glance row and the card's business fact, and the owner's status reads it", async () => {
    const job = state.docs.get("inboundRequests/req-wheels") as Record<string, unknown>;
    state.docs.set("inboundRequests/req-wheels", { ...job, open_to: ["conversation", "site_visit"] });
    const rows = (await page(QUIET, "req-wheels")).item.fitSummary as Array<Record<string, any>>;
    expect(rows.find(row => row.key === "openTo")).toEqual({ key: "openTo", label: "Open to", value: "A conversation, A visit to our site",
      state: "stated", source: "site" });
    expect(rows.findIndex(row => row.key === "openTo")).toBeLessThan(rows.findIndex(row => row.key === "robots"));
    expect(((await page(QUIET, "req-any")).item.fitSummary as Array<Record<string, any>>).some(row => row.key === "openTo")).toBe(false);
    const cards = Object.fromEntries((await list(QUIET)).items.map(item => [item.id, item.keyFacts ?? []]));
    expect(cards["req-wheels"]).toContainEqual({ label: "Open to", value: "A conversation, A visit to our site", kind: "business", key: "openTo" });
    const token = createCaptureUploadToken({ requestId: "req-wheels", captureId: "walkthrough-req-wheels", sceneId: "site-req-wheels", scope: "owner" });
    expect((await (await realFetch(`${base}/api/site-task-brief/${token}/status`)).json()).openTo).toEqual(["conversation", "site_visit"]);
  });

  it("the site sees the same row under \"What companies read\", and its Job settings read its choice", async () => {
    const status = async (id: string) => {
      const token = createCaptureUploadToken({ requestId: id, captureId: `walkthrough-${id}`, sceneId: `site-${id}`, scope: "owner" });
      const response = await realFetch(`${base}/api/site-task-brief/${token}/status`);
      expect(response.status).toBe(200);
      return await response.json() as Record<string, any>;
    };
    const wheels = await status("req-wheels");
    expect(wheels.robotKinds).toEqual(["humanoid_wheeled"]);
    expect(wheels.companyStatus?.companiesRead?.robotsWanted).toEqual(["humanoid_wheeled"]);
    const any = await status("req-any");
    expect(any.robotKinds).toEqual([]);
    expect(any.companyStatus?.companiesRead?.robotsWanted).toBeUndefined();
  });
});
