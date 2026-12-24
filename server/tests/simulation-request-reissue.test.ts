// @vitest-environment node
/**
 * Owner decision 2026-11-28: a company's FIRST simulation request for a job starts a spending window of its own. When
 * the job's grant has ended or has less than `SIMULATION_BUILD_MIN_REMAINING_SECONDS` left, the request's transaction
 * re-issues the same grant (`reissueWebsiteSceneSponsorshipForSimulationRequest`): same scope, new issue time and expiry.
 *
 * Against the fake Firestore with the real company route, the real request code and the real grant issuing code (a real
 * grant, issued by `loadWebsiteSceneSponsorship` as the Pipeline's hand-off does). Faked as in
 * `simulation-on-request.test.ts`: sign-in, the sharing rule's read and Fullshift's internal test company's id.
 *
 * What this pins: the re-issue and what it writes, in one transaction; every guard refusing with the existing sentence and
 * writing nothing; today's path byte for byte while the grant covers a build; the job's cap and its paid-request count
 * unchanged by a re-issue; and the pages' states.
 */
// The simulation is switched off (owner, 2026-12-24); these tests are of the feature, so they run with it on.
import { setSimulationOnForTests } from "../../client/src/lib/simulationRequest";
import { beforeEach as turnSimulationOn } from "vitest";
turnSimulationOn(() => setSimulationOnForTests(true));
import express from "express";
import { createServer, type Server } from "node:http";
import { createHash } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { sharedFakeFirestoreState as state, sharedFakeFirestore } from "./helpers/fake-firestore";
import { currentTermsAcceptance, sharedRecordingGrant } from "./helpers/sharedJob";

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
vi.mock("../utils/teamJobAccess", async importOriginal => {
  const actual = await importOriginal<typeof import("../utils/teamJobAccess")>();
  const { sharedFakeFirestore } = await import("./helpers/fake-firestore");
  return { ...actual, loadCompanyJobAccess: vi.fn(async (id: string, _given: unknown, tx?: { get(ref: unknown): Promise<any> },
    options: { internalTestCompany?: boolean } = {}) => {
    const ref = sharedFakeFirestore.collection("inboundRequests").doc(id);
    const record = (tx ? await tx.get(ref) : await ref.get()).data() ?? null;
    const internalJob = Boolean(record?.internal_test);
    const listed = record?.test_listed === true && internalJob === Boolean(options.internalTestCompany);
    return { record, access: { listed, reason: listed ? null : "not_listed", evaluationAvailable: false,
      details: { title: "Palletizing opportunity", taskFamily: "Palletizing" } }, brief: undefined, session: undefined };
  }) };
});
vi.mock("../utils/internalTestCompany", async importOriginal => ({ ...await importOriginal<typeof import("../utils/internalTestCompany")>(),
  isInternalTestCompanyRow: (_id: unknown, record: any) => record?.fixture_internal_test_company === true,
  hasInternalTestCompanyMarker: (record: any) => record?.fixture_internal_test_company === true }));

const { projectWebsiteTaskContext, taskContextSiteIdentity } = await import("../utils/websiteTaskContext");
const { projectWebsiteCaptureRights } = await import("../utils/websiteCaptureRights");
const G = await import("../utils/websiteSceneSponsorship");
const S = await import("../utils/simulationRequest");
const W = await import("../../client/src/lib/simulationRequest");
const { sealWebsiteJobWindowEnding, sealWebsiteJobNoGrantEnding } = await import("../utils/websiteJobWindowEnding");
const { websiteJobSpend, transactionJobLedgerReader } = await import("../utils/websiteJobCeiling");
const { default: worldsRouter } = await import("../routes/site-worlds");

const DAY = 86400;
const NOW = Date.UTC(2026, 10, 28, 12);
const ID = "job-reissue";
const sha = (email: string) => createHash("sha256").update(email.trim().toLowerCase()).digest("hex");
const jobDoc = () => state.docs.get(`inboundRequests/${ID}`) as Record<string, any>;
const POLICY = { owner: { user_id: "blueprint", organization_id: "blueprint" }, upstream_max_spend_usd: 1, native_max_spend_usd: 1,
  max_total_spend_usd: 2, max_paid_attempts: 2, ttl_seconds: 7 * DAY, provider_terms_reference: `sha256:${"c".repeat(64)}` };
const setPolicy = (changes: Record<string, unknown> = {}) =>
  vi.stubEnv("BLUEPRINT_WEBSITE_SCENE_SPONSORSHIP_JSON", JSON.stringify({ ...POLICY, ...changes }));

function seedCompany(tag: string, extra: Record<string, unknown> = {}) {
  const email = `contact@${tag}.example`;
  state.docs.set(`robotTeamAccess/${sha(email)}`, { partnerRole: "deployment", termsAcceptance: currentTermsAcceptance(),
    termsAcceptedByUid: `uid-${email}`, name: `Person ${tag}`, email, company: `${tag} Robotics`, website: `https://${tag}.example`,
    status: "approved", appliedAtIso: "2026-11-01T00:00:00.000Z", updatedAtIso: "2026-11-01T00:00:00.000Z",
    decidedAtIso: "2026-11-02T00:00:00.000Z", ...extra });
  return { email, companyId: sha(email) };
}

/** A listed site job created after the change, with a real grant issued `issuedDaysAgo` days before NOW. */
async function seedJob(issuedDaysAgo: number, changes: Record<string, unknown> = {}) {
  state.docs.set(`inboundRequests/${ID}`, { requestId: ID, test_listed: true, [S.SIMULATION_ON_REQUEST_FIELD]: true,
    request: { buyerType: "site_operator", capture_mode: "self_capture", capture_region: "us", consent_attestation: sharedRecordingGrant() },
    ...changes });
  state.docs.set(`siteTaskBriefs/${ID}`, { requestId: ID, summary: "Stack the cartons onto the pallet.", confirmedAtIso: null });
  const record = jobDoc();
  const expected = projectWebsiteTaskContext(state.docs.get(`siteTaskBriefs/${ID}`) as never, projectWebsiteCaptureRights(record), {
    siteIdentity: await taskContextSiteIdentity(record), inventory: null, purpose: "scene_preparation" }).context_digest;
  const spy = vi.spyOn(Date, "now").mockReturnValue(NOW - issuedDaysAgo * DAY * 1000);
  try {
    return await G.loadWebsiteSceneSponsorship(ID, true, `walkthrough-${ID}`, { purpose: "scene_preparation",
      expected_task_context_digest: expected });
  } finally { spy.mockRestore(); }
}

let server: Server, base = "";
const realFetch = globalThis.fetch;
async function press(email: string) {
  seams.tokens.set(`token-${email}`, { uid: `uid-${email}`, email });
  const response = await realFetch(`${base}/api/site-worlds/jobs/${ID}/simulation-request`, { method: "POST",
    headers: { Authorization: `Bearer token-${email}`, "content-type": "application/json", cookie: "csrf_token=sim-test",
      "x-csrf-token": "sim-test" }, body: "{}" });
  return { status: response.status, body: await response.json() as Record<string, any> };
}
const snapshot = () => structuredClone(Object.fromEntries([...state.docs.entries()].sort(([a], [b]) => a.localeCompare(b))));
/** Every field of a grant but its digest, expiry and issue time. */
const scopeOf = (grant: Record<string, any>) => {
  const { authority_digest: _d, expires_at_epoch: _e, consent: { accepted_at_epoch: _a, ...consent }, ...rest } = grant;
  return { ...rest, consent };
};

beforeAll(async () => {
  const app = express();
  app.use(express.json());
  app.use("/api/site-worlds", worldsRouter);
  server = createServer(app);
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
});
afterAll(async () => { await new Promise<void>(resolve => server.close(() => resolve())); vi.unstubAllEnvs(); });
beforeEach(() => {
  state.docs.clear();
  vi.unstubAllEnvs();
  vi.stubEnv("CAPTURE_LIFECYCLE_PIPELINE_BASE_URL", "");
  vi.stubEnv("CAPTURE_UPLOAD_INTAKE_FORWARD_URL", "");
  vi.stubEnv("CAPTURE_UPLOAD_INTAKE_FORWARD_TOKEN", "");
  setPolicy();
});

/** Presses at NOW (the route's own clock). */
async function pressAtNow(email: string) {
  const spy = vi.spyOn(Date, "now").mockReturnValue(NOW);
  try { return await press(email); } finally { spy.mockRestore(); }
}

describe("a first request on a job whose grant ended re-issues it", () => {
  it("writes the same grant with a new issue time and expiry, the old one in the history, the row and the push", async () => {
    const north = seedCompany("north");
    const old = await seedJob(8);
    expect(old.expires_at_epoch).toBe(NOW / 1000 - DAY);
    expect(S.simulationRequestState(jobDoc(), ID, NOW / 1000)).toBe("can_ask");
    const answer = await pressAtNow(north.email);
    expect(answer).toMatchObject({ status: 200, body: { ok: true, already: false, message: W.SIMULATION_ASKED } });
    const record = jobDoc();
    const grant = record.website_scene_sponsorship;
    expect(grant.consent.accepted_at_epoch).toBe(NOW / 1000);
    expect(grant.expires_at_epoch).toBe(NOW / 1000 + 7 * DAY);
    expect(grant.authority_digest).not.toBe(old.authority_digest);
    expect(Object.keys(grant).sort()).toEqual(Object.keys(old).sort());
    expect(scopeOf(grant)).toEqual(scopeOf(old));
    for (const field of ["owner", "preparation_max_total_spend_usd", "upstream_max_spend_usd", "max_total_spend_usd",
      "max_paid_attempts", "scene_configuration_max_retries", "policy_digest", "task_context_digest", "capture_id", "site_consents"])
      expect(grant[field], field).toEqual(old[field]);
    expect(record.website_scene_sponsorship_history).toEqual([old]);
    expect(record[G.WEBSITE_SCENE_SPONSORSHIP_REISSUE_FIELD]).toEqual({ schema_version: "website_scene_sponsorship_reissue.v1",
      reason: "simulation_request", reissued_at_epoch: NOW / 1000, parent_authority_digest: old.authority_digest,
      parent_expires_at_epoch: old.expires_at_epoch, authority_digest: grant.authority_digest });
    expect(S.storedSimulationRequest(record)).toMatchObject({ source: "company", first_row_id: north.companyId, count: 1 });
    expect(S.storedSimulationRequestPush(record)?.state).toBe("pending");
    expect(state.docs.has(`inboundRequests/${ID}/simulationRequests/${north.companyId}`)).toBe(true);
    // The issuing code's own non-creating read takes the new grant, and the queued push no longer meets an ended grant.
    const spy = vi.spyOn(Date, "now").mockReturnValue(NOW + 1000);
    try { expect(await G.loadWebsiteSceneSponsorship(ID, false)).toEqual(grant); } finally { spy.mockRestore(); }
    expect(S.grantCoversSimulationBuild(record, ID, NOW / 1000)).toBe(true);
  });

  it("re-issues a grant whose window is ending (less than the room a build needs), not only one that ended", async () => {
    const north = seedCompany("north");
    const old = await seedJob(5);
    expect((await pressAtNow(north.email)).status).toBe(200);
    expect(jobDoc().website_scene_sponsorship.expires_at_epoch).toBe(NOW / 1000 + 7 * DAY);
    expect(jobDoc().website_scene_sponsorship_history).toEqual([old]);
  });

  it("is one transaction: when the request row cannot be written, the grant is not re-issued either", async () => {
    const north = seedCompany("north");
    const old = await seedJob(8);
    // A stray row for this company without a summary on the job: the row's create fails inside the transaction.
    state.docs.set(`inboundRequests/${ID}/simulationRequests/${north.companyId}`, { stray: true });
    const before = snapshot();
    expect((await pressAtNow(north.email)).status).toBeGreaterThanOrEqual(500);
    expect(snapshot()).toEqual(before);
    expect(jobDoc().website_scene_sponsorship).toEqual(old);
  });

  it("keeps the window the grant was issued with when only the configured window length changed", async () => {
    const north = seedCompany("north");
    const old = await seedJob(8);
    setPolicy({ ttl_seconds: 3 * DAY });
    expect((await pressAtNow(north.email)).status).toBe(200);
    const grant = jobDoc().website_scene_sponsorship;
    expect(grant.expires_at_epoch - grant.consent.accepted_at_epoch).toBe(7 * DAY);
    expect(grant.policy_digest).toBe(old.policy_digest);
  });

  it("carries the unnamed-task marker to the new grant when it named the old one", async () => {
    const north = seedCompany("north");
    const old = await seedJob(8);
    const { UNNAMED_TASK_GRANT_FIELD } = await import("../utils/preparationGrantTask");
    jobDoc()[UNNAMED_TASK_GRANT_FIELD] = old.authority_digest;
    expect((await pressAtNow(north.email)).status).toBe(200);
    expect(jobDoc()[UNNAMED_TASK_GRANT_FIELD]).toBe(jobDoc().website_scene_sponsorship.authority_digest);
  });
});

describe("each guard refuses with the existing sentence and writes nothing", () => {
  const refusedCases: Array<[string, (old: Record<string, any>) => void | Promise<void>, "can_ask" | "cannot_ask"]> = [
    ["a drifted policy (a cap)", () => { setPolicy({ max_total_spend_usd: 3 }); }, "cannot_ask"],
    ["a drifted policy (the attempts)", () => { setPolicy({ max_paid_attempts: 3 }); }, "cannot_ask"],
    ["an unconfigured policy", () => { vi.stubEnv("BLUEPRINT_WEBSITE_SCENE_SPONSORSHIP_JSON", ""); }, "cannot_ask"],
    ["a recorded window ending", old => { jobDoc().website_job_window_ending = sealWebsiteJobWindowEnding({ request_id: ID,
      authority_digest: old.authority_digest, window_ended_at_epoch: old.expires_at_epoch, recorded_at_iso: "2026-11-27T13:00:00.000Z",
      notice: "none_emails_retired" }); }, "cannot_ask"],
    ["a scene intake", () => { state.docs.set("taskEvaluationSceneIntakes/intake-1", { website_request_id: ID }); }, "can_ask"],
    ["a reservation", () => { jobDoc().website_preparation_reservations = { ["d".repeat(64)]: { command_digest: "x",
      admission: { maximum_cost_usd: 0.1, request_count: 1 } } }; }, "cannot_ask"],
    ["an owner's amendment", old => { jobDoc().website_preparation_limit_amendment = { authority_digest: old.authority_digest,
      max_requests: 4, approved_by: "blueprint", approval_reference: "fixture", approved_at_epoch: 1, amendment_digest: "x" }; }, "cannot_ask"],
    ["a recorded time-only extension", () => { jobDoc().website_scene_sponsorship_execution_window = { fixture: true }; }, "cannot_ask"],
    ["a changed task context", () => { (state.docs.get(`siteTaskBriefs/${ID}`) as any).summary = "Wrap the pallet."; }, "can_ask"],
    ["a grant whose digest does not verify", () => { jobDoc().website_scene_sponsorship.max_paid_attempts = 9; }, "cannot_ask"],
  ];
  it.each(refusedCases)("%s", async (_name, change, pageState) => {
    const north = seedCompany("north");
    const old = await seedJob(8);
    await change(old);
    // The page says what the job record alone can show; the press's transaction is the authority.
    expect(S.simulationRequestState(jobDoc(), ID, NOW / 1000)).toBe(pageState);
    const before = snapshot();
    const answer = await pressAtNow(north.email);
    expect(answer.status).toBe(409);
    expect(answer.body.error).toBe(W.SIMULATION_CANNOT_BE_ASKED);
    expect(W.SIMULATION_CANNOT_BE_ASKED).toBe("A simulation can no longer be built for this job.");
    expect(snapshot()).toEqual(before);
  });

  it("a grant whose own window is shorter than the room a build needs: its re-issue could not cover a build, so nothing is written", async () => {
    const north = seedCompany("north");
    // Issued under a one-day window, ended a day ago. Re-issued, it would again run one day: less than a build needs.
    setPolicy({ ttl_seconds: DAY });
    const old = await seedJob(2);
    expect(old.expires_at_epoch - old.consent.accepted_at_epoch).toBe(DAY);
    expect(S.simulationRequestState(jobDoc(), ID, NOW / 1000)).toBe("cannot_ask");
    const before = snapshot();
    const answer = await pressAtNow(north.email);
    expect(answer.status).toBe(409);
    expect(answer.body.error).toBe(W.SIMULATION_CANNOT_BE_ASKED);
    expect(snapshot()).toEqual(before);
  });

  // Owner, 2026-12-02 (remove friction): a refusal that protects no money, rights or privacy goes. Fullshift's internal
  // test company asks on an internal test job as any company does, and the same issuing code re-issues its grant.
  it("an internal test job: Fullshift's internal test company's press re-issues its grant as any company's does", async () => {
    const tester = seedCompany("tester", { fixture_internal_test_company: true });
    const old = await seedJob(8, { internal_test: { label: "fixture" } });
    expect(S.simulationRequestState(jobDoc(), ID, NOW / 1000)).toBe("can_ask");
    expect((await pressAtNow(tester.email)).status).toBe(200);
    const grant = jobDoc().website_scene_sponsorship;
    expect(scopeOf(grant)).toEqual(scopeOf(old));
    expect(grant.expires_at_epoch).toBe(NOW / 1000 + 7 * DAY);
    expect(jobDoc().website_scene_sponsorship_history).toEqual([old]);
  });

  // A no-grant ending recorded while the job waited for its first grant stops speaking for it once a grant is issued
  // (`recordedWebsiteJobNoGrantEnding`), and the Pipeline reads it only before a capture's first grant: it no longer
  // refuses the re-issue (owner, 2026-12-02).
  it("a no-grant ending left from before the job's grant: the press re-issues the grant", async () => {
    const north = seedCompany("north");
    const old = await seedJob(8);
    jobDoc().website_job_no_grant_ending = sealWebsiteJobNoGrantEnding({ request_id: ID, waiting_on: "blueprint",
      waiting_since_epoch: 1_790_000_000, ended_at_epoch: 1_790_600_000, recorded_at_iso: "2026-11-20T00:00:00.000Z",
      notice: "none_emails_retired" });
    expect(S.simulationRequestState(jobDoc(), ID, NOW / 1000)).toBe("can_ask");
    expect((await pressAtNow(north.email)).status).toBe(200);
    expect(jobDoc().website_scene_sponsorship_history).toEqual([old]);
    expect(jobDoc().website_scene_sponsorship.expires_at_epoch).toBe(NOW / 1000 + 7 * DAY);
  });

  it.each([["withdrawn", () => { jobDoc().capture_withdrawal = { requested_at_iso: "2026-11-28T00:00:00.000Z" }; }],
    ["unlisted", () => { jobDoc().test_listed = false; }],
    ["revoked", () => { jobDoc().request.consent_attestation.revoked_at_iso = "2026-11-28T00:00:00.000Z"; }]])(
    "a %s job is refused as before, and nothing is written", async (_name, change) => {
      const north = seedCompany("north");
      await seedJob(8);
      change();
      expect(G.simulationRequestReissueRefusal(jobDoc(), ID, NOW / 1000, S.SIMULATION_BUILD_MIN_REMAINING_SECONDS)?.ok)
        .toBe(_name === "unlisted" ? undefined : false);
      const before = snapshot();
      expect(await pressAtNow(north.email)).toEqual({ status: 409, body: { error: W.SIMULATION_ASK_NOT_SHARED } });
      expect(snapshot()).toEqual(before);
    });

  it("a second request never re-issues: the job's grant stays as the first request left it", async () => {
    const north = seedCompany("north"), south = seedCompany("south");
    await seedJob(8);
    expect((await pressAtNow(north.email)).status).toBe(200);
    const afterFirst = structuredClone(jobDoc());
    // Weeks later the re-issued grant has ended too; the second company is told it was already asked for.
    const spy = vi.spyOn(Date, "now").mockReturnValue(NOW + 30 * DAY * 1000);
    try {
      expect((await press(south.email)).body).toMatchObject({ ok: true, already: true, message: W.SIMULATION_ALREADY_ASKED });
    } finally { spy.mockRestore(); }
    const record = jobDoc();
    for (const field of ["website_scene_sponsorship", "website_scene_sponsorship_history", G.WEBSITE_SCENE_SPONSORSHIP_REISSUE_FIELD])
      expect(record[field], field).toEqual(afterFirst[field]);
    // And the function itself refuses once a request is on record.
    expect(G.simulationRequestReissueRefusal(record, ID, NOW / 1000 + 30 * DAY, S.SIMULATION_BUILD_MIN_REMAINING_SECONDS))
      .toEqual({ ok: false, reason: "request_on_record" });
  });

  it("an internal test job is never re-issued at creation either", async () => {
    await seedJob(8, { internal_test: { label: "fixture" } });
    const before = snapshot();
    expect(await S.recordInternalTestSimulationRequest(ID, NOW)).toBe(false);
    expect(snapshot()).toEqual(before);
  });
});

describe("a request while the grant still covers a build", () => {
  it("re-issues nothing: today's path, byte for byte", async () => {
    const north = seedCompany("north");
    const old = await seedJob(1);
    const before = structuredClone(jobDoc());
    expect((await pressAtNow(north.email)).status).toBe(200);
    const record = jobDoc();
    expect(record.website_scene_sponsorship).toEqual(old);
    const { simulation_request: _s, simulation_request_push: _p, simulation_request_push_next_at_ms: _n, ...rest } = record;
    expect(rest).toEqual(before);
    expect(G.simulationRequestReissueRefusal(before, ID, NOW / 1000, S.SIMULATION_BUILD_MIN_REMAINING_SECONDS))
      .toEqual({ ok: false, reason: "grant_still_covers_build" });
  });
});

describe("spend keyed on the job is not reset", () => {
  it("reads the job's $40 cap figures and its paid-request count the same before and after a re-issue", async () => {
    const north = seedCompany("north");
    const old = await seedJob(8);
    // Something the job already spent on a ledger keyed on the job (a model lane call).
    state.docs.set(`inboundRequests/${ID}/modelLaneReservations/lane-1`, { lane: "fixture",
      admission: { maximum_cost_usd: 0.25 } });
    const spend = () => sharedFakeFirestore.runTransaction(async (tx: any) => websiteJobSpend({
      record: (await tx.get(sharedFakeFirestore.collection("inboundRequests").doc(ID))).data(),
      reader: transactionJobLedgerReader(sharedFakeFirestore, tx, ID) }));
    const before = await spend();
    expect(before.total_micros).toBe(250_000);
    expect(before.unreadable).toEqual([]);
    expect((await pressAtNow(north.email)).status).toBe(200);
    expect(await spend()).toEqual(before);
    const grant = jobDoc().website_scene_sponsorship;
    expect(grant.max_paid_attempts).toBe(old.max_paid_attempts);
    expect(jobDoc().website_preparation_reservations).toBeUndefined();
    // Under the new grant the job's request limit is the grant's own, counted on the job: one more than it allows is refused.
    vi.stubEnv("TASK_EVALUATION_SCENE_PROVIDER_TERMS_JSON", JSON.stringify({ vast: { digest: grant.consent.provider_terms_reference,
      label: "Synthetic", url: "https://example.com/terms" } }));
    const reserve = (key: string, count: number) => G.reserveWebsitePreparationSpend(ID, { task_context_digest: grant.task_context_digest,
      allocation_binding_digest: `sha256:${key.repeat(64)}`, resource_class: "gpu_render", provider: "vast", maximum_cost_usd: 0.1,
      request_count: count });
    const spy = vi.spyOn(Date, "now").mockReturnValue(NOW + 1000);
    try {
      await expect(reserve("e", old.max_paid_attempts + 1)).rejects.toThrow("website_scene_preparation_budget_exhausted");
      expect(await reserve("f", old.max_paid_attempts)).toMatchObject({ status: "admitted", sponsorship_digest: grant.authority_digest });
      await expect(reserve("a", 1)).rejects.toThrow("website_scene_preparation_budget_exhausted");
    } finally { spy.mockRestore(); }
  });
});

describe("the pages", () => {
  it("offer the company's button on a listed job whose grant ended, and tell the site a simulation is built if a company asks", async () => {
    await seedJob(8);
    expect(S.companySimulationStatus(jobDoc(), ID, null, NOW / 1000)).toEqual({ simulationStatus: W.SIMULATION_ON_REQUEST_COMPANY,
      simulationRequest: { state: "can_ask" } });
    const { jobOutlook } = await import("../utils/jobOutlook");
    const site = { consentRevoked: false, closedByOwner: false, answer: { state: "ready" as const, unsized: false, reason: null },
      windowEnded: false, noGrantEnded: false, preparation: { state: "awaiting_inputs", geometryOnlyEnd: false }, scene: null, proof: null };
    expect(jobOutlook({ ...site, simulationRequest: S.simulationRequestState(jobDoc(), ID, NOW / 1000) })).toEqual({ phase: "building",
      reason: "simulation_on_request", sentence: "A simulation of your site is built if a company asks for one." });
    // A job the re-issue would refuse on its record says none will be built, as before.
    setPolicy({ max_total_spend_usd: 3 });
    expect(S.companySimulationStatus(jobDoc(), ID, null, NOW / 1000)).toEqual({ simulationStatus: "There is no simulation for this job." });
    expect(jobOutlook({ ...site, simulationRequest: S.simulationRequestState(jobDoc(), ID, NOW / 1000) }).reason).toBe("simulation_not_built");
  });
});
