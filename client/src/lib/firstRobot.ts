import { blankEconomics, emptyWork, workLabels, type Answer, type Economics, type Work } from "./managedContract";
import type { JobAdvice } from "./jobAdvice";
import { setupForJob, trayDailyLimit } from "../data/deployableSetups";
import type { UpdateTask } from "./taskUpdates";

// Separate from a job check, an offer alert and the newsletter. The selected
// permissions and the checked version are bound to a single inbox challenge.
export const FIRST_ROBOT_VERSION = "managed-review-2026-12-29.1";
export const REVIEW_AGREEMENT =
  "Fullshift may review this job privately, carry it into its deployment office and contact me about this job.";
export const WATCH_AGREEMENT =
  "Email me once if a benchmarked setup becomes available for this job. Keep my request privately for up to one year.";
export const SHARE_NUMBERS = "Include my cost and labor estimates in the private review.";
export type FirstRequest = UpdateTask & {
  shownSetup?: string;
  email: string;
  consent: typeof FIRST_ROBOT_VERSION;
  intent: "review" | "watch";
  firstRobot: true;
  work: Work;
  city?: string;
  payment: "buy" | "finance" | "unknown";
  economics?: Economics;
  shareNumbers?: true;
};
export type Reading = Pick<Work, "task" | "item" | "feed" | "finish" | "variation" | "unit"> & {
  scope: "first_robot" | "out_of_scope" | "unclear";
};
export type ReviewItem = {
  id: string;
  revision: number;
  at: number;
  outcome: Answer["reason"];
  request: FirstRequest;
  stage: "review" | "watch" | "notified" | "transferred" | "test" | "paused";
  business: string;
  confirmedBusiness?: string;
  ready: boolean;
  run?: Answer["run"];
  caseId?: string;
};

export const outcomeText: Record<Answer["reason"], string> = {
  matched:
    "A complete setup met your pace and quality requirements on similar work. We’ll check the differences at your site before you buy.",
  missing: "We need a little more detail to compare your job with a measured run.",
  no_evidence: "We don’t have an approved setup for this combination of work, materials and finish yet.",
  pace: "The setups we’ve verified for this task fall short of your deadline.",
  quality: "The setups we’ve verified for this task fall short of your quality target.",
  offline: "We couldn’t check the latest benchmarks. Your job hasn’t been ruled out.",
};
export const outside = (task: string, advice?: JobAdvice) =>
  advice?.firstRobot?.scope === "out_of_scope" ||
  /\b(?:programmed (?:robots?|arms?) only|dedicated (?:machines?|machinery) only|monitoring only|(?:only|just) (?:want|need) (?:monitoring|(?:a |an )?automation consultant)|(?:buy|sell) (?:the |an? )?(?:arm|robot) only)\b/i.test(
    task,
  ) ||
  /\b(?:retrofit|repair (?:our|my|the) robot|(?:already (?:own|have|use)|upgrade|reprogram) (?:our |a |an |my )?(?:existing |industrial |AI )?robot|(?:only|just) (?:need|want) (?:a )?(?:gripper|fixture|software|consulting)|without (?:any )?AI|traditional automation only)\b/i.test(
    task.replace(/\b(?:don['’]t|not|never)\s+already\s+/gi, " "),
  ) ||
  (/\b(?:invoice|email|data entry|spreadsheet|website|bookkeeping|payroll)\b/i.test(task) &&
    !/\b(?:pack|sort|pick|physical|arm|parts?|tray|box|shelf|tote|carton|lift|move|label)\w*\b/i.test(task));

// Multiple quality goals can describe the same result. Keep the strongest
// lower bound, including the distinction between “at least” and “over”.
export function successGoal(advice?: JobAdvice) {
  let goal: { target: number; strict: boolean } | null = null;
  for (const m of advice?.metrics ?? []) {
    if (m.unit !== "percent" || !/success|independent|accuracy/i.test(m.label) ||
        !["≥", ">", ""].includes(m.bound) || !(m.target > 0)) continue;
    if (!goal || m.target > goal.target || (m.target === goal.target && m.bound === ">"))
      goal = { target: m.target, strict: m.bound === ">" };
  }
  return goal;
}

// An older check or an unavailable model can still suggest obvious, correctable
// details. No default throughput, payroll change or shift length is invented.
export function firstReading(task: string, advice?: JobAdvice): Work {
  const w = emptyWork();
  const hint = advice?.firstRobot;
  const t = task.toLowerCase();
  const target = advice?.target;
  const unit = target?.unit
    ?.toLowerCase()
    .replace(/boxes$/, "box")
    .replace(/s$/, "");
  if (hint) {
    const { scope, ...suggestion } = hint;
    Object.assign(w, suggestion);
  } else {
    w.task = /\bunstack(?:ing)?\b/.test(t)
      ? "unstack"
      : /\bstack(?:ing)?\b/.test(t)
        ? "stack"
        : /\bfold(?:ing)?\b/.test(t)
          ? "fold"
          : /\bclear(?:ing)?\b.*\btable\b.*\btray\b/.test(t)
            ? "clearTable"
            : /\b(?:sweep|sweeping)\b/.test(t)
              ? "sweep"
              : /\bmicrowave\b/.test(t) && /\bbowl\b/.test(t) && /\b(?:unload|remove|take out)\b/.test(t)
                ? "microwave"
                : /\b(?:fill|filling|into|in|per) (?:each |every |a |the )?(?:shipping )?(?:trays?|kits?)\b/.test(t)
                  ? "tray"
                  : /\bpack(?:ing)?\b.*\b(?:boxes|box|orders?|mailers?)\b/.test(t)
                    ? "pack"
                    : /\bpick(?:ing)?\b.*\b(?:place|placing|into)\b/.test(t)
                      ? "transfer"
                      : null;
    w.item = /\bbowls?\b/.test(t)
      ? "bowl"
      : /\b(?:cups?|mugs?)\b/.test(t)
        ? "cup"
        : /\bscrews?\b/.test(t)
          ? "screw"
          : /\bcables?\b/.test(t)
            ? "cable"
            : /\b(?:bags?|packs?|pouches|pouch|sachets?)\b/.test(t)
              ? "bag"
              : /\b(?:boxes|box|cartons?)\b/.test(t)
                ? "box"
                : /\bbottles?\b/.test(t)
                  ? "bottle"
                  : null;
    w.feed = /\b(?:separated|individually|spaced)\b/.test(t)
      ? "separate"
      : /\b(?:pile|piled)\b/.test(t)
        ? "pile"
        : /\bconveyor\b/.test(t)
          ? "belt"
          : null;
    if (/\b(?:different|varied|varying|random|changing) (?:positions?|orientations?|angles?)\b/.test(t))
      w.variation.push("pose");
    if (/\b(?:mixed|different|varying) (?:sizes?|products?)\b/.test(t)) w.variation.push("mix");
    if (/\blabel(?:s)? (?:facing |side )?up\b/.test(t)) w.finish.push("up");
    if (/\bupright\b/.test(t)) w.finish.push("upright");
    if (/\bone\b.{0,55}\b(?:each|every|per)\b/.test(t)) w.finish.push("single");
  }
  // A fixed presentation is a positive statement, distinct from an unanswered question.
  if (!w.variation.length && /(?:^|[.!?]\s*)(?:nothing changes(?: from one item to the next)?|no variation)(?:[.!?]|$)/.test(t))
    w.variation = ["fixed"];
  // Never collapse an explicit requirement for new items into a familiar assortment.
  const additions = t
    .replace(/\b(?:nothing changes|no variation) except (?:for )?/g, "including ")
    .replace(/\b(?:no|without|never|not|except|excluding)\s+(?:any\s+)?(?:brand[- ]|previously )?(?:new|unseen|unfamiliar)\s+(?:skus?|products?|items?|parts?)\b/g, "");
  if (/\b(?:unseen|new|unfamiliar) (?:skus?|products?|items?|parts?)\b/.test(additions) && !w.variation.includes("unseen"))
    w.variation = [...w.variation,"unseen"];
  if (!w.unit && unit) w.unit = (Object.keys(workLabels.unit) as Work["unit"][]).find((k) => k === unit) ?? null;
  if (target && Number.isInteger(target.value) && target.value > 0) {
    w.units = target.value;
    w.windowHours =
      target.period === "hour"
        ? 1
        : target.period === "shift"
          ? (advice?.basis?.shiftHours ?? null)
          : target.period === "day"
            ? (advice?.basis?.dailyHours ?? null)
            : (advice?.basis?.weekHours ?? null);
  }
  w.minimumSuccess = successGoal(advice)?.target ?? null;
  return w;
}
// Preserve the public filmed example during the staged release. An ID from a
// model cannot override explicit differences in the work, pace or quality.
export function publishedAssessment(words: string, advice: JobAdvice, pace?: number | null, now = Date.now()):
  { match: ReturnType<typeof setupForJob>; gap?: string; required?: number; goal?: ReturnType<typeof successGoal>; unit?: string; current?: boolean } | null {
  if (advice.managedReview || outside(words, advice) || advice.firstRobot?.scope === "unclear") return null;
  const work = firstReading(words, advice);
  const fromTarget = work.units && work.windowHours ? work.units / work.windowHours : 0;
  const required = Math.max(pace ?? 0, fromTarget);
  // Check task identity and freshness before using even a negative comparison.
  const match = setupForJob(advice, null, now);
  if (!match) return null;
  if (match.setup.id === "setup-clear-table-to-tray") {
    const reading = advice.firstRobot;
    if (
      /\b(?:shipping|kitting|packs?|sachets?|pouches?|conveyor|cartons?)\b/i.test(words) ||
      !/\b(?:table(?:top)?s?|work surfaces?)\b/i.test(words) ||
      !/\btrays?\b/i.test(words) ||
      !/\b(?:cutlery|silverware|spoons?|forks?|utensils?|paper cups?|small lids?|tableware)\b/i.test(words) ||
      (reading?.task && reading.task !== "clearTable") ||
      (reading?.item && !["setting", "cup"].includes(reading.item)) ||
      (reading?.feed && !["table", "separate"].includes(reading.feed)) ||
      (work.unit && !["table", "tray"].includes(work.unit)) ||
      (advice.target?.unit && !/^(?:tables?|trays?)$/i.test(advice.target.unit.trim())) ||
      work.variation.some((v) => !["mix", "pose", "fixed"].includes(v)) ||
      work.finish.some((v) => !["clear", "place"].includes(v))
    ) return null;
    // The published station's starting envelope is four operating hours per day.
    const period = advice.target?.period;
    const bestPace = Math.max(...match.tests.map(t => t.unitsPerHour));
    const perDay = trayDailyLimit * bestPace;
    const tooMany = { match: null, gap: `At about ${bestPace} trays an hour, this setup falls short of your target within its four-hour daily limit.` };
    if (required > bestPace) {
      const target = period === "hour" && work.units === required ? ` You need ${required} an hour.` : " Your job needs a faster pace.";
      return { match: null, gap: `The tested setup cleared about ${bestPace} trays an hour, including time for someone to reset the table.${target}` };
    }
    if (work.units && (period === "day" || period === "shift") && work.units > perDay) return tooMany;
    if (work.units && period === "week") {
      const { weekHours, dailyHours } = advice.basis ?? {};
      // Use a stated regular schedule when it resolves to a whole number
      // of days. Even with no schedule a week never has more than seven.
      const days = weekHours && dailyHours ? weekHours / dailyHours : 7;
      if (work.units > perDay * (Number.isInteger(days) && days > 0 ? Math.min(days, 7) : 7)) return tooMany;
    }
  }
  const goal = successGoal(advice);
  const atPace = match.tests.filter((t) => t.unitsPerHour >= required);
  const tests = atPace.filter((t) => t.right * 100 >= 95 * t.tries && (!goal ||
    (goal.strict ? t.right * 100 > goal.target * t.tries : t.right * 100 >= goal.target * t.tries)
  ));
  if (tests.length) return {
    match: { setup: match.setup, tests }, required, goal,
    current: !!(required && !advice.target && advice.baseline),
    unit: work.unit ? workLabels.unit[work.unit].toLowerCase() : match.setup.id === "setup-clear-table-to-tray" ? "trays" : "units",
  };
  if (!goal || !atPace.length) return null;
  const best = atPace.reduce((a, b) => a.right * b.tries >= b.right * a.tries ? a : b);
  return { match: null, gap: `The setup got ${best.right} of ${best.tries} attempts right. Your job requires ${goal.strict ? "more than" : "at least"} ${goal.target}% success.` };
}

// Explain the first visible run. Its rate and success must come from the
// same test, including when different tests excel at different things.
export function publishedExplanation(result: ReturnType<typeof publishedAssessment>) {
  if (!result?.match) return result?.gap;
  const { match, required, goal, unit, current } = result;
  const run = match.tests[0];
  const lines = [match.setup.id === "setup-clear-table-to-tray"
    ? "Two robot arms cleared cutlery, small lids and paper cups from a table onto a tray."
    : match.setup.title + "."];
  if (!required) {
    lines.push("We need your required pace to check whether this setup can keep up.");
  } else {
    const difference = Math.floor(run.unitsPerHour - required);
    const reference = current ? "current pace" : "speed target";
    lines.push(difference >= 2 && unit && unit !== "another unit"
      ? `The test beat your ${reference} by about ${difference} ${unit} an hour.`
      : `The test met your ${reference}.`);
  }
  if (goal) {
    const exact = run.right * 100 === goal.target * run.tries;
    lines.push(exact
      ? `It matched your ${goal.target}% success target exactly.`
      : `It exceeded your ${goal.target}% success threshold.`);
  }
  return lines.join(" ");
}

export function publishedMatch(words: string, advice: JobAdvice, pace?: number | null, now = Date.now()) {
  return publishedAssessment(words, advice, pace, now)?.match ?? null;
}
// A quote about wages may have been removed from the separate review copy.
// Never reattach it through the agent's requirement list.
export function reviewCopy(task: UpdateTask): UpdateTask {
  const { requirements: f, ...base } = task;
  if (!f) return task;
  const text = [task.task, task.context].filter(Boolean).join(" ").replace(/\s+/g, " ");
  const exact = (v: string) => text.includes(v.replace(/\s+/g, " "));
  const requirements = { ...f, retained: f.retained && exact(f.retained) ? f.retained : null };
  for (const k of [
    "items",
    "presentation",
    "acceptance",
    "steps",
    "constraints",
    "bottlenecks",
    "exceptions",
    "quantities",
    "future",
  ] as const)
    if (f[k]) requirements[k] = f[k].filter(exact);
  return { ...base, requirements };
}
export function firstNumbers(advice?: JobAdvice): Economics {
  const b = advice?.basis;
  return {
    ...blankEconomics(),
    management: 300,
    months: 12,
    extraContribution: 0,
    hourlyCost: b?.pay ?? null,
    monthlyLaborHours: b?.people && b.weekHours ? Math.round(((b.people * b.weekHours * 52) / 12) * 100) / 100 : null,
    avoidedHours: b?.payroll === "unchanged" ? 0 : null,
  };
}
