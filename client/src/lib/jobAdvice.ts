import type { OfferJobType } from "./pilotOffers";
import { JOB_DESCRIPTION_MAX_LENGTH } from "./jobDescriptionLimit";
import type { Goal } from "./checkModel";
import { CALLED_NEARBY, withoutAmountRanges, withoutPlainFigures } from "./amountRange";

// Independent of posting and email consent. A new purpose or provider needs a
// new notice and version. Only the reviewed task goes to the model, and beside
// it what a video the person added shows (`jobCheckVideo.ts`). The
// optional email link belongs to the private archive, never the model input.
// 2026-12-29.1 (owner, 2026-12-29, "not needed to show"): no line is shown beside the button. The Privacy Policy and the
// Questions page say what a check keeps and for how long. The version says so on the record: it has no text, so a check
// made under it never claims that its sender read one.
export const ADVICE_VERSION = "job-advice-2026-12-29.1";
// The last line shown, and the two before it, pinned in `client/tests/recordedStatements.guard.test.ts`. A page still open
// from then is taken and recorded under the version pressed. "Your check" is the description, any video and the results.
export const ADVICE_VERSION_2026_12_21 = "job-advice-2026-12-21.1";
export const ADVICE_NOTICE_2026_12_21 = "We save your check privately for one year to improve job checks.";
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
// One attempt only. Leave a little room for a cold model request instead of
// forcing a second paid check as soon as the old ten-second limit expires.
export const reviewBudgetMs = (task: string) => detailedJob(task) ? 20_000 : 15_000;
export const goalValues = ["output", "cost", "nights", "staffing", "quality"] as const;
export const factLabels = {
  steps: "Work in order", bottlenecks: "Where work slows down", constraints: "Requirements",
  exceptions: "Exceptions", quantities: "Staffing and performance", future: "Later goals",
};
export type JobFacts = Record<keyof typeof factLabels, string[]> & {
  items?: string[]; presentation?: string[]; acceptance?: string[];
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
  people?: number; after?: number; weekHours?: number; shiftHours?: number; dailyHours?: number; daysPerWeek?: number; pay?: number;
  maximum?: { unit: "usd_item" | "usd_robot_hour"; value: number }; setupMaximum?: number;
  payroll: "unchanged" | "partial" | "unknown";
};
// The assessment describes feasibility at this site, independently of provider availability.
export const jobVerdicts = ["likely", "partial", "not_yet", "longer_term", "unclear"] as const;
export type JobVerdict = typeof jobVerdicts[number];
export type JobAdvice = {
  /** Server release setting. The model has no say over the source used for deployment. */
  managedReview?: true;
  firstRobot?: import("./firstRobot").Reading;
  verdict?: JobVerdict;
  scope?: string;
  benefit?: string;
  invitation?: string;
  siteCity?: string;
  capacity?: { mode: "line_rate" | "fixed_cycle"; parallel: number; batch: number; seconds: number; quotes: string[] };
  basis?: JobBasis;
  preferences?: import("./deploymentPreferences").Preferences;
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

/*
 * A quick screen for what is plainly a contact detail or a street address. It refuses with no word of which part, so it
 * takes only those shapes; `contactRedaction` reads the text after it, on both sides, and catches the rest.
 */
const STREET_END = "(?:street|st|avenue|ave|rd|road|lane|ln|blvd|drive|dr)".replace(/[a-z]/g, letter => `[${letter}${letter.toUpperCase()}]`);
/** A house number, a name written with capitals, and a street word: "12 Market Street", "400 West 42nd St". */
const NAMED_STREET = new RegExp(String.raw`\b\d+\s+(?:(?:[A-Z][A-Za-z'’.-]*|\d+(?:st|nd|rd|th))\s+){1,4}${STREET_END}\b`);
/**
 * The same written small. The name's first word is no counted plural and none of its words joins a sentence ("2 people
 * drive forklifts", "3 people per lane" are not addresses), and the street word either ends the phrase or the number
 * follows a word that places something ("come to 123 main st tomorrow").
 */
const PLAIN_NAME = String.raw`\d+\s+(?![a-z]*[a-rt-z]s\s)(?:(?!(?:a|an|the|and|or|but|to|of|per|in|on|at|from|for|with|by|down|up|off|out|into|onto|over|near|each|every|we|they|it|is|are|be|can|will|would|should|them|their|our|my|this|that|person|people|workers?|staff|drivers?|operators?)\s)[a-z0-9'’.-]+\s+){1,3}`
  + String.raw`(?:street|st|avenue|ave|rd|road|lane|ln|blvd|drive|dr)\b`;
const PLAIN_STREET = new RegExp(String.raw`\b${PLAIN_NAME}(?=\s*(?:$|[,;:!?)]|\.(?!\w)|\d{5}\b)|\s+(?:in|near)\b)`
  + String.raw`|\b(?:at|to|on|from|is)\s+${PLAIN_NAME}`, "i");
/** Dates and hours of the day, which have a phone number's count of digits ("2027-01-04", "08.00 - 16.30", "0600-1430"). */
const DATES_AND_HOURS = new RegExp(String.raw`(^|[^\d.-])(?:` + [
  String.raw`(?:19|20)\d\d([-.])(?:0?[1-9]|1[0-2])\2(?:0?[1-9]|[12]\d|3[01])`,
  String.raw`(?:0?[1-9]|[12]\d|3[01])([-./])(?:0?[1-9]|[12]\d|3[01])\3(?:19|20)\d\d`,
  String.raw`(?:[01]?\d|2[0-3])[.h][0-5]\d\s*[-–]\s*(?:[01]?\d|2[0-3])[.h][0-5]\d`,
  String.raw`(?:[01]\d|2[0-4])[0-5][05]\s*[-–]\s*(?:[01]\d|2[0-4])[0-5][05]`,
].join("|") + String.raw`)(?![-.]?\d)`, "g");

/** "@" as a rate sign ("5 workers @ $18/hr"): between a figure or a word and a figure, with a space before it. */
const RATE_AT = /([\p{L}\p{N}]) @ ?(\$?\d+(?:[.,]\d+)*(?![\p{L}\p{N}_]))/gu;
/** A network whose handle may be all figures ("insta @ 12345"). */
const NETWORK_NEARBY = /\b(?:insta|instagram|facebook|twitter|tiktok|linkedin|youtube|snapchat|telegram|whatsapp|wechat|discord)\b[^.!?]{0,16}$/i;
/** The text with a rate's "@" as "at". After a word that calls, or a network, it is a way to reach someone and stays. */
const withRatesInWords = (text: string) => text.replace(RATE_AT, (found, before: string, figure: string, offset: number) => {
  const preceding = text.slice(Math.max(0, offset - 48), offset + 1);
  return CALLED_NEARBY.test(`${preceding} at`) || NETWORK_NEARBY.test(preceding) ? found : `${before} at ${figure}`;
});

/** The privacy screen alone: nothing that is plainly a way to reach someone, and no longer than a check takes. */
export function noContactShapes(raw: string) {
  const text = raw.normalize("NFKC");
  return text.length <= REVIEW_LIMIT
    && !/[\x00-\x1f@]|\b(?:mailto|https?)\b/i.test(withRatesInWords(text))
    && !/(?:\d[\s().+-]*){7}/.test(withoutPlainFigures(withoutAmountRanges(text.replace(DATES_AND_HOURS, (_found, before: string) => `${before} . `))))
    && !NAMED_STREET.test(text) && !PLAIN_STREET.test(text) && !/\b\w+\.(?:com|org|net|io)\b/i.test(text);
}

/**
 * Whether a job's words say enough to check: three letters, so "Packing" is checked as "Packing." is. Not a privacy rule.
 * The letters are a to z, which are the ones the address rules read.
 */
export const enoughToCheck = (raw: string) => (raw.normalize("NFKC").match(/[a-z]/gi)?.length ?? 0) >= 3;

/** For a sentence that is shown or stored (a model's, or a staff member's): more than a word, and clear of the screen. */
export function safeAdviceText(raw: string) {
  const text = raw.normalize("NFKC");
  return text.length >= 8 && /[a-z]/i.test(text) && noContactShapes(text);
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
