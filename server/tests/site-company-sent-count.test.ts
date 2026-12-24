// @vitest-environment node
/**
 * "Sent to N companies since <date>" on the site's job page. The automatic send's rows are counted, not read one by one,
 * so the read costs the same for 50 companies and 500; any row the count cannot speak for (one sent by hand, one voided)
 * has the rows read as before, so the numbers are the same either way. Offline, against the fake Firestore.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { sharedFakeFirestoreState as state } from "./helpers/fake-firestore";

vi.mock("../../client/src/lib/firebaseAdmin", async () => {
  const { sharedFakeFirestore } = await import("./helpers/fake-firestore");
  return { default: { firestore: { FieldValue: {} } }, dbAdmin: sharedFakeFirestore, authAdmin: null, storageAdmin: null };
});
vi.mock("../logger", () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }));

const { loadSiteCompanyActivity } = await import("../utils/jobCompanies");

const ID = "req-sent";
const SENDS = "inboundRequests/*/companySends";
const at = (minute: number) => new Date(Date.UTC(2026, 11, 1, 10, minute)).toISOString();
const send = (id: string, data: Record<string, unknown>) => state.docs.set(`inboundRequests/${ID}/companySends/${id}`, data);
const auto = (count: number) => {
  for (let index = 0; index < count; index += 1) {
    const companyId = `c${String(index).padStart(4, "0")}`;
    send(`system-${companyId}`, { schemaVersion: 1, companyId, sentAtIso: at(5), sentBy: "system", sentByEmail: null });
  }
};
async function read(record: Record<string, unknown> = {}) {
  state.readLog = [];
  try {
    const activity = await loadSiteCompanyActivity(ID, { record, access: { listed: false } as never });
    return { activity, sendReads: state.readLog.filter(collection => collection === SENDS).length };
  } finally { state.readLog = undefined; }
}

beforeEach(() => { state.docs.clear(); });

describe("the companies a job was sent to, as the site reads them", () => {
  it("counts the automatic send without reading a row for each company", async () => {
    const reads: number[] = [];
    for (const count of [50, 500]) {
      state.docs.clear();
      auto(count);
      const { activity, sendReads } = await read();
      expect(activity.sent).toEqual({ count, firstAtIso: at(5) });
      expect(activity.entries).toEqual([]);
      reads.push(sendReads);
    }
    expect(reads[1]).toBe(reads[0]);
    expect(reads[1]).toBeLessThanOrEqual(5);
  });

  it("says nothing was sent for a job with no send row", async () => {
    const { activity, sendReads } = await read();
    expect(activity.sent).toBeNull();
    expect(sendReads).toBe(1);
  });

  it("reads the rows of a job with a company sent by hand, so the site still sees that send", async () => {
    auto(20);
    send("hand-1", { schemaVersion: 1, companyId: "hand", sentAtIso: at(1), sentBy: "uid-staff", sentByEmail: "staff@example.com" });
    const { activity } = await read({ company_aliases: { hand: "A" } });
    expect(activity.sent).toEqual({ count: 21, firstAtIso: at(1) });
    expect(activity.entries).toEqual([{ kind: "sent", alias: "Company A", atIso: at(1) }]);
  });

  it("counts a company sent twice once, and leaves a voided send out", async () => {
    auto(20);
    send("system-c0000", { schemaVersion: 1, companyId: "c0000", sentAtIso: at(0), sentBy: "system", voidedAtIso: at(9) });
    expect((await read()).activity.sent).toEqual({ count: 19, firstAtIso: at(5) });
  });

  it("counts an older job's rows that carry no send marker on its record", async () => {
    for (let index = 0; index < 8; index += 1) send(`old-${index}`, { companyId: `o${index}`, sentAtIso: at(index + 2), sentBy: "uid-staff" });
    expect((await read()).activity.sent).toEqual({ count: 8, firstAtIso: at(2) });
  });
});
