import { describe, expect, it } from "vitest";
import {
  BRIEF_TAPS_MAX, FIT_FACT_GROUPS, TAPS_MAX, companyApplied, fitQuestionKeys, jobPageQuestions, postingBriefTapQuestions, postingTapKeys, slotAnswersOf,
  tapQuestionText, tapSaveBody,
} from "../../src/lib/adaptiveTaps";
import { AFTER_APPLICATION_JOB_FACT_KEYS, DECISION_JOB_FACT_KEYS, JOB_FACT_KEYS, JOB_FACT_WHY } from "../../src/lib/jobFacts";
import { PILOT_FIT_FACTS } from "../../src/lib/pilotOffers";
import type { SiteJobBrief } from "../../src/lib/jobBrief";

/**
 * Which quick questions are asked, where and in what order (owner, 2026-12-02: "remove friction"): at most three taps
 * after posting, only the facts offer matching reads that are still unknown, weight, rate, hours and size in that order;
 * on the job page, optional, the same first, then when and the three decision questions once a company applied, then the
 * brief's own questions or the kind's others.
 */
const PALLET: SiteJobBrief = { version: "0123456789abcdef", reading: { kind: "palletizing", object: "cartons", others: [] }, questions: [
  { kind: "catalog", key: "maxLoadedWeightKg" },
  { kind: "custom", id: "facing_one_way", question: "Do the cartons have to face one way on the pallet?", choices: ["Yes, labels out", "No, any way"],
    why: "Facing one way needs a robot that can find the label.",
    followUp: { id: "label_sides", question: "How many sides carry a label?", choices: ["One side", "Two sides", "All sides"], on: [0],
      why: "More labelled sides give the robot more ways to place it." } },
  { kind: "catalog", key: "hours" },
  { kind: "catalog", key: "timing" },
] };
const slots = (questions: ReturnType<typeof jobPageQuestions>) => questions.map(question => question.slot);
const NEVER_IN_TAPS = [...AFTER_APPLICATION_JOB_FACT_KEYS, "palletPattern", "pickupHandoff", "variation", "route"];

describe("the taps after posting", () => {
  it("ask only facts offer matching reads, at most three, in the order weight, rate, hours, size", () => {
    expect(FIT_FACT_GROUPS.map(group => group.fact)).toEqual(["weight", "rate", "hours", "size"]);
    for (const group of FIT_FACT_GROUPS) expect(PILOT_FIT_FACTS).toContain(group.fact);
    expect(TAPS_MAX).toBe(3);
    // The general questions: all four facts; the three most decisive asked.
    expect(postingTapKeys({ answers: {} })).toEqual(["weight", "perHour", "hours"]);
    expect(postingTapKeys({ taskFamily: "Palletizing", answers: {} })).toEqual(["maxLoadedWeightKg", "peakPerMinute", "hours"]);
    expect(postingTapKeys({ taskFamily: "Machine tending", answers: {} })).toEqual(["weight", "hours"]);
    expect(postingTapKeys({ taskFamily: "Cleaning", answers: {} })).toEqual(["perHour", "hours"]);
    for (const family of ["Palletizing", "Depalletizing", "Material handling", "Case packing", "Packaging", "Machine tending",
      "Quality inspection", "Cleaning", "Transport", "Other", undefined]) {
      const keys = postingTapKeys({ taskFamily: family, answers: {} });
      expect(keys.length, String(family)).toBeGreaterThan(0);
      expect(keys.length, String(family)).toBeLessThanOrEqual(TAPS_MAX);
      for (const key of NEVER_IN_TAPS) expect(keys, String(family)).not.toContain(key);
    }
  });

  it("leave out a fact already known, in either of its ways, and ask the next one in its place", () => {
    // A heaviest item read from the description answers the weight: the size comes in as the third.
    expect(postingTapKeys({ answers: { maxLoadedWeightKg: "30lb" } })).toEqual(["perHour", "hours", "size"]);
    expect(postingTapKeys({ taskFamily: "Palletizing", answers: { maxLoadedWeightKg: "30lb", perHour: "over_300" } })).toEqual(["hours"]);
    expect(postingTapKeys({ answers: { weight: "unsure", perHour: "60_300", hours: "one_shift", size: "under_30cm" } })).toEqual([]);
  });

  it("follow the brief's kind and its catalog questions, never its own questions", () => {
    expect(postingTapKeys({ taskFamily: "Material handling", brief: PALLET, answers: {} })).toEqual(["maxLoadedWeightKg", "peakPerMinute", "hours"]);
    // The brief asks the weight as a range and the size for a job whose kind does not: the brief's ways are asked.
    const brief: SiteJobBrief = { ...PALLET, questions: [{ kind: "catalog", key: "weight" }, { kind: "catalog", key: "size" }] };
    expect(fitQuestionKeys({ taskFamily: "Palletizing", brief, answers: {} })).toEqual(["weight", "peakPerMinute", "hours", "size"]);
    // A fact the site answered is asked in the way it answered it (so "Change" shows that answer).
    expect(fitQuestionKeys({ answers: { maxLoadedWeightKg: "30lb", peakPerMinute: "12" } })).toEqual(["maxLoadedWeightKg", "peakPerMinute", "hours", "size"]);
  });
});

describe("the job page's quick questions", () => {
  it("ask the fit questions first, then the brief's own (a follow-up after its choice), and no when or decision question before an application", () => {
    expect(slots(jobPageQuestions({ taskFamily: "Palletizing", brief: PALLET, answers: {}, applied: false })))
      .toEqual(["maxLoadedWeightKg", "peakPerMinute", "hours", "custom:facing_one_way"]);
    expect(slots(jobPageQuestions({ brief: PALLET, answers: { "custom:facing_one_way": "0" }, applied: false })))
      .toEqual(["maxLoadedWeightKg", "peakPerMinute", "hours", "custom:facing_one_way", "custom:label_sides"]);
    for (const answer of ["1", "unsure"])
      expect(slots(jobPageQuestions({ brief: PALLET, answers: { "custom:facing_one_way": answer }, applied: false }))).not.toContain("custom:label_sides");
    const follow = jobPageQuestions({ brief: PALLET, answers: { "custom:facing_one_way": "0" }, applied: false })[4];
    expect(follow).toMatchObject({ kind: "custom", id: "label_sides", followUpOf: "facing_one_way", why: "More labelled sides give the robot more ways to place it." });
  });

  it("ask when and the three decision questions once a company has applied, after the fit questions", () => {
    expect(slots(jobPageQuestions({ taskFamily: "Palletizing", brief: PALLET, answers: {}, applied: true })))
      .toEqual(["maxLoadedWeightKg", "peakPerMinute", "hours", "timing", ...DECISION_JOB_FACT_KEYS, "custom:facing_one_way"]);
  });

  it("without a brief, ask the kind's other questions after the fit ones", () => {
    expect(slots(jobPageQuestions({ taskFamily: "Palletizing", brief: null, answers: {}, applied: false })))
      .toEqual(["maxLoadedWeightKg", "peakPerMinute", "hours", "palletPattern"]);
    expect(slots(jobPageQuestions({ taskFamily: "Machine tending", brief: null, answers: {}, applied: false })))
      .toEqual(["weight", "hours", "machineAccess", "machineCycleSeconds"]);
    expect(slots(jobPageQuestions({ taskFamily: "Machine tending", brief: null, answers: {}, applied: true })))
      .toEqual(["weight", "hours", "timing", ...DECISION_JOB_FACT_KEYS, "machineAccess", "machineCycleSeconds"]);
    // A fact answered in its other way is not asked again in the first.
    expect(slots(jobPageQuestions({ brief: null, answers: { maxLoadedWeightKg: "30lb" }, applied: false })))
      .toEqual(["maxLoadedWeightKg", "perHour", "hours", "size"]);
  });

  it("gives each question one line on why companies ask it, and names the object the brief read", () => {
    const questions = jobPageQuestions({ brief: PALLET, answers: {}, applied: false });
    expect(questions[0].why).toBe(JOB_FACT_WHY.maxLoadedWeightKg);
    expect(questions[3].why).toBe("Facing one way needs a robot that can find the label.");
    for (const key of JOB_FACT_KEYS) {
      expect(JOB_FACT_WHY[key].length, key).toBeLessThanOrEqual(90);
      expect(JOB_FACT_WHY[key], key).not.toMatch(/\d|\$|price|cost|pilot/i);
    }
    const weight = jobPageQuestions({ taskFamily: "Packaging", brief: null, answers: {}, applied: false })
      .find(question => question.slot === "weight")!;
    expect(tapQuestionText(weight, PALLET.reading)).toBe("How heavy are the cartons?");
    expect(tapQuestionText(weight, null)).toBe("How heavy is the heaviest thing the robot handles?");
  });
});

describe("a company has applied", () => {
  const entry = (state: string) => ({ kind: "answered", alias: "Company A", atIso: "2026-12-02T10:00:00.000Z", state });
  it("once an answer under Applicants may be accepted: an application, or a company that sent its offer", () => {
    expect(companyApplied({ interested: true, entries: [entry("interested")] })).toBe(true);
    expect(companyApplied({ interested: false, entries: [entry("declined"), entry("needs_something")] })).toBe(false);
    expect(companyApplied({ interested: false, entries: [{ kind: "sent", alias: "Company A", atIso: "2026-12-02T10:00:00.000Z" }] })).toBe(false);
    expect(companyApplied(undefined)).toBe(false);
  });
});

describe("the answers by question", () => {
  it("reads the stored answers as the questions key them: a catalog code, or a brief question's choice index", () => {
    expect(slotAnswersOf({ hours: "one_shift", custom: { facing_one_way: 0, label_sides: "unsure" }, updatedAtIso: "" }))
      .toEqual({ hours: "one_shift", "custom:facing_one_way": "0", "custom:label_sides": "unsure" });
    expect(slotAnswersOf(null)).toEqual({});
  });
});

/** A brief for moving things between floors: its own questions and the catalog's route rows, a fit fact among them. */
const TRANSPORT: SiteJobBrief = { version: "fedcba9876543210", reading: { kind: "transport", object: "carts", others: [] }, questions: [
  { kind: "catalog", key: "maxLoadedWeightKg" },
  { kind: "custom", id: "lifts_doors", question: "Does the route use a lift or go through doors?", choices: ["A lift", "Doors", "Both", "Neither"],
    why: "A robot has to call a lift and open doors itself.",
    followUp: { id: "lift_size", question: "How big is the lift?", choices: ["Small", "Large"], on: [0, 2] } },
  { kind: "catalog", key: "route" },
  { kind: "catalog", key: "routeObstacles" },
  { kind: "custom", id: "people_on_way", question: "Are there people on the way?", choices: ["Often", "Rarely"] },
] };

describe("the brief's own questions in the taps after posting (owner, 2026-12-07)", () => {
  const asked = (answers = {}, keys = postingTapKeys({ taskFamily: "Transport", brief: TRANSPORT, answers })) =>
    postingBriefTapQuestions(TRANSPORT, answers, keys);

  it("returns at most two, in the brief's own order, skipping the fit fact the fact taps own", () => {
    expect(BRIEF_TAPS_MAX).toBe(2);
    const questions = asked();
    expect(questions.map(question => question.slot)).toEqual(["custom:lifts_doors", "route"]);
    expect(questions[0]).toMatchObject({ kind: "custom", question: "Does the route use a lift or go through doors?",
      choices: ["A lift", "Doors", "Both", "Neither"], why: "A robot has to call a lift and open doors itself.", followUpOf: null });
    expect(questions[1]).toMatchObject({ kind: "catalog", key: "route", why: JOB_FACT_WHY.route });
  });

  it("takes the catalog route rows the fact taps do not ask, and the next ones when one is answered", () => {
    expect(asked({ "custom:lifts_doors": "0" }).map(question => question.slot)).toEqual(["route", "routeObstacles"]);
    expect(asked({ "custom:lifts_doors": "unsure", route: "stairs" }).map(question => question.slot)).toEqual(["routeObstacles", "custom:people_on_way"]);
  });

  it("skips what is answered or read from the description (both are in the answers), and a fact tap's own key", () => {
    expect(asked({ route: "x", routeObstacles: "y", "custom:lifts_doors": "1" }).map(question => question.slot)).toEqual(["custom:people_on_way"]);
    expect(postingBriefTapQuestions(TRANSPORT, {}, ["route"]).map(question => question.slot)).toEqual(["custom:lifts_doors", "routeObstacles"]);
    // A fit fact (weight) is never one of them, answered or not; nor when or a decision question.
    const brief: SiteJobBrief = { version: "0123456789abcdef", questions: [{ kind: "catalog", key: "hours" }, { kind: "catalog", key: "timing" },
      { kind: "catalog", key: "funding" }, { kind: "catalog", key: "peopleOnJob" }] };
    expect(postingBriefTapQuestions(brief, {})).toEqual([]);
  });

  it("holds no follow-up, even once the choice that asks it is tapped; the job page keeps it", () => {
    const tapped = { "custom:lifts_doors": "0" };
    expect(asked(tapped).map(question => question.slot)).not.toContain("custom:lift_size");
    expect(postingBriefTapQuestions(TRANSPORT, tapped, []).every(question => question.kind === "catalog" || question.followUpOf === null)).toBe(true);
    const page = jobPageQuestions({ taskFamily: "Transport", brief: TRANSPORT, answers: tapped, applied: false }).map(question => question.slot);
    expect(page).toContain("custom:lift_size");
    expect(page.indexOf("custom:lift_size")).toBe(page.indexOf("custom:lifts_doors") + 1);
  });

  it("is empty with no brief or none of its own to ask, and asks the same questions the job page asks (a shared builder)", () => {
    expect(postingBriefTapQuestions(null, {}, [])).toEqual([]);
    expect(postingBriefTapQuestions({ version: "0123456789abcdef", questions: [] }, {}, [])).toEqual([]);
    const page = jobPageQuestions({ taskFamily: "Transport", brief: TRANSPORT, answers: {}, applied: false });
    for (const question of asked()) expect(page).toContainEqual(question);
  });

  it("saves with one body for the taps and the job page: a catalog key and code, or a brief row's id, the index and the version", () => {
    expect(tapSaveBody("route", "stairs")).toEqual({ key: "route", code: "stairs" });
    expect(tapSaveBody("custom:lifts_doors", "2", "fedcba9876543210")).toEqual({ custom: "lifts_doors", code: 2, version: "fedcba9876543210" });
    expect(tapSaveBody("custom:lifts_doors", "unsure", "fedcba9876543210")).toEqual({ custom: "lifts_doors", code: "unsure", version: "fedcba9876543210" });
  });
});
