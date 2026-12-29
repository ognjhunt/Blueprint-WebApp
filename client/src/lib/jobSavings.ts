import type { JobAdvice, OutputTarget } from "./jobAdvice";
import { activeRate, blankEconomics, businessCase, type Economics } from "./managedContract";
import type { DeployableSetup } from "@/data/deployableSetups";

export type ProductionRun = Pick<DeployableSetup["tests"][number], "unitsPerHour" | "timing" | "right" | "tries"> & {
  unit: string;
  dailyLimit?: number;
};

export type Schedule = {
  hours: number | null;
  days: number | null;
  people: number | null;
  volume: number | null;
  period: OutputTarget["period"];
  fromTarget: boolean;
  fromShift: boolean;
  weekly: number | null;
  wage: number | null;
  staffing: "oneForOne" | "unknown" | "flexible" | "overtime" | "unchanged";
  availableWeekly?: number;
  growth: boolean;
  additional: number | null;
  additionalPeriod: OutputTarget["period"];
  payForHelp: boolean;
  overtime: number | null;
  attended: boolean;
  retained: number | null;
  management: number | null;
  upkeep: number | null;
  months: number | null;
  extra: number | null;
};

export function scheduleFor(advice?: JobAdvice, unit?: string): Schedule {
  const basis = advice?.basis;
  const hours = basis?.dailyHours ?? basis?.shiftHours ?? null;
  const days = basis?.daysPerWeek ?? (basis?.weekHours && hours ? basis.weekHours / hours : null);
  // Today's volume wins over an expansion goal. Never treat individual items as trays.
  const matches = (v?: OutputTarget) =>
    v && unit && v.unit && v.unit.toLowerCase().replace(/s$/, "") === unit.toLowerCase().replace(/s$/, "");
  const current = matches(advice?.baseline) ? advice?.baseline : undefined;
  const target = !advice?.baseline && matches(advice?.target) ? advice?.target : undefined;
  const output = current ?? target;
  const goal = matches(advice?.target) ? advice?.target : undefined;
  const increase =
    current && goal && current.period === goal.period && goal.value > current.value ? goal.value - current.value : null;
  return {
    growth: false,
    additional: increase ?? target?.value ?? null,
    additionalPeriod: goal?.period ?? "day",
    payForHelp: false,
    availableWeekly: advice?.preferences?.robotHours,
    hours,
    days: days && Number.isInteger(days) && days <= 7 ? days : null,
    weekly: !hours ? (basis?.weekHours ?? null) : null,
    fromShift: !basis?.dailyHours && !!basis?.shiftHours,
    people: basis?.people ?? null,
    wage: basis?.pay ?? null,
    volume: output?.value ?? null,
    period: output?.period ?? "day",
    fromTarget: !!target,
    staffing: basis?.payroll === "unchanged" ? "unchanged" : basis?.payroll === "partial" ? "unknown" : "oneForOne",
    overtime: null,
    attended: false,
    retained: basis?.after ?? null,
    management: 300,
    upkeep: 80,
    months: 12,
    extra: 0,
  };
}

export const dailyHours = (s: Schedule) => s.hours ?? (s.weekly && s.days ? s.weekly / s.days : null);

function inputError(s: Schedule, run?: ProductionRun) {
  const hours = dailyHours(s);
  const invalid = (n: number | null, min: number, max: number, whole = false) =>
    n !== null && (!Number.isFinite(n) || n < min || n > max || (whole && !Number.isInteger(n)));
  if (invalid(s.days, 1, 7, true)) return "Enter 1 to 7 whole workdays per week.";
  if (invalid(hours, 0.01, 24)) return "Use up to 24 hours a day on this task. Check the workdays per week.";
  if (!s.growth && invalid(s.people, 1, 1000, true))
    return "Enter the number of people working on this task together, from 1 to 1,000.";
  if (invalid(s.wage, 0.01, 10000)) return "Enter a positive hourly cost up to 10,000 or leave it blank.";
  if (!run) return;
  if (invalid(s.growth ? s.additional : s.volume, 0.01, 1e9)) return "Enter a positive output for the team.";
  if (!s.growth && (invalid(s.retained, 0, 1000, true) || (s.retained && s.people && s.retained > s.people)))
    return "People who stay on the task can’t exceed today’s team.";
  if (!s.growth && s.staffing === "overtime" && invalid(s.overtime, 0, 1e9)) return "Check the monthly overtime hours.";
  if (s.management !== 0 && invalid(s.management, 100, 500))
    return "Use 100 to 500 for management, or zero for a hypothetical comparison.";
  if (invalid(s.upkeep, 0, 1e9) || (!s.growth && invalid(s.extra, 0, 1e9)))
    return "Enter non-negative monthly amounts.";
  if (invalid(s.months, 1, 600, true)) return "Use 1 to 600 whole months.";
}

// One station. The rate is GOOD output per elapsed hour, already net of misses
// and resets. Do not apply yield again. For continuous arrivals, faster motion
// cannot make tomorrow's or the fifth hour's work available early.
export function projectSchedule(s: Schedule, run?: ProductionRun) {
  const error = inputError(s, run);
  const hours = dailyHours(s);
  const workdays = s.days ? (s.days * 52) / 12 : null;
  const monthlyHours = hours && workdays ? hours * workdays : s.weekly ? (s.weekly * 52) / 12 : null;
  const team = !s.growth && monthlyHours && s.people ? monthlyHours * s.people : null;
  const base: Economics = error
    ? blankEconomics()
    : {
        ...blankEconomics(),
        monthlyLaborHours: team,
        hourlyCost: s.wage,
        management: s.management,
        upkeep: s.upkeep,
        extraContribution: s.growth ? 0 : s.extra,
        months: s.months,
      };
  const empty = { error, values: base, coverage: null, time: null, scenario: businessCase(base) };
  const volume = s.growth ? s.additional : s.volume;
  const period = s.growth ? s.additionalPeriod : s.period;
  if (error || !run || !hours || !volume || !(run.unitsPerHour > 0 && Number.isFinite(run.unitsPerHour))) return empty;
  const demand = period === "hour" ? volume * hours : period === "week" ? s.days && volume / s.days : volume;
  if (!demand) return empty;
  const available = s.availableWeekly && s.days ? s.availableWeekly / s.days : hours;
  const window = Math.min(hours, run.dailyLimit ?? hours, available);
  const covered = Math.min(demand, window * run.unitsPerHour, period === "hour" ? window * volume : demand);
  const elapsed = covered / run.unitsPerHour;
  const timing = run.timing;
  // Use attempts per successful unit to estimate active seconds. Without
  // separate timing, budget the whole measured cycle as an upper bound.
  const split =
    timing &&
    timing.activeSeconds > 0 &&
    timing.activeSeconds <= timing.cycleSeconds &&
    run.right > 0 &&
    run.tries >= run.right
      ? timing
      : undefined;
  const attempts = run.right > 0 ? (covered * run.tries) / run.right : 0;
  const active = split ? Math.min(elapsed, (attempts * split.activeSeconds) / 3600) : elapsed;
  const resets = split ? (attempts * (split.cycleSeconds - split.activeSeconds)) / 3600 : 0;
  const attendance = period === "hour" ? covered / Math.min(volume, run.unitsPerHour) : elapsed;
  const coverage = { demand, covered, elapsed, active, split, resets, attendance };
  const values = { ...base, activeHours: workdays ? workdays * active : null };
  const partial = { ...empty, coverage, values, scenario: businessCase(values) };
  if (!workdays) return partial;
  if (s.growth) {
    // Compare the additional covered work alone. Existing payroll stays
    // unchanged. Never send a hypothetical hire to Office as a payroll cut.
    const equivalent = active * workdays;
    const help = (s.attended ? attendance : resets) * workdays;
    const addedCost = s.payForHelp && s.wage ? help * s.wage : 0;
    const hiring = {
      ...values,
      monthlyLaborHours: equivalent,
      avoidedHours: equivalent,
      upkeep: s.upkeep === null || (s.payForHelp && !s.wage) ? null : s.upkeep + addedCost,
    };
    return {
      error,
      coverage,
      values,
      scenario: businessCase(hiring),
      time: { team: equivalent, help, remaining: 0, freed: equivalent, uncovered: 0 },
    };
  }
  if (!team || !s.people) return partial;
  const displaced = (team * covered) / demand;
  // A stated retained crew is a floor on remaining staff, not another
  // deduction when the same people handle resets or uncovered production.
  const retained = (s.retained ?? 0) * hours * workdays;
  // One active station-hour replaces one paid hour, regardless of arms or
  // crew size. Resets are already outside active time. They are a floor on
  // remaining work, never a second charge against the 1:1 assumption.
  const help = workdays * (s.attended ? attendance : resets);
  const freed = Math.max(0, Math.min(active * workdays, displaced - help, team - retained));
  const time = { team, help, remaining: team - freed, freed, uncovered: Math.max(0, team - displaced) };
  const avoidedHours =
    s.staffing === "unchanged"
      ? 0
      : s.staffing === "overtime"
        ? s.overtime === null
          ? null
          : Math.min(freed, s.overtime)
        : s.staffing === "flexible" || s.staffing === "oneForOne"
          ? freed
          : null;
  // A conditional comparison is never carried into a review as a payroll cut.
  const scenario = businessCase({ ...values, avoidedHours: avoidedHours ?? freed });
  return { error, coverage, time, values: { ...values, avoidedHours }, scenario };
}

// Solve the 1:1 case for utilization, not just for avoided labor at today's
// usage. Each additional hour saved incurs another hour of inference.
export function requiredActiveHours(values: Economics, investment = 0) {
  const { hourlyCost, management, upkeep, extraContribution, months } = values;
  if (!hourlyCost || management === null || upkeep === null || extraContribution === null || (investment && !months))
    return null;
  const fixed = management + upkeep + (investment && months ? investment / months : 0) - extraContribution;
  if (fixed <= 0) return 0;
  return hourlyCost > activeRate ? fixed / (hourlyCost - activeRate) : null;
}
