// @vitest-environment node
/**
 * Up to three deployment offers (owner, 2026-11-30: "One per kind of job, each with its own limits and terms; a site sees
 * the one that fits its job"). OFFLINE: the real offer route, the site's offer read, the site's request and Find jobs,
 * against the fake Firestore.
 *
 * What this pins:
 * - an offer saved before is offer 1, read and matched exactly as before, with no step for the company;
 * - a company publishes a second and a third offer, each with its own kinds, limits and terms, and no fourth; offer 1 is
 *   untouched by them (its revision too);
 * - each offer is matched on its own: Find jobs marks a job that fits any of them; a site sees, for its job, the one offer
 *   that fits (if two fit, the one whose kinds match the job's kind, else the first), with that offer's terms and revision;
 * - the site's request records that offer's terms; a press on another offer's revision is refused as changed (E-6); the
 *   "introduce at once" choice belongs to its own offer;
 * - the company's public page lists the kinds and places of every published offer, never its terms.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Server } from "node:http";
import { sharedFakeFirestoreState as state } from "./helpers/fake-firestore";
import { AT, CSRF, company, putCompanies, putDescribedJob, sha, signInWith, startApp, type Seams } from "./helpers/supplyHarness";
import { AUTO_INTRODUCE_CURRENT_VERSION, PILOT_OFFER_STATEMENT_2_VERSION, sanitizePilotOfferBody } from "../../client/src/lib/pilotOffers";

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
const { pilotOfferRef, pilotOfferRevision, pilotOffersForSite, requestPilot } = await import("../utils/pilotOffers");
const { offerChosenForJob } = await import("../utils/companyOffers");
const { introductionStatementVersionOf } = await import("../utils/jobIntroductions");
const { loadCompanyJobAccess } = await import("../utils/teamJobAccess");

const NORTH = company("North");
const TERMS = { weeks: 4, sitePays: { kind: "nothing" }, siteProvides: ["floor_space"], earliestStart: "within_month", afterPilot: "undecided" };
const offer = (kinds: string[], terms: Record<string, unknown> = {}, extra: Record<string, unknown> = {}) => ({ published: true, kinds,
  limits: { maxKg: null, maxSide: null, minHours: null, states: "all_us" }, terms: { ...TERMS, ...terms },
  statementVersion: PILOT_OFFER_STATEMENT_2_VERSION, ...extra });
let server: Server;
let base = "";
const realFetch = globalThis.fetch;
async function save(body: Record<string, unknown>) {
  const response = await realFetch(`${base}/api/site-worlds/pilot-offer`, { method: "PUT", body: JSON.stringify(body),
    headers: { ...signInWith(seams, NORTH), ...CSRF } });
  return { status: response.status, body: await response.json() as Record<string, any> };
}
async function read(index?: number) {
  const response = await realFetch(`${base}/api/site-worlds/pilot-offer${index ? `?offer=${index}` : ""}`, { headers: signInWith(seams, NORTH) });
  return await response.json() as Record<string, any>;
}
async function list() {
  const response = await realFetch(`${base}/api/site-worlds/tasks`, { headers: signInWith(seams, NORTH) });
  return (await response.json() as Record<string, any>).items as Array<Record<string, any>>;
}
async function siteOffers(id: string) {
  const { record, access } = await loadCompanyJobAccess(id);
  return (await pilotOffersForSite(id, record as Record<string, any>, { taskFamily: access.details!.taskFamily, listed: true }))!.offers;
}
const stored = () => state.docs.get(`pilotOffers/${sha(NORTH.email)}`) as Record<string, any>;

beforeEach(async () => {
  resetFreeTextScreeningForTests();
  useFreeTextRedactor(async () => []);
  state.docs.clear();
  seams.tokens.clear();
  seams.received = false;
  vi.stubEnv("TASK_EVALUATION_RESULT_DOWNLOAD_SIGNING_SECRET", "fixture-ticket-secret");
  vi.stubEnv("BLUEPRINT_DESCRIBED_JOB_NAME_CHECK", "off");
  putCompanies(NORTH);
  // A palletizing job and a cleaning job, both in Texas.
  await putDescribedJob("req-pallet", { job_facts: { weight: "5_15kg", updatedAtIso: AT } });
  await putDescribedJob("req-clean", { job_facts: { updatedAtIso: AT } }, { sentence: "Mop the hard floors of the warehouse every night." });
  ({ server, base } = await startApp());
});
afterEach(async () => {
  vi.unstubAllEnvs();
  await new Promise<void>((resolve, reject) => server.close(error => (error ? reject(error) : resolve())));
});

describe("up to three offers, one per kind of job", () => {
  it("an offer saved before is offer 1; a second and a third are saved beside it, and no fourth", async () => {
    expect((await save(offer(["palletizing"]))).status).toBe(200);
    const first = { ...stored() };
    // Each offer in one line (its robots and when it was saved ride along for the company's home: owner, 2026-12-01).
    const lines = async () => ((await read()).offers as Array<Record<string, unknown>>).map(({ index, published, kinds }) => ({ index, published, kinds }));
    expect(await lines()).toEqual([{ index: 1, published: true, kinds: ["palletizing"] }]);
    // Offer 3 before offer 2 is refused, nothing written.
    expect((await save({ ...offer(["cleaning"]), offerIndex: 3 })).status).toBe(400);
    const second = await save({ ...offer(["cleaning"], { weeks: 8 }), offerIndex: 2 });
    expect(second.status).toBe(200);
    expect(second.body.offer).toMatchObject({ offerIndex: 2, kinds: ["cleaning"], published: true });
    expect((await save({ ...offer(["transport"], { weeks: 2 }), offerIndex: 3 })).status).toBe(200);
    expect((await save({ ...offer(["other"]), offerIndex: 4 })).status).toBe(400);
    // Offer 1 is exactly as it was.
    for (const field of ["kinds", "limits", "terms", "revision", "published", "publishedAtIso"]) expect(stored()[field]).toEqual(first[field]);
    expect(await lines()).toEqual([{ index: 1, published: true, kinds: ["palletizing"] },
      { index: 2, published: true, kinds: ["cleaning"] }, { index: 3, published: true, kinds: ["transport"] }]);
    expect((await read(2)).offer).toMatchObject({ offerIndex: 2, kinds: ["cleaning"], terms: { weeks: 8 } });
    // Saving offer 1 again keeps the others.
    expect((await save(offer(["palletizing"], { weeks: 5 }))).status).toBe(200);
    expect((await read()).offers).toHaveLength(3);
  });

  it("matches each offer on its own: Find jobs marks a job that fits any, and a site sees the one that fits its job", async () => {
    await save(offer(["palletizing"]));
    await save({ ...offer(["cleaning"], { weeks: 8 }), offerIndex: 2 });
    const fits = Object.fromEntries((await list()).map(item => [item.id, item.offerFit ?? null]));
    expect(fits).toEqual({ "req-pallet": "fits", "req-clean": "fits" });
    const [pallet] = await siteOffers("req-pallet");
    const [clean] = await siteOffers("req-clean");
    expect(pallet.offer.terms.weeks).toBe(4);
    expect(clean.offer.terms.weeks).toBe(8);
    expect(clean.offer.kinds).toEqual(["cleaning"]);
    expect(clean.revision).toBe(pilotOfferRevision(sanitizePilotOfferBody(stored().moreOffers[0])!));
    // Offer 2 paused: the cleaning job has no offer of the company, the palletizing job still has offer 1.
    await save({ ...offer(["cleaning"], { weeks: 8 }, { published: false }), offerIndex: 2 });
    expect(await siteOffers("req-clean")).toEqual([]);
    expect(await siteOffers("req-pallet")).toHaveLength(1);
    // Offer 1 paused and offer 2 published: the company's offer still reaches the cleaning job.
    await save(offer(["palletizing"], {}, { published: false }));
    await save({ ...offer(["cleaning"], { weeks: 8 }), offerIndex: 2 });
    expect((await siteOffers("req-clean"))[0].offer.terms.weeks).toBe(8);
    expect(await siteOffers("req-pallet")).toEqual([]);
  });

  it("a new second offer is found while offer 1 is paused", async () => {
    await save(offer(["palletizing"], {}, { published: false }));
    await save({ ...offer(["cleaning"], { weeks: 8 }), offerIndex: 2 });
    expect(stored().morePublished).toBe(true);
    expect((await siteOffers("req-clean"))[0]?.offer.terms.weeks).toBe(8);
  });

  it("when two fit, chooses the one whose kinds match the job's kind, else the first", () => {
    const body = (kinds: string[], weeks: number) => ({ ...offer(kinds, { weeks }) });
    const two = { ...body(["other"], 1), moreOffers: [body(["palletizing"], 2)], morePublished: true };
    const unknownKind = { kind: null, taskFamily: "", facts: null, usState: "TX" } as const;
    const palletizing = { kind: "palletizing", taskFamily: "Palletizing", facts: null, usState: "TX" } as const;
    expect(offerChosenForJob(two, unknownKind)?.offer.body.terms.weeks).toBe(1);
    expect(offerChosenForJob(two, palletizing)?.offer.body.terms.weeks).toBe(2);
    expect(offerChosenForJob({ ...body(["palletizing"], 1), moreOffers: [body(["palletizing"], 2)], morePublished: true }, palletizing)
      ?.offer.body.terms.weeks).toBe(1);
  });

  it("the site's request records the terms of the offer it saw, refuses another offer's revision, and introduces at once only by that offer's choice", async () => {
    await save(offer(["palletizing"]));
    await save({ ...offer(["cleaning"], { weeks: 8 }), offerIndex: 2, autoIntroduce: true, autoIntroduceStatementVersion: AUTO_INTRODUCE_CURRENT_VERSION });
    const [pallet] = await siteOffers("req-pallet");
    const [clean] = await siteOffers("req-clean");
    expect(pallet.introducesAtOnce).toBeUndefined();
    expect(clean.introducesAtOnce).toBe(true);
    const record = (id: string) => state.docs.get(`inboundRequests/${id}`) as Record<string, any>;
    const statementVersion = await introductionStatementVersionOf(record("req-pallet"));
    expect(await requestPilot({ requestId: "req-pallet", offerRef: pilotOfferRef("req-pallet", sha(NORTH.email)), statementVersion,
      offerRevision: clean.revision, siteProofHeld: true })).toEqual({ ok: false, reason: "offer_changed" });
    const asked = await requestPilot({ requestId: "req-pallet", offerRef: pallet.offerRef, statementVersion,
      offerRevision: pallet.revision, siteProofHeld: true });
    expect(asked).toMatchObject({ ok: true });
    const request = state.docs.get(`inboundRequests/req-pallet/pilotRequests/${sha(NORTH.email)}`) as Record<string, any>;
    expect(request.offerSnapshot.terms.weeks).toBe(4);
    expect(request.offerRevision).toBe(pallet.revision);
  });

  it("lists the company's kinds and places from every published offer on its public page, never its terms", async () => {
    await save(offer(["palletizing"]));
    await save({ ...offer(["cleaning"], { weeks: 8 }, { limits: { maxKg: null, maxSide: null, minHours: null, states: ["TX"] } }), offerIndex: 2 });
    const response = await realFetch(`${base}/api/site-worlds/pilot-offer`, { headers: signInWith(seams, NORTH) });
    expect(response.status).toBe(200);
    const { publicCompanyProfile } = await import("../utils/companyProfiles");
    const page = await publicCompanyProfile(String(stored().publicSlug));
    expect(page?.kinds).toEqual(["palletizing", "cleaning"]);
    expect(page?.states).toBe("all_us");
    expect(JSON.stringify(page)).not.toMatch(/weeks|sitePays|terms/);
  });
});

// First-yes design, 2026-12-14: an offer that does not say where it works leaves the company's places unspecified on its
// public page, unless another of its published offers takes every US state.
describe("where a company works, from offers that may not say it", () => {
  it("reads unspecified, every US state over it, and a list only when every offer gives one", async () => {
    const { publishedReach } = await import("../utils/companyOffers");
    const body = (states: unknown) => ({ published: true, statementVersion: PILOT_OFFER_STATEMENT_2_VERSION, kinds: ["palletizing"], limits: { maxKg: null, maxSide: null, minHours: null, states },
      terms: { sitePays: { kind: "after_review" }, siteProvides: [], afterPilot: "undecided" } });
    const record = (...states: unknown[]) => ({ ...body(states[0]), moreOffers: states.slice(1).map(body) });
    expect(publishedReach(record("not_stated"))?.states).toBe("not_stated");
    expect(publishedReach(record(["TX"], "not_stated"))?.states).toBe("not_stated");
    expect(publishedReach(record("not_stated", "all_us"))?.states).toBe("all_us");
    expect(publishedReach(record(["TX"], ["OK", "TX"]))?.states).toEqual(["OK", "TX"]);
  });
});
