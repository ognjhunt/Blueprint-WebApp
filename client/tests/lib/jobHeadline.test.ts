import { describe, expect, it } from "vitest";
import { jobHeadline, matchPromise } from "../../src/lib/taskUpdates";
import type { JobAdvice } from "../../src/lib/jobAdvice";

describe("the answer for this job", () => {
  const job: JobAdvice = { question: null, focus: "packing orders", scope: "packing at peak speed" };
  it("separates a technical verdict from finding a local provider", () => {
    expect(jobHeadline(job)).toBeUndefined();
    expect(jobHeadline({ ...job, verdict: "likely" })).toBe("Yes, packing at peak speed looks feasible.");
    expect(jobHeadline({ ...job, verdict: "not_yet" })).toBe("Not yet for packing at peak speed.");
    expect(jobHeadline({ ...job, verdict: "partial", scope: "loading boxes" })).toBe("Partly. Loading boxes looks feasible.");
    expect(jobHeadline({ ...job, verdict: "longer_term" })).toContain("packing at peak speed");
    expect(jobHeadline({ ...job, verdict: "unclear" })).toContain("more detail about packing at peak speed");
    expect(jobHeadline({ ...job, verdict: "likely" }, true)).toContain("Not at that pace");
  });
  it("connects the stated goal to the capability the alert requires", () => {
    expect(matchPromise("pack mixed orders", "California", "avoid hiring a third packer"))
      .toBe("Want to avoid hiring a third packer? We’ll email you when we find a team serving California that can pack mixed orders.");
    expect(matchPromise(false, undefined, "avoid hiring a third packer")).not.toContain("third packer");
  });
});

it("renders one demonstration alert for a reviewed job and keeps the generic fallback", () => {
  const clause = "show how to pack mixed orders with two people including the handoff to the tape machine";
  expect(matchPromise("pack mixed orders", "California", "avoid hiring a third packer", clause))
    .toBe(`We’ll email you when a team serving California can ${clause}.`);
  expect(matchPromise("pack mixed orders", undefined, undefined, clause)).toBe(`We’ll email you when a team can ${clause}.`);
  expect(matchPromise(false, "California", undefined, clause)).toBe(matchPromise(false, "California"));
});
