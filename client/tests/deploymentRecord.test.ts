/**
 * How a stopped deployment ended (spec 2026-12-09, "Marks"): the two endings, one list of reasons for stopping early, how
 * the two sides' latest stopped marks read together, and the line each side's record adds under a stopped deployment.
 */
import { describe, expect, it } from "vitest";
import {
  PROBLEM_KINDS, PROBLEM_NOTE_MAX, PROBLEM_REPORT_NOTE, PROBLEMS_MAX, sanitizeProblems,
  STOPPED_EARLY_REASONS, STOPPED_ENDINGS, isStoppedEarlyReason, isStoppedEnding, recordedLine, stoppedReading,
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
