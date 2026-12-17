import { notJoinedForKind } from "@/data/companiesNotJoined";
import { hoursAMonth, todayAMonth, type EstimateNumbers } from "./jobEstimate";
import { notJoinedShownRate } from "./companyListRates";
import type { OfferJobType } from "./pilotOffers";
import { inferGoal, inferWorkflow, type Goal } from "./checkModel";
import { numbersFromWords } from "./numbersFromWords";
import { parseJobNumbers } from "./jobNumbers";
import type { Criterion } from "./taskUpdates";

const countWords = "zero one two three four five six seven eight nine ten eleven twelve".split(" ");
const count = (s: string) => Number.isFinite(+s) ? +s : countWords.indexOf(s);
function unique(values: number[]) {
  return values.length && values.every(n => n === values[0]) ? values[0] : undefined;
}
const wage = /\b(?:we\s+)?(?:pay(?:ing)?|paid|earn(?:s|ing)?|wages?|hourly pay|salary)\s*(?:(?:is|of|at|them|about|each|us)\s+)*\$?\s*(\d+(?:\.\d{1,2})?)\s*(?:dollars?\s*)?(?:(?:per|an?|\/)\s*(?:hour|hr|h)\b|hourly\b)/gi;

// Currency and wage phrases stay out of both outgoing descriptions, including
// the optional details. Never convert a service budget into a wage or vice versa.
export function withoutPay(text: string) {
  if (!hasMoney(text)) return text.trim();
  return text.replace(wage, "").replace(/[$€£]\s*[\d,.]+(?:\s*(?:per|an?|\/)\s*(?:hour|hr|h|item|order)\b)?/gi, "")
    .replace(/\b\d+(?:\.\d+)?\s*(?:dollars?|usd)\b(?:\s*(?:per|an?|\/)\s*(?:hour|hr|h))?/gi, "")
    .replace(/\b(?:we(?:['’]d)?\s+)?(?:pay(?:ing)?|paid|earns?|wages?|salary)\b(?:\d+\.\d+|[^.!?\n])*/gi, "")
    .replace(/\s+([.,!?])/g, "$1").replace(/\b(?:and|at|for|with)\s*([.,!?]|$)/gi, "$1")
    .replace(/^[\s,.]+|\s+(?=[,.])|[,.](?=\.)/g, "").replace(/[ \t]+/g, " ").trim();
}
export const hasMoney = (s: string) => /[$€£]|\b(?:pay(?:ing)?|paid|earns?|salary|wages?|dollars?|usd)\b/i.test(s) && /\d|[$€£]/.test(s);

const targetPattern = /\b(?:get to|up to|to reach|reach|target(?:ing)?(?: is| of)?|goal(?: is| of)?|increase (?:\w+ ){0,3}to|need(?: to (?:pack|make|process|hit|do))?|want(?: to (?:pack|make|process|hit|do))?)\s+([\d,]+(?:\.\d+)?)\s*(?:(?:good|finished|completed)\s+)?(?:(orders?|shirts?|items?|units?|trays?|cases?|boxes|towels?)\s*)?(?:(?:per|an?|each|\/)\s*(shift|hour|hr|day|week))?\b/gi;
const restriction = /\b(?:no|not|never|except\w*|reject\w*|stain\w*|chipp\w*|vegetarian|without|exclude\w*|must|only|avoid|damaged|unless|piles?|stacks?|allerg\w*)\b/i;

export function jobCheck(raw: string) {
  const text = raw.toLowerCase().replace(/[‐‑–]/g, "-");
  const matches = (pattern: RegExp) => [...text.matchAll(pattern)];
  const lengths = matches(/\b(\w+(?:\.\d+)?)\s*[- ]\s*(?:hours?|hrs?)\s+shifts?\b/g).map(m => count(m[1])).filter(v => v > 0 && v <= 24);
  const hours = unique(lengths);
  const runs = matches(/\b(\w+)\s+shifts?\s*(?:per|a|each|every|\/)\s*week\b/g).map(m => count(m[1])).filter(v => v > 0);
  const shifts = unique(runs);
  const hourly = matches(wage).filter(m => !/(?:would|could|willing to|['’]d|can|max(?:imum)?|robot|service)\s*$/.test(text.slice(0, m.index).trim())).map(m => +m[1]);
  // A bare hourly amount is usable only outside a price/budget discussion.
  if (!hourly.length && !/\b(?:offer|robot|budget|would|service|price|willing|maximum|costs?)\b|['’]d\s+pay/.test(text))
    hourly.push(...matches(/\$\s*(\d+(?:\.\d+)?)\s*(?:per|an?|\/)\s*(?:hour|hr|h)\b/g).map(m => +m[1]));
  const range = /(?:\$|pay\s+)\s*\d+(?:\.\d+)?\s*(?:-|to|or)\s*\$?\d/.test(text);
  const pay = range ? undefined : unique(hourly);
  let current = text;
  const targets: { value: number; unit: string; noun?: string }[] = [];
  for (const m of matches(targetPattern)) {
    if (!m[2] && !m[3] && !/^(?:get to|target|goal|reach|increase|need )/.test(m[0])) continue;
    if (!m[2] && !m[3] && /^(?:\s+|-)(?:hours?|people|workers?|shifts?|days?|minutes?|dollars?)\b/.test(text.slice(m.index + m[0].length))) continue;
    if (m[0].startsWith("up to")) continue;
    targets.push({ value: Number(m[1].replace(/,/g, "")), unit: m[3] || "", noun: m[2] });
    current = current.replace(m[0], " ");
  }
  const explicit = numbersFromWords([current]);
  const volumeMatches = [...current.matchAll(/\b(\d[\d,]*)\s+(?:(?:pre[- ]?sorted|clean|finished|good|completed)\s+)?((?:t-?)?shirts?|orders?|items?|units?|cases?|trays?|boxes|towels?|pieces?|kits?)\b([^.!?\n]{0,90})/g)]
    .filter(m => /\b(?:per|each|every|an?|in|during)\s+(?:(?:\w+)[ -]hours? )?shift\b/.test(m[3]) && !/\b(?:hour|day|week)\b/.test(m[3].split("shift")[0].replace(/\w+[ -]hour /, "")));
  const volumes = volumeMatches.map(m => +m[1].replace(/,/g, ""));
  const unit = (noun: string) => noun.replace(/^t-?shirt/, "shirt").replace(/s$/, "");
  const units = new Set(volumeMatches.map(m => unit(m[2])));
  const volume = unique(volumes);
  const schedule = hours && shifts ? hours * shifts : undefined;
  const inferred = hours && volume ? volume / hours : undefined;
  if (volume && targets[0]?.noun) units.add(unit(targets[0].noun));
  const conflict = units.size > 1 || (schedule && explicit.weekHours && schedule !== explicit.weekHours)
    || (inferred && explicit.perHour && inferred !== explicit.perHour)
    || !!schedule && !parseJobNumbers({ weekHours: schedule }).ok || lengths.length && !hours || volumes.length && !volume || runs.length && !shifts;
  const figures = { ...explicit };
  if (!conflict) {
    if (schedule && parseJobNumbers({ weekHours: schedule }).ok) figures.weekHours = schedule;
    if (inferred && parseJobNumbers({ perHour: inferred }).ok) figures.perHour = inferred;
  }
  const goalCount = targets.length === 1 ? targets[0] : null;
  const target = goalCount && goalCount.value > 0 && goalCount.value <= 1_000_000 ? goalCount.value : undefined;
  const perShift = goalCount?.unit === "shift" || (!goalCount?.unit && !!volume);
  const required = !conflict && target ? perShift && hours ? target / hours
    : /^h(?:our|r)$/.test(goalCount?.unit ?? "") ? target : undefined : undefined;
  const workflow = inferWorkflow(text);
  const nights = /\b(?:overnight|nights?|graveyard)\b/.test(text);
  const goal: Goal | null = target ? "output" : nights ? "nights" : inferGoal(text);
  return { figures, hours, shifts, volume, pay: pay && pay <= 10000 ? pay : undefined, target, required,
    perShift, workflow, goal, conflict: !!conflict || targets.length > 1 || range || (!!hourly.length && !pay),
    noHiring: /\b(?:without (?:adding|hiring)|no (?:extra|additional|new) (?:workers|staff|people|hires))\b/.test(text),
    restrictions: raw.split(/[.!?\n]+/).filter(s => restriction.test(s)).map(s => s.trim()) };
}
export type Check = ReturnType<typeof jobCheck>;

// Keep exceptions and supplied detail fields ahead of background. Long previews
// are always shown in an editable field for review.
export function shortTask(words: string) {
  if (words.length <= 240) return words;
  const pieces = words.split(/[.!?]\s+|\n+/).map(s => s.trim()).filter(Boolean);
  const important = pieces.filter(s => restriction.test(s) || /\b(?:goal|target|per shift)\b/i.test(s));
  const tail = (important.length ? important : pieces.slice(-1)).filter(s => s !== pieces[0]).join(". ");
  if (tail && tail.length <= 185) {
    const start = pieces[0].slice(0, 237 - tail.length);
    return (start.length === pieces[0].length ? start : start.replace(/\s+\S*$/, "")) + ". " + tail;
  }
  return words.slice(0, 118).replace(/\s+\S*$/, "") + " … " + words.slice(-118).replace(/^\S*\s+/, "");
}

export function suggestedCriterion(goal: Goal | null, pace?: number): Criterion | undefined {
  if (goal === "output" && pace && pace <= 1_000_000) return { barrier: "pace", minimum: { value: Math.ceil(pace * 1000) / 1000, unit: "good_units_hour" } };
  if (goal === "cost") return { barrier: "price" };
  if (goal === "nights" || goal === "staffing" || goal === "quality") return { barrier: "step" };
  return undefined;
}

export function minimumGap(kind: OfferJobType | null, numbers: EstimateNumbers) {
  const wages = todayAMonth(numbers);
  if (!kind || wages === null || !numbers.weekHours) return;
  const hours = hoursAMonth(numbers.weekHours);
  for (const company of notJoinedForKind(kind)) {
    const rate = notJoinedShownRate(company, kind);
    if (rate?.unit !== "hour" || !rate.minHoursAMonth || rate.minHoursAMonth <= hours) continue;
    const gap = rate.minHoursAMonth * rate.low - wages;
    if (gap > 0) return { name: company.name, gap, hours, minimum: rate.minHoursAMonth };
  }
}
