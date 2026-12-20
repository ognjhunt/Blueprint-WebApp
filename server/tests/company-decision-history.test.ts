// @vitest-environment node
import { describe, expect, it } from "vitest";
import { COMPANY_DECISION_LIMIT, companyBlockersOf, companyDecisionHistoryOf, nextCompanyDecision,
  type CompanyDecision } from "../utils/companyDecisionHistory";

const date = (second: number) => new Date(Date.UTC(2026, 11, 1, 12, 0, second)).toISOString();

describe("private company decisions", () => {
  it("keeps the last known state of an older answer without attributing it to the person or the automatic path", () => {
    const former = { state: "interested", recordedBy: "company", inputs: "Private", firstAnsweredAtIso: date(0), updatedAtIso: date(2) };
    const next = { state: "declined", source: "company", atIso: date(3) } as const;
    expect(nextCompanyDecision(former, next).decisionHistory).toEqual([
      { state: "interested", source: "legacy", atIso: date(2) }, next,
    ]);
    expect(companyDecisionHistoryOf({ ...former, updatedAtIso: null })).toEqual([]);
    expect(companyDecisionHistoryOf(null)).toEqual([]);
  });

  it("keeps only the most recent consecutive changes and ignores repeat submissions", () => {
    let decisionHistory: CompanyDecision[] = [];
    for (let i = 0; i < COMPANY_DECISION_LIMIT + 5; i++) {
      const decision = { state: i % 2 ? "needs_something" : "declined", source: "company", atIso: date(i) } as const;
      decisionHistory = nextCompanyDecision({ decisionHistory }, decision).decisionHistory;
      expect(nextCompanyDecision({ decisionHistory }, { ...decision, atIso: date(i + 1) })).toEqual({ decisionHistory, changed: false });
    }
    expect(decisionHistory).toHaveLength(COMPANY_DECISION_LIMIT);
    expect(decisionHistory[0].atIso).toEqual(date(5));
    expect(decisionHistory.at(-1)?.atIso).toEqual(date(COMPANY_DECISION_LIMIT + 4));
  });

  it("does not copy unexpected keys, impossible offer states, free text or invalid dates", () => {
    const accepted = { state: "interested", source: "asked", atIso: date(0) } as const;
    const submitted = { ...accepted, email: "example@example.test", details: { question: "Private" } };
    expect(nextCompanyDecision(undefined, submitted).decisionHistory).toEqual([accepted]);
    expect(nextCompanyDecision(undefined, { ...accepted, atIso: "Private" }).decisionHistory).toEqual([]);
    expect(companyDecisionHistoryOf({ decisionHistory: [
      submitted, null,
      { ...accepted, source: "Private" }, { ...accepted, state: "Private" }, { ...accepted, atIso: "Private" },
      { ...accepted, state: "declined", source: "auto" }, { ...accepted, atIso: "2026-40-01T00:00:00Z" },
    ] })).toEqual([accepted]);
  });

  it("returns only distinct screened reasons counted for this pair, never a topic or an uncounted model output", () => {
    expect(companyBlockersOf({ lesson: "r:other", counted: ["r:object_varies", "r:timing", "q:timing", "r:object_varies",
      "q:region_not_served", "r:unknown", "r:timing private words", {}, null, 1] })).toEqual(["object_varies", "timing"]);
    expect(companyBlockersOf({ counted: "r:other" })).toEqual([]);
    expect(companyBlockersOf(undefined)).toEqual([]);
  });
});
