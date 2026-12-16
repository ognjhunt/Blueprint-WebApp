/**
 * What the company's page for one job leads with (owner, 2026-11-23, from the research report "Robot deployment
 * readiness needs"): a title built from the job's own facts, the facts a company decides "worth a conversation" on, a
 * status where a box would otherwise be empty, and a short list of what a site visit must still confirm for this kind
 * of job, in place of a long list of what the packet does not show.
 *
 * Every line is fixed wording or the site's own answer; the only free words are the video reading's name for the job's
 * object and, where the job has a brief (`client/src/lib/jobBrief.ts`), its labels, quotes and choices, which the server
 * passes through the site's known identity and the model pass first (`server/utils/companyJobPage.ts`).
 */
import { SIMULATION_ON_REQUEST_COMPANY } from "./simulationRequest";
import { robotsWantedFact } from "./robotPreference";
import { openToFact } from "./openTo";
import { jobDatesInWords, type JobDates } from "./jobDates";
import type { JobSummaryFields } from "./jobSummaryLine";
import { BUSINESS_JOB_FACT_KEYS, ELSEWHERE_JOB_FACT_KEYS, JOB_FACT_KEYS, JOB_FACT_SHORT_LABELS, PERMISSION_JOB_FACT_KEYS, isBusinessJobFactKey, isSiteJobFactKey,
  jobFactKeysFor, jobFactLabel, sameFactKeys, sanitizeJobFacts, siteJobFactRows, withBusinessJobFactKeys, type JobFactKey, type JobReading,
  type ReaderJobKind } from "./jobFacts";

/** The words for what the reading saw done to the object (`OTHER_ACTIONS` in `site-video-evidence.ts`), as a verb. */
const ACTION_VERBS: Readonly<Record<string, string>> = {
  folding: "fold", pouring: "pour", wiping: "wipe", sweeping: "sweep", scrubbing: "scrub", fastening: "fasten",
  assembling: "assemble", cutting: "cut", welding: "weld", painting: "paint", spraying: "spray", sanding: "sand",
  polishing: "polish", mixing: "mix", sewing: "sew", tying: "tie", peeling: "peel", opening: "open", closing: "close",
  pressing: "press", capping: "cap", labelling: "label", wrapping: "wrap", inspecting: "inspect", cleaning: "clean",
  scraping: "scrape", scooping: "scoop", spreading: "spread",
};

const capitalized = (text: string) => text ? text[0].toUpperCase() + text.slice(1) : text;

export interface HeadlineInputs {
  /** The video reading's kind of job, its object and what it saw done to the object; null before a reading. */
  kind: ReaderJobKind | null;
  object: string | null;
  actions: readonly string[];
  /** The keyword job type (`anonymizedOpportunityDraft`), for depalletizing and for a job not yet read. */
  taskFamily: string;
  /** The category title shown until now ("Move materials"), used when the reading gives nothing better. */
  fallback: string;
}

/**
 * The job's title from what the video reading saw: "Scrape and scoop cake batter", "Stack cartons on pallets",
 * "Carry linen carts between places". The category title until a reading names the job, never a made-up task.
 */
export function jobHeadline({ kind, object, actions, taskFamily, fallback }: HeadlineInputs): string {
  const name = object?.trim() || null;
  const verbs = actions.map(action => ACTION_VERBS[action]).filter(Boolean).slice(0, 2);
  const withObject = (text: string) => name ? `${text}: ${name}` : text;
  // Taking goods out of a vehicle is the site's own verb, whatever kind the reading gives (stress test, 2026-11-27).
  if (taskFamily === "Unloading") return name ? `Unload ${name}` : fallback;
  switch (kind) {
    case "palletizing":
      // Which way a pallet job goes comes from the site's words, never from the reading's kind alone (stress test,
      // 2026-11-27: "Unload the cartons from the back of the truck." was titled "Stack … on pallets").
      if (taskFamily === "Depalletizing") return name ? `Take ${name} off pallets` : "Unload pallets";
      if (taskFamily === "Palletizing") return name ? `Stack ${name} on pallets` : fallback;
      return withObject(fallback);
    case "machine_tending":
      return name ? `Load and unload ${name} at a machine` : "Load or unload a machine";
    case "transport":
      return name ? `Carry ${name} between places` : "Go between places";
    case "pick_and_place":
      if (!name) return fallback;
      // The keyword type is a narrower case of picking and placing, so its own verb says more.
      if (taskFamily === "Case packing") return `Pack ${name} into cases`;
      if (taskFamily === "Packaging") return `Pack ${name}`;
      if (taskFamily === "Quality inspection") return `Inspect ${name}`;
      return `Pick and place ${name}`;
    case "other":
      if (verbs.length && name) return capitalized(`${verbs.join(" and ")} ${name}`);
      return withObject(fallback);
    default:
      return withObject(fallback);
  }
}

/**
 * A job named by its summary line's action and item ("Stack sealed cartons"): only words a company already reads beside
 * the site's sentence, picked from exactly that sentence and kept by the code check (`client/src/lib/jobSummaryLine.ts`).
 * The job's one title for companies when its brief's title is not cleared (C-6, C2-2; `server/utils/companyJobTitle.ts`).
 */
export function summaryLineTitle(summaryLine: JobSummaryFields): string {
  return capitalized(`${summaryLine.action} ${summaryLine.item}`.replace(/\s+/g, " ").trim());
}

/** The public label for each kind the video reading can give: a category, never the site's words or its object. */
export const PUBLIC_KIND_LABELS: Readonly<Record<ReaderJobKind, string>> = {
  pick_and_place: "Pick and place job", palletizing: "Palletizing job", machine_tending: "Machine tending job",
  transport: "Moving things between places", other: "Other hands-on job",
};
const GENERIC_CATEGORY_TITLES = new Set(["Automation job"]);
const CATEGORY_KINDS: Readonly<Record<string, ReaderJobKind>> = {
  Palletizing: "palletizing", Depalletizing: "palletizing", "Pallet handling": "palletizing", "Machine tending": "machine_tending",
  "Material handling": "pick_and_place", "Case packing": "pick_and_place", Packaging: "pick_and_place",
  "Dish handling": "pick_and_place", "Quality inspection": "pick_and_place", Cleaning: "other", Unloading: "pick_and_place",
  Transport: "transport",
};

/**
 * A live job's kind as anyone may read it on /jobs (owner, 2026-11-23): the keyword category ("Palletize cartons") when
 * it is specific and the video reading agrees with it, else the reading's kind ("Pick and place job"), else the category.
 * Only fixed words: never the site's sentence, its object or anything the video shows of the site.
 */
export function publicJobKind(input: { taskFamily: string; categoryTitle: string; readerKind: ReaderJobKind | null;
  categoryKinds?: readonly ReaderJobKind[] }): { kind: string; kindKey: ReaderJobKind } {
  const specific = !GENERIC_CATEGORY_TITLES.has(input.categoryTitle) && input.taskFamily !== "Other";
  const agrees = input.readerKind !== null && (input.categoryKinds ?? []).includes(input.readerKind);
  if (input.readerKind && !(specific && agrees)) return { kind: PUBLIC_KIND_LABELS[input.readerKind], kindKey: input.readerKind };
  return { kind: input.categoryTitle, kindKey: input.readerKind ?? CATEGORY_KINDS[input.taskFamily] ?? "other" };
}

/** One line of the fit summary: the site's own answer, "Not sure", or "Not stated". */
export interface FitSummaryRow {
  /**
   * The catalog question, the object, a row of the job's brief by its id (`brief:<id>`, `client/src/lib/jobBrief.ts`), or
   * the kinds of robot the site wants (`robots`, `robotsWantedRow`), or the site's own dates (`dates`, `jobDatesRow`).
   */
  key: JobFactKey | "object" | "robots" | "dates" | "openTo" | `brief:${string}`;
  label: string;
  /** The site's answer in words; for the object row, the video reading's name. Null when not stated. */
  value: string | null;
  state: "stated" | "unsure" | "not_stated" | "from_video";
  /** The site did not answer, and Fullshift's estimate of it is in the object facts below. */
  estimateBelow?: boolean;
  /**
   * Where a row of the job's brief takes its value from (`jobBriefFitSummary`): the site's answer, Fullshift's estimate
   * from the video reading (said "estimated from the video"), or the site's own sentence. Absent on the catalog's rows.
   */
  source?: "site" | "video_estimate" | "site_sentence";
}

export const NOT_STATED = "Not stated";
export const NOT_SURE = "Not sure";
export const ESTIMATE_BELOW = "Fullshift's estimate is below";
/** The one line under the At a glance rows that names the questions the site skipped. */
export const NOT_STATED_YET = `${NOT_STATED} yet:`;

/** A row's value as the job page and the job summary show it: the answer, else "Not sure" or "Not stated". */
export function fitRowValue(row: FitSummaryRow): string {
  return row.value ?? (row.state === "unsure" ? NOT_SURE : NOT_STATED);
}

/**
 * Whether the At a glance rows hold an answer of the site's, stated or "Not sure", so that the job page and the job
 * summary say under them that Fullshift has not checked the site's answers (`SITE_ANSWERS_HINT`). Words quoted from the
 * site's sentence are marked "(the site's words)" on their own row and are not answers: rows of only those and of
 * Fullshift's estimates carry no such line.
 */
export function fitRowsHoldSiteAnswers(rows: readonly FitSummaryRow[]): boolean {
  return rows.some(row => (row.state === "stated" || row.state === "unsure") && row.source !== "site_sentence");
}

/**
 * The kinds of robot the site wants, as an At a glance row (owner, 2026-12-01; `robotPreference.ts`): "Robot wanted:
 * Humanoid on wheels", the site's own answer like the rows above it. Null when the site wants any kind: no row.
 */
export function robotsWantedRow(kinds: unknown): FitSummaryRow | null {
  const fact = robotsWantedFact(kinds);
  return fact ? { key: "robots", label: fact.label, value: fact.value, state: "stated" } : null;
}

/**
 * What the site would be open to, as an At a glance row with its business answers (design 2026-12-14; `openTo.ts`): "Open
 * to: A conversation, A visit to our site", the site's own answer. Null when the site gave none: no row.
 */
export function openToRow(value: unknown): FitSummaryRow | null {
  const fact = openToFact(value);
  return fact ? { key: "openTo", label: fact.label, value: fact.value, state: "stated", source: "site" } : null;
}

/**
 * The job's dates as an At a glance row (owner, 2026-12-08; `jobDates.ts`): "Dates: 5 Jan 2027 to 2 Feb 2027", or "Start: 5 Jan
 * 2027" when there is no end. The site's own words like the rows above it. Null when the site gave none: no row.
 */
export function jobDatesRow(dates: JobDates | null | undefined): FitSummaryRow | null {
  const words = jobDatesInWords(dates);
  return words ? { key: "dates", label: words.label, value: words.value, state: "stated", source: "site" } : null;
}

/**
 * One of a job's key facts on its Find jobs card: a short label above its value, as its page's At a glance row says them.
 * `robots`: the kinds of robot the site wants, said on the card whenever the site chose (owner, 2026-12-01). `business`: one
 * of the four business answers (when, approved, the site's part in the decision, people on a job; owner, 2026-12-07).
 */
export interface CardKeyFact { label: string; value: string; kind?: "robots" | "business" | "dates";
  /** For a business answer, the question it answers (`BUSINESS_JOB_FACT_KEYS`), so a line can tell which answers the card already shows. */
  key?: string }
export const CARD_KEY_FACTS_MAX = 3;
/** A value longer than this does not fit a card's fact; the job's page shows it. */
export const CARD_KEY_FACT_VALUE_MAX = 48;
/** The three facts a card leads with (owner, 2026-12-01: "heaviest item, rate, shifts"), by the catalog's key, else by the row's label. */
const CARD_FACT_SLOTS: ReadonlyArray<{ keys: readonly JobFactKey[]; label: RegExp }> = [
  { keys: ["maxLoadedWeightKg", "weight"], label: /\b(weigh\w*|heav\w*)\b/i },
  { keys: ["perHour", "peakPerMinute", "machineCycleSeconds"], label: /\b(rate|per (hour|minute)|an hour|a minute|cycle|throughput|how often)\b/i },
  { keys: ["hours"], label: /\b(shifts?|hours)\b/i },
];
/**
 * Not among a card's three: the object (the title names it), the four business answers (a card says each answered one after
 * the three, `cardKeyFacts`) and the robots wanted, which a card says after them whenever the site chose.
 */
const NOT_CARD_FACTS: ReadonlySet<string> = new Set(["object", ...BUSINESS_JOB_FACT_KEYS, ...ELSEWHERE_JOB_FACT_KEYS, "openTo", "robots", "dates",
  // The site's recording and training answers are read only beside the line that they are not a permission (the job's
  // page), and who is near and what a mistake costs with them; the kind of place may be one of a card's facts.
  "recording", "training", "peopleNear", "mistakeCost"]);

/**
 * At most three of a job's facts for its Find jobs card (owner, 2026-12-01: "make the card do the work with key facts beside
 * the picture (heaviest item, rate, shifts)"), picked from exactly the At a glance rows its page shows a company
 * (`companyFitSummary`), so a card never says more than the page: only a row the site answered (its quick answer, its
 * choice, or its own words quoted, in quotation marks), never "Not sure", "Not stated" or Fullshift's estimate. The heaviest
 * item, the rate and the hours first, then the page's other answers in its order; then, when the site chose, the kinds of
 * robot it wants (its page's `robots` row). None when the site answered none.
 *
 * After the three, each of the four business answers the site gave (`BUSINESS_JOB_FACT_KEYS`, owner 2026-12-07: "in the job
 * page/card anyone should be able to see this info"), in their order, never taking a fit fact's place and never "Not sure"
 * or "Not stated" (the page names those). Then the job's dates when the site gave them (owner, 2026-12-08), then the robots wanted.
 */
export function cardKeyFacts(rows: readonly FitSummaryRow[]): CardKeyFact[] {
  const answered = rows.filter(row => row.state === "stated" && row.value && row.source !== "video_estimate" && !NOT_CARD_FACTS.has(row.key)
    && row.value.length <= CARD_KEY_FACT_VALUE_MAX);
  const picked: FitSummaryRow[] = [];
  for (const slot of CARD_FACT_SLOTS) {
    const row = answered.find(item => !picked.includes(item) && (slot.keys as readonly string[]).includes(item.key))
      ?? answered.find(item => !picked.includes(item) && item.key.startsWith("brief:") && slot.label.test(item.label));
    if (row) picked.push(row);
  }
  for (const row of answered) if (picked.length < CARD_KEY_FACTS_MAX && !picked.includes(row)) picked.push(row);
  const facts: CardKeyFact[] = picked.slice(0, CARD_KEY_FACTS_MAX).map(row => ({ label: row.label,
    value: row.source === "site_sentence" ? `“${row.value}”` : row.value! }));
  // The kinds of robot the site wants (owner, 2026-12-01: "Robot wanted: Humanoid on wheels"), after the three, whenever the
  // site chose: an offer fits the job only with one of them, so the card always says it. Its page's own row, never longer.
  // Then where else the job is done, how many others, and what the site is open to (design 2026-12-14), as business answers.
  const business = [...BUSINESS_JOB_FACT_KEYS, ...ELSEWHERE_JOB_FACT_KEYS, "openTo"].flatMap(key => rows.filter(row => row.key === key && row.state === "stated" && row.value
    && row.value.length <= CARD_KEY_FACT_VALUE_MAX).slice(0, 1));
  for (const row of business) facts.push({ label: row.label, value: row.value!, kind: "business", key: row.key });
  const dates = rows.find(row => row.key === "dates" && row.state === "stated" && row.value && row.value.length <= CARD_KEY_FACT_VALUE_MAX);
  if (dates) facts.push({ label: dates.label, value: dates.value!, kind: "dates" });
  const robots = rows.find(row => row.key === "robots" && row.state === "stated" && row.value);
  if (robots) facts.push({ label: robots.label, value: robots.value!, kind: "robots" });
  return facts;
}

/** The marks after a row's value, each with its own leading space or dot: where it came from, and an estimate below. */
export function fitRowMarks(row: FitSummaryRow): string[] {
  const marks: string[] = [];
  if (row.state === "from_video") marks.push(row.source === "video_estimate" ? " (estimated from the video)" : " (from the video)");
  if (row.source === "site_sentence") marks.push(" (the site's words)");
  if (row.estimateBelow) marks.push(` · ${ESTIMATE_BELOW}`);
  if (isPermissionRow(row)) marks.push(` · ${NOT_A_PERMISSION}`);
  return marks;
}

/**
 * Beside the site's answers on recording and on using recordings (`PERMISSION_JOB_FACT_KEYS`): they are the site's answer
 * to a question, never a permission; any recording is agreed between the company and the site.
 */
export const NOT_A_PERMISSION = "Not a permission";
export const SITE_PERMISSION_HINT = "The recording answers are the site's answer to a question, not a permission. Any recording is agreed between your company and the site.";
const isPermissionRow = (row: FitSummaryRow) => (PERMISSION_JOB_FACT_KEYS as readonly string[]).includes(row.key)
  && (row.state === "stated" || row.state === "unsure");
/** Whether the rows hold a recording or training answer, so the page and the job summary say `SITE_PERMISSION_HINT`. */
export function fitRowsHoldPermissionAnswers(rows: readonly FitSummaryRow[]): boolean {
  return rows.some(isPermissionRow);
}

/**
 * The At a glance rows split as the job page and the job summary show them: each answer and each "Not sure" as a row,
 * and the questions the site skipped named on one line (`NOT_STATED_YET`), unless Fullshift estimated one.
 */
export function fitRowsShown(rows: readonly FitSummaryRow[]): { shown: FitSummaryRow[]; skipped: FitSummaryRow[] } {
  const skipped = rows.filter(row => row.state === "not_stated" && !row.estimateBelow);
  return { shown: rows.filter(row => !skipped.includes(row)), skipped };
}

/** The row naming the job's object from the video reading, with the other items it suggests; null without a name. */
export function fitObjectRow(reading: Pick<JobReading, "object" | "others"> | null | undefined): FitSummaryRow | null {
  if (!reading?.object) return null;
  const others = reading.others.length ? ` (the video suggests ${reading.others.join(", ")} too)` : "";
  return { key: "object", label: "Object", value: `${reading.object}${others}`, state: "from_video" };
}

/**
 * The facts a company decides "worth a conversation" on, in a fixed order it can scan like a load post: the object
 * from the video, then each question the site's page asked (chosen the same way, `jobFactKeysFor`), with any other
 * answer the site gave after them. A question the site skipped says "Not stated" rather than disappearing, since rate
 * and hours are also the baseline a success rule needs. The four business questions (`BUSINESS_JOB_FACT_KEYS`: when,
 * approved, the site's part in the decision, people on a job; owner, 2026-12-07) are rows like the others: shown when
 * answered, named as not stated when skipped. These are the catalog's rows: a job whose brief can be shown
 * gets its brief's rows instead (`jobBriefFitSummary`), and this is its fallback.
 */
export function fitSummary(facts: unknown, taskFamily: string, reading: Pick<JobReading, "kind" | "object" | "others"> | null,
  estimated: ReadonlySet<JobFactKey> = new Set()): FitSummaryRow[] {
  const answers = sanitizeJobFacts(facts);
  // A fact asked in two ways is read in the way the site answered it (a heaviest item typed, or read from its description,
  // for "Weight"), so it is never also named as not stated. The four business questions follow the kind's own.
  const asked = withBusinessJobFactKeys(jobFactKeysFor(taskFamily, reading), answers)
    .map(key => answers?.[key] ? key : sameFactKeys(key).find(other => answers?.[other]) ?? key)
    .filter((key, index, list) => list.indexOf(key) === index);
  const extra = JOB_FACT_KEYS.filter(key => !asked.includes(key) && !isSiteJobFactKey(key) && answers?.[key] && answers[key] !== "unsure");
  const object = fitObjectRow(reading);
  const rows: FitSummaryRow[] = object ? [object] : [];
  for (const key of [...asked, ...extra]) {
    const code = answers?.[key];
    const label = JOB_FACT_SHORT_LABELS[key];
    if (code === "unsure") rows.push({ key, label, value: null, state: "unsure", ...(estimated.has(key) ? { estimateBelow: true } : {}) });
    else if (code && jobFactLabel(key, code)) rows.push({ key, label, value: jobFactLabel(key, code), state: "stated" });
    else rows.push({ key, label, value: null, state: "not_stated", ...(estimated.has(key) ? { estimateBelow: true } : {}) });
  }
  // Last, the five about the site, each only once given (`SITE_JOB_FACT_KEYS`).
  return [...rows, ...siteJobFactRows(answers)];
}

/** The short line in the title's meta: how often and how long, when the site said. */
export function rateInWords(facts: unknown): string[] {
  const answers = sanitizeJobFacts(facts);
  const words: string[] = [];
  const perHour = answers?.perHour && answers.perHour !== "unsure" ? jobFactLabel("perHour", answers.perHour) : null;
  if (perHour) words.push(`${perHour} times an hour`);
  const hours = answers?.hours && answers.hours !== "unsure" ? jobFactLabel("hours", answers.hours) : null;
  if (hours) words.push(hours);
  return words;
}

/** Said once above the visit list: true of every packet. */
export const NOTHING_TESTED_AT_SITE = "Nothing here was tested at the site, and no robot's safety was assessed there.";

/**
 * What a first site visit must still confirm, for each kind of job: five to seven items from the integrators' own
 * request-for-quote and site-survey checklists (dbr77, Patti Engineering, Locus, OTTO Motors, Yaskawa Motoman), in
 * place of the long list of what the packet does not show.
 */
export const VISIT_MUST_CONFIRM: Readonly<Record<ReaderJobKind, readonly string[]>> = {
  pick_and_place: [
    "Where items are picked from and placed, and the height of each.",
    "Every item the job handles, including the largest, the heaviest and the most fragile.",
    "Floor space around the job and the ceiling height.",
    "Power and network at the job.",
    "Any machine or system the robot must signal or connect to.",
    "Who works nearby, any guarding already in place and the site's safety rules.",
    "The way in for the equipment, from the entrance to the job.",
  ],
  palletizing: [
    "How pallets arrive, where they are staged and how full ones leave.",
    "How cases arrive at the busiest time, and the height of the conveyor or table they arrive on.",
    "Every product and stack pattern the cell must handle.",
    "Floor space around the cell and the ceiling height.",
    "Power and network at the cell.",
    "Who works nearby, any guarding already in place and the site's safety rules.",
    "The way in for the equipment, from the entrance to the job.",
  ],
  machine_tending: [
    "The machine's door and controls: whether it opens by itself, and which signals a robot can use.",
    "How parts arrive and leave the machine: trays, fixtures or a conveyor.",
    "Every part the machine runs, and how often it changes over.",
    "Floor space in front of the machine, with access kept for operators and maintenance.",
    "Power, compressed air and network at the machine.",
    "Who works nearby, any guarding already in place and the site's safety rules.",
  ],
  transport: [
    "The route: doorways, aisle widths, ramps, lifts and the floor surface.",
    "Wi-Fi coverage along the whole route.",
    "People and forklift traffic on the route.",
    "Where loads are picked up and dropped off, and at what height.",
    "Space and power for charging.",
    "Any door, lift or site system the robot must work with.",
  ],
  other: [
    "The work area: its size, and what could be moved to suit a robot.",
    "How much the work changes from day to day.",
    "The environment: temperature, moisture, washdown and any food-safety rules.",
    "Power and network at the job.",
    "Who works nearby and the site's safety rules.",
  ],
};

/** The keyword job types, as the kind whose visit list fits them, until a reading gives a kind. */
const KIND_OF_JOB_TYPE: Readonly<Record<string, ReaderJobKind>> = {
  Palletizing: "palletizing", Depalletizing: "palletizing", "Pallet handling": "palletizing",
  "Machine tending": "machine_tending", "Material handling": "pick_and_place", "Case packing": "pick_and_place",
  Packaging: "pick_and_place", "Dish handling": "pick_and_place", "Quality inspection": "pick_and_place",
  Cleaning: "other", Unloading: "pick_and_place", Transport: "transport",
};

/**
 * Keyword job types whose own visit list wins over the reading's kind: goods taken out of a vehicle are picked and
 * placed whatever the reading calls them (stress test, 2026-11-27: "Unload the cartons from the back of the truck." was
 * asked how pallets arrive at a palletizing cell, from a palletizing reading).
 */
const VISIT_LIST_OF_ITS_OWN: ReadonlySet<string> = new Set(["Unloading"]);

export function visitMustConfirm(kind: ReaderJobKind | null, taskFamily: string): readonly string[] {
  if (VISIT_LIST_OF_ITS_OWN.has(taskFamily)) return VISIT_MUST_CONFIRM[KIND_OF_JOB_TYPE[taskFamily]];
  return VISIT_MUST_CONFIRM[kind ?? KIND_OF_JOB_TYPE[taskFamily] ?? "other"];
}

/** Where the job's simulation stands (`libraryJobStage`), said in the box instead of leaving it empty. */
export const SIMULATION_STATUS = {
  no_video: "The simulation is built from the site's video, which has not arrived yet.",
  video_received: "The video has arrived. The simulation has not started yet.",
  simulation_building: "The simulation is being built from the site's video.",
  simulation_built: "The simulation is built. Its download is being prepared.",
  // The job ended with nothing built and nothing coming (it failed, or stopped at the job's cap or its time): "not
  // finished yet" would promise more (outreach audit D7, 2026-11-27).
  no_simulation: "There is no simulation for this job.",
  // A job whose simulation is built only when a company asks (owner, 2026-11-28), and none has.
  simulation_on_request: SIMULATION_ON_REQUEST_COMPANY,
  unknown: "The simulation of the site is not finished yet.",
} as const;

/**
 * Said beside the download when the Pipeline says the package is the site's room with no object of the job's in it
 * (`object_included: false`): what the download holds, and nothing more. True whether the job's objects were taken out
 * of the room scan, are still part of it (not separate files), or the job has none (review, 2026-11-27); the site reads
 * the same fact (`simulationContents.ts`). No answer asks what a company tested (owner,
 * 2026-11-25: the tested answers are gone).
 */
export const SIMULATION_WITHOUT_OBJECT = "This simulation is the site's room. Nothing in it is set up as a separate object a robot can move.";

/** Said while the facts about the job's object are being checked for names and contact details before they are shown. */
export const PACKET_FACTS_PENDING = "The facts about the object are being checked for names and contact details. They appear here once that is done.";

/** About the site, without anything that identifies it. */
export const SITE_IDENTITY_RULE = "You get the site's name and contact details when you both agree to meet.";

/** The headings of the company's job page, which the job summary repeats. */
export const JOB_PAGE_HEADINGS = {
  job: "The job, in the site's words",
  done: "What counts as done",
  glance: "At a glance",
  object: "The object, and how sure we are",
  measured: "Measured",
  estimated: "Estimated",
  video: "The video",
  visit: "What a visit must confirm",
} as const;

/** Said in place of the site's sentence while it cannot be shown. */
export const SITE_DESCRIPTION_CANT_BE_SHOWN = "The site's description can't be shown right now.";
/** Under the site's quick answers: they are its own statements. */
export const SITE_ANSWERS_HINT = "The site's own answers. Fullshift has not checked them.";
/** Said while the sound-free copy of the site's video is not ready. */
export const VIDEO_PREPARING = "The video is being prepared.";
/**
 * Said instead, for good, when the server knows the copy will not come (owner, 2026-12-02): the video was too large to be
 * read, or the job's window ended without it (`companyVideoNotPrepared`), with what the company can do next.
 */
export const VIDEO_NOT_PREPARED = "The site's video could not be prepared.";
export const VIDEO_NOT_PREPARED_NEXT = "You can still answer from the site's description.";
/** How often the company's page reads the job again while its video is being prepared. */
export const VIDEO_PREPARING_REFRESH_MS = 60_000;
/** Under the simulation's buttons when its package has no success rule (`success_rule.json`): what it is missing. */
export const SIMULATION_WITHOUT_RULE = "This simulation has no rule for what counts as done.";
export const SIMULATION_NOT_FINISHED = "The simulation of the site is not finished yet.";
/** Under the simulation's buttons once its download is ready. */
export const SIMULATION_DOWNLOAD_HINT = "A 3D simulation of the site, to test in your own tools. Open scene.usda first; the README inside explains each file.";
/**
 * The same, for a package built with SpAItial Proxima-1 (`website_company_simulation.v2`, owner, 2026-12-16): the folders
 * it holds and the two files beside them. Names no file to open first: each folder is a format of its own.
 */
export const SIMULATION_DOWNLOAD_HINT_V2 = "A 3D simulation of the site, to test in your own tools: MuJoCo (mujoco/), Isaac Sim (isaac_sim/), URDF (urdf/) and GLB (glb/), with success_rule.json and objects.json. The README inside explains each file.";

/**
 * The day the job was posted, as the company's job page says it when it has no "Validated" line to say "Posted today"
 * ("Posted Dec 1, 2026"); null without a date.
 */
export function postedOnInWords(iso: string): string | null {
  const date = new Date(iso);
  return iso && !Number.isNaN(date.getTime())
    ? `Posted ${date.toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric", timeZone: "UTC" })}` : null;
}

/** The day the job was shared, as the job summary's title line says it ("Shared November 12, 2026"); "" without a date. */
export function sharedOnInWords(iso: string): string {
  const date = new Date(iso);
  return iso && !Number.isNaN(date.getTime())
    ? `Shared ${date.toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" })}` : "";
}

/**
 * The simulation's download button, with the package's size in whole megabytes (1,000,000 bytes, as the job console
 * counts them) when the page knows it: "Download the simulation (170 MB)". A package under half a megabyte says so.
 */
export const SIMULATION_DOWNLOAD_LABEL = "Download the simulation";
export function simulationDownloadLabel(sizeBytes?: number | null): string {
  if (typeof sizeBytes !== "number" || !Number.isFinite(sizeBytes) || sizeBytes <= 0) return SIMULATION_DOWNLOAD_LABEL;
  const megabytes = Math.round(sizeBytes / 1_000_000);
  return `${SIMULATION_DOWNLOAD_LABEL} (${megabytes < 1 ? "under 1" : megabytes} MB)`;
}

/**
 * The job summary (owner, 2026-11-25: "isnt the whole job packet available to download?"): a PDF of what the job page
 * shows in words, for a company to forward inside its own team (`server/utils/companyJobSummary.ts`). The video stays
 * on the page, and so does the simulation, which has its own download.
 */
export const JOB_SUMMARY_DOWNLOAD_LABEL = "Download the job summary (PDF)";
export const JOB_SUMMARY_FOOTER = "From Fullshift. The site's own answers are not checked by Fullshift.";
export const JOB_SUMMARY_UNAVAILABLE = "The job summary could not be downloaded. Try again.";

/**
 * A job's short reference for a file name: the first eight letters or digits of its id after any word prefix
 * ("capture-", "itest-"). The id is Fullshift's own and already in the job page's address, so it names nothing of the site.
 */
export function shortJobRef(jobId: string): string {
  return jobId.replace(/^[A-Za-z]+[-_]/, "").replace(/[^A-Za-z0-9]/g, "").slice(0, 8).toLowerCase() || "job";
}
/** The name the job summary is saved under: `job-summary-<short job ref>.pdf`. */
export function jobSummaryFileName(jobId: string): string {
  return `job-summary-${shortJobRef(jobId)}.pdf`;
}

/** "Answers questions from companies here, usually within 3 hours." from the median of the site's answer times. */
export function answerSpeedInWords(hours: number | null): string | null {
  if (hours === null || !Number.isFinite(hours) || hours < 0) return null;
  if (hours <= 1) return "Answers questions from companies here, usually within an hour.";
  if (hours < 24) return `Answers questions from companies here, usually within ${Math.ceil(hours)} hours.`;
  const days = Math.ceil(hours / 24);
  return `Answers questions from companies here, usually within ${days === 1 ? "a day" : `${days} days`}.`;
}
