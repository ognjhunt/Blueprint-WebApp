// @vitest-environment node
/**
 * The job offers a described job sees (owner, 2026-12-16: a company's rate shows once a person has described a job of a
 * kind the company takes; the public company list still carries no terms), OFFLINE: the company's real offer form and
 * the real public routes, against the fake Firestore, in the style of `company-profiles.test.ts`.
 *
 * What this pins: only a listed company with a published offer of the kind, with that offer's terms; its first such offer
 * by offer number, with that offer's robots; never an unapproved, lapsed, internal test or unlisted company; a bad kind
 * is a 400; past work counts only the entries its page shows, of the kind; no price-shaped key, no id, no contact; and
 * `/api/public/companies` still has no terms.
 */
import express from "express";
import { createHash } from "node:crypto";
import { createServer, type Server } from "node:http";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sharedFakeFirestoreState as state } from "./helpers/fake-firestore";
import { currentTermsAcceptance } from "./helpers/sharedJob";
import { PILOT_OFFER_CURRENT_STATEMENT_VERSION, PILOT_OFFER_STATEMENT_5_VERSION, PILOT_OFFER_STATEMENT_6_VERSION, PILOT_OFFER_STATEMENT_VERSION }
  from "../../client/src/lib/pilotOffers";

vi.mock("../../client/src/lib/firebaseAdmin", async () => {
  const { sharedFakeFirestore, FAKE_FIELD_DELETE } = await import("./helpers/fake-firestore");
  return { default: { firestore: { FieldValue: { serverTimestamp: () => "SERVER_TIMESTAMP", delete: () => FAKE_FIELD_DELETE } } },
    dbAdmin: sharedFakeFirestore, authAdmin: null, storageAdmin: null };
});
vi.mock("../logger", () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }));
const seams = vi.hoisted(() => ({ tokens: new Map<string, { uid: string; email: string }>() }));
vi.mock("../utils/robotTeamLibraryAccess", async () => {
  const { sharedFakeFirestore } = await import("./helpers/fake-firestore");
  const { accessRecordId } = await import("../utils/robotTeamEarlyAccess");
  const viewerFor = async (req: express.Request) => {
    const account = seams.tokens.get(String(req.headers.authorization ?? "").replace(/^Bearer /, ""));
    if (!account) return { access: { status: "none", signedIn: false, emailVerified: false, allowed: false, staff: false }, viewer: null };
    const companyId = accessRecordId(account.email);
    const record = (await sharedFakeFirestore.collection("robotTeamAccess").doc(companyId).get()).data();
    const { companyMaySeeJobs } = await import("../utils/companyTerms");
    return { access: { status: record?.status ?? "none", signedIn: true, emailVerified: true,
      allowed: companyMaySeeJobs(record), staff: false }, viewer: { uid: account.uid, email: account.email, companyId, staff: false } };
  };
  return { companyViewerForRequest: viewerFor, libraryAccessForRequest: async (req: express.Request) => (await viewerFor(req)).access };
});
vi.mock("../middleware/verifyFirebaseToken", () => ({ default: (req: express.Request, res: express.Response, next: () => void) => {
  const account = seams.tokens.get(String(req.headers.authorization ?? "").replace(/^Bearer /, ""));
  res.locals.firebaseUser = account ? { uid: account.uid, email: account.email, email_verified: true } : undefined;
  next();
} }));
// The gate on the statement's words (`pilotOfferStatementShowsBeforePosting`) is read as it is: the offers below are
// published under the current statement, `.6` (owner, 2026-12-16, "new one"), whose words open it; one case publishes
// under `.5`, whose words do not.
vi.mock("../utils/email", () => ({ sendEmail: vi.fn(async () => { throw new Error("No email is sent from this test"); }) }));

const { default: worldsRouter } = await import("../routes/site-worlds");
const { default: companiesRouter } = await import("../routes/public-companies");
const { default: jobOffersRouter } = await import("../routes/public-job-offers");
const { resetPublicCompaniesCache } = await import("../utils/companyProfileCache");
const { payloadPriceFindings } = await import("../../scripts/qa/price-statements");
const { resetFreeTextScreeningForTests, useFreeTextRedactor } = await import("../utils/freeTextScreening");
const { sanitizeJobOfferRows } = await import("../../client/src/lib/jobOffers");

const sha = (email: string) => createHash("sha256").update(email.trim().toLowerCase()).digest("hex");
function company(tag: string, extra: Record<string, unknown> = {}) {
  return { partnerRole: "deployment", termsAcceptance: currentTermsAcceptance(), termsAcceptedByUid: `uid-contact@${tag.toLowerCase()}.example`,
    name: `Person ${tag}`, email: `contact@${tag.toLowerCase()}.example`, company: `${tag} Robotics`, website: `https://${tag.toLowerCase()}.example`,
    status: "approved", newJobAlertsOptIn: false, appliedAtIso: "2026-11-01T00:00:00.000Z", updatedAtIso: "2026-11-01T00:00:00.000Z",
    decidedAtIso: "2026-11-02T00:00:00.000Z", decidedBy: "ops", decisionNote: null, ...extra };
}
const NORTH = company("North");
const SOUTH = company("South");
const ACME = company("Acme");

const OFFER = {
  published: true, kinds: ["palletizing", "pick_and_place"],
  limits: { maxKg: 25, maxSide: null, minHours: null, states: ["TX"] },
  terms: { weeks: 6, sitePays: { kind: "once", low: 5000, high: 8000 }, siteProvides: ["floor_space", "power"],
    earliestStart: "within_month", afterPilot: "per_task" },
  statementVersion: PILOT_OFFER_CURRENT_STATEMENT_VERSION,
};
const ROBOTS = { kinds: ["arm", "mobile_arm"], models: ["UR10e"] };
const WORK = [
  { kind: "palletizing", robot: "arm", year: 2025, line: "Palletized mixed cartons at a beverage plant, two shifts.", url: null },
  { kind: "unloading", robot: "mobile_arm", year: 2024, line: "Unloaded floor-loaded trailers at a parcel hub.", url: null },
];
const CLEANING = { ...OFFER, kinds: ["cleaning"], limits: { ...OFFER.limits, states: "all_us" },
  terms: { ...OFFER.terms, sitePays: { kind: "monthly", low: 2000, high: 3000 } } };

let server: Server;
let base = "";
function signIn(record: { email: string }) {
  const token = `token-${record.email}`;
  seams.tokens.set(token, { uid: `uid-${record.email}`, email: record.email });
  return { Authorization: `Bearer ${token}` };
}
const CSRF = { "content-type": "application/json", cookie: "csrf_token=p-test", "x-csrf-token": "p-test" };
async function call(method: string, url: string, body?: unknown, headers: Record<string, string> = {}) {
  const response = await fetch(`${base}${url}`, { method, headers: { ...CSRF, ...headers }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  const raw = await response.text();
  return { status: response.status, raw, headers: response.headers, body: JSON.parse(raw) as Record<string, any> };
}
async function putOffer(record: { email: string }, offer: unknown) {
  const saved = await call("PUT", "/api/site-worlds/pilot-offer", offer, signIn(record));
  expect(saved.status, saved.raw).toBe(200);
}
const offerDoc = (record: { email: string }) => state.docs.get(`pilotOffers/${sha(record.email)}`) as Record<string, any>;
const slugOf = (record: { email: string }) => String(offerDoc(record)?.publicSlug);
async function offersFor(kind: string) {
  resetPublicCompaniesCache();
  return call("GET", `/api/public/job-offers?kind=${encodeURIComponent(kind)}`);
}
const names = (result: { body: Record<string, any> }) => result.body.companies.map((row: { name: string }) => row.name);

beforeEach(async () => {
  state.docs.clear();
  resetPublicCompaniesCache();
  resetFreeTextScreeningForTests();
  useFreeTextRedactor(async () => []);
  seams.tokens.clear();
  for (const record of [NORTH, SOUTH, ACME]) state.docs.set(`robotTeamAccess/${sha(record.email)}`, record);
  const app = express();
  app.use(express.json());
  app.use("/api/site-worlds", worldsRouter);
  app.use("/api/public/companies", companiesRouter);
  app.use("/api/public/job-offers", jobOffersRouter);
  server = createServer(app);
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", () => resolve()));
  const address = server.address();
  base = `http://127.0.0.1:${typeof address === "object" && address ? address.port : 0}`;
});
afterEach(async () => {
  await new Promise<void>((resolve, reject) => server.close(error => (error ? reject(error) : resolve())));
});

describe("GET /api/public/job-offers", () => {
  it("gives a listed company's offer of the kind with its terms, and leaves out one whose offers are of another kind", async () => {
    await putOffer(NORTH, { ...OFFER, robots: ROBOTS, pastWork: WORK });
    await putOffer(SOUTH, CLEANING);
    const result = await offersFor("palletizing");
    expect(result.status, result.raw).toBe(200);
    expect(result.headers.get("cache-control")).toBe("private, no-cache");
    expect(result.body).toEqual({ companies: [{ slug: slugOf(NORTH), name: "North Robotics", robots: ["arm", "mobile_arm"],
      offer: { kinds: OFFER.kinds, limits: OFFER.limits, terms: OFFER.terms }, pastWorkOfKind: 1 }] });
    expect(sanitizeJobOfferRows(result.body)).toEqual(result.body.companies);
    expect(payloadPriceFindings(result.body)).toEqual([]);
    // Never an id, a contact detail, a booking link or the website.
    for (const hidden of [sha(NORTH.email), NORTH.email, NORTH.name, "bookingUrl", "north.example", "@"]) expect(result.raw).not.toContain(hidden);
    expect(names(await offersFor("cleaning"))).toEqual(["South Robotics"]);
    expect((await offersFor("transport")).body).toEqual({ companies: [] });
  });

  it("gives a company's first published offer of the kind, with that offer's robots, and orders by past work of the kind, then name", async () => {
    await putOffer(NORTH, { ...OFFER, robots: ROBOTS, pastWork: WORK });
    await putOffer(NORTH, { ...CLEANING, offerIndex: 2, robotKinds: ["mobile"] });
    await putOffer(NORTH, { ...CLEANING, offerIndex: 3, robotKinds: ["humanoid"], terms: { ...CLEANING.terms, weeks: 2 } });
    await putOffer(SOUTH, CLEANING);
    await putOffer(ACME, { ...CLEANING, pastWork: [{ kind: "cleaning", robot: "mobile", year: 2025, line: "Cleaned a warehouse floor at night.", url: null }] });
    const result = await offersFor("cleaning");
    expect(names(result)).toEqual(["Acme Robotics", "North Robotics", "South Robotics"]);
    const north = result.body.companies[1];
    expect(north).toMatchObject({ robots: ["mobile"], offer: { kinds: ["cleaning"], terms: CLEANING.terms }, pastWorkOfKind: 0 });
    expect(result.body.companies[0].pastWorkOfKind).toBe(1);
    expect(payloadPriceFindings(result.body)).toEqual([]);
    // A paused offer is not given: the next published one of the kind is.
    await putOffer(NORTH, { ...CLEANING, offerIndex: 2, published: false });
    expect((await offersFor("cleaning")).body.companies[1]).toMatchObject({ robots: ["humanoid"], offer: { terms: { weeks: 2 } } });
  });

  it("leaves out a company that is unapproved, under lapsed Terms, the internal test company or not listed", async () => {
    await putOffer(NORTH, OFFER);
    await putOffer(SOUTH, OFFER);
    expect(names(await offersFor("palletizing"))).toEqual(["North Robotics", "South Robotics"]);
    state.docs.set(`robotTeamAccess/${sha(NORTH.email)}`, { ...NORTH, status: "applied" });
    state.docs.set(`robotTeamAccess/${sha(SOUTH.email)}`, { ...SOUTH, termsAcceptance: null });
    expect((await offersFor("palletizing")).body.companies).toEqual([]);
    state.docs.set(`robotTeamAccess/${sha(NORTH.email)}`, { ...NORTH, internal_test_company: { markedAtIso: "2026-11-25T00:00:00.000Z" } });
    expect((await offersFor("palletizing")).body.companies).toEqual([]);
    // A name a site may not read (contact details in it): not shown to a site, so not here.
    state.docs.set(`robotTeamAccess/${sha(NORTH.email)}`, { ...NORTH, company: "North Robotics call 415 555 0199" });
    expect((await offersFor("palletizing")).body.companies).toEqual([]);
    // Under the first statement, which does not list the company: not on the list, so not here.
    state.docs.set(`robotTeamAccess/${sha(NORTH.email)}`, NORTH);
    state.docs.set(`pilotOffers/${sha(ACME.email)}`, { ...OFFER, statementVersion: PILOT_OFFER_STATEMENT_VERSION });
    expect(names(await offersFor("palletizing"))).toEqual(["North Robotics"]);
  });

  it("counts only the past work of the kind that the company's page shows", async () => {
    await putOffer(NORTH, { ...OFFER, robots: ROBOTS, pastWork: WORK });
    const stored = offerDoc(NORTH);
    // A line no name check cleared, and one with contact details: neither is shown, so neither counts.
    state.docs.set(`pilotOffers/${sha(NORTH.email)}`, { ...stored, pastWork: [...stored.pastWork,
      { kind: "palletizing", robot: "arm", year: 2023, line: "Stacked cases for a dairy, one shift.", url: null },
      { kind: "palletizing", robot: "arm", year: 2023, line: "Call 415 555 0199", url: null }] });
    expect((await offersFor("palletizing")).body.companies[0].pastWorkOfKind).toBe(1);
    expect((await offersFor("unloading")).body.companies).toEqual([]);
  });

  it("refuses a kind not on the list with a plain error", async () => {
    for (const query of ["", "?kind=", "?kind=welding", "?kind=palletizing&kind=cleaning", "?kind=PALLETIZING"]) {
      const result = await call("GET", `/api/public/job-offers${query}`);
      expect(result.status, query).toBe(400);
      expect(result.body).toEqual({ error: expect.any(String) });
    }
  });

  // Owner, 2026-12-16 ("new one"): a company's terms show before posting once it publishes under `.6`; an offer published
  // under `.5` or earlier stays hidden here until its company publishes again under `.6`.
  it("gives an offer published under .6 and not one published under .5, whose words do not say a person who describes a job sees the terms", async () => {
    expect(PILOT_OFFER_CURRENT_STATEMENT_VERSION).toBe(PILOT_OFFER_STATEMENT_6_VERSION);
    await putOffer(NORTH, { ...OFFER, robots: ROBOTS, pastWork: WORK, statementVersion: PILOT_OFFER_STATEMENT_6_VERSION });
    await putOffer(SOUTH, { ...OFFER, statementVersion: PILOT_OFFER_STATEMENT_5_VERSION });
    expect(offerDoc(SOUTH).statementVersion).toBe(PILOT_OFFER_STATEMENT_5_VERSION);
    const result = await offersFor("palletizing");
    expect(result.status, result.raw).toBe(200);
    expect(names(result)).toEqual(["North Robotics"]);
    // Both are still listed: only the `.5` offer's terms are held back.
    resetPublicCompaniesCache();
    expect((await call("GET", "/api/public/companies")).body.companies.map((card: { name: string }) => card.name))
      .toEqual(["North Robotics", "South Robotics"]);
    // Once South publishes again, under `.6`, its offer is given too.
    await putOffer(SOUTH, OFFER);
    expect(offerDoc(SOUTH).statementVersion).toBe(PILOT_OFFER_STATEMENT_6_VERSION);
    expect(names(await offersFor("palletizing"))).toEqual(["North Robotics", "South Robotics"]);
  });

  it("leaves the public company list without terms", async () => {
    await putOffer(NORTH, { ...OFFER, robots: ROBOTS, pastWork: WORK });
    resetPublicCompaniesCache();
    const listed = await call("GET", "/api/public/companies");
    expect(listed.body.companies.map((card: { name: string }) => card.name)).toEqual(["North Robotics"]);
    expect(listed.raw).not.toMatch(/"(?:terms|weeks|sitePays|siteProvides|earliestStart|afterPilot|low|high)"/);
    expect((await call("GET", `/api/public/companies/${slugOf(NORTH)}`)).raw).not.toMatch(/"(?:terms|sitePays|low|high)"/);
  });
});
