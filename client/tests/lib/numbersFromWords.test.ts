import { describe, expect, it } from "vitest";
import { numbersFromWords } from "@/lib/numbersFromWords";
import { GENERIC_DETAIL_HINTS, JOB_EXAMPLES, TYPED_STARTERS } from "@/lib/jobExamples";
import { jobDetailHints } from "@/lib/jobDetailKinds";
import { PILOT_OFFER_JOB_TYPES } from "@/lib/pilotOffers";
import { JOB_NUMBER_BOUNDS } from "@/lib/jobNumbers";

const read = (...texts: string[]) => numbersFromWords(texts);

// Owner, 2026-12-16 ("Add all four"): people, hours a week and the pace read from the job's own words, only when clear.
describe("numbers read from the job's words", () => {
  it("reads the three numbers from one sentence", () => {
    expect(read("2 people pack about 200 orders an hour, 80 hours a week")).toEqual({ people: 2, perHour: 200, weekHours: 80 });
  });

  it.each([
    ["200 orders/hour", 200], ["200 orders per hour", 200], ["about 1,200 items an hour", 1200], ["200/hr", 200],
    ["about 300 an hour", 300], ["about 12 cases a minute", 720], ["2.5 cases a minute", 150], ["about 800 cartons an hour", 800],
  ])("reads a pace: %j", (words, perHour) => expect(read(words)).toEqual({ perHour }));

  it.each(["200 orders a day", "about 20 trips a day, 6am to 6pm", "two shifts", "8 hours a day", "24/7", "a 90-second cycle, two shifts"])(
    "reads no pace and no hours from day forms: %j", words => expect(read(words)).toEqual({}));

  it.each([["80 hrs/week", 80], ["80 hours per week", 80], ["40 hours a week", 40], ["a 40-hour week", 40], ["37.5 hours weekly", 37.5]])(
    "reads hours a week: %j", (words, weekHours) => expect(read(words)).toEqual({ weekHours }));

  it.each([["3 people", 3], ["three workers", 3], ["a team of 4", 4], ["one person", 1], ["a crew of four", 4], ["a 3-person team", 3]])(
    "reads people: %j", (words, people) => expect(read(words)).toEqual({ people }));

  it.each(["five layers high", "up to 30 lb", "24 x 16 in", "aisle 4", "a changeover each hour", "two 8-hour shifts", "50% of the day",
    "pallets 4 ft high", "every night after 10pm, about two hours"])(
    "reads nothing from: %j", words => expect(read(words)).toEqual({}));

  it.each(["$18 an hour", "18 dollars an hour", "we pay 18 an hour", "pay is $18/hr", "17.50 an hour", "wages of 18 an hour",
    "18 usd per hour", "25 an hour in pay"])(
    "never reads money as a pace: %j", words => expect(read(words).perHour).toBeUndefined());

  it("reads none for a box with two values, a range or a bound, and keeps the other boxes", () => {
    expect(read("150 to 200 orders an hour, 2 people")).toEqual({ people: 2 });
    expect(read("150-200 orders an hour")).toEqual({});
    expect(read("between 150 and 200 orders an hour")).toEqual({});
    expect(read("up to 200 orders an hour")).toEqual({});
    expect(read("2 people on days", "3 people at night")).toEqual({});
    expect(read("200 orders an hour", "about 200 orders an hour")).toEqual({ perHour: 200 });
    expect(read("40 to 50 hours a week")).toEqual({});
  });

  it("reads nothing out of bounds", () => {
    expect(read(`${JOB_NUMBER_BOUNDS.people.max + 1} people`)).toEqual({});
    expect(read("200 hours a week")).toEqual({});
    expect(read("0 people")).toEqual({});
    expect(read("200,000 items an hour")).toEqual({});
  });

  it("takes no words from one line for a number on the next", () => {
    expect(read("we have 3\npeople")).toEqual({});
  });

  it("reads every hint, typed as if by a person, sensibly or not at all", () => {
    const hints = new Set([...GENERIC_DETAIL_HINTS, ...JOB_EXAMPLES.flatMap(example => example.hints),
      ...PILOT_OFFER_JOB_TYPES.flatMap(kind => jobDetailHints(kind, null))]);
    const got = Object.fromEntries([...hints].map(hint => [hint, read(hint.replace(/^e\.g\. /, ""))]));
    // Every hint with "an hour" or "a minute" gives its pace; every other gives nothing.
    expect(Object.fromEntries(Object.entries(got).filter(([, value]) => Object.keys(value).length))).toEqual({
      "e.g. about 300 an hour, two 8-hour shifts": { perHour: 300 },
      "e.g. about 200 orders an hour, two shifts": { perHour: 200 },
      "e.g. about 300 pieces an hour, 8 hours a day": { perHour: 300 },
      "e.g. about 12 cases a minute, two shifts": { perHour: 720 },
      "e.g. about 20 trays a minute, one shift": { perHour: 1200 },
      "e.g. about 150 totes an hour, two shifts": { perHour: 150 },
      "e.g. about 600 items an hour, two shifts": { perHour: 600 },
      "e.g. about 800 cartons an hour, two hours a trailer": { perHour: 800 },
    });
    // With "e.g." left in, the same.
    for (const hint of hints) expect(read(hint)).toEqual(got[hint]);
  });

  // A spelled number that ends a compound is not a headcount on its own: "twenty-five workers" is not 5.
  it.each(["twenty-five workers pack orders", "twenty five workers pack orders", "a hundred and five workers",
    "thirty-two packers", "forty two people"])(
    "reads no people from the tail of a spelled compound: %j", words => expect(read(words)).toEqual({}));

  it.each(["two to three workers pack orders", "two or three workers", "two-three workers", "between two and four workers",
    "2 to three workers", "three to 5 workers pack orders", "two or 3 workers"])(
    "reads no people from a range with a spelled number: %j", words => expect(read(words)).toEqual({}));

  it("marks people unclear for a spelled range and keeps the other boxes", () => {
    expect(read("two to three workers, 40 hours a week")).toEqual({ weekHours: 40 });
    expect(read("three workers", "two or 3 workers")).toEqual({});
  });

  it.each([["three workers pack orders", 3], ["a team of four", 4], ["twenty workers", 20], ["one person", 1], ["2 people", 2]])(
    "still reads whole spelled and written counts: %j", (words, people) => expect(read(words)).toEqual({ people }));

  // A wage named with a money word is never a pace: "We pay 18 gross per hour" is pay.
  it.each(["We pay 18 gross per hour", "We pay 18 net per hour", "they get 18 flat per hour", "18 base an hour for each packer",
    "18 pretax an hour", "18 total per hour", "18 cash an hour", "18 wage per hour", "18 tips an hour", "18 bonus an hour",
    "18 overtime an hour", "18 plus an hour", "18 starting an hour", "18 hourly per hour", "18 pay per hour",
    "18 salary per hour", "18 wages per hour"])(
    "never reads a money word as the thing counted: %j", words => expect(read(words)).toEqual({}));

  it.each(["18 euros an hour", "18 euro per hour", "18 eur/hr", "20 quid an hour", "18 gbp an hour", "25 cad per hour",
    "25 aud per hour", "300 pesos an hour", "500 rupees an hour", "2000 yen an hour", "150 yuan an hour", "900 pence an hour"])(
    "never reads a currency name as the thing counted: %j", words => expect(read(words)).toEqual({}));

  it.each(["18 p/h", "200 p/h", "200 ab an hour"])(
    "reads no pace when the thing counted is shorter than 3 letters: %j", words => expect(read(words)).toEqual({}));

  it("reads a 3-letter thing", () => expect(read("about 200 pcs an hour")).toEqual({ perHour: 200 }));

  it.each(["we pay about 18 widgets per hour", "we pay 18 widgets an hour", "they earn 25 boxes an hour", "wages: 20 units an hour",
    "paid 19 orders per hour", "salary is 30 cases an hour"])(
    "reads no pace for a thing just after a pay word: %j", words => expect(read(words)).toEqual({}));

  it.each([
    ["we pay 2 people to pack 200 orders an hour", { people: 2, perHour: 200 }],
    ["we pay them to pack 200 orders an hour", { perHour: 200 }],
    ["2 people pack about 200 orders an hour, 80 hours a week", { people: 2, perHour: 200, weekHours: 80 }],
    ["We pack 200 orders an hour and pay $17 an hour", { perHour: 200 }],
    ["pick rate of 200 cases an hour", { perHour: 200 }],
  ])("still reads the pace beside pay words: %j", (words, expected) => expect(read(words)).toEqual(expected));

  // With nothing named, a small number an hour is as likely pay as pace.
  it.each([["18 an hour", {}], ["25/hr", {}], ["starting at 18 an hour", {}], ["18 an hour, 40 hours a week", { weekHours: 40 }],
    ["100 an hour", {}], ["12 a minute", {}], ["about 101 an hour", { perHour: 101 }], ["about 300 an hour", { perHour: 300 }],
    ["200/hr", { perHour: 200 }], ["about 12 cases a minute", { perHour: 720 }]])(
    "reads a bare number an hour only above 100: %j", (words, expected) => expect(read(words)).toEqual(expected));

  it("reads nothing from the example starters and the home box's sentences", () => {
    for (const words of [...JOB_EXAMPLES.map(example => example.starter), ...TYPED_STARTERS]) expect(read(words)).toEqual({});
  });
});

// The pace box is the team's pace. A pace said for each worker is not it, and multiplying it by the crew would be a guess.
describe("a pace said per worker", () => {
  it.each(["4 workers pack 50 orders an hour each, 40 hours a week.", "4 packers, 50 orders an hour per person, 40 hours a week.",
    "4 workers each pack 50 orders an hour, 40 hours a week.", "Each of our 4 packers packs 50 orders an hour, 40 hours a week.",
    "4 pickers, every picker does 50 picks an hour, 40 hours a week", "4 workers, 50 orders per hour for each worker, 40 hours a week",
    "4 people, per person about 50 orders an hour, 40 hours a week", "4 people, 50 orders an hour apiece, 40 hours a week",
    "4 workers, 50 orders an hour a person, 40 hours a week"])("leaves the pace empty and keeps the rest: %j", words =>
    expect(read(words)).toEqual({ people: 4, weekHours: 40 }));

  it.each([
    ["2 people pack about 200 orders an hour, 80 hours a week", { people: 2, perHour: 200, weekHours: 80 }],
    ["put a slip in each box, 200 orders an hour", { perHour: 200 }], ["Label each item. 200 orders an hour.", { perHour: 200 }],
    ["200 orders an hour, each order has 3 items", { perHour: 200 }], ["200 orders an hour each day", { perHour: 200 }],
    ["Each order gets a slip, we ship 200 orders an hour", { perHour: 200 }], ["one person packs 40 orders an hour", { people: 1, perHour: 40 }],
    ["300 parcels an hour, a person checks each one", { perHour: 300 }],
    ["Every worker wears a vest. We ship 200 orders an hour.", { perHour: 200 }],
  ])("still reads %j", (words, numbers) => expect(read(words)).toEqual(numbers));
});
