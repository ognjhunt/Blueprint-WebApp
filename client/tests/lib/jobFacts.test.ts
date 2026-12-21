import { describe, expect, it } from "vitest";
import {
  JOB_FACT_CHOICES, JOB_FACT_KEYS, NOT_SURE_LABEL, isJobFactCode, jobFactKeysForType, jobFactLabel, jobFactNumber, jobFactQuestion, jobFactQuestionHint,
  jobFactsInWords, jobFactKeysFor, looksPlural, sanitizeJobFacts, sanitizeJobReading, typedJobFactNumber, weightLowerBoundKg, weightUpperBoundKg,
  BUSINESS_JOB_FACT_KEYS, DESCRIPTION_READ_KEYS, ELSEWHERE_COUNT_ASKED, JOB_FACT_WHY, SITE_BUDGET_LABEL, isBusinessJobFactKey, DECISION_JOB_FACT_KEYS, JOB_FACT_QUESTIONS, JOB_FACT_SHORT_LABELS, KIND_JOB_FACT_KEYS, siteAskOrder, withBusinessJobFactKeys,
  type JobFactKey,
} from "@/lib/jobFacts";
import { jobBriefWordsRefused } from "@/lib/jobBrief";
import { isPriceKey, priceFindings } from "../../../scripts/qa/price-statements";
import { anonymizedOpportunityDraft, jobTitleForDisplay, storedAnonymizedOpportunityDraft } from "@/types/taskBrowse";
import { outcomeThanksSentence } from "@/pages/JobOutcomeThanks";
import { JOB_EXAMPLES, TYPED_STARTERS } from "@/lib/jobExamples";

describe("job facts code lists (PACKAGE_E E1)", () => {
  it("keeps the general questions and their codes, with Not sure for every question", () => {
    expect(jobFactKeysForType(undefined)).toEqual(["weight", "size", "perHour", "hours", "timing"]);
    const codes = Object.fromEntries(jobFactKeysForType(undefined).map(key => [key, JOB_FACT_CHOICES[key].map(choice => choice.code)]));
    expect(codes).toEqual({
      weight: ["under_5kg", "5_15kg", "15_30kg", "over_30kg", "unsure"],
      size: ["under_30cm", "30_60cm", "over_60cm", "unsure"],
      perHour: ["under_60", "60_300", "over_300", "unsure"],
      hours: ["one_shift", "two_shifts", "around_the_clock", "unsure"],
      timing: ["asap", "3_months", "this_year", "just_looking", "unsure"],
    });
    // Every question ends with its "Not sure" choice, coded "unsure"; the rough budget words it "Not sure yet" (owner, 2026-12-08).
    for (const key of JOB_FACT_KEYS) expect(JOB_FACT_CHOICES[key].at(-1)?.code).toBe("unsure");
    for (const key of JOB_FACT_KEYS) expect(JOB_FACT_CHOICES[key].at(-1)?.label).toBe(key === "budget" ? "Not sure yet" : NOT_SURE_LABEL);
  });

  it("asks distinct questions by job type and shares only relevant answers plus existing general facts", () => {
    expect(jobFactKeysForType("Palletizing").slice(0, 3)).toEqual(["maxLoadedWeightKg", "peakPerMinute", "palletPattern"]);
    expect(jobFactKeysForType("Machine tending")[0]).toBe("machineAccess");
    expect(jobFactKeysForType("Quality inspection")).not.toContain("weight");
    expect(jobFactKeysForType("constructor")).toEqual(jobFactKeysForType(undefined));
    expect(jobFactsInWords({ peakPerMinute: "26.5", palletPattern: "varies", weight: "5_15kg" }, "Quality inspection")).toEqual([
      "Peak incoming rate: 26.5 items/min", "Weight: 5 to 15 kg (11 to 33 lb)",
    ]);
  });

  it("accepts bounded measurements and prioritizes the heaviest loaded item in the first look", () => {
    expect(isJobFactCode("maxLoadedWeightKg", "7.938")).toBe(true);
    expect(isJobFactCode("peakPerMinute", "1e4")).toBe(false);
    expect(isJobFactCode("itemsPerCase", "1.5")).toBe(false);
    expect(isJobFactCode("machineCycleSeconds", "15 kg")).toBe(false);
    expect(weightUpperBoundKg({ weight: "5_15kg", maxLoadedWeightKg: "11.25" })).toBe(11.25);
  });

  // Stress test, 2026-11-24: "44 lb" was shown as "19.958 kg". A weight typed in pounds is kept as typed and converted,
  // rounded, only where it is shown; the checks use the exact kilograms.
  it("keeps a weight typed in pounds as typed, says it with a rounded conversion, and checks it in kilograms", () => {
    expect(isJobFactCode("maxLoadedWeightKg", "44lb")).toBe(true);
    expect(isJobFactCode("maxLoadedWeightKg", "0.5lb")).toBe(true);
    expect(isJobFactCode("maxLoadedWeightKg", "44 lb")).toBe(false);
    expect(isJobFactCode("maxLoadedWeightKg", "250000lb")).toBe(false);
    expect(isJobFactCode("peakPerMinute", "12lb")).toBe(false);
    expect(jobFactLabel("maxLoadedWeightKg", "44lb")).toBe("44 lb (about 20 kg)");
    expect(jobFactLabel("maxLoadedWeightKg", "5lb")).toBe("5 lb (about 2.3 kg)");
    expect(jobFactLabel("maxLoadedWeightKg", "0.5lb")).toBe("0.5 lb (about 0.23 kg)");
    expect(jobFactLabel("maxLoadedWeightKg", "20")).toBe("20 kg");
    expect(jobFactNumber("maxLoadedWeightKg", "44lb")).toBeCloseTo(19.958, 3);
    expect(jobFactNumber("maxLoadedWeightKg", "unsure")).toBeNull();
    expect(weightUpperBoundKg({ maxLoadedWeightKg: "44lb" })).toBeCloseTo(19.958, 3);
    expect(typedJobFactNumber("maxLoadedWeightKg", "44lb")).toEqual({ value: "44", unit: "lb" });
    expect(typedJobFactNumber("maxLoadedWeightKg", "20")).toEqual({ value: "20", unit: "kg" });
    expect(jobFactsInWords({ maxLoadedWeightKg: "44lb" }, "Palletizing")).toEqual(["Heaviest loaded item: 44 lb (about 20 kg)"]);
  });

  // Owner, 2026-11-23: more descriptive than "the item".
  it("names the video reading's object in the weight and size questions, and asks for the heaviest without one", () => {
    expect(jobFactQuestion("weight")).toBe("How heavy is the heaviest thing the robot handles?");
    expect(jobFactQuestion("weight", { kind: null, object: "cake batter", others: [] })).toBe("How heavy is the cake batter?");
    expect(jobFactQuestion("size", { kind: null, object: "cake batter", others: [] })).toBe("How big is the cake batter, on its longest side?");
    expect(jobFactQuestion("size", { kind: null, object: "cardboard boxes", others: [] })).toBe("How big are the cardboard boxes, on their longest side?");
    expect(jobFactQuestion("perHour", { kind: null, object: "cake batter", others: [] })).toBe("How many times an hour is the job done?");
    expect(jobFactQuestionHint("weight", { kind: null, object: "cardboard boxes", others: [] })).toBe("If they vary, answer for the heaviest.");
    expect(jobFactQuestionHint("size", { kind: null, object: "tote", others: ["bin"] })).toBe("Your video suggests the job may also handle bin. Answer for the biggest.");
    expect(jobFactQuestionHint("weight", { kind: null, object: "tote", others: [] })).toBeNull();
    expect(jobFactQuestionHint("hours", { kind: null, object: "totes", others: ["bins"] })).toBeNull();
    expect(jobFactsInWords({ perHour: "60_300" })).toEqual(["Times an hour: 60 to 300"]);
  });

  it("reads plural names as plural, and words ending in s that are not plural as singular", () => {
    expect(["boxes", "cardboard boxes", "dishes", "people", "parts"].map(looksPlural)).toEqual([true, true, true, true, true]);
    expect(["glass", "chassis", "cake batter", "bus", "electronics"].map(looksPlural)).toEqual([false, false, false, false, false]);
  });

  it("keeps only a known kind, a short name and short other names from the status read", () => {
    expect(sanitizeJobReading({ kind: "transport", object: " tote ", others: ["bin", 3, "x".repeat(61)], extra: true }))
      .toEqual({ kind: "transport", object: "tote", others: ["bin"] });
    expect(sanitizeJobReading({ kind: "teleport", object: "tote" })).toEqual({ kind: null, object: "tote", others: [] });
    expect(sanitizeJobReading({ kind: "other", object: "" })).toEqual({ kind: "other", object: null, others: [] });
    expect(sanitizeJobReading({ kind: "teleport", object: "x".repeat(61) })).toBeNull();
    expect(sanitizeJobReading("tote")).toBeNull();
    expect(sanitizeJobReading(null)).toBeNull();
  });

  // Owner, 2026-11-23: once the video reading gives a kind of job, the kind chooses the questions.
  it("chooses the questions from the reading's kind of job, and from the keyword match only until then", () => {
    const reading = (kind: string | null, object: string | null = "tote") => ({ kind, object }) as never;
    // No reading yet: the keyword match.
    expect(jobFactKeysFor("Case packing", null)).toEqual(jobFactKeysForType("Case packing"));
    expect(jobFactKeysFor(undefined, reading(null))).toEqual(["weight", "size", "perHour", "hours", "timing"]);
    // Scraping batter: no weight or size, whatever the keyword match said.
    expect(jobFactKeysFor("Other", reading("other", "cake batter"))).toEqual(["variation", "areaChange", "perHour", "hours", "timing"]);
    expect(jobFactKeysFor("Material handling", reading("other"))).toEqual(["variation", "areaChange", "perHour", "hours", "timing"]);
    // Moving between places: where it goes and what is on the way; no weight when nothing is carried.
    expect(jobFactKeysFor("Material handling", reading("transport"))).toEqual(["route", "routeObstacles", "weight", "perHour", "hours", "timing"]);
    expect(jobFactKeysFor(undefined, reading("transport", null))).toEqual(["route", "routeObstacles", "perHour", "hours", "timing"]);
    // A keyword type of the same kind keeps its narrower questions; a disagreeing one gives way to the reading.
    expect(jobFactKeysFor("Case packing", reading("pick_and_place"))).toEqual(jobFactKeysForType("Case packing"));
    expect(jobFactKeysFor("Packaging", reading("pick_and_place"))).toEqual(jobFactKeysForType("Packaging"));
    // Owner, 2026-11-25: one lamp moved from a bedside table to a shelf is not a flow of loads. "Material handling" is
    // matched by any words about moving things, so the reading's own questions win, kinds agreeing or not.
    expect(jobFactKeysFor("Material handling", reading("pick_and_place", "bedside lamp")))
      .toEqual(["weight", "size", "perHour", "hours", "timing"]);
    expect(jobFactKeysFor("Material handling", reading("pick_and_place"))).not.toContain("pickupHandoff");
    // Until a reading gives a kind, the keyword's questions stay.
    expect(jobFactKeysFor("Material handling", null)).toEqual(jobFactKeysForType("Material handling"));
    expect(jobFactKeysFor("Depalletizing", reading("palletizing"))).toEqual(jobFactKeysForType("Depalletizing"));
    expect(jobFactKeysFor("Case packing", reading("palletizing"))).toEqual(jobFactKeysForType("Palletizing"));
    expect(jobFactKeysFor("Quality inspection", reading("other"))).toEqual(jobFactKeysForType("Quality inspection"));
    expect(jobFactKeysFor("Other", reading("machine_tending"))).toEqual(jobFactKeysForType("Machine tending"));
  });

  // Stress test, 2026-11-24: "Take each carton off the incoming pallet…" was read as pallet handling, so the incoming
  // loads were never asked. Depalletizing is read by its words; the reading's kind still wins where it disagrees.
  it("reads a depalletizing job by its words and asks about the incoming loads, unless the reading's kind disagrees", () => {
    const family = (sentence: string) => anonymizedOpportunityDraft(sentence).taskFamily;
    for (const sentence of ["Take each carton off the incoming pallet and put it on the conveyor.",
      "Pick cases from the pallet and put them on the conveyor.", "Unload the pallets of bottles onto the line.",
      "Unstack the trays out of each pallet.", "Depalletize boxes and place them on the conveyor.", "De-palletize the sacks."])
      expect(family(sentence), sentence).toBe("Depalletizing");
    for (const [sentence, kind] of [["Stack each sealed carton on the pallet in layers.", "Palletizing"],
      ["Take cartons off the conveyor and stack them on the pallet.", "Palletizing"],
      ["Move empty pallets between stations.", "Pallet handling"], ["Wrap each pallet in film.", "Pallet handling"],
      ["Move pallets off the truck to the dock.", "Pallet handling"]] as const)
      expect(family(sentence), sentence).toBe(kind);
    const depalletizing = family("Take each carton off the incoming pallet and put it on the conveyor.");
    expect(jobFactKeysFor(depalletizing, null)[0]).toBe("incomingLoads");
    // The reading agrees (a pallet job): the narrower depalletizing questions stay. It disagrees: the reading's own.
    expect(jobFactKeysFor(depalletizing, { kind: "palletizing", object: "carton" })[0]).toBe("incomingLoads");
    expect(jobFactKeysFor(depalletizing, { kind: "pick_and_place", object: "carton" })).toEqual(["weight", "size", "perHour", "hours", "timing"]);
  });

  // Stress test, 2026-11-27, on real test jobs: "Mop the hard floors … after each move-out." was filed as material
  // handling ("Move materials", asked the heaviest loaded item and the peak incoming rate) because of "move-out", and
  // "Unload the cartons from the back of the truck." had no category, so the reading's palletizing kind titled it
  // "Stack … on pallets". Cleaning and unloading are read by their own words; a move-out or move-in moves nothing.
  it("reads cleaning and unloading jobs by their words, and never files a move-out as moving things", () => {
    const family = (sentence: string) => anonymizedOpportunityDraft(sentence).taskFamily;
    for (const sentence of ["Mop the hard floors in the kitchen, living room and hallway of the empty unit after each move-out.",
      "Wipe down the tables after each meal.", "Sweep the warehouse aisles every night.", "Vacuum the hallway carpet.",
      "Scrub the bathroom floor.", "Clean the shelves and dust the displays.", "Disinfect the door handles every hour.",
      "Polish the brass rails in the lobby.", "Wash the windows on the ground floor.",
      "Pick up the trash, then sweep the floor.", "The robot should vacuum the lobby every night.",
      "Floor cleaning in the lobby.", "We need someone to clean the kitchen after service."])
      expect(family(sentence), sentence).toBe("Cleaning");
    for (const sentence of ["Unload the cartons from the back of the truck.", "Offload boxes from the delivery van.",
      "Unload the shipping container onto the dock.", "Truck unloading at the loading bay."])
      expect(family(sentence), sentence).toBe("Unloading");
    // Words that only look like these stay where they were.
    for (const [sentence, kind] of [["Move the wafers into the cleanroom.", "Material handling"],
      ["Unload the dishwasher and put the plates away.", "Dish handling"],
      ["Unload the pallets of bottles onto the line.", "Depalletizing"],
      ["Unload parts from the CNC lathe.", "Machine tending"],
      ["Check every room before the move-in.", "Other"],
      ["Move the boxes to the shelf.", "Material handling"],
      // A review of PR #1466: "clean" describing the things moved is not the job's action.
      ["Move clean towels from the laundry to the shelves.", "Material handling"],
      ["Pick clean parts from the conveyor and place them in trays.", "Material handling"],
      ["Move the cleaned trays to the drying rack.", "Material handling"]] as const)
      expect(family(sentence), sentence).toBe(kind);
    expect(anonymizedOpportunityDraft("Mop the floors after each move-out.").title).toBe("Cleaning opportunity");
    expect(jobTitleForDisplay(anonymizedOpportunityDraft("Mop the floors.").title)).toBe("Clean surfaces");
    expect(jobTitleForDisplay(anonymizedOpportunityDraft("Unload the truck.").title)).toBe("Unload items");
    // A cleaning job is asked how the work varies and whether its area can change, never a loaded weight or an
    // incoming rate; an unloading job the general questions, unless the reading's kind disagrees.
    expect(jobFactKeysFor("Cleaning", null)).toEqual(["variation", "areaChange", "perHour", "hours", "timing"]);
    expect(jobFactKeysFor("Unloading", null)).toEqual(["weight", "size", "perHour", "hours", "timing"]);
    expect(jobFactKeysFor("Unloading", { kind: "palletizing", object: "carton" })).toEqual(["weight", "size", "perHour", "hours", "timing"]);
    expect(jobFactKeysFor("Unloading", { kind: "other", object: "carton" })).toEqual(["variation", "areaChange", "perHour", "hours", "timing"]);
    // A stored category the sentence no longer names stays readable.
    expect(storedAnonymizedOpportunityDraft("Cleaning opportunity").taskFamily).toBe("Cleaning");
    expect(storedAnonymizedOpportunityDraft("Unloading opportunity").taskFamily).toBe("Unloading");
  });

  it("names the object in the same-every-time question, and says a company only the job's own answers", () => {
    expect(jobFactQuestion("variation")).toBe("Is the work the same every time?");
    expect(jobFactQuestion("variation", { object: "cake batter" })).toBe("Is the cake batter the same every time?");
    expect(jobFactQuestion("variation", { object: "towels" })).toBe("Are the towels the same every time?");
    const facts = { route: "floors", routeObstacles: "lifts", variation: "varies", weight: "under_5kg" };
    expect(jobFactsInWords(facts, "Material handling", { kind: "transport", object: "linen cart" }))
      .toEqual(["Where it goes: Between floors", "On the way: Lifts or elevators", "Weight: Under 5 kg (11 lb)"]);
    expect(jobFactsInWords(facts, "Other", { kind: "other", object: null }))
      .toEqual(["How much it varies: Different each time", "Weight: Under 5 kg (11 lb)"]);
  });

  it("labels show both units", () => {
    expect(JOB_FACT_CHOICES.weight[1].label).toBe("5 to 15 kg (11 to 33 lb)");
    expect(JOB_FACT_CHOICES.size[1].label).toBe("30 to 60 cm (1 to 2 ft)");
  });

  it("gives the weight range's bounds in kg", () => {
    const at = (weight: string) => ({ weight, updatedAtIso: "" }) as never;
    expect([weightUpperBoundKg(at("under_5kg")), weightUpperBoundKg(at("5_15kg")), weightUpperBoundKg(at("15_30kg"))]).toEqual([5, 15, 30]);
    expect(weightUpperBoundKg(at("over_30kg"))).toBeNull();
    expect(weightUpperBoundKg(at("unsure"))).toBeNull();
    expect(weightUpperBoundKg(at("bogus"))).toBeNull();
    expect(weightUpperBoundKg(null)).toBeNull();
    expect(weightLowerBoundKg(at("15_30kg"))).toBe(15);
  });

  it("drops anything that is not a known code", () => {
    expect(sanitizeJobFacts({ weight: "5_15kg", size: "huge", note: "free text", updatedAtIso: "2026-11-12T00:00:00.000Z" }))
      .toEqual({ weight: "5_15kg", updatedAtIso: "2026-11-12T00:00:00.000Z" });
    expect(sanitizeJobFacts({ size: "huge" })).toBeNull();
    expect(sanitizeJobFacts("x")).toBeNull();
    expect(sanitizeJobFacts([])).toBeNull();
  });

  // The job brief's own questions (`client/src/lib/jobBrief.ts`): an id and a choice index or "unsure", never words.
  it("keeps the answers to the job brief's own questions as an id and a choice index, and nothing else", () => {
    expect(sanitizeJobFacts({ weight: "5_15kg", custom: { how_often_moved: 1, lamp_fragile: "unsure", Bad_Id: 0,
      too_far: 4, negative: -1, half: 1.5, words: "Daily", nested: { x: 1 } }, updatedAtIso: "2026-11-12T00:00:00.000Z" }))
      .toEqual({ weight: "5_15kg", custom: { how_often_moved: 1, lamp_fragile: "unsure" }, updatedAtIso: "2026-11-12T00:00:00.000Z" });
    // Answers to the brief's questions alone are answers.
    expect(sanitizeJobFacts({ custom: { how_often_moved: 0 } })).toEqual({ custom: { how_often_moved: 0 }, updatedAtIso: "" });
    expect(sanitizeJobFacts({ custom: { Bad: 0 } })).toBeNull();
    expect(sanitizeJobFacts({ weight: "5_15kg", custom: [] })).toEqual({ weight: "5_15kg", updatedAtIso: "" });
  });

  it("words the answers the same way for both pages", () => {
    expect(jobFactsInWords({ timing: "asap", weight: "under_5kg", hours: "unsure", updatedAtIso: "x" })).toEqual([
      "Weight: Under 5 kg (11 lb)", "Hours a day: Not sure", "When: As soon as possible"]);
    expect(jobFactsInWords(null)).toEqual([]);
    expect(jobFactsInWords({ weight: "<script>" })).toEqual([]);
  });
});

describe("outcome thank-you page", () => {
  it("says the recorded answer, and nothing for an unknown one", () => {
    expect(outcomeThanksSentence("?answer=quote_given")).toBe("Thanks. We've recorded: Quote given.");
    expect(outcomeThanksSentence("?answer=not_going_ahead")).toBe("Thanks. We've recorded: Not going ahead.");
    // Owner, 2026-11-25: the answers offered now, and the one reason given with "Not going ahead".
    expect(outcomeThanksSentence("?answer=site_visit")).toBe("Thanks. We've recorded: Site visit booked or done.");
    expect(outcomeThanksSentence("?answer=not_going_ahead&reason=timing")).toBe("Thanks. We've recorded: Not going ahead (Timing).");
    expect(outcomeThanksSentence("?answer=not_going_ahead&reason=<b>x</b>")).toBe("Thanks. We've recorded: Not going ahead.");
    expect(outcomeThanksSentence("?answer=met&reason=cost")).toBe("Thanks. We've recorded: We met.");
    expect(outcomeThanksSentence("?answer=<b>hi</b>")).toBe("Thanks.");
    expect(outcomeThanksSentence("")).toBe("Thanks.");
  });
});

// Review S3: after a final answer, a later link records nothing and its page says what is on record.
describe("the outcome page after a final answer", () => {
  it("says the side's own answer is already recorded", async () => {
    const { outcomeThanksSentence } = await import("@/pages/JobOutcomeThanks");
    expect(outcomeThanksSentence("?already=installed")).toBe("You already told us: Installed. Nothing more is needed.");
    expect(outcomeThanksSentence("?already=not_going_ahead")).toBe("You already told us: Not going ahead. Nothing more is needed.");
    expect(outcomeThanksSentence("?already=nonsense")).toBe("Thanks.");
  });
});

// Owner, 2026-11-28: three questions in place of a company's first call: approved to go ahead, the site's part in the
// decision, how many people do the job. Fixed choices, each with Not sure, never a figure, never a name.
describe("the three questions a company's first call asks", () => {
  it("has each question's choices, words and company label", () => {
    expect(DECISION_JOB_FACT_KEYS).toEqual(["funding", "deciderRole", "peopleOnJob"]);
    expect(DECISION_JOB_FACT_KEYS.map(key => JOB_FACT_CHOICES[key].map(choice => [choice.code, choice.label]))).toEqual([
      [["approved", "Yes, approved"], ["planned", "Planned, not approved yet"], ["not_yet", "Not yet"], ["unsure", "Not sure"]],
      [["decide", "I decide"], ["recommend", "I recommend"], ["gathering", "I'm gathering options"], ["unsure", "Not sure"]],
      [["1", "1"], ["2_3", "2 to 3"], ["4_10", "4 to 10"], ["over_10", "More than 10"], ["unsure", "Not sure"]],
    ]);
    expect(DECISION_JOB_FACT_KEYS.map(key => jobFactQuestion(key, { object: "cartons" }))).toEqual(["Is this job approved to go ahead?",
      "What is your part in the decision?", "How many people do this job on a shift?"]);
    expect(DECISION_JOB_FACT_KEYS.map(key => JOB_FACT_SHORT_LABELS[key])).toEqual(["Approval", "Who you're talking to", "People on the job"]);
    // A choice only: no number box, no free text.
    expect(isJobFactCode("peopleOnJob", "1")).toBe(true);
    expect(isJobFactCode("peopleOnJob", "7")).toBe(false);
    expect(isJobFactCode("funding", "Dana decides")).toBe(false);
    // Kept out of what the brief is written from (its digest reads that list), and out of the kinds' own lists.
    // The five about the site (`SITE_JOB_FACT_KEYS`, owner brief 2026-12-06) are kept out the same way.
    // The site's rough budget (2026-12-08) is kept out the same way.
    expect(KIND_JOB_FACT_KEYS).toEqual(JOB_FACT_KEYS.filter(key => !(DECISION_JOB_FACT_KEYS as readonly string[]).includes(key) && key !== "budget"
      && !["recording", "training", "peopleNear", "mistakeCost", "siteKind", "floorSpace", "power", "network", "conditions"].includes(key)
      // Hours a week and where else (design 2026-12-14) are kept out the same way.
      && !["hoursPerWeek", "elsewhere", "elsewhereCount"].includes(key)));
    for (const kind of [undefined, "Palletizing", "Cleaning"]) for (const key of DECISION_JOB_FACT_KEYS) expect(jobFactKeysForType(kind)).not.toContain(key);
  });

  it("are asked after each kind's opening question and the early three, before the rest", () => {
    const order = (keys: readonly JobFactKey[]) => siteAskOrder(withBusinessJobFactKeys(keys), key => key);
    expect(order(jobFactKeysFor(undefined, null))).toEqual(["weight", "perHour", "timing", "funding", "deciderRole", "peopleOnJob", "hoursPerWeek", "budget", "size", "hours", "elsewhere"]);
    expect(order(jobFactKeysFor("Machine tending", null))).toEqual(["machineAccess", "weight", "machineCycleSeconds", "timing",
      "funding", "deciderRole", "peopleOnJob", "hoursPerWeek", "budget", "hours", "elsewhere"]);
    expect(order(jobFactKeysFor("Quality inspection", null))).toEqual(["inspectionTarget", "peakPerMinute", "timing",
      "funding", "deciderRole", "peopleOnJob", "hoursPerWeek", "budget", "hours", "elsewhere"]);
    expect(order(jobFactKeysFor(undefined, { kind: "transport", object: null }))).toEqual(["route", "perHour", "timing",
      "funding", "deciderRole", "peopleOnJob", "hoursPerWeek", "budget", "routeObstacles", "hours", "elsewhere"]);
  });

  it("are said to a company in the same words, for any kind of job", () => {
    const facts = { funding: "planned", deciderRole: "recommend", peopleOnJob: "2_3", updatedAtIso: "" };
    expect(jobFactsInWords(facts, "Palletizing")).toEqual(["Approval: Planned, not approved yet",
      "Who you're talking to: I recommend", "People on the job: 2 to 3"]);
    expect(jobFactsInWords(facts)).toEqual(jobFactsInWords(facts, "Cleaning"));
  });

  it("trip no price guard, and none is a money word the job brief refuses", () => {
    const words = DECISION_JOB_FACT_KEYS.flatMap(key => [JOB_FACT_QUESTIONS[key], JOB_FACT_SHORT_LABELS[key],
      ...JOB_FACT_CHOICES[key].map(choice => choice.label)]);
    for (const text of words) {
      expect(priceFindings(text)).toEqual([]);
      expect(jobBriefWordsRefused(text)).toBeNull();
    }
    for (const key of DECISION_JOB_FACT_KEYS) expect(isPriceKey(key)).toBe(false);
  });
});

// Stress test 2026-11-29 (lane A, the posting matrix): a described job's kind is the rule-based reading of its sentence
// alone (no video reading), so a sentence read wrongly is asked the wrong questions and filed under the wrong kind.
describe("the kind a described job's sentence is read as (stress test 2026-11-29)", () => {
  const family = (sentence: string) => anonymizedOpportunityDraft(sentence).taskFamily;

  // A-3: the start form's box takes a newline, and the reading's patterns stopped at it.
  it("reads a sentence typed over two lines as it reads it on one", () => {
    for (const [sentence, kind] of [["Stack each sealed carton from the conveyor\nonto the pallet", "Palletizing"],
      ["Take each carton off the incoming\npallet and put it on the conveyor", "Depalletizing"],
      ["Load blanks into the\nCNC lathe", "Machine tending"],
      ["Pack 12 jars\ninto each shipping case", "Case packing"],
      ["Unload the cartons from the back\nof the truck", "Unloading"]] as const) {
      expect(family(sentence), JSON.stringify(sentence)).toBe(kind);
      expect(family(sentence.replace(/\n/g, " ")), sentence).toBe(kind);
    }
  });

  // A-1: the lead's seed "Mop the hard floors in the packing hall…" was filed as packaging ("Pack items") and asked whether
  // items arrive in the same position for packing and how heavy they are; a pallet in the room made it pallet handling.
  it("reads a sentence led by a cleaning word as cleaning, whatever room or thing it names", () => {
    for (const sentence of ["Mop the hard floors in the packing hall every night after the last shift",
      "MOP THE HARD FLOORS IN THE PACKING HALL EVERY NIGHT", "Sweep the packing area", "Wash the windows in the packing hall",
      "Mop the floor around the pallets", "Vacuum the pallet storage room", "Pick up the pallets and sweep the dock",
      "Wipe each carton before it is packed"])
      expect(family(sentence), sentence).toBe("Cleaning");
    expect(jobFactKeysFor(family("Mop the hard floors in the packing hall every night after the last shift"), null))
      .toEqual(["variation", "areaChange", "perHour", "hours", "timing"]);
    // A packing or pallet job that only names clean things, or no cleaning at all, keeps its kind.
    for (const [sentence, kind] of [["Pack each order into a padded mailer", "Packaging"], ["Pack orders", "Packaging"],
      ["Wrap each pallet in film.", "Pallet handling"], ["Move empty pallets between stations.", "Pallet handling"],
      ["Pack the clean towels into bags", "Packaging"], ["Unload the dishwasher and put the plates away.", "Dish handling"],
      ["Inspect every bottle cap for cracks", "Quality inspection"], ["Move clean towels from the laundry to the shelves.", "Material handling"],
      ["Stack the cartons onto the pallet, then sweep the floor", "Palletizing"]] as const)
      expect(family(sentence), sentence).toBe(kind);
  });

  // A-2: the lead's seed "Load blanks into the press and take finished parts out" had no kind ("Other", asked the general
  // weight and size questions) because only a CNC, a lathe or an injection molding machine named a machine, and only after
  // "load"; putting or feeding parts into one, and loading one "with" parts, were missed too.
  it("reads loading or unloading a press or another named machine as machine tending", () => {
    for (const sentence of ["Load blanks into the press and take finished parts out", "Take the stamped parts out of the press",
      "Feed sheets into the press brake", "Put blanks into the injection molding machine", "Load the CNC machine with blanks",
      "Place each blank in the milling machine and remove the finished part", "Tend the press", "Press tending on line 2",
      "Unload parts from the CNC lathe.", "Load blanks into the\nCNC lathe"])
      expect(family(sentence), sentence).toBe("Machine tending");
    expect(jobFactKeysFor(family("Load blanks into the press and take finished parts out"), null)[0]).toBe("machineAccess");
    // "Press" the verb, a pressure word or a machine moved as a load is not tending it.
    for (const [sentence, kind] of [["Press each carton flat before it is packed", "Packaging"],
      ["Move the press to bay 2", "Material handling"], ["Load the dishwasher with dirty plates", "Dish handling"],
      ["Put the hoses into the pressure washer bay", "Other"], ["Load parcels onto the truck", "Other"]] as const)
      expect(family(sentence), sentence).toBe(kind);
  });

  // Decision 13 (owner, 2026-11-29): a press, a mill and a laser cutter are machines tended; packing tables, stations,
  // lines and halls are places, not packing; putting or loading things on a pallet is palletizing; and a cleaning verb
  // leading the sentence still wins over the places it names.
  it("reads a mill or a laser cutter as a machine tended, and running or operating one too", () => {
    for (const sentence of ["Feed sheets into the laser cutter and stack the cut parts.", "Load bar stock into the mill and remove finished parts.",
      "Tend the laser cutter: load sheets, unload parts.", "Put blanks in the mill and take parts out of it.",
      "Unload parts from the laser cutter onto the cart.", "Load the mill with bar stock.", "Run the press: put a blank in, take the part out.",
      "Operate the laser cutter on the night shift."])
      expect(family(sentence), sentence).toBe("Machine tending");
    for (const [sentence, kind] of [["Scrub the press area floor every evening.", "Cleaning"], ["Wipe down the laser cutter bed.", "Cleaning"],
      ["Mop the floor of the packing station.", "Cleaning"], ["Wipe down the packing tables at the end of each shift.", "Cleaning"]] as const)
      expect(family(sentence), sentence).toBe(kind);
  });

  it("reads a packing table, station, line or hall as a place, not packing", () => {
    for (const [sentence, kind] of [["Move boxes from the packing table to the shelf.", "Material handling"],
      ["Pick parts off the packing line and put them in the bin.", "Material handling"],
      ["Carry totes from the packing station to the dock.", "Transport"],
      ["Pack each order into a padded mailer at the packing table.", "Packaging"]] as const)
      expect(family(sentence), sentence).toBe(kind);
  });

  it("reads putting, placing or loading things on a pallet as palletizing", () => {
    for (const sentence of ["Put the sacks on the pallet in rows of five.", "Load the cartons on the pallet, 40 a layer.",
      "Place the cartons on pallets by the dock.", "Put each crate on the pallet."])
      expect(family(sentence), sentence).toBe("Palletizing");
    // A pallet rack is a shelf, and a pallet moved as the load is not built.
    for (const [sentence, kind] of [["Put the boxes on the pallet rack.", "Other"], ["Load the pallet on the truck.", "Other"]] as const)
      expect(family(sentence), sentence).not.toBe("Palletizing");
  });

  // A-4: only "stack … on the pallet" read as palletizing, so "Lift 50 lb sacks from the conveyor onto a pallet" and "Put
  // each 25 kg bag of flour onto the pallet" were pallet handling, asked where the robot picks up the load and never the
  // stack pattern.
  it("reads putting, placing, lifting or loading things onto a pallet as palletizing", () => {
    for (const sentence of ["Lift 50 lb sacks from the conveyor onto a pallet, 300 a day", "Put each 25 kg bag of flour onto the pallet",
      "Place the cases onto the outgoing pallet", "Load the boxes onto pallets", "Move each carton from the line onto the pallet",
      "Stack each sealed carton from the conveyor onto the pallet"])
      expect(family(sentence), sentence).toBe("Palletizing");
    expect(jobFactKeysFor(family("Put each 25 kg bag of flour onto the pallet"), null)).toContain("palletPattern");
    // Pallets that are themselves the load, or things taken off one, keep their kind.
    for (const [sentence, kind] of [["Move empty pallets from the dock to the wrapping station", "Pallet handling"],
      ["Load pallets onto the truck", "Pallet handling"], ["Move the pallet onto the wrapper", "Pallet handling"],
      ["Take each carton off the incoming pallet and put it on the conveyor", "Depalletizing"]] as const)
      expect(family(sentence), sentence).toBe(kind);
  });

  // J-26 (owner-approved): "Move each packed carton from the end of the table onto the cart." was titled "Pack items" and
  // asked whether items arrive in the same position for packing. "Packed" there says what the carton is, not the work.
  it("reads a packing word that only describes the item as the item, not as packing", () => {
    for (const sentence of ["Move each packed carton from the end of the table onto the cart.",
      "Pick up each packed carton and place it at the end of the table", "Move the packed boxes from the bench to the cart",
      "Pick 12 packed cases from the line and place them on the shelf", "Move the pre-packed trays to the rack",
      "Place each packaged kit on the conveyor"])
      expect(family(sentence), sentence).toBe("Material handling");
    expect(jobTitleForDisplay(anonymizedOpportunityDraft("Move each packed carton from the end of the table onto the cart.").title))
      .toBe("Move materials");
    // Packing as the work keeps its kind, the passive included.
    for (const [sentence, kind] of [["Pack orders", "Packaging"], ["Press each carton flat before it is packed", "Packaging"],
      ["The boxes are packed by hand at the end of the line", "Packaging"], ["Packing orders at the station", "Packaging"],
      ["Pack each order into a padded mailer", "Packaging"], ["Pack 12 jars into each shipping case", "Case packing"],
      ["Stack the packed cartons onto the pallet", "Palletizing"]] as const)
      expect(family(sentence), sentence).toBe(kind);
  });

  // A-12 (owner-approved): "Put 12 bottles into each case" and "Check each label is straight before the box is sealed" had no
  // kind (the general weight and size questions): case packing needed "pack" or "load", inspection "inspect".
  it("reads putting things into each case as case packing, and checking or looking over things as inspection", () => {
    for (const sentence of ["Put 12 bottles into each case", "Place six cans into each box", "Insert the leaflets into the cartons",
      "Pack the jars in boxes of twelve", "Pack the bottles in cases"])
      expect(family(sentence), sentence).toBe("Case packing");
    expect(jobFactKeysFor(family("Put 12 bottles into each case"), null)[0]).toBe("itemsPerCase");
    for (const sentence of ["Check each label is straight before the box is sealed", "Check every bottle for cracks",
      "Check that each carton is sealed", "Look over each weld for gaps", "Spot-check the fill level of each jar"])
      expect(family(sentence), sentence).toBe("Quality inspection");
    expect(jobFactKeysFor(family("Check each label is straight before the box is sealed"), null)[0]).toBe("inspectionTarget");
    // Moving words stay the owner's earlier choice; checking a room, checking in or out, and a cleaning job are not inspection.
    for (const [sentence, kind] of [["Take bottles out of the crate and put them on the conveyor", "Other"],
      ["Check every room before the move-in.", "Other"], ["Check in guests at the front desk", "Other"],
      ["Place each box on the check weigher", "Material handling"],
      ["Move the totes to the checkout", "Material handling"], ["Mop the floors and check for spills", "Cleaning"],
      ["Pack each order into a padded mailer", "Packaging"], ["Pack the clean towels into bags", "Packaging"],
      ["Put the hoses into the pressure washer bay", "Other"], ["Put blanks into the injection molding machine", "Machine tending"],
      ["Place the cases onto the outgoing pallet", "Palletizing"], ["Unload the dishwasher and put the plates away.", "Dish handling"]] as const)
      expect(family(sentence), sentence).toBe(kind);
  });

  // C-5, A-11, E-4 (owner-approved): no keyword category carried the transport kind, so a described job that moves things
  // between places ("Carry linen carts from the laundry to each floor using the lift") was Other or Material handling,
  // asked a weight and a size or where the robot picks up the load, and never fitted an offer that takes moving things
  // between places. Carrying words, and moving words with another room, floor, building or area or a route, are transport.
  it("reads carrying things between places as transport, asked where it goes and what is on the way", () => {
    for (const sentence of ["Carry linen carts from the laundry to each floor using the lift", "Deliver trays from the kitchen to the wards",
      "Carry linen carts between the laundry room and each floor.", "Move totes from receiving to the stockroom on the second floor.",
      "Move totes between the receiving area and the shipping dock.", "Bring the parts bins to the assembly area",
      "Tow the parts carts from the warehouse to the production building", "Take the dirty linen to the laundry room every morning",
      "Deliver medication to each ward", "Move boxes upstairs", "Return the empty totes to the receiving area.",
      "Carry clean towels to every floor", "Move the boxes from room to room", "Take the trays\nto the kitchen"])
      expect(family(sentence), JSON.stringify(sentence)).toBe("Transport");
    const transport = anonymizedOpportunityDraft("Deliver trays from the kitchen to the wards");
    expect(jobTitleForDisplay(transport.title)).toBe("Move things between places");
    expect(storedAnonymizedOpportunityDraft(transport.title).taskFamily).toBe("Transport");
    expect(jobFactKeysFor("Transport", null)).toEqual(["route", "routeObstacles", "weight", "perHour", "hours", "timing"]);
    expect(siteAskOrder(withBusinessJobFactKeys(jobFactKeysFor("Transport", null)), key => key).slice(0, 2)).toEqual(["route", "weight"]);
    // A reading of the same kind keeps these questions; a reading of another kind wins.
    expect(jobFactKeysFor("Transport", { kind: "transport", object: "linen cart" })).toEqual(jobFactKeysForType("Transport"));
    expect(jobFactKeysFor("Transport", { kind: "pick_and_place", object: "tray" })).toEqual(["weight", "size", "perHour", "hours", "timing"]);
    expect(jobFactsInWords({ route: "floors", routeObstacles: "lifts", updatedAtIso: "" }, "Transport"))
      .toEqual(["Where it goes: Between floors", "On the way: Lifts or elevators"]);
    // Moving one thing a short distance at a station keeps its kind, as do the more specific kinds.
    for (const [sentence, kind] of [["Move the boxes to the shelf.", "Material handling"],
      ["Move clean towels from the laundry to the shelves.", "Material handling"], ["Move the wafers into the cleanroom.", "Material handling"],
      ["Move the wafers into the clean room.", "Material handling"], ["Move 2.5 m steel bars from the rack to the saw", "Material handling"],
      ["Move the bins to the storage rack", "Material handling"], ["Move the boxes to the shelf in the storeroom", "Material handling"],
      ["Move each box from the shelf to the floor", "Material handling"], ["Move the press to bay 2", "Material handling"],
      ["Move parts between conveyor A and conveyor B", "Material handling"], ["Move cartons from the conveyor onto the cart.", "Material handling"],
      ["Pick up full totes from the returns cart and put them into rack bay 4, about 300 a day", "Material handling"],
      ["Move empty pallets from the dock to the wrapping station", "Pallet handling"], ["Move pallets off the truck to the dock.", "Pallet handling"],
      ["Unload the cartons from the back of the truck at the loading bay", "Unloading"], ["Check every room before the move-in.", "Other"],
      ["Mop the hard floors in the packing hall every night after the last shift", "Cleaning"],
      ["Mop the floors, then carry the bucket to the next floor", "Cleaning"], ["Load parcels onto the truck", "Other"],
      ["Carry out a visual check of each weld", "Quality inspection"], ["Fold towels", "Other"],
      ["Water the plants along the front windows every morning", "Other"], ["Stack each sealed carton from the conveyor onto the pallet", "Palletizing"],
      ["Load blanks into the press and take finished parts out", "Machine tending"]] as const)
      expect(family(sentence), sentence).toBe(kind);
  });

  // A-10 (owner-approved): a sentence the reading cannot place ("Water the plants along the front windows every morning",
  // "Fold towels", a German mopping sentence) was asked the heaviest item's weight and size, and companies read "Weight:
  // Under 5 kg" for watering plants. It is asked what the "other" kind is asked: how the work varies, whether its area can
  // change, how often, the hours and when.
  it("asks a job the reading cannot place how the work varies and whether its area can change, never a weight or a size", () => {
    const other = ["variation", "areaChange", "perHour", "hours", "timing"];
    for (const sentence of ["Water the plants along the front windows every morning", "Fold towels",
      "Die Böden in der Packhalle jede Nacht nach der letzten Schicht wischen", "Scrape cake batter from the mixing bowl into the baking pans."]) {
      expect(family(sentence), sentence).toBe("Other");
      expect(jobFactKeysFor(family(sentence), null), sentence).toEqual(other);
    }
    expect(jobFactKeysForType("Other")).toEqual(other);
    // No keyword type at all, or an unknown one, keeps the general five; a reading's kind still wins over "Other".
    expect(jobFactKeysForType(undefined)).toEqual(["weight", "size", "perHour", "hours", "timing"]);
    expect(jobFactKeysForType("constructor")).toEqual(jobFactKeysForType(undefined));
    expect(jobFactKeysFor("Other", { kind: "pick_and_place", object: "tote" })).toEqual(["weight", "size", "perHour", "hours", "timing"]);
    expect(jobFactKeysFor("Other", { kind: "transport", object: null })).toEqual(["route", "routeObstacles", "perHour", "hours", "timing"]);
    // A weight the site already gave is still said to a company.
    expect(jobFactsInWords({ weight: "under_5kg", variation: "same", updatedAtIso: "" }, "Other"))
      .toEqual(["How much it varies: Same every time", "Weight: Under 5 kg (11 lb)"]);
    expect(siteAskOrder(withBusinessJobFactKeys(jobFactKeysFor("Other", null)), key => key))
      .toEqual(["variation", "perHour", "timing", "funding", "deciderRole", "peopleOnJob", "hoursPerWeek", "budget", "areaChange", "hours", "elsewhere"]);
  });
});

// Owner, 2026-12-08: "i dont want to charge at all yet ... money doesnt need to go through us". The site's rough budget to
// get started is its own figure for companies to read: fixed bands, never free text, in the business questions only.
describe("the site's rough budget (owner, 2026-12-08)", () => {
  it("is the last business question, with four fixed bands and Not sure yet", () => {
    // Hours a week (design 2026-12-14) comes just before it.
    expect(BUSINESS_JOB_FACT_KEYS).toEqual(["timing", "funding", "deciderRole", "peopleOnJob", "hoursPerWeek", "budget"]);
    expect(JOB_FACT_CHOICES.budget.map(choice => [choice.code, choice.label])).toEqual([
      ["under_10k", "Under $10,000"], ["10k_50k", "$10,000 to $50,000"], ["50k_250k", "$50,000 to $250,000"],
      ["over_250k", "Over $250,000"], ["unsure", "Not sure yet"],
    ]);
    expect(jobFactQuestion("budget", null)).toBe("Rough budget to get started");
    expect(JOB_FACT_SHORT_LABELS.budget).toBe("Site's rough budget");
    expect(SITE_BUDGET_LABEL).toBe("Site's rough budget");
  });

  it("takes a choice only: a typed figure or a band that is not offered is no answer", () => {
    expect(isJobFactCode("budget", "10k_50k")).toBe(true);
    expect(isJobFactCode("budget", "25000")).toBe(false);
    expect(isJobFactCode("budget", "$30,000")).toBe(false);
    expect(sanitizeJobFacts({ budget: "50k_250k", updatedAtIso: "2026-12-08T10:00:00.000Z" })?.budget).toBe("50k_250k");
    expect(sanitizeJobFacts({ budget: "a lot", updatedAtIso: "2026-12-08T10:00:00.000Z" })).toBeNull();
  });

  it("is never read from the description, never in a kind's own questions or what the brief is written from", () => {
    expect(DESCRIPTION_READ_KEYS).not.toContain("budget");
    expect(KIND_JOB_FACT_KEYS).not.toContain("budget");
    for (const kind of [undefined, "Palletizing", "Cleaning", "Transport", "Other"]) expect(jobFactKeysForType(kind)).not.toContain("budget");
  });

  it("is said to a company as the site's own rough figure, for any kind of job, and says no price of Fullshift's", () => {
    for (const family of [undefined, "Palletizing", "Cleaning"])
      expect(jobFactsInWords({ budget: "10k_50k", updatedAtIso: "" }, family)).toEqual(["Site's rough budget: $10,000 to $50,000"]);
    expect(JOB_FACT_WHY.budget).toMatch(/charges nothing/);
    expect(JOB_FACT_WHY.budget).not.toMatch(/pilot|\$/i);
  });
});

// The "first yes" design (2026-12-14, 5 and 9): hours a week, and where else the same job is done. Business-type answers:
// read only by approved companies, never read from the description, never in what the brief is written from.
describe("hours a week and where else (design 2026-12-14)", () => {
  it("asks hours a week with six fixed bands, on the business screen before the budget", () => {
    expect(BUSINESS_JOB_FACT_KEYS).toEqual(["timing", "funding", "deciderRole", "peopleOnJob", "hoursPerWeek", "budget"]);
    expect(JOB_FACT_QUESTIONS.hoursPerWeek).toBe("About how many hours a week is someone doing this job?");
    expect(JOB_FACT_CHOICES.hoursPerWeek.map(choice => [choice.code, choice.label])).toEqual([
      ["under_10", "Under 10"], ["10_to_20", "10–20"], ["20_to_40", "20–40"], ["40_to_80", "40–80"], ["over_80", "More than 80"],
      ["unsure", "Not sure"],
    ]);
    expect(JOB_FACT_SHORT_LABELS.hoursPerWeek).toBe("Hours a week");
    // The shifts question stays as it is.
    expect(JOB_FACT_CHOICES.hours.map(choice => choice.code)).toEqual(["one_shift", "two_shifts", "around_the_clock", "unsure"]);
  });

  it("asks where else the job is done, and how many only for the answers that need a count", () => {
    expect(JOB_FACT_QUESTIONS.elsewhere).toBe("Where else is this same job done?");
    expect(JOB_FACT_CHOICES.elsewhere.map(choice => [choice.code, choice.label])).toEqual([
      ["only_here", "Just this workstation"], ["other_stations", "Other workstations here"],
      ["other_locations", "Other locations we operate"], ["both", "Both"], ["unsure", "Not sure"],
    ]);
    expect(JOB_FACT_SHORT_LABELS.elsewhere).toBe("Where else");
    expect(JOB_FACT_QUESTIONS.elsewhereCount).toBe("About how many?");
    expect(JOB_FACT_SHORT_LABELS.elsewhereCount).toBe("How many others");
    expect(isJobFactCode("elsewhereCount", "12")).toBe(true);
    expect(isJobFactCode("elsewhereCount", "unsure")).toBe(true);
    expect(isJobFactCode("elsewhereCount", "2.5")).toBe(false);
    expect(isJobFactCode("elsewhereCount", "0")).toBe(false);
    expect(ELSEWHERE_COUNT_ASKED).toEqual(["other_stations", "other_locations", "both"]);
    // A count is kept only beside an answer that asks for one.
    expect(sanitizeJobFacts({ elsewhere: "both", elsewhereCount: "4", updatedAtIso: "" })?.elsewhereCount).toBe("4");
    expect(sanitizeJobFacts({ elsewhere: "only_here", elsewhereCount: "4", updatedAtIso: "" })?.elsewhereCount).toBeUndefined();
    expect(sanitizeJobFacts({ elsewhereCount: "4", updatedAtIso: "" })).toBeNull();
  });

  it("is never read from the description and stays out of what the brief is written from", () => {
    for (const key of ["hoursPerWeek", "elsewhere", "elsewhereCount"] as const) {
      expect(DESCRIPTION_READ_KEYS as readonly string[]).not.toContain(key);
      expect(KIND_JOB_FACT_KEYS).not.toContain(key);
      for (const kind of [undefined, "Palletizing", "Cleaning", "Transport", "Other"]) expect(jobFactKeysForType(kind)).not.toContain(key);
      expect(isBusinessJobFactKey(key)).toBe(true);
    }
  });

  it("is said to a company in the same words, for any kind of job", () => {
    for (const family of [undefined, "Palletizing", "Cleaning"])
      expect(jobFactsInWords({ hoursPerWeek: "20_to_40", elsewhere: "other_locations", elsewhereCount: "3", updatedAtIso: "" }, family))
        .toEqual(["Hours a week: 20–40", "Where else: Other locations we operate", "How many others: 3"]);
  });
});

// "Clean" before what is folded, sorted or taken says how the things are, not what the job is.
describe("a clean thing handled is not a cleaning job", () => {
  const family = (sentence: string) => anonymizedOpportunityDraft(sentence).taskFamily;

  it("files none of the example sentences as cleaning", () => {
    for (const sentence of JOB_EXAMPLES.map(example => example.starter)) expect(family(sentence), sentence).not.toBe("Cleaning");
    expect(TYPED_STARTERS.filter(sentence => family(sentence) === "Cleaning")).toEqual([]);
  });

  it.each(["Fold clean towels and linens from a laundry cart and stack them by size.", "Take clean sheets from the dryer and fold them.",
    "Sort clean linens by size.", "Clean linens are folded and stacked.", "Stack clean trays.", "Hang the cleaned uniforms on rails.",
    "Fold washed towels.", "Iron clean shirts.", "Load clean glasses into the racks."])("does not file %j as cleaning", sentence =>
    expect(family(sentence)).not.toBe("Cleaning"));

  it.each(["Clean the shelves and dust the displays.", "Floor cleaning in the lobby.", "Clean tables and stack the chairs.",
    "Stack the chairs, then clean tables.", "Fold towels and keep the laundry room clean.", "Clean and fold the towels.",
    "Sort the trash and clean up the yard.", "Take out the bins and keep the floors clean.", "Keep the lobby clean.",
    "We need someone to clean the kitchen after service.", "Wash the towels, then fold them.", "Clean glass doors."])(
    "still files %j as cleaning", sentence => expect(family(sentence)).toBe("Cleaning"));
});
