import { describe, expect, it } from "vitest";
import {
  BRIEF_TAPS_MAX, FIT_FACT_GROUPS, TAPS_MAX, fitQuestionKeys, jobPageQuestions, postingBriefTapQuestions, postingBusinessTapKeys, postingTapKeys, slotAnswersOf,
  tapQuestionText, tapSaveBody,
} from "../../src/lib/adaptiveTaps";
import { BUSINESS_JOB_FACT_KEYS, JOB_FACT_KEYS, JOB_FACT_WHY, isBusinessJobFactKey } from "../../src/lib/jobFacts";
import { PILOT_FIT_FACTS } from "../../src/lib/pilotOffers";
import type { SiteJobBrief } from "../../src/lib/jobBrief";

/**
 * Which quick questions are asked, where and in what order (owner, 2026-12-02: "remove friction"): at most three taps
 * after posting, only the facts offer matching reads that are still unknown, weight, rate, hours and size in that order;
 * then the four business questions still unanswered, then the brief's own; on the job page, optional, the same first,
 * then the four business questions whether or not a company applied, then the brief's own questions or the kind's others.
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
const NEVER_IN_TAPS = [...BUSINESS_JOB_FACT_KEYS, "palletPattern", "pickupHandoff", "variation", "route"];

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
  it("ask the fit questions first, then the five business questions, then the brief's own (a follow-up after its choice)", () => {
    expect(slots(jobPageQuestions({ taskFamily: "Palletizing", brief: PALLET, answers: {} })))
      .toEqual(["maxLoadedWeightKg", "peakPerMinute", "hours", ...BUSINESS_JOB_FACT_KEYS, "elsewhere", "custom:facing_one_way"]);
    expect(slots(jobPageQuestions({ brief: PALLET, answers: { "custom:facing_one_way": "0" } })))
      .toEqual(["maxLoadedWeightKg", "peakPerMinute", "hours", ...BUSINESS_JOB_FACT_KEYS, "elsewhere", "custom:facing_one_way", "custom:label_sides"]);
    for (const answer of ["1", "unsure"])
      expect(slots(jobPageQuestions({ brief: PALLET, answers: { "custom:facing_one_way": answer } }))).not.toContain("custom:label_sides");
    const follow = jobPageQuestions({ brief: PALLET, answers: { "custom:facing_one_way": "0" } })[11];
    expect(follow).toMatchObject({ kind: "custom", id: "label_sides", followUpOf: "facing_one_way", why: "More labelled sides give the robot more ways to place it." });
  });

  it("ask when, approved, the site's part in the decision, people on a job and the site's rough budget always, once each, in that order after the fit questions", () => {
    expect([...BUSINESS_JOB_FACT_KEYS]).toEqual(["timing", "funding", "deciderRole", "peopleOnJob", "hoursPerWeek", "budget"]);
    // Timing is in the kind's own list and in the brief's catalog rows: still asked once, and only in this place.
    for (const family of ["Palletizing", "Machine tending", "Transport", "Cleaning", undefined]) {
      for (const brief of [null, PALLET]) {
        const all = slots(jobPageQuestions({ taskFamily: family, brief, answers: {} }));
        // Where else the job is done (design 2026-12-14) straight after them.
        expect(all.filter(slot => isBusinessJobFactKey(slot as never)), String(family)).toEqual([...BUSINESS_JOB_FACT_KEYS, "elsewhere"]);
        const first = all.indexOf("timing");
        expect(all.slice(first, first + BUSINESS_JOB_FACT_KEYS.length)).toEqual([...BUSINESS_JOB_FACT_KEYS]);
        expect(new Set(all).size).toBe(all.length);
      }
    }
  });

  it("leave out when once the job has a start date (it answers it), and still ask the other four", () => {
    const withDate = BUSINESS_JOB_FACT_KEYS.filter(key => key !== "timing");
    for (const brief of [null, PALLET]) {
      const all = slots(jobPageQuestions({ taskFamily: "Palletizing", brief, answers: {}, startDate: true }));
      expect(all.filter(slot => isBusinessJobFactKey(slot as never))).toEqual([...withDate, "elsewhere"]);
      expect(all).not.toContain("timing");
    }
    // Without a start date it is asked as before.
    expect(slots(jobPageQuestions({ taskFamily: "Palletizing", brief: null, answers: {}, startDate: false }))).toContain("timing");
  });

  it("without a brief, ask the kind's other questions after the fit ones", () => {
    expect(slots(jobPageQuestions({ taskFamily: "Palletizing", brief: null, answers: {} })))
      .toEqual(["maxLoadedWeightKg", "peakPerMinute", "hours", ...BUSINESS_JOB_FACT_KEYS, "elsewhere", "palletPattern"]);
    expect(slots(jobPageQuestions({ taskFamily: "Machine tending", brief: null, answers: {} })))
      .toEqual(["weight", "hours", ...BUSINESS_JOB_FACT_KEYS, "elsewhere", "machineAccess", "machineCycleSeconds"]);
    // A fact answered in its other way is not asked again in the first.
    expect(slots(jobPageQuestions({ brief: null, answers: { maxLoadedWeightKg: "30lb" } })))
      .toEqual(["maxLoadedWeightKg", "perHour", "hours", "size", ...BUSINESS_JOB_FACT_KEYS, "elsewhere"]);
  });

  it("ask how many others straight after where else, only once that answer asks it (design 2026-12-14)", () => {
    for (const elsewhere of ["other_stations", "other_locations", "both"])
      expect(slots(jobPageQuestions({ brief: null, answers: { elsewhere } })).slice(-2)).toEqual(["elsewhere", "elsewhereCount"]);
    for (const elsewhere of ["only_here", "unsure"])
      expect(slots(jobPageQuestions({ brief: null, answers: { elsewhere } }))).not.toContain("elsewhereCount");
  });

  it("gives each question one line on why companies ask it, and names the object the brief read", () => {
    const questions = jobPageQuestions({ brief: PALLET, answers: {} });
    expect(questions[0].why).toBe(JOB_FACT_WHY.maxLoadedWeightKg);
    expect(questions.find(question => question.slot === "custom:facing_one_way")!.why).toBe("Facing one way needs a robot that can find the label.");
    for (const key of JOB_FACT_KEYS) {
      expect(JOB_FACT_WHY[key].length, key).toBeLessThanOrEqual(90);
      expect(JOB_FACT_WHY[key], key).not.toMatch(/\d|\$|price|cost|pilot/i);
    }
    const weight = jobPageQuestions({ taskFamily: "Packaging", brief: null, answers: {} })
      .find(question => question.slot === "weight")!;
    expect(tapQuestionText(weight, PALLET.reading)).toBe("How heavy are the cartons?");
    expect(tapQuestionText(weight, null)).toBe("How heavy is the heaviest thing the robot handles?");
  });
});

describe("the business questions in the taps after posting (owner, 2026-12-07)", () => {
  it("are the five, in their order, each only while unanswered", () => {
    expect(postingBusinessTapKeys({})).toEqual(["timing", "funding", "deciderRole", "peopleOnJob", "hoursPerWeek", "budget"]);
    expect(postingBusinessTapKeys({ funding: "approved", peopleOnJob: "unsure" })).toEqual(["timing", "deciderRole", "hoursPerWeek", "budget"]);
    // "Not sure" is an answer; so is a value read from the description (stored as the answer).
    expect(postingBusinessTapKeys({ timing: "unsure", funding: "planned", deciderRole: "decide", peopleOnJob: "2_3", hoursPerWeek: "40_to_80", budget: "unsure" })).toEqual([]);
  });

  it("leave out when once the job has a start date (owner, 2026-12-08): the date answers it", () => {
    expect(postingBusinessTapKeys({}, true)).toEqual(["funding", "deciderRole", "peopleOnJob", "hoursPerWeek", "budget"]);
    expect(postingBusinessTapKeys({}, false)).toEqual(["timing", "funding", "deciderRole", "peopleOnJob", "hoursPerWeek", "budget"]);
  });

  it("follow the fit taps and come before the brief's own questions, whatever the job", () => {
    for (const family of ["Palletizing", "Transport", "Cleaning", undefined]) {
      const fit = postingTapKeys({ taskFamily: family, brief: TRANSPORT, answers: {} });
      const business = postingBusinessTapKeys({});
      const brief = postingBriefTapQuestions(TRANSPORT, {}, fit).map(question => question.slot);
      const order = [...fit, ...business, ...brief];
      expect(order.slice(0, fit.length), String(family)).toEqual(fit);
      expect(order.slice(fit.length, fit.length + 6)).toEqual(["timing", "funding", "deciderRole", "peopleOnJob", "hoursPerWeek", "budget"]);
      expect(order.slice(fit.length + 6)).toEqual(brief);
    }
  });

  it("are never one of the brief's own taps, and never a fit tap", () => {
    for (const key of BUSINESS_JOB_FACT_KEYS) {
      const brief: SiteJobBrief = { version: "0123456789abcdef", questions: [{ kind: "catalog", key }] };
      expect(postingBriefTapQuestions(brief, {})).toEqual([]);
      expect(postingTapKeys({ brief, answers: {} })).not.toContain(key);
    }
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
    const page = jobPageQuestions({ taskFamily: "Transport", brief: TRANSPORT, answers: tapped }).map(question => question.slot);
    expect(page).toContain("custom:lift_size");
    expect(page.indexOf("custom:lift_size")).toBe(page.indexOf("custom:lifts_doors") + 1);
  });

  it("is empty with no brief or none of its own to ask, and asks the same questions the job page asks (a shared builder)", () => {
    expect(postingBriefTapQuestions(null, {}, [])).toEqual([]);
    expect(postingBriefTapQuestions({ version: "0123456789abcdef", questions: [] }, {}, [])).toEqual([]);
    const page = jobPageQuestions({ taskFamily: "Transport", brief: TRANSPORT, answers: {} });
    for (const question of asked()) expect(page).toContainEqual(question);
  });

  it("saves with one body for the taps and the job page: a catalog key and code, or a brief row's id, the index and the version", () => {
    expect(tapSaveBody("route", "stairs")).toEqual({ key: "route", code: "stairs" });
    expect(tapSaveBody("custom:lifts_doors", "2", "fedcba9876543210")).toEqual({ custom: "lifts_doors", code: 2, version: "fedcba9876543210" });
    expect(tapSaveBody("custom:lifts_doors", "unsure", "fedcba9876543210")).toEqual({ custom: "lifts_doors", code: "unsure", version: "fedcba9876543210" });
  });
});
