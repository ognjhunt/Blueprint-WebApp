// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sharedFakeFirestore as store, sharedFakeFirestoreState as state } from "./helpers/fake-firestore";
import { SHIFT_RETENTION_DUE, scheduleShiftRetention, shiftRetentionOnClose, sweepShiftRetention } from "../utils/deploymentShiftRetention";

vi.mock("../../client/src/lib/firebaseAdmin", async () => {
  const { sharedFakeFirestore, FAKE_FIELD_DELETE } = await import("./helpers/fake-firestore");
  return { dbAdmin: sharedFakeFirestore, default: { firestore: { FieldValue: { delete: () => FAKE_FIELD_DELETE } } } };
});
vi.mock("../logger", () => ({ logger: { warn: vi.fn(), info: vi.fn() } }));

const now = Date.parse("2028-01-01T00:00:00.000Z"), day = 86_400_000;
const job = "inboundRequests/test", intro = job + "/introductions/";
const retained = { deploymentShiftRevision: 9, outcomes: [{ state: "stopped" }], finalTerms: { versions: [] }, alias: "A" };
const report = (expires: number) => ({ ...retained, deploymentShifts: [{ revision: 9 }],
  deploymentShiftPermissions: { termsVersion: 1 }, deploymentShiftsExpireAtIso: new Date(expires).toISOString() });

beforeEach(() => {
  state.docs.clear();
  state.docs.set(job, { [SHIFT_RETENTION_DUE]: now, contact: { encrypted: true } });
});
afterEach(() => { vi.restoreAllMocks(); });

describe("optional shift retention", () => {
  it("keeps the earliest due time and clears just the three expired fields, without touching other introductions", async () => {
    const schedule = (expires: number) => store.runTransaction(async tx => {
      const current = (await tx.get(store.doc(job))).data()!;
      scheduleShiftRetention(tx as never, "test", current, expires);
    });
    state.docs.set(job, { contact: { encrypted: true } });
    await schedule(now + day);
    await schedule(now);
    await schedule(now + day);
    expect(state.docs.get(job)?.[SHIFT_RETENTION_DUE]).toBe(now);
    state.docs.set(intro + "a", report(now));
    state.docs.set(intro + "b", report(now + day));
    state.docs.set(intro + "c", { unrelated: true });
    expect(await sweepShiftRetention(now - 1)).toBe(0);
    expect(await sweepShiftRetention(now)).toBe(1);
    expect(state.docs.get(intro + "a")).toEqual(retained);
    expect(state.docs.get(intro + "b")).toEqual(report(now + day));
    expect(state.docs.get(intro + "c")).toEqual({ unrelated: true });
    expect(state.docs.get(job)).toEqual({ [SHIFT_RETENTION_DUE]: now + day, contact: { encrypted: true } });
    expect(await sweepShiftRetention(now + day)).toBe(1);
    expect(state.docs.get(job)).toEqual({ contact: { encrypted: true } });
    expect(await sweepShiftRetention(now + day)).toBe(0);
    expect(shiftRetentionOnClose(state.docs.get(job))).toEqual({});
  });

  it("uses the earlier closure deadline and never removes a renewed report because the old deadline came due", async () => {
    const closed = new Date(now - 360 * day).toISOString();
    state.docs.set(job, { [SHIFT_RETENTION_DUE]: 0, website_run_closures: { a: { closed_at_iso: closed } } });
    state.docs.set(intro + "a", report(now + 100 * day));
    expect(await sweepShiftRetention(now)).toBe(0);
    expect(state.docs.get(job)?.[SHIFT_RETENTION_DUE]).toBe(now + 5 * day);
    expect(await sweepShiftRetention(now + 5 * day)).toBe(1);
    expect(state.docs.get(intro + "a")).toEqual(retained);
  });

  it("rechecks the current job under the transaction, observes a legal hold, then removes withdrawn reports on release", async () => {
    const run = store.runTransaction;
    vi.spyOn(store, "runTransaction").mockImplementationOnce(work => {
      state.docs.set(job, { [SHIFT_RETENTION_DUE]: 0, capture_withdrawal: { legalHold: true } });
      return run(work);
    });
    state.docs.set(intro + "a", report(now + 100 * day));
    expect(await sweepShiftRetention(now)).toBe(0);
    expect(state.docs.get(intro + "a")).toEqual(report(now + 100 * day));
    expect(state.docs.get(job)?.[SHIFT_RETENTION_DUE]).toBeGreaterThan(now);
    await store.doc(job).update({ capture_withdrawal: { legalHold: false } });
    expect(await sweepShiftRetention(now + day)).toBe(1);
    expect(state.docs.get(intro + "a")).toEqual(retained);
  });

  it("bounds work per job and continues past a full page without rereading removed records", async () => {
    for (let i = 0; i < 9; i++) state.docs.set(intro + i, report(now));
    expect(await sweepShiftRetention(now)).toBe(8);
    expect(await sweepShiftRetention(now)).toBe(1);
    expect(state.docs.get(job)).not.toHaveProperty(SHIFT_RETENTION_DUE);
  });
});
