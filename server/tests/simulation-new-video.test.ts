// @vitest-environment node
/**
 * A company asked for the job's simulation and the site then sent a new video (finding F1-0). The Pipeline keeps a
 * request per capture, so the request on record is sent again for the new video, unless a simulation scan is already paid
 * for or held on the job: a second one does not fit the job's cap, and a job with a paid simulation must not read as
 * failed. Against the fake Firestore with the real publication, activation, push and sweeps. Faked: the capture's source
 * and binding reads, the sharing rule's read, and the Pipeline's answers.
 */
// The simulation is switched off (owner, 2026-12-24); these tests are of the feature, so they run with it on.
import { setSimulationOnForTests } from "../../client/src/lib/simulationRequest";
import { beforeEach as turnSimulationOn } from "vitest";
turnSimulationOn(() => setSimulationOnForTests(true));
import { beforeEach, describe, expect, it, vi } from "vitest";
import { sharedFakeFirestoreState as state } from "./helpers/fake-firestore";
import { sharedRecordingGrant } from "./helpers/sharedJob";

vi.mock("../../client/src/lib/firebaseAdmin", async () => {
  const { sharedFakeFirestore, FAKE_FIELD_DELETE } = await import("./helpers/fake-firestore");
  return { default: { firestore: { FieldValue: { serverTimestamp: () => "SERVER_TIMESTAMP", delete: () => FAKE_FIELD_DELETE } } },
    dbAdmin: sharedFakeFirestore, authAdmin: null, storageAdmin: null };
});
vi.mock("../logger", () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }));
vi.mock("../utils/websiteCaptureSource", async importOriginal => ({ ...await importOriginal<typeof import("../utils/websiteCaptureSource")>(),
  websiteSessionSource: vi.fn(() => ({ identity: { raw_bundle_digest: "sha256:parent", raw_manifest_uri: "gs://fixture/manifest.json" } })) }));
vi.mock("../utils/websiteCaptureBinding", () => ({
  resolveWebsiteCaptureBinding: vi.fn(async () => ({})), assertWebsiteCaptureBindingInTransaction: vi.fn(async () => undefined) }));

const S = await import("../utils/simulationRequest");
const { publishBrowserPending } = await import("../utils/websiteBrowserPending");
const { activateCaptureSupplement } = await import("../utils/captureSupplement");

const DAY = 86400;
const NOW = Date.UTC(2026, 10, 28, 12);
const ID = "job-sim";
const FIRST = `walkthrough-${ID}`;
const NEW = `supplement-${"a".repeat(40)}`;
const supplement = { parent_capture_id: FIRST, parent_bundle_digest: "sha256:parent", parent_manifest_uri: "gs://fixture/manifest.json",
  coverage_digest: "sha256:coverage" };
const jobDoc = () => state.docs.get(`inboundRequests/${ID}`) as Record<string, any>;
const WAITING = { state: "awaiting_inputs", outcome: { category: "held", reason: "awaiting_simulation_request",
  basis: "simulation_on_request", robot_id: null, evidence_digest: `sha256:${"e".repeat(64)}` } };
const scan = (captureId: string, settlement?: Record<string, unknown>) => ({ website_preparation_reservations: { one: {
  admission: { provider: "spaitial", maximum_cost_usd: 60 }, observation_binding: { capture_id: captureId },
  ...(settlement ? { settlement } : {}) } } });

/** A job whose company asked, with the request already delivered for the first video, and a new video waiting. */
function seed(extra: Record<string, unknown> = {}, push: Record<string, unknown> = {}, remainingDays = 6) {
  const expires = NOW / 1000 + remainingDays * DAY;
  const row = { schema_version: "simulation_request_row.v1" as const, request_id: ID, row_id: "b".repeat(64), source: "company" as const,
    capture_id: FIRST, requested_at_iso: "2026-11-28T10:00:00.000Z" };
  state.docs.set(`inboundRequests/${ID}`, { requestId: ID, [S.SIMULATION_ON_REQUEST_FIELD]: true,
    request: { buyerType: "site_operator", capture_mode: "self_capture", capture_region: "us", consent_attestation: sharedRecordingGrant() },
    website_scene_sponsorship: { schema_version: "website_scene_sponsorship.v1", request_id: ID, authority_digest: `sha256:${"9".repeat(64)}`,
      expires_at_epoch: expires, consent: { accepted_at_epoch: expires - 7 * DAY } },
    [S.SIMULATION_REQUEST_FIELD]: { schema_version: "simulation_request.v1", first_requested_at_iso: row.requested_at_iso,
      first_row_id: row.row_id, source: "company", request_digest: S.simulationRequestRowDigest(row), count: 1 },
    [S.SIMULATION_REQUEST_PUSH_FIELD]: { schema_version: "simulation_request_push.v1", state: "delivered", attempts: 1, lease_id: null,
      lease_until_ms: 0, last_result: "recorded", delivered_at_iso: row.requested_at_iso, capture_id: FIRST, ...push },
    [S.SIMULATION_REQUEST_PUSH_DUE_FIELD]: Number.MAX_SAFE_INTEGER, ...extra });
}
const pending = { schema_version: "website_browser_pending.v1" as const, request_id: ID, scene_id: `site-${ID}`, capture_id: NEW,
  state: "held" as const, completed_at_iso: "2026-11-28T11:00:00.000Z",
  video: { object_name: `scenes/site-${ID}/captures/${NEW}/raw/walkthrough.mp4`, generation: "11", size_bytes: 7, crc32c: "AAAAAA==" },
  manifest: { object_name: `scenes/site-${ID}/captures/${NEW}/raw/manifest.json`, generation: "12", size_bytes: 500, crc32c: "AAAAAA==",
    sha256: `sha256:${"a".repeat(64)}` } };
async function publishNewVideo() {
  state.docs.set(`captureSupplements/${NEW}`, { requestId: ID, sceneId: `site-${ID}`, captureId: NEW, supplement });
  state.docs.set(`captureUploadSessions/${NEW}`, { browser_pending_delivery: pending });
  await publishBrowserPending(pending);
}
function pipeline() {
  const calls: Array<{ url: string; body: string }> = [];
  const fetch = vi.fn(async (url: string | URL, init: RequestInit) => {
    calls.push({ url: String(url), body: String(init.body) });
    return { status: 202, text: async () => JSON.stringify({ status: "recorded" }) };
  });
  return { fetch, calls };
}
const queue = (fetch: ReturnType<typeof pipeline>["fetch"], nowMs = Date.now() + 1000) =>
  S.processSimulationRequestPushQueue(10, { fetch, nowMs });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: NOW });
  state.docs.clear();
  vi.unstubAllEnvs();
  vi.stubEnv("CAPTURE_LIFECYCLE_PIPELINE_BASE_URL", "http://127.0.0.1:9");
  vi.stubEnv("CAPTURE_UPLOAD_INTAKE_FORWARD_TOKEN", "fixture-token");
});

describe("a new video on a job whose simulation was asked for", () => {
  it.each([["publication", publishNewVideo], ["activation", () => activateCaptureSupplement({ requestId: ID, sceneId: `site-${ID}`,
    captureId: NEW, supplement })]])("sends the request once more, for the new video (%s)", async (_name, swap) => {
    seed();
    await swap();
    const { fetch, calls } = pipeline();
    await queue(fetch);
    expect(calls.map(call => call.url)).toEqual([`http://127.0.0.1:9/api/live-pipeline/website-simulation-requests/${NEW}`]);
    expect(JSON.parse(calls[0].body).request_digest).toBe(jobDoc()[S.SIMULATION_REQUEST_FIELD].request_digest);
    expect(S.storedSimulationRequestPush(jobDoc())).toMatchObject({ state: "delivered" });
    // Selected again, or swept again: nothing more.
    await activateCaptureSupplement({ requestId: ID, sceneId: `site-${ID}`, captureId: NEW, supplement });
    await queue(fetch, Date.now() + DAY * 1000);
    expect(calls).toHaveLength(1);
  });

  it.each([["still open", undefined], ["completed", { status: "settled", outcome: "completed" }],
    ["failed", { status: "settled", outcome: "failed" }]])(
    "never sends a second request once a scan is paid for or held (%s), and says which video it was for", async (_name, settlement) => {
      seed(scan(FIRST, settlement));
      await publishNewVideo();
      const { fetch, calls } = pipeline();
      await queue(fetch);
      expect(calls).toHaveLength(0);
      expect(S.companySimulationStatus(jobDoc(), ID, "simulation_building", NOW / 1000).simulationStatus)
        .toBe("Asked November 28, 2026. The simulation was started from the site's earlier video. None is being built from the new one.");
    });

  // A simulation built another way than by a scan leaves only its ready marker on the job.
  const built = { company_simulation_ready_notice: { schemaVersion: 1, owed: false, captureId: FIRST, simulationRevision: "one" } };
  const EARLIER = "Asked November 28, 2026. The simulation was started from the site's earlier video. None is being built from the new one.";

  it("never sends a second request once a simulation of the earlier video was built, whichever way", async () => {
    seed(built);
    await publishNewVideo();
    const { fetch, calls } = pipeline();
    await queue(fetch);
    expect(calls).toHaveLength(0);
    expect(S.storedSimulationRequestPush(jobDoc())).toMatchObject({ state: "delivered" });
    // Nor from the sweep, on a job that changed video before this was kept.
    const { sweepSimulationNotBuiltNotices } = await import("../utils/simulationReadyNotice");
    seed({ active_capture_id: NEW, ...built }, { capture_id: undefined });
    await sweepSimulationNotBuiltNotices();
    expect(S.storedSimulationRequestPush(jobDoc())).toMatchObject({ state: "delivered" });
  });

  it.each([["built another way", built], ["built from a paid scan", scan(FIRST, { status: "settled", outcome: "completed" })],
    ["still being scanned", scan(FIRST)]])(
    "does not say it could not be built when the new video fails and the earlier one was %s", (_name, extra) => {
      seed({ active_capture_id: NEW, ...extra });
      expect(S.askedSimulationNotBuilt(jobDoc(), ID, "no_simulation", NOW / 1000)).toBe(false);
      expect(S.companySimulationStatus(jobDoc(), ID, "no_simulation", NOW / 1000).simulationStatus).toBe(EARLIER);
      // On the video the job still has, an ending with nothing stored is told as before.
      seed(extra);
      expect(S.askedSimulationNotBuilt(jobDoc(), ID, "no_simulation", NOW / 1000)).toBe(true);
    });

  it("says it could not be built when the earlier scan failed and the new video ended with none", () => {
    seed({ active_capture_id: NEW, ...scan(FIRST, { status: "settled", outcome: "failed" }) });
    expect(S.askedSimulationNotBuilt(jobDoc(), ID, "no_simulation", NOW / 1000)).toBe(true);
  });

  it("tells the site and the library the same: none is being built from the new video", async () => {
    const { jobOutlook } = await import("../utils/jobOutlook");
    const base = { consentRevoked: false, closedByOwner: false, answer: { state: "ready" as const, unsized: false, reason: null },
      windowEnded: false, noGrantEnded: false, preparation: { state: "awaiting_inputs", geometryOnlyEnd: false }, scene: null, proof: null,
      simulationRequest: "asked" as const };
    seed({ active_capture_id: NEW, ...scan(FIRST) });
    expect(S.simulationFromEarlierVideoOnly(jobDoc(), ID)).toBe(true);
    expect(jobOutlook({ ...base, simulationFromEarlierVideo: true })).toEqual({ phase: "building", reason: "simulation_from_earlier_video",
      sentence: "The simulation was started from your earlier video. None is being built from the new one." });
    // The new video's own work, once there is any, is said as before.
    expect(jobOutlook({ ...base, simulationFromEarlierVideo: true, preparation: { state: "handed_off", geometryOnlyEnd: false } }))
      .toEqual(jobOutlook({ ...base, preparation: { state: "handed_off", geometryOnlyEnd: false } }));
    expect(jobOutlook({ ...base, simulationFromEarlierVideo: true, simulationDelivered: true }).phase).toBe("simulation_ready");
    for (const extra of [{}, { active_capture_id: NEW }, scan(FIRST)]) {
      seed(extra);
      expect(S.simulationFromEarlierVideoOnly(jobDoc(), ID)).toBe(false);
    }
  });

  it("sends it when the earlier scan was refused and cost nothing", async () => {
    seed(scan(FIRST, { status: "settled", outcome: "refused" }));
    await publishNewVideo();
    const { fetch, calls } = pipeline();
    await queue(fetch);
    expect(calls).toHaveLength(1);
  });

  it("does not send a push still waiting to the new video once the earlier one is paid for, and does not call it failed", async () => {
    seed({ ...scan(FIRST), active_capture_id: NEW, [S.SIMULATION_REQUEST_PUSH_DUE_FIELD]: NOW }, { state: "pending" }, 1);
    const { fetch, calls } = pipeline();
    await queue(fetch, NOW);
    expect(calls).toHaveLength(0);
    expect(S.simulationRequestState(jobDoc(), ID, NOW / 1000)).toBe("asked");
  });

  it("discards the answer of a try that was in flight for the earlier video", async () => {
    seed({ [S.SIMULATION_REQUEST_PUSH_DUE_FIELD]: NOW }, { state: "pending", capture_id: undefined });
    const { fetch, calls } = pipeline();
    const swapping = vi.fn(async (url: string | URL, init: RequestInit) => { await publishNewVideo(); return fetch(url, init); });
    expect(await S.deliverSimulationRequestPush(ID, { fetch: swapping, nowMs: NOW })).toBe("skipped");
    await queue(fetch);
    expect(calls.map(call => call.url.split("/").pop())).toEqual([FIRST, NEW]);
  });

  it("repairs a job already stuck, from the sweep, and only once", async () => {
    const { sweepSimulationNotBuiltNotices } = await import("../utils/simulationReadyNotice");
    seed({ active_capture_id: NEW }, { capture_id: undefined });
    await sweepSimulationNotBuiltNotices();
    const { fetch, calls } = pipeline();
    await queue(fetch);
    await sweepSimulationNotBuiltNotices();
    await queue(fetch, Date.now() + DAY * 1000);
    expect(calls.map(call => call.url.split("/").pop())).toEqual([NEW]);
  });

  it("leaves a delivered request alone when it cannot tell and the grant has no room: it may be building", async () => {
    const { sweepSimulationNotBuiltNotices } = await import("../utils/simulationReadyNotice");
    seed({ active_capture_id: NEW }, { capture_id: undefined }, 1);
    await sweepSimulationNotBuiltNotices();
    expect(S.storedSimulationRequestPush(jobDoc())).toMatchObject({ state: "delivered" });
    seed({}, { capture_id: undefined });
    await sweepSimulationNotBuiltNotices();
    expect(S.storedSimulationRequestPush(jobDoc())).toMatchObject({ state: "delivered" });
  });

  it("ends an asked job whose window passed with nothing paid for, and leaves one with a paid scan", async () => {
    const { sweepWebsiteJobWindow } = await import("../utils/websiteJobWindowSweep");
    state.docs.set(`captureUploadSessions/${NEW}`, { website_preparation: { status: WAITING } });
    seed({ active_capture_id: NEW, ...scan(FIRST) }, {}, -1);
    expect(await sweepWebsiteJobWindow(ID, NOW)).toBe("awaiting_simulation_request");
    seed({ active_capture_id: NEW, ...built }, {}, -1);
    expect(await sweepWebsiteJobWindow(ID, NOW)).toBe("awaiting_simulation_request");
    seed({ active_capture_id: NEW }, {}, -1);
    expect(await sweepWebsiteJobWindow(ID, NOW)).toBe("ended_no_notice");
    // A scan that failed built nothing and charged nothing: the job ends, and the company is told.
    seed({ active_capture_id: NEW, ...scan(FIRST, { status: "settled", outcome: "failed" }) }, {}, -1);
    expect(await sweepWebsiteJobWindow(ID, NOW)).toBe("ended_no_notice");
  });
});

// Simulation switched off (owner, 2026-12-24): nothing is pushed or pushed again, and a waiting push is left as it is.
describe("switched off", () => {
  it.each([["publication", publishNewVideo], ["activation", () => activateCaptureSupplement({ requestId: ID, sceneId: `site-${ID}`,
    captureId: NEW, supplement })]])("a new video writes no push (%s)", async (_name, swap) => {
    seed();
    setSimulationOnForTests(false);
    const before = jobDoc()[S.SIMULATION_REQUEST_PUSH_FIELD];
    await swap();
    expect(await S.resendSimulationRequestForCurrentVideo(ID, jobDoc())).toBe(false);
    expect(jobDoc()[S.SIMULATION_REQUEST_PUSH_FIELD]).toEqual(before);
  });
  it("sends nothing for a push still waiting, and leaves it waiting", async () => {
    seed({}, { state: "pending", delivered_at_iso: undefined, attempts: 0 });
    jobDoc()[S.SIMULATION_REQUEST_PUSH_DUE_FIELD] = NOW;
    setSimulationOnForTests(false);
    const before = structuredClone(jobDoc());
    const { fetch } = pipeline();
    expect(await queue(fetch)).toEqual({ processed: 0 });
    expect(await S.deliverSimulationRequestPush(ID, { fetch, nowMs: NOW + 1000 })).toBe("skipped");
    expect(fetch).not.toHaveBeenCalled();
    expect(jobDoc()).toEqual(before);
  });
});
