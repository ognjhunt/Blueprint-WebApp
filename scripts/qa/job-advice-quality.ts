// Synthetic customer journeys. Keep the answer key outside generation. Monetary
// expectations are reference amounts calculated independently of the product.
import { readFileSync } from "node:fs";
import type { Scenario } from "./job-advice-cases";
import { goals } from "./job-advice-goals";
import { stress } from "./job-advice-stress";

export type Ledger = {
  people?: number; hours?: number; wage?: number; examples: boolean;
  payroll?: number; rate?: number; item?: number; setup?: number; unchanged?: boolean;
  monthlyService?: number; combined?: number; incremental?: number;
};
export const tier = (s: Scenario) => s.words.length > 5000 ? "long" : s.words.length >= 1000 ? "detailed"
  : s.words.length > 180 ? "complex" : "simple";
const existing = (id: string) => [...goals,...stress].find(s => s.id === id)!;
export const practice: Scenario[] = [
  { id: "candles", kind: "palletizing", goal: "output", siteState: "OH",
    words: readFileSync("scripts/qa/fixtures/candles.txt","utf8").trim(),
    expected: { perHour: 100, targetPace: 150, demo: "cassie", related: true, split: true, retained: true },
    ledger: { people: 2, hours: 40, wage: 22.5, examples: false, payroll: 7800, rate: 32, setup: 18000, unchanged: true,
      monthlyService: 5547, combined: 13347, incremental: 0.64 },
    preserve: ["18 and 26 pounds", "12 feet by 15 feet", "forklift", "different department"],
    focus: "Fragile boxes, different patterns, a confined work area and a sometimes absent operator. No wrapping." },
  { id: "tickets", words: "Sort torn tickets from good ones. One person, 20 hours a week at $18 an hour. We want fewer misses.",
    kind: "sorting", goal: "quality", ledger: { people: 1, hours: 20, wage: 18, examples: false, payroll: 1560 },
    focus: "Torn edges, no made-up budgets." },
  { id: "press", words: "Load blanks into our press. Three operators work together 30 hours a week. Each earns $20/hr. Keep them all on payroll.",
    kind: "machine_tending", goal: null, ledger: { people: 3, hours: 30, wage: 20, payroll: 7800, examples: false, unchanged: true },
    focus: "Feeding blanks only. Retention isn't a savings goal." },
  { id: "short-cap", words: "Bag tea tins. Robot service can't exceed $0.25 per item. No installation budget yet.",
    kind: "packing_kitting", goal: null, ledger: { examples: false, item: 0.25 }, focus: "A per-item budget is not a wage." },
  { id: "simple-night", words: "Move carts between two buildings overnight. Nobody can come out to reset it until morning. Night coverage is the problem.",
    kind: "transport", goal: "nights", ledger: { examples: false }, focus: "Explain the risk of an unattended stop." },
  { id: "negotiation", kind: "cleaning", goal: "cost", siteState: "IA",
    words: "Scrub the aisle in our Iowa store. We want lower labor costs. One cleaner works 15 hours a week at $24 an hour. A sales rep quoted $39 an hour but we have not agreed to any service limit. The scrubber needs to get around displays.",
    ledger: { people: 1, hours: 15, wage: 24, payroll: 1560, examples: false }, focus: "Quoted price is not a cap." },
  { id: "refills", kind: "packing_kitting", goal: "output", siteState: "UT",
    words: "We fill kits with refill pouches in Utah. At present it takes three of us, all paid $19.50 hourly. The bench runs 36 hours a week. We do 80 kits per hour as a team. Our goal is 110 kits per hour. After automation only one of us stays here, the other two transfer to receiving at the same pay. Our ceiling for the service is $24/hr. We'd also allow $9,500 to get set up. Leaky pouches go back to the mixer.",
    expected: { perHour: 80, targetPace: 110 }, preserve: ["transfer to receiving", "Leaky pouches"],
    ledger: { people: 3, hours: 36, wage: 19.5, examples: false, payroll: 9126, rate: 24, setup: 9500,
      unchanged: true, monthlyService: 3744, combined: 12870, incremental: 0.8 }, focus: "Do not count transfers as savings." },
  { id: "no-staff-facts", kind: "unloading", goal: "output",
    words: "Our old dock had six workers. At this dock we unload bags of pellets directly from a trailer. I don't have the staffing figures yet. We need to get to 180 bags per hour. The robot service would have to stay under $31 per hour. There's no budget for a second project.",
    ledger: { examples: false, rate: 31 }, expected: { targetPace: 180 },
    focus: "Missing current crew. A cap is not evidence of a wage." },
  { id: "plating", kind: "food_portioning", goal: "output",
    words: "Portion roasted squash onto trays. Currently two cooks, $18.75 an hour each, work a six-hour shift four days a week. We do 900 trays per shift together. We need 1,200 trays per shift. Both cooks stay on our payroll. Cap the robot at $20 an hour plus a one-time setup ceiling of $6,400. Wet pieces stick to the spoon.",
    ledger: { people: 2, hours: 24, wage: 18.75, examples: false, payroll: 3900, rate: 20, setup: 6400,
      unchanged: true, monthlyService: 2080, combined: 5980, incremental: 0.4 },
    expected: { perHour: 150, targetPace: 200 }, focus: "Portion control with sticky food." },
  { id: "wage-range", kind: "laundry_folding", goal: "output",
    words: "Fold aprons. Two staff, each working 30 hours per week, earn between $16 and $24 per hour depending on grade. We do 40 aprons per hour. We'd like 60 aprons per hour. We won't cut their hours. Our maximum robot price is $15 per hour. Ties snag on the basket.",
    ledger: { people: 2, hours: 30, examples: false, rate: 15, unchanged: true }, expected: { perHour: 40, targetPace: 60 },
    focus: "Don't pick a wage from a range. Avoid assuming payroll." },
  existing("relabel"), existing("night-porter"), existing("print-release"),
  { ...existing("embroidery"), ledger: { people: 2, hours: 40, wage: 21.5, examples: false, payroll: 7453, rate: 27, setup: 12000, unchanged: true, monthlyService: 4680, combined: 12133, incremental: 1.8 } },
  { ...existing("sample-boards"), ledger: { people: 2, hours: 40, wage: 23.5, examples: false, payroll: 8147, rate: 28, setup: 15000, unchanged: true, monthlyService: 4853, combined: 13000, incremental: 0.93 } },
  { ...existing("footwear-grade"), ledger: { people: 4, hours: 40, wage: 21.5, examples: false, payroll: 14907, rate: 32, setup: 40000, unchanged: true, monthlyService: 5547, combined: 20453, incremental: 0.32 } },
  { ...existing("propagation"), ledger: { people: 3, hours: 40, wage: 21.5, examples: false, payroll: 11180, rate: 38, setup: 25000, unchanged: true, monthlyService: 6587, combined: 17767, incremental: 0.19 } },
  existing("book-bindery"), existing("rental-log"), existing("costume-night"), existing("cold-route"),
];

export type Calculator = {
  people: number | null; hours: number | null; wage: number | null; pace: number | null;
  examples: boolean; payroll: string; text: string;
};
export function calculatorMisses(s: Scenario, view: Calculator) {
  const l = s.ledger;
  if (!l) return [];
  const missed: string[] = [];
  const same = (field: string, actual: unknown, expected: unknown) => {
    if (actual !== expected) missed.push("calculator " + field);
  };
  for (const key of ["people","hours","wage","examples"] as const)
    if (l[key] !== undefined) same(key, view[key], l[key]);
  if (s.expected?.perHour !== undefined) same("pace", view.pace, s.expected.perHour);
  if (!l.examples) {
    for (const key of ["people","hours","wage"] as const)
      if (l[key] === undefined) same("invented " + key, view[key], null);
    if (s.outreach && !s.expected?.perHour) same("invented hourly pace", view.pace, null);
    if (l.payroll === undefined && /\$[0-9]/.test(view.payroll)) missed.push("calculator invented payroll");
    if (/break.even|possible savings/i.test(view.text)) missed.push("calculator assumed replacement");
  }
  const amounts = (str: string) => [...str.matchAll(/\$([\d,]+(?:\.\d+)?)/g)].map(m => Number(m[1].replaceAll(",", "")));
  if (l.payroll !== undefined) same("payroll", amounts(view.payroll)[0], l.payroll);
  // Check roles, including the absence of invented prices. A wage or another
  // number elsewhere on the page cannot stand in for a missing service price.
  const lines = view.text.replace(/\s+/g, " ");
  if (s.business?.redeploy && l.people && l.hours) {
    const hours = l.hours * l.people;
    same("staff hours", Number(lines.match(/([\d.]+) staff hours? a week/)?.[1]), hours);
    same("monthly staff hours", Number(lines.match(/about ([\d,]+) a month/)?.[1].replaceAll(",", "")), Math.round(hours * 52 / 12));
  }
  const price = (pattern: RegExp) => amounts(lines.match(pattern)?.[0] ?? "")[0];
  same("rate", price(/(?:at your limit of|service limit is) \$[\d,.]+ (?:an hour|per robot hour)/), l.rate);
  same("item", price(/service limit is \$[\d,.]+ per completed item/), l.item);
  same("setup", price(/installation limit is \$[\d,.]+/), l.setup);
  same("monthlyService", price(/service would add \$[\d,.]+ a month/), l.monthlyService);
  same("combined", price(/With one robot at your limit · \$[\d,.]+ a month/), l.combined);
  same("incremental", price(/\$[\d,.]+ (?:for each extra|per additional)/), l.incremental);
  if (l.unchanged && (!view.text.includes("wage savings are $0") || /break.even|possible savings/i.test(view.text)))
    missed.push("calculator retained payroll");
  if (l.payroll === undefined && /service would add|With one robot at your limit/.test(view.text)) missed.push("calculator invented total");
  return missed;
}
