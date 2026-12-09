/**
 * How a stopped deployment ended (spec 2026-12-09, "Marks"): the two endings, one list of reasons for stopping early, how
 * the two sides' latest stopped marks read together, and the line each side's record adds under a stopped deployment.
 */
import { describe, expect, it } from "vitest";
import {
  MIN_ANSWERS_SHOWN, REVIEW_COMPANY_STATEMENT, REVIEW_COMPANY_STATEMENT_VERSION, REVIEW_REVEAL_DAYS, REVIEW_SITE_STATEMENT_VERSION,
  REVIEW_COMPANY_STATEMENT_2026_12_09, REVIEW_COMPANY_STATEMENT_2026_12_09_VERSION, REVIEW_COMPANY_VERSIONS_COUNTED, reviewCompanyCounted,
  SUCCESS_RULE_ANSWERS, agreedEndMs, reviewRevealed, reviewRevealedAtMs, reviewSiteStatement, sanitizeDeploymentReviews,
  PROBLEM_KINDS, PROBLEM_NOTE_MAX, PROBLEM_REPORT_NOTE, PROBLEMS_MAX, sanitizeProblems,
  STOPPED_EARLY_REASONS, STOPPED_ENDINGS, isStoppedEarlyReason, isStoppedEnding, recordedLine, stoppedReading, currentStopOf,
} from "@/lib/deploymentRecord";

describe("the lists", () => {
  it("hold the endings and the reasons, word for word", () => {
    expect(STOPPED_ENDINGS).toEqual([{ code: "agreed_length", label: "It ran its agreed length" }, { code: "early", label: "It stopped early" }]);
    expect(STOPPED_EARLY_REASONS.map(reason => [reason.code, reason.label])).toEqual([
      ["not_good_enough", "The robot could not do the job well enough"],
      ["broke_down", "It broke down too often"],
      ["site_conditions", "The site could not give the robot what it needed"],
      ["needs_changed", "The job or the site's needs changed"],
      ["cost", "Cost"],
      ["safety", "A safety concern"],
      ["other", "Something else"]]);
  });

  it("know their own codes only", () => {
    expect(isStoppedEnding("early")).toBe(true);
    expect(isStoppedEnding("agreed_length")).toBe(true);
    expect(isStoppedEnding("late")).toBe(false);
    expect(isStoppedEnding(undefined)).toBe(false);
    expect(isStoppedEarlyReason("broke_down")).toBe(true);
    expect(isStoppedEarlyReason("timing")).toBe(false);
    expect(isStoppedEarlyReason(null)).toBe(false);
  });
});

describe("stoppedReading", () => {
  it("reads the endings that were recorded", () => {
    expect(stoppedReading(null, null)).toBe("stopped");
    expect(stoppedReading({ ending: "agreed_length" }, null)).toBe("finished_as_agreed");
    expect(stoppedReading({ ending: "early" }, { ending: "early", stoppedReason: "cost" })).toBe("stopped_early");
    expect(stoppedReading({ ending: "agreed_length" }, { ending: "early" })).toBe("stopped");
    expect(stoppedReading({}, { ending: "early" })).toBe("stopped_early");
  });

  it("reads Finished as agreed only once the agreed end has passed; before it, Stopped; with no end, as before", () => {
    const endMs = Date.parse("2027-03-04T23:59:59.999Z");
    expect(stoppedReading(null, { ending: "agreed_length" }, { endMs, nowMs: endMs })).toBe("stopped");
    expect(stoppedReading({ ending: "agreed_length" }, { ending: "agreed_length" }, { endMs, nowMs: endMs - 1 })).toBe("stopped");
    expect(stoppedReading(null, { ending: "agreed_length" }, { endMs, nowMs: endMs + 1 })).toBe("finished_as_agreed");
    expect(stoppedReading(null, { ending: "agreed_length" }, { endMs: null, nowMs: 0 })).toBe("finished_as_agreed");
    expect(stoppedReading({ ending: "early" }, null, { endMs, nowMs: endMs - 1 })).toBe("stopped_early");
  });
});

describe("currentStopOf", () => {
  type M = { by: "site" | "company"; state: "robot_on_site" | "robot_working" | "robot_stopped"; atIso: string; ending?: "early" | "agreed_length" };
  const on: M = { by: "company", state: "robot_on_site", atIso: "2026-10-09T00:00:00.000Z" };
  const working: M = { by: "site", state: "robot_working", atIso: "2026-10-14T00:00:00.000Z" };
  const siteEarly: M = { by: "site", state: "robot_stopped", atIso: "2026-11-01T00:00:00.000Z", ending: "early" };
  const resumed: M = { by: "company", state: "robot_working", atIso: "2026-11-03T00:00:00.000Z" };
  const companyAgreed: M = { by: "company", state: "robot_stopped", atIso: "2026-11-10T00:00:00.000Z", ending: "agreed_length" };

  it("reads only the marks after the last mark, of either side, that is not Stopped", () => {
    expect(currentStopOf([])).toEqual([]);
    expect(currentStopOf([on, working])).toEqual([]);
    expect(currentStopOf([on, working, siteEarly])).toEqual([siteEarly]);
    expect(currentStopOf([on, working, siteEarly, resumed])).toEqual([]);
    expect(currentStopOf([on, working, siteEarly, resumed, companyAgreed])).toEqual([companyAgreed]);
    const siteAgreed: M = { ...companyAgreed, by: "site", atIso: "2026-11-11T00:00:00.000Z" };
    expect(currentStopOf([on, working, siteEarly, resumed, companyAgreed, siteAgreed])).toEqual([companyAgreed, siteAgreed]);
  });
});

describe("recordedLine", () => {
  it("says a reason under Stopped early, and nothing without one", () => {
    expect(recordedLine("site", { ending: "early", stoppedReason: "broke_down" }, "stopped_early")).toBe("The site recorded: It broke down too often.");
    expect(recordedLine("company", { ending: "early" }, "stopped_early")).toBeNull();
  });

  it("says the ending, then the reason, under Stopped; nothing for a side with no ending", () => {
    expect(recordedLine("company", { ending: "early", stoppedReason: "cost" }, "stopped")).toBe("The company recorded: It stopped early. Cost.");
    expect(recordedLine("site", { ending: "agreed_length" }, "stopped")).toBe("The site recorded: It ran its agreed length.");
    expect(recordedLine("site", {}, "stopped")).toBeNull();
    expect(recordedLine("company", null, "stopped")).toBeNull();
  });

  it("says nothing under Finished as agreed", () => {
    for (const side of ["site", "company"] as const) {
      expect(recordedLine(side, { ending: "agreed_length" }, "finished_as_agreed")).toBeNull();
      expect(recordedLine(side, { ending: "early", stoppedReason: "cost" }, "finished_as_agreed")).toBeNull();
    }
  });
});

describe("problems", () => {
  const good = { id: "p1", by: "company", kind: "stopped", note: "Arm froze at noon", atIso: "2026-12-10T10:00:00.000Z" };

  it("hold the kinds, the limits and the sentence, word for word", () => {
    expect(PROBLEM_KINDS.map(kind => [kind.code, kind.label])).toEqual([
      ["stopped", "The robot stopped"],
      ["not_meeting_rule", "It is not meeting the success rule"],
      ["damage", "It damaged something"],
      ["safety", "A safety concern"],
      ["site_conditions", "It is not getting what it needs here (space, power, network, access)"],
      ["other", "Something else"]]);
    expect(PROBLEM_NOTE_MAX).toBe(300);
    expect(PROBLEMS_MAX).toBe(30);
    expect(PROBLEM_REPORT_NOTE).toBe("This goes to the other side by email and stays on this page. If someone is hurt or in danger, call emergency services first.");
  });

  it("keeps well-formed problems, oldest first, with their optional fields", () => {
    const later = { id: "p2", by: "site", kind: "damage", atIso: "2026-12-11T10:00:00.000Z", seenAtIso: "2026-12-11T11:00:00.000Z",
      fixedAtIso: "2026-12-12T10:00:00.000Z", fixedBy: "company" };
    expect(sanitizeProblems([later, good])).toEqual([good, later]);
  });

  it("drops an entry with an unknown kind, an unknown side, no id or no atIso", () => {
    const { atIso: _atIso, ...noTime } = good;
    const { id: _id, ...noId } = good;
    expect(sanitizeProblems([{ ...good, kind: "aliens" }, noTime, noId, { ...good, by: "visitor" }, null, "x", good])).toEqual([good]);
  });

  it("cuts nothing: a note over the limit drops the note and keeps the entry", () => {
    const long = "x".repeat(PROBLEM_NOTE_MAX + 1);
    expect(sanitizeProblems([{ ...good, note: long }])).toEqual([{ id: "p1", by: "company", kind: "stopped", atIso: good.atIso }]);
    const full = "y".repeat(PROBLEM_NOTE_MAX);
    expect(sanitizeProblems([{ ...good, note: full }])[0].note).toBe(full);
  });

  it("drops a malformed optional field and keeps the entry", () => {
    expect(sanitizeProblems([{ ...good, seenAtIso: "soon", fixedAtIso: "2026-12-12T10:00:00.000Z", fixedBy: "nobody" }]))
      .toEqual([good]);
  });

  it("returns [] for anything that is not an array, and never throws", () => {
    for (const value of [undefined, null, {}, "problems", 3]) expect(sanitizeProblems(value)).toEqual([]);
  });
});

/* The end questions (spec 2026-12-09, "How it went"). */
describe("the end questions", () => {
  const T = Date.parse("2026-12-20T10:00:00.000Z");
  const DAY = 86_400_000;
  const site = { successRule: "partly", again: "yes", atIso: new Date(T).toISOString(), statementVersion: REVIEW_SITE_STATEMENT_VERSION } as const;
  const company = { again: "no", atIso: new Date(T + DAY).toISOString(), statementVersion: REVIEW_COMPANY_STATEMENT_VERSION } as const;

  it("hold the answers, the thresholds and both statements, word for word", () => {
    expect(SUCCESS_RULE_ANSWERS).toEqual([{ code: "yes", label: "Yes" }, { code: "partly", label: "Partly" }, { code: "no", label: "No" }]);
    expect(MIN_ANSWERS_SHOWN).toBe(3);
    expect(REVIEW_REVEAL_DAYS).toBe(14);
    expect(REVIEW_SITE_STATEMENT_VERSION).toBe("deployment-review-site-2026-12-09.1");
    expect(REVIEW_COMPANY_STATEMENT_VERSION).toBe("deployment-review-company-2026-12-10.1");
    expect(reviewSiteStatement("Robo Co")).toBe("Robo Co sees your answer about the success rule once it has answered too, or after 14 days, "
      + "and its page counts it. We do not show Robo Co your answer about working with it again on its own: its page shows only a count, "
      + "such as \"4 of 6\", once three sites have answered.");
    expect(REVIEW_COMPANY_STATEMENT).toBe("We do not show the site your answer on its own. Companies reading this site's jobs see only a count, such as "
      + "\"4 of 6\", once three companies have answered. You see the site's answer about the success rule once you have answered, or after 14 days.");
    // The 2026-12-09.1 words stay byte for byte, under their own names, for the answers already stored under them.
    expect(REVIEW_COMPANY_STATEMENT_2026_12_09_VERSION).toBe("deployment-review-company-2026-12-09.1");
    expect(REVIEW_COMPANY_STATEMENT_2026_12_09).toBe("We do not show your answer to the site or to anyone else. You see the site's answer about the success rule once you "
      + "have answered, or after 14 days.");
  });

  it("count a company's answer on a site's record only under the 2026-12-10.1 words or later", () => {
    expect([...REVIEW_COMPANY_VERSIONS_COUNTED]).toEqual(["deployment-review-company-2026-12-10.1"]);
    expect(reviewCompanyCounted("deployment-review-company-2026-12-10.1")).toBe(true);
    for (const version of ["deployment-review-company-2026-12-09.1", REVIEW_SITE_STATEMENT_VERSION, "", null, undefined, 1])
      expect(reviewCompanyCounted(version), String(version)).toBe(false);
  });

  it("still read an answer stored under the 2026-12-09.1 words, and reveal by the same rule", () => {
    const old = { ...company, statementVersion: "deployment-review-company-2026-12-09.1" };
    expect(sanitizeDeploymentReviews({ site, company: old })).toEqual({ site, company: old });
    expect(reviewRevealed({ site, company: old }, T + DAY)).toBe(true);
    expect(reviewRevealed({ company: old }, T + DAY)).toBe(false);
    expect(reviewRevealed({ company: old }, T + 15 * DAY)).toBe(true);
  });

  it("reveal nothing when nobody answered", () => {
    expect(reviewRevealed({}, T)).toBe(false);
    expect(reviewRevealed({}, T + 400 * DAY)).toBe(false);
  });

  it("reveal 14 days after the first answer, not a millisecond before", () => {
    expect(reviewRevealed({ site }, T)).toBe(false);
    expect(reviewRevealed({ site }, T + 14 * DAY - 1)).toBe(false);
    expect(reviewRevealed({ site }, T + 14 * DAY)).toBe(true);
    expect(reviewRevealed({ company }, T + DAY + 14 * DAY - 1)).toBe(false);
    expect(reviewRevealed({ company }, T + DAY + 14 * DAY)).toBe(true);
  });

  it("reveal at once when both sides answered", () => {
    expect(reviewRevealed({ site, company }, T + DAY)).toBe(true);
  });

  it("give a side's reveal time: the first moment its answer exists and the answers are revealed", () => {
    const at = (days: number) => new Date(T + days * DAY).toISOString();
    const siteAt = (days: number) => ({ ...site, atIso: at(days) }), companyAt = (days: number) => ({ ...company, atIso: at(days) });
    for (const [side, other] of [["site", "company"], ["company", "site"]] as const) {
      const pair = (own: number | null, theirs: number | null) => ({
        ...(own === null ? {} : { [side]: side === "site" ? siteAt(own) : companyAt(own) }),
        ...(theirs === null ? {} : { [other]: other === "site" ? siteAt(theirs) : companyAt(theirs) }) });
      // A passed reveal time never moves: a late answer from the other side leaves it at day 14.
      expect(reviewRevealedAtMs(pair(0, null), side), side).toBe(T + 14 * DAY);
      expect(reviewRevealedAtMs(pair(0, 30), side), side).toBe(T + 14 * DAY);
      expect(reviewRevealedAtMs(pair(0, 3), side), side).toBe(T + 3 * DAY);
      // An answer is never revealed before it exists.
      expect(reviewRevealedAtMs(pair(30, 0), side), side).toBe(T + 30 * DAY);
      expect(reviewRevealedAtMs(pair(3, 0), side), side).toBe(T + 3 * DAY);
      expect(reviewRevealedAtMs(pair(null, 0), side), side).toBeNull();
      expect(reviewRevealedAtMs({}, side), side).toBeNull();
      // The first moment the side's answer exists and `reviewRevealed` is true.
      for (const [own, theirs] of [[0, null], [0, 30], [0, 3], [30, 0], [3, 0], [0, 14], [14, 0], [5, 5]] as const) {
        const reviews = pair(own, theirs), revealedAt = reviewRevealedAtMs(reviews, side)!;
        // The answers as they stood at a moment: only those given by then.
        const asOf = (ms: number) => Object.fromEntries(Object.entries(reviews).filter(([, answer]) => Date.parse(answer.atIso) <= ms));
        const label = `${side} ${own} ${theirs}`;
        expect(asOf(revealedAt)[side], label).toBeDefined();
        expect(reviewRevealed(asOf(revealedAt), revealedAt), label).toBe(true);
        const before = asOf(revealedAt - 1);
        expect(Boolean(before[side]) && reviewRevealed(before, revealedAt - 1), label).toBe(false);
      }
    }
  });

  it("work out the agreed end from the end date, else the start and the weeks", () => {
    expect(agreedEndMs({ endDate: "2026-12-31" })).toBe(Date.parse("2026-12-31T23:59:59.999Z"));
    expect(agreedEndMs({ startDate: "2026-12-01", endDate: "2026-12-31" })).toBe(Date.parse("2026-12-31T23:59:59.999Z"));
    expect(agreedEndMs({ startDate: "2026-12-01", weeks: 2 })).toBe(Date.parse("2026-12-15T23:59:59.999Z"));
    expect(agreedEndMs({ weeks: 2 })).toBeNull();
    expect(agreedEndMs({})).toBeNull();
    expect(agreedEndMs({ startDate: "2026-12-01" })).toBeNull();
    expect(agreedEndMs({ endDate: "soon" })).toBeNull();
  });

  it("keep well-formed answers only", () => {
    expect(sanitizeDeploymentReviews({ site, company })).toEqual({ site, company });
    expect(sanitizeDeploymentReviews({ site: { ...site, successRule: "maybe" }, company: { ...company, again: "perhaps" } })).toEqual({});
    expect(sanitizeDeploymentReviews({ site: { ...site, atIso: "soon" }, company: { ...company, statementVersion: 3 } })).toEqual({});
    const { successRule: _rule, ...noRule } = site;
    expect(sanitizeDeploymentReviews({ site: noRule, company: { ...company, extra: "x" } })).toEqual({ company });
    for (const value of [undefined, null, [], "x", 3]) expect(sanitizeDeploymentReviews(value)).toEqual({});
  });
});
