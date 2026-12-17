import type { OfferJobType } from "./pilotOffers";
import { JOB_DESCRIPTION_MAX_LENGTH } from "./jobDescriptionLimit";
import type { Goal } from "./checkModel";

// Independent of posting and email consent. A new purpose or provider needs a
// new notice and version. Only the reviewed task is sent, never the form.
export const ADVICE_VERSION = "job-advice-2026-12-17.1";
export const ADVICE_NOTICE = "Checking sends your task to OpenAI.";
// Leave room for the reviewed answers and explicit corrections on a full-length job.
export const REVIEW_LIMIT = JOB_DESCRIPTION_MAX_LENGTH + 512;
// Long, multi-step descriptions need more generation time. Both sides cancel
// abandoned work. The browser adds time for CSRF, attestation and transport.
export const detailedJob = (task: string) => task.length >= 1200;
export const reviewBudgetMs = (task: string) => detailedJob(task) ? 15000 : 8000;
export const goalValues = ["output", "cost", "nights", "staffing", "quality"] as const;
export const factLabels = {
  steps: "Work in order", bottlenecks: "Where work slows down", constraints: "Requirements",
  exceptions: "Exceptions", quantities: "Staffing and output", future: "Later goals",
};
export type JobFacts = Record<keyof typeof factLabels, string[]> & {
  secondary: Goal[]; retained: string | null;
};
export type OutputTarget = { value: number; period: "hour" | "shift" | "day" | "week"; unit?: string; quote: string };
export const activities = [
  "receive", "pick", "place", "pack", "inspect", "scan", "sort", "move", "fold", "stack", "clean", "portion",
  "machine", "review", "count", "fasten", "label", "measure", "weigh", "cut", "assemble", "align", "wait", "other",
] as const;
export type WorkflowStep = { activity: typeof activities[number]; label: string };
export type JobAdvice = {
  focus?: string;
  workflow?: WorkflowStep[];
  illustration?: "shoe_sizes";
  errors?: { current: number; target: number; below: boolean; loss?: boolean };
  baseline?: OutputTarget;
  target?: OutputTarget;
  siteState?: string | null;
  capability: string | null; related?: boolean; question: string | null; kind?: OfferJobType; goal?: Goal; facts?: JobFacts;
  uncertain?: boolean;
};

export function safeAdviceText(raw: string) {
  const text = raw.normalize("NFKC");
  return text.length >= 8 && text.length <= REVIEW_LIMIT && /[a-z]/i.test(text)
    && !/[\x00-\x1f$£€¥@<>]|\b(?:pay(?:ing|roll)?|paid|earn(?:s|ing)?|wages?|salar(?:y|ies)|dollars?|cents?|usd|compensation|mailto|https?)\b/i.test(text)
    && !/\bbudget\b\s*(?:(?:is|of|up to|around|about|at most|under|max)\s*|[:=]\s*)*\d/i.test(text)
    && !/(?:\d[\s().+-]*){7}|\b\d+\s+(?:[a-z]+\s+){1,4}(?:st|street|ave|avenue|rd|road|lane|ln|blvd|drive|dr)\b|\b\w+\.(?:com|org|net|io)\b/i.test(text);
}

// Recognize the follow-up answers included in the screened description. The cost
// question is phrased without payroll terms so the same privacy screen applies.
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
