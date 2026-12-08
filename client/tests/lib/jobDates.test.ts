import { describe, expect, it } from "vitest";
import {
  JOB_END_DATE_FIELD, JOB_START_DATE_FIELD, factsWithStartTiming, formatJobDate, hasJobDates, isIsoDate, jobDatesInWords, jobDatesOf,
  parseJobDates, timingFromStart,
} from "@/lib/jobDates";
import { jobFactLabel } from "@/lib/jobFacts";

// Owner, 2026-12-08: the job carries actual dates, optional, to make deployments with companies easier to start.
describe("a job's dates", () => {
  it("reads only real calendar dates written YYYY-MM-DD", () => {
    for (const good of ["2027-01-05", "2028-02-29", "2026-12-31"]) expect(isIsoDate(good), good).toBe(true);
    for (const bad of ["2027-02-29", "2027-13-01", "2027-00-10", "5 Jan 2027", "2027-1-5", "01/05/2027", "", "2027-01-05T00:00:00Z", 20270105, null, undefined])
      expect(isIsoDate(bad), String(bad)).toBe(false);
  });

  it("parses both, one, or none, with an empty value as none", () => {
    expect(parseJobDates(undefined)).toEqual({ ok: true, dates: { start: null, end: null } });
    expect(parseJobDates({})).toEqual({ ok: true, dates: { start: null, end: null } });
    expect(parseJobDates({ start: "", end: "" })).toEqual({ ok: true, dates: { start: null, end: null } });
    expect(parseJobDates({ start: "2027-01-05" })).toEqual({ ok: true, dates: { start: "2027-01-05", end: null } });
    expect(parseJobDates({ end: "2027-02-02" })).toEqual({ ok: true, dates: { start: null, end: "2027-02-02" } });
    expect(parseJobDates({ start: "2027-01-05", end: "2027-02-02" })).toEqual({ ok: true, dates: { start: "2027-01-05", end: "2027-02-02" } });
    // An end on the start day is fine.
    expect(parseJobDates({ start: "2027-01-05", end: "2027-01-05" }).ok).toBe(true);
  });

  it("refuses a bad format, another field, and an end before the start, and nothing else", () => {
    expect(parseJobDates({ start: "5 Jan 2027" })).toEqual({ ok: false, reason: "format" });
    expect(parseJobDates({ start: "2027-02-30" })).toEqual({ ok: false, reason: "format" });
    expect(parseJobDates({ start: 20270105 })).toEqual({ ok: false, reason: "format" });
    expect(parseJobDates({ start: "2027-01-05", budget: "x" })).toEqual({ ok: false, reason: "format" });
    expect(parseJobDates("2027-01-05")).toEqual({ ok: false, reason: "format" });
    expect(parseJobDates([])).toEqual({ ok: false, reason: "format" });
    expect(parseJobDates({ start: "2027-02-02", end: "2027-01-05" })).toEqual({ ok: false, reason: "order" });
    // No other gate: a start in the past or far away is the site's own words.
    expect(parseJobDates({ start: "2019-01-01", end: "2090-01-01" }).ok).toBe(true);
  });

  it("is read from the job's record, well-formed only, with an end before the start dropped", () => {
    expect(jobDatesOf(null)).toBeNull();
    expect(jobDatesOf({})).toBeNull();
    expect(jobDatesOf({ [JOB_START_DATE_FIELD]: "2027-01-05", [JOB_END_DATE_FIELD]: "2027-02-02" })).toEqual({ start: "2027-01-05", end: "2027-02-02" });
    expect(jobDatesOf({ [JOB_START_DATE_FIELD]: "2027-01-05" })).toEqual({ start: "2027-01-05", end: null });
    expect(jobDatesOf({ [JOB_END_DATE_FIELD]: "2027-02-02" })).toEqual({ start: null, end: "2027-02-02" });
    expect(jobDatesOf({ [JOB_START_DATE_FIELD]: "soon", [JOB_END_DATE_FIELD]: 5 })).toBeNull();
    expect(jobDatesOf({ [JOB_START_DATE_FIELD]: "2027-02-02", [JOB_END_DATE_FIELD]: "2027-01-05" })).toEqual({ start: "2027-02-02", end: null });
    expect(hasJobDates({ start: null, end: null })).toBe(false);
    expect(hasJobDates({ start: "2027-01-05", end: null })).toBe(true);
  });

  it("says a date and the dates in plain words", () => {
    expect(formatJobDate("2027-01-05")).toBe("5 Jan 2027");
    expect(formatJobDate("2026-12-31")).toBe("31 Dec 2026");
    expect(formatJobDate("not a date")).toBe("not a date");
    expect(jobDatesInWords({ start: "2027-01-05", end: "2027-02-02" })).toEqual({ label: "Dates", value: "5 Jan 2027 to 2 Feb 2027" });
    expect(jobDatesInWords({ start: "2027-01-05", end: null })).toEqual({ label: "Start", value: "5 Jan 2027" });
    expect(jobDatesInWords({ start: null, end: "2027-02-02" })).toEqual({ label: "End", value: "2 Feb 2027" });
    expect(jobDatesInWords({ start: null, end: null })).toBeNull();
    expect(jobDatesInWords(null)).toBeNull();
  });
});

describe("the timing a start date gives, by plain code", () => {
  const today = new Date("2026-12-08T15:00:00Z");

  it("is as soon as possible for a start within 14 days or already past", () => {
    for (const start of ["2026-12-08", "2026-12-22", "2026-11-01"]) expect(timingFromStart(start, today), start).toBe("asap");
    expect(timingFromStart("2026-12-23", today)).toBe("3_months");
  });

  it("is within three months up to 92 days out, and this year later in the same calendar year", () => {
    expect(timingFromStart("2027-03-10", today)).toBe("3_months");
    expect(timingFromStart("2027-03-11", today)).toBeNull();
    expect(timingFromStart("2026-12-31", today)).toBe("3_months");
    expect(timingFromStart("2026-12-08", new Date("2026-03-01T00:00:00Z"))).toBe("this_year");
    expect(timingFromStart("2026-12-08", new Date("2026-06-01T00:00:00Z"))).toBe("this_year");
  });

  it("is none for a start beyond this year, and for no start", () => {
    expect(timingFromStart("2028-06-01", today)).toBeNull();
    expect(timingFromStart(null, today)).toBeNull();
    expect(timingFromStart("soon", today)).toBeNull();
  });

  it("only ever gives a code the quick question offers", () => {
    for (const start of ["2026-12-08", "2027-02-01", "2026-12-30"]) {
      const code = timingFromStart(start, today);
      if (code) expect(jobFactLabel("timing", code)).not.toBeNull();
    }
  });

  it("replaces the tapped answer with the one the start date gives, and writes nothing back", () => {
    const tapped = { timing: "just_looking", funding: "approved", updatedAtIso: "2026-12-01T10:00:00.000Z" };
    const read = factsWithStartTiming(tapped, { start: "2026-12-20", end: null }, today);
    expect(read).toMatchObject({ timing: "asap", funding: "approved" });
    expect(tapped.timing).toBe("just_looking");
    // No answers at all still gives the date's bucket.
    expect(factsWithStartTiming(null, { start: "2027-02-01", end: null }, today)?.timing).toBe("3_months");
    // No start date leaves the answers alone, an end alone too.
    expect(factsWithStartTiming(tapped, null, today)?.timing).toBe("just_looking");
    expect(factsWithStartTiming(tapped, { start: null, end: "2027-03-01" }, today)?.timing).toBe("just_looking");
    expect(factsWithStartTiming(null, null, today)).toBeNull();
    // A start beyond this year gives no bucket and drops a stale tapped one, so the dates alone say when.
    expect(factsWithStartTiming(tapped, { start: "2029-01-01", end: null }, today)?.timing).toBeUndefined();
  });
});
