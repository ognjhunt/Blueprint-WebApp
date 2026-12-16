// @vitest-environment node
/**
 * Past deployments a company adds, done outside Fullshift (owner, 2026-12-16), OFFLINE: the real offer form, the company's
 * own routes and the public page, against the fake Firestore, in the style of `public-job-offers.test.ts`.
 *
 * What this pins: the page starts once the company is listed; a save round-trips how long it ran and still running, keeps
 * old entries exactly as they were (no new key appears on them), takes 20 and refuses 21, and screens each line as the
 * offer form does; the offer form saved without past work keeps it; the public page shows the new facts only when set.
 */
import express from "express";
import { createHash } from "node:crypto";
import { createServer, type Server } from "node:http";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sharedFakeFirestoreState as state } from "./helpers/fake-firestore";
import { currentTermsAcceptance } from "./helpers/sharedJob";
import { PILOT_OFFER_CURRENT_STATEMENT_VERSION, PILOT_OFFER_STATEMENT_VERSION } from "../../client/src/lib/pilotOffers";
import { PAST_DEPLOYMENTS_PUBLISH_FIRST, PAST_DEPLOYMENTS_TOO_MANY, PAST_WORK_MONTHS_REFUSED } from "../../client/src/lib/pastDeployments";
import { PAST_WORK_NOT_CHECKED, PROFILE_REFUSAL_SENTENCES } from "../../client/src/lib/companyProfiles";

vi.mock("../../client/src/lib/firebaseAdmin", async () => {
  const { sharedFakeFirestore, FAKE_FIELD_DELETE } = await import("./helpers/fake-firestore");
  return { default: { firestore: { FieldValue: { serverTimestamp: () => "SERVER_TIMESTAMP", delete: () => FAKE_FIELD_DELETE } } },
    dbAdmin: sharedFakeFirestore, authAdmin: null, storageAdmin: null };
});
vi.mock("../logger", () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }));
const seams = vi.hoisted(() => ({ tokens: new Map<string, { uid: string; email: string }>() }));
vi.mock("../middleware/verifyFirebaseToken", () => ({ default: (req: express.Request, res: express.Response, next: () => void) => {
  const account = seams.tokens.get(String(req.headers.authorization ?? "").replace(/^Bearer /, ""));
  res.locals.firebaseUser = account ? { uid: account.uid, email: account.email, email_verified: true } : undefined;
  next();
} }));
vi.mock("../utils/robotTeamLibraryAccess", () => ({ companyViewerForRequest: async () => ({ access: {}, viewer: null }),
  libraryAccessForRequest: async () => ({}) }));
vi.mock("../utils/email", () => ({ sendEmail: vi.fn(async () => { throw new Error("No email is sent from this test"); }) }));

const { default: worldsRouter } = await import("../routes/site-worlds");
const { default: companiesRouter } = await import("../routes/public-companies");
const { companyPastDeploymentsRouter } = await import("../routes/past-deployments");
const { resetPublicCompaniesCache } = await import("../utils/companyProfileCache");
const { resetFreeTextScreeningForTests, useFreeTextRedactor } = await import("../utils/freeTextScreening");

const sha = (email: string) => createHash("sha256").update(email.trim().toLowerCase()).digest("hex");
const NORTH = { partnerRole: "deployment", termsAcceptance: currentTermsAcceptance(), termsAcceptedByUid: "uid-contact@north.example",
  name: "Person North", email: "contact@north.example", company: "North Robotics", website: "https://north.example", status: "approved",
  newJobAlertsOptIn: false, appliedAtIso: "2026-11-01T00:00:00.000Z", updatedAtIso: "2026-11-01T00:00:00.000Z",
  decidedAtIso: "2026-11-02T00:00:00.000Z", decidedBy: "ops", decisionNote: null };
const OFFER = {
  published: true, kinds: ["palletizing", "pick_and_place"],
  limits: { maxKg: 25, maxSide: null, minHours: null, states: ["TX"] },
  terms: { weeks: 6, sitePays: { kind: "once", low: 5000, high: 8000 }, siteProvides: ["floor_space", "power"],
    earliestStart: "within_month", afterPilot: "per_task" },
  statementVersion: PILOT_OFFER_CURRENT_STATEMENT_VERSION,
};
const WORK = [
  { kind: "palletizing", robot: "arm", year: 2025, line: "Palletized mixed cartons at a beverage plant, two shifts.", url: null },
  { kind: "unloading", robot: "mobile_arm", year: 2024, line: "Unloaded floor-loaded trailers at a parcel hub.", url: null },
];

let server: Server;
let base = "";
let nameCheckAnswers = true;
const AUTH = { Authorization: "Bearer token-north" };
const CSRF = { "content-type": "application/json", cookie: "csrf_token=p-test", "x-csrf-token": "p-test" };
async function call(method: string, url: string, body?: unknown) {
  const response = await fetch(`${base}${url}`, { method, headers: { ...CSRF, ...AUTH }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  const raw = await response.text();
  return { status: response.status, raw, body: JSON.parse(raw) as Record<string, any> };
}
const offerDoc = () => state.docs.get(`pilotOffers/${sha(NORTH.email)}`) as Record<string, any>;
const publish = async (offer: unknown = { ...OFFER, pastWork: WORK }) => {
  const saved = await call("PUT", "/api/site-worlds/pilot-offer", offer);
  expect(saved.status, saved.raw).toBe(200);
};
const read = () => call("GET", "/api/past-deployments");
const save = (entries: unknown[]) => call("PUT", "/api/past-deployments", { entries });

beforeEach(async () => {
  state.docs.clear();
  resetPublicCompaniesCache();
  resetFreeTextScreeningForTests();
  nameCheckAnswers = true;
  useFreeTextRedactor(async () => nameCheckAnswers ? [] : null);
  seams.tokens.clear();
  seams.tokens.set("token-north", { uid: "uid-north", email: NORTH.email });
  state.docs.set(`robotTeamAccess/${sha(NORTH.email)}`, NORTH);
  const app = express();
  app.use(express.json());
  app.use("/api/site-worlds", worldsRouter);
  app.use("/api/public/companies", companiesRouter);
  app.use("/api/past-deployments", companyPastDeploymentsRouter);
  server = createServer(app);
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", () => resolve()));
  const address = server.address();
  base = `http://127.0.0.1:${typeof address === "object" && address ? address.port : 0}`;
});
afterEach(async () => {
  await new Promise<void>((resolve, reject) => server.close(error => (error ? reject(error) : resolve())));
});

describe("the company's own past deployments", () => {
  it("start only once the company is listed", async () => {
    expect((await read()).body).toEqual({ page: false });
    const early = await save([WORK[0]]);
    expect([early.status, early.body.error]).toEqual([409, PAST_DEPLOYMENTS_PUBLISH_FIRST]);
    // Under the first statement, which does not list the company: still no page.
    await publish({ ...OFFER, statementVersion: PILOT_OFFER_STATEMENT_VERSION });
    expect((await read()).body).toEqual({ page: false });
    await publish();
    expect((await read()).body).toEqual({ page: true, slug: offerDoc().publicSlug, entries: WORK });
  });

  it("round-trip how long it ran and still running, keep old entries as they were, take 20 and refuse 21", async () => {
    await publish();
    expect(offerDoc().pastWork).toEqual(WORK);
    const saved = await save([{ ...WORK[0], months: 14, running: true }, { ...WORK[1], months: null, running: false }]);
    expect(saved.status, saved.raw).toBe(200);
    expect(saved.body).toEqual({ ok: true, view: { page: true, slug: offerDoc().publicSlug, entries: [{ ...WORK[0], months: 14, running: true }, WORK[1]] } });
    expect(offerDoc().pastWork).toEqual([{ ...WORK[0], months: 14, running: true }, WORK[1]]);
    // The offer form saved again without past work keeps it, the new facts with it.
    await publish(OFFER);
    expect(offerDoc().pastWork).toEqual([{ ...WORK[0], months: 14, running: true }, WORK[1]]);
    // An offer form loaded before 2026-12-16 sends the entries without the new facts: they are kept.
    await publish({ ...OFFER, pastWork: WORK });
    expect(offerDoc().pastWork).toEqual([{ ...WORK[0], months: 14, running: true }, WORK[1]]);
    const twenty = Array.from({ length: 20 }, (_, at) => ({ ...WORK[1], year: 2000 + at }));
    expect((await save(twenty)).status).toBe(200);
    expect(offerDoc().pastWork).toHaveLength(20);
    const refused = await save([...twenty, WORK[0]]);
    expect([refused.status, refused.body.error]).toEqual([400, PAST_DEPLOYMENTS_TOO_MANY]);
    for (const months of [0, 601, 1.5]) expect((await save([{ ...WORK[0], months }])).body.error).toBe(PAST_WORK_MONTHS_REFUSED);
    expect(offerDoc().pastWork).toHaveLength(20);
  });

  it("screen each line as the offer form does, and say when a line could not be checked yet", async () => {
    await publish();
    expect((await save([{ ...WORK[0], line: "Palletizing for Acme Foods" }])).body.error).toBe(PROFILE_REFUSAL_SENTENCES.profile_name);
    expect((await save([{ ...WORK[0], line: "Email sales@north.example" }])).body.error).toBe(PROFILE_REFUSAL_SENTENCES.profile_contact);
    expect((await save([{ ...WORK[0], url: "https://south.example/x" }])).body.error).toBe(PROFILE_REFUSAL_SENTENCES.past_work_link);
    expect(offerDoc().pastWork).toEqual(WORK);
    nameCheckAnswers = false;
    const unchecked = await save([...WORK, { ...WORK[0], year: 2023, line: "Stacked cases at a dairy, one shift." }]);
    expect(unchecked.status, unchecked.raw).toBe(200);
    expect(unchecked.body).toMatchObject({ fieldError: PAST_WORK_NOT_CHECKED, view: { unchecked: true } });
    // The lines cleared before stay cleared; the new one is shown to nobody yet.
    resetPublicCompaniesCache();
    const page = await call("GET", `/api/public/companies/${offerDoc().publicSlug}`);
    expect(page.body.profile.pastWork).toEqual(WORK);
  });

  it("show the new facts on the public page only when set", async () => {
    await publish();
    await save([{ ...WORK[0], months: 3 }, WORK[1]]);
    resetPublicCompaniesCache();
    const page = await call("GET", `/api/public/companies/${offerDoc().publicSlug}`);
    expect(page.body.profile.pastWork).toEqual([{ ...WORK[0], months: 3 }, WORK[1]]);
  });
});
