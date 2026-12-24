/**
 * A few quick questions for the site (PACKAGE_E E1).
 *
 * Asked one at a time: right after posting, up to three fit facts, then one screen of the four business questions still unanswered, then up
 * to two of the brief's own, and the rest on the site's job page (`adaptiveTaps.ts`). Every
 * question has "Not sure", and skipping never holds a job. An answer the site's own description states is read from it
 * (`descriptionFacts.ts`) and marked so the site can change or remove it. The answers are stored on the job as `job_facts` with
 * exactly the codes below, and a deployment company reads them in the same words
 * (`jobFactsInWords`). The weight answer's upper bound turns a conditional first-look row into a
 * plain yes or no (`client/src/lib/firstLookWords.ts`).
 *
 * One list, read by the job page, the company's page, the save route and its tests.
 */

export const JOB_FACTS_HEADING = "A few quick questions help companies answer";
/** The block of the five about the site (`SITE_JOB_FACT_KEYS`) on the site's job page (`SiteFacts`). */
export const SITE_FACTS_HEADING = "About your site";
export const SITE_FACTS_LEAD = "Optional, one tap each. Companies see your answers with your job.";
/** The short group of the four about the space (`SPACE_JOB_FACT_KEYS`), under the five in the same block (spec 2026-12-09). */
export const SPACE_FACTS_HEADING = "The space";
export const SPACE_FACTS_LEAD = "4 quick taps. Companies see these with your job.";
/** The one nudge, added to the site's email when a company answers "Need more details" (E1). */
export const JOB_FACTS_NUDGE = "A few quick answers on your job page may be all they need.";

const GENERAL_JOB_FACT_KEYS = ["weight", "size", "perHour", "hours", "timing"] as const;
export const JOB_FACT_KEYS = [...GENERAL_JOB_FACT_KEYS, "peakPerMinute", "maxLoadedWeightKg", "palletPattern",
  "incomingLoads", "pickupHandoff", "packPresentation", "itemsPerCase", "machineAccess", "machineCycleSeconds", "inspectionTarget",
  "route", "routeObstacles", "variation", "areaChange", "funding", "deciderRole", "peopleOnJob", "budget",
  "hoursPerWeek", "elsewhere", "elsewhereCount",
  "recording", "training", "peopleNear", "mistakeCost", "siteKind", "floorSpace", "power", "network", "conditions"] as const;
export type JobFactKey = (typeof JOB_FACT_KEYS)[number];

/**
 * Four about the space where the work is (spec 2026-12-09, "Site facts"): clear floor by the work, power, network and
 * conditions. Site facts like the five, asked in their own short group under them (`SiteFacts`), never during posting,
 * none required. A company reads them in the site block of the job (`aboutTheSite` in `server/utils/companyJobPage.ts`),
 * not in the job's rows (`siteJobFactRows`), so never twice. Floor space, power and Wi-Fi also say whether the site has
 * what a company's offer asks it for (`siteHasForOffer`), never in the fit rule.
 */
export const SPACE_JOB_FACT_KEYS = ["floorSpace", "power", "network", "conditions"] as const satisfies readonly JobFactKey[];
export const isSpaceJobFactKey = (key: JobFactKey) => (SPACE_JOB_FACT_KEYS as readonly JobFactKey[]).includes(key);
/**
 * Five questions an AI-robot deployment company judges a job by (owner, 2026-12-06: the focus is robots run by a learned
 * policy, `docs/reference/ai-robot-deployment-companies.md`): whether it may record at the work area, whether it may use
 * those recordings to improve its robot, who is near the work, what a mistake costs, and what kind of place it is.
 * Asked of every job on its page after posting, in a block of their own (`SiteFacts`), optional, one tap each; never
 * before "Post my job" and never in the taps after posting. A company reads each only once the site gave it, with the job's other
 * answers, and the recording and training answers with a line saying they are an answer, not a permission
 * (`SITE_PERMISSION_HINT` in `companyJobPage.ts`). Never in the job's brief, its digest, the first look, the fit rule,
 * anything sent to the Pipeline or a public page. The list holds the four about the space after them.
 */
export const SITE_JOB_FACT_KEYS = ["recording", "training", "peopleNear", "mistakeCost", "siteKind", ...SPACE_JOB_FACT_KEYS] as const satisfies readonly JobFactKey[];
export const isSiteJobFactKey = (key: JobFactKey) => (SITE_JOB_FACT_KEYS as readonly JobFactKey[]).includes(key);
/** The two that are about recording: a company reads them with `SITE_PERMISSION_HINT` beside them. */
export const PERMISSION_JOB_FACT_KEYS = ["recording", "training"] as const satisfies readonly JobFactKey[];

/**
 * Three questions a company's first call asks (owner, 2026-11-28): whether the job is approved to go ahead, the site's
 * part in the decision, and how many people do the job. Fixed choices, never a figure, never a name. They are the site's
 * own answers and nothing else: never in the task context, anything sent to the Pipeline, the first look, the fit rule,
 * the job's brief or its title.
 */
export const DECISION_JOB_FACT_KEYS = ["funding", "deciderRole", "peopleOnJob"] as const satisfies readonly JobFactKey[];
/**
 * The four business questions (owner, 2026-12-07: "in the job page/card anyone should be able to see this info"): when the
 * site wants the job and the three above. Asked right after posting, on one screen after the fit facts and before the
 * brief's own questions, and on the job page after the fit questions (`adaptiveTaps.ts`); optional, one at a time, each also read from
 * the site's description when it states it (`descriptionFacts.ts`). A company reads each on the job's page and the card
 * once the site gave it (`fitSummary` in `companyJobPage.ts`, `jobBriefFitSummary` in `jobBrief.ts`); the brief never asks
 * them as rows of its own, and they are never in the fit rule.
 */
export const BUSINESS_JOB_FACT_KEYS = ["timing", ...DECISION_JOB_FACT_KEYS, "hoursPerWeek", "budget"] as const satisfies readonly JobFactKey[];
/**
 * Where else the same job is done, and about how many others (design 2026-12-14, 9): business-type answers like the
 * ones above, asked after posting on their own screen with "open to" (`openTo.ts`), never on the business screen, never
 * read from the description, never in the brief, the fit rule or a public page. The count is asked, and kept, only beside
 * an answer that needs one (`ELSEWHERE_COUNT_ASKED`); a changed answer that needs none takes the count off.
 */
export const ELSEWHERE_JOB_FACT_KEYS = ["elsewhere", "elsewhereCount"] as const satisfies readonly JobFactKey[];
export const ELSEWHERE_COUNT_ASKED: readonly string[] = ["other_stations", "other_locations", "both"];
/** Whether the site's answer on where else the job is done asks how many others. */
export const elsewhereCountAsked = (elsewhere: unknown): boolean => typeof elsewhere === "string" && ELSEWHERE_COUNT_ASKED.includes(elsewhere);
/**
 * The business answers a company reads, in order: the business screen's, then where else and, only when that answer
 * asks it, how many.
 */
export function companyBusinessJobFactKeys(facts: Partial<Record<string, unknown>> | null | undefined): JobFactKey[] {
  return [...BUSINESS_JOB_FACT_KEYS, "elsewhere", ...(elsewhereCountAsked(facts?.elsewhere) ? ["elsewhereCount" as const] : [])];
}
/**
 * The site's rough budget to get started (owner, 2026-12-08: "i dont want to charge at all yet ... money doesnt need to go
 * through us"): the fifth business question, fixed bands, never free text. It is the site's own figure for companies to
 * read, labelled as such (`SITE_BUDGET_LABEL`); Fullshift charges nothing and states no price. Never read from the
 * description, and never in the job's brief, the fit rule, the first look, the Pipeline or any email.
 */
export const BUDGET_JOB_FACT_KEY = "budget" as const satisfies JobFactKey;
/** How a company reads the budget answer: the site's own rough figure. */
export const SITE_BUDGET_LABEL = "Site's rough budget";
export const isBusinessJobFactKey = (key: JobFactKey) => (BUSINESS_JOB_FACT_KEYS as readonly JobFactKey[]).includes(key)
  || (ELSEWHERE_JOB_FACT_KEYS as readonly JobFactKey[]).includes(key);

/**
 * The catalog questions whose answer the job's brief may read from the site's own description (owner, 2026-12-02 and
 * 2026-12-07; `client/src/lib/descriptionFacts.ts`): the heaviest item, the size, how often, the hours (what deployment-offer
 * matching reads, `pilotOfferFit.ts`), where the load is picked up, and the four business questions
 * (`BUSINESS_JOB_FACT_KEYS`). Stored as the site's answer with the words it was read from
 * (`fromDescription`); the site sees it as "We read" and can change or remove it.
 */
export const DESCRIPTION_READ_KEYS = ["maxLoadedWeightKg", "size", "perHour", "hours", "pickupHandoff", "timing", ...DECISION_JOB_FACT_KEYS] as const satisfies readonly JobFactKey[];
export type DescriptionReadKey = (typeof DESCRIPTION_READ_KEYS)[number];
/** The longest words an answer is read from (the brief's quote limit). */
export const DESCRIPTION_QUOTE_MAX = 200;

/**
 * Two catalog questions that ask the same fact in two ways (offer matching reads either, `pilotOfferFit.ts`): the heaviest
 * item typed or as a range, and how often as times an hour or as items a minute at the busiest time.
 */
const SAME_FACT: Readonly<Partial<Record<JobFactKey, JobFactKey>>> = {
  maxLoadedWeightKg: "weight", weight: "maxLoadedWeightKg", perHour: "peakPerMinute", peakPerMinute: "perHour",
};
/** The key itself, then the other key that asks the same fact, if there is one. */
export const sameFactKeys = (key: JobFactKey): JobFactKey[] => SAME_FACT[key] ? [key, SAME_FACT[key]!] : [key];

/**
 * The catalog before the three and the five about the site: what the job's brief is written from and its digest reads,
 * unchanged.
 */
export const KIND_JOB_FACT_KEYS: readonly JobFactKey[] = JOB_FACT_KEYS.filter(key => !(DECISION_JOB_FACT_KEYS as readonly string[]).includes(key)
  && key !== BUDGET_JOB_FACT_KEY && !isSiteJobFactKey(key)
  // Hours a week and where else (design 2026-12-14): the site's answers only, so no brief's digest moves for them.
  && key !== "hoursPerWeek" && !(ELSEWHERE_JOB_FACT_KEYS as readonly string[]).includes(key));
/**
 * A kind's questions with the business questions after them (any the list already has stays where it is): the business
 * screen's, then where else and, when the site's answer to it asks one, how many (`companyBusinessJobFactKeys`).
 */
export function withBusinessJobFactKeys(keys: readonly JobFactKey[], facts?: Partial<Record<string, unknown>> | null): JobFactKey[] {
  return [...keys, ...companyBusinessJobFactKeys(facts).filter(key => !keys.includes(key))];
}

export const NOT_SURE_LABEL = "Not sure";
const unsure = [{ code: "unsure", label: NOT_SURE_LABEL }] as const;

/** A number a question takes: its unit ("" for a bare count), bounds, and the number box's own label where the unit is none. */
export const JOB_FACT_NUMBERS: Partial<Record<JobFactKey, { unit: string; min: number; max: number; whole?: boolean; boxLabel?: string }>> = {
  peakPerMinute: { unit: "items/min", min: 0.01, max: 1_000_000 },
  maxLoadedWeightKg: { unit: "kg", min: 0.001, max: 100_000 },
  itemsPerCase: { unit: "items/case", min: 1, max: 100_000, whole: true },
  machineCycleSeconds: { unit: "seconds", min: 0.01, max: 86_400 },
  elsewhereCount: { unit: "", min: 1, max: 100_000, whole: true, boxLabel: "Number" },
};

export const JOB_FACT_CHOICES = {
  weight: [
    { code: "under_5kg", label: "Under 5 kg (11 lb)" },
    { code: "5_15kg", label: "5 to 15 kg (11 to 33 lb)" },
    { code: "15_30kg", label: "15 to 30 kg (33 to 66 lb)" },
    { code: "over_30kg", label: "Over 30 kg (66 lb)" },
    { code: "unsure", label: NOT_SURE_LABEL },
  ],
  size: [
    { code: "under_30cm", label: "Under 30 cm (1 ft)" },
    { code: "30_60cm", label: "30 to 60 cm (1 to 2 ft)" },
    { code: "over_60cm", label: "Over 60 cm (2 ft)" },
    { code: "unsure", label: NOT_SURE_LABEL },
  ],
  perHour: [
    { code: "under_60", label: "Fewer than 60" },
    { code: "60_300", label: "60 to 300" },
    { code: "over_300", label: "More than 300" },
    { code: "unsure", label: NOT_SURE_LABEL },
  ],
  hours: [
    { code: "one_shift", label: "One shift" },
    { code: "two_shifts", label: "Two shifts" },
    { code: "around_the_clock", label: "Around the clock" },
    { code: "unsure", label: NOT_SURE_LABEL },
  ],
  timing: [
    { code: "asap", label: "As soon as possible" },
    { code: "3_months", label: "Within three months" },
    { code: "this_year", label: "This year" },
    { code: "just_looking", label: "Just looking" },
    { code: "unsure", label: NOT_SURE_LABEL },
  ],
  peakPerMinute: unsure,
  maxLoadedWeightKg: unsure,
  palletPattern: [
    { code: "fixed", label: "One stack pattern" },
    { code: "varies", label: "Changes by product or order" },
    { code: "flexible", label: "Any stable stack is fine" },
    ...unsure,
  ],
  incomingLoads: [
    { code: "uniform", label: "Same size and pattern" },
    { code: "varies_between", label: "Varies from pallet to pallet" },
    { code: "mixed", label: "Mixed sizes on the same pallet" },
    ...unsure,
  ],
  pickupHandoff: [
    { code: "fixed", label: "Fixed location" },
    { code: "conveyor", label: "Moving conveyor" },
    { code: "mobile", label: "Cart or mobile robot" },
    ...unsure,
  ],
  packPresentation: [
    { code: "fixed", label: "Same position each time" },
    { code: "mixed", label: "Position or orientation varies" },
    ...unsure,
  ],
  itemsPerCase: unsure,
  machineAccess: [
    { code: "open", label: "No door or lid to move" },
    { code: "automatic", label: "Machine opens it automatically" },
    { code: "operator", label: "An operator opens it" },
    { code: "robot", label: "Robot needs to open or close it" },
    ...unsure,
  ],
  machineCycleSeconds: unsure,
  inspectionTarget: [
    { code: "appearance", label: "Surface or appearance defects" },
    { code: "dimensions", label: "Size or shape" },
    { code: "assembly", label: "Missing or misaligned parts" },
    { code: "multiple", label: "Several of these" },
    ...unsure,
  ],
  route: [
    { code: "one_room", label: "Within one room" },
    { code: "one_floor", label: "Between rooms on one floor" },
    { code: "floors", label: "Between floors" },
    { code: "outdoors", label: "Outdoors or between buildings" },
    ...unsure,
  ],
  routeObstacles: [
    { code: "open", label: "Open floor only" },
    { code: "doors", label: "Doors" },
    { code: "lifts", label: "Lifts or elevators" },
    { code: "ramps", label: "Slopes or ramps" },
    { code: "several", label: "Several of these" },
    ...unsure,
  ],
  variation: [
    { code: "same", label: "Same every time" },
    { code: "set_kinds", label: "A few set kinds" },
    { code: "varies", label: "Different each time" },
    ...unsure,
  ],
  areaChange: [
    { code: "yes", label: "Yes" },
    { code: "a_little", label: "A little" },
    { code: "no", label: "No, it stays as it is" },
    ...unsure,
  ],
  funding: [
    { code: "approved", label: "Yes, approved" },
    { code: "planned", label: "Planned, not approved yet" },
    { code: "not_yet", label: "Not yet" },
    ...unsure,
  ],
  deciderRole: [
    { code: "decide", label: "I decide" },
    { code: "recommend", label: "I recommend" },
    { code: "gathering", label: "I'm gathering options" },
    ...unsure,
  ],
  peopleOnJob: [
    { code: "1", label: "1" },
    { code: "2_3", label: "2 to 3" },
    { code: "4_10", label: "4 to 10" },
    { code: "over_10", label: "More than 10" },
    ...unsure,
  ],
  budget: [
    { code: "under_10k", label: "Under $10,000" },
    { code: "10k_50k", label: "$10,000 to $50,000" },
    { code: "50k_250k", label: "$50,000 to $250,000" },
    { code: "over_250k", label: "Over $250,000" },
    { code: "unsure", label: "Not sure yet" },
  ],
  hoursPerWeek: [
    { code: "under_10", label: "Under 10" },
    { code: "10_to_20", label: "10–20" },
    { code: "20_to_40", label: "20–40" },
    { code: "40_to_80", label: "40–80" },
    { code: "over_80", label: "More than 80" },
    ...unsure,
  ],
  elsewhere: [
    { code: "only_here", label: "Just this workstation" },
    { code: "other_stations", label: "Other workstations here" },
    { code: "other_locations", label: "Other locations we operate" },
    { code: "both", label: "Both" },
    ...unsure,
  ],
  elsewhereCount: unsure,
  recording: [
    { code: "yes", label: "Yes" },
    { code: "no_faces_screens", label: "Yes, with faces and screens kept out" },
    { code: "no", label: "No" },
    ...unsure,
  ],
  training: [
    { code: "yes", label: "Yes" },
    { code: "this_site_only", label: "Only for the robot working here" },
    { code: "no", label: "No" },
    ...unsure,
  ],
  peopleNear: [
    { code: "no_one", label: "No one" },
    { code: "staff_pass", label: "Staff pass by" },
    { code: "staff_alongside", label: "Staff work alongside" },
    { code: "public", label: "Customers or the public" },
    ...unsure,
  ],
  mistakeCost: [
    { code: "redone", label: "It is redone, no harm" },
    { code: "wasted", label: "Product is wasted" },
    { code: "waits", label: "The line or a customer waits" },
    { code: "injury", label: "Someone could get hurt" },
    ...unsure,
  ],
  siteKind: [
    { code: "warehouse", label: "Warehouse or distribution center" },
    { code: "factory", label: "Factory" },
    { code: "laundry", label: "Laundry" },
    { code: "food", label: "Kitchen or food plant" },
    { code: "store", label: "Store" },
    { code: "hotel", label: "Hotel" },
    { code: "care", label: "Hospital or care home" },
    { code: "lab", label: "Lab" },
    { code: "other", label: "Other" },
    ...unsure,
  ],
  floorSpace: [
    { code: "under_parking_space", label: "Less than a parking space" },
    { code: "parking_space", label: "About a parking space" },
    { code: "two_parking_spaces", label: "About two parking spaces" },
    { code: "more", label: "More than that" },
    ...unsure,
  ],
  power: [
    { code: "wall_outlet", label: "Ordinary wall outlets" },
    { code: "higher_voltage", label: "Higher-voltage power too (240-volt or three-phase)" },
    { code: "none_near", label: "None nearby" },
    ...unsure,
  ],
  network: [
    { code: "wifi_open", label: "Wi-Fi a visitor's device can join" },
    { code: "wifi_it", label: "Wi-Fi, but IT must approve each device" },
    { code: "wired_only", label: "Wired only" },
    { code: "none", label: "No network there" },
    ...unsure,
  ],
  conditions: [
    { code: "ordinary", label: "An ordinary indoor room, dry" },
    { code: "cold", label: "Chilled or frozen" },
    { code: "wet", label: "Wet or washed down" },
    { code: "hot_dusty_outdoor", label: "Hot, dusty or outdoors" },
    ...unsure,
  ],
} as const satisfies Record<JobFactKey, ReadonlyArray<{ code: string; label: string }>>;

type NumericJobFactKey = "peakPerMinute" | "maxLoadedWeightKg" | "itemsPerCase" | "machineCycleSeconds" | "elsewhereCount";
export type JobFactCode<K extends JobFactKey> = (typeof JOB_FACT_CHOICES)[K][number]["code"]
  | (K extends NumericJobFactKey ? `${number}` : never) | (K extends "maxLoadedWeightKg" ? `${number}lb` : never);

export const KG_PER_LB = 0.45359237;
/** A number as the quick questions take it: up to seven digits, and up to three decimal places. */
const TYPED_NUMBER = /^\d{1,7}(?:\.\d{1,3})?$/;
/**
 * The heaviest load typed in pounds is stored as the site typed it, "44lb" (stress test, 2026-11-24: "44 lb" was shown as
 * "19.958 kg", a precision nobody gave); in kilograms, as the number. Older answers typed in pounds were stored converted.
 */
const POUNDS = /^(\d{1,7}(?:\.\d{1,3})?)lb$/;

/** A converted weight, rounded as a person would say it: whole kilograms from 10 kg, two significant figures below. */
const roughKg = (kg: number) => String(kg >= 10 ? Math.round(kg) : Number(kg.toPrecision(2)));

/**
 * The number a numeric answer means, in its question's unit (kilograms for the heaviest load, whatever unit the site
 * typed it in); null for a choice, "Not sure" or anything unknown.
 */
export function jobFactNumber(key: JobFactKey, code: unknown): number | null {
  if (!JOB_FACT_NUMBERS[key] || !isJobFactCode(key, code) || code === "unsure") return null;
  const pounds = key === "maxLoadedWeightKg" ? POUNDS.exec(code) : null;
  return pounds ? Number(pounds[1]) * KG_PER_LB : Number(code);
}

/** The answer as the site typed it, for its own number box: the number and its unit. Null for no typed number. */
export function typedJobFactNumber(key: JobFactKey, code: unknown): { value: string; unit: "lb" | "kg" | null } | null {
  if (!JOB_FACT_NUMBERS[key] || !isJobFactCode(key, code) || code === "unsure") return null;
  const pounds = key === "maxLoadedWeightKg" ? POUNDS.exec(code) : null;
  return pounds ? { value: pounds[1], unit: "lb" } : { value: code, unit: key === "maxLoadedWeightKg" ? "kg" : null };
}

const QUESTIONS_BY_JOB_TYPE: Readonly<Partial<Record<string, readonly JobFactKey[]>>> = {
  Palletizing: ["maxLoadedWeightKg", "peakPerMinute", "palletPattern", "hours", "timing"],
  Depalletizing: ["incomingLoads", "maxLoadedWeightKg", "peakPerMinute", "hours", "timing"],
  "Pallet handling": ["pickupHandoff", "maxLoadedWeightKg", "peakPerMinute", "hours", "timing"],
  "Material handling": ["pickupHandoff", "maxLoadedWeightKg", "peakPerMinute", "hours", "timing"],
  "Case packing": ["itemsPerCase", "packPresentation", "peakPerMinute", "hours", "timing"],
  Packaging: ["packPresentation", "peakPerMinute", "weight", "hours", "timing"],
  "Machine tending": ["machineAccess", "machineCycleSeconds", "weight", "hours", "timing"],
  "Quality inspection": ["inspectionTarget", "peakPerMinute", "hours", "timing"],
  // Work done to a surface is asked what the "other" kind is asked: how it varies and whether its area can change.
  Cleaning: ["variation", "areaChange", "perHour", "hours", "timing"],
  // Carrying things between places is asked what the transport kind is asked: where it goes and what is on the way (C-5).
  Transport: ["route", "routeObstacles", "weight", "perHour", "hours", "timing"],
  // A sentence the keyword match cannot place (A-10, owner-approved: watering plants was asked the heaviest item's weight
  // and size) is asked what the reading's "other" kind is asked: how it varies and whether its area can change.
  Other: ["variation", "areaChange", "perHour", "hours", "timing"],
};

/**
 * The questions for a job type the keyword match gave (`anonymizedOpportunityDraft`), "Other" included; the general five
 * for no type or an unknown one.
 */
export function jobFactKeysForType(taskFamily: string | undefined): readonly JobFactKey[] {
  return taskFamily && Object.hasOwn(QUESTIONS_BY_JOB_TYPE, taskFamily) ? QUESTIONS_BY_JOB_TYPE[taskFamily]! : GENERAL_JOB_FACT_KEYS;
}

/**
 * The kinds of job the video reading can give (`job_kind` in `server/agents/tasks/site-video-evidence.ts`). The reading
 * watched the job and read the site's description, so once it gives a kind, the kind decides the questions.
 */
export const READER_JOB_KINDS = ["pick_and_place", "palletizing", "machine_tending", "transport", "other"] as const;
export type ReaderJobKind = (typeof READER_JOB_KINDS)[number];

/**
 * The questions for each kind of job the reading gives. A job that moves between places is asked where it goes and
 * what is on the way; a job that does something other than carrying (folding, wiping, scraping batter) is asked
 * whether the work changes and whether its area can change, not a weight or a size.
 */
const QUESTIONS_BY_KIND: Readonly<Record<ReaderJobKind, readonly JobFactKey[]>> = {
  pick_and_place: GENERAL_JOB_FACT_KEYS,
  palletizing: QUESTIONS_BY_JOB_TYPE.Palletizing!,
  machine_tending: QUESTIONS_BY_JOB_TYPE["Machine tending"]!,
  transport: QUESTIONS_BY_JOB_TYPE.Transport!,
  other: QUESTIONS_BY_JOB_TYPE.Other!,
};

/**
 * The kinds each keyword job type is a narrower case of. Where the reading's kind agrees with the keyword match, the
 * keyword's own questions stay (a case packing job is asked how many items go in a case); where they disagree, the
 * reading wins.
 */
export const KINDS_OF_JOB_TYPE: Readonly<Partial<Record<string, readonly ReaderJobKind[]>>> = {
  Palletizing: ["palletizing"],
  Depalletizing: ["palletizing"],
  "Pallet handling": ["palletizing"],
  "Material handling": ["pick_and_place"],
  "Case packing": ["pick_and_place"],
  Packaging: ["pick_and_place"],
  "Machine tending": ["machine_tending"],
  "Quality inspection": ["pick_and_place", "other"],
  Cleaning: ["other"],
  // Goods taken out of a vehicle: a reading may call it picking, palletizing or carrying; the general questions stay.
  Unloading: ["pick_and_place", "palletizing", "transport"],
  Transport: ["transport"],
};

/**
 * Keyword types whose questions are not a narrower case of the reading's own, even where the kinds agree (owner,
 * 2026-11-25: "Move the lamp from the round bedside table to the glass shelf on the wall." was asked where the robot
 * picks up the load, the heaviest loaded item and the peak incoming rate). "Material handling" is matched by any words
 * about moving things, and its questions are about a flow of loads; one object moved now and then is asked the reading's
 * own questions. Case packing and packaging keep theirs: a case packing job is still asked how many items go in a case.
 */
const READING_QUESTIONS_WIN_OVER: ReadonlySet<string> = new Set(["Material handling"]);

/**
 * The questions for a job: from the video reading's kind once it gives one, the keyword match only until then. A job
 * that moves between places with nothing carried is not asked a weight. The site's page and the company's page both
 * choose with this, so they show the same questions.
 */
export function jobFactKeysFor(taskFamily: string | undefined, reading?: Pick<JobReading, "kind" | "object"> | null): readonly JobFactKey[] {
  const kind = reading?.kind ?? null;
  if (!kind) return jobFactKeysForType(taskFamily);
  if (taskFamily && !READING_QUESTIONS_WIN_OVER.has(taskFamily) && KINDS_OF_JOB_TYPE[taskFamily]?.includes(kind))
    return jobFactKeysForType(taskFamily);
  const keys = QUESTIONS_BY_KIND[kind];
  return kind === "transport" && !reading?.object ? keys.filter(key => key !== "weight") : keys;
}

/**
 * The order the site's own page asks its questions in (owner, 2026-11-28): the answers a pilot offer's fit reads come
 * early. A kind's own opening question stays first where it has one (where a carrying job goes, the defect an inspection
 * catches, how the work varies: earlier owner choices); then the kind's heaviest-item question, its rate question and
 * when; then whether the job is approved, the site's part in the decision and how many people do it; then the rest in
 * their order. The site's page only: the company's page keeps the rows in `jobFactKeysFor` order.
 */
const SITE_ASKS_EARLY: ReadonlyArray<readonly JobFactKey[]> = [["maxLoadedWeightKg", "weight"],
  ["perHour", "peakPerMinute", "machineCycleSeconds"], ["timing"],
  // Then the three a company's first call asks (owner, 2026-11-28), before the rest.
  ...DECISION_JOB_FACT_KEYS.map(key => [key]),
  // Then hours a week (design 2026-12-14) and the site's rough budget (owner, 2026-12-08), as the business screen asks them.
  ["hoursPerWeek"], [BUDGET_JOB_FACT_KEY]];
export function siteAskOrder<T>(items: readonly T[], keyOf: (item: T) => JobFactKey | null): T[] {
  const early: T[] = [];
  for (const group of SITE_ASKS_EARLY) {
    const item = group.map(key => items.find(candidate => keyOf(candidate) === key)).find(found => found !== undefined);
    if (item !== undefined && !early.includes(item)) early.push(item);
  }
  // The kind's own opening question, when it is not one of the three, keeps its place at the head.
  const lead = items.length && !early.includes(items[0]) ? [items[0]] : [];
  return [...lead, ...early, ...items.filter(item => !early.includes(item) && !lead.includes(item))];
}

/**
 * The question as the site reads it on its job page, before the video reading names the job's object
 * (`jobFactQuestion` names it once it does). Weight and size ask for the heaviest and the biggest, since a job may
 * handle more than one thing; how often asks for times the job is done, which fits any kind of job.
 */
export const JOB_FACT_QUESTIONS: Readonly<Record<JobFactKey, string>> = {
  weight: "How heavy is the heaviest thing the robot handles?",
  size: "How big is the biggest thing the robot handles, on its longest side?",
  perHour: "How many times an hour is the job done?",
  hours: "How many hours a day does this job run?",
  timing: "When would you want this?",
  peakPerMinute: "How many items arrive per minute at the busiest time?",
  maxLoadedWeightKg: "How heavy is the heaviest loaded item?",
  palletPattern: "Does the pallet always use the same stack pattern?",
  incomingLoads: "What are the incoming pallets like?",
  pickupHandoff: "Where does the robot pick up the load?",
  packPresentation: "Do items arrive in the same position for packing?",
  itemsPerCase: "How many items go in each case?",
  machineAccess: "Who opens the machine door or lid?",
  machineCycleSeconds: "How long is the machine’s own cycle?",
  inspectionTarget: "What should the inspection catch?",
  route: "Where does the robot need to go?",
  routeObstacles: "What is on the way?",
  variation: "Is the work the same every time?",
  areaChange: "Could the work area be changed to suit a robot?",
  funding: "Is this job approved to go ahead?",
  deciderRole: "What is your part in the decision?",
  peopleOnJob: "How many people do this job on a shift?",
  budget: "Rough budget to get started",
  hoursPerWeek: "About how many hours a week is someone doing this job?",
  elsewhere: "Where else is this same job done?",
  elsewhereCount: "About how many?",
  recording: "Could a deployment company record video at the work area while its robot works?",
  training: "Could the company use those recordings to improve its robot?",
  peopleNear: "Who is near the work area while the job runs?",
  mistakeCost: "What happens when the job is done wrong once?",
  siteKind: "What kind of place is it?",
  floorSpace: "How much clear floor is there by the work?",
  power: "What power is near the work?",
  network: "Can a robot get on a network there?",
  conditions: "What is it like where the work is?",
};

/**
 * What the video reading says about the job: its kind, the main object ("cake batter") and the other kinds of item it
 * says the job probably handles too, as plain noun phrases. The questions use the kind to choose themselves and the
 * names for their words. Null until a reading gives a kind or an object.
 */
export interface JobReading { kind: ReaderJobKind | null; object: string | null; others: string[] }

/** The status read's `jobReading`, or null: a known kind, a short name and at most five short other names, nothing else. */
export function sanitizeJobReading(value: unknown): JobReading | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const raw = value as Record<string, unknown>;
  const short = (item: unknown): item is string => typeof item === "string" && item.trim().length > 0 && item.length <= 60;
  const kind = (READER_JOB_KINDS as readonly unknown[]).includes(raw.kind) ? raw.kind as ReaderJobKind : null;
  const object = short(raw.object) ? raw.object.trim() : null;
  if (!kind && !object) return null;
  return { kind, object, others: (Array.isArray(raw.others) ? raw.others : []).filter(short).map(item => item.trim()).slice(0, 5) };
}

const PLURAL_WORDS = new Set(["people", "children", "men", "women", "feet", "teeth", "mice", "geese"]);
/** A name that reads as plural ("cardboard boxes", but not "glass" or "chassis"), so its question says "are". */
export function looksPlural(name: string): boolean {
  const last = name.trim().split(/\s+/).pop()?.toLowerCase() ?? "";
  return PLURAL_WORDS.has(last) || (/[^s]s$/.test(last) && !/(?:us|is|ics)$/.test(last));
}

const listInWords = (items: readonly string[]) =>
  items.length > 1 ? `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}` : items[0] ?? "";

/**
 * The question in the site's words, naming the job's object once the video reading names it: "How heavy is the cake
 * batter?" rather than "the item". Weight, size and whether it is the same every time; the other questions read the
 * same for any object. Without a name, the question asks for the heaviest or biggest thing the robot handles.
 */
export function jobFactQuestion(key: JobFactKey, reading?: Pick<JobReading, "object"> | null): string {
  const name = reading?.object;
  if ((key !== "weight" && key !== "size" && key !== "variation") || !name) return JOB_FACT_QUESTIONS[key];
  const plural = looksPlural(name);
  if (key === "variation") return `${plural ? "Are" : "Is"} the ${name} the same every time?`;
  return key === "weight"
    ? `How heavy ${plural ? "are" : "is"} the ${name}?`
    : `How big ${plural ? "are" : "is"} the ${name}, on ${plural ? "their" : "its"} longest side?`;
}

/**
 * A line under a named weight or size question when the answer could mean more than one thing: other kinds of item the
 * reading says the job probably handles, or a plural object. The answer is then for the heaviest or the biggest.
 */
export function jobFactQuestionHint(key: JobFactKey, reading?: Pick<JobReading, "object" | "others"> | null): string | null {
  const name = reading?.object;
  if ((key !== "weight" && key !== "size") || !name) return null;
  const most = key === "weight" ? "heaviest" : "biggest";
  if (reading.others.length) return `Your video suggests the job may also handle ${listInWords(reading.others)}. Answer for the ${most}.`;
  return looksPlural(name) ? `If they vary, answer for the ${most}.` : null;
}

/**
 * One short line under each catalog question on the site's page, saying why deployment companies ask it (owner,
 * 2026-11-30: the quick questions adapt to the job). Fixed words, never a figure or a promise; a question the job's brief
 * writes itself carries its own line (`why` in `client/src/lib/jobBrief.ts`).
 */
export const JOB_FACT_WHY: Readonly<Record<JobFactKey, string>> = {
  weight: "Every robot has a weight it can lift.",
  size: "A robot's gripper and reach decide what size it can handle.",
  perHour: "Companies match a robot to how often the job is done.",
  hours: "Companies plan a deployment around the hours it runs.",
  timing: "Companies plan their work around when you want it.",
  peakPerMinute: "A robot has to keep up at the busiest time.",
  maxLoadedWeightKg: "Every robot has a weight it can lift.",
  palletPattern: "One stack pattern or many needs a different setup.",
  incomingLoads: "Mixed or changing pallets need a robot that sees each item.",
  pickupHandoff: "Where the load is picked up shapes the whole setup.",
  packPresentation: "Items in the same position are simpler for a robot to pick.",
  itemsPerCase: "It tells companies how many picks each case takes.",
  machineAccess: "A robot may need to open the machine itself.",
  machineCycleSeconds: "It tells companies how fast the robot has to work.",
  inspectionTarget: "Different defects need a different setup to catch.",
  route: "Where the robot goes decides which kinds of robot fit.",
  routeObstacles: "Doors, lifts and slopes change which robots can go.",
  variation: "Work that changes each time is harder for a robot.",
  areaChange: "A small change to the area can make a robot fit.",
  funding: "Companies answer approved jobs first.",
  deciderRole: "It tells companies how the decision is made.",
  peopleOnJob: "It shows companies the size of the job today.",
  budget: "Your own rough figure, so companies can tell if a start fits. Fullshift charges nothing.",
  hoursPerWeek: "It shows companies how much work there is.",
  elsewhere: "Companies look for work a robot could do in more than one place.",
  elsewhereCount: "It shows companies how far the work could go.",
  // The five about the site: their block says that companies see the answers with the job (`SITE_FACTS_LEAD`).
  recording: "Your answer is not a permission. Any recording is agreed between you and the company.",
  training: "Your answer is not a permission. Any use is agreed between you and the company.",
  peopleNear: "People nearby change how a robot has to work.",
  mistakeCost: "It shows how careful a robot has to be.",
  siteKind: "Companies see this with the city and state.",
  // The four about the space: their group's lead says it all (`SPACE_FACTS_LEAD`), so no line is shown under them.
  floorSpace: "",
  power: "",
  network: "",
  conditions: "",
};

/** The same answer as a company reads it, one short label per line. */
export const JOB_FACT_SHORT_LABELS: Readonly<Record<JobFactKey, string>> = {
  weight: "Weight",
  size: "Size, longest side",
  perHour: "Times an hour",
  hours: "Hours a day",
  timing: "When",
  peakPerMinute: "Peak incoming rate",
  maxLoadedWeightKg: "Heaviest loaded item",
  palletPattern: "Pallet pattern",
  incomingLoads: "Incoming pallets",
  pickupHandoff: "Pickup",
  packPresentation: "Item presentation",
  itemsPerCase: "Case pack count",
  machineAccess: "Machine access",
  machineCycleSeconds: "Machine cycle",
  inspectionTarget: "Inspection target",
  route: "Where it goes",
  routeObstacles: "On the way",
  variation: "How much it varies",
  areaChange: "Work area can change",
  funding: "Approval",
  deciderRole: "Who you're talking to",
  peopleOnJob: "People on the job",
  budget: SITE_BUDGET_LABEL,
  hoursPerWeek: "Hours a week",
  elsewhere: "Where else",
  elsewhereCount: "How many others",
  recording: "Recording at the work area",
  training: "Using recordings to improve its robot",
  peopleNear: "People near the work",
  mistakeCost: "A mistake means",
  siteKind: "Kind of place",
  floorSpace: "Clear floor by the work",
  power: "Power near the work",
  network: "Network",
  conditions: "Conditions at the work",
};

/**
 * The site's answer to one of its job brief's own questions (`client/src/lib/jobBrief.ts`, `ask_site` rows): the index of
 * the choice it tapped, or "unsure" for "Not sure". Stored under `job_facts.custom`, by the brief row's id.
 */
export type CustomJobFactAnswer = number | "unsure";
/** A brief row's id as `job_facts.custom` keys it (`JOB_BRIEF_ID` in `jobBrief.ts`). */
export const CUSTOM_JOB_FACT_ID = /^[a-z][a-z0-9_]{0,31}$/;
/** The most choices a brief's own question offers, besides "Not sure". */
export const CUSTOM_JOB_FACT_CHOICES_MAX = 4;
const CUSTOM_JOB_FACTS_MAX = 12;

export type JobFacts = { [Key in JobFactKey]?: JobFactCode<Key> } & { updatedAtIso: string;
  /** Answers to the job brief's own questions, by row id; absent when there are none. */
  custom?: Readonly<Record<string, CustomJobFactAnswer>>;
  /**
   * The answers read from the site's own description (`DESCRIPTION_READ_KEYS`), each with the words it was read from: a
   * marker for the site's own page ("We read"), never shown to a company. Gone once the site changes or removes the answer.
   */
  fromDescription?: Readonly<Partial<Record<DescriptionReadKey, string>>>;
  /** Answers read from the description that the site removed, with those words: the same words never fill it again. */
  removedFromDescription?: Readonly<Partial<Record<DescriptionReadKey, string>>>;
  /** The year "This year" was said in (`timingYearOf`): after it, the answer is no answer (`factsForYear`). */
  timingYear?: number };

/** Whether a stored value can be an answer to a brief's own question: a choice index, or "unsure". */
export function isCustomJobFactAnswer(value: unknown): value is CustomJobFactAnswer {
  return value === "unsure" || (typeof value === "number" && Number.isInteger(value) && value >= 0 && value < CUSTOM_JOB_FACT_CHOICES_MAX);
}

/** The well-formed answers to the brief's own questions in a stored value, or null when there are none. */
export function sanitizeCustomJobFacts(value: unknown): Record<string, CustomJobFactAnswer> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const answers: Record<string, CustomJobFactAnswer> = {};
  for (const [id, answer] of Object.entries(value as Record<string, unknown>).slice(0, CUSTOM_JOB_FACTS_MAX * 4)) {
    if (Object.keys(answers).length >= CUSTOM_JOB_FACTS_MAX) break;
    if (CUSTOM_JOB_FACT_ID.test(id) && isCustomJobFactAnswer(answer)) answers[id] = answer;
  }
  return Object.keys(answers).length ? answers : null;
}

/** The weight range's bounds in kg; null where the answer gives none (over 30 kg has no upper bound). */
export const WEIGHT_RANGE_KG: Readonly<Record<JobFactCode<"weight">, { lower: number; upper: number | null } | null>> = {
  under_5kg: { lower: 0, upper: 5 },
  "5_15kg": { lower: 5, upper: 15 },
  "15_30kg": { lower: 15, upper: 30 },
  over_30kg: { lower: 30, upper: null },
  unsure: null,
};

/** The upper bound of the site's weight answer, in kg. Null for no answer, "over 30 kg" and "not sure". */
export function weightUpperBoundKg(facts: Partial<JobFacts> | null | undefined): number | null {
  const max = jobFactNumber("maxLoadedWeightKg", facts?.maxLoadedWeightKg);
  if (max !== null) return max;
  const code = facts?.weight;
  if (!code || !isJobFactCode("weight", code)) return null;
  return WEIGHT_RANGE_KG[code]?.upper ?? null;
}

/** The lower bound of the site's weight answer, in kg. Null for no answer and "not sure". */
export function weightLowerBoundKg(facts: Partial<JobFacts> | null | undefined): number | null {
  const code = facts?.weight;
  if (!code || !isJobFactCode("weight", code)) return null;
  const lower = WEIGHT_RANGE_KG[code]?.lower ?? null;
  const upper = weightUpperBoundKg(facts);
  return lower !== null && upper !== null && lower > upper ? null : lower;
}

export function isJobFactKey(value: unknown): value is JobFactKey {
  return typeof value === "string" && (JOB_FACT_KEYS as readonly string[]).includes(value);
}

export function isJobFactCode<K extends JobFactKey>(key: K, value: unknown): value is JobFactCode<K> {
  if (typeof value !== "string") return false;
  const numeric = JOB_FACT_NUMBERS[key];
  if (numeric && value !== "unsure") {
    const pounds = key === "maxLoadedWeightKg" ? POUNDS.exec(value) : null;
    if (!pounds && !TYPED_NUMBER.test(value)) return false;
    const number = pounds ? Number(pounds[1]) * KG_PER_LB : Number(value);
    return number >= numeric.min && number <= numeric.max && (!numeric.whole || Number.isInteger(number));
  }
  return (JOB_FACT_CHOICES[key] as ReadonlyArray<{ code: string }>).some(choice => choice.code === value);
}

export function jobFactLabel<K extends JobFactKey>(key: K, code: string): string | null {
  const choice = (JOB_FACT_CHOICES[key] as ReadonlyArray<{ code: string; label: string }>).find(item => item.code === code);
  const numeric = JOB_FACT_NUMBERS[key];
  if (numeric && !choice && isJobFactCode(key, code)) {
    // What the site typed, then the conversion, rounded: "44 lb (about 20 kg)".
    const typed = typedJobFactNumber(key, code);
    if (typed?.unit === "lb") return `${Number(typed.value)} lb (about ${roughKg(Number(typed.value) * KG_PER_LB)} kg)`;
    return numeric.unit ? `${Number(code)} ${numeric.unit}` : String(Number(code));
  }
  return choice ? choice.label : null;
}

/**
 * The year a "This year" answer was said in: the one stored with it, else (an older answer) the year of the last save or
 * of the job's posting, whichever is earlier. Null when neither is known.
 */
export function timingYearOf(facts: JobFacts, postedAtMs?: number): number | null {
  if (facts.timingYear) return facts.timingYear;
  const times = [Date.parse(facts.updatedAtIso), postedAtMs ?? NaN].filter(Number.isFinite);
  return times.length ? new Date(Math.min(...times)).getUTCFullYear() : null;
}

/**
 * The answers as they stand today: "This year" from a year that has passed means another year, so it is taken as not
 * answered and the site can be asked again. Words it was read from count as removed, so they never fill it again.
 */
export function factsForYear(facts: JobFacts | null, now: Date, postedAtMs?: number): JobFacts | null {
  if (facts?.timing !== "this_year") return facts;
  const year = timingYearOf(facts, postedAtMs);
  if (year === null || year >= now.getUTCFullYear()) return facts;
  const { timing: _timing, timingYear: _year, fromDescription, removedFromDescription, ...rest } = facts;
  const { timing: words, ...read } = fromDescription ?? {};
  return sanitizeJobFacts({ ...rest, fromDescription: read,
    removedFromDescription: { ...removedFromDescription, ...(words ? { timing: words } : {}) } });
}

/**
 * Only the known answers of a stored value, or null when there are none. Anything else on the record
 * (an unknown key, an unknown code, text) is dropped, never shown. Answers to the job brief's own questions are kept
 * under `custom` as an id and a choice index (or "unsure"), never as words.
 */
export function sanitizeJobFacts(value: unknown): JobFacts | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const raw = value as Record<string, unknown>;
  const facts: Record<string, string> = {};
  for (const key of JOB_FACT_KEYS) if (isJobFactCode(key, raw[key])) facts[key] = raw[key] as string;
  // How many others is kept only beside a where-else answer that asks for it.
  if (!elsewhereCountAsked(facts.elsewhere)) delete facts.elsewhereCount;
  const custom = sanitizeCustomJobFacts(raw.custom);
  // A marker only beside the answer it marks; a removed one only where there is no answer now.
  const fromDescription = descriptionQuotes(raw.fromDescription, key => Boolean(facts[key]));
  const removedFromDescription = descriptionQuotes(raw.removedFromDescription, key => !facts[key]);
  if (Object.keys(facts).length === 0 && !custom && !removedFromDescription) return null;
  const updatedAtIso = typeof raw.updatedAtIso === "string" && !Number.isNaN(Date.parse(raw.updatedAtIso)) ? raw.updatedAtIso : "";
  const timingYear = facts.timing === "this_year" && Number.isInteger(raw.timingYear) ? raw.timingYear as number : undefined;
  return { ...(facts as Omit<JobFacts, "updatedAtIso" | "custom">), ...(custom ? { custom } : {}),
    ...(fromDescription ? { fromDescription } : {}), ...(removedFromDescription ? { removedFromDescription } : {}),
    ...(timingYear ? { timingYear } : {}), updatedAtIso };
}

/** The well-formed words by key under a stored marker (`fromDescription`, `removedFromDescription`), or null when none. */
function descriptionQuotes(value: unknown, keep: (key: DescriptionReadKey) => boolean): Partial<Record<DescriptionReadKey, string>> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const quotes: Partial<Record<DescriptionReadKey, string>> = {};
  for (const key of DESCRIPTION_READ_KEYS) {
    const quote = (value as Record<string, unknown>)[key];
    if (typeof quote === "string" && quote.trim().length > 0 && quote.length <= DESCRIPTION_QUOTE_MAX && !/[\r\n]/.test(quote) && keep(key))
      quotes[key] = quote;
  }
  return Object.keys(quotes).length ? quotes : null;
}

/**
 * The site's answers in the same words on both pages: one line per answered question, in question order. Only the
 * job's own questions (chosen as the site's page chose them, `jobFactKeysFor`), the general five, the three decision
 * questions (`DECISION_JOB_FACT_KEYS`), the five about the site (`SITE_JOB_FACT_KEYS`) and any answer read from the
 * site's own description are said.
 */
export function jobFactsInWords(facts: unknown, taskFamily?: string, reading?: Pick<JobReading, "kind" | "object"> | null): string[] {
  const clean = sanitizeJobFacts(facts);
  if (!clean) return [];
  const lines: string[] = [];
  // An answer read from the site's own description is said whatever the job's questions are: it is the site's own words.
  const read = Object.keys(clean.fromDescription ?? {}) as JobFactKey[];
  const visible = taskFamily || reading?.kind
    ? new Set<JobFactKey>([...jobFactKeysFor(taskFamily, reading), ...GENERAL_JOB_FACT_KEYS, ...DECISION_JOB_FACT_KEYS, BUDGET_JOB_FACT_KEY, "hoursPerWeek",
      ...ELSEWHERE_JOB_FACT_KEYS, ...SITE_JOB_FACT_KEYS, ...read])
    : JOB_FACT_KEYS;
  for (const key of visible) {
    const code = clean[key];
    const label = code ? jobFactLabel(key, code) : null;
    if (label) lines.push(`${JOB_FACT_SHORT_LABELS[key]}: ${label}`);
  }
  return lines;
}

/**
 * The five about the site (`SITE_JOB_FACT_KEYS` but the four about the space, which a company reads in the site block,
 * `aboutTheSite`) as rows a company reads with the job's other answers, in their order, each only once the site gave it
 * ("Not sure yet" as "unsure"): never named as not stated.
 */
export function siteJobFactRows(facts: unknown): Array<{ key: JobFactKey; label: string; value: string | null; state: "stated" | "unsure" }> {
  const answers = sanitizeJobFacts(facts);
  type Row = { key: JobFactKey; label: string; value: string | null; state: "stated" | "unsure" };
  return SITE_JOB_FACT_KEYS.filter(key => !isSpaceJobFactKey(key)).flatMap((key): Row[] => {
    const code = answers?.[key];
    if (!code) return [];
    if (code === "unsure") return [{ key, label: JOB_FACT_SHORT_LABELS[key], value: null, state: "unsure" }];
    const value = jobFactLabel(key, code);
    return value ? [{ key, label: JOB_FACT_SHORT_LABELS[key], value, state: "stated" }] : [];
  });
}
