import { describe, expect, it } from "vitest";
import { SUCCESS_QUESTION_DEFAULT, successQuestionFor } from "@/lib/successQuestion";

// Design 2026-12-14, 6: what counts as done, worded for the job.
describe("successQuestionFor", () => {
  it("words the question for each of the six jobs, and asks any other job what counts as success", () => {
    expect(successQuestionFor("packing_kitting")).toBe("What needs to be finished before an order is ready to ship?");
    expect(successQuestionFor("laundry_folding")).toBe("How should each piece be folded and stacked?");
    expect(successQuestionFor("palletizing")).toBe("What should a finished pallet look like?");
    expect(successQuestionFor("food_portioning")).toBe("How much goes in each tray, and how close does it need to be?");
    expect(successQuestionFor("sorting")).toBe("What happens if an item goes into the wrong bin?");
    expect(successQuestionFor("machine_tending")).toBe("What does the worker do between removing one part and starting the next?");
    for (const kind of ["transport", "cleaning", "pick_and_place", "unloading", "other", null, undefined] as const)
      expect(successQuestionFor(kind)).toBe(SUCCESS_QUESTION_DEFAULT);
    expect(SUCCESS_QUESTION_DEFAULT).toBe("What counts as success?");
  });

  it("reads the kind from the job's own words when the job's kind is none of the six", () => {
    expect(successQuestionFor(null, "Fold towels from the dryer")).toBe("How should each piece be folded and stacked?");
    expect(successQuestionFor("other", "Pack each order into a mailer")).toBe("What needs to be finished before an order is ready to ship?");
    expect(successQuestionFor("palletizing", "Fold towels")).toBe("What should a finished pallet look like?");
    expect(successQuestionFor(null, "Wipe the tables")).toBe(SUCCESS_QUESTION_DEFAULT);
  });
});
