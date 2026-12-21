import { describe, expect, it } from "vitest";
import { describedNumbersLine, notJoinedMonthly, notJoinedRateWords } from "@/lib/companyListRates";
import { ownRateLine } from "@/lib/ownRateLine";

// An hourly rate keeps its cents, as the offer itself shows it; only the sums for a month are whole dollars.
describe("an hourly rate with cents", () => {
  it.each([
    [18.5, 18.5, "At your $18.50 an hour: about $3,207 a month"],
    [18, 18, "At your $18 an hour: about $3,120 a month"],
    [0.4, 0.4, "At your $0.40 an hour: about $69 a month"],
    [17.25, 19.5, "At your $17.25 to $19.50 an hour: about $2,990 to $3,380 a month"],
  ])("a company's own rate %s to %s", (low, high, line) => {
    expect(ownRateLine({ weekHours: 40, ownHourly: { low, high } })).toBe(line);
  });

  it("keeps the cents when the site gave only a band of hours", () => {
    expect(ownRateLine({ weekHoursBand: "under_10", ownHourly: { low: 18.5, high: 18.5 } })).toBe("At your $18.50 an hour: up to about $802 a month");
  });

  it("shows typed pay and a published rate as written, and monthly figures in whole dollars", () => {
    expect(describedNumbersLine({ kind: "packing_kitting", numbers: { people: null, weekHours: null, payAnHour: 18.5, perHour: null } })).toBe("$18.50 an hour");
    expect(notJoinedRateWords({ unit: "hour", low: 14.5, high: 18 } as never)).toBe("$14.50 to $18 an hour");
    expect(notJoinedRateWords({ unit: "month", low: 2900, high: 2900 } as never)).toBe("$2,900 a month");
    expect(notJoinedMonthly({ unit: "hour", low: 14.5, high: 14.5 } as never, { weekHours: 40 })).toBe("About $2,513 a month for your job");
  });
});
