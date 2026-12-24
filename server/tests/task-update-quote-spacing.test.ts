// @vitest-environment node
import { describe, expect, it } from "vitest";
import { assessJob, updateFor } from "../../client/src/lib/jobAssessment";
import { WAITLIST_VERSION } from "../../client/src/lib/taskUpdates";
import { waitlistSchema } from "../utils/taskUpdateInput";

const facts = (steps: string[]) => ({ steps, constraints: [], exceptions: [], quantities: [], bottlenecks: [], future: [],
  secondary: [], retained: null });
const save = (task: string, steps: string[]) => waitlistSchema.safeParse(
  { email: "owner@plant.example", kind: "packing_kitting", source: "self", consent: WAITLIST_VERSION, task, requirements: facts(steps) });

/** The page's own path: the words are read, the check quotes them, and the signup sends both. */
function pageSignup(words: string, quote: (read: string) => string) {
  const selection = { priority: null, answer: "" };
  const read = assessJob(words, "packing_kitting", selection).reviewTask;
  const review = { kind: "packing_kitting", goal: "output", facts: facts([quote(read)]) } as never;
  const assessment = assessJob(words, "packing_kitting", selection, {}, undefined, undefined, review);
  return waitlistSchema.safeParse({ email: "owner@plant.example", consent: WAITLIST_VERSION,
    ...updateFor(assessment, "packing_kitting", "self") });
}

describe("a signup whose quotes cross a double space or a line break", () => {
  it.each([
    "Pick each box.  Then put it on the pallet.",
    "Pick each box. \nThen put it on the pallet.",
    "Pick each  box. Then put it on the pallet.",
    "Pick each box.\r\n\r\nThen\tput it on the pallet.",
  ])("is accepted from the page: %j", words => {
    expect(pageSignup(words, read => read).success).toBe(true);
  });

  it("is accepted from a page already open, and keeps the quote with single spaces", () => {
    const saved = save("Pick each box.  Then put it on the pallet.", ["Pick each box.  Then put it on the pallet.", "Pick each \nbox"]);
    expect(saved.success).toBe(true);
    expect(saved.data?.requirements?.steps).toEqual(["Pick each box. Then put it on the pallet.", "Pick each box"]);
  });

  it("still refuses a quote that is not in the saved words", () => {
    expect(save("Pick each box. Then put it on the pallet.", ["Then wrap the pallet"]).success).toBe(false);
    expect(save("Pick each box.", ["Pickeach box"]).success).toBe(false);
  });
});
