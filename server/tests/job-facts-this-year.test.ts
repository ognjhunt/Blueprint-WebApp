// @vitest-environment node
/** "This year" means the year it was said: once that year has passed it is no answer, and the site is asked again. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { sharedFakeFirestoreState as state } from "./helpers/fake-firestore";
import { validatedFactsOf } from "../../client/src/lib/jobValidated";
import { mergeDescriptionReads } from "../../client/src/lib/descriptionFacts";

vi.mock("../../client/src/lib/firebaseAdmin", async () => ({
  dbAdmin: (await import("./helpers/fake-firestore")).sharedFakeFirestore, default: { firestore: { FieldValue: {} } },
}));
const { readJobFacts, saveJobFactTap } = await import("../utils/jobFacts");

const DEC = "2026-12-22T12:00:00.000Z";
const stillDec = new Date("2026-12-31T12:00:00Z"), january = new Date("2027-01-02T12:00:00Z");
const record = (facts: Record<string, unknown>, createdAt = DEC) => ({ createdAt, job_facts: facts });
const answered = { timing: "this_year", hours: "one_shift", updatedAtIso: DEC };

describe("the timing answer \"this year\"", () => {
  beforeEach(() => state.docs.clear());

  it("reads as given within its year and as no answer after it", () => {
    expect(readJobFacts(record(answered), stillDec)?.timing).toBe("this_year");
    const later = readJobFacts(record(answered), january);
    expect(later?.timing).toBeUndefined();
    expect(later?.hours).toBe("one_shift");
    expect(validatedFactsOf({ facts: later, taskFamily: "Other", emailVerified: true, video: false }).wanted).toBeUndefined();
  });

  it("takes the year from the posting date when a later change moved the save time", () => {
    const moved = { ...answered, updatedAtIso: "2027-01-05T00:00:00.000Z" };
    expect(readJobFacts(record(moved), new Date("2027-01-06T00:00:00Z"))?.timing).toBeUndefined();
  });

  it("keeps the other answers", () => {
    expect(readJobFacts(record({ timing: "3_months", updatedAtIso: DEC }), january)?.timing).toBe("3_months");
  });

  it("stores the year it was tapped, which a later tap on another question keeps", async () => {
    state.docs.set("inboundRequests/job", { createdAt: "2026-10-01T00:00:00.000Z" });
    await saveJobFactTap("job", { key: "timing", code: "this_year" }, new Date("2027-01-03T00:00:00Z"));
    await saveJobFactTap("job", { key: "hours", code: "one_shift" }, new Date("2027-02-03T00:00:00Z"));
    const stored = state.docs.get("inboundRequests/job") as Record<string, any>;
    expect(stored.job_facts.timingYear).toBe(2027);
    expect(readJobFacts(stored, new Date("2027-06-01T00:00:00Z"))?.timing).toBe("this_year");
    expect(readJobFacts(stored, new Date("2028-01-02T00:00:00Z"))?.timing).toBeUndefined();
  });

  it("pins an old answer's year when another question is tapped, within that year", async () => {
    state.docs.set("inboundRequests/job", record(answered));
    await saveJobFactTap("job", { key: "perHour", code: "unsure" }, stillDec);
    expect((state.docs.get("inboundRequests/job") as any).job_facts.timingYear).toBe(2026);
  });

  it("does not read the same words of the description as a new year's answer", () => {
    const words = "by the end of the year";
    const read = [{ key: "timing" as const, code: "this_year", quote: words }, { key: "hours" as const, code: "one_shift", quote: "one shift" }];
    const stored = { timing: "this_year", fromDescription: { timing: words }, updatedAtIso: DEC };
    const merged = mergeDescriptionReads(stored, read, `We want it ${words}, one shift.`, "2027-02-01T00:00:00.000Z");
    expect(merged?.timingYear).toBe(2026);
    expect(readJobFacts(record(merged as never), january)?.timing).toBeUndefined();
  });

  it("takes the posting's year for words first read after the year has turned", () => {
    const words = "by the end of the year";
    const read = [{ key: "timing" as const, code: "this_year", quote: words }];
    const merged = mergeDescriptionReads(null, read, `We want it ${words}.`, january.toISOString(), Date.parse(DEC));
    expect(merged?.timingYear).toBe(2026);
    expect(readJobFacts(record(merged as never), january)?.timing).toBeUndefined();
    expect(mergeDescriptionReads(null, read, `We want it ${words}.`, january.toISOString(), january.getTime())?.timingYear).toBe(2027);
  });
});
