import type { ListingTargeting } from "./updatePreferences";
import type { AnswerBasis, AnswerConfidenceLevel, AnswerEvidence } from "../lib/siteAnswer";
import { SIMULATION_ON_REQUEST_STAGE_LABEL } from "../lib/simulationRequest";
import type { JobDrawingKind } from "../lib/jobDrawings";
/** Public fields approved by the site owner, never copied from private intake. */
export interface TaskListingDetails {
  targeting?: ListingTargeting;
  title: string;
  taskFamily: string;
  siteType: string;
  region: string;
  objects: string;
  cycleTarget: string;
  pilotTiming: string;
  pilotBudget: string;
  /** A site proposal is still subject to the provider's acceptance and a final agreement. */
  pilotPriceStatus?: "site_offer" | "target_budget";
  pilotConditions?: string;
  ongoingTarget?: string;
  opportunity: "open" | "past" | "not_seeking";
}
export interface TaskBrowseCard extends TaskListingDetails {
  id: string;
  stage: "capture" | "preparing" | "ready";
  /**
   * Where the job's simulation stands, read from its real state (`libraryJobStage`), for the card's label. Null, and
   * no label, when that state cannot be read for certain.
   */
  simulationStage?: LibraryJobStage | null;
  /** A described job (owner, 2026-11-29): listed with no video yet. */
  described?: true;
  /**
   * An older job listed as its anonymized job card only (owner, 2026-12-02; `server/utils/olderJobCard.ts`): its
   * description, its kind and the country; no video, simulation or answers. Always with `described`.
   */
  card?: true;
  /** The job has a video a company can watch now or soon (false for a described job): the card's label and the filter. */
  hasVideo?: boolean;
  /** A verified simulation package for the job's current capture is stored. */
  simulationDownloadAvailable?: boolean;
  evaluationAvailable: boolean;
  publishedAtIso: string;
  thumbnailUrl: string | null;
  /** What the thumbnail is, when there is one: a render of the job's simulation, or a frame of its video. */
  thumbnailSource?: "simulation_render" | "company_clip_frame";
  /**
   * The line drawing the job's brief chose for its picture while it has no thumbnail (`client/src/lib/jobDrawings.ts`):
   * one kind from a closed list. Absent when the brief kept none; the card then draws it by today's rules.
   */
  drawing?: JobDrawingKind;
  /** The company's page for this job (`/jobs/:jobId`). */
  jobUrl?: string;
  /**
   * The site's own sentence for the job, as its job page shows it (`siteSentenceForCompany`): its known name, address
   * and contact details removed. Empty when the site's identity cannot be read.
   */
  sentence?: string;
  /**
   * The job's summary line (`client/src/lib/jobSummaryLine.ts`): four phrases picked from `sentence` and kept by the code
   * check, shown as chips beside it, never in its place. Absent when there is none.
   */
  summaryLine?: import("../lib/jobSummaryLine").JobSummaryFields;
  /** The answer's headline, only when the site chose to share its answer with the card. */
  answerHeadline?: string;
  /** The job's title from its facts (`jobHeadline`), as its page leads with it; the category title until a reading. */
  headline?: string;
  /** How often and how long, when the site said ("60 to 300 times an hour", "Two shifts"). */
  headlineFacts?: string[];
  /**
   * Up to three of the job's facts beside its picture (owner, 2026-12-01), picked from exactly the At a glance rows its
   * page shows a company (`cardKeyFacts`); absent when the site answered none.
   */
  keyFacts?: import("../lib/companyJobPage").CardKeyFact[];
  /** For a signed-in company with a published offer: the offer fits this job on paper. */
  offerFit?: "fits";
  /** What has passed between this company and the job's site on its offer: the site asked, it sent it, or they were introduced. */
  offerState?: "asked" | "sent" | "introduced";
  /**
   * For a signed-in company: the card's one tag (owner-approved, C-13, 2026-11-30), what it already did on the job, the
   * latest (`jobCardTagOf`): Applied, Not a fit, Asked a question, Asked for a video or Introduced; else its offer's state.
   */
  tag?: import("../lib/companyJobActivity").JobCardTag;
  /** When the tag's step happened, from the company's own records (owner, 2026-12-01: its home's timeline); absent when unknown. */
  tagAtIso?: string;
  /** With the tag "Applied": the site has not decided on it fourteen days after it (C2-10; `noSiteAnswerYet`). */
  noSiteAnswer?: true;
  /** With the tag "Applied" or "Sent": the site opened its job page and saw the application (`siteSawApplication.ts`); no introduction yet. */
  siteSeen?: true;
  /**
   * For a signed-in company: its standing on the job (owner-approved, C2-5, 2026-11-30; `companyHome.ts`): a site asked for
   * its offer and waits on its Confirm, the job fits its offer with nothing passed, or they are introduced. Find jobs
   * filters by it (`?standing=`) and the company's home counts it.
   */
  standing?: import("../lib/companyHome").CompanyJobStanding;
  /**
   * The job's site has other listed jobs (`server/utils/sitePoster.ts`): an opaque reference for this company only (a
   * keyed hash made on the server, never the poster's id, email or email hash) and how many listed jobs it has, this one
   * included. Absent for a site with one listed job.
   */
  siteRef?: string;
  siteJobs?: number;
  /** The "Validated" line's facts (owner-approved, 2026-11-30; `client/src/lib/jobValidated.ts`): only what a company reads. */
  validated?: import("../lib/jobValidated").ValidatedFacts;
  /**
   * For a signed-in company (owner, 2026-12-16): what the job is worth at its own rate, as numbers only. The site's exact
   * hours a week, else its hours-a-week band, and the least and most hourly rate among the robots of the company's offer
   * that fits the job (only when that offer charges by robot and a robot has an hourly rate). Never what a site pays.
   */
  weekHours?: number;
  weekHoursBand?: string;
  ownHourly?: { low: number; high: number };
}
/** One small card of "More from this site": only what the job's own page already shows a company. */
export interface SiteJobCard {
  id: string;
  headline: string;
  taskFamily: string;
  /** The place as the job's own page shows it (`companyPlaceOf`), or null. */
  place: string | null;
  thumbnailUrl: string | null;
  thumbnailSource?: "simulation_render" | "company_clip_frame";
  /** The line drawing the job's brief chose for its picture (as on its own card), when it kept one. */
  drawing?: JobDrawingKind;
}
/**
 * The site's other listed jobs, on a company's job page (owner, 2026-11-28): counts and cards only, never the site's name
 * or address. `here` shares this job's stored place; `elsewhere` does not, or its place cannot be compared.
 */
export interface MoreFromSite {
  /** The Find jobs filter for this site (`TaskBrowseCard.siteRef`). */
  siteRef: string;
  /** Other listed jobs of the site; `capped` when the scan stopped at its limit, so there may be more. */
  others: number;
  capped?: true;
  here: number;
  elsewhere: number;
  jobs: SiteJobCard[];
}
/** The card as an approved company opens it: the browse card, and the answer when the site shared it. */
export interface TaskCardDetail extends TaskBrowseCard {
  answerSummary?: JobCardAnswerSummary;
}
/** One robot in the shared answer: names, verdict, its published figures and its cited track record. */
export interface JobCardAnswerRobot {
  manufacturer: string;
  name: string;
  verdictLabel: string;
  /** The two published figures (reach, payload), each with its source. */
  specs: Array<{ label: string; display: string; sourceUrl: string }>;
  /**
   * Each check's outcome and its two figures, the strings the site's own check sentence says (`AnswerCheck.need`
   * and `has`): numbers with their units, never the site's words. Absent on cards composed before 2026-11-11.
   */
  checks?: Array<{ key: "reach" | "payload" | "cycle_time"; outcome: "pass" | "fail" | "unknown"; need: string | null; has: string | null;
    /** A pass with little to spare. */ tight?: boolean }>;
  evidence: AnswerEvidence[];
}
/**
 * Fullshift's answer for a job, as an approved deployment company sees it on
 * the card. Present only when the site pressed "Find a deployment company for
 * this job" under the statement that names the answer
 * (`client/src/lib/jobCardAnswerConsent.ts`). Sizes, weights and distances,
 * robot names and cited sources: never the site's name, address, contacts,
 * video or own words.
 */
export interface JobCardAnswerSummary {
  headline: string;
  familyLabel: string | null;
  facts: Array<{ label: string; display: string; basis: AnswerBasis }>;
  pick: JobCardAnswerRobot | null;
  runnerUp: JobCardAnswerRobot | null;
  confidence: { level: AnswerConfidenceLevel; reason: string | null };
  unknowns: string[];
  /** The site's scene finding beside a verdict resting on the site's own measurement, said about the site. */
  sceneNote?: string | null;
  note: string;
}
/**
 * A job's team evaluation, as the Pipeline published it: 200 hidden cells from
 * the job's bounded variations, the only run a recommendation rests on.
 * Success is decided by the simulator from the task object's state.
 */
export interface TeamEvaluationTerms {
  instruction: string;
  taskKind: string;
  scored: { available: boolean; reason: string | null; episodes: number; families: string[];
    parameterBounds: Record<string, [number, number]> };
  policyInterfaces: Array<{ policyInterfaceId: string; robot: "droid_franka" | "team_declared"; summary: string }>;
}
export type LibraryJobStage = "no_video" | "video_received" | "simulation_building" | "simulation_built"
  /** The job ended with no simulation built and none coming (outreach audit D7, 2026-11-27). */
  | "no_simulation"
  /** The job's simulation is built when a company asks for one, and none has yet (owner, 2026-11-28). */
  | "simulation_on_request";
/** The card's label for where the job's simulation stands, true in each state; no label when the state is unknown. */
export const libraryStageLabels: Readonly<Record<LibraryJobStage, string>> = {
  no_video: "No video yet", video_received: "Simulation not started yet", simulation_building: "Simulation being built",
  simulation_built: "Simulation built", no_simulation: "No simulation", simulation_on_request: SIMULATION_ON_REQUEST_STAGE_LABEL,
};

const generatedJobTitles: ReadonlyMap<string, string> = new Map([
  ["Carton palletizing opportunity", "Palletize cartons"],
  ["Pallet handling opportunity", "Handle pallets"],
  ["Palletizing opportunity", "Palletize items"],
  ["Depalletizing opportunity", "Unload pallets"],
  ["Case packing opportunity", "Pack products into cases"],
  ["Machine tending opportunity", "Load or unload a machine"],
  ["Dish handling opportunity", "Handle dishes"],
  ["Packing opportunity", "Pack items"],
  ["Inspection opportunity", "Inspect items"],
  ["Material handling opportunity", "Move materials"],
  ["Cleaning opportunity", "Clean surfaces"],
  ["Unloading opportunity", "Unload items"],
  ["Transport opportunity", "Move things between places"],
  ["Job opportunity", "Automation job"],
]);

export function jobTitleForDisplay(title: string): string {
  return generatedJobTitles.get(title) ?? title;
}

const opportunityCategories = {
  other: ["Job opportunity", "Other", ""],
  dishes: ["Dish handling opportunity", "Dish handling", "Dishes"],
  palletizing: ["Palletizing opportunity", "Palletizing", ""],
  depalletizing: ["Depalletizing opportunity", "Depalletizing", ""],
  cartonPalletizing: ["Carton palletizing opportunity", "Palletizing", "Cartons"],
  palletHandling: ["Pallet handling opportunity", "Pallet handling", ""],
  casePacking: ["Case packing opportunity", "Case packing", ""],
  packaging: ["Packing opportunity", "Packaging", ""],
  machineTending: ["Machine tending opportunity", "Machine tending", ""],
  inspection: ["Inspection opportunity", "Quality inspection", ""],
  materialHandling: ["Material handling opportunity", "Material handling", ""],
  cleaning: ["Cleaning opportunity", "Cleaning", ""],
  unloading: ["Unloading opportunity", "Unloading", ""],
  transport: ["Transport opportunity", "Transport", ""],
} as const;

type OpportunityCategory = typeof opportunityCategories[keyof typeof opportunityCategories];

/**
 * The fixed category a category's title names ("Move materials": "Material handling"), or null for any other words: so a
 * public live job's row, which carries only that title, gets its picture by the cards' own rule (`jobIllustrationKind`).
 */
export function taskFamilyOfCategoryTitle(display: string): string | null {
  for (const [title, taskFamily] of Object.values(opportunityCategories)) if (taskFamily && jobTitleForDisplay(title) === display) return taskFamily;
  return null;
}

function categoryDraft([title, taskFamily, objects]: OpportunityCategory): TaskListingDetails {
  return { title, taskFamily, objects, siteType: "", region: "", cycleTarget: "", pilotTiming: "", pilotBudget: "", pilotPriceStatus: "target_budget", pilotConditions: "", ongoingTarget: "", opportunity: "open" };
}

/** Rebuild safe details for newly created and older stored listings. */
export function storedAnonymizedOpportunityDraft(title: unknown): TaskListingDetails {
  return categoryDraft(Object.values(opportunityCategories).find(category => category[0] === title) ?? opportunityCategories.other);
}

/**
 * Words that take things off a pallet: "off the incoming pallet", "from each pallet", "out of the pallet", "unload the
 * pallets", "unstack pallets", "break down pallets". Only a few words may stand between, so "from the conveyor and
 * place them on the pallet" (palletizing) does not match.
 */
const PALLET_WORDS = String.raw`(?:(?:the|a|an|each|every|its|their|our|incoming|inbound|arriving|delivered|full|loaded|mixed|stacked|supplier|received|wooden|plastic)\s+){0,3}pallets?\b`;
const DEPALLETIZING_WORDS = new RegExp(String.raw`\b(?:off|out of|from)\s+${PALLET_WORDS}|\b(?:unload|unstack|destack|break(?:ing)? down)\w*\s+${PALLET_WORDS}`);

/**
 * Taking goods out of a vehicle: "unload the cartons from the back of the truck", "offload boxes from the delivery van",
 * "truck unloading" (stress test, 2026-11-27: with no category of its own, the reading's palletizing kind titled it
 * "Stack … on pallets"). Unloading a pallet, a machine or a dishwasher is matched before this, by its own words.
 */
const VEHICLE = String.raw`(?:trucks?|trailers?|lorr(?:y|ies)|vans?|(?:shipping )?containers?|vehicles?)`;
const UNLOADING_WORDS = new RegExp(String.raw`\b(?:un-?load|off-?load)\w*\b.{0,60}\b${VEHICLE}\b|\b(?:truck|trailer|lorry|container)[ -]?(?:un-?load|off-?load)\w*`);

/**
 * Work done to a surface: mopping, sweeping, vacuuming, scrubbing, wiping, cleaning, dusting, polishing, disinfecting
 * and washing (stress test, 2026-11-27: "Mop the hard floors … after each move-out." was filed as moving materials). A
 * cleanroom or a washing machine is a place or a machine, not this work, so neither counts.
 *
 * Such a word is the job's action where a clause leads with it ("Mop the floors", "…, then wipe the tables", "the robot
 * should sweep"), and then wins over any moving word; anywhere else ("Move clean towels to the shelves", "Pick clean
 * parts from the conveyor", a review of PR #1466) it describes the things moved, and counts only when nothing in the
 * sentence moves things ("Floor cleaning in the lobby").
 */
const CLEANING_WORDS = /\b(?:mop(?:s|ped|ping)?|sweep(?:s|ing)?|swept|vacuum(?:s|ed|ing)?|hoover(?:s|ed|ing)?|scrub(?:s|bed|bing)?|wip(?:e|es|ed|ing)|clean(?:s|ed|ing)?|dust(?:s|ed|ing)?|polish(?:es|ed|ing)?|disinfect\w*|saniti[sz]\w*|wash(?:es|ed|ing)?)\b/;
/**
 * "Clean" or "washed" before a thing that the same words fold, sort or carry off says how the thing is ("Fold clean
 * towels", "Clean linens are folded"), even at the head of a sentence; before a room or a surface it stays the work
 * ("Clean tables and stack the chairs").
 */
const HANDLED = /\b(?:fold\w*|stack\w*|sort\w*|tak(?:e|es|en|ing)|took|put(?:s|ting)?|load\w*|hang\w*|hung|iron\w*)\b/;
const SURFACE = String.raw`(?:floors?|rooms?|restrooms?|bathrooms?|toilets?|kitchens?|windows?|surfaces?|tables?|counters?|desks?|lobb(?:y|ies)|halls?|hallways?|corridors?|walls?|carpets?|glass|shelves|sinks?|machines?|equipment|offices?|areas?|aisles?)`;
const STATE_OF_A_THING = new RegExp(String.raw`\b(?:clean|cleaned|washed|laundered) `
  + String.raw`(?!(?:up|down|off|out|and|or|the|a|an|all|each|every|our|their|its|then|it|them|this|these|those|any|after|before|when|with|in|at|on|of|to|for|by)\b)`
  + String.raw`(?!(?:\w+ )?${SURFACE}\b(?! (?:linens?|cloths?)\b))(?=[a-z])`, "g");
const CLEANING_VERB = String.raw`(?:mop(?:ping)?|sweep(?:ing)?|vacuum(?:ing)?|hoover(?:ing)?|scrub(?:bing)?|wip(?:e|ing)|clean(?:ing)?|dust(?:ing)?|polish(?:ing)?|disinfect(?:ing)?|saniti[sz](?:e|ing)|wash(?:ing)?)`;
const CLEANING_ACTION = new RegExp(String.raw`(?:^\s*|[.;:!?,]\s*|\b(?:and|then|or|to|please|should|must|will|would|can|could)\s+)${CLEANING_VERB}\b`);
const NOT_CLEANING = /\bclean ?rooms?\b|\bwashing machines?\b/g;

/**
 * Loading and unloading a machine (stress test, 2026-11-29: "Load blanks into the press and take finished parts out" had no
 * kind): a CNC machine, a lathe, a press or press brake, a molding or milling machine, named as the place parts go into or
 * come out of, the thing loaded ("Load the CNC machine with blanks") or tended. "Press" the verb, and words that only start
 * like a machine ("pressure"), are not one.
 */
// A mill and a laser cutter are machines tended too (decision 13, owner 2026-11-29).
const MACHINE = String.raw`(?:cnc(?: (?:machines?|lathes?|mills?|routers?))?|lathes?|(?:punch |stamping |hydraulic )?press(?:es)?(?: brakes?)?|press brakes?|(?:injection )?mou?ld(?:ing)? machines?|milling machines?|mills?|laser(?:[ -]cutt(?:er|ing machine)s?|s)?)`;
const THE = String.raw`(?:(?:a|an|the|each|every|our) )?`;
const MACHINE_TENDING_WORDS = new RegExp([
  String.raw`\b(?:machine|cnc|press|lathe)[ -]tend(?:ing)?\b`,
  String.raw`\btend(?:s|ing)? ${THE}${MACHINE}\b`,
  String.raw`\b(?:un)?load\w*\b.{0,55}\b(?:into|from|out of|in) ${THE}${MACHINE}\b`,
  String.raw`\b(?:put|place|feed|insert)\w*\b.{0,55}\b(?:into|in) ${THE}${MACHINE}\b`,
  String.raw`\b(?:take|remove|pull)\w*\b.{0,55}\b(?:from|out of|off) ${THE}${MACHINE}\b`,
  String.raw`\b(?:un)?load(?:s|ed|ing)? ${THE}${MACHINE}\b`,
  // Running or operating one (decision 13): "Run the press", "Operate the laser cutter".
  String.raw`\b(?:run|runs|running|ran|operat(?:e|es|ed|ing))\b ${THE}${MACHINE}\b`,
].join("|"));

/**
 * Case packing by its words (A-12, stress test 2026-11-29: "Put 12 bottles into each case" had no kind): the case packing
 * name; packing, loading, putting, placing, inserting, dropping or setting things into cases, cartons or boxes, or into
 * each box; packing them in cases, cartons or boxes. A mailer or a bag is packaging, not a case.
 */
const CASE_PACKING_WORDS = new RegExp([
  String.raw`\bcase[ -]pack\w*\b`,
  String.raw`\b(?:pack|load|put|plac|insert|drop)\w*\b.{0,55}\binto (?:(?:\w+ ){0,2}(?:cases?|cartons?|boxes)|(?:each|every) (?:\w+ )?box)\b`,
  String.raw`\bset(?:s|ting)?\b.{0,55}\binto (?:\w+ ){0,2}(?:cases?|cartons?|boxes)\b`,
  String.raw`\bpack\w*\b.{0,55}\bin (?:\w+ ){0,2}(?:cases|cartons|boxes)\b`,
].join("|"));

/**
 * Inspection words beyond "inspect" (A-12): checking or looking over things ("Check each label is straight", "Spot-check
 * the fill level", "Look over each weld"). Checking in or out, a check weigher (a machine), and checking a room or another
 * part of a building (a walk round, not items checked as they arrive: "Check every room before the move-in."), are not.
 */
const CHECKED_PLACE = String.raw`(?:rooms?|units?|floors?|areas?|buildings?|halls?|hallways?|corridors?|doors?|windows?|apartments?|flats?|offices?|lobb(?:y|ies)|aisles?|sites?|premises|toilets?|bathrooms?|kitchens?)`;
const CHECKING_WORDS = new RegExp(String.raw`\b(?:check(?:s|ed|ing)?|look(?:s|ed|ing)? over)\b(?![ -](?:in|out|off|up|ins|outs|weigh\w*)\b)`
  + String.raw`(?!\s+(?:(?:the|a|an|each|every|all|our|its|their|any)\s+)?(?:\w+\s+)?${CHECKED_PLACE}\b)`);

/** A move-out or a move-in (a tenant leaving or arriving) is a noun, not moving things. */
const MOVING_WORDS = /\b(?:pick|place|transfer|move)\w*\b(?!-(?:ins?|outs?)\b)/;

/**
 * Moving things between places (C-5, A-11, E-4, stress test 2026-11-29: "Carry linen carts from the laundry to each floor
 * using the lift" was Other and "Move totes from receiving to the stockroom on the second floor." was moving materials, so
 * neither was asked where it goes or what is on the way). The transport kind, from a closed list of words:
 * - a carrying word: carry, deliver, bring, tow, haul, ferry, shuttle, fetch, transport ("carry on" and "carry out a task"
 *   are not one);
 * - a moving word (move, take, transfer, push, wheel, roll, drive, send, return, relocate) with another place: to or into
 *   another room, floor, building or area ("to the stockroom", "to each floor", "into the kitchen"), between two places of
 *   which one is such a place, or a route ("from room to room", "upstairs", "around the building").
 * A place is the end of its phrase ("to the storage rack" is a rack), a floor only with a word that makes it another one
 * ("to the floor" is the ground), and a cleanroom is a place moved into at a station. So moving one thing a short distance
 * at a station keeps its kind ("Move the boxes to the shelf.", "Move clean towels from the laundry to the shelves.").
 */
const CARRY_WORDS = /\b(?:carr(?:y|ies|ied|ying)(?! (?:on|out)\b(?! of\b))|deliver(?:s|ed|ing)?|bring(?:s|ing)?|brought|tow(?:s|ed|ing)?|haul(?:s|ed|ing)?|ferr(?:y|ies|ied|ying)|shuttl(?:e|es|ed|ing)|fetch(?:es|ed|ing)?|transport(?:s|ed|ing)?)\b/;
const MOVE_VERB = String.raw`\b(?:mov(?:e|es|ed|ing)|tak(?:e|es|en|ing)|took|transfer(?:s|red|ring)?|push(?:es|ed|ing)?|wheel(?:s|ed|ing)?|roll(?:s|ed|ing)?|driv(?:e|es|en|ing)|drove|send(?:s|ing)?|sent|return(?:s|ed|ing)?|relocat(?:e|es|ed|ing))\b(?!-(?:ins?|outs?)\b)`;
const ANOTHER = String.raw`(?:each|every|another|other|next|upper|lower|top|ground|first|second|third|fourth|fifth|sixth|\d+(?:st|nd|rd|th)?|all|different|both|several)`;
const PLACE = String.raw`(?:(?<!\bclean )(?:stock|store|mail|back|wash|bath|show)?rooms?|${ANOTHER} (?:\w+ )?(?:floors?|levels?|stor(?:e)?ys|storey|stories)|(?:floor|level) \d+|floors|areas?|buildings?|wards?|wings?|departments?|units?|halls?|hallways?|corridors?|kitchens?|laundr(?:y|ies)|lobb(?:y|ies)|receptions?|offices?|warehouses?|storage|docks?|yards?|sites?|campus(?:es)?|zones?|suites?|apartments?|flats?|labs?|laborator(?:y|ies)|pharmac(?:y|ies)|clinics?|theat(?:re|er)s?|cafeterias?|canteens?|restaurants?|receiving|shipping|dispatch)`;
/** The end of a place's phrase: the sentence goes on with a joining word, a number or nothing. */
const PLACE_END = String.raw`(?=\s*(?:$|[.,;:!?)]|(?:on|in|at|of|and|or|then|to|from|for|by|with|using|via|every|each|before|after|when|while|so|until|through|across|along|near|next|where|which|that|twice|once|daily|\d+)\b))`;
const DETERMINER = String.raw`(?:(?:the|a|an|each|every|another|other|our|their|its|all|both|different|any) )?`;
const PHRASE_WORDS = String.raw`(?:(?!(?:in|on|at|of|by|near|beside|behind|under|above|inside|from|with|and|or)\b)[\w'-]+ ){0,3}?`;
const PLACE_PHRASE = String.raw`${DETERMINER}${PHRASE_WORDS}\b${PLACE}\b${PLACE_END}`;
const ELSEWHERE = new RegExp([
  String.raw`\b(?:to|into|towards?) ${PLACE_PHRASE}`,
  String.raw`\bbetween ${PLACE_PHRASE}`,
  String.raw`\bbetween\b[^.;]{0,60}?\band ${PLACE_PHRASE}`,
  String.raw`\b(?:upstairs|downstairs)\b`,
  String.raw`\b(?:room|floor|door|ward|bed|unit|building|desk) to (?:room|floor|door|ward|bed|unit|building|desk)\b`,
  String.raw`\b(?:around|across|through(?:out)?) ${DETERMINER}(?:\w+ )?(?:building|site|campus|warehouse|hospital|hotel|facility|plant|factory|office|ward)s?\b`,
].join("|"));
const MOVES_ELSEWHERE = new RegExp(MOVE_VERB);

/**
 * "Packed" or "packaged" saying what the item is ("each packed carton", "the packed boxes", "12 packed cases",
 * "pre-packed trays"), not the work (J-26, stress test 2026-11-29: "Move each packed carton from the end of the table onto
 * the cart." was filed as packaging). Only after a word that names or counts the item; "it is packed" stays packing.
 */
const PACKED_ITEM = /\b(?:(?:the|a|an|each|every|all|any|our|its|their|these|those|this|that|some|full|fully|freshly|newly|already|\d+)\s+(?:pre-?)?|pre-?)pack(?:ed|aged)\b/g;

/**
 * A packing table, station, line, hall, area or bench is a place, not packing (decision 13, owner 2026-11-29: "Move boxes
 * from the packing table to the shelf" was filed as packaging). Taken out before the packing words are read.
 */
const PACKING_PLACE = /\bpack(?:ing|aging)[ -](?:tables?|stations?|lines?|halls?|areas?|benche?s?)\b/g;

/** Use the site's description to select a fixed category. No description text crosses into the listing. */
export function anonymizedOpportunityDraft(description: string): TaskListingDetails {
  // One line, whatever the site typed: the start form's box takes a newline, and the patterns below read across words
  // with "." (stress test, 2026-11-29: "…from the conveyor⏎onto the pallet" was read as pallet handling).
  const text = description.toLowerCase().replace(/\s+/g, " ");
  const categories = opportunityCategories;
  if (MACHINE_TENDING_WORDS.test(text)) return categoryDraft(categories.machineTending);
  // Depalletizing by its words, not only by its name (stress test, 2026-11-24: "Take each carton off the incoming
  // pallet" was read as pallet handling): taking things off or out of a pallet, or unloading or unstacking pallets.
  if (/\bde-?palleti[sz]\w*\b/.test(text) || DEPALLETIZING_WORDS.test(text)) return categoryDraft(categories.depalletizing);
  // Building a pallet: stacking things on one, or putting, placing, lifting, loading or moving things onto one (stress test,
  // 2026-11-29: "Put each 25 kg bag of flour onto the pallet" was pallet handling). Pallets moved as the load are not.
  // Putting, placing, lifting, loading or setting things on a pallet too (decision 13, owner 2026-11-29), not on a pallet
  // rack (a shelf), a pallet jack or truck (a tool), or with the pallet itself as the load.
  if (/\bpalleti[sz]\w*\b|\bstack\w*\b.{0,70}\b(?:on|onto) (?:\w+ ){0,3}pallets?\b|\b(?:put|plac|lift|load|set|mov|transfer)\w*\b(?:(?!\bpallets?\b).){0,70}\bonto (?:\w+ ){0,3}pallets?\b/.test(text)
    || /\b(?:put|plac|lift|load|set)\w*\b(?:(?!\bpallets?\b).){0,70}\bon (?:\w+ ){0,3}pallets?\b(?![ -]?(?:racks?|racking|jacks?|trucks?|wrap\w*))/.test(text)) {
    return categoryDraft(/\b(?:cartons?|box(?:es)?)\b/.test(text) ? categories.cartonPalletizing : categories.palletizing);
  }
  if (UNLOADING_WORDS.test(text) && !/\b(?:dish(?:es)?|dishwashers?)\b/.test(text)) return categoryDraft(categories.unloading);
  // Packing words, without those that only say what the item is (`PACKED_ITEM`) or name a place (`PACKING_PLACE`).
  const packingText = text.replace(PACKED_ITEM, " ").replace(PACKING_PLACE, " ");
  if (CASE_PACKING_WORDS.test(packingText)) return categoryDraft(categories.casePacking);
  if (/\binspect\w*\b|\bquality (?:check|control)\b/.test(text)) return categoryDraft(categories.inspection);
  if (/\b(?:dish(?:es)?|dishwashers?)\b/.test(text)) return categoryDraft(categories.dishes);
  const workText = text.replace(NOT_CLEANING, " ");
  const cleaningText = HANDLED.test(text) ? workText.replace(STATE_OF_A_THING, "") : workText;
  const moving = MOVING_WORDS.test(text);
  // A clause led by a cleaning word is the job's action, so it wins over a pallet or a packing word that only names the
  // room or the things (stress test, 2026-11-29: "Mop the hard floors in the packing hall…" was filed as packaging).
  if (CLEANING_ACTION.test(cleaningText)) return categoryDraft(categories.cleaning);
  // Checking things, after a cleaning action: "Mop the floors and check for spills" is the mopping.
  if (CHECKING_WORDS.test(text)) return categoryDraft(categories.inspection);
  if (/\bpallets?\b/.test(text)) return categoryDraft(categories.palletHandling);
  // Carrying things between places, before packing: "Deliver packages to each floor" is delivering them.
  if (CARRY_WORDS.test(text) || (MOVES_ELSEWHERE.test(text) && ELSEWHERE.test(text))) return categoryDraft(categories.transport);
  if (/\bpack(?:s|ing|ed|ag\w*)?\b/.test(packingText)) return categoryDraft(categories.packaging);
  if (!moving && CLEANING_WORDS.test(cleaningText)) return categoryDraft(categories.cleaning);
  if (moving) return categoryDraft(categories.materialHandling);
  return categoryDraft(categories.other);
}

/**
 * The company's page for one job (package E, E3), for a signed-in approved company only. Never the site's name, typed
 * address, email, phone or submitter name: only the site's own sentence for the job, its quick answers, the country,
 * and the job packet's parts a company decides on, each when it exists. Not the first look: it stays on the site's own
 * pages (owner, 2026-11-25).
 */
export interface CompanyJobPage {
  schemaVersion: "company_job_page.v1";
  id: string;
  /** The category title ("Material handling opportunity"). */
  title: string;
  /** The title built from the job's facts ("Scrape and scoop cake batter", `jobHeadline`); the category title until a
   * video reading names the job. */
  headline: string;
  /** How often and how long, when the site said ("60 to 300 times an hour", "Two shifts"). */
  headlineFacts: string[];
  taskFamily: string;
  publishedAtIso: string;
  /** The site's own sentence for the job, without its name, address, contact details or any other name
   * (`removeIdentifyingDetails`, the model pass, which judges a name the record does not hold, then the first again). Empty until the model pass has
   * succeeded for it (`server/utils/freeTextScreening.ts`). */
  sentence: string;
  /**
   * The job's summary line (`client/src/lib/jobSummaryLine.ts`): four phrases picked from `sentence` and kept by the code
   * check, labelled as Fullshift's and shown above it, never in its place. Absent when there is none.
   */
  summaryLine?: import("../lib/jobSummaryLine").JobSummaryFields;
  /** The site's stated success criteria with identifying details removed. */
  successRule?: string;
  /** The site gave a success rule that cannot be shown yet (names and contact details are being taken out of it). */
  successRulePending?: true;
  /** The site's quick answers in words, one line each (`jobFactsInWords`). */
  jobFacts: string[];
  /** The same answers as fixed fields, "Not stated" where the site skipped one (`fitSummary`). */
  fitSummary: import("../lib/companyJobPage").FitSummaryRow[];
  /** The country only, or null when the site gave none we can read. */
  country: string | null;
  /**
   * The sound-free company clip behind a short ticket, "The video is being prepared.", or `none`: the site sent the job
   * with its description only, so there is no video yet. `not_prepared` (owner, 2026-12-02): the site's video is saved
   * and its copy will not come (`companyVideoNotPrepared`): "The site's video could not be prepared."
   */
  video: { state: "ready"; url: string; width: number; height: number; durationSeconds: number | null } | { state: "preparing" }
    | { state: "none" } | { state: "not_prepared" };
  /**
   * A described job (owner, 2026-11-29): listed with no video yet. The page shows the site's words, answers, kind and
   * place only, and offers "Ask for a video" (`videoAsk`); no simulation is offered until a video exists.
   */
  described?: true;
  /**
   * An older job listed as its anonymized job card only (owner, 2026-12-02; `server/utils/olderJobCard.ts`): the page
   * shows its description, its kind and the country, and says it is a job card without a video (`JOB_CARD_ONLY_LINE`).
   * No "Ask for a video", no simulation, no answers. Always with `described`.
   */
  card?: true;
  /** This company's "Ask for a video" on a described job: when it asked, or null when it has not. */
  videoAsk?: { askedAtIso: string | null };
  /** The job's thumbnail (`server/utils/jobThumbnail.ts`), shown before the video plays; null until made. */
  thumbnailUrl?: string | null;
  /** What the thumbnail is: a render of the job's simulation, or a frame of its video. */
  thumbnailSource?: "simulation_render" | "company_clip_frame" | null;
  /** The line drawing the job's brief chose for its picture (as on its card), when it kept one. */
  drawing?: JobDrawingKind;
  /**
   * "Download the simulation" (E9): the job's simulation package behind a short ticket, or "not finished yet".
   * `sizeBytes` is the stored package's size, said on the button in whole megabytes; `fileName` the name it is saved
   * under, by the package's version (`companySimulationFileName`). `objectIncluded: false` when the Pipeline says the
   * package is the site's room with no object of the job's as a separate part; `successRuleIncluded: false` when it has no
   * `success_rule.json` (owner, 2026-12-02: what a package that stopped short is missing, said plainly).
   */
  simulationDownload: { state: "ready"; url: string; sizeBytes: number; fileName: string; objectIncluded?: false; successRuleIncluded?: false;
    /** A package built with SpAItial Proxima-1 (`website_company_simulation.v2`) and the Pipeline's `flags` for it. */
    version2?: { flags: string[] } }
    | { state: "not_finished" };
  /**
   * The simulation of the site in a viewer, behind a short ticket, or "not finished yet": the splat viewer's page
   * (`viewerUrl`, a version 1 package), or the job's `scene.glb` (`glbUrl`, a version 2 package that names one), which the
   * job page draws itself.
   */
  simulation: { state: "ready"; viewerUrl: string } | { state: "ready"; glbUrl: string } | { state: "not_finished" };
  /**
   * What the video shows of the job's object, and how sure each figure is (the Pipeline's packet facts, preparation
   * status v9), each line shown only when neither the deterministic passes nor the model pass over free text find
   * anything to take out of it (a line either pass would change is left out); null until the Pipeline has them.
   * Fullshift's estimate of something the site answered on its job page is left out: the site's answer is in `jobFacts`.
   */
  packetFacts: { object: string[]; measured: string[]; estimated: string[] } | null;
  /** The Pipeline has packet facts and the model pass over them has not succeeded yet: none is shown until it has. */
  packetFactsPending?: true;
  /** Where the simulation stands while neither the viewer nor the download is ready; null once one is. */
  simulationStatus: string | null;
  /**
   * A job whose simulation is built only when a company asks (owner, 2026-11-28): `can_ask` offers "Ask for a
   * simulation"; `asked` says when it was first asked. Absent on every other job, and once the simulation is built or ended.
   */
  simulationRequest?: import("../lib/simulationRequest").CompanySimulationRequest;
  /** What a first site visit must still confirm for this kind of job (`visitMustConfirm`). */
  visitMustConfirm: string[];
  /** About the site, with nothing that identifies it (`aboutTheSite`). */
  aboutSite: string[];
  /** This company's own answer on this job, if any. */
  myAnswer: { state: "interested" | "declined" | "needs_something" | "tested_can_do" | "tested_cannot_yet"; inputs: string; updatedAtIso: string;
    statementVersion: string | null; details?: import("../lib/companyResponses").CompanyReplyDetails;
    /** The site opened its job page and saw this application, first on this day (`server/utils/siteSawApplication.ts`). */
    siteSeenAtIso?: string } | null;
  /** The site's reply to this company's question; `answer` is null while names and contact details are being taken out
   * of it (`server/utils/freeTextScreening.ts`). */
  clarification?: { question: string; answer: string | null;
    /** The reply is not shown because the job reached its limit on preparing words (`server/utils/freeTextScreening.ts`). */
    limitReached?: true };
  /** This company's question while the site has not replied: when it asked, the reply date, and whether we reminded. */
  pendingQuestion?: { askedAtIso: string; replyByIso: string; reminded: boolean };
  /** The line under the form, and the version recorded with an answer. */
  responseStatement: { version: string; text: string };
  /**
   * This company's introduction on this job (owner-approved, C-2, 2026-11-30): when the site's press made it, when the
   * company's introduction email went (null until it has) and how it was made. Never anything of the site: its details go
   * to the company by email only. Absent with no introduction, or one cancelled before its email went.
   */
  introduction?: { requestedAtIso: string; emailedAtIso: string | null; path: import("../lib/siteIntroductions").IntroductionPath };
  /** The site asked for this company's pilot (owner, 2026-11-28): the company's own terms as of the request; nothing of the site. */
  pilotRequest?: import("../lib/pilotOffers").CompanyPilotRequest;
  /** Once the introduction from that request is made: the site's sentence and rule as this page shows them, and the terms. */
  pilotSheet?: import("../lib/pilotOffers").PilotSheet;
  /** This company's own published offer fits this job on paper, and nothing has passed between them on it yet: its terms. */
  pilotOfferFit?: { terms: import("../lib/pilotOffers").PilotOfferTerms };
  /** After the two met (owner, 2026-12-08): the final terms on record, the company's own fleet, and the marks made so far. */
  finalTerms?: import("../lib/finalTerms").CompanyFinalTerms;
  /** After the two met (owner, 2026-12-08): the site visit, if any, with the site's rules once it is confirmed. */
  siteVisit?: import("../lib/siteVisit").CompanySiteVisitData;
  /** How many deployments the same proven poster has agreed through Blueprint, never with whom; absent for none. */
  siteAgreed?: number;
  /** The site's other listed jobs, as counts and small cards (`server/utils/sitePoster.ts`); absent when it has none. */
  moreFromSite?: MoreFromSite;
  /** The "Validated" line's facts, as on the job's Find jobs card (`client/src/lib/jobValidated.ts`). */
  validated?: import("../lib/jobValidated").ValidatedFacts;
}

/** A live job as anyone reads it on /jobs (`server/utils/taskBrowse.ts`, `listPublicLiveJobs`). */
export interface PublicLiveJob {
  /**
   * The job's public reference (never its id): the row opens `/jobs/<ref>`, which an approved company reads as the job and
   * anyone else is asked to apply for. Absent when the server has no signing secret.
   */
  ref?: string;
  /** The kind of job, from Fullshift's fixed categories ("Palletize cartons", "Pick and place job"); never the site's words. */
  kind: string;
  /** The fixed kind the label and the row's picture follow (the video reading's, else the category's). */
  kindKey: "pick_and_place" | "palletizing" | "machine_tending" | "transport" | "other";
  /** The country only, or null. */
  country: string | null;
  /** The day the job was shared, YYYY-MM-DD. */
  postedOn: string;
  /** An approved company can download the job's simulation now. */
  simulationReady: boolean;
}
