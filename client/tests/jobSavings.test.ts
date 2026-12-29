import { describe, expect, it } from "vitest";
import { deployableSetups, trayDailyLimit } from "@/data/deployableSetups";
import { scheduleFor, projectSchedule, requiredActiveHours, type ProductionRun, type Schedule } from "@/lib/jobSavings";

const tray: ProductionRun = { ...deployableSetups[0].tests[0], dailyLimit: trayDailyLimit, unit: "trays" };
const baseline = { quote: "50 trays per hour", unit: "trays", value: 50, period: "hour" as const };
const target = { ...baseline, value: 75, quote: "75 trays per hour" };
const job = scheduleFor(
  { question: null, target, basis: { people: 1, dailyHours: 4, daysPerWeek: 5, pay: 25, payroll: "unknown" } },
  "trays",
);
const estimate = (patch: Partial<Schedule>) => projectSchedule({ ...job, ...patch }, tray);

describe("one station, one active hour per paid hour", () => {
  it.each([
    [0, 800],
    [100, 700],
    [300, 500],
    [500, 300],
  ])("reproduces 40 active hours at %i management", (management, net) => {
    // A synthetic benchmark with one minute of movement per good unit, 2,400 units in an average month.
    const synthetic = {
      unit: "boxes",
      unitsPerHour: 60,
      tries: 20,
      right: 20,
      timing: { activeSeconds: 60, cycleSeconds: 60 },
    };
    const result = projectSchedule({ ...job, volume: (2400 * 12) / 52, period: "week", management }, synthetic);
    expect(result.values.activeHours).toBeCloseTo(40);
    expect(result.values.avoidedHours).toBeCloseTo(40);
    expect(result.scenario.avoided).toBeCloseTo(1000);
    expect(result.scenario.inference).toBeCloseTo(120);
    expect(result.scenario.monthly).toBeCloseTo(net);
    expect(requiredActiveHours(result.values, 13016.5)).toBeCloseTo((13016.5 / 12 + management + 80) / 22);
  });
  it("accounts for yield once and excludes reset time from paid AI time", () => {
    const m = estimate({});
    expect(m.coverage).toMatchObject({ covered: 300, demand: 300 });
    expect(m.values.activeHours).toBeCloseTo((((((300 * 5 * 52) / 12) * 25) / 24) * 18.6) / 3600);
    expect(m.time?.help).toBeCloseTo(34.60648);
    expect(m.time?.freed).toBeCloseTo(34.98264);
    expect(m.scenario.monthly).toBeCloseTo(389.618);
    expect(estimate({ people: 2 }).values.avoidedHours).toEqual(m.values.avoidedHours);
    expect(estimate({ hours: 8 }).coverage).toMatchObject({ demand: 600, covered: 300 });
    expect(estimate({ hours: 8, period: "day", volume: 600 }).coverage?.covered).toBe(372);
    expect(estimate({ availableWeekly: 10 }).coverage?.covered).toBe(150);
    expect(estimate({ volume: 50 }).time?.freed).toBeLessThan(m.time!.freed);
  });
  it("distinguishes supervision, unchanged payroll, and overtime from potential time", () => {
    expect(estimate({ attended: true }).time?.freed).toBeCloseTo(0);
    expect(estimate({ retained: 1 }).time?.freed).toBe(0);
    expect(estimate({ staffing: "unchanged" }).values.avoidedHours).toBe(0);
    expect(estimate({ staffing: "unchanged" }).scenario.monthly).toBeLessThan(0);
    expect(estimate({ staffing: "overtime", overtime: 10 }).values.avoidedHours).toBe(10);
    expect(estimate({ staffing: "overtime", overtime: 80 }).values.avoidedHours).toBeCloseTo(34.98264);
    expect(requiredActiveHours(estimate({ wage: 3 }).values, 13000)).toBeNull();
  });
  it("compares hiring only for incremental volume, including optional paid support without double-counting revenue", () => {
    const s = scheduleFor({ question: null, baseline, target }, "trays");
    expect(s.volume).toBe(50);
    expect(s.additional).toBe(25);
    const extra = estimate({ growth: true, people: null, extra: 10000 });
    expect(extra.time?.freed).toBeCloseTo(34.98264);
    expect(extra.values.avoidedHours).toBeNull();
    expect(extra.values.monthlyLaborHours).toBeNull();
    expect(extra.scenario.monthly).toBeCloseTo(389.618);
    expect(estimate({ growth: true, payForHelp: true }).scenario.monthly).toBeCloseTo(-475.544);
    expect(estimate({ growth: true, payForHelp: true, wage: null }).scenario.monthly).toBeNull();
    expect(estimate({ growth: true, additional: 30 }).time?.freed).toBeCloseTo((34.98264 * 30) / 75);
  });
  it("does not invent missing facts, repeat shifts, use incompatible units or carry a stale estimate", () => {
    expect(scheduleFor({ question: null, baseline, target }, "items").volume).toBeNull();
    expect(estimate({ wage: null }).time?.freed).toBeGreaterThan(0);
    expect(estimate({ days: null }).scenario.monthly).toBeNull();
    expect(estimate({ hours: null }).time).toBeNull();
    expect(projectSchedule(job).time).toBeNull();
    expect(estimate({ management: 1 }).error).toMatch(/100 to 500/);
    expect(estimate({ days: 0 }).scenario.monthly).toBeNull();
    expect(estimate({ days: 7.1 }).time).toBeNull();
    expect(estimate({ period: "week", volume: 1500 }).coverage?.demand).toBe(300);
    expect(estimate({ period: "shift", volume: 300 }).coverage?.demand).toBe(300);
  });
});
