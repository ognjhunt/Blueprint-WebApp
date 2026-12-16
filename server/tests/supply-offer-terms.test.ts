// @vitest-environment node
/**
 * Offer terms that match how deployment companies sell (owner-approved, 2026-11-30), through the real offer route and the
 * Find jobs list: the optional term "You pay only once it runs at the agreed rate" and the optional smallest job (the
 * site's own rate answer) are saved and read back; a job below the smallest job does not fit the offer on paper, and one
 * that has not answered still does. An offer saved before keeps its revision, so no site's page reads it as changed.
 * OFFLINE: the real routes against the fake Firestore.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createHash } from "node:crypto";
import type { Server } from "node:http";
import { sharedFakeFirestoreState as state } from "./helpers/fake-firestore";
import { AT, CSRF, company, putCompanies, putDescribedJob, sha, signInWith, startApp, type Seams } from "./helpers/supplyHarness";
import { PILOT_OFFER_STATEMENT_2_VERSION, sanitizePilotOfferBody } from "../../client/src/lib/pilotOffers";
import { priceFindings } from "../../scripts/qa/price-statements";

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
const { ITEMS_PER_HOUR_REFUSED, pilotOfferRefusal, pilotOfferRevision } = await import("../utils/pilotOffers");

const NORTH = company("North");
const TERMS = { weeks: 4, sitePays: { kind: "nothing" }, siteProvides: ["floor_space"], earliestStart: "within_month", afterPilot: "per_hour" };
const offer = (limits: Record<string, unknown> = {}, terms: Record<string, unknown> = {}) => ({ published: true, kinds: ["palletizing"],
  limits: { maxKg: null, maxSide: null, minHours: null, states: "all_us", ...limits }, terms: { ...TERMS, ...terms },
  statementVersion: PILOT_OFFER_STATEMENT_2_VERSION });
let server: Server;
let base = "";
const realFetch = globalThis.fetch;
async function save(body: Record<string, unknown>) {
  const response = await realFetch(`${base}/api/site-worlds/pilot-offer`, { method: "PUT", body: JSON.stringify(body),
    headers: { ...signInWith(seams, NORTH), ...CSRF } });
  return { status: response.status, body: await response.json() as Record<string, any> };
}
async function list() {
  const response = await realFetch(`${base}/api/site-worlds/tasks`, { headers: signInWith(seams, NORTH) });
  return (await response.json() as Record<string, any>).items as Array<Record<string, any>>;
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

describe("the two optional offer fields", () => {
  it("are saved, read back and kept out of an offer that does not set them", async () => {
    const saved = await save(offer({ minRate: "60_300" }, { paysOnceAtRate: true }));
    expect(saved.status).toBe(200);
    expect(saved.body.offer.limits.minRate).toBe("60_300");
    expect(saved.body.offer.terms.paysOnceAtRate).toBe(true);
    const stored = state.docs.get(`pilotOffers/${sha(NORTH.email)}`) as Record<string, any>;
    expect(stored.limits.minRate).toBe("60_300");
    expect(stored.terms.paysOnceAtRate).toBe(true);
    const plain = await save(offer());
    expect(plain.body.offer.limits).not.toHaveProperty("minRate");
    expect(plain.body.offer.terms).not.toHaveProperty("paysOnceAtRate");
    expect((await save(offer({ minRate: "lots" }))).status).toBe(400);
  });

  it("keeps the revision of an offer saved before them, word for word", () => {
    const old = offer();
    const before = createHash("sha256").update(JSON.stringify({ kinds: old.kinds, limits: old.limits, terms: old.terms })).digest("hex");
    expect(pilotOfferRevision(sanitizePilotOfferBody(old)!)).toBe(before);
  });

  it("a job below the smallest job does not fit on Find jobs; one at it, or not answered, does", async () => {
    await save(offer({ minRate: "over_300" }));
    await putDescribedJob("req-small", { job_facts: { perHour: "60_300", updatedAtIso: AT } });
    await putDescribedJob("req-big", { job_facts: { perHour: "over_300", updatedAtIso: AT } });
    await putDescribedJob("req-unsaid", { job_facts: { weight: "5_15kg", updatedAtIso: AT } });
    const fits = Object.fromEntries((await list()).map(item => [item.id, item.offerFit ?? null]));
    expect(fits).toEqual({ "req-small": null, "req-big": "fits", "req-unsaid": "fits" });
  });
});

describe("the robot's pace (owner, 2026-12-16)", () => {
  it("is saved last in the terms and read back; an offer without it keeps no key", async () => {
    const saved = await save(offer({}, { paysOnceAtRate: true, itemsPerHour: 45 }));
    expect(saved.status).toBe(200);
    expect(saved.body.offer.terms.itemsPerHour).toBe(45);
    const stored = state.docs.get(`pilotOffers/${sha(NORTH.email)}`) as Record<string, any>;
    expect(Object.keys(stored.terms).at(-1)).toBe("itemsPerHour");
    expect(stored.terms.itemsPerHour).toBe(45);
    const plain = await save(offer());
    expect(plain.body.offer.terms).not.toHaveProperty("itemsPerHour");
  });

  it("refuses a pace that is not a whole number from 1 to 100,000, with its own sentence", async () => {
    for (const bad of [0, -3, 4.5, 100_001, "45", null]) {
      const refused = await save(offer({}, { itemsPerHour: bad }));
      expect(refused.status, JSON.stringify(bad)).toBe(400);
    }
    expect(pilotOfferRefusal([{ code: "too_big", path: ["terms", "itemsPerHour"] }])).toBe(ITEMS_PER_HOUR_REFUSED);
    expect(priceFindings(ITEMS_PER_HOUR_REFUSED)).toEqual([]);
  });

  it("leaves the revision of an offer saved before it unchanged", () => {
    const old = offer({ minRate: "60_300" }, { paysOnceAtRate: true });
    const before = createHash("sha256").update(JSON.stringify({ kinds: old.kinds, limits: old.limits, terms: old.terms })).digest("hex");
    expect(pilotOfferRevision(sanitizePilotOfferBody(old)!)).toBe(before);
    expect(pilotOfferRevision(sanitizePilotOfferBody(offer({}, { itemsPerHour: 45 }))!)).not.toBe(pilotOfferRevision(sanitizePilotOfferBody(offer())!));
  });
});
