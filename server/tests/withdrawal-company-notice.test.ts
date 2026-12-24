// @vitest-environment node
/**
 * The deletion notice the Terms promise (review M4): one email to each approved deployment company a withdrawn job was
 * sent to or that opened it, in fixed words, carrying nothing of the site. OFFLINE: the real withdrawal against the fake Firestore.
 */
import { setSimulationOnForTests } from "../../client/src/lib/simulationRequest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sharedFakeFirestoreState as state } from "./helpers/fake-firestore";

vi.mock("../../client/src/lib/firebaseAdmin", async () => {
  const { sharedFakeFirestore, FAKE_FIELD_DELETE } = await import("./helpers/fake-firestore");
  return { default: { firestore: { FieldValue: { serverTimestamp: () => "SERVER_TIMESTAMP", delete: () => FAKE_FIELD_DELETE } } },
    dbAdmin: sharedFakeFirestore, authAdmin: null, storageAdmin: null };
});
vi.mock("../logger", () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }));
vi.mock("../utils/pipelineCompanyRecheck", () => ({ recheckCaptureInBackground: vi.fn(), askPipelineToRecheckCapture: vi.fn() }));

const { recordWebsiteCaptureWithdrawal } = await import("../utils/websiteCaptureWithdrawal");
const { withdrawalNoticeIsCurrent, WITHDRAWAL_COMPANY_SUBJECT, WITHDRAWAL_COMPANY_OPENED_SUBJECT } = await import("../utils/withdrawalCompanyNotice");

const ID = "req-wd";
const PLANTED = ["SITE-NAME-PLANT", "123 PLANT STREET", "owner-plant@site.example", "+1 555 0100 PLANT", "Pat Plantsubmitter",
  "SENTENCE-PLANT stack the cartons"];
const company = (tag: string, extra: Record<string, unknown> = {}) => ({ status: "approved", partnerRole: "deployment",
  company: `${tag} Robotics`, email: `${tag.toLowerCase()}@co.example`, name: `${tag} Person`, ...extra });

beforeEach(() => {
  state.docs.clear();
  state.docs.set(`inboundRequests/${ID}`, { requestId: ID,
    contact: { email: PLANTED[2], phone: PLANTED[3], firstName: PLANTED[4] },
    request: { buyerType: "site_operator", siteName: PLANTED[0], siteLocation: PLANTED[1], taskStatement: PLANTED[5],
      consent_attestation: { granted: true, statement_version: "2026-11-12.v4", recorded_at_iso: "2026-11-12T10:00:00.000Z" } },
    public_task_listing: { enabled: true, consentVersion: "job-shared-2026-11-12", approvedAtIso: "2026-11-12T10:00:00.000Z",
      details: { title: "Pallet handling opportunity" } } });
  state.docs.set("robotTeamAccess/north", company("North"));
  state.docs.set("robotTeamAccess/south", company("South"));
  state.docs.set("robotTeamAccess/tech", company("Tech", { partnerRole: "technology" }));
  state.docs.set("robotTeamAccess/gone", company("Gone", { status: "declined" }));
  state.docs.set("robotTeamAccess/void", company("Void"));
  state.docs.set("robotTeamAccess/unsent", company("Unsent"));
  const send = (id: string, companyId: string, sentAtIso: string, extra: Record<string, unknown> = {}) =>
    state.docs.set(`inboundRequests/${ID}/companySends/${id}`, { companyId, sentAtIso, sentBy: "system", ...extra });
  send("s1", "north", "2026-11-12T11:00:00.000Z");
  send("s2", "north", "2026-11-13T11:00:00.000Z");
  send("s3", "south", "2026-11-12T12:00:00.000Z");
  send("s4", "tech", "2026-11-12T12:00:00.000Z");
  send("s5", "gone", "2026-11-12T12:00:00.000Z");
  send("s6", "void", "2026-11-12T12:00:00.000Z", { voidedAtIso: "2026-11-12T13:00:00.000Z" });
});

const rows = () => [...state.docs.entries()].filter(([key]) => key.startsWith("captureOutbox/"))
  .map(([key, value]) => ({ key, ...(value as Record<string, any>) }));

describe("the withdrawal's deletion notice to companies", () => {
  // Planner, 19:50Z, G6: every company the job was sent to, whatever its state now; never one it was not sent to (a
  // voided send is a send recorded in error, so it does not count).
  it("queues one fixed email to every company the job was sent to, whatever its state, and only those", async () => {
    await recordWebsiteCaptureWithdrawal({ requestId: ID, requestedBy: "signed_owner_link", authorize: () => undefined });
    const notices = rows().filter(row => row.kind === "job_withdrawn_company");
    expect(notices.map(row => row.key).sort()).toEqual(["gone", "north", "south", "tech"]
      .map(companyId => `captureOutbox/${ID}:job_withdrawn_company:${companyId}`));
    const north = notices.find(row => row.to === "north@co.example")!;
    expect(north).toMatchObject({ status: "pending", subject: WITHDRAWAL_COMPANY_SUBJECT,
      // The job is named as Find jobs names it ("Handle pallets"), never by its stored "… opportunity" title.
      body: "A site has withdrawn a job you were sent on November 12, 2026: Handle pallets. It is no longer listed in Find jobs. "
        + "If you saved any copy of it, such as its job summary or its video, delete your copy now." });
    // A described job has no video or simulation, but a company may have saved its job summary (the PDF on its page):
    // the Terms promise to ask "any company that saved a copy to delete it" (stress test 2026-11-29, lane J).
    expect(north.body).toContain("any copy of it, such as its job summary");
    // Plant and prove: nothing of the site reaches any notice.
    const text = JSON.stringify(notices);
    for (const planted of PLANTED) expect(text, planted).not.toContain(planted);
  });

  it("is queued once per job and company: a second withdrawal call adds nothing", async () => {
    await recordWebsiteCaptureWithdrawal({ requestId: ID, requestedBy: "signed_owner_link", authorize: () => undefined });
    const first = rows().length;
    await recordWebsiteCaptureWithdrawal({ requestId: ID, requestedBy: "signed_owner_link", authorize: () => undefined });
    expect(rows()).toHaveLength(first);
  });

  it("never uses free text for the title", async () => {
    const record = state.docs.get(`inboundRequests/${ID}`) as Record<string, any>;
    record.public_task_listing.details.title = "Acme at 123 PLANT STREET";
    await recordWebsiteCaptureWithdrawal({ requestId: ID, requestedBy: "signed_owner_link", authorize: () => undefined });
    for (const row of rows().filter(item => item.kind === "job_withdrawn_company")) {
      expect(row.body).toContain(": Automation job.");
      expect(row.body).not.toContain("PLANT");
    }
  });

  // Journey audit, 2026-11-20: a job started with a video alone was shared under the neutral category, and its
  // withdrawal notice said "Work assessment opportunity" whatever the job was. It now names the closed category of the
  // site's sentence on its brief, as the company's library did, and still never the sentence's words.
  it("names the category of the brief's sentence for a job shared before its sentence existed", async () => {
    const record = state.docs.get(`inboundRequests/${ID}`) as Record<string, any>;
    record.public_task_listing.details.title = "Work assessment opportunity";
    state.docs.set(`siteTaskBriefs/${ID}`, { requestId: ID, summary: `${PLANTED[0]}: pick up each crate and place it on the cart` });
    await recordWebsiteCaptureWithdrawal({ requestId: ID, requestedBy: "signed_owner_link", authorize: () => undefined });
    const notices = rows().filter(item => item.kind === "job_withdrawn_company");
    expect(notices.length).toBeGreaterThan(0);
    for (const row of notices) {
      expect(row.body).toContain(": Move materials.");
      expect(row.body).not.toMatch(/PLANT|crate|Work assessment|To be determined/);
    }
  });

  // Audit M-01: the Terms promise "any company that saved a copy". A company approved after the send opens the job from
  // Find jobs and can save its video; it is asked to delete it too, in the same words, saying when it opened the job.
  it("also queues the notice to every company that opened the job without being sent it, and once to one that was both", async () => {
    state.docs.set("robotTeamAccess/late", company("Late"));
    state.docs.set(`inboundRequests/${ID}/companyViews/late`, { openedAtIso: "2026-11-14T09:00:00.000Z" });
    state.docs.set(`inboundRequests/${ID}/companyViews/north`, { openedAtIso: "2026-11-15T09:00:00.000Z" });
    await recordWebsiteCaptureWithdrawal({ requestId: ID, requestedBy: "signed_owner_link", authorize: () => undefined });
    const notices = rows().filter(row => row.kind === "job_withdrawn_company");
    expect(notices.map(row => row.key).sort()).toEqual(["gone", "late", "north", "south", "tech"]
      .map(companyId => `captureOutbox/${ID}:job_withdrawn_company:${companyId}`));
    expect(notices.find(row => row.to === "late@co.example")).toMatchObject({ subject: WITHDRAWAL_COMPANY_OPENED_SUBJECT,
      body: "A site has withdrawn a job you opened on November 14, 2026: Handle pallets. It is no longer listed in Find jobs. "
        + "If you saved any copy of it, such as its job summary or its video, delete your copy now." });
    expect(notices.find(row => row.to === "north@co.example")?.subject).toBe(WITHDRAWAL_COMPANY_SUBJECT);
    const entry = (companyId: string) => ({ kind: "job_withdrawn_company", requestId: ID, idempotencyKey: `${ID}:job_withdrawn_company:${companyId}` });
    expect(await withdrawalNoticeIsCurrent(entry("late"))).toBe(true);
    const text = JSON.stringify(notices);
    for (const planted of PLANTED) expect(text, planted).not.toContain(planted);
  });

  it("is sent whatever the company's optional-updates choice or state, and never to a company that was neither sent nor opened the job", async () => {
    state.docs.set("robotTeamAccess/north", company("North", { newJobAlertsOptIn: false, updatePreferences: { newJobAlerts: false } }));
    const entry = (companyId: string) => ({ kind: "job_withdrawn_company", requestId: ID, idempotencyKey: `${ID}:job_withdrawn_company:${companyId}` });
    expect(await withdrawalNoticeIsCurrent(entry("north"))).toBe(true);
    state.docs.set("robotTeamAccess/north", company("North", { status: "declined" }));
    expect(await withdrawalNoticeIsCurrent(entry("north"))).toBe(true);
    state.docs.set("robotTeamAccess/north", company("North", { partnerRole: "technology" }));
    expect(await withdrawalNoticeIsCurrent(entry("north"))).toBe(true);
    expect(await withdrawalNoticeIsCurrent(entry("unsent"))).toBe(false);
    expect(await withdrawalNoticeIsCurrent(entry("void"))).toBe(false);
    expect(await withdrawalNoticeIsCurrent({ kind: "job_withdrawn_company", requestId: ID })).toBe(false);
    expect(await withdrawalNoticeIsCurrent({ kind: "listing_live", requestId: ID })).toBe(true);
  });

  // Stress test 2026-11-29 (lane G): a job posted from its description (v7) has no video and no simulation, yet every
  // company it went to could save its job summary, the PDF of its page. The Terms promise "we ask any company that saved
  // a copy to delete it", so the notice names that copy too, for every job, sent or opened.
  it("asks for every copy a company could save, its job summary too: a described job has no video to delete", async () => {
    const record = state.docs.get(`inboundRequests/${ID}`) as Record<string, any>;
    record.request = { ...record.request, consent_attestation: null,
      description_authority: { granted: true, statement_version: "2026-11-29.v7", recorded_at_iso: "2026-11-29T10:00:00.000Z" } };
    state.docs.set("robotTeamAccess/late", company("Late"));
    state.docs.set(`inboundRequests/${ID}/companyViews/late`, { openedAtIso: "2026-11-29T11:00:00.000Z" });
    await recordWebsiteCaptureWithdrawal({ requestId: ID, requestedBy: "signed_owner_link", authorize: () => undefined });
    const notices = rows().filter(row => row.kind === "job_withdrawn_company");
    expect(notices.map(row => row.to)).toEqual(expect.arrayContaining(["north@co.example", "late@co.example"]));
    for (const row of notices) expect(row.body).toMatch(/ If you saved any copy of it, such as its job summary or its video, delete your copy now\.$/);
  });
});

// Simulation switched off (owner, 2026-12-24): "or its simulation" only where a company could have downloaded one.
describe("a job whose simulation could be downloaded", () => {
  afterEach(() => setSimulationOnForTests(null));
  it.each([["a ready marker", { company_simulation_ready_notice: { owed: false, closedReason: null } }, undefined, true],
    ["a stored package from before the marker", {}, { company_simulation: {} }, true],
    ["one delivered while switched off", { company_simulation_ready_notice: { owed: false, closedReason: "simulation_switched_off" } },
      { company_simulation: {} }, false],
    ["one delivered while switched off after an earlier one companies could open", { company_simulation_ready_notice: { owed: false,
      closedReason: "simulation_switched_off", earlierOpenToCompanies: true } }, { company_simulation: {} }, true],
    ["one delivered while switched off, once simulation is on again", { company_simulation_ready_notice: { owed: false,
      closedReason: "simulation_switched_off" } }, { company_simulation: {} }, true, true]] as [string, object, object | undefined, boolean, boolean?][],
  )("says so for %s only if a company could open it", async (_label, extra, session, named, on = false) => {
    setSimulationOnForTests(on);
    Object.assign(state.docs.get(`inboundRequests/${ID}`)!, extra);
    if (session) state.docs.set(`captureUploadSessions/walkthrough-${ID}`, session);
    await recordWebsiteCaptureWithdrawal({ requestId: ID, requestedBy: "signed_owner_link", authorize: () => undefined });
    const body = String(rows().find(row => row.to === "north@co.example")!.body);
    expect(body.includes("its job summary, its video or its simulation")).toBe(named);
  });
});
