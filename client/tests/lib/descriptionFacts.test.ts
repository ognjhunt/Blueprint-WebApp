import { describe, expect, it } from "vitest";
import {
  deciderFromWords, descriptionReadsOf, fundingFromWords, hoursFromWords, mergeDescriptionReads, peopleFromWords, pickupFromWords, quoteInDescription, rateFromWords,
  readDescriptionFacts, sizeFromWords, timingFromWords, weightFromWords,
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

  it("uses stated current output over a specific shift without asking the hourly question again", () => {
    for (const [quote, code] of [["We pack 720 orders per 8-hour shift", "60_300"],
      ["We pack 720 orders per eight-hour shift", "60_300"],
      ["We pack 400 cartons in an 8-hour shift", "under_60"], ["We process 3,000 parts each 7.5-hour shift", "over_300"]]) {
      expect(readDescriptionFacts([{ fact: "rate", quote }], quote + ".")).toEqual([{ key: "perHour", code, quote }]);
    }
    for (const words of ["Goal 720 orders per 8-hour shift", "We pack 720 orders per shift", "We pack 720 orders per 0-hour shift",
      "We process 720 orders per 8-hour shift per worker", "We could pack 720 orders per 8-hour shift", "We want 720 orders an hour"])
      expect(rateFromWords(words)).toBeNull();
    expect(readDescriptionFacts([{ fact: "rate", quote: "720 orders an hour" }], "Our goal is 720 orders an hour.")).toEqual([]);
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

describe("the four business facts (owner, 2026-12-07), read only from the words that say them", () => {
  it("reads when from a few plain phrases, and nothing else, no negation, no maybe, no two answers", () => {
    expect(["as soon as possible", "ASAP", "right away", "immediately", "within three months", "within 3 months", "in the next month or two",
      "next month", "this year", "by the end of the year", "just looking", "just exploring", "researching options"].map(timingFromWords))
      .toEqual(["asap", "asap", "asap", "asap", "3_months", "3_months", "3_months", "3_months", "this_year", "this_year", "just_looking",
        "just_looking", "just_looking"]);
    expect(["not right away", "not this year", "maybe this year", "if we move immediately", "asap or next month", "sometime soon", "in the spring",
      "this year's budget", "immediately after lunch", "within 30 months", "next monthly review"].map(timingFromWords))
      .toEqual([null, null, null, null, null, null, null, null, null, null, null]);
  });

  it("reads approved, planned or not yet, and a negation flips it or blocks it: \"not approved\" is never \"approved\"", () => {
    expect(["approved", "the budget is approved", "budgeted", "funded", "planned", "planning to budget", "in next year's budget",
      "not approved yet", "not approved", "no budget yet", "not yet approved"].map(fundingFromWords))
      .toEqual(["approved", "approved", "approved", "approved", "planned", "planned", "planned", "not_yet", "not_yet", "not_yet", "not_yet"]);
    expect(["not planned", "never approved, but planned", "approved and planned", "if approved", "once approved", "pending approval",
      "partly funded", "unapproved", "not approved yet but funded", "we might get it approved"].map(fundingFromWords))
      .toEqual([null, null, null, null, null, null, null, null, null, null]);
  });

  it("reads the site's part in the decision, conservatively", () => {
    expect(["I decide", "I make the decision", "my decision", "I recommend", "my manager decides", "I'll recommend", "gathering options",
      "looking at options"].map(deciderFromWords)).toEqual(["decide", "decide", "decide", "recommend", "recommend", "recommend", "gathering", "gathering"]);
    expect(["I don't decide", "if I decide", "I decide and my manager decides", "not my decision", "who decides", "I might recommend"]
      .map(deciderFromWords)).toEqual([null, null, null, null, null, null]);
  });

  it("reads how many people do the job into the bands, only from a count of people", () => {
    expect(["two people", "3 workers a shift", "one person does it", "a single operator", "4 employees", "10 staff", "12 operators",
      "2 to 3 workers", "2-3 people", "more than 10 workers", "3 trained operators", "five full-time employees"].map(peopleFromWords))
      .toEqual(["2_3", "2_3", "1", "1", "4_10", "4_10", "over_10", "2_3", "2_3", "over_10", "2_3", "4_10"]);
    // A count of something else, a bound, a rate, people only nearby, an uneven range, or a figure that is not whole.
    expect(["400 cartons a shift", "2 robots", "three shifts", "5 people walk by", "2 people an hour", "customers: 30 people nearby", "at least 3 workers",
      "up to 4 people", "fewer than 5 staff", "3 to 5 people", "1.5 people", "10+ workers", "no workers", "if we had two people",
      "20 pallets with 2 people nearby", "two peoples"].map(peopleFromWords))
      .toEqual([null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null]);
    expect(["a person on each line", "3 workers and 3 workers"].map(peopleFromWords)).toEqual(["1", "2_3"]);
    expect(peopleFromWords("two people and five staff")).toBeNull();
  });

  it("is kept from the brief's answer only when the words are in the description, once per fact, as the site's answer", () => {
    const description = "We want this live as soon as possible. The budget is approved and I make the decision. Two people do it today, 40 cartons a shift.";
    const reads = readDescriptionFacts([
      { fact: "timing", quote: "as soon as possible" }, { fact: "funding", quote: "The budget is approved" },
      { fact: "decider", quote: "I make the decision" }, { fact: "people", quote: "Two people" },
      // A fact named twice is read from the first only; words not in the description are not read.
      { fact: "people", quote: "40 cartons" }, { fact: "timing", quote: "this year" },
    ], description);
    expect(reads).toEqual([{ key: "timing", code: "asap", quote: "as soon as possible" },
      { key: "funding", code: "approved", quote: "The budget is approved" }, { key: "deciderRole", code: "decide", quote: "I make the decision" },
      { key: "peopleOnJob", code: "2_3", quote: "Two people" }]);
    expect(readDescriptionFacts([{ fact: "people", quote: "40 cartons" }, { fact: "funding", quote: "budget is not approved" },
      { fact: "timing", quote: "right away" }], description)).toEqual([]);
    // Stored as the site's answer, marked with its words; never over an answer the site gave itself.
    const merged = mergeDescriptionReads({ timing: "just_looking", updatedAtIso: "" }, reads, description, "2026-12-07T10:00:00.000Z");
    expect(merged).toMatchObject({ timing: "just_looking", funding: "approved", deciderRole: "decide", peopleOnJob: "2_3",
      fromDescription: { funding: "The budget is approved", deciderRole: "I make the decision", peopleOnJob: "Two people" } });
    expect(merged?.fromDescription).not.toHaveProperty("timing");
    expect(descriptionReadsOf(merged).map(read => read.key)).toEqual(["funding", "deciderRole", "peopleOnJob"]);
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

describe("a figure written with a fraction is that figure, never its tail", () => {
  it.each([
    ["Panels are 48 1/2 in long.", "over_60cm"], ["Panels are 48 1/2 in x 24 1/4 in.", "over_60cm"], ["48-1/2 in wide", "over_60cm"],
    ["boards 48½ in long", "over_60cm"], ["6 1/2 ft long", "over_60cm"], ["Boxes are 3/4 ft wide.", "under_30cm"], ["1/2 m", "30_60cm"],
    ["1 1/2 ft long", "30_60cm"], ["½ ft", "under_30cm"], ["11 3/4 in", "under_30cm"], ["2 ft 6 1/2 in", "over_60cm"],
    // As before.
    ["16 x 12 x 10 in", "30_60cm"], ["2 ft 6 in", "over_60cm"], ["16/12/10 in", "30_60cm"], ["1 m 20 cm", "over_60cm"],
    ["48 in x 40 in pallet", "over_60cm"], ["cartons 12-18 in long", "30_60cm"], ["over 40 cm", null], ["16 x 12 x 10", null],
  ])("size: %j", (words, band) => expect(sizeFromWords(words)).toBe(band));

  // A fraction that no ruler has, or one that does not reduce, is not guessed at.
  it.each(["5/7 ft long", "2 3/10 m"])("leaves %j unread", words => expect(sizeFromWords(words)).toBeNull());

  it.each([["1 1/2 pallets a minute", "60_300"], ["every 1/2 minute", "60_300"], ["1/2 pallet an hour", "under_60"]])(
    "rate: %j", (words, band) => expect(rateFromWords(words)).toBe(band));
});

describe("a rate counts what the words count", () => {
  it.each([
    ["We stack 10 boxes every 5 minutes onto a pallet.", "60_300"], ["We stack 100 parts every 10 minutes.", "over_300"],
    ["2 pallets every 30 minutes", "under_60"], ["3 cases every 15 seconds", "over_300"], ["ten cartons every 2 minutes", "60_300"],
    ["one box every 30 seconds", "60_300"], ["every 30 seconds", "60_300"], ["A carton arrives every 30 seconds.", "60_300"],
    ["a 30 lb carton every 30 seconds", "60_300"], ["from conveyor 3, one carton every 30 seconds", "60_300"],
    ["1.2k per hour", "over_300"], ["We pack about 1k an hour.", "over_300"], ["2 thousand parts an hour", "over_300"],
    ["about 200 an hour", "60_300"], ["12 cases per minute", "over_300"], ["40 kg an hour", null],
    ["Each carton is about 16 by 12 by 10 inches and arrives every 20 seconds", "60_300"],
  ])("%j", (words, band) => expect(rateFromWords(words)).toBe(band));

  // A count that cannot be tied to the time: the site is asked.
  it.each(["Every 5 minutes we stack 10 boxes.", "We stack a dozen boxes every 5 minutes.", "Several cartons every 30 seconds",
    "a batch every 10 minutes", "2 people each pick an item every 30 seconds", "Our 2 lines fill one case every 30 seconds",
    "1 to 2k an hour", "3 million parts a day", "The belt runs 2 m per second"])(
    "leaves %j unread", words => expect(rateFromWords(words)).toBeNull());
});

describe("a count of shifts in a week is not the hours of a day", () => {
  it.each(["We run three shifts a week.", "We run two shifts per week on Saturday.", "3 shifts per week", "two shifts weekly",
    "one 8-hour shift a week", "an 8-hour shift on Saturday", "Each week we run three shifts.", "one of two shifts",
    "three shifts a month"])("leaves %j unread", words => expect(hoursFromWords(words)).toBeNull());

  it.each([["3 shifts", "around_the_clock"], ["3 shifts, 5 days a week", "around_the_clock"], ["two shifts a day", "two_shifts"],
    ["two shifts every weekday", "two_shifts"], ["5 days a week we run two shifts", "two_shifts"], ["two shifts", "two_shifts"],
    ["one 10-hour shift", "one_shift"], ["24/7", "around_the_clock"],
    ["Each works 8 hours a day, five days a week. We run 10 shifts a week.", "one_shift"]])("%j", (words, code) => expect(hoursFromWords(words)).toBe(code));
});

it("keeps no rate that is one worker's", () => {
  for (const words of ["4 workers pack 50 orders an hour each", "50 orders an hour per packer", "each picker does 50 picks an hour"])
    expect(rateFromWords(words), words).toBeNull();
  expect(rateFromWords("200 orders an hour, each order has 3 items")).toBe("60_300");
});
