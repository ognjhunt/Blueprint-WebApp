import type { OfferJobType } from "./pilotOffers";
import { JOB_DESCRIPTION_MAX_LENGTH } from "./jobDescriptionLimit";
import type { Goal } from "./checkModel";

// Independent of posting and email consent. A new purpose or provider needs a
// new notice and version. Only the reviewed task goes to the model, and beside
// it what a video the person added shows (`jobCheckVideo.ts`). The
// optional email link belongs to the private archive, never the model input.
// 2026-12-21.1 (owner, 2026-12-21, "cut it to the minimum"): the shortest words that still say it. "Your check" is
// the description, any video added to it and the results. The pair is pinned in
// `client/tests/recordedStatements.guard.test.ts`, with the two before it.
export const ADVICE_VERSION = "job-advice-2026-12-21.1";
export const ADVICE_NOTICE = "We save your check privately for one year to improve job checks.";
// The notice of 2026-12-20, the first under which a check could carry a video, which it named outright. A page still
// open from then presses under it; its words cover a check with or without a video, so that check is taken and
// recorded under the version pressed (owner, 2026-12-02: an earlier press stands while its words cover what happens).
export const ADVICE_VERSION_2026_12_20 = "job-advice-2026-12-20.1";
export const ADVICE_NOTICE_2026_12_20 = "We save your description, any video you add and results privately for one year to improve job checks.";
// The notice before a video could be added. Its words cover a check without a video, so a press under it is still
// taken for one, and recorded under the version pressed. It never covers a video.
export const ADVICE_VERSION_BEFORE_VIDEO = "job-advice-2026-12-18.1";
export const ADVICE_NOTICE_BEFORE_VIDEO = "We save your description and results privately for one year to improve job checks.";
// "video": the check run again once a video added on the home page has been read (`jobCheckVideo.ts`).
export const checkSources = ["home", "post", "retry", "clarification", "video"] as const;
export type CheckSource = typeof checkSources[number];
// Leave room for the reviewed answers and explicit corrections on a full-length job.
export const REVIEW_LIMIT = JOB_DESCRIPTION_MAX_LENGTH + 512;
// Long, multi-step descriptions need more generation time. Both sides cancel
// abandoned work. The browser adds time for CSRF, attestation and transport.
export const detailedJob = (task: string) => task.length >= 1200;
export const reviewBudgetMs = (task: string) => detailedJob(task) ? 15000 : 10000;
export const goalValues = ["output", "cost", "nights", "staffing", "quality"] as const;
export const factLabels = {
  steps: "Work in order", bottlenecks: "Where work slows down", constraints: "Requirements",
  exceptions: "Exceptions", quantities: "Staffing and performance", future: "Later goals",
};
export type JobFacts = Record<keyof typeof factLabels, string[]> & {
  secondary: Goal[]; retained: string | null;
};
export type OutputTarget = { value: number; period: "hour" | "shift" | "day" | "week"; unit?: string; quote: string };
// A batch can finish one object while a goal counts several. Match ordinary
// inflections only. Packaging conversions require an explicit ratio.
export function sameOutputUnit(left: string, right: string) {
  const [short, long] = [left, right].map(word => word.trim().toLowerCase()).sort((a, b) => a.length - b.length);
  if (!short) return false;
  if (short === long) return true;
  if (/(?:s|x|z|ch|sh)$/.test(short)) return short + "es" === long;
  if (/[^aeiou]y$/.test(short)) return short.slice(0, -1) + "ies" === long;
  return short + "s" === long;
}
export const activities = [
  "receive", "pick", "place", "pack", "inspect", "scan", "sort", "move", "fold", "stack", "clean", "portion",
  "machine", "review", "count", "fasten", "label", "measure", "weigh", "cut", "assemble", "align", "wait", "other",
] as const;
export type WorkflowStep = { activity: typeof activities[number]; label: string };
export type JobMeasure = {
  label: string; goal: Goal | "other"; unit: "percent" | "seconds" | "minutes" | "hours" | "count";
  current?: number; target: number; bound: "" | "<" | ">" | "≤" | "≥";
};
// A private calculation input. Only facts and the separate price criterion
// can be submitted for matching. Pay never belongs in either of them.
export type JobBasis = {
  people?: number; after?: number; weekHours?: number; shiftHours?: number; dailyHours?: number; pay?: number;
  maximum?: { unit: "usd_item" | "usd_robot_hour"; value: number }; setupMaximum?: number;
  payroll: "unchanged" | "partial" | "unknown";
};
export type JobAdvice = {
  capacity?: { mode: "line_rate" | "fixed_cycle"; parallel: number; batch: number; seconds: number; quotes: string[] };
  basis?: JobBasis;
  demoId?: string;
  metrics?: JobMeasure[];
  priorityQuote?: string;
  focus?: string;
  approach?: string;
  limitation?: string;
  match?: string;
  /** Optional evidence of related progress, without a delivery forecast. */
  outlook?: string;
  /** When present the last two steps are alternatives after the first. */
  split?: { normal: string; exception: string };
  workflow?: WorkflowStep[];
  illustration?: "shoe_sizes";
  errors?: { current: number; target: number; below: boolean; loss?: boolean };
  baseline?: OutputTarget;
  target?: OutputTarget;
  siteState?: string | null;
  /** Older reviews supplied a verb phrase instead of a full explanation. */
  capability?: string | null;
  related?: boolean; question: string | null; kind?: OfferJobType; goal?: Goal; facts?: JobFacts;
  uncertain?: boolean;
};

export function safeAdviceText(raw: string) {
  const text = raw.normalize("NFKC");
  return text.length >= 8 && text.length <= REVIEW_LIMIT && /[a-z]/i.test(text)
    && !/[\x00-\x1f@]|\b(?:mailto|https?)\b/i.test(text)
    && !/(?:\d[\s().+-]*){7}|\b\d+\s+(?:[a-z]+\s+){1,4}(?:st|street|ave|avenue|rd|road|lane|ln|blvd|drive|dr)\b|\b\w+\.(?:com|org|net|io)\b/i.test(text);
}

// Recognize follow-up answers in the description.
export const followUps = {
  cost: { question: "How many paid hours could you avoid?", options: ["None", "Some of the shift", "The whole shift"] },
  coverage: { question: "Who can step in if the work stops?", options: ["Someone on site", "Remote help only", "No one until morning"] },
  bedding: { question: "What has to come off the bed?", options: ["Fitted sheets", "Flat sheets", "All bedding"] },
  vegetarian: { question: "How are vegetarian trays identified before adding meat?", options: ["Label or barcode", "Separate line", "By a person"] },
  stains: { question: "Who checks for stains?", options: ["Staff before folding", "The robot must check"] },
  quality: { question: "Which mistakes matter most?", options: ["Wrong items", "Damage", "Missed defects"] },
  packing: { question: "Where do orders pile up?", options: ["Getting items ready", "Packing", "Sealing and labeling"] },
  output: { question: "Where does work back up?", options: ["Before this step", "At this step", "After this step"] },
};

export function reviewedAnswer(follow: { question: string }, choice: string) {
  const question = follow === followUps.cost ? "How much labor time can be removed?" : follow.question;
  return `${question} ${choice}.`;
}

export function answeredFollowUp(task: string) {
  for (const follow of Object.values(followUps)) {
    for (const choice of follow.options) {
      if (task.endsWith(reviewedAnswer(follow, choice))) return { follow, choice };
    }
  }
}
