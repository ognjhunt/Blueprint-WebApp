import { describe, expect, it } from "vitest";
import {
  COMPANY_STATEMENTS_STATEMENT, COMPANY_STATEMENTS_STATEMENT_VERSION, COMPANY_STATEMENTS_VERSIONS_IN_FORCE, FOOTAGE, NOT_STATED, REMOTE_OPERATION,
  RISK_ASSESSMENT, STANDS_BEHIND_HEADING, STANDS_BEHIND_NOTE, STANDS_BEHIND_NUDGE, sanitizeStandsBehind, shownStandsBehind, standsBehindCardLine,
  standsBehindRows,
} from "@/lib/standsBehind";

/**
 * A company's standing statements (spec 2026-12-09, "A company's standing statements"): insurance, who does the risk
 * assessment, what it does if a robot stops, remote operation and camera footage, each the company's own word, shown
 * only under a statement version in force, an insurance month that has passed dropped.
 */
const IN_FORCE = { statementVersion: COMPANY_STATEMENTS_STATEMENT_VERSION };

describe("sanitizeStandsBehind", () => {
  it("keeps known values only", () => {
    expect(sanitizeStandsBehind({ insurance: { validTo: "2027-13" }, riskAssessment: "own_staff", x: 1 })).toEqual({ riskAssessment: "own_staff" });
    expect(sanitizeStandsBehind({ remoteOperation: "when_stuck", footage: "nope" })).toEqual({ remoteOperation: "when_stuck" });
    expect(sanitizeStandsBehind({ insurance: { validTo: "2027-06" }, ifItStops: { answer: "within_2_hours", onSite: "nope" } }))
      .toEqual({ insurance: { validTo: "2027-06" }, ifItStops: { answer: "within_2_hours" } });
    expect(sanitizeStandsBehind({ insurance: { validTo: "2027-00" } })).toEqual({});
    expect(sanitizeStandsBehind({ insurance: { validTo: "27-06" } })).toEqual({});
    expect(sanitizeStandsBehind({ ifItStops: {} })).toEqual({});
    for (const value of [null, undefined, "x", 3, []]) expect(sanitizeStandsBehind(value)).toEqual({});
    // The record's own bookkeeping never leaves.
    expect(sanitizeStandsBehind({ footage: "not_kept", savedByUid: "u", savedAtIso: "2026-12-09T00:00:00.000Z", ...IN_FORCE }))
      .toEqual({ footage: "not_kept" });
  });
});

describe("shownStandsBehind", () => {
  it("keeps insurance through the last day of its month, UTC, and drops it from the first of the next", () => {
    const stored = { insurance: { validTo: "2027-06" }, ...IN_FORCE };
    expect(shownStandsBehind(stored, Date.UTC(2027, 5, 30, 23, 59, 59, 999))).toEqual({ insurance: { validTo: "2027-06" } });
    expect(shownStandsBehind(stored, Date.UTC(2027, 6, 1))).toEqual({});
    expect(shownStandsBehind({ ...stored, footage: "may_train" }, Date.UTC(2027, 6, 1))).toEqual({ footage: "may_train" });
  });

  it("shows nothing under an unknown or missing statement version", () => {
    const now = Date.UTC(2026, 11, 9);
    expect(shownStandsBehind({ riskAssessment: "own_staff" }, now)).toEqual({});
    expect(shownStandsBehind({ riskAssessment: "own_staff", statementVersion: "company-statements-2026-01-01.0" }, now)).toEqual({});
    expect(shownStandsBehind(undefined, now)).toEqual({});
    expect(shownStandsBehind({ riskAssessment: "own_staff", ...IN_FORCE }, now)).toEqual({ riskAssessment: "own_staff" });
    expect([...COMPANY_STATEMENTS_VERSIONS_IN_FORCE]).toEqual(["company-statements-2026-12-09.1", "company-statements-2026-12-15.2"]);
    // A record saved under `.1` is still shown; one saved under `.2` too.
    expect(shownStandsBehind({ riskAssessment: "own_staff", statementVersion: "company-statements-2026-12-09.1" }, now)).toEqual({ riskAssessment: "own_staff" });
    expect(shownStandsBehind({ riskAssessment: "own_staff", statementVersion: "company-statements-2026-12-15.2" }, now)).toEqual({ riskAssessment: "own_staff" });
  });
});

describe("standsBehindRows", () => {
  it("gives five rows, all not stated, for nothing", () => {
    expect(standsBehindRows({})).toEqual([
      { label: "Insurance", value: NOT_STATED, stated: false },
      { label: "Risk assessment", value: NOT_STATED, stated: false },
      { label: "If a robot stops", value: NOT_STATED, stated: false },
      { label: "Remote operation", value: NOT_STATED, stated: false },
      { label: "Camera footage", value: NOT_STATED, stated: false },
    ]);
    expect(NOT_STATED).toBe("Not stated");
  });

  it("gives the five exact sentences for a full set", () => {
    expect(standsBehindRows({ insurance: { validTo: "2027-06" }, riskAssessment: "outside_assessor",
      ifItStops: { answer: "within_2_hours", onSite: "next_working_day", pay: "not_for_stopped_days" }, remoteOperation: "setup_only",
      footage: "kept_for_job" })).toEqual([
      { label: "Insurance", value: "Says it carries general liability insurance, valid to June 2027.", stated: true },
      { label: "Risk assessment", value: "Done before the robot runs, by an outside assessor the company brings in.", stated: true },
      { label: "If a robot stops", value: "A person answers within 2 hours on working days. On site by the next working day. The site does not pay for days the robot is stopped.", stated: true },
      { label: "Remote operation", value: "A person may operate it from off site during set-up only.", stated: true },
      { label: "Camera footage", value: "Camera footage is kept to run and fix this deployment, and is not used for training.", stated: true },
    ]);
  });

  it("keeps every choice's sentence as the brief gives it", () => {
    expect(RISK_ASSESSMENT.map(item => item.sentence)).toEqual(["Done before the robot runs, by the company's own staff.",
      "Done before the robot runs, by an outside assessor the company brings in.", "Left to the site."]);
    expect(REMOTE_OPERATION.map(item => item.sentence)).toEqual(["The robot runs on its own. No one operates it from off site.",
      "A person may operate it from off site during set-up only.", "A person off site steps in when the robot is stuck.",
      "A person off site operates it for part of the work."]);
    expect(FOOTAGE.map(item => item.sentence)).toEqual(["Camera footage is used only to run the robot and is not kept.",
      "Camera footage is kept to run and fix this deployment, and is not used for training.", "Camera footage may be used to train the company's robots."]);
  });
});

describe("standsBehindCardLine", () => {
  it("says what is stated, then what is not", () => {
    expect(standsBehindCardLine({ insurance: { validTo: "2027-06" }, ifItStops: { answer: "within_2_hours" } }))
      .toBe("Stated: insurance (to Jun 2027), if a robot stops · Not stated: risk assessment, remote operation, camera footage");
    expect(standsBehindCardLine({})).toBe("Not stated: insurance, risk assessment, if a robot stops, remote operation, camera footage");
    expect(standsBehindCardLine({ insurance: { validTo: "2028-01" }, riskAssessment: "left_to_site", ifItStops: { pay: "unchanged" },
      remoteOperation: "none", footage: "not_kept" }))
      .toBe("Stated: insurance (to Jan 2028), risk assessment, if a robot stops, remote operation, camera footage");
  });
});

describe("the words", () => {
  it("are the brief's", () => {
    expect(COMPANY_STATEMENTS_STATEMENT).toBe("By pressing Save, you state that these are true today. They are shown on your company page for anyone to see, and to a site with your offer or your application, as your own statement. Fullshift does not check them.");
    expect(STANDS_BEHIND_HEADING).toBe("Insurance, safety, repairs and cameras");
    expect(STANDS_BEHIND_NOTE).toBe("The company's own statements. Fullshift has not checked them.");
    expect(STANDS_BEHIND_NUDGE).toBe("Sites see 'Not stated' for insurance, safety, repairs and cameras until you fill them in.");
  });
});
