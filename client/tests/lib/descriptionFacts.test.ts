import { describe, expect, it } from "vitest";
import {
  descriptionReadsOf, hoursFromWords, mergeDescriptionReads, pickupFromWords, quoteInDescription, rateFromWords, readDescriptionFacts,
  sizeFromWords, weightFromWords,
} from "../../src/lib/descriptionFacts";
import { sanitizeJobFacts } from "../../src/lib/jobFacts";

/**
 * Answers the site's own description states (owner, 2026-12-02: "remove friction"; "Don't make things up"): the brief names
 * the words, plain code keeps a value only when the words are in the description and the value parses from them.
 */
const WALKTHROUGH = "Every night our team moves sealed cartons from the end of conveyor 3 onto a rolling cart and wheels the cart to the dock "
  + "door. About 400 cartons a shift, each up to 30 lb.";

describe("the words, in the description word for word", () => {
  it("are found case and spacing aside, never inside a longer word or number", () => {
    expect(quoteInDescription("EACH up to 30  lb", WALKTHROUGH)).toBe(true);
    expect(quoteInDescription("30 lb", "each up to 130 lb")).toBe(false);
    expect(quoteInDescription("30 lb", "each up to 1.30 lb")).toBe(false);
    expect(quoteInDescription("30 lb", "each 30 lbs")).toBe(false);
    expect(quoteInDescription("up to 35 lb", WALKTHROUGH)).toBe(false);
  });
});

describe("a value, read only from the words that say it", () => {
  it("reads the heaviest item as typed, in its own unit, and never a lower bound or a typical one", () => {
    expect(["each up to 30 lb", "20-30 lbs", "30-lb cartons", "about 12.5 kg", "1,200 lb", "30 lb (14 kg)"].map(weightFromWords))
      .toEqual(["30lb", "30lb", "30lb", "12.5", "1200lb", "14"]);
    expect(["over 30 lb", "at least 30 lb", "under 30 lb", "average 20 lb", "30+ lb", "500 g", "12 oz", "heavy cartons"].map(weightFromWords))
      .toEqual([null, null, null, null, null, null, null, null]);
    // Never the tail of another figure (PR 1501 review): a fraction or a decimal written without its leading zero.
    expect(["each weighs 1/2 lb", "each weighs .5 kg", "each weighs 1 1/2 lb"].map(weightFromWords)).toEqual([null, null, null]);
    expect(weightFromWords("each weighs 0.5 kg")).toBe("0.5");
  });

  it("reads the size band from the longest side, inches and feet as the question's own labels say them", () => {
    expect(["16 x 12 x 10 in", '16" x 12" x 10"', "2 ft long", "up to 2 feet", "about 40 cm", "11 in", "1.2 m long", "over 70 cm", "under 25 cm"]
      .map(sizeFromWords)).toEqual(["30_60cm", "30_60cm", "30_60cm", "30_60cm", "30_60cm", "under_30cm", "over_60cm", "over_60cm", "under_30cm"]);
    expect(["conveyor 3 in the back", "over 40 cm", "under 50 cm", "16 x 12 x 10", "average 40 cm"].map(sizeFromWords))
      .toEqual([null, null, null, null, null]);
    // One length in two parts is one length (PR 1501 review): 2 ft 6 in is 75 cm by the labels' feet and inches, 1 m 20 cm is
    // 120 cm; parts that cannot be combined reliably settle nothing.
    expect(["boxes are 2 ft 6 in long", "boxes are 1 m 20 cm long", "a 1 ft 2 in box", "2 ft 6 in x 1 ft"].map(sizeFromWords))
      .toEqual(["over_60cm", "over_60cm", "30_60cm", "over_60cm"]);
    expect(["boxes are 2 ft 6 long", "boxes are 1 m 20 long"].map(sizeFromWords)).toEqual([null, null]);
  });

  it("reads the times-an-hour band only when no length of a shift or a day could move it", () => {
    expect(["about 200 an hour", "200/hr", "12 cases per minute", "12 a min", "every 30 seconds", "more than 300 an hour",
      "fewer than 50 an hour", "100-200 an hour", "40 a shift"].map(rateFromWords))
      .toEqual(["60_300", "60_300", "over_300", "over_300", "60_300", "over_300", "under_60", "60_300", "under_60"]);
    // About 400 a shift is under 60 an hour in an 8-hour shift and over it in a 6-hour one: the description does not say.
    expect(["About 400 cartons a shift", "8 hours a day", "100-400 an hour", "Every night"].map(rateFromWords)).toEqual([null, null, null, null]);
  });

  it("reads the hours as one shift, two shifts or around the clock, said plainly", () => {
    expect(["24/7", "around the clock", "two shifts", "3 shifts", "one 10-hour shift", "an 8-hour shift", "8 hours a day"].map(hoursFromWords))
      .toEqual(["around_the_clock", "around_the_clock", "two_shifts", "around_the_clock", "one_shift", "one_shift", "one_shift"]);
    expect(["400 a shift", "Every night", "not 24/7", "12 hours a day", "the night shift"].map(hoursFromWords)).toEqual([null, null, null, null, null]);
  });

  it("reads the pickup only where the load is taken from, never where it is put", () => {
    expect(["from the end of conveyor 3", "from the end of conveyor 3 onto a rolling cart", "off a mobile robot", "off the cart"]
      .map(pickupFromWords)).toEqual(["conveyor", "conveyor", "mobile", "mobile"]);
    expect(["onto a rolling cart", "the conveyor feeds them", "from a shelf", "not from the conveyor"].map(pickupFromWords))
      .toEqual([null, null, null, null]);
  });
});

describe("the brief's answer", () => {
  it("keeps, for the walkthrough's description, the heaviest item and the pickup; not the rate, which depends on the shift", () => {
    const reads = readDescriptionFacts([{ fact: "weight", quote: "each up to 30 lb" }, { fact: "rate", quote: "About 400 cartons a shift" },
      { fact: "pickup", quote: "from the end of conveyor 3" }, { fact: "hours", quote: "Every night" }], WALKTHROUGH);
    expect(reads).toEqual([{ key: "maxLoadedWeightKg", code: "30lb", quote: "each up to 30 lb" },
      { key: "pickupHandoff", code: "conveyor", quote: "from the end of conveyor 3" }]);
  });

  it("keeps the first item for each fact only, words in the description only, and nothing else", () => {
    expect(readDescriptionFacts([{ fact: "weight", quote: "up to 35 lb" }, { fact: "weight", quote: "each up to 30 lb" },
      { fact: "colour", quote: "sealed cartons" }, { fact: "rate", quote: "x".repeat(201) }, { fact: "hours", quote: "two\nshifts" },
      "each up to 30 lb", null], WALKTHROUGH)).toEqual([]);
    expect(readDescriptionFacts({ weight: "each up to 30 lb" }, WALKTHROUGH)).toEqual([]);
    expect(readDescriptionFacts([{ fact: "weight", quote: "each up to 30 lb" }], "")).toEqual([]);
  });
});

describe("the job's answers once a reading is added", () => {
  const NOW = "2026-12-02T12:00:00.000Z";
  const reads = readDescriptionFacts([{ fact: "weight", quote: "each up to 30 lb" }, { fact: "pickup", quote: "from the end of conveyor 3" }],
    WALKTHROUGH);

  it("fills what the site has not answered, marked with its words, and keeps every other answer", () => {
    const merged = mergeDescriptionReads({ hours: "one_shift", custom: { facing_one_way: 1 }, updatedAtIso: "2026-12-01T00:00:00.000Z" },
      reads, WALKTHROUGH, NOW);
    expect(merged).toEqual({ hours: "one_shift", maxLoadedWeightKg: "30lb", pickupHandoff: "conveyor", custom: { facing_one_way: 1 },
      fromDescription: { maxLoadedWeightKg: "each up to 30 lb", pickupHandoff: "from the end of conveyor 3" }, updatedAtIso: NOW });
    expect(descriptionReadsOf(merged)).toEqual(reads);
    // Nothing new: nothing to write.
    expect(mergeDescriptionReads(merged, reads, WALKTHROUGH, NOW)).toBeNull();
    expect(mergeDescriptionReads(null, [], WALKTHROUGH, NOW)).toBeNull();
  });

  it("never goes over the site's own answer, in either way of asking it, nor brings back words the site removed", () => {
    const own = mergeDescriptionReads({ weight: "15_30kg", removedFromDescription: { pickupHandoff: "from the end of conveyor 3" },
      updatedAtIso: "" }, reads, WALKTHROUGH, NOW);
    expect(own).toBeNull();
    const changedByTheSite = mergeDescriptionReads({ maxLoadedWeightKg: "35lb", updatedAtIso: "" }, reads, WALKTHROUGH, NOW);
    expect(changedByTheSite).toMatchObject({ maxLoadedWeightKg: "35lb", pickupHandoff: "conveyor" });
    expect(changedByTheSite?.fromDescription).toEqual({ pickupHandoff: "from the end of conveyor 3" });
  });

  it("takes off an answer it read once the description no longer holds its words, and replaces one read again", () => {
    const before = mergeDescriptionReads(null, reads, WALKTHROUGH, NOW);
    const shorter = "Every night our team moves sealed cartons onto a rolling cart. Each up to 40 lb.";
    const again = readDescriptionFacts([{ fact: "weight", quote: "up to 40 lb" }], shorter);
    expect(mergeDescriptionReads(before, again, shorter, NOW)).toEqual({ maxLoadedWeightKg: "40lb",
      fromDescription: { maxLoadedWeightKg: "up to 40 lb" }, updatedAtIso: NOW });
  });

  it("is stored and read back only in its known shape: a marker only beside its answer", () => {
    expect(sanitizeJobFacts({ hours: "one_shift", fromDescription: { hours: "two shifts", size: "16 in", peopleOnJob: "3" },
      removedFromDescription: { hours: "x", perHour: "about 12 a minute", weight: "x" }, updatedAtIso: "" }))
      .toEqual({ hours: "one_shift", fromDescription: { hours: "two shifts" }, removedFromDescription: { perHour: "about 12 a minute" },
        updatedAtIso: "" });
    expect(sanitizeJobFacts({ removedFromDescription: { perHour: "about 12 a minute" }, updatedAtIso: "" }))
      .toEqual({ removedFromDescription: { perHour: "about 12 a minute" }, updatedAtIso: "" });
  });
});
