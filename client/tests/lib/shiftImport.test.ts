import { describe, expect, it } from "vitest";
import { shiftFactsError } from "@/lib/deploymentShifts";
import { parseShiftImport, SHIFT_IMPORT_EXAMPLE, SHIFT_IMPORT_LIMIT } from "@/lib/shiftImport";

describe("one shift from an existing report", () => {
  it("parses the example, including the local calendar date", () => {
    const result = parseShiftImport(SHIFT_IMPORT_EXAMPLE);
    expect(result).toEqual({ date: "2026-12-10", shift: 1, facts: {
      minutes: 480, accepted: 720, unit: "order", rejects: 3, downtimeMinutes: 12,
    }, warnings: [] });
    expect(shiftFactsError(result.facts)).toBeNull();
  });

  it("handles quoted CSV, escaped quotes, thousands and a BOM without retaining notes", () => {
    const result = parseShiftImport('\uFEFF"Shift Date","Scheduled hours","Boxes accepted",Notes,Rejected\r\n' +
      '"2024-02-29",7.5,"1,200","Jamie, ""example""",0\r\n');
    expect(result).toEqual({ date: "2024-02-29", facts: { minutes: 450, accepted: 1200, unit: "box", rejects: 0 },
      warnings: ["Unrecognized fields were skipped."] });
  });

  it("imports TSV or semicolon-separated exports and leaves missing fields missing", () => {
    for (const separator of ["\t", ";"]) {
      const input = "shift_no|duration (min)|units accepted|downtime (min)|interventions|rejects\n2|350|0|350|0|";
      expect(parseShiftImport(input.replaceAll("|", separator))).toEqual({ shift: 2, warnings: [],
        facts: { minutes: 350, accepted: 0, downtimeMinutes: 350, interventions: 0 } });
    }
  });

  it("reads labeled statements, explicitly given units of time and counts on either side", () => {
    const result = parseShiftImport("Scheduled shift: 8 hours\n720 accepted orders, 3 rejected orders; 0 interventions\n" +
      "Human assistance: 15 min; Equipment downtime: 0 minutes; setup 2h; prep 0.5h; crew count: 2; 4 crew hours.");
    expect(result).toEqual({ facts: { minutes: 480, accepted: 720, unit: "order", rejects: 3, interventions: 0,
      assistanceMinutes: 15, downtimeMinutes: 0, setupMinutes: 120, prepMinutes: 30, crew: 2, crewMinutes: 240 }, warnings: [] });
  });

  it("does not add, subtract or infer output from other counts", () => {
    const result = parseShiftImport("742 cycles; accepted robot-completed orders: 720; additional orders completed manually: 5");
    expect(result.facts).toEqual({ accepted: 720, manual: 5, unit: "order" });
    expect(result.warnings.join(" ")).toMatch(/exclude/);
    const partial = parseShiftImport("8 hour shift; cycles: 742; gross: 725; completed by hand: 5; target: 900; shipped: 725");
    expect(partial.facts).toEqual({ minutes: 480, manual: 5 });
    expect(partial.warnings.length).toBeGreaterThan(0);
  });

  it("takes only permitted fields from a flat JSON record, without remembering identifiers or claimed payment", () => {
    const result = parseShiftImport(JSON.stringify({ accepted: 32, crew: 1, service: "remote", testUnits: 50, testPassed: 40,
      setupMinutes: 3, prepMinutes: 20, assistanceMinutes: 4, minutes: 100, paid: "yes", proof: "both_records", repeat: "yes",
      notes: "John, 13:15", operatorEmail: "j@example.test", amount: 40000, constructor: "no", ["__proto__"]: "x" }));
    expect(result).toEqual({ facts: { accepted: 32, crew: 1, service: "remote", testUnits: 50, testPassed: 40,
      setupMinutes: 3, prepMinutes: 20, assistanceMinutes: 4, minutes: 100 }, warnings: ["Unrecognized fields were skipped."] });
  });

  it("keeps valid fields while dropping invalid or conflicting figures", () => {
    const result = parseShiftImport("minutes: 30; accepted: 12; good units: 13; accepted: 12; rejects: 0; " +
      "assistance: 45m; downtime: 40m; crew: 0; setup: 3; tests passed: 11; test units: 10");
    expect(result.facts).toEqual({ minutes: 30, rejects: 0, testUnits: 10 });
    expect(result.warnings.length).toBeGreaterThan(0);
    expect(parseShiftImport("Minutes: 30; accepted orders: 15; rejected boxes: 4").facts).toEqual({ minutes: 30 });
    expect(parseShiftImport("minutes: 30; accepted: 0; good units: 0").facts).toEqual({ minutes: 30, accepted: 0 });
    expect(parseShiftImport("8-hour shift, accepted: 1,200, 5 rejects").facts).toEqual({ minutes: 480, accepted: 1200, rejects: 5 });
    expect(parseShiftImport("8-hour shift, 1,200 accepted orders").facts).toEqual({ minutes: 480, accepted: 1200, unit: "order" });
    expect(parseShiftImport("8-hour shift, accepted: 1, 200").facts).toEqual({ minutes: 480 });
  });

  it("rejects malformed, oversized and ambiguous inputs without echoing any content", () => {
    for (const input of [
      "", "abc", "date: 2026-02-29; accepted: 2", "shift: 7; accepted: 2", "2026-12-01", "shift: 1; shift: 2; accepted: 2",
      '["accepted", 44]', '{"accepted":2,"accepted":4}', '{"accepted":2,"other":[{}]}', '{"accepted": 2',
      "minutes,accepted\n60,10\n60,20", 'accepted,minutes\n"10,11', 'accepted,minutes\n"10"a,11', "minutes,accepted\n3,1,2",
      "date: 2026-01-01\naccepted:51\ndate: 2026-01-01\nminutes:480",
      'accepted,minutes\n"=3+5",=11', "minutes: 1.25; accepted: $23; setup: 7; downtime hours: 4 minutes",
      "accepted: -34; rejects: 5.2; crew: 101; interventions: 10000001; testPassed: 4; prep hours: 169",
      "minutes: 15; " + "x".repeat(SHIFT_IMPORT_LIMIT),
    ]) {
      expect(parseShiftImport(input)).toEqual({ facts: {}, warnings: [expect.any(String)] });
    }
  });
});
