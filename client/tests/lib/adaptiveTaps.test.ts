import { describe, expect, it } from "vitest";
import { adaptiveTapSequence, fallbackTapKeys, slotAnswersOf, tapQuestionText, WARM_UP_KEY } from "../../src/lib/adaptiveTaps";
import { DECISION_JOB_FACT_KEYS, JOB_FACT_KEYS, JOB_FACT_WHY } from "../../src/lib/jobFacts";
import type { SiteJobBrief } from "../../src/lib/jobBrief";
import { describedJobQuestions } from "../../src/components/site/DescribedJob";

/**
 * The order a site's quick questions are asked in (owner, 2026-11-30: the quick questions adapt to the job): when the
 * site wants it first, then the brief's questions with a follow-up only after the choice that asks it, then the three
 * fixed decision questions; today's questions for the job's kind without a brief.
 */
const PALLET: SiteJobBrief = { version: "0123456789abcdef", reading: { kind: "palletizing", object: "cartons", others: [] }, questions: [
  { kind: "catalog", key: "maxLoadedWeightKg" },
  { kind: "custom", id: "facing_one_way", question: "Do the cartons have to face one way on the pallet?", choices: ["Yes, labels out", "No, any way"],
    why: "Facing one way needs a robot that can find the label.",
    followUp: { id: "label_sides", question: "How many sides carry a label?", choices: ["One side", "Two sides", "All sides"], on: [0],
      why: "More labelled sides give the robot more ways to place it." } },
  { kind: "catalog", key: "hours" },
] };
const slots = (questions: ReturnType<typeof adaptiveTapSequence>) => questions.map(question => question.slot);

describe("the quick questions with the job's brief", () => {
  it("asks when first, then the brief's questions in its order, then the three fixed questions last", () => {
    expect(slots(adaptiveTapSequence({ taskFamily: "Palletizing", brief: PALLET, answers: {} }))).toEqual(["timing", "maxLoadedWeightKg",
      "custom:facing_one_way", "hours", ...DECISION_JOB_FACT_KEYS]);
  });

  it("asks a follow-up straight after its question, only once the site tapped the choice that asks it", () => {
    const after = (answer: string) => slots(adaptiveTapSequence({ brief: PALLET, answers: { "custom:facing_one_way": answer } }));
    expect(after("0")).toEqual(["timing", "maxLoadedWeightKg", "custom:facing_one_way", "custom:label_sides", "hours", ...DECISION_JOB_FACT_KEYS]);
    for (const answer of ["1", "unsure"]) expect(after(answer)).not.toContain("custom:label_sides");
    const follow = adaptiveTapSequence({ brief: PALLET, answers: { "custom:facing_one_way": "0" } })[3];
    expect(follow).toMatchObject({ kind: "custom", id: "label_sides", followUpOf: "facing_one_way", choices: ["One side", "Two sides", "All sides"],
      why: "More labelled sides give the robot more ways to place it." });
  });

  it("asks when only once and the three only last, whatever the brief says, and at most five of its questions", () => {
    const brief: SiteJobBrief = { version: PALLET.version, questions: [{ kind: "catalog", key: "funding" }, { kind: "catalog", key: "timing" },
      { kind: "catalog", key: "weight" }, { kind: "catalog", key: "size" }, { kind: "catalog", key: "perHour" }, { kind: "catalog", key: "hours" },
      { kind: "catalog", key: "variation" }] };
    expect(slots(adaptiveTapSequence({ brief, answers: {} }))).toEqual(["timing", "weight", "size", "perHour", ...DECISION_JOB_FACT_KEYS]);
  });

  it("gives each question one line on why companies ask it: the catalog's fixed line, or the brief's own", () => {
    const questions = adaptiveTapSequence({ brief: PALLET, answers: {} });
    expect(questions[0].why).toBe(JOB_FACT_WHY.timing);
    expect(questions[2].why).toBe("Facing one way needs a robot that can find the label.");
    const without = adaptiveTapSequence({ brief: { ...PALLET, questions: [{ kind: "custom", id: "x_y", question: "Is it hot?", choices: ["Yes", "No"] }] },
      answers: {} });
    expect(without[1].why).toBeNull();
    for (const key of JOB_FACT_KEYS) {
      expect(JOB_FACT_WHY[key].length, key).toBeLessThanOrEqual(90);
      expect(JOB_FACT_WHY[key], key).not.toMatch(/\d|\$|price|cost|pilot/i);
    }
  });

  it("names the object the brief read from the description, as a video reading's object is named", () => {
    const weight = adaptiveTapSequence({ taskFamily: "Material handling", brief: { version: PALLET.version, questions: [{ kind: "catalog", key: "weight" }] },
      answers: {} })[1];
    expect(tapQuestionText(weight, PALLET.reading)).toBe("How heavy are the cartons?");
    expect(tapQuestionText(weight, null)).toBe("How heavy is the heaviest thing the robot handles?");
  });
});

describe("the quick questions without a brief", () => {
  it("are today's questions for the job's kind, exactly as before", () => {
    for (const family of ["Palletizing", "Cleaning", "Transport", "Other", undefined]) {
      expect(slots(adaptiveTapSequence({ taskFamily: family, brief: null, answers: {} })), String(family)).toEqual(describedJobQuestions(family));
      expect(fallbackTapKeys(family)).toEqual(describedJobQuestions(family));
    }
    expect(slots(adaptiveTapSequence({ taskFamily: "Palletizing", brief: { version: PALLET.version, questions: [] }, answers: {} })))
      .toEqual(describedJobQuestions("Palletizing"));
  });

  it("ask when first, while the brief is chosen or after it did not come in time, then today's others", () => {
    const today = describedJobQuestions("Cleaning");
    const warm = slots(adaptiveTapSequence({ taskFamily: "Cleaning", brief: null, answers: {}, warmUp: true }));
    expect(warm[0]).toBe(WARM_UP_KEY);
    expect([...warm].sort()).toEqual([...today].sort());
    expect(warm.slice(-3)).toEqual(today.filter(key => key !== "timing").slice(-3));
  });
});

describe("the answers by question", () => {
  it("reads the stored answers as the questions key them: a catalog code, or a brief question's choice index", () => {
    expect(slotAnswersOf({ hours: "one_shift", custom: { facing_one_way: 0, label_sides: "unsure" }, updatedAtIso: "" }))
      .toEqual({ hours: "one_shift", "custom:facing_one_way": "0", "custom:label_sides": "unsure" });
    expect(slotAnswersOf(null)).toEqual({});
  });
});
