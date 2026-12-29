import { blankEconomics, emptyWork, workLabels, type Answer, type Economics, type Work } from "./managedContract";
import type { JobAdvice } from "./jobAdvice";
import type { UpdateTask } from "./taskUpdates";

// Separate from a job check, an offer alert and the newsletter. The selected
// permissions and the checked version are bound to a single inbox challenge.
export const FIRST_ROBOT_VERSION = "managed-review-2026-12-29.1";
export const REVIEW_AGREEMENT = "Fullshift may review this job privately, carry it into its deployment office and contact me about this job.";
export const WATCH_AGREEMENT = "Email me once if a benchmarked setup becomes available for this job. Keep my request privately for up to one year.";
export const SHARE_NUMBERS = "Include my cost and labor estimates in the private review.";
export type FirstRequest = UpdateTask & {
  email: string;
  consent: typeof FIRST_ROBOT_VERSION;
  intent: "review" | "watch";
  firstRobot: true;
  work: Work;
  payment: "buy" | "finance" | "unknown";
  economics?: Economics;
  shareNumbers?: true;
};
export type Reading = Pick<Work, "task" | "item" | "feed" | "finish" | "variation" | "unit"> & {
  scope: "first_robot" | "out_of_scope" | "unclear";
};
export type ReviewItem = {
  id: string; revision: number; at: number; outcome: Answer["reason"]; request: FirstRequest;
  stage: "review" | "watch" | "notified" | "transferred" | "test" | "paused";
  business: string; ready: boolean;
};

export const outcomeText: Record<Answer["reason"], string> = {
  matched: "A complete setup has met your pace and quality target on comparable work. We’ll check the differences at your site before you commit.",
  missing: "We need a little more detail to compare your job with a measured run.",
  no_evidence: "We don’t have an approved setup for this combination of work, materials and finish yet.",
  pace: "The setups we’ve verified for this task fall short of your deadline.",
  quality: "The setups we’ve verified for this task fall short of your quality target.",
  offline: "We couldn’t check the latest benchmarks. Your job hasn’t been ruled out.",
};
export const outside = (task: string, advice?: JobAdvice) =>
  advice?.firstRobot?.scope === "out_of_scope" ||
  /\b(?:retrofit|repair (?:our|my|the) robot|(?:already (?:own|have|use)|upgrade|reprogram) (?:our |a |an |my )?(?:existing |industrial |AI )?robot|(?:only|just) (?:need|want) (?:a )?(?:gripper|fixture|software|consulting)|without (?:any )?AI|traditional automation only)\b/i.test(task) ||
  (/\b(?:invoice|email|data entry|spreadsheet|website|bookkeeping|payroll)\b/i.test(task) &&
   !/\b(?:pack|sort|pick|physical|arm|parts?|tray|box|shelf|tote|carton|lift|move|label)\w*\b/i.test(task));

// An older check or an unavailable model can still suggest obvious, correctable
// details. No default throughput, payroll change or shift length is invented.
export function firstReading(task: string, advice?: JobAdvice): Work {
  const w = emptyWork();
  const hint = advice?.firstRobot;
  const t = task.toLowerCase();
  const target = advice?.target;
  const unit = target?.unit?.toLowerCase().replace(/(?:es|s)$/,"");
  if (hint) {
    const {scope, ...suggestion} = hint;
    Object.assign(w, suggestion);
  } else {
    w.task = /\btrays?\b/.test(t) ? "tray" : /\bkits?\b/.test(t) ? "tray" :
      /\bpack(?:ing)?\b.*\b(?:boxes|box|orders?|mailers?)\b/.test(t) ? "pack" :
      /\bstack(?:ing)?\b/.test(t) ? "stack" : /\bfold(?:ing)?\b/.test(t) ? "fold" :
      /\bpick(?:ing)?\b.*\b(?:place|placing|into)\b/.test(t) ? "transfer" : null;
    w.item = /\b(?:bags?|packs?|pouches|pouch|sachets?)\b/.test(t) ? "bag" :
      /\b(?:boxes|box|cartons?)\b/.test(t) ? "box" : /\bbottles?\b/.test(t) ? "bottle" : null;
    w.feed = /\b(?:separated|individually|spaced)\b/.test(t) ? "separate" :
      /\b(?:pile|piled)\b/.test(t) ? "pile" : /\bconveyor\b/.test(t) ? "belt" : null;
    if (/\b(?:different|varied|varying|random|changing) (?:positions?|orientations?|angles?)\b/.test(t)) w.variation.push("pose");
    if (/\b(?:mixed|different|varying) (?:sizes?|products?)\b/.test(t)) w.variation.push("mix");
    if (/\blabel(?:s)? (?:facing |side )?up\b/.test(t)) w.finish.push("up");
    if (/\bone\b.{0,55}\b(?:each|every|per)\b/.test(t)) w.finish.push("single");
  }
  if (!w.unit && unit) w.unit = (Object.keys(workLabels.unit) as Work["unit"][]).find(k => k===unit) ?? null;
  if (target && Number.isInteger(target.value) && target.value > 0) {
    w.units = target.value;
    w.windowHours = target.period === "hour" ? 1 : target.period === "shift" ? advice?.basis?.shiftHours ?? null :
      target.period === "day" ? advice?.basis?.dailyHours ?? null : advice?.basis?.weekHours ?? null;
  }
  const quality = advice?.metrics?.find(m=>m.unit==="percent" && /success|independent|accuracy/i.test(m.label) && (m.bound==="≥" || m.bound===""));
  if (quality && quality.target > 0 && quality.target <= 100) w.minimumSuccess = quality.target;
  return w;
}
export function firstNumbers(advice?: JobAdvice): Economics {
  const b = advice?.basis;
  return { ...blankEconomics(), management: 300, months: 12, extraContribution: 0,
    hourlyCost: b?.pay ?? null,
    monthlyLaborHours: b?.people && b.weekHours ? Math.round(b.people * b.weekHours * 52 / 12 * 100) / 100 : null,
    avoidedHours: b?.payroll === "unchanged" ? 0 : null };
}
