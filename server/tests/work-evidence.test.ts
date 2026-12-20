import { describe, expect, it } from "vitest";
import { FINAL_TERMS_COMPANY_STATEMENT_VERSION, FINAL_TERMS_SITE_STATEMENT_VERSION } from "../../client/src/lib/finalTerms";
import { acceptedOutputComparison, workCriteriaOf } from "../../client/src/lib/workCriteria";
import { agreedWorkEvidenceOf, workEvidenceOf } from "../utils/workEvidence";

describe("the site’s stated work", () => {
  const job_numbers = { people: 2, weekHours: 37.5, perHour: 90 };
  const job_facts = { peopleOnJob: "2_3", hoursPerWeek: "20_to_40", perHour: "60_300" };

  it("keeps current calculator entries separate from baseline output, targets and measured results", () => {
    const brief = { summary: "We pack 720 orders into cartons each shift. We work 8-hour shifts.",
      successCriteria: { successDefinition: "At least 1,000 accepted orders per shift at 99.5% accuracy.",
        cycleTimeSeconds: 25, successRate: 98, unknown: false } };
    expect(workEvidenceOf({ job_numbers, job_facts }, brief)).toEqual({
      numbers: job_numbers, shiftHours: 8, accuracyPct: 99.5, successRatePct: 98, cycleTimeSeconds: 25,
      baseline: { count: 720, unit: "order", period: "shift", good: false },
      target: { count: 1000, unit: "order", period: "shift", good: true },
    });
  });

  it("drops stale, missing and inferred bands independently, and refuses a malformed calculator payload whole", () => {
    expect(workEvidenceOf({ job_numbers })).toEqual({ numbers: {} });
    const changed = { ...job_facts, peopleOnJob: "1", hoursPerWeek: undefined };
    expect(workEvidenceOf({ job_numbers, job_facts: changed })).toEqual({ numbers: { perHour: 90 } });
    const inferred = { ...changed, fromDescription: { perHour: "90 per hour" } };
    expect(workEvidenceOf({ job_numbers, job_facts: inferred })).toEqual({ numbers: {} });
    expect(workEvidenceOf({ job_numbers: { ...job_numbers, pay: 25 }, job_facts })).toEqual({ numbers: {} });
  });

  it("does not resurrect an hourly reading removed or contradicted by the site", () => {
    const brief = { summary: "Currently 140 parts per hour. Goal 240 good parts per hour." };
    for (const record of [{ job_numbers, job_facts }, { job_numbers: { perHour: 140 } }, { job_facts: { perHour: "under_60" } },
      { job_facts: { removedFromDescription: { perHour: "140 parts per hour" } } }]) {
      expect(workEvidenceOf(record, brief).baseline).toBeUndefined();
      expect(workEvidenceOf(record, brief).target).toEqual({ count: 240, period: "hour", unit: "part", good: true });
    }
  });

  it("does not use first-person wording in a success rule as a current baseline", () => {
    expect(workEvidenceOf({}, { successCriteria: { successDefinition: "We pack 800 items per shift." } }))
      .toEqual({ numbers: {} });
  });

  it("reads clear roles in a description without inventing a shift length or assigning a bare number", () => {
    expect(workEvidenceOf({}, { summary: "We sort 1,250 pieces a shift and we want 1,500 pieces a shift." })).toEqual({
      numbers: {}, baseline: { count: 1250, unit: "piece", period: "shift", good: false },
      target: { count: 1500, unit: "piece", period: "shift", good: false },
    });
    expect(workEvidenceOf({}, { summary: "720 cartons per shift." })).toEqual({ numbers: {} });
  });

  it("ignores unknown rules, impossible structured figures, unsubmitted drafts and video estimates", () => {
    const record = { walkthrough_job_estimates: { cycleSeconds: 20 }, job_brief: { doneDraft: "100 orders per hour" } };
    for (const successCriteria of [{ unknown: true, successRate: 90, cycleTimeSeconds: 10, successDefinition: "500 items per hour" },
      { successRate: 101, cycleTimeSeconds: -10 }, { successRate: "99", cycleTimeSeconds: Infinity }]) {
      expect(workEvidenceOf(record, { successCriteria })).toEqual({ numbers: {} });
    }
  });

  it("never emits submitted words, monetary figures, arbitrary nouns, contacts or identifiers", () => {
    const summary = "We pack 80 cartons an hour. Call 555-234-5678 or river@example.org. We pay $35 per hour.";
    const successDefinition = "480 secretwidgets per shift. Budget $60 per robot hour. Customer 302100.";
    expect(workEvidenceOf({ contact: { name: "River" } }, { summary, successCriteria: { successDefinition } }))
      .toEqual({ numbers: {}, baseline: { count: 80, unit: "carton", period: "hour", good: false } });
  });
});

describe("the agreed output, never a proposal or achieved result", () => {
  it("compares like units and explicit good counts only, preserving the agreed period", () => {
    const facts = { accepted: 720, minutes: 480, unit: "order" };
    const compare = (rule: string) => acceptedOutputComparison(workCriteriaOf("", rule), facts);
    expect(compare("90 accepted orders per hour.")).toEqual({ actual: 90, target: 90, period: "hour" });
    expect(compare("720 good orders per eight-hour shift.")).toEqual({ actual: 720, target: 720, period: "shift" });
    for (const rule of ["720 orders per shift", "720 good boxes per shift", "720 good orders per 6-hour shift",
      "720 accepted orders per day", "720 good orders per week", "About 600 accepted orders per hour"]) expect(compare(rule)).toBeNull();
  });
  const terms = { startDate: "2026-12-14", weeks: 4, robots: { count: 1, which: "Arm" }, work: "Sort during 7.5-hour shifts.",
    successRule: "At least 120 good boxes per hour. 98% success rate. 25 seconds per cycle.",
    siteProvides: [], sitePays: { kind: "nothing" }, afterPilot: "undecided" };
  const agreed = { n: 1, terms, sentAtIso: "2026-12-10T00:00:00Z", status: "agreed", agreedAtIso: "2026-12-11T00:00:00Z",
    companyStatementVersion: FINAL_TERMS_COMPANY_STATEMENT_VERSION, siteStatementVersion: FINAL_TERMS_SITE_STATEMENT_VERSION };

  it("uses exactly the same rule interpretation on both sides and skips other versions", () => {
    const later = { ...agreed, n: 2, status: "open", terms: { ...terms, successRule: "600 good boxes per hour" } };
    const criteria = agreedWorkEvidenceOf({ finalTerms: { versions: [agreed, later] } });
    expect(criteria).toEqual(workCriteriaOf(terms.work, terms.successRule));
    expect(criteria).toEqual({ target: { count: 120, unit: "box", period: "hour", good: true },
      shiftHours: 7.5, successRatePct: 98, cycleTimeSeconds: 25 });
  });

  it("preserves count, scope and independently stated quality without converting the stated period", () => {
    expect(workCriteriaOf("Pack cartons.", "720 accepted cartons per 6.5-hour shift. Accuracy: 99%. Cycle time: 30s."))
      .toEqual({ target: { count: 720, unit: "carton", period: "shift", good: true }, shiftHours: 6.5, accuracyPct: 99,
        cycleTimeSeconds: 30 });
    expect(workCriteriaOf("Move trays.", "12 trays/min. Success rate of 99.8%."))
      .toEqual({ target: { count: 12, unit: "tray", period: "minute", good: false }, successRatePct: 99.8 });
  });

  it("skips cancellations, missing assent, invalid terms, and all unaccepted versions", () => {
    for (const patch of [{ status: "withdrawn" }, { status: "declined" }, { status: "open" }, { agreedAtIso: null },
      { terms: { successRule: terms.successRule } }, { siteStatementVersion: undefined }]) {
      expect(agreedWorkEvidenceOf({ finalTerms: { versions: [{ ...agreed, ...patch }] } })).toEqual({});
    }
    expect(agreedWorkEvidenceOf({ cancelledAtIso: agreed.agreedAtIso, finalTerms: { versions: [agreed] } })).toEqual({});
  });

  it.each(["50 to 100 orders per shift", "100–200 items per day", "200 or 300 parts per hour",
    "Up to 150 items per hour", "Could we do 60 items per minute?", "2.5 boxes per shift", "1,2 boxes per minute",
    "200 parts per hour per worker", "The proposal was 120 parts per hour", "0 cartons per day", "9999999 items per day",
    "99% uptime", "98–99% accuracy", "We currently pack 30 boxes/hour", "We do not need 300 parts per hour",
    "Budget $35 per hour", "8–10 hour shifts", "25-hour shift", "8 hours per day", "24/7", "99% good",
    "9 of 10 parts per hour", "Pack 2 cases of 60 bottles per shift", "Reject 10 orders per shift",
    "Call 555 123 4567 boxes per hour", "100 units per 28-hour shift", "Current accuracy: 95%"])(
    "does not invent criteria from %s", rule => expect(workCriteriaOf("", rule)).toEqual({}));

  it("discards conflicting figures without losing unrelated criteria or treating duplicates as conflicts", () => {
    expect(workCriteriaOf("8-hour shifts", "10-hour shift. 100 orders a day. 150 orders a day. 97% accuracy. 97% accuracy."))
      .toEqual({ accuracyPct: 97 });
    expect(workEvidenceOf(null, { successCriteria: { successRate: 98, successDefinition: "99% success rate" } }))
      .toEqual({ numbers: {} });
  });
});
