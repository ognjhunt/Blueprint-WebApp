import { jobCheck, suggestedCriterion, withoutPay, type Check } from "./jobCheck";
import { US_STATE_NAMES, type OfferJobType } from "./pilotOffers";
import type { Goal } from "./checkModel";
import type { JobNumbers } from "./jobNumbers";
import { followUps, reviewedAnswer } from "./jobAdvice";
import type { Criterion } from "./taskUpdates";

export function followUp(check: Check, goal: Goal | null, kind: OfferJobType | null, words: string) {
  if (goal === "cost") return followUps.cost;
  if (goal === "nights" || goal === "staffing") return followUps.coverage;
  if (check.workflow === "bedding") return followUps.bedding;
  if (kind === "food_portioning" && /vegetarian/i.test(words)) return followUps.vegetarian;
  if (kind === "laundry_folding" && /stain/i.test(words)) return followUps.stains;
  if (goal === "quality") return followUps.quality;
  if (kind === "packing_kitting" && goal === "output") return followUps.packing;
  if (goal === "output") return followUps.output;
  return null;
}

const focus = { nights: "cover nights", cost: "lower cost", output: "more output", staffing: "staffing", quality: "quality" };

const names = Object.entries(US_STATE_NAMES).sort((a, b) => b[1].length - a[1].length);
const pattern = new RegExp("\\b(?:" + names.map(([, name]) => name).join("|") + ")\\b", "gi");

// A state must be explicit and unambiguous. Avoid reading "in", "or" and
// other short words as state codes, or Virginia as part of West Virginia.
export function statedState(words: string) {
  const found = new Set<string>();
  for (const m of words.matchAll(pattern)) {
    if (/(?:,|\b(?:in|near|across|around|throughout|for|and|or))\s*$/i.test(words.slice(0, m.index)))
      found.add(names.find(([, name]) => name.toLowerCase() === m[0].toLowerCase())![0]);
  }
  for (const m of words.matchAll(/(?:,|\bin)\s+([A-Z]{2})\b/g)) if (US_STATE_NAMES[m[1]]) found.add(m[1]);
  return found.size === 1 ? [...found][0] : "";
}

export type Selection = { priority: Goal | null; answer: string };
export function assessJob(words: string, kind: OfferJobType | null, selection: Selection,
  overrides: JobNumbers = {}, check = jobCheck(words), deviceGoal?: Goal) {
  const { priority, answer } = selection;
  const goal = priority ?? check.goal ?? deviceGoal ?? null;
  // A reclassification changes the search, not an answered operational question.
  const answered = Object.values(followUps).find(f => f.options.includes(answer));
  const follow = answered ?? (goal === "output" && check.targetPeriod && !check.required ? null :
    followUp(check, goal, kind, words));

  const choice = follow?.options.includes(answer) ? answer : "";
  const description = words.split(/\n+/).map(withoutPay).filter(Boolean).join(" ").replace(/[\r\t]+/g, " ");
  const corrections: string[] = [];
  if (overrides.people && overrides.people !== check.figures.people) corrections.push(`${overrides.people} people`);
  if (overrides.weekHours && overrides.weekHours !== check.figures.weekHours) corrections.push(`${overrides.weekHours} hours per week`);
  if (overrides.perHour && overrides.perHour !== check.figures.perHour) corrections.push(`${overrides.perHour} completed per hour as a team`);
  const task = [description, corrections.length ? "Current figures from the calculator override earlier figures. " + corrections.join(", ") + "." : "",
    priority && `My priority is ${focus[priority]}.`,
    choice && follow ? reviewedAnswer(follow, choice) : ""].filter(Boolean).join(" ");
  const suggested: Criterion | undefined = check.maximum ? { barrier: "price", maximum: check.maximum }
    : suggestedCriterion(goal, check.required);
  return { check, goal, follow, choice, description, task, suggested, state: statedState(description),
    limitedSavings: goal === "cost" && (choice === "None" || choice === "Some of the shift") };
}
