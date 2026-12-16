/**
 * The numbers a site typed that go with its job (owner, 2026-12-16): people, hours a week and times an hour, never the
 * pay; each read as the job-fact band the rest of the code uses.
 */
import { describe, expect, it } from "vitest";
import { JOB_NUMBERS_FIELD, jobNumberBands, jobNumbersOf, parseJobNumbers } from "@/lib/jobNumbers";
import * as server from "../../../server/utils/jobNumbers";
import { JOB_FACT_CHOICES } from "@/lib/jobFacts";
import { HOURS_PER_WEEK_TOP } from "@/lib/jobPreferences";

describe("parseJobNumbers", () => {
  it("reads absent or null as no numbers", () => {
    expect(parseJobNumbers(undefined)).toEqual({ ok: true, numbers: {} });
    expect(parseJobNumbers(null)).toEqual({ ok: true, numbers: {} });
    expect(parseJobNumbers({})).toEqual({ ok: true, numbers: {} });
  });

  it("takes each number in bounds, alone or together, in one key order", () => {
    const parsed = parseJobNumbers({ perHour: 40, weekHours: 37.5, people: 2 });
    expect(parsed).toEqual({ ok: true, numbers: { people: 2, weekHours: 37.5, perHour: 40 } });
    expect(Object.keys((parsed as { numbers: object }).numbers)).toEqual(["people", "weekHours", "perHour"]);
    for (const good of [{ people: 1 }, { people: 1_000 }, { weekHours: 1 }, { weekHours: 168 }, { weekHours: 0.5 + 1 },
      { perHour: 0.1 }, { perHour: 100_000 }, { perHour: 12.75 }])
      expect(parseJobNumbers(good).ok, JSON.stringify(good)).toBe(true);
  });

  it("refuses a number out of bounds or of the wrong kind", () => {
    for (const bad of [{ people: 0 }, { people: 1.5 }, { people: 1_001 }, { people: "2" }, { weekHours: 0.5 }, { weekHours: 40.25 },
      { weekHours: 169 }, { perHour: 0.05 }, { perHour: 100_001 }, { perHour: Number.NaN }, { perHour: Infinity }, { people: null }])
      expect(parseJobNumbers(bad).ok, JSON.stringify(bad)).toBe(false);
  });

  it("refuses any other key, anything about pay included, and anything not a plain object", () => {
    for (const bad of [{ people: 1, payAnHour: 25 }, { pay: 25 }, { wage: 25 }, { people: 1, extra: true }, [1, 2], "1", 7, true])
      expect(parseJobNumbers(bad).ok, JSON.stringify(bad)).toBe(false);
  });
});

describe("jobNumbersOf", () => {
  it("reads the field off a record, and {} for anything malformed", () => {
    expect(jobNumbersOf({ [JOB_NUMBERS_FIELD]: { people: 3, perHour: 40 } })).toEqual({ people: 3, perHour: 40 });
    expect(jobNumbersOf({ [JOB_NUMBERS_FIELD]: { people: 3, payAnHour: 25 } })).toEqual({});
    expect(jobNumbersOf({})).toEqual({});
    expect(jobNumbersOf(null)).toEqual({});
    expect(jobNumbersOf("job")).toEqual({});
  });
});

describe("jobNumberBands", () => {
  const codes = (key: "peopleOnJob" | "hoursPerWeek" | "perHour") => JOB_FACT_CHOICES[key].map(choice => choice.code);

  it("maps people onto the people-on-the-job codes", () => {
    expect([1, 2, 3, 4, 10, 11, 1_000].map(people => jobNumberBands({ people }).peopleOnJob))
      .toEqual(["1", "2_3", "2_3", "4_10", "4_10", "over_10", "over_10"]);
  });

  it("maps hours a week onto the hours codes, within each band's top as the match reads it", () => {
    const hours = [1, 9.5, 10, 19.5, 20, 40, 40.5, 80, 80.5, 168];
    const bands = hours.map(weekHours => jobNumberBands({ weekHours }).hoursPerWeek!);
    expect(bands).toEqual(["under_10", "under_10", "10_to_20", "10_to_20", "20_to_40", "20_to_40", "40_to_80", "40_to_80", "over_80", "over_80"]);
    hours.forEach((weekHours, i) => { const top = HOURS_PER_WEEK_TOP[bands[i]]; if (top !== null) expect(weekHours).toBeLessThanOrEqual(top); });
  });

  it("maps times an hour onto the rate codes with the offer fit's edges", () => {
    expect([0.1, 59.9, 60, 300, 300.5, 100_000].map(perHour => jobNumberBands({ perHour }).perHour))
      .toEqual(["under_60", "under_60", "60_300", "60_300", "over_300", "over_300"]);
  });

  it("uses only codes the job facts know, and gives no band for a number not given or malformed", () => {
    const all = jobNumberBands({ people: 5, weekHours: 30, perHour: 120 });
    expect(codes("peopleOnJob")).toContain(all.peopleOnJob);
    expect(codes("hoursPerWeek")).toContain(all.hoursPerWeek);
    expect(codes("perHour")).toContain(all.perHour);
    expect(jobNumberBands({})).toEqual({});
    expect(jobNumberBands({ people: 0, weekHours: -1, perHour: Number.NaN })).toEqual({});
  });
});

describe("the server's copy", () => {
  it("is the client's own", () => {
    expect(server.parseJobNumbers).toBe(parseJobNumbers);
    expect(server.JOB_NUMBERS_FIELD).toBe("job_numbers");
  });
});
