// @vitest-environment node
/**
 * Robot teams see site tasks only once they are approved: by a person, or by
 * the fit checklist for a clear fit once enough site tasks are listed.
 *
 * Fullshift opens to a small group of robot teams first and matches each one
 * to sites by hand. These tests pin who sees what: the library, a plan, the
 * application, and the review queue.
 */
import { sharedCompanyClip } from "./helpers/sharedJob";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import express from "express";
import { createServer, type Server } from "node:http";

import { sharedFakeFirestoreState as state, sharedFakeFirestore as store } from "./helpers/fake-firestore";
import { currentTermsAcceptance, passedPrivacyScreen, sharedJobListing, sharedRecordingGrant } from "./helpers/sharedJob";

const tokens = vi.hoisted(() => new Map<string, Record<string, unknown>>());
const slack = vi.hoisted(() => vi.fn(async () => ({ sent: true })));
const sendEmail = vi.hoisted(() => vi.fn(async () => { throw new Error("This test must only queue notices"); }));

vi.mock("../../client/src/lib/firebaseAdmin", async () => {
  const { sharedFakeFirestore, FAKE_FIELD_DELETE } = await import("./helpers/fake-firestore");
  return {
    dbAdmin: sharedFakeFirestore,
    authAdmin: {
      verifyIdToken: async (token: string) => {
        const claims = tokens.get(token);
        if (!claims) throw Object.assign(new Error("invalid token"), { code: "auth/argument-error" });
        return claims;
      },
    },
    storageAdmin: null,
    default: { firestore: { FieldValue: { serverTimestamp: () => "SERVER_TIMESTAMP", delete: () => FAKE_FIELD_DELETE } } },
  };
});
// A sign-in link also starts its own send as it is queued (`outbox-delivery-order.test.ts`). Here the test drives delivery.
vi.mock("../utils/captureOutbox", async importOriginal => ({ ...await importOriginal<typeof import("../utils/captureOutbox")>(),
  deliverOutboxRow: vi.fn(async () => undefined) }));
vi.mock("../logger", () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }));
vi.mock("../utils/slack", () => ({ notifySlackRobotTeamAccessApplication: slack }));
vi.mock("../utils/email", () => ({ sendEmail }));
// The automatic company check has its own tests (company-check.test.ts); here it only rings the bell, as it does.
const companyCheck = vi.hoisted(() => vi.fn(async (record: { email: string }) => {
  const { notifySlackRobotTeamAccessApplication } = await import("../utils/slack");
  await notifySlackRobotTeamAccessApplication({ email: record.email, autoApproved: false });
}));
vi.mock("../utils/companyCheck", () => ({ checkNewCompanyApplication: companyCheck }));
// The per-address limit would otherwise carry across tests from one address.
vi.mock("express-rate-limit", async importOriginal => ({
  ...await importOriginal<typeof import("express-rate-limit")>(),
  default: () => (_req: unknown, _res: unknown, next: () => void) => next(),
}));

const early = await import("../utils/robotTeamEarlyAccess");
const { settleApplicationEmailsForTests } = await import("../utils/applicationReceipt");
const { verifyApplicationStatusToken } = await import("../utils/companyApplicationLinks");
const accessRouter = (await import("../routes/robot-team-access")).default;
const adminRouter = (await import("../routes/admin-robot-team-access")).default;
const siteWorldsRouter = (await import("../routes/site-worlds")).default;
const verifyFirebaseToken = (await import("../middleware/verifyFirebaseToken")).default;

const CSRF = { cookie: "csrf_token=test-token", "x-csrf-token": "test-token" };
const application = {
  name: "Ada Lovelace",
  email: "Ada@Arm.Example",
  company: "Arm Co",
  website: "https://arm.example",
};
/** The versions of the Terms and Privacy Policy the signed-in agreement shows (G2). */
const SHOWN = { termsVersion: "2026-11-12.2", privacyVersion: "2026-11-13.1" };
/** What the application form sends: four fields (owner, 2026-11-23). */
const form = { ...application };

describe("partner application roles", () => {
  it("keeps the delivery role when a pending company applies again", async () => {
    const post = (body: unknown) => fetch(`${base}/api/robot-team-access/apply`, { method: "POST",
      headers: { ...CSRF, "content-type": "application/json" }, body: JSON.stringify(body) });
    expect((await post({ ...form, partnerRole: "deployment" })).status).toBe(202);
    expect((await post(form)).status).toBe(202);
    const id = early.accessRecordId(application.email);
    expect(state.docs.get(`${early.ROBOT_TEAM_ACCESS_COLLECTION}/${id}`)).toMatchObject({ partnerRole: "deployment", status: "applied" });
  });

  it("no longer takes the retired forms' fields (supported systems, pilot terms, a test site), nor keeps them on a re-application", async () => {
    const post = (body: unknown) => fetch(`${base}/api/robot-team-access/apply`, { method: "POST",
      headers: { ...CSRF, "content-type": "application/json" }, body: JSON.stringify(body) });
    for (const legacy of [{ supportedSystems: "Franka" }, { pilotPackage: "Two-week trial" }, { testSite: "Our warehouse" }])
      expect((await post({ ...form, ...legacy })).status).toBe(400);
    const id = early.accessRecordId(application.email);
    state.docs.set(`${early.ROBOT_TEAM_ACCESS_COLLECTION}/${id}`, { ...application, email: "ada@arm.example", status: "applied",
      supportedSystems: "Franka", pilotPackage: "Two-week trial", testSite: "Our warehouse" } as never);
    expect((await post(form)).status).toBe(202);
    const record = state.docs.get(`${early.ROBOT_TEAM_ACCESS_COLLECTION}/${id}`) as Record<string, unknown>;
    expect(record).toMatchObject({ name: "Ada Lovelace", company: "Arm Co", website: "https://arm.example", status: "applied" });
    for (const key of ["supportedSystems", "pilotPackage", "testSite", "fit"]) expect(record, key).not.toHaveProperty(key);
  });

  // Owner, 2026-11-30 (friction audit C-6): a website typed without https:// ("arm.example") is the company's website too,
  // stored with https://; still only a public host (I-15), and never another scheme.
  it("takes a website typed without https://, stores it with https://, and still refuses one that is not a public website", async () => {
    const post = (website: string, email: string) => fetch(`${base}/api/robot-team-access/apply`, { method: "POST",
      headers: { ...CSRF, "content-type": "application/json" }, body: JSON.stringify({ ...form, email, website }) });
    for (const [typed, stored, email] of [["arm.example", "https://arm.example", "ada@arm.example"],
      ["www.arm-two.example/robots", "https://www.arm-two.example/robots", "ada@arm-two.example"],
      ["  HTTP://arm-three.example  ", "HTTP://arm-three.example", "ada@arm-three.example"]] as const) {
      expect((await post(typed, email)).status, typed).toBe(202);
      expect(state.docs.get(`${early.ROBOT_TEAM_ACCESS_COLLECTION}/${early.accessRecordId(email)}`), typed).toMatchObject({ website: stored });
    }
    const before = state.docs.size;
    for (const website of ["localhost", "127.0.0.1:8080", "10.0.0.1", "intranet", "wa.me/14155550199", "ftp://arm.example", "mailto:ada@arm.example"]) {
      const response = await post(website, "eve@arm.example");
      expect(response.status, website).toBe(400);
    }
    expect(state.docs.size).toBe(before);
  });

  it("rejects unsafe website schemes rather than storing clickable script links", async () => {
    const response = await fetch(`${base}/api/robot-team-access/apply`, { method: "POST", headers: { ...CSRF, "content-type": "application/json" },
      body: JSON.stringify({ ...form, website: "javascript:alert(1)", partnerRole: "technology" }) });
    expect(response.status).toBe(400);
    expect(state.docs.size).toBe(0);
  });
});

let server: Server;
let base: string;

async function withApp() {
  const { csrfProtection } = await import("../middleware/csrf");
  const app = express();
  app.use(express.json());
  app.use("/api/robot-team-access", csrfProtection, accessRouter);
  app.use("/api/admin/robot-team-access", csrfProtection, verifyFirebaseToken, adminRouter);
  app.use("/api/site-worlds", siteWorldsRouter);
  server = createServer(app);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("no address");
  base = `http://127.0.0.1:${address.port}`;
}

function listedSite(id: string) {
  state.docs.set(`captureUploadSessions/walkthrough-${id}`, { company_clip: sharedCompanyClip(`walkthrough-${id}`) });
  state.docs.set(`siteTaskBriefs/${id}`, { requestId: id, summary: "Move totes between two stations", confirmedAtIso: null } as never);
  state.docs.set(`inboundRequests/${id}`, {
    requestId: id,
    request: { buyerType: "site_operator", siteName: "PRIVATE SITE", siteLocation: "PRIVATE ADDRESS",
      consent_attestation: sharedRecordingGrant() },
    public_task_listing: sharedJobListing("Move totes between two stations"),
    capture_privacy_screen: passedPrivacyScreen(id),
    site_task_triage: { disposition: "qualified" },
  } as never);
}

function approve(email: string) {
  const now = "2026-09-23T00:00:00.000Z";
  state.docs.set(`${early.ROBOT_TEAM_ACCESS_COLLECTION}/${early.accessRecordId(email)}`, {
    ...application, email: email.toLowerCase(), status: "approved",
    // An approved company that has accepted the current Terms (the gate is unchanged; the record carries it).
    termsAcceptance: currentTermsAcceptance(), termsAcceptedByUid: "uid-approved-fixture",
    appliedAtIso: now, updatedAtIso: now, decidedAtIso: now, decidedBy: "ops@tryblueprint.io", decisionNote: null,
  } as never);
}

beforeEach(async () => {
  state.docs.clear();
  tokens.clear();
  slack.mockClear();
  companyCheck.mockClear();
  await withApp();
});

afterEach(async () => {
  expect(sendEmail).not.toHaveBeenCalled();
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

describe("who sees the job library", () => {
  beforeEach(() => listedSite("site-1"));

  async function tasks(token?: string) {
    const response = await fetch(`${base}/api/site-worlds/tasks`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    expect(response.status).toBe(200);
    return (await response.json()) as { items: unknown[]; access: { status: string; allowed: boolean } };
  }

  it("shows an anonymous visitor nothing, and says why", async () => {
    const body = await tasks();
    expect(body.items).toEqual([]);
    expect(body.access).toMatchObject({ status: "none", allowed: false });
  });

  it("shows an approved team with a verified email the cards sites shared", async () => {
    approve("ada@arm.example");
    tokens.set("approved", { uid: "u1", email: "ada@arm.example", email_verified: true });
    const body = await tasks("approved");
    expect(body.access).toMatchObject({ status: "approved", allowed: true });
    expect(body.items).toHaveLength(1);
    expect(JSON.stringify(body.items)).not.toMatch(/PRIVATE/);
  });

  // The site agreed to share its job with robot deployment companies: an approved technology partner sees no job.
  it("shows an approved technology partner no job", async () => {
    approve("ada@arm.example");
    const key = `${early.ROBOT_TEAM_ACCESS_COLLECTION}/${early.accessRecordId("ada@arm.example")}`;
    state.docs.set(key, { ...(state.docs.get(key) as object), partnerRole: "technology" } as never);
    tokens.set("tech", { uid: "u1", email: "ada@arm.example", email_verified: true });
    const body = await tasks("tech");
    expect(body.access).toMatchObject({ status: "approved", allowed: false });
    expect(body.items).toEqual([]);
    // C-7 (owner, 2026-11-30): the page says jobs are shown to approved deployment companies, not "Apply".
    expect(body.access).toMatchObject({ notDeploymentCompany: true });
  });

  // C-7: no other account is told it is not a deployment company.
  it("marks no other account as not a deployment company", async () => {
    approve("ada@arm.example");
    tokens.set("approved", { uid: "u1", email: "ada@arm.example", email_verified: true });
    tokens.set("unverified", { uid: "u2", email: "ada@arm.example", email_verified: false });
    for (const token of [undefined, "approved", "unverified"]) expect((await tasks(token)).access).not.toHaveProperty("notDeploymentCompany");
  });

  it("refuses an approved email that is not verified, since anyone can type an address", async () => {
    approve("ada@arm.example");
    tokens.set("unverified", { uid: "u1", email: "ada@arm.example", email_verified: false });
    const body = await tasks("unverified");
    expect(body.items).toEqual([]);
    expect(body.access).toMatchObject({ status: "approved", allowed: false });
  });

  it("shows staff the library without an application", async () => {
    tokens.set("ops", { uid: "ops", email: "ops@tryblueprint.io", email_verified: true, ops: true });
    expect((await tasks("ops")).items).toHaveLength(1);
  });

  it("treats a token that does not verify as anonymous rather than an error", async () => {
    const body = await tasks("forged");
    expect(body.items).toEqual([]);
  });
});


describe("applying", () => {
  const outboxRows = () => [...state.docs.entries()].filter(([key]) => key.startsWith("captureOutbox/"))
    .map(([key, value]) => ({ key, ...(value as { kind: string; to: string; subject: string; body: string }) }));

  // Owner, 2026-12-02 (reversing 2026-11-19's "no receipt"): every application emails its own address a private link to
  // follow it. The page's answer stays the same for every address.
  it("requires CSRF, records one application per email, and emails its address a receipt with a private status link", async () => {
    const post = (headers: Record<string, string>) => fetch(`${base}/api/robot-team-access/apply`, {
      method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(form),
    });
    expect((await post({})).status).toBe(403);
    const first = await post(CSRF);
    expect(first.status).toBe(202);
    expect(await first.json()).toMatchObject({ status: "applied", notificationStatus: "not_requested" });
    expect((await post(CSRF)).status).toBe(202);
    await settleApplicationEmailsForTests();

    const records = [...state.docs.entries()].filter(([key]) => key.startsWith("robotTeamAccess/"));
    expect(records).toHaveLength(1);
    expect(records[0][1]).toMatchObject({ email: "ada@arm.example", status: "applied" });
    // Nothing is agreed on the unsigned form (owner, 2026-11-23): no acceptance of any kind is stored from it.
    expect(records[0][1]).not.toHaveProperty("applicationTermsAcceptance");
    expect(records[0][1]).not.toHaveProperty("termsAcceptance");
    expect(records[0][1]).not.toHaveProperty("termsAcceptedByUid");
    const receipts = outboxRows();
    expect(receipts.map(row => row.kind)).toEqual(["robot_team_application_status", "robot_team_application_status"]);
    for (const row of receipts) {
      expect(row).toMatchObject({ to: "ada@arm.example", subject: "Your request for access to jobs on Fullshift" });
      expect(row.body).toContain("Your request for access to jobs on Fullshift is saved.");
      const token = /\/partners\/application\/(\S+)/.exec(row.body)?.[1] ?? "";
      expect(verifyApplicationStatusToken(token)).toEqual({ recordId: early.accessRecordId("ada@arm.example") });
    }
    expect(slack).toHaveBeenCalledTimes(1);
  });

  it("emails one address at most three of these a day, however many times the form names it", async () => {
    for (let n = 0; n < 5; n += 1) {
      const response = await fetch(`${base}/api/robot-team-access/apply`, { method: "POST",
        headers: { "content-type": "application/json", ...CSRF }, body: JSON.stringify({ ...form, company: `Arm Co ${n}` }) });
      expect(response.status).toBe(202);
      await settleApplicationEmailsForTests();
    }
    expect(outboxRows().filter(row => row.to === "ada@arm.example")).toHaveLength(3);
  });

  // Stress test round 2 (2026-11-24): a hundred junk applications from a handful of addresses.
  it("takes at most a day's applications from one address, says how long to wait, and records nothing over it", async () => {
    const { consumeDailyCaps } = await import("../utils/durableDailyCaps");
    const { APPLICATIONS_PER_ADDRESS_DAILY } = await import("../routes/robot-team-access");
    for (const subject of ["127.0.0.1", "::ffff:127.0.0.1", "::1"])
      await consumeDailyCaps({ scope: "company_application", failClosed: false, amount: APPLICATIONS_PER_ADDRESS_DAILY,
        caps: [{ name: "company_application_address", limit: APPLICATIONS_PER_ADDRESS_DAILY, subject }] });
    const response = await fetch(`${base}/api/robot-team-access/apply`, { method: "POST",
      headers: { "content-type": "application/json", ...CSRF }, body: JSON.stringify(form) });
    expect(response.status).toBe(429);
    expect(Number(response.headers.get("retry-after"))).toBeGreaterThan(0);
    expect((await response.json()).error).toMatch(/^Too many requests from this network today\. Try again in (?:a minute|\d+ minutes|\d+ hours)\.$/);
    expect([...state.docs.keys()].some(key => key.startsWith("robotTeamAccess/"))).toBe(false);
  });

  it("rejects an application without the company website", async () => {
    for (const website of ["", undefined]) {
      const response = await fetch(`${base}/api/robot-team-access/apply`, {
        method: "POST", headers: { "content-type": "application/json", ...CSRF },
        body: JSON.stringify({ ...form, website }),
      });
      expect(response.status).toBe(400);
    }
    expect([...state.docs.keys()].some(key => key.startsWith("robotTeamAccess/"))).toBe(false);
  });

  it("takes four fields only: the retired questions, the updates box and the Terms tick are refused", async () => {
    for (const extra of [{ robot: "Arm" }, { workWanted: "Picking" }, { region: "US" }, { acceptedTerms: true },
      { ...SHOWN }, { optionalUpdates: true }]) {
      const response = await fetch(`${base}/api/robot-team-access/apply`, { method: "POST",
        headers: { "content-type": "application/json", ...CSRF }, body: JSON.stringify({ ...form, ...extra }) });
      expect(response.status).toBe(400);
    }
    expect([...state.docs.keys()].some(key => key.startsWith("robotTeamAccess/"))).toBe(false);
  });

  // Owner's goal, 2026-12-06: an application keeps where the company arrived from (`arrivalSource.ts`), cleaned; a bad
  // tag never refuses an application, and the first source stays on a later application.
  it("keeps the source tag, cleaned, drops anything else in it, and keeps the first one on a later application", async () => {
    const post = (body: Record<string, unknown>) => fetch(`${base}/api/robot-team-access/apply`, { method: "POST",
      headers: { "content-type": "application/json", ...CSRF }, body: JSON.stringify({ ...form, ...body }) });
    expect((await post({ arrivalSource: { ref: "Robot Week", referrerHost: "news.example", email: "x@y.example", utmMedium: "<b>" } })).status).toBe(202);
    const read = () => state.docs.get(`robotTeamAccess/${early.accessRecordId("ada@arm.example")}`) as Record<string, unknown>;
    // The referring host only with the switch on (`arrivalSourceTabStorageOn`), which is off by default.
    expect(read().arrivalSource).toEqual({ ref: "robot_week", utmMedium: "b" });
    expect((await post({ arrivalSource: { ref: "later" } })).status).toBe(202);
    expect(read().arrivalSource).toEqual({ ref: "robot_week", utmMedium: "b" });
    vi.stubEnv("VITE_ARRIVAL_SOURCE_TAB_STORAGE", "on");
    expect((await post({ email: "cy@arm.example", arrivalSource: { ref: "x", referrerHost: "news.example" } })).status).toBe(202);
    expect(state.docs.get(`robotTeamAccess/${early.accessRecordId("cy@arm.example")}`)).toMatchObject({ arrivalSource: { ref: "x", referrerHost: "news.example" } });
    vi.unstubAllEnvs();
    for (const junk of ["ref=x", 7, ["x"], { ref: "!!!" }]) expect((await post({ email: "bo@arm.example", arrivalSource: junk })).status).toBe(202);
    expect(state.docs.get(`robotTeamAccess/${early.accessRecordId("bo@arm.example")}`)).not.toHaveProperty("arrivalSource");
  });

  it("replaces a pending application's details, and nothing else", async () => {
    const post = (body: Record<string, unknown>) => fetch(`${base}/api/robot-team-access/apply`, { method: "POST",
      headers: { "content-type": "application/json", ...CSRF }, body: JSON.stringify({ ...form, ...body }) });
    expect((await post({})).status).toBe(202);
    expect((await post({ company: "Arm Co Two" })).status).toBe(202);
    const record = state.docs.get(`robotTeamAccess/${early.accessRecordId("ada@arm.example")}`) as Record<string, unknown>;
    expect(record).toMatchObject({ status: "applied", company: "Arm Co Two" });
    expect(record).not.toHaveProperty("termsAcceptance");
  });

  // The rule (planner, 19:50Z): a company's acceptance exists only as a signed-in act of its own; nothing an unsigned
  // request sends can create, replace or carry one, or change a record that has been decided.
  it.each([
    ["an approved deployment company that never accepted", { status: "approved", partnerRole: "deployment" }, "robot_team_sign_in_link"],
    ["an approved deployment company that accepted", { status: "approved", partnerRole: "deployment",
      termsAcceptance: currentTermsAcceptance(), termsAcceptedByUid: "uid-ada" }, "robot_team_sign_in_link"],
    ["an approved technology partner", { status: "approved", partnerRole: "technology" }, "robot_team_sign_in_link"],
    ["a waiting technology partner", { status: "applied", partnerRole: "technology", decidedAtIso: null, decidedBy: null },
      "robot_team_application_status"],
  ])("leaves %s exactly as it is, answers as for a new application, and tells only its own inbox", async (_label, decided, emailed) => {
    const id = early.accessRecordId("ada@arm.example");
    const now = "2026-09-23T00:00:00.000Z";
    const stored = { ...application, email: "ada@arm.example", appliedAtIso: now, updatedAtIso: now,
      decidedAtIso: now, decidedBy: "ops@tryblueprint.io", decisionNote: null, ...decided };
    state.docs.set(`robotTeamAccess/${id}`, stored as never);
    const before = new Map(state.docs);
    const fresh = await fetch(`${base}/api/robot-team-access/apply`, { method: "POST", headers: { "content-type": "application/json", ...CSRF },
      body: JSON.stringify({ ...form, email: "someone-new@arm.example" }) });
    const newAnswer = { status: fresh.status, body: await fresh.json() };
    await settleApplicationEmailsForTests();
    await vi.waitFor(() => expect(companyCheck).toHaveBeenCalled());
    state.docs.clear();
    for (const [key, value] of before) state.docs.set(key, value);
    const response = await fetch(`${base}/api/robot-team-access/apply`, { method: "POST", headers: { "content-type": "application/json", ...CSRF },
      body: JSON.stringify({ ...form, company: "Mallory Corp", name: "Mallory", partnerRole: "deployment" }) });
    expect({ status: response.status, body: await response.json() }).toEqual(newAnswer);
    await settleApplicationEmailsForTests();
    expect(state.docs.get(`robotTeamAccess/${id}`)).toEqual(stored);
    // Nothing but the daily counts, which every application takes alike, and the one email to the address's own inbox:
    // an approved company's sign-in link, or a waiting application's status link. Only that inbox sees which.
    const added = [...state.docs.keys()].filter(key => !before.has(key) && !key.startsWith("durableDailyCap"));
    expect(added).toEqual([expect.stringMatching(new RegExp(`^captureOutbox/${emailed}:${id}:`))]);
    expect(state.docs.get(added[0])).toMatchObject({ to: "ada@arm.example" });
    const { companyMaySeeJobs } = await import("../utils/companyTerms");
    expect(companyMaySeeJobs(state.docs.get(`robotTeamAccess/${id}`) as never)).toBe(Boolean((decided as { termsAcceptedByUid?: string }).termsAcceptedByUid));
  });

  // Owner, 2026-12-02: a decline is no longer permanent. The record goes back to waiting with the new details and a new
  // application date, keeps the decline in its history, and is checked again; the answer is the same as for anyone.
  it("lets a declined company apply again: back to waiting, its decline kept, checked again, and its inbox told", async () => {
    const id = early.accessRecordId("ada@arm.example");
    const then = "2026-09-23T00:00:00.000Z";
    state.docs.set(`robotTeamAccess/${id}`, { ...application, email: "ada@arm.example", partnerRole: "deployment", status: "declined",
      appliedAtIso: then, updatedAtIso: then, decidedAtIso: then, decidedBy: "ops@tryblueprint.io", decisionNote: "Website down",
      noteForCompany: true, teamIds: ["team-1"], companyCheck: { outcome: "needs_owner", reasons: ["website_unreadable"] } } as never);
    const response = await fetch(`${base}/api/robot-team-access/apply`, { method: "POST", headers: { "content-type": "application/json", ...CSRF },
      body: JSON.stringify({ ...form, company: "Arm Co Robotics" }) });
    expect({ status: response.status, body: await response.json() }).toEqual({ status: 202, body: { status: "applied", notificationStatus: "not_requested" } });
    await settleApplicationEmailsForTests();
    const record = state.docs.get(`robotTeamAccess/${id}`) as Record<string, unknown>;
    expect(record).toMatchObject({ status: "applied", company: "Arm Co Robotics", decidedAtIso: null, decidedBy: null, decisionNote: null,
      teamIds: ["team-1"], decisionHistory: [{ status: "declined", appliedAtIso: then, decidedAtIso: then, decidedBy: "ops@tryblueprint.io",
        decisionNote: "Website down", noteForCompany: true }] });
    expect(record.appliedAtIso).not.toBe(then);
    expect(record).not.toHaveProperty("companyCheck");
    await vi.waitFor(() => expect(companyCheck).toHaveBeenCalledWith(expect.objectContaining({ email: "ada@arm.example", status: "applied" })));
    expect(outboxRows().map(row => row.kind)).toEqual(["robot_team_application_status"]);
  });
});

describe("the review queue", () => {
  it("includes older open requests once, even beyond the recent decisions limit", async () => {
    for (const [day, status] of ["applied", "approved", "applied"].entries()) {
      const appliedAtIso = new Date(2026, 0, day + 1).toISOString();
      state.docs.set(`robotTeamAccess/${day}`, { status, appliedAtIso, updatedAtIso: appliedAtIso });
    }
    expect((await early.listAccessApplications(2)).map(row => row.id)).toEqual(["2", "1", "0"]);
  });

  async function decide(token: string, id: string, status: string) {
    return fetch(`${base}/api/admin/robot-team-access/${id}/decision`, {
      method: "POST",
      headers: { "content-type": "application/json", Authorization: `Bearer ${token}`, ...CSRF },
      body: JSON.stringify({ status }),
    });
  }

  it("is closed to anyone who is not staff", async () => {
    tokens.set("team", { uid: "u1", email: "ada@arm.example", email_verified: true });
    const response = await fetch(`${base}/api/admin/robot-team-access`, { headers: { Authorization: "Bearer team", ...CSRF } });
    expect(response.status).toBe(403);
    // One press approves, and only for staff: the decision route still needs the admin role.
    expect((await decide("team", early.accessRecordId("ada@arm.example"), "approved")).status).toBe(403);
  });

  it("approves once, emails the next step, and the approved email then sees the library", async () => {
    tokens.set("ops", { uid: "ops", email: "ops@tryblueprint.io", email_verified: true, ops: true });
    await early.recordAccessApplication({ ...application, website: null });
    const id = early.accessRecordId("ada@arm.example");

    const response = await decide("ops", id, "approved");
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ application: { status: "approved", decidedBy: "ops@tryblueprint.io" } });
    const approvals = [...state.docs.entries()].filter(([key]) => key.startsWith("captureOutbox/robot_team_access_approved"));
    expect(approvals).toHaveLength(1);
    expect(String((approvals[0][1] as { body: string }).body)).toMatch(/signup\/business\?invitation=/);

    listedSite("site-1");
    tokens.set("ada", { uid: "u1", email: "ada@arm.example", email_verified: true });
    // The real viewer gate (not mocked here): the tick on the form does not open the library. The company agrees once,
    // signed in, on its first visit.
    const before = await fetch(`${base}/api/site-worlds/tasks`, { headers: { Authorization: "Bearer ada" } });
    expect(before.status).toBe(403);
    const refused = await before.json() as Record<string, unknown>;
    expect(refused).toMatchObject({ code: "terms_acceptance_required" });
    expect(JSON.stringify(refused)).not.toMatch(/site-1|Move totes|PRIVATE/);
    expect(state.docs.get("users/u1")).toBeUndefined();
    const accepted = await fetch(`${base}/api/robot-team-access/accept-terms`, { method: "POST",
      headers: { "content-type": "application/json", Authorization: "Bearer ada", ...CSRF },
      body: JSON.stringify({ acceptedTerms: true, ...SHOWN }) });
    expect(accepted.status).toBe(200);
    expect(state.docs.get(`robotTeamAccess/${id}`)).toMatchObject({ termsAcceptedByUid: "u1" });
    const library = await fetch(`${base}/api/site-worlds/tasks`, { headers: { Authorization: "Bearer ada" } });
    expect(((await library.json()) as { items: unknown[] }).items).toHaveLength(1);
    expect(state.docs.get("users/u1")).toMatchObject({ acceptedTerms: true, termsVersion: "2026-11-12.2", privacyVersion: "2026-11-13.1" });
  });

  it("sends a declined applicant one fixed email with no reasons, and nothing when the button is pressed again", async () => {
    tokens.set("ops", { uid: "ops", email: "ops@tryblueprint.io", email_verified: true, ops: true });
    await early.recordAccessApplication({ ...application, website: null });
    const id = early.accessRecordId("ada@arm.example");
    const response = await fetch(`${base}/api/admin/robot-team-access/${id}/decision`, { method: "POST",
      headers: { "content-type": "application/json", Authorization: "Bearer ops", ...CSRF },
      body: JSON.stringify({ status: "declined", note: "INTERNAL-REASON" }) });
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ notificationStatus: "queued", application: { status: "declined" } });
    const rows = () => [...state.docs.entries()].filter(([key]) => key.startsWith("captureOutbox/"));
    expect(rows()).toHaveLength(1);
    const [key, row] = rows()[0] as [string, { kind: string; to: string; subject: string; body: string }];
    expect(key).toMatch(/^captureOutbox\/robot_team_access_declined:/);
    expect(row).toMatchObject({ kind: "robot_team_access_declined", to: "ada@arm.example", subject: "Your request for access to Fullshift" });
    expect(row.body).toBe("Hi Ada,\n\nThank you for asking for access to jobs on Fullshift. We are not able to approve your company at this time.\n\n"
      + row.body.split("\n\n").slice(2).join("\n\n"));
    expect(row.body).not.toMatch(/INTERNAL-REASON/);
    expect((await decide("ops", id, "declined")).status).toBe(200);
    expect(rows()).toHaveLength(1);
  });

  it("sends nothing when an approval is withdrawn", async () => {
    tokens.set("ops", { uid: "ops", email: "ops@tryblueprint.io", email_verified: true, ops: true });
    await early.recordAccessApplication({ ...application, website: null });
    const id = early.accessRecordId("ada@arm.example");
    expect((await decide("ops", id, "approved")).status).toBe(200);
    const before = [...state.docs.keys()].filter((key) => key.startsWith("captureOutbox/")).length;
    const response = await decide("ops", id, "declined");
    expect(await response.json()).toMatchObject({ notificationStatus: "not_requested" });
    expect([...state.docs.keys()].filter((key) => key.startsWith("captureOutbox/"))).toHaveLength(before);
  });

  it("reports how many site tasks are listed and when auto-approval starts", async () => {
    tokens.set("ops", { uid: "ops", email: "ops@tryblueprint.io", email_verified: true, ops: true });
    listedSite("site-1");
    const response = await fetch(`${base}/api/admin/robot-team-access`, { headers: { Authorization: "Bearer ops", ...CSRF } });
    expect(await response.json()).toMatchObject({
      library: { listedTaskCount: 1, autoApproveMinimumTasks: null },
    });
  });
});

describe("an application has no fit checklist", () => {
  // Owner direction 2026-11-23: a new deployment company goes to the automatic check (company-check.test.ts) once,
  // after the answer; the route itself approves nothing and stores no checklist.
  it("answers at once, hands a new deployment company to the automatic check, and stores no checklist", async () => {
    listedSite("site-1");
    vi.stubEnv("BLUEPRINT_ROBOT_TEAM_AUTO_APPROVE_MIN_TASKS", "1");
    const response = await fetch(`${base}/api/robot-team-access/apply`, {
      method: "POST", headers: { "content-type": "application/json", ...CSRF }, body: JSON.stringify(form),
    });
    expect(await response.json()).toMatchObject({ status: "applied" });
    const record = state.docs.get(`robotTeamAccess/${early.accessRecordId("ada@arm.example")}`) as Record<string, unknown>;
    expect(record).toMatchObject({ status: "applied", decidedBy: null });
    expect(record).not.toHaveProperty("fit");
    expect([...state.docs.keys()].some(key => key.startsWith("captureOutbox/robot_team_access_approved"))).toBe(false);
    await vi.waitFor(() => expect(companyCheck).toHaveBeenCalledTimes(1));
    expect(companyCheck).toHaveBeenCalledWith(expect.objectContaining({ email: "ada@arm.example", status: "applied" }));
    expect(slack.mock.calls[0][0]).not.toHaveProperty("fit");
  });

  it("gives a technology partner the plain bell and no automatic check", async () => {
    const response = await fetch(`${base}/api/robot-team-access/apply`, {
      method: "POST", headers: { "content-type": "application/json", ...CSRF }, body: JSON.stringify({ ...form, partnerRole: "technology" }),
    });
    expect(response.status).toBe(202);
    // The plain bell, with the one-press links while it waits (owner, 2026-12-02).
    await vi.waitFor(() => expect(slack).toHaveBeenCalledWith(expect.objectContaining({ email: "ada@arm.example", autoApproved: false })));
    expect(companyCheck).not.toHaveBeenCalled();
  });

  it("checks only a new application: applying again while pending starts no second check", async () => {
    const post = () => fetch(`${base}/api/robot-team-access/apply`, {
      method: "POST", headers: { "content-type": "application/json", ...CSRF }, body: JSON.stringify(form) });
    await post(); await post();
    await vi.waitFor(() => expect(companyCheck).toHaveBeenCalledTimes(1));
  });
});

describe("inviting a team after a call", () => {
  const invite = (token: string, body: Record<string, unknown>) => fetch(`${base}/api/admin/robot-team-access/invites`, {
    method: "POST",
    headers: { "content-type": "application/json", Authorization: `Bearer ${token}`, ...CSRF },
    body: JSON.stringify(body),
  });

  it("grants that email access, sends one sign-up email, and is staff-only", async () => {
    tokens.set("team", { uid: "u1", email: "ada@arm.example", email_verified: true });
    expect((await invite("team", { name: "Ada", email: "ada@arm.example", company: "Arm Co" })).status).toBe(403);

    tokens.set("ops", { uid: "ops", email: "ops@tryblueprint.io", email_verified: true, ops: true });
    const first = await invite("ops", { name: "Ada Lovelace", email: "Ada@Arm.Example", company: "Arm Co", note: "Tote picking" });
    expect(first.status).toBe(201);
    expect(await first.json()).toMatchObject({
      alreadyApproved: false, emailed: false, notificationStatus: "queued",
      application: { status: "approved", source: "invite", decidedBy: "ops@tryblueprint.io", email: "ada@arm.example" },
    });
    const emails = [...state.docs.entries()].filter(([key]) => key.startsWith("captureOutbox/robot_team_access_approved"));
    expect(emails).toHaveLength(1);
    expect(String((emails[0][1] as { body: string }).body)).toMatch(/Following our conversation/);

    const again = await invite("ops", { name: "Ada Lovelace", email: "ada@arm.example", company: "Arm Co" });
    expect(await again.json()).toMatchObject({ alreadyApproved: true, emailed: false });

    listedSite("site-1");
    tokens.set("ada", { uid: "u1", email: "ada@arm.example", email_verified: true });
    // Invited after a call, it never saw the application form: it accepts the current Terms once, on its first visit.
    const firstVisit = await fetch(`${base}/api/site-worlds/tasks`, { headers: { Authorization: "Bearer ada" } });
    expect(firstVisit.status).toBe(403);
    const refused = await firstVisit.json() as Record<string, unknown>;
    expect(refused).toMatchObject({ code: "terms_acceptance_required", access: { allowed: false, termsRequired: true } });
    expect(refused).not.toHaveProperty("items");
    const accepted = await fetch(`${base}/api/robot-team-access/accept-terms`, { method: "POST",
      headers: { Authorization: "Bearer ada", "content-type": "application/json", ...CSRF },
      body: JSON.stringify({ acceptedTerms: true, termsVersion: "2026-11-12.2", privacyVersion: "2026-11-13.1" }) });
    expect(accepted.status).toBe(200);
    const library = await fetch(`${base}/api/site-worlds/tasks`, { headers: { Authorization: "Bearer ada" } });
    expect(((await library.json()) as { items: unknown[] }).items).toHaveLength(1);
  });
});


describe("an approved team that lost its invitation link", () => {
  it("gets a fresh link at its approved address, and the answer reveals nothing", async () => {
    approve("ada@arm.example");
    const ask = (email: string) => fetch(`${base}/api/robot-team-access/invitation`, {
      method: "POST", headers: { "content-type": "application/json", ...CSRF }, body: JSON.stringify({ email }),
    });
    const approved = await ask("Ada@Arm.Example");
    const unknown = await ask("nobody@arm.example");
    expect(approved.status).toBe(202);
    expect(await unknown.json()).toEqual(await approved.json());
    const sent = [...state.docs.entries()].filter(([key]) => key.startsWith("captureOutbox/robot_team_access_approved"));
    expect(sent).toHaveLength(1);
    expect(sent[0][1]).toMatchObject({ to: "ada@arm.example" });
    expect(String((sent[0][1] as { body: string }).body)).toMatch(/signup\/business\?invitation=/);
  });
});

describe("access decisions and their durable email intent", () => {
  const email = "ada@arm.example";
  const recordKey = () => `robotTeamAccess/${early.accessRecordId(email)}`;
  const notices = (kind = "robot_team_access_approved") => [...state.docs.entries()]
    .filter(([key]) => key.startsWith(`captureOutbox/${kind}`));
  const post = (path: string, body: Record<string, unknown>) => fetch(`${base}${path}`, {
    method: "POST", headers: { "content-type": "application/json", Authorization: "Bearer ops", ...CSRF },
    body: JSON.stringify(body),
  });
  const invite = () => post("/api/admin/robot-team-access/invites", {
    name: "Ada", email, company: "Arm Co",
  });
  const decide = () => post(`/api/admin/robot-team-access/${early.accessRecordId(email)}/decision`, {
    status: "approved",
  });
  const resend = () => post("/api/robot-team-access/invitation", { email });

  // Fails the first outbox write of whichever transaction makes it, once. A once-only mock of the next transaction could
  // be taken by another transaction still settling from the test before (the decision's own follow-ups), and the invite
  // then committed: CI saw 201 for the 503 here on 2026-11-30.
  function failOutboxWriteOnce() {
    const original = store.runTransaction.bind(store);
    let failed = false;
    vi.spyOn(store, "runTransaction").mockImplementation(fn => original(async tx => fn(new Proxy(tx, {
      get(target, property, receiver) {
        if (property === "create" && !failed) {
          return (ref: { path: string }, row: unknown) => {
            if (!failed && ref.path.startsWith("captureOutbox/")) { failed = true; throw new Error("outbox_write_unavailable"); }
            return target.create(ref as never, row as never);
          };
        }
        const value = Reflect.get(target, property, receiver);
        return typeof value === "function" ? value.bind(target) : value;
      },
    }))));
  }

  beforeEach(() => {
    tokens.set("ops", { uid: "ops", email: "ops@tryblueprint.io", email_verified: true, ops: true });
  });


  it("preserves the pending application when invitation storage fails, then commits approval and notice together", async () => {
    await early.recordAccessApplication({ ...application, website: null });
    failOutboxWriteOnce();
    expect((await decide()).status).toBe(503);
    expect(state.docs.get(recordKey())).toMatchObject({ status: "applied", decidedAtIso: null });
    expect(notices()).toHaveLength(0);
    const approved = await (await decide()).json();
    expect(approved).toMatchObject({ emailed: false, notificationStatus: "queued", application: { status: "approved" } });
    const repeated = await (await decide()).json();
    expect(repeated.application.decidedAtIso).toBe(approved.application.decidedAtIso);
    expect(notices()).toHaveLength(1);
  });

  it("rolls back a new direct invitation on outbox failure without manufacturing approval", async () => {
    failOutboxWriteOnce();
    expect((await invite()).status).toBe(503);
    expect(state.docs.has(recordKey())).toBe(false);
    expect(notices()).toHaveLength(0);
    expect((await invite()).status).toBe(201);
    expect(notices()).toHaveLength(1);
  });

  it("retains a committed approval and invitation after response loss, and replay does not send another", async () => {
    const original = store.runTransaction.bind(store);
    vi.spyOn(store, "runTransaction").mockImplementationOnce(async fn => {
      await original(fn);
      throw new Error("response_lost_after_commit");
    });
    expect((await invite()).status).toBe(503);
    const revision = state.docs.get(recordKey())!.decidedAtIso;
    expect(notices()).toHaveLength(1);
    const retry = await invite();
    expect(retry.status).toBe(200);
    expect(await retry.json()).toMatchObject({ alreadyApproved: true, emailed: false,
      notificationStatus: "queued", application: { decidedAtIso: revision } });
    expect(notices()).toHaveLength(1);
  });

  it("repairs a legacy approved record's missing notice under concurrent explicit invite retries", async () => {
    approve(email);
    const revision = state.docs.get(recordKey())!.decidedAtIso;
    const responses = await Promise.all([invite(), invite(), invite()]);
    for (const response of responses) expect(await response.json()).toMatchObject({ alreadyApproved: true,
      notificationStatus: "queued", emailed: false, application: { decidedAtIso: revision } });
    expect(notices()).toHaveLength(1);
    expect(state.docs.get(recordKey())!.decidedAtIso).toBe(revision);
  });

  it("keeps concurrent approval retries on one decision revision and one invitation", async () => {
    await early.recordAccessApplication({ ...application, website: null });
    const responses = await Promise.all([decide(), decide(), decide()]);
    const bodies = await Promise.all(responses.map(response => response.json()));
    expect(new Set(bodies.map(body => body.application.decidedAtIso)).size).toBe(1);
    expect(notices()).toHaveLength(1);
  });

  it("gives a rapid revoke/reinvite a newer revision even on the same clock tick", async () => {
    const now = Date.parse("2026-10-19T10:00:00.000Z");
    vi.spyOn(Date, "now").mockReturnValue(now);
    const first = await (await invite()).json();
    await early.decideAccessApplication({ id: early.accessRecordId(email), status: "declined", note: null,
      decidedBy: "fixture-ops", notify: false });
    const declinedRevision = String(state.docs.get(recordKey())!.decidedAtIso);
    const second = await (await invite()).json();
    expect(Date.parse(declinedRevision)).toBeGreaterThan(Date.parse(first.application.decidedAtIso));
    expect(Date.parse(second.application.decidedAtIso)).toBeGreaterThan(Date.parse(declinedRevision));
    expect(notices()).toHaveLength(2);
  });

  it.each(["sent", "unknown", "failed", "cancelled"] as const)("reports an existing %s notice without resetting or duplicating it", async status => {
    await invite();
    const [key, original] = notices()[0];
    state.docs.set(key, { ...original, status, attempts: 2 });
    expect(await (await invite()).json()).toMatchObject({ emailed: status === "sent",
      notificationStatus: status === "sent" ? "sent" : "needs_attention", notification: { outboxStatus: status } });
    expect(notices()).toHaveLength(1);
    expect(state.docs.get(key)).toMatchObject({ status, attempts: 2 });
  });

  it("reports an unknown notice as queued while it is re-sent with its provider key, and as needing attention once it is not", async () => {
    await invite();
    const [key, original] = notices()[0];
    state.docs.set(key, { ...original, status: "unknown", attempts: 2, deliveryKeyAttempt: 2, deliveryKeyFirstUsedAtMs: Date.now() - 60_000 });
    expect(await (await invite()).json()).toMatchObject({ emailed: false, notificationStatus: "queued", notification: { outboxStatus: "unknown" } });
    // Past the provider's idempotency window the pump does not send it again.
    state.docs.set(key, { ...state.docs.get(key)!, deliveryKeyFirstUsedAtMs: Date.now() - 24 * 60 * 60 * 1000 });
    expect(await (await invite()).json()).toMatchObject({ notificationStatus: "needs_attention", notification: { outboxStatus: "unknown" } });
    expect(notices()).toHaveLength(1);
  });

  it("preserves approval on resend queue failure and deduplicates concurrent explicit resends", async () => {
    approve(email);
    const originalApproval = structuredClone(state.docs.get(recordKey()));
    failOutboxWriteOnce();
    expect((await resend()).status).toBe(503);
    expect(state.docs.get(recordKey())).toEqual(originalApproval);
    const responses = await Promise.all([resend(), resend(), resend()]);
    expect(responses.map(response => response.status)).toEqual([202, 202, 202]);
    expect(notices()).toHaveLength(1);
    expect(state.docs.get(recordKey())).toEqual(originalApproval);
  });

  it("never queues a resend after approval has been withdrawn", async () => {
    approve(email);
    await early.decideAccessApplication({ id: early.accessRecordId(email), status: "declined", note: null,
      decidedBy: "fixture-ops", notify: false });
    expect((await resend()).status).toBe(202);
    expect(notices()).toHaveLength(0);
  });

  it.each(["pending", "sent", "unknown"] as const)("reissues a same-hour resend for a new approval while preserving the prior %s notice", async status => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-10-19T10:00:00.000Z"));
    try {
      approve(email);
      const first = await early.requestAccessInvitation(email);
      const originalKey = `captureOutbox/${first!.outboxId}`;
      const original = { ...state.docs.get(originalKey)!, status, attempts: 2 };
      state.docs.set(originalKey, original);
      await early.decideAccessApplication({ id: early.accessRecordId(email), status: "declined", note: null,
        decidedBy: "fixture-ops", notify: false });
      await early.decideAccessApplication({ id: early.accessRecordId(email), status: "approved", note: null,
        decidedBy: "fixture-ops", notify: false });
      const next = await early.requestAccessInvitation(email);
      expect(next).toMatchObject({ status: "queued", outboxStatus: "pending" });
      expect(next!.outboxId).not.toBe(first!.outboxId);
      expect(state.docs.get(originalKey)).toEqual(original);
      const replacement = state.docs.get(`captureOutbox/${next!.outboxId}`)!;
      expect(replacement.robotTeamAccessNotice).toMatchObject({ revision: state.docs.get(recordKey())!.decidedAtIso });
      const token = /invitation=([^\s]+)/.exec(String(replacement.body))![1];
      const { resolveAccountInvitation } = await import("../utils/accountInvitations");
      expect(await resolveAccountInvitation(decodeURIComponent(token)))
        .toMatchObject({ revision: state.docs.get(recordKey())!.decidedAtIso });
      expect(await early.requestAccessInvitation(email)).toEqual(next);
      expect(notices().filter(([key]) => key.includes(":resend-"))).toHaveLength(2);
    } finally { vi.useRealTimers(); }
  });

  it.each(["pending", "sent", "unknown"] as const)("preserves an unbound legacy hourly %s resend for review without blindly requeuing", async status => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-10-19T10:00:00.000Z"));
    try {
      approve(email);
      const legacyId = `robot_team_access_approved:${early.accessRecordId(email)}:resend-2026-10-19T10`;
      const original = { kind: "robot_team_access_approved", requestId: `robot-team-access:${early.accessRecordId(email)}`,
        to: email, status, attempts: 2, body: "retained legacy invitation" };
      state.docs.set(`captureOutbox/${legacyId}`, original);
      expect(await early.requestAccessInvitation(email)).toEqual({ status: "needs_attention", outboxStatus: status, outboxId: legacyId });
      expect(notices()).toHaveLength(1);
      expect(state.docs.get(`captureOutbox/${legacyId}`)).toEqual(original);
    } finally { vi.useRealTimers(); }
  });
});

describe("one registration per approval", () => {
  it("reserves the approval once, so a concurrent registration with the same invitation is refused", async () => {
    const { reserveApprovalForRegistration, accessRecordId, ROBOT_TEAM_ACCESS_COLLECTION } = await import("../utils/robotTeamEarlyAccess");
    const id = accessRecordId("reserve@example.com");
    expect(await reserveApprovalForRegistration(id)).toBe("not_approved");
    state.docs.set(`${ROBOT_TEAM_ACCESS_COLLECTION}/${id}`, { email: "reserve@example.com", status: "approved" });
    const now = Date.parse("2026-10-15T12:00:00Z");
    expect(await reserveApprovalForRegistration(id, now)).toBe("reserved");
    expect(await reserveApprovalForRegistration(id, now + 1000)).toBe("in_progress");
    // A registration that failed lapses; one that bound its team holds the approval for good.
    expect(await reserveApprovalForRegistration(id, now + 121_000)).toBe("reserved");
    state.docs.set(`${ROBOT_TEAM_ACCESS_COLLECTION}/${id}`, { email: "reserve@example.com", status: "approved", teamIds: ["team-1"] });
    expect(await reserveApprovalForRegistration(id, now + 500_000)).toBe("team_exists");
  });
});

// Inviting and applying again change only what that act is about: what other parts of the site keep on the record stays,
// fields added later too.
describe("a record that is invited or applies again keeps what else is stored on it", () => {
  const id = () => early.accessRecordId("ada@arm.example");
  const key = () => `${early.ROBOT_TEAM_ACCESS_COLLECTION}/${id()}`;
  const record = () => state.docs.get(key()) as Record<string, unknown>;
  const THEN = "2026-09-23T00:00:00.000Z";
  const EARLIER = { status: "approved", appliedAtIso: "2026-08-01T00:00:00.000Z", decidedAtIso: "2026-08-02T00:00:00.000Z",
    decidedBy: "ops@tryblueprint.io", decisionNote: null };
  const stored = (extra: Record<string, unknown>) => state.docs.set(key(), { ...application, email: "ada@arm.example",
    partnerRole: "deployment", source: "application", appliedAtIso: THEN, updatedAtIso: THEN, decidedAtIso: null,
    decidedBy: null, decisionNote: null, added_later: { kept: true }, ...extra } as never);
  const elsewhere = () => ({ termsAcceptance: currentTermsAcceptance(), termsAcceptedByUid: "uid-ada", teamIds: ["team-1"],
    standsBehind: { insured: true }, text_alerts: { state: "stopped", consent: { atIso: THEN } },
    linkSends: [{ atIso: THEN, by: "owner", revision: THEN, outboxId: null }] });
  const invite = () => early.inviteRobotTeam({ name: "Ada Lovelace", email: "ada@arm.example", company: "Arm Co", note: null,
    invitedBy: "ops@tryblueprint.io" });

  it("an invitation over a waiting application keeps the job it came for, where it came from and its check", async () => {
    const companyCheck = { outcome: "needs_owner", reasons: ["quote_not_found"] };
    stored({ status: "applied", returnToJob: "/jobs/site-1", arrivalSource: { utm_source: "x" }, companyCheck,
      internal_test_company: { created_at_iso: THEN, created_by: "test" } });
    await invite();
    expect(record()).toMatchObject({ status: "approved", returnToJob: "/jobs/site-1", arrivalSource: { utm_source: "x" },
      companyCheck, added_later: { kept: true }, internal_test_company: { created_by: "test" } });
  });

  it("an invitation after a decline keeps the company's own records, writes the decline into the history", async () => {
    stored({ status: "declined", decidedAtIso: THEN, decidedBy: "ops@tryblueprint.io", decisionNote: "Website down",
      noteForCompany: true, decisionHistory: [EARLIER], ...elsewhere() });
    await invite();
    expect(record()).toMatchObject({ status: "approved", decisionNote: null, added_later: { kept: true }, ...elsewhere() });
    expect(record()).not.toHaveProperty("noteForCompany");
    expect(record().decisionHistory).toEqual([EARLIER, { status: "declined", appliedAtIso: THEN, decidedAtIso: THEN,
      decidedBy: "ops@tryblueprint.io", decisionNote: "Website down", noteForCompany: true }]);
    expect(early.lastDecline(record() as never)).toMatchObject({ decisionNote: "Website down" });
  });

  it("a declined company that applies again keeps them too, is checked again, and sees no job", async () => {
    listedSite("site-1");
    stored({ status: "declined", decidedAtIso: THEN, decidedBy: "ops@tryblueprint.io", decisionNote: "Website down",
      noteForCompany: true, companyCheck: { outcome: "approved" }, companyRecheck: { outcome: "approved", checkedAtIso: THEN },
      ...elsewhere() });
    await early.recordAccessApplication({ ...application, email: "ada@arm.example", partnerRole: "deployment" });
    expect(record()).toMatchObject({ status: "applied", added_later: { kept: true }, ...elsewhere() });
    for (const gone of ["noteForCompany", "companyCheck", "companyRecheck"]) expect(record(), gone).not.toHaveProperty(gone);
    const { companyMaySeeJobs } = await import("../utils/companyTerms");
    expect(companyMaySeeJobs(record() as never)).toBe(false);
    expect(await early.teamsCoveredByApproval("ada@arm.example")).toEqual([]);
    tokens.set("ada", { uid: "uid-ada", email: "ada@arm.example", email_verified: true });
    const jobs = await fetch(`${base}/api/site-worlds/tasks`, { headers: { Authorization: "Bearer ada" } });
    expect(await jobs.json()).toMatchObject({ items: [], access: { status: "applied", allowed: false } });
  });
});
