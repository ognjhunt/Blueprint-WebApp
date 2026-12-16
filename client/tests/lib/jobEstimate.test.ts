/**
 * The estimate a site sees before it posts (owner, 2026-12-16), against the kit's one example: one person packing orders,
 * 40 hours a week, 25 an hour, 40 orders an hour, and three example companies.
 */
import { describe, expect, it } from "vitest";
import {
  EXAMPLE_NUMBERS, EXAMPLE_PAY_BY_KIND, breakEvenAnHour, exampleNumbersFor, numbersWithExample, showsExampleNumbers, breakEvenAnItem, hoursAMonth, itemNoun, offerAMonth, ownRateAMonth, perHourLabel, robotsNeeded,
  savingAMonth, savingInWords, todayAMonth, usd, usdCents, type EstimateNumbers,
} from "@/lib/jobEstimate";
import { PILOT_OFFER_JOB_TYPES, type PilotOfferTerms, type PilotSitePays, type FleetRobot } from "@/lib/pilotOffers";

/** The kit's worked example, as a person would type it (the boxes' own starting numbers are tested below). */
const EXAMPLE: EstimateNumbers = { people: 1, weekHours: 40, payAnHour: 25, perHour: 40 };
const terms = (sitePays: PilotSitePays, more: Partial<PilotOfferTerms> = {}): PilotOfferTerms =>
  ({ sitePays, siteProvides: [], afterPilot: "per_hour", ...more });
const fleet = (...rates: FleetRobot["rates"][]): FleetRobot[] => rates.map(r => ({ kind: "humanoid", rates: r }));

const COMPANY_A = terms({ kind: "by_robot" }, { fleet: fleet({ hour: 18 }), itemsPerHour: 45 });
const COMPANY_B = terms({ kind: "per_item", low: 0.46, high: 0.46, setUp: 1_500 }, { itemsPerHour: 50 });
const COMPANY_C = terms({ kind: "by_robot" }, { fleet: fleet({ month: 2_900 }), itemsPerHour: 30 });

describe("the site's own figures", () => {
  it("reproduces the example: 4,333 a month today, break-even 25.00 an hour and 0.63 an order", () => {
    expect(hoursAMonth(40)).toBeCloseTo(173.333, 3);
    expect(usd(todayAMonth(EXAMPLE)!)).toBe("$4,333");
    expect(usdCents(breakEvenAnHour(EXAMPLE)!)).toBe("$25.00");
    expect(usdCents(breakEvenAnItem(EXAMPLE)!)).toBe("$0.63");
  });

  it("gives null for a blank, zero, negative or not-a-number input", () => {
    for (const bad of [null, 0, -1, Number.NaN, Infinity]) {
      expect(todayAMonth({ ...EXAMPLE, people: bad })).toBeNull();
      expect(todayAMonth({ ...EXAMPLE, weekHours: bad })).toBeNull();
      expect(todayAMonth({ ...EXAMPLE, payAnHour: bad })).toBeNull();
      expect(breakEvenAnHour({ ...EXAMPLE, payAnHour: bad })).toBeNull();
      expect(breakEvenAnItem({ ...EXAMPLE, perHour: bad })).toBeNull();
    }
    // Break-even an hour does not need the hours or the rate.
    expect(breakEvenAnHour({ ...EXAMPLE, weekHours: null, perHour: null })).toBe(25);
  });

  it("counts robots from the job's rate and the robot's pace, one when either is not known", () => {
    expect(robotsNeeded(40, 45)).toBe(1);
    expect(robotsNeeded(40, 30)).toBe(2);
    expect(robotsNeeded(90, 45)).toBe(2);
    expect(robotsNeeded(1, 1_000)).toBe(1);
    expect(robotsNeeded(null, 45)).toBe(1);
    expect(robotsNeeded(40)).toBe(1);
    expect(robotsNeeded(40, 0)).toBe(1);
    expect(robotsNeeded(Number.NaN, 30)).toBe(1);
  });
});

describe("the three example companies", () => {
  const today = todayAMonth(EXAMPLE);

  it("Company A, 18 an hour, pace 45: 1 robot, 3,120 a month, saves 1,213 a month (14,560 a year)", () => {
    const figure = offerAMonth(COMPANY_A, EXAMPLE)!;
    expect(figure.robots).toBe(1);
    expect(usd(figure.low)).toBe("$3,120");
    const saving = savingAMonth(today, figure)!;
    expect(savingInWords(saving)).toEqual({ words: "Saves $1,213 a month", tone: "saves" });
    expect(usd(saving.low * 12)).toBe("$14,560");
  });

  it("Company B, 0.46 an order: 3,189 a month, saves 1,144", () => {
    const figure = offerAMonth(COMPANY_B, EXAMPLE)!;
    expect(usd(figure.low)).toBe("$3,189");
    expect(savingInWords(savingAMonth(today, figure)!).words).toBe("Saves $1,144 a month");
  });

  it("Company C, 2,900 a month a robot, pace 30: 2 robots, 5,800, costs 1,467 more", () => {
    const figure = offerAMonth(COMPANY_C, EXAMPLE)!;
    expect(figure).toEqual({ low: 5_800, high: 5_800, robots: 2 });
    expect(savingInWords(savingAMonth(today, figure)!)).toEqual({ words: "Costs $1,467 more a month", tone: "costs" });
  });
});

describe("offerAMonth by the way the site pays", () => {
  it("by_robot: hourly, else weekly, else monthly; a daily rate alone gives none; least and most across the fleet", () => {
    const mixed = terms({ kind: "by_robot" }, { fleet: fleet({ hour: 18, week: 999 }, { week: 700, day: 120 }, { month: 2_500 }, { day: 120 }) });
    const figure = offerAMonth(mixed, EXAMPLE)!;
    expect(figure.low).toBe(2_500);
    expect(figure.high).toBeCloseTo(18 * hoursAMonth(40), 6);
    expect(offerAMonth(terms({ kind: "by_robot" }, { fleet: fleet({ day: 120 }) }), EXAMPLE)).toBeNull();
    expect(offerAMonth(terms({ kind: "by_robot" }), EXAMPLE)).toBeNull();
    // Hourly needs the hours a week; without them a robot falls back to its weekly or monthly rate.
    expect(offerAMonth(terms({ kind: "by_robot" }, { fleet: fleet({ hour: 18 }) }), { weekHours: null, perHour: 40 })).toBeNull();
    expect(offerAMonth(terms({ kind: "by_robot" }, { fleet: fleet({ hour: 18, month: 3_000 }) }), { weekHours: null, perHour: 40 })!.low)
      .toBe(3_000);
  });

  it("monthly: the company's range as it is, for the job", () => {
    expect(offerAMonth(terms({ kind: "monthly", low: 2_000, high: 3_000 }, { itemsPerHour: 30 }), EXAMPLE))
      .toEqual({ low: 2_000, high: 3_000, robots: 2 });
    expect(offerAMonth(terms({ kind: "monthly", low: 2_000, high: 3_000 }), { weekHours: null, perHour: null }))
      .toEqual({ low: 2_000, high: 3_000, robots: 1 });
  });

  it("per_item: times an hour × hours a month × the range; needs both numbers", () => {
    const figure = offerAMonth(terms({ kind: "per_item", low: 0.4, high: 0.5 }), EXAMPLE)!;
    expect(figure.low).toBeCloseTo(40 * hoursAMonth(40) * 0.4, 6);
    expect(figure.high).toBeCloseTo(40 * hoursAMonth(40) * 0.5, 6);
    expect(offerAMonth(terms({ kind: "per_item", low: 0.4, high: 0.5 }), { weekHours: 40, perHour: null })).toBeNull();
    expect(offerAMonth(terms({ kind: "per_item", low: 0.4, high: 0.5 }), { weekHours: 0, perHour: 40 })).toBeNull();
  });

  it("once, nothing and not stated yet give no monthly figure", () => {
    expect(offerAMonth(terms({ kind: "once", low: 5_000, high: 8_000 }), EXAMPLE)).toBeNull();
    expect(offerAMonth(terms({ kind: "nothing" }), EXAMPLE)).toBeNull();
    expect(offerAMonth(terms({ kind: "after_review" }), EXAMPLE)).toBeNull();
  });
});

describe("the saving in words", () => {
  it("needs both figures", () => {
    expect(savingAMonth(null, { low: 1, high: 2, robots: 1 })).toBeNull();
    expect(savingAMonth(4_000, null)).toBeNull();
    expect(savingAMonth(4_000, { low: 1_000, high: 3_000, robots: 1 })).toEqual({ low: 1_000, high: 3_000 });
  });

  it("says a range that saves, one that costs more, one that straddles, and about the same", () => {
    expect(savingInWords({ low: 1_000, high: 3_000 })).toEqual({ words: "Saves $1,000 to $3,000 a month", tone: "saves" });
    expect(savingInWords({ low: -3_000, high: -1_000 })).toEqual({ words: "Costs $1,000 to $3,000 more a month", tone: "costs" });
    expect(savingInWords({ low: -500, high: 1_200 })).toEqual({ words: "Could save up to $1,200 or cost up to $500 more a month", tone: "mixed" });
    expect(savingInWords({ low: 0.2, high: -0.3 + 0.4 })).toEqual({ words: "Costs about the same", tone: "mixed" });
    expect(savingInWords({ low: 0, high: 800 }).tone).toBe("saves");
    expect(savingInWords({ low: -800, high: 0 }).tone).toBe("costs");
  });

});

describe("formatting and labels", () => {
  it("formats whole dollars and cents", () => {
    expect(usd(4_333.33)).toBe("$4,333");
    expect(usd(0)).toBe("$0");
    expect(usd(-1_466.67)).toBe("-$1,467");
    expect(usd(1_234_567.5)).toBe("$1,234,568");
    expect(usdCents(25)).toBe("$25.00");
    expect(usdCents(0.625)).toBe("$0.63");
    expect(usdCents(1_250.5)).toBe("$1,250.50");
  });

  it("works out a company's own hourly rate for the job's hours", () => {
    const month = ownRateAMonth({ low: 15, high: 20 }, 40);
    expect(usd(month.low)).toBe("$2,600");
    expect(usd(month.high)).toBe("$3,467");
  });

  it("names the thing done each time by kind of job", () => {
    expect(perHourLabel("packing_kitting")).toBe("Orders an hour");
    expect(itemNoun("packing_kitting")).toBe("order");
    expect(itemNoun("palletizing")).toBe("case");
    expect(itemNoun("food_portioning")).toBe("portion");
    expect(perHourLabel(null)).toBe("Times an hour");
    expect(itemNoun(null)).toBe("time");
    expect(itemNoun("other")).toBe("time");
    for (const kind of PILOT_OFFER_JOB_TYPES) expect(perHourLabel(kind)).toMatch(/^[A-Z][a-z]+s an hour$/);
  });
});

describe("the boxes' starting numbers (owner, 2026-12-16: \"BLS pay, empty pace\")", () => {
  const NONE = { people: false, weekHours: false, payAnHour: false, perHour: false };
  it("start at one person, 40 hours a week, the kind's pay and no pace", () => {
    expect(EXAMPLE_PAY_BY_KIND).toEqual({
      packing_kitting: 17, laundry_folding: 17, food_portioning: 17, sorting: 18, pick_and_place: 18, cleaning: 18,
      palletizing: 19, unloading: 19, transport: 19, machine_tending: 20, other: 25,
    });
    for (const kind of PILOT_OFFER_JOB_TYPES) expect(exampleNumbersFor(kind)).toEqual({ people: 1, weekHours: 40, payAnHour: EXAMPLE_PAY_BY_KIND[kind], perHour: null });
    expect(exampleNumbersFor(null)).toEqual({ people: 1, weekHours: 40, payAnHour: 25, perHour: null });
    expect(EXAMPLE_NUMBERS).toEqual(exampleNumbersFor(null));
  });
  it("an untouched number follows the kind; a changed one never moves", () => {
    const stored: EstimateNumbers = { people: 3, weekHours: 40, payAnHour: 22, perHour: 40 };
    expect(numbersWithExample(stored, NONE, "palletizing")).toEqual({ people: 1, weekHours: 40, payAnHour: 19, perHour: null });
    const touched = { ...NONE, people: true, payAnHour: true };
    expect(numbersWithExample(stored, touched, "palletizing")).toEqual({ people: 3, weekHours: 40, payAnHour: 22, perHour: null });
    expect(numbersWithExample(stored, touched, "sorting")).toEqual({ people: 3, weekHours: 40, payAnHour: 22, perHour: null });
    expect(numbersWithExample(stored, { ...NONE, perHour: true }, "machine_tending")).toEqual({ people: 1, weekHours: 40, payAnHour: 20, perHour: 40 });
    // A box the person emptied stays empty.
    expect(numbersWithExample({ ...stored, payAnHour: null }, { ...NONE, payAnHour: true }, "sorting").payAnHour).toBeNull();
    expect(numbersWithExample(null, null, null)).toEqual(EXAMPLE_NUMBERS);
  });
  it("counts as example numbers while people, hours or pay is untouched; the pace never does", () => {
    expect(showsExampleNumbers(NONE)).toBe(true);
    expect(showsExampleNumbers({ ...NONE, people: true, weekHours: true })).toBe(true);
    expect(showsExampleNumbers({ ...NONE, people: true, weekHours: true, payAnHour: true })).toBe(false);
    expect(showsExampleNumbers({ people: true, weekHours: true, payAnHour: false, perHour: true })).toBe(true);
  });
  it("with no pace: no per-item figure, one robot, and no per-item monthly figure", () => {
    const start = exampleNumbersFor("packing_kitting");
    expect(breakEvenAnItem(start)).toBeNull();
    expect(robotsNeeded(start.perHour, 45)).toBe(1);
    expect(offerAMonth(COMPANY_B, start)).toBeNull();
    expect(offerAMonth(COMPANY_A, start)).toEqual({ low: 18 * hoursAMonth(40), high: 18 * hoursAMonth(40), robots: 1 });
  });
});


it("keeps the monthly labor cost when the site clears its pace", () => {
  const n = { ...EXAMPLE, perHour: 50 };
  expect(todayAMonth(n)).toBeCloseTo(4333.33, 2);
  expect(breakEvenAnItem(n)).toBe(0.50);
  expect(todayAMonth({ ...n, perHour: null })).toBe(todayAMonth(n));
  expect(breakEvenAnItem({ ...n, perHour: null })).toBeNull();
});
