import { describe, expect, it } from "vitest";
import { inferGoal, inferWorkflow, type Goal } from "@/lib/checkModel";
import { jobCheck } from "@/lib/jobCheck";
import { jobKindFromWords } from "@/lib/jobDetailKinds";
import { JOB_EXAMPLES, MORE_TYPED_STARTERS, TYPED_IMPROVEMENTS, TYPED_STARTERS, fullerTypedExample } from "@/lib/jobExamples";

// Owner, 2026-12-17: Tab in the home box takes the example and adds what the site wants to improve. Each added sentence
// reads as one goal, and the job's kind is read from the fuller text exactly as from the sentence alone, so /post shows the
// same kind, hints and example numbers either way. If one fails, reword the sentence; do not change the readers.
const GOALS: Record<keyof typeof TYPED_IMPROVEMENTS, Goal> = {
  "pack": "output", "pharmacy": "quality", "fold": "staffing", "machine-tending": "nights", "palletize": "cost",
  "hospital-carts": "staffing", "portion": "quality", "grocery-restock": "nights", "totes": "cost", "hotel-rooms": "staffing",
  "sort": "quality", "trailer-loading": "output",
};
const SENTENCES: Record<string, string> = { ...Object.fromEntries(JOB_EXAMPLES.map(example => [example.key, example.starter])), ...MORE_TYPED_STARTERS };

describe("what each typed example's site wants to improve", () => {
  it("has one for each of the twelve typed sentences, keyed like them, with no figures", () => {
    expect(Object.keys(TYPED_IMPROVEMENTS).sort()).toEqual(Object.keys(SENTENCES).sort());
    expect(TYPED_STARTERS).toHaveLength(12);
    for (const sentence of Object.values(TYPED_IMPROVEMENTS)) expect(sentence).not.toMatch(/\d|\$/);
  });

  it.each(Object.entries(GOALS))("%s reads as %s, and the kind is the sentence's own", (key, goal) => {
    const sentence = SENTENCES[key];
    const fuller = fullerTypedExample(sentence);
    expect(fuller).toBe(`${sentence} ${TYPED_IMPROVEMENTS[key as keyof typeof TYPED_IMPROVEMENTS]}`);
    expect(inferGoal(fuller)).toBe(goal);
    expect(jobCheck(fuller).goal).toBe(goal);
    expect(inferWorkflow(fuller)).toBe(inferWorkflow(sentence));
    expect(jobKindFromWords(fuller)).toBe(jobKindFromWords(sentence));
    // The added sentence says what the site wants, never what a robot must not do: the check reads no new restriction.
    expect(jobCheck(fuller).restrictions).toEqual(jobCheck(sentence).restrictions);
  });

  it("gives any other words back as they are", () => {
    expect(fullerTypedExample("Sort returned parcels")).toBe("Sort returned parcels");
  });
});
