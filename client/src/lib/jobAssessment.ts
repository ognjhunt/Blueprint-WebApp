import { jobCheck, suggestedCriterion, withoutPay, type Check } from "./jobCheck";
import { US_STATE_NAMES, type OfferJobType } from "./pilotOffers";
import type { JobAdvice, OutputTarget } from "./jobAdvice";
import type { Goal } from "./checkModel";
import { parseJobNumbers, type JobNumbers } from "./jobNumbers";
import { followUps, reviewedAnswer, sameOutputUnit } from "./jobAdvice";
import { JOB_DESCRIPTION_MAX_LENGTH } from "./jobDescriptionLimit";
import type { Criterion, UpdateTask } from "./taskUpdates";

export function followUp(check: Check, goal: Goal | null, kind: OfferJobType | null, words: string) {
  if (goal === "cost") return followUps.cost;
  if (goal === "nights" || goal === "staffing") return followUps.coverage;
  if (check.workflow === "bedding") return followUps.bedding;
  if (kind === "food_portioning" && /vegetarian/i.test(words)) return followUps.vegetarian;
  if (kind === "laundry_folding" && /stain/i.test(words)) return followUps.stains;
  if (goal === "quality") return followUps.quality;
  if (goal === "output" && check.bottleneck) return null;
  if (kind === "packing_kitting" && goal === "output") return followUps.packing;
  if (goal === "output") return followUps.output;
  return null;
}

const focus = { nights: "cover nights", cost: "lower cost", output: "more output", staffing: "staffing", quality: "quality" };

const names = Object.entries(US_STATE_NAMES).sort((a, b) => b[1].length - a[1].length);
const pattern = new RegExp("\\b(?:" + names.map(([, name]) => name).join("|") + ")\\b", "gi");

// A state must be explicit and unambiguous. Avoid reading "in", "or" and
// other short words as state codes, or Virginia as part of West Virginia.
/** Codes that are also everyday capitals: after "in" alone they name no state ("in LA" is Los Angeles). */
const AMBIGUOUS_CODES = new Set(["LA", "OK", "OR", "ME", "HI", "ID", "IN", "PA"]);
/** After a state's name: the words that make it part of another place's name ("Kansas City", "Washington County"). */
const PART_OF_A_NAME = /^\s+(city|county|street|avenue|ave|road|boulevard|drive)\b/i;
/** A code after a comma that follows a capitalised word ("Austin, TX"), and is not one of a list of capitals. */
const CODE_AFTER_A_PLACE = /\b[A-Z][A-Za-z.'’-]*,\s*([A-Z]{2})\b(?!,?\s+(?:and|or)\s+[A-Z]{2,}\b)/g;

export function statedState(words: string) {
  const found = new Set<string>();
  for (const m of words.matchAll(pattern)) {
    if (!/(?:,|\b(?:in|near|across|around|throughout|for|and|or))\s*$/i.test(words.slice(0, m.index))) continue;
    const name = m[0].toLowerCase();
    const after = words.slice(m.index + m[0].length);
    if (name === "washington" && /^,?\s*D\.?\s?C\b/i.test(after)) { found.add("DC"); continue; }
    const part = PART_OF_A_NAME.exec(after)?.[1].toLowerCase();
    if (part && !(part === "city" && (name === "new york" || name === "oklahoma"))) continue;
    found.add(names.find(([, full]) => full.toLowerCase() === name)![0]);
  }
  for (const m of words.matchAll(CODE_AFTER_A_PLACE)) if (US_STATE_NAMES[m[1]]) found.add(m[1]);
  // Before a ZIP code it is a state whatever comes before the comma ("Suite 400, TX 78701").
  for (const m of words.matchAll(/,\s*([A-Z]{2})\s+\d{5}\b/g)) if (US_STATE_NAMES[m[1]]) found.add(m[1]);
  for (const m of words.matchAll(/\bin\s+([A-Z]{2})\b/g)) if (US_STATE_NAMES[m[1]] && !AMBIGUOUS_CODES.has(m[1])) found.add(m[1]);
  // A stated work site can disambiguate other states mentioned in passing.
  const sites = names.filter(([, name]) => new RegExp("\\b(?:at|in) (?:our |the )?" + name + " (?:site|facility|plant|warehouse|hotel)\\b", "i").test(words));
  if (sites.length === 1 && found.has(sites[0][0]) && /\b(?:headquarters|corporate office|shipped to)\b/i.test(words)) return sites[0][0];
  return found.size === 1 ? [...found][0] : "";
}

export type Selection = { priority: Goal | null; answer: string };
// This is a bound on physical throughput, not a provider performance claim.
// Whole batches count only for a finite shift starting empty. Hourly pace
// represents a sustained average, so long cycles can yield fractional rates.
export function productionLimit(review: JobAdvice | undefined, current?: number, weekHours = review?.basis?.weekHours) {
  const stage = review?.capacity, target = review?.target;
  if (!stage || !target || !target.unit) return;
  const hours = target.period === "hour" ? 1 : target.period === "shift" ? review.basis?.shiftHours :
    target.period === "week" ? weekHours : review.basis?.dailyHours;
  if (!hours) return;
  const cycles = hours * 3600 / stage.seconds;
  const batches = (target.period === "shift" || target.period === "day") && stage.mode === "fixed_cycle" ? Math.floor(cycles) : cycles;
  const maximum = batches * stage.parallel * stage.batch;
  if (maximum < 0 || !Number.isFinite(maximum) || (current && current * hours > maximum + 1e-8)) return;
  return { maximum, hours, requested: target.value, period: target.period, unit: target.unit,
    exceeds: target.value > maximum + 1e-8, gap: Math.max(0, target.value - maximum), stage };
}

export function assessJob(words: string, kind: OfferJobType | null, selection: Selection,
  overrides: JobNumbers = {}, check = jobCheck(words), deviceGoal?: Goal, review?: JobAdvice) {
  const { priority, answer } = selection;
  const goal = priority ?? (review?.facts ? review.goal : check.goal ?? deviceGoal) ?? null;
  // A reclassification changes the search, not an answered operational question.
  const answered = Object.values(followUps).find(f => f.options.includes(answer));
  const follow = answered ?? (review?.facts ? null : followUp(check, goal, kind, words));

  const choice = follow?.options.includes(answer) ? answer : "";
  // The review reads the words the owner entered. Posting and match requests
  // have separate recipients and never reuse the provider input.
  // Every run of space is one space, so the check quotes the same text that is saved. Pay is still cut line by line.
  const reviewDescription = words.replace(/\s+/g, " ").trim();
  const description = words.split(/\n+/).map(withoutPay).filter(Boolean).join(" ").replace(/\s+/g, " ").trim();
  // Resolve the role of each count before interpreting apparent conflicts.
  const baseline = review?.baseline && description.includes(review.baseline.quote) ? review.baseline : undefined;
  const target = review?.target && description.includes(review.target.quote) ? review.target : undefined;
  const basis = review?.basis;
  if (basis) {
    // The local preview can combine a future crew with today's pay or confuse
    // two different rates. Replace it as a whole, including explicit unknowns.
    check = { ...check, pay: basis.pay, maximum: basis.maximum, setupMaximum: basis.setupMaximum,
      figures: { people: basis.people, weekHours: basis.weekHours },
      hours: basis.shiftHours, dailyHours: basis.dailyHours, shifts: undefined, retainCrew: basis.payroll === "unchanged",
      target: target?.value, targetPeriod: target?.period, targetNoun: target?.unit,
      perShift: target?.period === "shift", volume: baseline?.period === "shift" ? baseline.value : undefined,
      required: undefined, conflict: false };
  } else if (target && !check.target) check = jobCheck(words, target);
  const hoursFor = (period: OutputTarget["period"]) => period === "hour" ? 1 : period === "shift" ? check.hours
    : period === "day" ? check.dailyHours : overrides.weekHours ?? check.figures.weekHours;
  if (baseline && !check.conflict) {
    const hours = hoursFor(baseline.period);
    const targetUnit = check.targetNoun ?? target?.unit;
    if ((targetUnit && baseline.unit && !sameOutputUnit(targetUnit, baseline.unit)) ||
        (hours && check.figures.perHour && Math.abs(check.figures.perHour - baseline.value / hours) > 0.001)) {
      check = { ...check, conflict: true };
    } else if (hours && !check.figures.perHour && baseline.unit && parseJobNumbers({ perHour: baseline.value / hours }).ok) {
      check = { ...check, figures: { ...check.figures, perHour: baseline.value / hours } };
    }
  }
  const corrections: string[] = [];
  if (overrides.people && overrides.people !== check.figures.people) corrections.push(`${overrides.people} people`);
  if (overrides.weekHours && overrides.weekHours !== check.figures.weekHours) corrections.push(`${overrides.weekHours} hours per week`);
  if (overrides.perHour && overrides.perHour !== check.figures.perHour) corrections.push(`${overrides.perHour} completed per hour as a team`);
  const context = [corrections.length ? "Current figures from the calculator override earlier figures. " + corrections.join(", ") + "." : "",
    priority && `My priority is ${focus[priority]}.`,
    choice && follow ? reviewedAnswer(follow, choice) : ""].filter(Boolean).join(" ");
  const reviewTask = [reviewDescription, context].filter(Boolean).join(" ");
  const task = [description, context].filter(Boolean).join(" ");
  const wantsOutput = goal === "output" || (!priority && (review?.facts ? review.facts.secondary.includes("output") || !!target : !!check.target));
  if (target && wantsOutput && !check.conflict && (!check.target || check.target === target.value)
    && !check.required) {
    const hours = hoursFor(target.period);
    check = { ...check, target: target.value, targetPeriod: target.period, targetNoun: target.unit ?? baseline?.unit ?? check.targetNoun,
      perShift: target.period === "shift", required: hours ? target.value / hours : undefined };
  }
  const targetPace = wantsOutput && !check.conflict ? check.required : undefined;
  const limit = target && !check.conflict ? productionLimit(review, overrides.perHour ?? check.figures.perHour, overrides.weekHours) : undefined;
  // Preserve the aspiration as a sourced requirement for staff, but never
  // filter out every provider with a physically impossible hard minimum.
  const pace = limit?.exceeds ? undefined : suggestedCriterion(targetPace ? "output" : goal, targetPace);
  // Prefer the customer's actual exception or bottleneck. The staff review
  // already receives all constraints, even when price or pace takes priority.
  const step = review?.kind === kind && review?.facts &&
    [...review.facts.exceptions, ...review.facts.bottlenecks].find(text => text.length <= 100 && (description.includes(text) || text === choice));
  const suggested: Criterion | undefined = check.maximum || check.setupMaximum ? { barrier: "price",
    ...(check.maximum ? { maximum: check.maximum } : {}), ...(check.setupMaximum ? { setupMaximum: check.setupMaximum } : {}),
    ...(pace?.barrier === "pace" ? { minimum: pace.minimum } : {}) } : step && (!pace || pace.barrier === "step") ? { barrier: "step", step } : pace;
  const requirements = review?.facts && review.kind === kind
    ? { ...review.facts, ...(goal ? { primary: goal } : {}) } : undefined;
  const partialSavings = choice === "Some of the shift" || (!choice && basis?.payroll === "partial");
  const limitedSavings = partialSavings || (!basis && !!review?.facts?.retained) || check.retainCrew || choice === "None";
  // The hourly service bill for an output project depends on operating
  // hours, not on the existence or feasibility of an output target.
  const comparison = limitedSavings && !partialSavings &&
    check.maximum?.unit === "usd_robot_hour" && (wantsOutput || basis?.payroll === "unchanged")
      ? { rate: check.maximum.value, target: targetPace, unit: check.targetNoun, exceeds: limit?.exceeds, output: wantsOutput } : undefined;
  // Display the same counted object in the result and calculator. A broad
  // category can cover many different units of finished work.
  const outputUnit = check.conflict ? undefined : baseline?.unit ?? target?.unit;
  return { check, goal, targetPace, outputUnit, limit, comparison, partialSavings, follow, choice, reviewDescription, reviewTask, description, context, task, suggested, requirements, state: review?.siteState === undefined ? statedState(description) : review.siteState ?? "",
    limitedSavings };
}

export function updateFor(assessment: ReturnType<typeof assessJob>, kind: OfferJobType | null, source: UpdateTask["source"]): UpdateTask {
  const { task, description, context, requirements } = assessment;
  const split = task.length > JOB_DESCRIPTION_MAX_LENGTH && context;
  return { kind: kind ?? "other", source, task: split ? description : task,
    ...(split ? { context } : {}), ...(requirements ? { requirements } : {}) };
}
