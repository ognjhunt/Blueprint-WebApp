import { describe, expect, it } from "vitest";
import { inferGoal, inferWorkflow, type Goal } from "@/lib/checkModel";
import { jobCheck } from "@/lib/jobCheck";
import { jobKindFromWords } from "@/lib/jobDetailKinds";
import { parcelStarter, shelfStarter, JOB_EXAMPLES, MORE_TYPED_STARTERS, TYPED_IMPROVEMENTS, TYPED_STARTERS, fullerTypedExample, isUntouchedExample } from "@/lib/jobExamples";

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
    // A fuller text (what the home placeholder types where there is room) comes back as it is, never doubled.
    for (const sentence of TYPED_STARTERS) expect(fullerTypedExample(fullerTypedExample(sentence))).toBe(fullerTypedExample(sentence));
  });
});

// 2026-12-17: an untouched example, short or fuller, is still an example on /post (a link may replace it, no AI check).
describe("isUntouchedExample", () => {
  it("keeps unchanged paid examples out of qualification, including earlier shelf links", () => {
    const legacy = "Pick bagged shirts from shelves and put them in order totes.";
    for (const text of [legacy, legacy + " We want fewer picking mistakes when sizes look alike.",
        ...[shelfStarter, parcelStarter].flatMap(({ starter }) => [starter, fullerTypedExample(starter)])]) {
      expect(isUntouchedExample(text)).toBe(true);
      expect(isUntouchedExample(text + " 450 per shift.")).toBe(false);
    }
  });

  it("is true for each of the six examples' starter and fuller text, spaces around them aside", () => {
    for (const example of JOB_EXAMPLES) {
      expect(isUntouchedExample(example.starter)).toBe(true);
      expect(isUntouchedExample(fullerTypedExample(example.starter))).toBe(true);
      expect(isUntouchedExample(`  ${fullerTypedExample(example.starter)}\n`)).toBe(true);
    }
  });

  it("is false for the visitor's own words, one extra word included, and for the six typed-only sentences", () => {
    expect(isUntouchedExample(`${fullerTypedExample(JOB_EXAMPLES[0].starter)} Daily.`)).toBe(false);
    expect(isUntouchedExample(`${JOB_EXAMPLES[0].starter} Daily.`)).toBe(false);
    expect(isUntouchedExample("")).toBe(false);
    for (const sentence of Object.values(MORE_TYPED_STARTERS)) {
      expect(isUntouchedExample(sentence)).toBe(false);
      expect(isUntouchedExample(fullerTypedExample(sentence))).toBe(false);
    }
  });
});
