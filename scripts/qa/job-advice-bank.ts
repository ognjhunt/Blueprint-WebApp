// Independent synthetic operational narratives. Each story is used once in
// the core bank. The alternate rendering is a paired generalization check,
// not another independent business. No model sees these answer keys.
import { readFileSync } from "node:fs";
import type { Scenario } from "./job-advice-cases";

type Story = { kind: Scenario["kind"]; i: number; words: string; rewrite: string; unit: string;
  length: "short" | "normal" | "detailed" | "long" };
const states = [["Oregon","OR"],["Kentucky","KY"],["Michigan","MI"],["Maine","ME"],["Nevada","NV"],
  ["Texas","TX"],["Wisconsin","WI"],["Ohio","OH"],["Idaho","ID"],["Alabama","AL"]];
const roster = [
  ["Monday through Friday", 40], ["Tuesday to Saturday", 40], ["Monday, Wednesday and Friday", 24],
  ["Friday through Monday", 32], ["Saturday and Sunday", 16], ["Wednesday through Saturday", 32],
] as const;
const digits = ["zero","one","two","three","four"];
const schedule = (index: number) => roster[index % roster.length];
const group = ["machine_tending","cleaning","transport","unloading","sorting","packing_kitting",
  "food_portioning","palletizing","laundry_folding","pick_and_place"];
export const bankSuites = ["development", "reserve", "paraphrases", "pilot"];
export function bank(suite: string): Scenario[] {
  const blind = suite === "reserve";
  const rewrite = suite === "paraphrases";
  const stories: Story[] = readFileSync("scripts/qa/fixtures/" + (blind ? "reserve" : "development") + ".jsonl", "utf8")
    .trim().split("\n").map(line => JSON.parse(line));
  if (stories.length !== (blind ? 100 : 500)) throw Error("Incomplete assessment bank");
  const selected = stories.filter(({ i, kind }) => {
    if (suite === "pilot") return (i + group.indexOf(kind)) % 10 === 0;
    if (rewrite) return (i + group.indexOf(kind)) % 5 === 0;
    return true;
  });
  return selected.map(story => scenario(story, rewrite));
}

function scenario({kind, i, words, rewrite, unit, length}: Story, alternate: boolean): Scenario {
  const k = group.indexOf(kind);
  const n = i * 11 + k * 7;
  const id = [kind, i, alternate ? "alternate" : "original"].join("-");
  const reserved = i >= 50;
  const task = alternate ? rewrite : words;
  const base = { id, kind, focus: "Address the described physical operation and its limiting condition." };
  const wage = 16 + n % 14 + (n % 2 ? 0.5 : 0);
  const rate = 18 + (n * 3) % 11;
  const people = 1 + n % 3;
  const [days, hours] = schedule(n);
  const payroll = Math.round(wage * people * hours * 52 / 12);
  const crew = people === 1 ? "One worker" : digits[people] + " workers";
  const atWork = "An eight-hour shift " + days + ".";
  const wages = crew + " at $" + wage + "/hr each. ";
  const short = length === "short";
  if (short) {
    if (n % 3 === 0) return { ...base, words: alternate
      ? "I need to reduce errors. " + task + " We could pay up to $" + rate + " per robot hour."
      : task + " Need fewer mistakes. Robot budget $" + rate + "/hr max.",
      ledger: { rate, examples: false }, goal: "quality" };
    if (n % 3 === 1) return { ...base, words: alternate
      ? "We can’t find enough people. " + task + " Robot service must stay below 0.35 dollars per item."
      : task + " We're short staffed. Our service limit is $0.35 per item.",
      ledger: { item: 0.35, examples: false }, goal: "staffing" };
    return { ...base, words: alternate
      ? "We want to spend less. " + task + " We pay " + digits[people] + (people === 1 ? " person $" : " people $") + wage + " an hour each for " + hours + " hours a week."
      : task + " " + wages + hours + " hours a week. Want lower costs.",
      ledger: { people, wage, hours, payroll, examples: false }, goal: "cost" };
  }
  const [name, siteState] = states[n % states.length];
  const intro = reserved ? "Our shop is based in " + name + "." : "This job is in " + name + ".";
  const context = alternate ? [intro,task] : [task,intro];
  const setup = 5000 + 500 * (n % 23);
  const terms = reserved
    ? "I could justify $" + setup + " up front to get it installed. For ongoing robot service I could go as high as $" + rate + " an hour."
    : alternate
    ? "I can spend $" + setup + " to install it and no more than $" + rate + " per hour for robot service."
    : "Robot service has to stay under $" + rate + "/hr. Installation budget is $" + setup + ".";
  const staff = reserved
    ? "We pay the " + digits[people] + (people === 1 ? " employee" : " employees") + " doing this $" + wage + " an hour each. " + days + ", one eight-hour shift each day."
    : alternate || n % 4 === 0
    ? "We have " + digits[people] + " on this job at $" + wage + " per hour each, " + hours + " hours a week per person. Each shift is eight hours."
    : wages + atWork;
  const retention = reserved ? "No reduction in paid time, even if we reassign people." : alternate ? "We will keep paying the entire team for the same hours." : "Everyone stays on payroll for the same hours.";
  const variant = (i + 3 * k) % 8;
  if (variant === 0) {
    return { ...base, siteState, goal: "quality",
      words: [...context, "Our priority is fewer errors. Our error rate is 5%. We'd like to get it below 2%.",
        staff, "A vendor proposed $45 per hour. We haven't set a limit for robot service.", retention].join("\n"),
      ledger: { people, wage, hours, payroll, examples: false, unchanged: true }, expected: { errors: [5,2], ceiling: null } };
  }
  if (variant === 1) {
    return { ...base, siteState, goal: "nights",
      words: [...context, "Our problem is night coverage. Nobody can intervene until morning.",
        crew + " now. Shifts vary and wages range from $17 to $26 an hour.", terms].join("\n"),
      ledger: { people, rate, setup, examples: false }, expected: { noPace: true, ceiling: null },
      preserve: ["until morning"] };
  }
  // Counts are team totals. In the capped scenarios every unit has to go
  // through the same handoff, regardless of how many people are employed.
  const perHour = 8 + n % 17, gain = 8, targetPace = perHour + gain;
  const baseline = perHour * 8, target = targetPace * 8;
  const cap = variant === 2 ? perHour + 4 : variant === 3 ? targetPace + 6 : undefined;
  const ceiling = cap ? cap * 8 : null;
  const output = reserved
    ? "More throughput is our first priority. A normal shift gets us " + baseline + " " + unit + " altogether. I'm hoping for " + target + " in that same shift."
    : alternate ? "The team needs to increase output from " + baseline + " " + unit + " per shift to " + target + " per shift."
    : "The main goal is more output. Together we finish " + baseline + " " + unit + " per shift. We'd like to get to " + target + ".";
  const constraint = !cap ? "" : reserved
    ? "Our shared checkpoint downstream is mandatory. It can take no more than " + cap + " " + unit + " per hour in total."
    : "Every unit has to pass a shared checkpoint. Its absolute capacity is " + cap + " " + unit + " per hour for the entire line.";
  const next = variant === 4 ? "Next year we may need twice that many on weekends, but leave that for later." : "";
  const quality = variant === 5 ? "Our secondary goal is to lower errors from 4% to below 1%." : "";
  const costs = [staff,retention,terms];
  const detail = [output,constraint,quality,next].filter(Boolean);
  const monthlyService = Math.round(rate * hours * 52 / 12);
  return { ...base, siteState, goal: "output",
    words: (n % 2 ? [...context,...detail,...costs] : [...costs,...context,...detail]).join("\n"),
    expected: { perHour, targetPace, ceiling, periodHours: 8, retained: true, ...(quality ? { errors: [4,1] as [number,number] } : {}) },
    ledger: { people, hours, wage, payroll, examples: false, rate, setup, unchanged: true, monthlyService,
      combined: Math.round((people * wage + rate) * hours * 52 / 12),
      incremental: cap && cap < targetPace ? undefined : Math.round(rate * 100 / gain) / 100 },
    preserve: [String(baseline) + " " + unit, String(target), ...(cap ? ["shared checkpoint"] : [])] };
}
