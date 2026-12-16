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

  it("reads nothing from the example starters and the home box's sentences", () => {
    for (const words of [...JOB_EXAMPLES.map(example => example.starter), ...TYPED_STARTERS]) expect(read(words)).toEqual({});
  });
});
