// @vitest-environment node
/**
 * Approved deployment companies that have not got in yet (audit, 2026-12-06): the owner sees "Approved, not in yet" with
 * when the set-up link lapses, presses "Send a new link" (recorded on the company's record), and an optional reminder goes
 * once per approval before the link lapses: off unless BLUEPRINT_APPROVED_COMPANY_REMINDER=on, and never for an approval
 * made before it was on. Real decision, real outbox rows on the repo's fake Firestore; nothing is sent.
 */
import express from "express";
import { createServer, type Server } from "node:http";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sharedFakeFirestoreState as state } from "./helpers/fake-firestore";

vi.mock("../../client/src/lib/firebaseAdmin", async () => {
  const { sharedFakeFirestore, FAKE_FIELD_DELETE } = await import("./helpers/fake-firestore");
  return { dbAdmin: sharedFakeFirestore, authAdmin: null, storageAdmin: null,
    default: { firestore: { FieldValue: { serverTimestamp: () => "SERVER_TIMESTAMP", delete: () => FAKE_FIELD_DELETE } } } };
});
vi.mock("../logger", () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }));
const sendEmail = vi.hoisted(() => vi.fn(async () => { throw new Error("No email is sent from this test"); }));
vi.mock("../utils/email", () => ({ sendEmail }));
vi.mock("../utils/taskBrowse", () => ({ listTaskBrowseCards: vi.fn(async () => []) }));
vi.mock("../middleware/requireAdminRole", () => ({
  requireAdminRole: (_req: unknown, res: { locals: Record<string, unknown> }, next: () => void) => {
    res.locals.firebaseUser = { uid: "owner-uid", email: "owner@tryblueprint.io" }; next();
  },
}));

const early = await import("../utils/robotTeamEarlyAccess");
const { buildLegalAcceptanceRecord } = await import("../../client/src/lib/legalAcceptance");
const links = await import("../utils/approvedCompanyLinks");
const { default: router } = await import("../routes/admin-robot-team-access");

const DAY = 24 * 60 * 60 * 1000;
const EMAIL = "fixture@arm.example";
const ID = early.accessRecordId(EMAIL);
const record = (id = ID) => state.docs.get(`robotTeamAccess/${id}`) as Record<string, any>;
const approvalRows = () => [...state.docs.entries()].filter(([key, value]) => key.startsWith("captureOutbox/")
  && (value as { kind?: string }).kind === "robot_team_access_approved").map(([key, value]) => ({ key, ...(value as Record<string, any>) }));

/** An approved company that has not got in yet, approved at `at`, its approval email queued then. */
async function approveAt(at: number, email = EMAIL) {
  vi.setSystemTime(at - 1000);
  await early.recordAccessApplication({ name: "Fixture Person", email, company: "Arm Co", website: "https://arm.example",
    partnerRole: "deployment" } as never);
  vi.setSystemTime(at);
  await early.decideAccessApplication({ id: early.accessRecordId(email), status: "approved", note: null, decidedBy: "owner@tryblueprint.io" });
  return early.accessRecordId(email);
}

let server: Server;
let base = "";
beforeEach(async () => {
  state.docs.clear();
  sendEmail.mockClear();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.stubEnv("BLUEPRINT_REQUEST_REVIEW_TOKEN_SECRET", "test-approved-company-links");
  const app = express();
  app.use(express.json());
  app.use("/api/admin/robot-team-access", router);
  server = createServer(app);
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", () => resolve()));
  base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
});
afterEach(async () => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  await new Promise<void>(resolve => server.close(() => resolve()));
});

describe("Approved, not in yet, on the owner's page", () => {
  it("lists an approved company that has not got in with when its emailed set-up link lapses, or that it lapsed", async () => {
    const approvedAt = Date.parse("2026-12-01T10:00:00.000Z");
    await approveAt(approvedAt);
    vi.setSystemTime(approvedAt + 2 * DAY);
    let body = await (await fetch(`${base}/api/admin/robot-team-access`)).json() as { applications: Array<Record<string, any>> };
    expect(body.applications[0].approvalLink).toEqual({ notYetIn: true, lastLinkAtIso: "2026-12-01T10:00:00.000Z",
      lapsesAtIso: "2026-12-08T10:00:00.000Z", lapsed: false });
    vi.setSystemTime(approvedAt + 8 * DAY);
    body = await (await fetch(`${base}/api/admin/robot-team-access`)).json() as typeof body;
    expect(body.applications[0].approvalLink).toMatchObject({ lapsed: true, lapsesAtIso: "2026-12-08T10:00:00.000Z" });
  });

  it("says nothing of a link for a company that is in, and says plainly when no link is on record", async () => {
    await approveAt(Date.parse("2026-12-01T10:00:00.000Z"));
    const rows = approvalRows();
    expect(links.approvalLinkState({ ...record(), termsAcceptedByUid: "uid",
      termsAcceptance: buildLegalAcceptanceRecord({ acceptedAt: new Date().toISOString() }) } as never, ID, rows, Date.now())).toBeNull();
    expect(links.approvalLinkState(record() as never, ID, [], Date.now()))
      .toEqual({ notYetIn: true, lastLinkAtIso: null, lapsesAtIso: null, lapsed: null });
  });
});

describe("Send a new link", () => {
  it("queues the existing approval email again with a fresh link and records the send with its time and who pressed it", async () => {
    const approvedAt = Date.parse("2026-11-20T10:00:00.000Z");
    await approveAt(approvedAt);
    const first = approvalRows()[0];
    vi.setSystemTime(approvedAt + 10 * DAY);
    const response = await fetch(`${base}/api/admin/robot-team-access/${ID}/new-link`, { method: "POST" });
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ sent: true, send: { by: "owner", actor: "owner@tryblueprint.io",
      atIso: "2026-11-30T10:00:00.000Z" } });
    const rows = approvalRows();
    expect(rows).toHaveLength(2);
    const fresh = rows.find(row => row.key !== first.key)!;
    // The same email, with a different (fresh) set-up link in it.
    expect(fresh.subject).toBe(first.subject);
    const link = (body: string) => /invitation=([^\s]+)/.exec(body)?.[1];
    expect(link(fresh.body)).toBeTruthy();
    expect(link(fresh.body)).not.toBe(link(first.body));
    expect(fresh.body.replace(/invitation=[^\s]+/, "")).toBe(first.body.replace(/invitation=[^\s]+/, ""));
    expect(record().linkSends).toEqual([{ atIso: "2026-11-30T10:00:00.000Z", by: "owner", actor: "owner@tryblueprint.io",
      revision: record().decidedAtIso, outboxId: fresh.key.slice("captureOutbox/".length) }]);
    // The page now reads the fresh link's lapse.
    const page = await (await fetch(`${base}/api/admin/robot-team-access`)).json() as { applications: Array<Record<string, any>> };
    expect(page.applications[0].approvalLink).toMatchObject({ lastLinkAtIso: "2026-11-30T10:00:00.000Z", lapsed: false });
    expect(sendEmail).not.toHaveBeenCalled();
  });

  it("sends one email for a double press in the same minute, and refuses a company that is not waiting", async () => {
    await approveAt(Date.parse("2026-11-20T10:00:00.000Z"));
    vi.setSystemTime(Date.parse("2026-11-30T10:00:05.000Z"));
    await fetch(`${base}/api/admin/robot-team-access/${ID}/new-link`, { method: "POST" });
    vi.setSystemTime(Date.parse("2026-11-30T10:00:40.000Z"));
    const again = await (await fetch(`${base}/api/admin/robot-team-access/${ID}/new-link`, { method: "POST" })).json();
    expect(again).toMatchObject({ sent: false, alreadyQueued: true });
    expect(approvalRows()).toHaveLength(2);
    expect(record().linkSends).toHaveLength(1);
    state.docs.set(`robotTeamAccess/${ID}`, { ...record(), status: "declined" });
    expect((await fetch(`${base}/api/admin/robot-team-access/${ID}/new-link`, { method: "POST" })).status).toBe(409);
    expect((await fetch(`${base}/api/admin/robot-team-access/${"0".repeat(64)}/new-link`, { method: "POST" })).status).toBe(404);
  });
});

describe("the one reminder before the link lapses", () => {
  const ON = { BLUEPRINT_APPROVED_COMPANY_REMINDER: "on" } as NodeJS.ProcessEnv;

  it("sends nothing while the switch is off, whatever is due", async () => {
    const approvedAt = Date.parse("2026-12-01T10:00:00.000Z");
    await approveAt(approvedAt);
    const before = approvalRows().length;
    for (const env of [{}, { BLUEPRINT_APPROVED_COMPANY_REMINDER: "1" }, { BLUEPRINT_APPROVED_COMPANY_REMINDER: "true" },
      { BLUEPRINT_APPROVED_COMPANY_REMINDER: "off", BLUEPRINT_APPROVED_COMPANY_REMINDER_FROM: "2020-01-01" }]) {
      const result = await links.remindApprovedCompanies({ env: env as NodeJS.ProcessEnv, now: () => approvedAt + 6.5 * DAY });
      expect(result).toEqual({ enabled: false, checked: 0, reminded: 0 });
    }
    expect(approvalRows()).toHaveLength(before);
    expect(state.docs.has("automationCursors/approved_company_reminder")).toBe(false);
  });

  it("never reminds an approval made before the switch was first on, and reminds a later one once, a day before its link lapses", async () => {
    // Approved before the reminder existed: must never be reminded automatically.
    const older = await approveAt(Date.parse("2026-11-28T10:00:00.000Z"), "older@arm.example");
    const enabledAt = Date.parse("2026-12-06T12:00:00.000Z");
    expect(await links.remindApprovedCompanies({ env: ON, now: () => enabledAt })).toMatchObject({ enabled: true, reminded: 0 });
    expect(state.docs.get("automationCursors/approved_company_reminder")).toEqual({ enabledAtIso: "2026-12-06T12:00:00.000Z" });
    // Approved after.
    const newer = await approveAt(Date.parse("2026-12-07T10:00:00.000Z"));
    // Not yet due: more than a day before the link lapses.
    expect((await links.remindApprovedCompanies({ env: ON, now: () => Date.parse("2026-12-13T09:00:00.000Z") })).reminded).toBe(0);
    // Due: within a day of the lapse.
    vi.setSystemTime(Date.parse("2026-12-13T10:30:00.000Z"));
    expect((await links.remindApprovedCompanies({ env: ON, now: () => Date.parse("2026-12-13T10:30:00.000Z") })).reminded).toBe(1);
    expect(record(newer).approvalReminder).toMatchObject({ revision: record(newer).decidedAtIso, sentAtIso: "2026-12-13T10:30:00.000Z" });
    expect(record(newer).linkSends).toEqual([expect.objectContaining({ by: "reminder", actor: null })]);
    const reminderRows = approvalRows().filter(row => row.key.endsWith("-reminder"));
    expect(reminderRows).toHaveLength(1);
    expect(reminderRows[0].requestId).toBe(`robot-team-access:${newer}`);
    // Weeks on, its link long lapsed: the older approval still gets nothing, and the newer no second reminder.
    for (const at of ["2026-12-20T10:00:00.000Z", "2027-01-30T10:00:00.000Z"]) {
      vi.setSystemTime(Date.parse(at));
      expect((await links.remindApprovedCompanies({ env: ON, now: () => Date.parse(at) })).reminded).toBe(0);
    }
    expect(approvalRows().filter(row => row.requestId === `robot-team-access:${older}`)).toHaveLength(1);
    expect(record(older).approvalReminder).toBeUndefined();
    expect(approvalRows().filter(row => row.key.endsWith("-reminder"))).toHaveLength(1);
    expect(sendEmail).not.toHaveBeenCalled();
  });

  it("never sends a second reminder even when the record's marker is lost: the outbox key holds", async () => {
    await links.remindApprovedCompanies({ env: ON, now: () => Date.parse("2026-12-06T12:00:00.000Z") });
    await approveAt(Date.parse("2026-12-07T10:00:00.000Z"));
    const due = Date.parse("2026-12-13T11:00:00.000Z");
    vi.setSystemTime(due);
    expect((await links.remindApprovedCompanies({ env: ON, now: () => due })).reminded).toBe(1);
    const { approvalReminder: _lost, ...withoutMarker } = record();
    state.docs.set(`robotTeamAccess/${ID}`, withoutMarker);
    // Even once the reminder's own link is about to lapse, no second reminder goes.
    const later = due + 6.5 * DAY;
    vi.setSystemTime(later);
    expect((await links.remindApprovedCompanies({ env: ON, now: () => later })).reminded).toBe(0);
    expect(approvalRows().filter(row => row.key.endsWith("-reminder"))).toHaveLength(1);
    expect(record().approvalReminder).toMatchObject({ revision: record().decidedAtIso });
  });

  it("takes its start from BLUEPRINT_APPROVED_COMPANY_REMINDER_FROM when given, and skips a company that is in", async () => {
    await approveAt(Date.parse("2026-12-02T10:00:00.000Z"));
    const env = { ...ON, BLUEPRINT_APPROVED_COMPANY_REMINDER_FROM: "2026-12-03" } as NodeJS.ProcessEnv;
    const due = Date.parse("2026-12-08T11:00:00.000Z");
    vi.setSystemTime(due);
    // Approved before the given date: never.
    expect((await links.remindApprovedCompanies({ env, now: () => due })).reminded).toBe(0);
    expect(await links.remindApprovedCompanies({ env: { ...env, BLUEPRINT_APPROVED_COMPANY_REMINDER_FROM: "2026-12-01" }, now: () => due }))
      .toMatchObject({ reminded: 1 });
    const other = await approveAt(Date.parse("2026-12-02T11:00:00.000Z"), "in@arm.example");
    state.docs.set(`robotTeamAccess/${other}`, { ...record(other), teamIds: ["team-1"] });
    vi.setSystemTime(due + DAY);
    expect((await links.remindApprovedCompanies({ env: { ...env, BLUEPRINT_APPROVED_COMPANY_REMINDER_FROM: "2026-12-01" }, now: () => due + DAY }))
      .reminded).toBe(0);
  });
});

describe("reads past one page", () => {
  const ON = { BLUEPRINT_APPROVED_COMPANY_REMINDER: "on" } as NodeJS.ProcessEnv;

  it("reminds an approved company that sits after more than a page of other approved companies", async () => {
    const { PAGED_QUERY_PAGE_SIZE } = await import("../utils/pagedQuery");
    await links.remindApprovedCompanies({ env: ON, now: () => Date.parse("2026-12-06T12:00:00.000Z") });
    for (let n = 0; n < PAGED_QUERY_PAGE_SIZE + 10; n += 1) {
      // Approved long before the reminder was on: read, never reminded. Their ids sort before any real record's.
      state.docs.set(`robotTeamAccess/${String(n).padStart(64, "0")}`, { email: `filler${n}@example.invalid`, status: "approved",
        partnerRole: "deployment", decidedAtIso: "2026-11-01T00:00:00.000Z", decidedBy: "owner" });
    }
    const id = await approveAt(Date.parse("2026-12-07T10:00:00.000Z"));
    expect(id > "0".repeat(10)).toBe(true);
    const due = Date.parse("2026-12-13T11:00:00.000Z");
    vi.setSystemTime(due);
    expect(await links.remindApprovedCompanies({ env: ON, now: () => due })).toMatchObject({ checked: PAGED_QUERY_PAGE_SIZE + 11, reminded: 1 });
  });

  it("finds the latest set-up link even when the company's outbox rows run past a page", async () => {
    const { PAGED_QUERY_PAGE_SIZE } = await import("../utils/pagedQuery");
    await approveAt(Date.parse("2026-12-01T10:00:00.000Z"));
    const revision = record().decidedAtIso;
    const row = (createdAtIso: string) => ({ kind: "robot_team_access_approved", requestId: `robot-team-access:${ID}`, status: "sent",
      createdAtIso, robotTeamAccessNotice: { schemaVersion: "robot_team_access_notice.v1", recordId: ID, status: "approved", revision } });
    for (let n = 0; n < PAGED_QUERY_PAGE_SIZE + 5; n += 1) {
      state.docs.set(`captureOutbox/a-${String(n).padStart(4, "0")}`, row("2026-12-01T11:00:00.000Z"));
    }
    state.docs.set("captureOutbox/z-latest", row("2026-12-05T09:00:00.000Z"));
    const rows = await links.readApprovalEmailRows(ID);
    expect(rows.length).toBeGreaterThan(PAGED_QUERY_PAGE_SIZE + 5);
    expect(links.approvalLinkState(record() as never, ID, rows, Date.parse("2026-12-06T00:00:00.000Z")))
      .toMatchObject({ lastLinkAtIso: "2026-12-05T09:00:00.000Z", lapsesAtIso: "2026-12-12T09:00:00.000Z", lapsed: false });
  });
});
