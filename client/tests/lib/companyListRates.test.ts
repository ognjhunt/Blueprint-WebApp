import { describe, expect, it } from "vitest";
import { describedNumbersLine, money, paceLine, notJoinedMonthly, notJoinedRateWords, offerRateWords } from "@/lib/companyListRates";
import type { PilotOfferTerms } from "@/lib/pilotOffers";

const terms = (more: Partial<PilotOfferTerms>): PilotOfferTerms => ({ sitePays: { kind: "after_review" }, siteProvides: [], afterPilot: "undecided", ...more });

describe("the company list's lines for a described job (owner, 2026-12-16)", () => {
  it("shows cents only under ten dollars", () => {
    expect(money(0.625)).toBe(`${"$"}0.63`);
    expect(money(25)).toBe(`${"$"}25`);
    expect(money(4333.33)).toBe(`${"$"}4,333`);
  });

  it("leaves out a number the person has not given and names the kind's thing", () => {
    expect(describedNumbersLine({ kind: "palletizing", numbers: { people: 3, weekHours: null, payAnHour: null, perHour: 12 } }))
      .toBe("3 people · 12 cases an hour");
  });

  it("words an offer's rate: Free only when the company chose it, each robot's rates, not stated otherwise", () => {
    expect(offerRateWords(terms({ sitePays: { kind: "nothing" } }))).toBe("Free");
    expect(offerRateWords(terms({}))).toBe("Determined after reviewing the job");
    expect(offerRateWords(terms({ sitePays: { kind: "by_robot" }, fleet: [{ kind: "arm", name: "Arm One", rates: { hour: 18 } },
      { kind: "humanoid", rates: { month: 2900 } }] }))).toBe(`Arm One: ${"$"}18 an hour; Humanoid: ${"$"}2,900 a month`);
  });

  it("counts at least a company's minimum hours, and gives no hourly figure without hours a week", () => {
    const rate = { low: 14, high: 18, unit: "hour" as const, minHoursAMonth: 80, setUp: 10000 };
    expect(notJoinedRateWords(rate)).toBe(`${"$"}14 to ${"$"}18 an hour · at least 80 hours a month · ${"$"}10,000 set-up once`);
    expect(notJoinedMonthly(rate, { weekHours: 10 })).toBe(`About ${"$"}1,120 to ${"$"}1,440 a month for your job`);
    expect(notJoinedMonthly(rate, { weekHours: null })).toBeNull();
  });

  it("says the robot's pace on its own, with the job's noun when there is one", () => {
    expect(paceLine({ itemsPerHour: 45 }, "packing_kitting")).toBe("Does up to 45 orders an hour");
    expect(paceLine({ itemsPerHour: 1200 }, null)).toBe("Does up to 1,200 an hour");
    expect(paceLine({}, "packing_kitting")).toBeNull();
  });
});
