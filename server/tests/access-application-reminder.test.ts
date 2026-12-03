// @vitest-environment node
/**
 * A deadline for the owner (owner, 2026-12-02): a waiting application is reminded each working day from the working day
 * after it applied, at most ten times, every due application in one message per channel, each with its one-press links.
 */
import { describe, expect, it, vi } from "vitest";

vi.mock("../../client/src/lib/firebaseAdmin", () => ({ dbAdmin: null, default: null }));
vi.mock("../logger", () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }));

const { remindWaitingAccessApplications, workingDaysAfter, workingDaysBegunSince, dueReminder, ACCESS_REMINDERS_PER_APPLICATION } =
  await import("../utils/accessApplicationReminder");
const { verifyOwnerDecisionToken } = await import("../utils/companyApplicationLinks");

function fakeStore(applications: Array<{ id: string; appliedAtIso: string }>) {
  const markers = new Set<string>();
  return {
    markers,
    collection: (name: string) => ({
      where: (field: string, _op: unknown, value: unknown) => ({
        orderBy: (order: string) => ({ limit: (n: number) => {
          const page = (after: string | null) => ({
            startAfter: (id: string) => page(id),
            get: async () => {
              expect([name, field, value, order]).toEqual(["robotTeamAccess", "status", "applied", "__name__"]);
              const sorted = [...applications].sort((x, y) => x.id.localeCompare(y.id)).filter(row => !after || row.id > after);
              return { docs: sorted.slice(0, n).map(row => ({ id: row.id, data: () => ({ status: "applied", appliedAtIso: row.appliedAtIso,
                email: `ops@${row.id.slice(0, 6)}.example`, updatedAtIso: row.appliedAtIso, website: null }) })) };
            },
          });
          return page(null);
        } }),
      }),
      doc: (id: string) => ({
        create: async () => {
          if (markers.has(id)) throw Object.assign(new Error("exists"), { code: 6 });
          markers.add(id);
        },
        delete: async () => { markers.delete(id); },
      }),
    }),
  };
}

const A = "a".repeat(64), B = "b".repeat(64), C = "c".repeat(64);
const FRIDAY = "2026-11-20T10:00:00.000Z";
const at = (iso: string) => () => Date.parse(iso);

describe("the working days", () => {
  it("counts working days, Monday to Friday", () => {
    // Friday → Wednesday; Monday → Thursday; Saturday → Wednesday.
    expect(new Date(workingDaysAfter("2026-11-20T10:00:00.000Z", 3)!).toISOString()).toBe("2026-11-25T10:00:00.000Z");
    expect(new Date(workingDaysAfter("2026-11-23T10:00:00.000Z", 3)!).toISOString()).toBe("2026-11-26T10:00:00.000Z");
    expect(new Date(workingDaysAfter("2026-11-21T10:00:00.000Z", 3)!).toISOString()).toBe("2026-11-25T10:00:00.000Z");
    expect(workingDaysAfter("not a date", 3)).toBeNull();
  });

  it("is due from the working day after it applied, once a working day, ten times at most", () => {
    expect(workingDaysBegunSince(FRIDAY, Date.parse("2026-11-20T23:59:00.000Z"))).toBe(0);
    expect(workingDaysBegunSince(FRIDAY, Date.parse("2026-11-22T12:00:00.000Z"))).toBe(0);
    expect(workingDaysBegunSince(FRIDAY, Date.parse("2026-11-23T00:00:00.000Z"))).toBe(1);
    expect(workingDaysBegunSince(FRIDAY, Date.parse("2026-11-25T09:00:00.000Z"))).toBe(3);
    expect(ACCESS_REMINDERS_PER_APPLICATION).toBe(10);
    expect(dueReminder(FRIDAY, Date.parse("2026-11-20T18:00:00.000Z"))).toBeNull();
    expect(dueReminder(FRIDAY, Date.parse("2026-12-04T08:00:00.000Z"))).toBe(10);
    expect(dueReminder(FRIDAY, Date.parse("2026-12-07T08:00:00.000Z"))).toBeNull();
    expect(dueReminder("not a date", Date.now())).toBeNull();
  });
});

describe("the owner's reminder each working day an application still waits", () => {
  it("reminds once a working day, through the alert route, with the approvals link, the one-press links and no applicant", async () => {
    const store = fakeStore([{ id: A, appliedAtIso: FRIDAY }, { id: B, appliedAtIso: "2026-11-25T08:00:00.000Z" }]);
    const alert = vi.fn(async () => ({ sent: true }));
    const wednesday = at("2026-11-25T10:00:00.000Z");
    expect(await remindWaitingAccessApplications({ store: store as never, now: wednesday, alert })).toEqual({ waiting: 1, reminded: 1, emailed: 0 });
    const [, text] = alert.mock.calls[0] as unknown as [string, string];
    expect(text).toContain(`/admin/robot-team-access?application=${A}`);
    expect(text).toContain("reminder 3 of at most 10");
    expect(text).not.toContain(B);
    expect(text).not.toMatch(/ops@/);
    const approve = /Approve: (\S+\/api\/company-application\/decide\/(\S+))/.exec(text)!;
    expect(verifyOwnerDecisionToken(approve[2])).toMatchObject({ recordId: A, decision: "approved" });
    const decline = /Decline: \S+\/decide\/(\S+)/.exec(text)!;
    expect(verifyOwnerDecisionToken(decline[1])).toMatchObject({ recordId: A, decision: "declined" });
    // The same day again: nothing more.
    expect(await remindWaitingAccessApplications({ store: store as never, now: at("2026-11-25T18:00:00.000Z"), alert }))
      .toEqual({ waiting: 1, reminded: 0, emailed: 0 });
    // The next working day: the next reminder, for both.
    expect(await remindWaitingAccessApplications({ store: store as never, now: at("2026-11-26T00:05:00.000Z"), alert }))
      .toEqual({ waiting: 2, reminded: 2, emailed: 0 });
    expect(alert).toHaveBeenCalledTimes(2);
    expect([...store.markers].filter(id => id.startsWith(A)).map(id => id.split(".").pop()).sort()).toEqual(["3", "4"]);
  });

  it("stops after the tenth working day", async () => {
    const store = fakeStore([{ id: A, appliedAtIso: FRIDAY }]);
    const alert = vi.fn(async () => ({ sent: true }));
    expect(await remindWaitingAccessApplications({ store: store as never, now: at("2026-12-04T08:00:00.000Z"), alert }))
      .toEqual({ waiting: 1, reminded: 1, emailed: 0 });
    expect(await remindWaitingAccessApplications({ store: store as never, now: at("2026-12-07T08:00:00.000Z"), alert }))
      .toEqual({ waiting: 0, reminded: 0, emailed: 0 });
  });

  it("starts again from the first reminder when a company applies again", async () => {
    const store = fakeStore([{ id: A, appliedAtIso: "2026-11-24T10:00:00.000Z" }]);
    const alert = vi.fn(async () => ({ sent: true }));
    await remindWaitingAccessApplications({ store: store as never, now: at("2026-11-25T10:00:00.000Z"), alert });
    const again = fakeStore([{ id: A, appliedAtIso: "2026-11-25T11:00:00.000Z" }]);
    for (const marker of store.markers) again.markers.add(marker);
    expect(await remindWaitingAccessApplications({ store: again as never, now: at("2026-11-26T10:00:00.000Z"), alert }))
      .toEqual({ waiting: 1, reminded: 1, emailed: 0 });
    expect((alert.mock.calls[1] as unknown as [string, string])[1]).toContain("reminder 1 of at most 10");
  });

  it("reaches applications past the first page of 200", async () => {
    const rows = Array.from({ length: 205 }, (_, i) => ({ id: `app${String(i).padStart(4, "0")}`, appliedAtIso: FRIDAY }));
    const store = fakeStore(rows);
    const alert = vi.fn(async () => ({ sent: true }));
    expect(await remindWaitingAccessApplications({ store: store as never, now: at("2026-11-25T10:00:00.000Z"), alert }))
      .toEqual({ waiting: 205, reminded: 205, emailed: 0 });
    expect([...store.markers].some(id => id.startsWith("app0204."))).toBe(true);
  });

  it("keeps the reminder for the next pass when the alert is not delivered", async () => {
    const store = fakeStore([{ id: A, appliedAtIso: FRIDAY }]);
    const now = at("2026-11-25T10:00:00.000Z");
    const failed = vi.fn(async () => ({ sent: false }));
    expect(await remindWaitingAccessApplications({ store: store as never, now, alert: failed })).toEqual({ waiting: 1, reminded: 0, emailed: 0 });
    expect(store.markers.size).toBe(0);
    const thrown = vi.fn(async () => { throw new Error("slack down"); });
    expect(await remindWaitingAccessApplications({ store: store as never, now, alert: thrown })).toEqual({ waiting: 1, reminded: 0, emailed: 0 });
    const ok = vi.fn(async () => ({ sent: true }));
    expect(await remindWaitingAccessApplications({ store: store as never, now, alert: ok })).toEqual({ waiting: 1, reminded: 1, emailed: 0 });
    expect(ok).toHaveBeenCalledTimes(1);
  });

  // Outreach gap 1 (2026-11-27): the owner's email is a second channel; either one taking the reminder keeps its markers.
  it("emails every due application in one email, keeps the markers when Slack fails but the email was queued, and releases them when neither took them", async () => {
    const store = fakeStore([{ id: A, appliedAtIso: FRIDAY }, { id: C, appliedAtIso: FRIDAY }]);
    const now = at("2026-11-25T10:00:00.000Z");
    const failed = vi.fn(async () => ({ sent: false }));
    const lost = vi.fn(async () => "not_queued" as const);
    expect(await remindWaitingAccessApplications({ store: store as never, now, alert: failed, email: lost }))
      .toEqual({ waiting: 2, reminded: 0, emailed: 0 });
    expect(store.markers.size).toBe(0);
    const queued = vi.fn(async () => "queued" as const);
    expect(await remindWaitingAccessApplications({ store: store as never, now, alert: failed, email: queued }))
      .toEqual({ waiting: 2, reminded: 2, emailed: 2 });
    expect(queued).toHaveBeenCalledTimes(1);
    const [ids, lines] = queued.mock.calls[0] as unknown as [string[], string[]];
    expect(ids).toEqual([A, C]);
    const body = lines.join("\n");
    expect(body.match(/Approve: /g)).toHaveLength(2);
    expect(body.match(/Decline: /g)).toHaveLength(2);
    expect(body).toContain("2 deployment company applications are still waiting for you.");
    expect(store.markers.size).toBe(2);
  });
});
