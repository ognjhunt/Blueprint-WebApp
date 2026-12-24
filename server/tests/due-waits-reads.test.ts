// @vitest-environment node
/**
 * The four sweeps over dated waits read what is due, not every open wait: each open one used to be read every five
 * minutes for its whole life. A finished row drops its date, and one written before rows did so (or by an older
 * process during a deploy) is cleared by the pass that meets it.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../client/src/lib/firebaseAdmin", async () => ({
  default: { firestore: { FieldValue: { serverTimestamp: () => "SERVER_TIMESTAMP", delete: () => undefined } } },
  dbAdmin: (await import("./helpers/fake-firestore")).sharedFakeFirestore,
}));
vi.mock("../logger", () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }));

import { sharedFakeFirestoreState as state } from "./helpers/fake-firestore";
import { remindWaitingApplications } from "../utils/siteApplicationReminders";
import { remindUnansweredQuestions } from "../utils/siteReplyReminders";
import { sweepPilotRequestWaits } from "../utils/pilotRequestWaits";
import { sweepSiteVisitWaits } from "../utils/siteVisit";

const NOW = Date.parse("2027-02-01T12:00:00.000Z");
const later = new Date(NOW + 86_400_000).toISOString();
const earlier = new Date(NOW - 86_400_000).toISOString();

const SWEEPS = [
  { name: "applications", collection: "siteApplicationWaits", dates: ["remindAtIso"], run: () => remindWaitingApplications(NOW) },
  { name: "questions", collection: "siteReplyWindows", dates: ["replyByIso"], run: () => remindUnansweredQuestions(NOW) },
  { name: "deployment requests", collection: "pilotRequestWaits", dates: ["remindAtIso", "endAtIso"], run: () => sweepPilotRequestWaits(NOW) },
  { name: "visits", collection: "siteVisitWaits", dates: ["remindAtIso", "followUpAtIso"], run: () => sweepSiteVisitWaits(NOW) },
];

beforeEach(() => { state.docs.clear(); state.reads = 0; });

describe.each(SWEEPS)("$name", ({ collection, dates, run }) => {
  const seed = (id: string, row: Record<string, unknown>) => state.docs.set(`${collection}/${id}`, row);

  it("reads nothing but the query itself when 1,000 open waits are not due", async () => {
    for (let index = 0; index < 1_000; index += 1) seed(`w${index}`, { state: "open", jobId: `job${index}`, companyId: "c",
      ...Object.fromEntries(dates.map(field => [field, later])) });
    await run();
    expect(state.reads).toBeLessThanOrEqual(dates.length);
  });

  it("clears the dates of a finished row written before rows cleared them, and reads it no more", async () => {
    for (let index = 0; index < 250; index += 1) seed(`old${index}`, { state: "closed", jobId: `job${index}`, companyId: "c",
      ...Object.fromEntries(dates.map(field => [field, earlier])) });
    await run();
    await run();
    for (const field of dates) expect(state.docs.get(`${collection}/old0`)![field]).toBeNull();
    expect([...state.docs.values()].every(row => dates.every(field => row[field] === null))).toBe(true);
    state.reads = 0;
    await run();
    expect(state.reads).toBeLessThanOrEqual(dates.length);
  });
});
