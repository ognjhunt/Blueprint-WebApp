import { preferenceLines, type Preferences } from "./deploymentPreferences";
import { BARRIERS, type Criterion } from "./taskUpdates";

// The email request is independent of posting. These fields are for private
// matching only, never public job fields or input to the assessment model.
export const PAY_PERMISSION = "private-matching-wage-v1";
export const PAY_NOTICE = "Save my hourly pay estimate privately for Fullshift staff to check affordability.";
export const jobRoles = {
  responsible: "I manage this work at our site",
  team: "I do this work on the team",
  evaluating: "I’m evaluating options for this site",
  other: "Other",
};
export const priorities = {
  output: "Increase production", quality: "Improve quality", staffing: "Cover staffing gaps",
  cost: "Reduce labor costs", nights: "Cover nights", redeploy: "Free people for other work", safety: "Improve safety",
};
export const timelines = {
  now: "As soon as possible", quarter: "Within 3 months", year: "Within a year", exploring: "Just exploring",
};
export const periods = { hour: "Per hour", shift: "Per shift", day: "Per day", week: "Per week" };
// An incomplete work schedule is useful even before there is enough
// information to calculate team hours. Never put a wage in this object.
export type EstimateAnswers = {
  dailyHours?: number;
  daysPerWeek?: number;
  weeklyHours?: number;
  additional?: { value: number; period: keyof typeof periods; unit?: string };
  attended?: boolean;
  paidSupport?: boolean;
  objective?: "reduce" | "capacity" | "redeploy";
};
export type MatchDetails = {
  estimate?: EstimateAnswers;
  preferences?: Preferences;
  role?: keyof typeof jobRoles;
  followUp?: { question: string; answer: string };
  volume?: { value: number; unit?: string; period: keyof typeof periods };
  people?: number;
  teamHours?: number;
  wage?: { hourly: number; permission: typeof PAY_PERMISSION };
  priority?: keyof typeof priorities;
  timeline?: keyof typeof timelines;
  keyRequirement?: string;
  notes?: string;
};

// A ceiling may be a fraction of a cent per item. Rounding up could admit a more expensive offer.
export function formatLimit(value: number) {
  return value.toLocaleString("en-US", { style: "currency", currency: "USD",
    minimumFractionDigits: value >= 10 && Number.isInteger(value) ? 0 : 2, maximumFractionDigits: 20 });
}

/** What the customer asked to hear about, in their words. */
export function savedCondition(c: Criterion): string {
  if (c.barrier === "price") {
    return [
      c.maximum && `${BARRIERS.price} · up to ${formatLimit(c.maximum.value)} ${c.maximum.unit === "usd_item" ? "a completed item" : "a robot-hour"}`,
      c.minimum && `At least ${c.minimum.value} good units an hour`,
      c.setupMaximum && `Setup up to ${formatLimit(c.setupMaximum)}`,
    ].filter(Boolean).join(" · ") || BARRIERS.price;
  }
  if (c.barrier === "pace" && c.minimum) return `At least ${c.minimum.value} good units an hour`;
  if (c.barrier === "step" && c.step) return `Proof it handles this step · ${c.step}`;
  return BARRIERS[c.barrier];
}

// Use the same summary for the manager and the staff member checking an offer.
export function detailLines(d: MatchDetails) {
  return [
    ...preferenceLines(d.preferences),
    d.estimate?.objective && ["Estimate goal", { reduce: "Reduce paid hours", capacity: "Add capacity", redeploy: "Free staff time" }[d.estimate.objective]],
    d.estimate?.dailyHours && ["Hours per day", String(d.estimate.dailyHours)],
    d.estimate?.daysPerWeek && ["Days per week", String(d.estimate.daysPerWeek)],
    d.estimate?.weeklyHours && ["Hours per week", String(d.estimate.weeklyHours)],
    d.estimate?.additional && ["Extra output needed", `${d.estimate.additional.value} ${d.estimate.additional.unit || "units"} ${periods[d.estimate.additional.period].toLowerCase()}`],
    d.estimate?.attended !== undefined && ["Continuous supervision", d.estimate.attended ? "Yes" : "No"],
    d.estimate?.paidSupport !== undefined && ["Additional paid help", d.estimate.paidSupport ? "Yes" : "No"],
    d.role && ["Role at the site", jobRoles[d.role]],
    d.followUp && [d.followUp.question, d.followUp.answer],
    d.volume && ["Current output", `${d.volume.value} ${d.volume.unit || "units"} ${periods[d.volume.period].toLowerCase()}`],
    d.people && ["People on the job", String(d.people)],
    d.teamHours && ["Combined hours per week", String(d.teamHours)],
    d.wage && ["Hourly pay per person", "$" + d.wage.hourly.toFixed(2)],
    d.priority && ["Top priority", priorities[d.priority]],
    d.timeline && ["Timing", timelines[d.timeline]],
    d.keyRequirement && ["Key requirement", d.keyRequirement],
    d.notes && ["Other requirements", d.notes],
  ].filter((pair): pair is string[] => Array.isArray(pair));
}
