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

// Resolve an amount in its own clause. A later business objective must never
// change a wage. Require explicit service context and units for an alert cap.
type Price = NonNullable<Extract<Criterion, { barrier: "price" }>["maximum"]>;
const setupLimit = /\b(?:(?:we['’]d |we would )?(?:prefer to )?keep (?:any |the )?(?:initial )?)?(?:installation|integration|set[- ]?up)(?: and (?:installation|integration|set[- ]?up))?(?: (?:costs?|expenses?|budget|fees?))? (?:under|below|up to|at most|no more than) \$([\d,]+(?:\.\d+)?)/gi;
function money(text: string) {
  const wages: number[] = [];
  const prices: Price[] = [];
  const amounts = /\$\s*(\d+(?:\.\d+)?)\s*(?:per|an?|\/)\s*(?:completed |finished )?(robot(?:[- ]?| per (?:operating )?)hour|(?:operating )?hour|hr|h|item|order|unit|piece)\b/g;
  for (const m of text.matchAll(amounts)) {
    const before = text.slice(Math.max(0, m.index - 90), m.index).split(/[.!?;\n]|\b(?:but|and)\b/).pop()!;
    const after = text.slice(m.index + m[0].length).split(/[.!?;,\n]|\b(?:but|and)\b/)[0];
    const value = Number(m[1]);
    const service = /\b(?:robots?|robotic|service|vendor|automation)\b/.test(before) ||
      /^\s*(?:(?:at most|maximum|max) )?(?:for (?:the |a )?|per )?(?:robot|robotic|service|automation)\b/.test(after) || m[2].startsWith("robot");
    const cap = /\b(?:max(?:imum)?|at most|up to|no more than|budget|limit|cap|under)\b/.test(before + " " + after);
    const possible = /\b(?:would|could|can|willing to|might|offer|price|quote|rate card|contract|costs?)\b|['’]d\b/.test(before);
    const item = /^(?:item|order|unit|piece)$/.test(m[2]);
    if (service || cap || possible) {
      if (service && cap && value >= 0.0001 && value <= 1_000_000)
        prices.push({ value, unit: item ? "usd_item" : "usd_robot_hour" });
      continue;
    }
    if (!item && m[2] !== "operating hour") wages.push(value);
  }
  for (const m of text.matchAll(wage)) {
    if (!m[0].includes("$") && !/(?:would|could|willing to|['’]d|can|max(?:imum)?|robot|service)\s*$/.test(text.slice(0, m.index).trim()))
      wages.push(+m[1]);
  }
  const range = /(?:\$|pay\s+)\s*\d+(?:\.\d+)?\s*(?:-|to|or)\s*\$?\d/.test(text);
  // Installation is a separate one-time ceiling, never an hourly rate.
  const setup = [...text.matchAll(setupLimit), ...text.matchAll(/\b(?:up to|at most|maximum|no more than|limit of)\s+\$([\d,]+(?:\.\d+)?)\s+(?:on|for|toward) (?:initial |one-time )?(?:installation|integration|set[- ]?up)\b/g)]
    .map(m => Number(m[1].replace(/,/g, ""))).filter(n => n > 0 && n <= 1_000_000);
  const pay = range ? undefined : unique(wages);
  return { pay: pay && pay <= 10000 ? pay : undefined,
    setupMaximum: unique(setup), maximum: !range && prices.length === 1 ? prices[0] : undefined,
    ambiguous: range || prices.length > 1 || (!!wages.length && !pay) };
}

// Normalize operational language before screening for amounts. A phrase about
// keeping staff must not hide an amount elsewhere in the same description.
// The AI and private-request screens still check the resulting text independently.
const unchangedPayroll = /\b(?:payroll (?:is |stays |remains )(?:the same|unchanged)|payroll (?:won['’]t|will not|doesn['’]t|does not) change|no (?:changes?|cuts?) to (?:our |the )?payroll)\b/i;
const keepCrew = /\b(?:keep(?:ing)?|still need|retain(?:ing)?) (?:all (?:our |the )?(?:\w+ )?(?:employees|people|workers|staff|positions)|everyone|everybody) on (?:the |our )?payroll\b|\b(?:everyone|everybody|(?:the |our )?(?:crew|team)) (?:will )?stays? on (?:the |our )?payroll\b/i;
// A number immediately qualifying a payroll reference is not just a staffing note.
function staffingOnly(match: string, at: number, text: string) {
  return !/^\s*(?:[:=,]\s*)?(?:(?:of|at|is|about|around|totaling|per|for)\s+)*\d/i.test(text.slice(at + match.length));
}
function operationalWords(text: string) {
  return text.replace(/\bpaid hours\b/gi, "labor hours")
    .replace(/\bpay attention to\b/gi, "watch for")
    .replace(/\bpaid orders\b/gi, "orders with payment confirmed")
    .replace(/\bpay out (?:the )?(?=cable\b|rope\b|line\b)/gi, "feed out the ")
    .replace(/\b((?:employees|workers|people|everyone|everybody|staff|team|crew|stays?|remain) )on (?:the |our )?payroll\b/gi,
      (match, prefix, at, raw) => staffingOnly(match, at, raw) ? prefix + "on staff" : match)
    .replace(new RegExp(unchangedPayroll, "gi"), (match, at, raw) => staffingOnly(match, at, raw) ? "Labor costs stay the same" : match)
    .replace(/\b((?:won['’]t|will not|cannot|can['’]t|not|aren['’]t) (?:cut(?:ting)?|change|reduce|lower) (?:our |the )?)(payroll|wages?)\b(?=\s*(?:[.,;!?]|or |and |$))/gi, (_, prefix) => prefix + "labor costs");
}

// Remove financial clauses without swallowing a schedule or a restriction
// later in the sentence. The service maximum travels only as a reviewed field.
export function withoutPay(text: string) {
  text = operationalWords(text);
  if (!hasMoney(text)) return text.trim();
  return text
    .replace(/\bthey earn \$[\d,.]+ (?:an?|per) hour each(?:, plus benefits)?[.]?\s*/gi, "")
    .replace(/\bwe (?:would be comfortable|are open to) paying up to \$[\d,.]+ per robot per (?:operating )?hour for /gi, "We would consider ")
    .replace(/\bwe (?:could |can |would )?(?:potentially )?spend up to \$[\d,.]+ (?:on|for) (?=(?:initial )?(?:installation|integration|set[- ]?up))/gi, "We are considering ")
    .replace(/\b(?:we\s+(?:would|could|can|are willing to)|we['’]d)\s+pay\s*(?:up to|at most|no more than)?\s*(?=[$€£])/gi, "")
    .replace(/\bwe (?:would |could |might )?consider pay(?:ing)? (?:up to )?[$£€]\d+(?:\.\d+)?\s+(?:per |an? )?robot[- ]?hour\b/gi, "We would consider robot service")
    .replace(/\b(?:our |the )?(?:employees|workers|staff|operators|packers|team) (?:currently )?(?:earn|are paid) \$[\d,.]+ (?:an?|per) hour\b(?=\s*(?:[.!?]|$))/gi, "")
    .replace(/\bspending up to \$[\d,.]+ per (?:operating )?hour for /gi, "using ")
    .replace(setupLimit, "")
    .replace(wage, "")
    .replace(/,\s*each(?=\s*[.!?,]|$)/gi, "")
    .replace(/\b(?:a worker|an employee|we would consider)\s*(?=[.!?,]|$)/gi, "")
    .replace(/\b(?:we\s+(?:would|could|can)|we['’]d)\s*(?=[.,!?]|$)/gi, "")
    .replace(/\b(?:(?:our|the) )?(?:(?:maximum|max|robot|service|employee|hourly) )+(?:budget|price|pay|wage|cap|limit)\s*(?:(?:is|of|at)\s*)?(?=[$€£])/gi, "")
    .replace(/[$€£]\s*\d[\d,]*(?:\.\d+)?(?:\s*(?:per|an?|\/)\s*(?:(?:completed|finished) )?(?:robot[- ]?hour|hour|hr|h|item|order|piece|unit)\b)?(?:\s+(?:at most|maximum|max))?(?:\s+for (?:a |the )?(?:robot service|robot|service|automation)\b)?/gi, "")
    .replace(/\b\d+(?:\.\d+)?\s*(?:dollars?|usd)\b(?:\s*(?:per|an?|\/)\s*(?:hour|hr|h))?/gi, "")
    .replace(/\b(?:we(?:['’]d)?\s+)?(?:pay(?:ing)?|paid|earns?|wages?|salary)\b(?:\d+\.\d+|[^.!?,;\n])*/gi, "")
    .replace(/\s+([.,!?])/g, "$1").replace(/\b(?:and|at|with)\s*([.,!?]|$)/gi, "$1")
    .replace(/^[\s,.]+|\s+(?=[,.])|[,.](?=\.)/g, "").replace(/[ \t]+/g, " ").trim();
}
export const hasMoney = (s: string) => /[$€£]|\b(?:pay(?:ing)?|paid|earns?|salary|wages?|dollars?|usd)\b/i.test(s) && /\d|[$€£]/.test(s);

const targetPattern = /\b(?:get to|up to|to reach|reach(?:ing)?|target(?:ing)?(?: is| of)?|goal(?: is| of)?|increase (?:\w+ ){0,3}to|need(?: to (?:get|finish|complete|pack|make|process|hit|do))?|want(?: to (?:get|finish|complete|pack|make|process|hit|do))?)\s+([\d,]+(?:\.\d+)?)\s*(?:(?:good|finished|completed)\s+)?(?:(orders?|shirts?|meals?|items?|units?|trays?|cases?|boxes|towels?|(?!done\b|hours?\b|people\b|workers?\b|minutes?\b)[a-z-]+(?=\s+(?:per|each|every)\s+(?:shift|hour|day|week)\b))\s*)?(?:done\s+)?(?:(?:per|an?|each|\/)\s*(shift|hour|hr|day|week))?\b/gi;
const restriction = /\b(?:no|not|never|except\w*|reject\w*|stain\w*|chipp\w*|vegetarian|without|exclude\w*|must|only|avoid|damaged|unless|piles?|stacks?|allerg\w*)\b/i;

export function jobCheck(raw: string) {
  const text = raw.toLowerCase().replace(/[‐‑–]/g, "-");
  const matches = (pattern: RegExp) => [...text.matchAll(pattern)];
  const lengths = matches(/\b(\w+(?:\.\d+)?)\s*[- ]\s*(?:hours?|hrs?)\s+shifts?\b/g).map(m => count(m[1])).filter(v => v > 0 && v <= 24);
  const runs = matches(/\b(\w+)\s+shifts?\s*(?:per|a|each|every|\/)\s*week\b/g).map(m => count(m[1])).filter(v => v > 0);
  const workdays = matches(/\b(\w+) days? (?:per|a|each|every) week\b/g).map(m => count(m[1])).filter(n => n > 0 && n <= 7);
  const shifts = unique(runs.length ? runs : lengths.length && !/\b(?:multiple|two|three|\d+) shifts? (?:a|per|each) day\b/.test(text) ? workdays : []);
  const days = matches(/\b(\w+(?:\.\d+)?)\s*[- ]\s*(?:hours?|hrs?)\s+(?:a |per |each |every )?day\b/g)
    .map(m => count(m[1])).filter(v => v > 0 && v <= 24);
  const dailyHours = unique(days);
  const { pay, maximum, setupMaximum, ambiguous } = money(text);
  let current = text;
  const targets: { value: number; unit: string; noun?: string }[] = [];
  for (const m of matches(targetPattern)) {
    if (!m[2] && !m[3] && !/^(?:get to|target|goal|reach|increase|need )/.test(m[0])) continue;
    if (!m[2] && !m[3] && /^(?:\s+|-)(?:hours?|people|workers?|shifts?|days?|minutes?|dollars?)\b/.test(text.slice(m.index + m[0].length))) continue;
    if (m[0].startsWith("up to")) continue;
    targets.push({ value: Number(m[1].replace(/,/g, "")), unit: m[3] || "", noun: m[2] });
    current = current.replace(m[0], " ");
  }
  // Keep an explicitly paired baseline and goal distinct from other counts.
  const increases = /\b(?:increase|increasing|raise|raising|grow|growing|go|going) (?:[a-z-]+ ){0,4}from (\d[\d,]*) to (\d[\d,]*) (?:completed |finished )?(\w+) per (hour|shift|day|week)\b/g;
  current = current.replace(increases, (_, before, after, noun, period) => {
    targets.push({ value: Number(after.replace(/,/g, "")), unit: period, noun });
    return before + " " + noun + " per " + period;
  });
  const explicit = numbersFromWords([current]);
  // A team total over an elapsed interval is one rate, regardless of crew size.
  // Never multiply it by the number of people or assume a weekly schedule.
  const intervals = [...current.matchAll(/\b(\d[\d,]*)\s+(orders?|shirts?|meals?|items?|units?|cases?|trays?|boxes|towels?|pieces?|kits?)\s+(?:out |together |in total |as a team )?(?:in|over|during)\s+(\w+(?:\.\d+)?)\s+(?:hours?|hrs?)\b/g)]
    .filter(m => !/\b(?:each|per person|per worker)\b/.test(current.slice(Math.max(0, m.index - 36), m.index) + " " + current.slice(m.index + m[0].length, m.index + m[0].length + 10)));
  const elapsed = unique(intervals.map(m => count(m[3])).filter(n => n > 0 && n <= 24));
  const hours = unique(lengths);
  const duration = hours ?? elapsed;
  const volumeMatches = [...current.matchAll(/\b(\d[\d,]*)\s+(?:(?:pre[- ]?sorted|clean|finished|good|completed)\s+)?((?:t-?)?shirts?|returned orders?|returns?|orders?|meals?|items?|units?|cases?|trays?|boxes|towels?|pieces?|kits?|(?!hours?\b|people\b|workers?\b|employees?\b|minutes?\b|staff\b)[a-z-]+(?=\s+(?:together |as a team |in total )?(?:per|each|every)\s+(?:\w+[- ]hours? )?shift\b))\b([^.!?\n]{0,90})/g)]
    .filter(m => /\b(?:per|each|every|an?|in|during)\s+(?:(?:\w+)[ -]hours? )?shift\b/.test(m[3]) && !/\b(?:hour|day|week)\b/.test(m[3].split("shift")[0].replace(/\w+[ -]hour /, "")));
  const volumes = [...volumeMatches, ...intervals].map(m => +m[1].replace(/,/g, ""));
  const unit = (noun: string) => noun.replace(/^returned orders?$/, "returns").replace(/^t-?shirt/, "shirt").replace(/s$/, "");
  const units = new Set([...volumeMatches, ...intervals].map(m => unit(m[2])));
  const volume = unique(volumes);
  const schedule = hours && shifts ? hours * shifts : undefined;
  const inferred = duration && volume ? volume / duration : undefined;
  if (volume && targets[0]?.noun) units.add(unit(targets[0].noun));
  const conflict = (days.length && !dailyHours) || (intervals.length && (!elapsed || (hours && elapsed !== hours))) || units.size > 1 || (schedule && explicit.weekHours && schedule !== explicit.weekHours)
    || (inferred && explicit.perHour && inferred !== explicit.perHour)
    || !!schedule && !parseJobNumbers({ weekHours: schedule }).ok || lengths.length && !hours || volumes.length && !volume || runs.length && !shifts;
  const figures = { ...explicit };
  if (!conflict) {
    if (schedule && parseJobNumbers({ weekHours: schedule }).ok) figures.weekHours = schedule;
    if (inferred && parseJobNumbers({ perHour: inferred }).ok) figures.perHour = inferred;
  }
  const goalCount = targets.length === 1 ? targets[0] : null;
  const target = goalCount && goalCount.value > 0 && goalCount.value <= 1_000_000 ? goalCount.value : undefined;
  const perShift = goalCount?.unit === "shift" || (!goalCount?.unit && !!volumeMatches.length);
  const required = !conflict && target ? perShift && hours ? target / hours
    : goalCount?.unit === "day" && dailyHours ? target / dailyHours
    : goalCount?.unit === "week" && figures.weekHours ? target / figures.weekHours
    : /^h(?:our|r)$/.test(goalCount?.unit ?? "") ? target : undefined : undefined;
  const workflow = inferWorkflow(text);
  const retainCrew = keepCrew.test(text) || unchangedPayroll.test(text) ||
    /\bnot (?:planning|going) to (?:eliminate|cut|remove|reduce|replace) (?:\w+ ){0,6}(?:positions|employees|staff|jobs|people|hours|workers|payroll)\b|\b(?:cannot|can't|can’t|won't|won’t|will not|can not|not going to) (?:eliminate|cut|remove|reduce|replace|let go of) (?:any |our |the |existing |paid )*(?:employees|staff|jobs|people|hours|workers|payroll)\b|\b(?:no (?:paid )?hours (?:can|could) be (?:cut|removed|eliminated)|keep(?:ing)? (?:all |the |our )*(?:employees|staff|workers))\b/.test(text);
  const bottleneck = raw.match(/\b(?:bottlenecks?|holdup|slowest (?:step|part))\s+(?:is|are|comes? from)\s+([^.!?\n]+)/i)?.[1]?.trim();
  const nights = /\b(?:overnight|nights?|graveyard)\b/.test(text);
  const cost = /\b(?:spend less|save money|(?:lower|cut|reduce) (?:our |the )?(?:labor |staffing |operating )?costs?)\b/.test(text);
  const qualityFirst = /\b(?:first|top|primary) (?:priority|goal)[^.!?\n]{0,90}\b(?:error|errors|defects|quality|accuracy)\b/.test(text);
  const goal: Goal | null = qualityFirst ? "quality" : target ? "output" : nights ? "nights" : cost ? "cost" : inferGoal(text);
  return { retainCrew, bottleneck, figures, hours, dailyHours, shifts, volume, pay, maximum, setupMaximum, target, targetPeriod: goalCount?.unit, targetNoun: goalCount?.noun, required,
    perShift, workflow, goal, conflict: !!conflict || targets.length > 1 || ambiguous,
    noHiring: /\b(?:without (?:adding|hiring)|no (?:extra|additional|new) (?:workers|staff|people|hires))\b/.test(text),
    restrictions: raw.split(/[.!?\n]+/).filter(s => restriction.test(s)).map(s => s.trim()) };
}
export type Check = ReturnType<typeof jobCheck>;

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
