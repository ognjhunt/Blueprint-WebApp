// The pages call this a deployment offer (owner, 2026-11-28); the code keeps its first name, "pilot offer".
/**
 * Pilot offers (owner, 2026-11-28). An approved deployment company publishes up to three standing pilot offers, one per kind
 * of job (owner, 2026-11-30; `server/utils/companyOffers.ts`), each matched on its own. Each holds the kinds of job
 * it takes, a few limits in the site's own answer codes, and its pilot's terms. When a site's job fits the offer on paper
 * (`pilotOfferFit.ts`), the site's job page shows the company's name, its website and these terms, the same that an
 * applicant row shows. The site can ask for the pilot with one press; the company confirms on the job's page, which is
 * an ordinary Apply under the company's response line, and the introduction is then made the way Accept makes it.
 *
 * Closed choices and numbers only, so nothing here needs screening for names. Every key avoids the words the payload
 * price guard reads (`scripts/qa/price-statements.ts`): `sitePays`, `low`, `high`, `afterPilot`. A company's figure is
 * its own, shown as "not a quote"; Fullshift states no price of its own anywhere.
 */
import {
  CHARGE_MODEL_LABELS, CHARGE_MODELS, COMPANY_START_LABELS, COMPANY_START_WINDOWS, isApplicationEstimate, isEstimateAmount,
  usdInWords, usdRangeInWords, type ChargeModel, type CompanyStartWindow,
} from "./companyResponses";
import { JOB_FACT_CHOICES } from "./jobFacts";
import { sanitizeDeploymentsAgreed } from "./finalTerms";
import { sanitizeStandsBehind, type StandsBehind } from "./standsBehind";
import { ROBOT_KIND_LABELS, isRobotKind, type RobotKind } from "./robotKinds";

/**
 * The statement a company agrees to when it publishes its offer: a recorded statement, pinned word for word in
 * `client/tests/recordedStatements.guard.test.ts`. Drafted for the owner's review (2026-11-28). Changing a word means a
 * new version.
 */
export const PILOT_OFFER_STATEMENT_VERSION = "deployment-offer-2026-11-28.1";
export const PILOT_OFFER_STATEMENT = "When a site's job fits this offer on paper, we show the site your company's name, your "
  + "website and its icon, and these terms. If the site asks for this offer and you confirm, or you send it and the site "
  + "accepts, we give the site your contact details, and give you theirs. If you choose to be introduced as soon as a site "
  + "asks, we do that without asking you again. These terms are your own, given before a site visit. They are not a quote, "
  + "and Blueprint does not check or guarantee them.";
/**
 * The second version (spec 10, 2026-11-28; approved by the owner on 2026-11-29): the company is also listed on Fullshift for
 * anyone to see, with the robots it uses and the past work it enters (`companyProfiles.ts`). Its terms stay for a site
 * whose job fits. The offer form shows and records this one from now on; an offer under `.1` keeps what `.1` says and
 * nothing more (no listing, no robots, no past work) until its company saves again under this one.
 */
export const PILOT_OFFER_STATEMENT_2_VERSION = "deployment-offer-2026-11-28.2";
export const PILOT_OFFER_STATEMENT_2 = "We list your company on Blueprint for anyone to see: your name, your website and its "
  + "icon, the jobs you take, where you work, the robots you use and the past work you enter. Your terms are shown only to "
  + "a site whose job fits this offer on paper. If the site asks for this offer and you confirm, or you send it and the "
  + "site accepts, we give the site your contact details, and give you theirs. If you choose to be introduced as soon as "
  + "a site asks, we do that without asking you again. Your terms and past work are your own, given before a site visit. "
  + "They are not a quote, and Blueprint does not check or guarantee them.";
/**
 * The third version (owner, 2026-12-01: pages say "meet", never "introduction"): `.2` word for word but for its
 * switch sentence, "If you choose to agree to meet as soon as a site asks", which promises what `.2`'s "to be introduced"
 * promised. It lists the company as `.2` does. `.2` stays as the record of what the companies that published under it
 * agreed to, and keeps listing them.
 */
export const PILOT_OFFER_STATEMENT_3_VERSION = "deployment-offer-2026-12-01.3";
export const PILOT_OFFER_STATEMENT_3 = "We list your company on Blueprint for anyone to see: your name, your website and its "
  + "icon, the jobs you take, where you work, the robots you use and the past work you enter. Your terms are shown only to "
  + "a site whose job fits this offer on paper. If the site asks for this offer and you confirm, or you send it and the "
  + "site accepts, we give the site your contact details, and give you theirs. If you choose to agree to meet as soon as "
  + "a site asks, we do that without asking you again. Your terms and past work are your own, given before a site visit. "
  + "They are not a quote, and Blueprint does not check or guarantee them.";
/**
 * The fourth version (owner, 2026-12-01, "i approve": the statement, shorter). The owner's words, with what the company
 * page shows named after its first sentence, as `.3` names it (the name, the website and its icon, the jobs, the places,
 * the robots and the past work), so it lists the company as `.3` does and says what is public. `.3` stays as the record
 * of what the companies that published under it agreed to, and keeps listing them.
 */
export const PILOT_OFFER_STATEMENT_4_VERSION = "deployment-offer-2026-12-01.4";
export const PILOT_OFFER_STATEMENT_4 = "Anyone can see your company page: your name, website and its icon, the jobs you take, "
  + "where you work, your robots and past work. Sites whose job fits see this offer's terms. When you and a site both agree "
  + "to meet, you each get the other's contact details; with 'Agree to meet as soon as a site asks' on, the site's request "
  + "is enough. Your terms are your own, not a quote; Blueprint does not check them.";
/**
 * The fifth version (owner, 2026-12-15, "yes, update the deployment offer statements to Fullshift too"): the
 * statement still carried the old name after the rename to Fullshift. `.5` is `.4` word for word but for the name. It
 * lists the company and names its icon as `.4` does. `.4` stays as the record of what the companies that published
 * under it agreed to, and keeps listing them.
 */
export const PILOT_OFFER_STATEMENT_5_VERSION = "deployment-offer-2026-12-15.5";
export const PILOT_OFFER_STATEMENT_5 = "Anyone can see your company page: your name, website and its icon, the jobs you take, "
  + "where you work, your robots and past work. Sites whose job fits see this offer's terms. When you and a site both agree "
  + "to meet, you each get the other's contact details; with 'Agree to meet as soon as a site asks' on, the site's request "
  + "is enough. Your terms are your own, not a quote; Fullshift does not check them.";
/**
 * The sixth version (owner, 2026-12-16, "new one"): `.5` word for word but for its second sentence. "Sites whose job fits
 * see this offer's terms." becomes "Anyone who describes a job of a kind you take sees this offer's terms, before or after
 * they post it.", so a person who has described a job but not posted it sees the company's terms on the post page and the
 * company list (`pilotOfferStatementShowsBeforePosting`, read from these words). It lists the company and names its icon
 * as `.5` does. `.1` to `.5` stay as the record of what the companies that published under them agreed to: an offer
 * published under one of them is not shown before posting until its company publishes again under this one. The Terms
 * say the same from 2026-12-16.1 (`RATES_BEFORE_POSTING_TERMS_VERSION`).
 */
export const PILOT_OFFER_STATEMENT_6_VERSION = "deployment-offer-2026-12-16.6";
export const PILOT_OFFER_STATEMENT_6 = "Anyone can see your company page: your name, website and its icon, the jobs you take, "
  + "where you work, your robots and past work. Anyone who describes a job of a kind you take sees this offer's terms, "
  + "before or after they post it. When you and a site both agree to meet, you each get the other's contact details; with "
  + "'Agree to meet as soon as a site asks' on, the site's request is enough. Your terms are your own, not a quote; "
  + "Fullshift does not check them.";
/** The version the offer form shows and records now. */
export const PILOT_OFFER_CURRENT_STATEMENT_VERSION = PILOT_OFFER_STATEMENT_6_VERSION;
export const PILOT_OFFER_CURRENT_STATEMENT = PILOT_OFFER_STATEMENT_6;
/**
 * Every version an offer may be published under: the versions in force (owner, 2026-12-02: a press agrees to the words
 * shown). Publish under any of them does what its own words say and no more: an offer under `.1` is not listed and keeps
 * no robots or past work (`pilotOfferStatementLists`), and the icon is shown only under a version that names it
 * (`pilotOfferStatementNamesIcon`). So a form opened under an earlier one still publishes, recorded under the version
 * pressed. A change of words adds its version here.
 */
export const PILOT_OFFER_STATEMENT_VERSIONS_IN_FORCE = [PILOT_OFFER_STATEMENT_VERSION, PILOT_OFFER_STATEMENT_2_VERSION,
  PILOT_OFFER_STATEMENT_3_VERSION, PILOT_OFFER_STATEMENT_4_VERSION, PILOT_OFFER_STATEMENT_5_VERSION, PILOT_OFFER_STATEMENT_6_VERSION] as const;
export const PILOT_OFFER_STATEMENT_VERSIONS: readonly string[] = PILOT_OFFER_STATEMENT_VERSIONS_IN_FORCE;
/** The words of each version in `PILOT_OFFER_STATEMENT_VERSIONS`, as recorded. */
export const PILOT_OFFER_STATEMENT_TEXTS: Readonly<Record<string, string>> = { [PILOT_OFFER_STATEMENT_VERSION]: PILOT_OFFER_STATEMENT,
  [PILOT_OFFER_STATEMENT_2_VERSION]: PILOT_OFFER_STATEMENT_2, [PILOT_OFFER_STATEMENT_3_VERSION]: PILOT_OFFER_STATEMENT_3,
  [PILOT_OFFER_STATEMENT_4_VERSION]: PILOT_OFFER_STATEMENT_4, [PILOT_OFFER_STATEMENT_5_VERSION]: PILOT_OFFER_STATEMENT_5,
  [PILOT_OFFER_STATEMENT_6_VERSION]: PILOT_OFFER_STATEMENT_6 };
/**
 * The words by which a version tells the company it is listed for anyone to see (`opens`, its first words) with its robots
 * and past work (`names`): `.2` and `.3` in theirs, `.4` to `.6` in theirs.
 */
const LISTING_WORDS: ReadonlyArray<{ opens: string; names: string }> = [
  { opens: "We list your company on Blueprint for anyone to see", names: "the robots you use and the past work you enter" },
  { opens: "Anyone can see your company page:", names: "your robots and past work" },
];
/**
 * Whether an offer published under this version told the company it is listed for anyone to see, with its robots and
 * past work: only then are they stored, shown or listed. Read from the version's own words, not its name.
 */
export function pilotOfferStatementLists(version: unknown): boolean {
  if (typeof version !== "string" || !PILOT_OFFER_STATEMENT_VERSIONS.includes(version)) return false;
  const text = PILOT_OFFER_STATEMENT_TEXTS[version] ?? "";
  return LISTING_WORDS.some(words => text.startsWith(words.opens) && text.includes(words.names));
}
/**
 * Whether an offer published under this statement may show its terms to a person who has described a job of its kind but
 * not posted it yet (the post page and the company list, 2026-12-16). `.1` to `.5` say a site whose job fits sees the
 * terms (`.2`/`.3`: 'only to a site whose job fits this offer on paper'), so they do not qualify; `.6` says "Anyone who
 * describes a job of a kind you take sees this offer's terms, before or after they post it." (owner, 2026-12-16: "new
 * one"), so it does. Read from the version's own words, not its name.
 */
export function pilotOfferStatementShowsBeforePosting(version: unknown): boolean {
  if (typeof version !== "string" || !PILOT_OFFER_STATEMENT_VERSIONS.includes(version)) return false;
  return /\bdescribes? a job\b/i.test(PILOT_OFFER_STATEMENT_TEXTS[version] ?? "");
}
/**
 * Whether an offer published under this version told the company that a site sees its website's icon: only then is the
 * icon fetched, stored or shown (`server/utils/companyMark.ts`). Read from the version's own words, not its name: "your
 * website and its icon" (`.1` to `.3`), "website and its icon" (`.4` to `.6`).
 */
export function pilotOfferStatementNamesIcon(version: unknown): boolean {
  return typeof version === "string" && PILOT_OFFER_STATEMENT_VERSIONS.includes(version)
    && (PILOT_OFFER_STATEMENT_TEXTS[version] ?? "").includes("website and its icon");
}

/**
 * Kinds of job AI robots are put to work on for pay (owner, 2026-12-06; `docs/reference/ai-robot-deployment-companies.md`)
 * that the video reading has no kind of its own for. The job's brief reads them from a described job's description
 * (`descriptionKind` in `client/src/lib/jobBrief.ts`); an offer can name them.
 */
export const DESCRIPTION_OFFER_JOB_TYPES = ["laundry_folding", "sorting", "packing_kitting", "food_portioning"] as const;
export type DescriptionOfferJobType = (typeof DESCRIPTION_OFFER_JOB_TYPES)[number];
export const isDescriptionOfferJobType = (value: unknown): value is DescriptionOfferJobType =>
  (DESCRIPTION_OFFER_JOB_TYPES as readonly unknown[]).includes(value);

/**
 * The kinds of job an offer takes: the video reading's kinds, with unloading and cleaning named on their own, and the
 * four read from a description (`DESCRIPTION_OFFER_JOB_TYPES`). "Other" stays last.
 */
export const PILOT_OFFER_JOB_TYPES = ["pick_and_place", "palletizing", "machine_tending", "transport", "unloading", "cleaning",
  ...DESCRIPTION_OFFER_JOB_TYPES, "other"] as const;
export type OfferJobType = (typeof PILOT_OFFER_JOB_TYPES)[number];
export const PILOT_OFFER_JOB_TYPE_LABELS: Readonly<Record<OfferJobType, string>> = {
  pick_and_place: "Pick and place", palletizing: "Palletizing", machine_tending: "Machine tending",
  transport: "Moving things between places", unloading: "Unloading", cleaning: "Cleaning",
  laundry_folding: "Folding laundry and linens", sorting: "Sorting", packing_kitting: "Packing and kitting",
  food_portioning: "Food portioning", other: "Other hands-on jobs",
};

/** What a site may be asked to provide for a pilot. */
export const SITE_PROVIDES = ["floor_space", "power", "wifi", "a_person", "storage", "sample_items", "loading_access"] as const;
export type SiteProvides = (typeof SITE_PROVIDES)[number];
export const SITE_PROVIDES_LABELS: Readonly<Record<SiteProvides, string>> = {
  floor_space: "Floor space", power: "Power", wifi: "Wi-Fi", a_person: "A person to help", storage: "Storage space",
  sample_items: "Sample items", loading_access: "Access for loading and unloading",
};

/** The largest item an offer takes, as the site's own size answer codes (no figure Fullshift made up). */
export const PILOT_SIZE_LIMITS = ["under_30cm", "30_60cm", "over_60cm"] as const;
export type PilotSizeLimit = (typeof PILOT_SIZE_LIMITS)[number];
export const PILOT_SIZE_LIMIT_LABELS: Readonly<Record<PilotSizeLimit, string>> = {
  under_30cm: "under 30 cm (1 ft) on the longest side", "30_60cm": "up to 60 cm (2 ft) on the longest side",
  over_60cm: "of any size, over 60 cm (2 ft) too",
};

/** The shortest working day an offer takes, as the site's own hours answer codes. */
export const PILOT_HOURS_LIMITS = ["one_shift", "two_shifts", "around_the_clock"] as const;
export type PilotHoursLimit = (typeof PILOT_HOURS_LIMITS)[number];
export const PILOT_HOURS_LIMIT_LABELS: Readonly<Record<PilotHoursLimit, string>> = {
  one_shift: "at least one shift a day", two_shifts: "at least two shifts a day", around_the_clock: "around the clock",
};

/**
 * The smallest job an offer takes (owner-approved, 2026-11-30), as the site's own rate answer codes ("How many times an
 * hour is the job done?"): at least 60 times an hour, or more than 300. Read with the shortest working day
 * (`PILOT_HOURS_LIMITS`) under "Smallest job you take".
 */
export const PILOT_RATE_LIMITS = ["60_300", "over_300"] as const;
export type PilotRateLimit = (typeof PILOT_RATE_LIMITS)[number];
export const PILOT_RATE_LIMIT_LABELS: Readonly<Record<PilotRateLimit, string>> = {
  "60_300": "at least 60 times an hour", over_300: "more than 300 times an hour",
};

/** US states and DC, by their two-letter code (the same list as `server/utils/typedPlaceState.ts`). */
export const US_STATE_NAMES: Readonly<Record<string, string>> = {
  AL: "Alabama", AK: "Alaska", AZ: "Arizona", AR: "Arkansas", CA: "California", CO: "Colorado", CT: "Connecticut",
  DE: "Delaware", DC: "District of Columbia", FL: "Florida", GA: "Georgia", HI: "Hawaii", ID: "Idaho", IL: "Illinois",
  IN: "Indiana", IA: "Iowa", KS: "Kansas", KY: "Kentucky", LA: "Louisiana", ME: "Maine", MD: "Maryland",
  MA: "Massachusetts", MI: "Michigan", MN: "Minnesota", MS: "Mississippi", MO: "Missouri", MT: "Montana",
  NE: "Nebraska", NV: "Nevada", NH: "New Hampshire", NJ: "New Jersey", NM: "New Mexico", NY: "New York",
  NC: "North Carolina", ND: "North Dakota", OH: "Ohio", OK: "Oklahoma", OR: "Oregon", PA: "Pennsylvania",
  RI: "Rhode Island", SC: "South Carolina", SD: "South Dakota", TN: "Tennessee", TX: "Texas", UT: "Utah",
  VT: "Vermont", VA: "Virginia", WA: "Washington", WV: "West Virginia", WI: "Wisconsin", WY: "Wyoming",
};
export const US_STATE_CODES = Object.keys(US_STATE_NAMES);
/** A state's name ("Texas") or code ("TX") as its code; null for anything else. */
export function usStateCodeOf(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (/^[A-Za-z]{2}$/.test(trimmed) && US_STATE_NAMES[trimmed.toUpperCase()]) return trimmed.toUpperCase();
  const lower = trimmed.toLowerCase();
  return US_STATE_CODES.find(code => US_STATE_NAMES[code].toLowerCase() === lower) ?? null;
}

export const PILOT_WEEKS_MIN = 1;
export const PILOT_WEEKS_MAX = 26;
/** The heaviest-item limit's bounds, in kg, as the quick questions take a typed weight. */
export const PILOT_MAX_KG_MIN = 0.1;
export const PILOT_MAX_KG_MAX = 100_000;
/** Said by the form and by the server for a limit that is not a number of kilograms in those bounds. */
export const PILOT_MAX_KG_REFUSED = `Enter the heaviest item in kg, from ${PILOT_MAX_KG_MIN} to ${PILOT_MAX_KG_MAX.toLocaleString("en-US")}, or leave it empty.`;
// Commas only between groups of three, so "1,5" is refused rather than read as 15.
const TYPED_WEIGHT = /^((?:[1-9]\d{0,2}(?:,\d{3})+|\d+)(?:\.\d+)?|\.\d+)\s*([a-z]*)\.?$/i;
const WEIGHT_UNIT_WORDS = { kg: /^(?:|kg|kgs|kilo|kilos|kilogram|kilograms)$/i, lb: /^(?:|lb|lbs|pound|pounds)$/i };
/**
 * A weight as typed into a box for `unit`: one number, which may be followed by that unit. Null for anything else (the
 * other unit, a range, two numbers, words): null is never "no limit", which only an empty box says.
 */
export function typedWeight(text: string, unit: "kg" | "lb"): number | null {
  const read = TYPED_WEIGHT.exec(text.trim());
  return read && WEIGHT_UNIT_WORDS[unit].test(read[2]) ? Number(read[1].replace(/,/g, "")) : null;
}
/** The robot's pace an offer may state (`PilotOfferTerms.itemsPerHour`): a whole number of items an hour, 1 to this. */
export const ITEMS_PER_HOUR_MAX = 100_000;
/** Whether a value is a pace an offer may state: a whole number from 1 to `ITEMS_PER_HOUR_MAX`. */
export const isItemsPerHour = (value: unknown): value is number =>
  typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= ITEMS_PER_HOUR_MAX;

/**
 * What the site pays for the pilot: nothing, the company's own range once, a month or per item, or its robots' own rates
 * (`by_robot`, read from `terms.fleet`). An option for the owner, 2026-12-06 ("we dont need to reinvent the wheel here -
 * just copy the ui/ux of how robowork does it"): robots with their own rates, as RoboWork's "Robot Fleet" step lists them,
 * and the other ways kept beside them. `setUp`, a one-time set-up amount, goes with any way but nothing. Each new key is
 * kept only when set, so an offer saved before reads and hashes as it did. All of it is the company's own, never a price
 * of Fullshift's.
 */
export const PILOT_PAY_KINDS = ["once", "monthly", "per_item"] as const;
export type PilotPayKind = (typeof PILOT_PAY_KINDS)[number];
/**
 * `after_review` (first-yes design, 2026-12-14): the company has not said what the site pays; it reads "Determined after
 * reviewing the job", never Free. Only `nothing`, the company's own pick, reads Free. An offer saved before keeps its
 * `nothing` and reads as it did.
 */
export type PilotSitePays = { kind: "nothing" } | { kind: "after_review" }
  | { kind: PilotPayKind; low: number; high: number; setUp?: number }
  | { kind: "by_robot"; setUp?: number };

/**
 * The robots an offer uses, each a card on the form (an option for the owner, 2026-12-06, after RoboWork's "Robot Fleet"
 * step): its name (any words; suggestions come from `robotSuggestions.ts`), its maker, its kind, its own rates (an hour,
 * a day, a week, a month), its minimum booking in days, and how it works. Part of the offer's terms, so a change of any of
 * it is a change of terms (revision, a site's request, "Agree to meet as soon as a site asks"); a site sees it only when
 * its job fits. The names and kinds are also what the form saves as the company's public robots (`robotKinds`, `robots`).
 */
export const FLEET_RATE_KEYS = ["hour", "day", "week", "month"] as const;
export type FleetRateKey = (typeof FLEET_RATE_KEYS)[number];
export const FLEET_RUNS = ["operator", "on_its_own", "remote_help", "remote_operated"] as const;
export type FleetRun = (typeof FLEET_RUNS)[number];
export const FLEET_RUN_LABELS: Readonly<Record<FleetRun, string>> = {
  // "With a person helping remotely when it gets stuck", short enough to stay one tag on a phone beside "On its own".
  operator: "With an operator on site", on_its_own: "On its own", remote_help: "Remote help when stuck",
  remote_operated: "Operated remotely",
};
/** At most as many robots as the company's model names (`ROBOT_MODELS_MAX`), each word as long as a model name. */
export const FLEET_MAX = 5;
export const FLEET_TEXT_MAX = 40;
export const FLEET_MIN_DAYS_MAX = 365;
export interface FleetRobot {
  name?: string;
  maker?: string;
  kind: RobotKind;
  rates?: Partial<Record<FleetRateKey, number>>;
  minDays?: number;
  runs?: FleetRun[];
}
/** An offer's states when the company has not said where it works (first-yes design, 2026-12-14). */
export const OFFER_STATES_NOT_STATED = "not_stated";
export type PilotOfferStates = string[] | "all_us" | typeof OFFER_STATES_NOT_STATED;
export interface PilotOfferLimits {
  /** The heaviest item the company handles, in kg; null: no limit stated. */
  maxKg: number | null;
  maxSide: PilotSizeLimit | null;
  minHours: PilotHoursLimit | null;
  /** Where the company works: a list, every US state, or not stated (`OFFER_STATES_NOT_STATED`, first-yes design). */
  states: PilotOfferStates;
  /** The smallest job by how often it is done (owner-approved, 2026-11-30); absent: no limit. */
  minRate?: PilotRateLimit;
}
export interface PilotOfferTerms {
  /** The first stage in weeks; absent: not stated (a new offer may leave it; every offer before has it). */
  weeks?: number;
  sitePays: PilotSitePays;
  siteProvides: SiteProvides[];
  /** Absent: not stated (a new offer may leave it; every offer before has it). */
  earliestStart?: CompanyStartWindow;
  afterPilot: ChargeModel;
  /** "You pay only once it runs at the agreed rate" (owner-approved, 2026-11-30): the company's own term; absent: not said. */
  paysOnceAtRate?: true;
  /** The robots this offer uses, with their own rates when `sitePays` is `by_robot`; absent: none said (every offer before). */
  fleet?: FleetRobot[];
  /**
   * How many items an hour the company's robot does, its own figure (owner, 2026-12-16: the estimate a site sees works out
   * how many robots a job needs from it); absent: not said (every offer before). Last, so an offer saved before keeps its
   * exact shape and revision.
   */
  itemsPerHour?: number;
}
/** What the company publishes, and what a site's request keeps as it was then (`offerSnapshot`). */
export interface PilotOfferBody { kinds: OfferJobType[]; limits: PilotOfferLimits; terms: PilotOfferTerms }
/** The company's own offer, as its form reads it back. */
export interface PilotOfferView extends PilotOfferBody {
  /** Which of the company's up to three offers this is (owner, 2026-11-30). */
  offerIndex?: 1 | 2 | 3;
  published: boolean;
  revision: string;
  statementVersion: string;
  updatedAtIso: string;
  /** "Introduce me as soon as a site asks" is on (owner, 2026-11-28). */
  autoIntroduce?: boolean;
  /**
   * While the switch is on: whether the agreement on record acts for the offer as it stands now (its revision and a
   * response line an answer may still be given under), so the form can ask to keep agreeing when it does not.
   */
  autoIntroduceActs?: boolean;
  /** The company's booking link, on its own form only; null when it has none. */
  bookingUrl?: string | null;
  /** Spec 10, only under a statement that lists them (`pilotOfferStatementLists`): the robots it uses and its past work. */
  robots?: import("./companyProfiles").OfferRobots;
  /**
   * The robots this offer uses (owner, 2026-12-01; `offerRobotKinds`): its own list, or for an offer saved before offers had
   * their own, the company's robots as saved (`robots.kinds`). Only under a statement that lists them.
   */
  robotKinds?: import("./companyProfiles").RobotKind[];
  pastWork?: import("./companyProfiles").PastWorkEntry[];
  /** Its public page's opaque address part (`/companies/:slug`), once it has saved under that statement. */
  publicSlug?: string;
}

/**
 * Each of a company's offers in one line, as its own form and its home read them (`readPilotOfferList`): its number,
 * whether it is published, its kinds of job, the robots it uses (under a statement that lists them) and when it was last
 * saved and first published. The company's own records only.
 */
export interface PilotOfferLine {
  index: 1 | 2 | 3;
  published: boolean;
  /** Published under a statement that lists the company for anyone to see. */
  lists?: true;
  kinds: OfferJobType[];
  robotKinds?: import("./companyProfiles").RobotKind[];
  updatedAtIso?: string;
  publishedAtIso?: string;
}

/**
 * The estimate rule's way of charging for each way the site pays, which bounds its range (`ESTIMATE_MAX_USD_BY_CHARGE`):
 * once is a total (up to 10,000,000), monthly a month (1,000,000) and per item a task or item (10,000); each from one
 * cent, at most two decimals, never digits that read as a phone number.
 */
export const PAYS_AS: Readonly<Record<PilotPayKind, Exclude<ChargeModel, "undecided">>> = { once: "purchase", monthly: "subscription",
  per_item: "per_task" };
/** A set-up amount is bounded as a one-time total is. */
export const SET_UP_AS: Exclude<ChargeModel, "undecided"> = "purchase";
/** A robot's rates, bounded by the same rule: an hour or a day up to 10,000, a week or a month up to 1,000,000. */
export const FLEET_RATE_AS: Readonly<Record<FleetRateKey, Exclude<ChargeModel, "undecided">>> = { hour: "per_hour", day: "per_task",
  week: "subscription", month: "subscription" };

/**
 * Whether a stored or sent `sitePays` is well formed on its own: nothing, a range the application estimate rule takes, or
 * the robots' rates, with a set-up amount when present. Whether `by_robot` has a robot with a rate is the body's check.
 */
export function isPilotSitePays(value: unknown): value is PilotSitePays {
  if (!value || typeof value !== "object") return false;
  const raw = value as Record<string, unknown>;
  if (raw.kind === "nothing") return true;
  if (raw.kind === "after_review") return Object.keys(raw).length === 1;
  if (raw.setUp !== undefined && !isEstimateAmount(raw.setUp, SET_UP_AS)) return false;
  if (raw.kind === "by_robot") return true;
  if (!isOneOf(PILOT_PAY_KINDS, raw.kind)) return false;
  return isApplicationEstimate({ lowUsd: raw.low, highUsd: raw.high }, PAYS_AS[raw.kind]);
}

const fleetText = (value: unknown): string | null | undefined => value === undefined ? undefined
  : typeof value === "string" && value.length > 0 && value.length <= FLEET_TEXT_MAX && value === value.replace(/\s+/g, " ").trim()
    && !/[\u0000-\u001f\u007f<>]/.test(value) ? value : null;

/**
 * One robot of an offer, well formed, its keys in one order (so the same robot always hashes alike), or null. `priced`:
 * whether the offer's price is its robots' rates; otherwise a robot carries no rate and no minimum booking.
 */
export function sanitizeFleetRobot(value: unknown, priced: boolean): FleetRobot | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const raw = value as Record<string, unknown>;
  if (Object.keys(raw).some(key => !["name", "maker", "kind", "rates", "minDays", "runs"].includes(key))) return null;
  const name = fleetText(raw.name), maker = fleetText(raw.maker);
  if (name === null || maker === null || !isRobotKind(raw.kind)) return null;
  let rates: FleetRobot["rates"];
  if (raw.rates !== undefined) {
    if (!priced || !raw.rates || typeof raw.rates !== "object" || Array.isArray(raw.rates)) return null;
    const given = raw.rates as Record<string, unknown>;
    if (!Object.keys(given).length || Object.keys(given).some(key => !isOneOf(FLEET_RATE_KEYS, key))) return null;
    if (FLEET_RATE_KEYS.some(key => given[key] !== undefined && !isEstimateAmount(given[key], FLEET_RATE_AS[key]))) return null;
    rates = Object.fromEntries(FLEET_RATE_KEYS.filter(key => given[key] !== undefined).map(key => [key, given[key] as number]));
  }
  if (raw.minDays !== undefined && (!rates || typeof raw.minDays !== "number" || !Number.isInteger(raw.minDays) || raw.minDays < 1
    || raw.minDays > FLEET_MIN_DAYS_MAX)) return null;
  let runs: FleetRun[] | undefined;
  if (raw.runs !== undefined) {
    const given = uniqueOf(FLEET_RUNS, raw.runs);
    if (!given?.length) return null;
    runs = FLEET_RUNS.filter(run => given.includes(run));
  }
  return { ...(name !== undefined ? { name } : {}), ...(maker !== undefined ? { maker } : {}), kind: raw.kind,
    ...(rates ? { rates } : {}), ...(raw.minDays !== undefined ? { minDays: raw.minDays as number } : {}), ...(runs ? { runs } : {}) };
}

/** An offer's robots, well formed, or null: one to `FLEET_MAX` robots; with `by_robot`, at least one with a rate. */
export function sanitizeFleet(value: unknown, priced: boolean): FleetRobot[] | null {
  if (!Array.isArray(value) || !value.length || value.length > FLEET_MAX) return null;
  const robots = value.map(robot => sanitizeFleetRobot(robot, priced));
  if (robots.some(robot => robot === null)) return null;
  if (priced && !robots.some(robot => robot!.rates)) return null;
  return robots as FleetRobot[];
}

const isOneOf = <T extends string>(list: readonly T[], value: unknown): value is T =>
  typeof value === "string" && (list as readonly string[]).includes(value);
const uniqueOf = <T extends string>(list: readonly T[], value: unknown): T[] | null =>
  Array.isArray(value) && value.every(item => isOneOf(list, item)) && new Set(value).size === value.length ? value as T[] : null;

/** Only a well-formed offer body; anything else is null and never shown. */
export function sanitizePilotOfferBody(value: unknown): PilotOfferBody | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as Record<string, any>;
  const kinds = uniqueOf(PILOT_OFFER_JOB_TYPES, raw.kinds);
  const limits = raw.limits, terms = raw.terms;
  if (!kinds?.length || !limits || typeof limits !== "object" || !terms || typeof terms !== "object") return null;
  const maxKg = limits.maxKg === null ? null : typeof limits.maxKg === "number" && Number.isFinite(limits.maxKg)
    && limits.maxKg >= PILOT_MAX_KG_MIN && limits.maxKg <= PILOT_MAX_KG_MAX ? limits.maxKg : undefined;
  const maxSide = limits.maxSide === null ? null : isOneOf(PILOT_SIZE_LIMITS, limits.maxSide) ? limits.maxSide : undefined;
  const minHours = limits.minHours === null ? null : isOneOf(PILOT_HOURS_LIMITS, limits.minHours) ? limits.minHours : undefined;
  const states = limits.states === "all_us" || limits.states === OFFER_STATES_NOT_STATED ? limits.states as "all_us" | "not_stated"
    : uniqueOf(US_STATE_CODES, limits.states);
  const siteProvides = uniqueOf(SITE_PROVIDES, terms.siteProvides);
  // The two optional fields of 2026-11-30, kept only when set, so an offer saved before reads (and hashes) as it did.
  const minRate = limits.minRate === undefined || limits.minRate === null ? null : isOneOf(PILOT_RATE_LIMITS, limits.minRate) ? limits.minRate : undefined;
  const paysOnceAtRate = terms.paysOnceAtRate === true ? true : terms.paysOnceAtRate === undefined || terms.paysOnceAtRate === false ? false : undefined;
  // The robot's pace (owner, 2026-12-16): absent, or a whole number of items an hour; anything else refuses the body.
  const itemsPerHour = terms.itemsPerHour === undefined ? null : isItemsPerHour(terms.itemsPerHour) ? terms.itemsPerHour : undefined;
  if (minRate === undefined || paysOnceAtRate === undefined || itemsPerHour === undefined) return null;
  // Weeks and the earliest start may be absent on an offer saved from 2026-12-14 (not stated); every offer before has both.
  const weeksStated = terms.weeks !== undefined, startStated = terms.earliestStart !== undefined;
  if (maxKg === undefined || maxSide === undefined || minHours === undefined || !states || (Array.isArray(states) && !states.length)
    || (weeksStated && (!Number.isInteger(terms.weeks) || terms.weeks < PILOT_WEEKS_MIN || terms.weeks > PILOT_WEEKS_MAX))
    || !isPilotSitePays(terms.sitePays) || !siteProvides || (startStated && !isOneOf(COMPANY_START_WINDOWS, terms.earliestStart))
    || !isOneOf(CHARGE_MODELS, terms.afterPilot)) return null;
  // The new keys only when set, after the old ones, so an offer saved before keeps its exact shape and revision.
  const pays = terms.sitePays as Record<string, any>;
  const setUp = pays.kind !== "nothing" && pays.setUp !== undefined ? { setUp: pays.setUp as number } : {};
  const sitePays: PilotSitePays = pays.kind === "nothing" || pays.kind === "after_review" ? { kind: pays.kind }
    : pays.kind === "by_robot" ? { kind: "by_robot", ...setUp } : { kind: pays.kind, low: pays.low, high: pays.high, ...setUp };
  // The robots: priced only under `by_robot`, which needs at least one robot with a rate.
  const priced = sitePays.kind === "by_robot";
  const fleet = terms.fleet === undefined ? undefined : sanitizeFleet(terms.fleet, priced);
  if (fleet === null || (priced && !fleet)) return null;
  return { kinds, limits: { maxKg, maxSide, minHours, states, ...(minRate ? { minRate } : {}) },
    // Each in its place, left out when not stated, so an offer saved before keeps its exact shape and revision.
    terms: { ...(weeksStated ? { weeks: terms.weeks as number } : {}), sitePays, siteProvides,
      ...(startStated ? { earliestStart: terms.earliestStart as CompanyStartWindow } : {}), afterPilot: terms.afterPilot,
      ...(paysOnceAtRate ? { paysOnceAtRate: true as const } : {}), ...(fleet ? { fleet } : {}),
      ...(itemsPerHour !== null ? { itemsPerHour } : {}) } };
}

/* ------------------------------------------------------------------ the site's page */

export const PILOT_OFFERS_HEADING = "Deployment offers that fit your job";
export const PILOT_OFFERS_LEAD = "Matched on paper to what you told us.";
export const PILOT_OFFERS_NONE = "No deployment offer fits your job on paper yet. Approved companies can still see your job and answer.";
/** The same while no approved company can see jobs (`sharing.noCompanyCanSee`): the second sentence would not be true. */
export const PILOT_OFFERS_NONE_NO_COMPANY = "No deployment offer fits your job on paper yet.";
export const PILOT_OFFERS_NOT_CHECKED = "Each offer is the company's own, made before a site visit. Fullshift does not check or guarantee it.";

/** The site's press on an offer that fits (owner, 2026-12-01: "Request this deployment" until then). */
export const REQUEST_PILOT_LABEL = "Ask to meet";
/** Under a company's own dollar figure, wherever a site reads one. */
export const COMPANY_OWN_FIGURE = "Company's figure, not a quote";

/**
 * Who reads the terms. `site`: the site's own page ("Cost to you", "You provide"). `company`: the company's own page,
 * about its own terms ("Site pays", with no note that the figure is its own). `both`: the pilot sheet, which each side
 * reads ("Site pays", with the note).
 */
export type PilotTermsReader = "site" | "company" | "both";

/**
 * One term as a short label and its value, for the tiles both pages show (owner, 2026-11-28: fewer words, more to see).
 * `note` goes under a company's own dollar figure wherever the site reads it.
 */
export const PILOT_TERM_KEYS = ["weeks", "pays", "start", "after"] as const;
export type PilotTermKey = (typeof PILOT_TERM_KEYS)[number];
/** `more`: what goes with the pays figure, each its own line under it (a minimum of hours, a set-up amount). */
export interface PilotTermFact { key: PilotTermKey; label: string; value: string; note?: string; more?: string[] }

/** The unit after a figure, by how the site pays. */
export const PILOT_PAY_UNITS: Readonly<Record<PilotPayKind, string>> = { once: "in total", monthly: "a month", per_item: "per item" };
/** The pays tile's value when each robot has its own rates. */
export const PAYS_BY_ROBOT = "Rates per robot";
/** "$0.05 to $0.12 per item", "$5,000 in total"; null for nothing, not stated, the robots' rates or a malformed figure. */
export function sitePaysInWords(pays: PilotSitePays): string | null {
  if (pays.kind === "nothing" || pays.kind === "after_review" || pays.kind === "by_robot" || !isPilotSitePays(pays)) return null;
  return `${usdRangeInWords({ lowUsd: pays.low, highUsd: pays.high })} ${PILOT_PAY_UNITS[pays.kind]}`;
}
/** "One-time set-up: $10,000". */
export const setUpLine = (amount: number) => `One-time set-up: ${usdInWords(amount)}`;
/** The lines that go with a well-formed figure: its set-up amount. */
export function sitePaysMoreLines(pays: PilotSitePays): string[] {
  if (pays.kind === "nothing" || pays.kind === "after_review" || !isPilotSitePays(pays)) return [];
  return pays.setUp !== undefined ? [setUpLine(pays.setUp)] : [];
}

export const FLEET_RATE_UNITS: Readonly<Record<FleetRateKey, string>> = { hour: "an hour", day: "a day", week: "a week", month: "a month" };
/** "$120 a day · $700 a week · $2,500 a month"; null for none. */
export function fleetRatesInWords(rates: FleetRobot["rates"]): string | null {
  const parts = FLEET_RATE_KEYS.filter(key => rates?.[key] !== undefined).map(key => `${usdInWords(rates![key]!)} ${FLEET_RATE_UNITS[key]}`);
  return parts.length ? parts.join(" · ") : null;
}
export const minDaysLine = (days: number) => `Minimum ${days} ${days === 1 ? "day" : "days"}`;
/** One robot as a page shows it: its name (else its kind), what it is, its rates, its minimum booking, how it works. */
export interface FleetLine { title: string; detail: string | null; rates: string | null; minimum: string | null; runs: string[] }
export function fleetLines(terms: PilotOfferTerms): FleetLine[] {
  return (terms.fleet ?? []).map(robot => ({
    title: robot.name ?? ROBOT_KIND_LABELS[robot.kind],
    detail: [robot.maker, robot.name ? ROBOT_KIND_LABELS[robot.kind] : null].filter(Boolean).join(" · ") || null,
    rates: terms.sitePays.kind === "by_robot" ? fleetRatesInWords(robot.rates) : null,
    minimum: terms.sitePays.kind === "by_robot" && robot.minDays ? minDaysLine(robot.minDays) : null,
    runs: (robot.runs ?? []).map(run => FLEET_RUN_LABELS[run]),
  }));
}

/**
 * How a term the company has not stated reads (first-yes design, 2026-12-14), to a site and to the company's own preview:
 * never as an answer, and what the site pays never as Free.
 */
export const WEEKS_NOT_STATED = "To be discussed";
export const START_NOT_STATED = "To be confirmed";
export const STATES_NOT_STATED = "Unspecified";
export const PAYS_NOT_STATED = "Determined after reviewing the job";
/** "Free" (or "Nothing") only when the company itself chose Nothing. */
export const paysIsFree = (pays: PilotSitePays) => pays.kind === "nothing";

/** The offer's terms as labelled values, in this order, worded for who reads them. */
export function pilotTermFacts(terms: PilotOfferTerms, reader: PilotTermsReader = "site"): PilotTermFact[] {
  const pays = terms.sitePays;
  const byRobot = pays.kind === "by_robot" && (terms.fleet ?? []).some(robot => robot.rates);
  const figure = byRobot ? PAYS_BY_ROBOT : sitePaysInWords(pays);
  const more = sitePaysMoreLines(pays);
  const weeks = terms.weeks;
  return [
    { key: "weeks", label: "First stage", value: typeof weeks === "number" ? `${weeks} ${weeks === 1 ? "week" : "weeks"}` : WEEKS_NOT_STATED },
    // Not stated, and a figure that is not well formed, are never shown as one, and never as Free.
    { key: "pays", label: reader === "site" ? "Cost to you" : "Site pays",
      value: paysIsFree(pays) ? (reader === "site" ? "Free" : "Nothing") : figure ?? PAYS_NOT_STATED,
      ...(figure && more.length ? { more } : {}),
      // The robots' rates carry the note under the robots themselves (`PilotTerms`), once.
      ...(figure && !byRobot && reader !== "company" ? { note: COMPANY_OWN_FIGURE } : {}) },
    { key: "start", label: "Earliest start", value: terms.earliestStart && COMPANY_START_LABELS[terms.earliestStart] || START_NOT_STATED },
    { key: "after", label: "After that", value: CHARGE_MODEL_LABELS[terms.afterPilot] },
  ];
}
/**
 * The company's term "You pay only once it runs at the agreed rate" (owner-approved, 2026-11-30), worded for who reads it:
 * the site in exactly those words, the company and the deployment sheet as the site's.
 */
export const PAYS_ONCE_AT_RATE_SITE = "You pay only once it runs at the agreed rate";
export const PAYS_ONCE_AT_RATE_COMPANY = "The site pays only once it runs at the agreed rate";
export const paysOnceAtRateLine = (reader: PilotTermsReader = "site") => reader === "site" ? PAYS_ONCE_AT_RATE_SITE : PAYS_ONCE_AT_RATE_COMPANY;
/** The robot's pace as a page shows it: "Up to 45 an hour"; null when the offer does not state it. */
export const itemsPerHourLine = (terms: Pick<PilotOfferTerms, "itemsPerHour">): string | null =>
  isItemsPerHour(terms.itemsPerHour) ? `Up to ${terms.itemsPerHour.toLocaleString("en-US")} an hour` : null;
/** The label over what the site provides, for who reads it. */
export const pilotProvidesLabel = (reader: PilotTermsReader = "site") => reader === "site" ? "You provide" : "Site provides";
const listInWords = (items: readonly string[]) =>
  items.length > 1 ? `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}` : items[0] ?? "";

/**
 * A fact the fit could not check because the site has not said it (or the record does not hold it); `robot`: the site
 * wants a kind of robot and the offer lists no robots (owner, 2026-12-02).
 */
export const PILOT_FIT_FACTS = ["job_type", "weight", "size", "hours", "region", "rate", "robot"] as const;
export type PilotFitFact = (typeof PILOT_FIT_FACTS)[number];

const kg = (value: number) => `${Number(value.toFixed(1))} kg`;
const statesInWords = (states: string[] | "all_us") => states === "all_us" ? "every US state"
  : states.length > 3 ? `${states.length} states` : listInWords(states.map(code => US_STATE_NAMES[code] ?? code));

/** On the site's card of an offer that lists no robots, for a job whose site wants a kind (owner, 2026-12-02). */
export const PILOT_ROBOTS_NOT_LISTED = "Robots not listed.";

/**
 * One short line for each fact the fit left open, with what the company takes, so the site knows what would settle it.
 * `weightPartly`: the site's weight answer is a range only partly under the company's limit.
 */
export function pilotUnknownLine(fact: PilotFitFact, offer: PilotOfferBody, weightPartly = false): string | null {
  switch (fact) {
    case "job_type": return `Kind of job not read yet. Takes ${listInWords(offer.kinds.map(kind =>
      PILOT_OFFER_JOB_TYPE_LABELS[kind].toLowerCase()))}.`;
    case "weight": return offer.limits.maxKg === null ? null : weightPartly
      ? `Your heaviest item may be over its ${kg(offer.limits.maxKg)} limit.`
      : `Weight not given. Takes up to ${kg(offer.limits.maxKg)}.`;
    case "size": return offer.limits.maxSide === null ? null
      : `Size not given. Takes items ${PILOT_SIZE_LIMIT_LABELS[offer.limits.maxSide]}.`;
    case "hours": return offer.limits.minHours === null ? null
      : `Hours not given. Takes jobs that run ${PILOT_HOURS_LIMIT_LABELS[offer.limits.minHours]}.`;
    // An offer that does not say where it works: the region is unknown, whatever the job's state.
    case "region": return offer.limits.states === OFFER_STATES_NOT_STATED ? `Where it works: ${STATES_NOT_STATED}.`
      : `State not on record. Works in ${statesInWords(offer.limits.states)}.`;
    case "rate": return !offer.limits.minRate ? null : `Rate not given. Takes jobs done ${PILOT_RATE_LIMIT_LABELS[offer.limits.minRate]}.`;
    case "robot": return PILOT_ROBOTS_NOT_LISTED;
  }
}

/**
 * Where the site's request stands, as its page reads it. `offered`: the company sent its offer to the job first (Part 1,
 * owner 2026-11-28), and it still stands; the site's Accept then makes the introduction.
 */
/**
 * `ended`: the site asked, and the company did not answer within `PILOT_REQUEST_ENDS_AFTER_DAYS` (owner-approved
 * 2026-11-30, finding X-5): the request no longer stands, and the site's card says so.
 */
export const PILOT_REQUEST_STATES = ["requested", "question", "declined", "confirmed", "refused", "offered", "ended"] as const;
export type PilotRequestState = (typeof PILOT_REQUEST_STATES)[number];

/** The pilot sheet: what each side said, as of the request. No signature, no acceptance, no new statement. */
export interface PilotSheet {
  /** The site's sentence for the job. */
  sentence: string;
  /** The site's "what counts as done", or null: "Not stated". */
  done: string | null;
  terms: PilotOfferTerms;
  requestedAtIso: string;
}
export const PILOT_SHEET_HEADING = "Deployment sheet";
export const PILOT_SHEET_FOOTER = "A summary of what each side said. You agree the deployment between you.";
export const PILOT_SHEET_SENTENCE_LABEL = "The job";
export const PILOT_SHEET_DONE_LABEL = "What counts as done";
export const PILOT_SHEET_TERMS_LABEL = "The company's terms";
export const PILOT_SHEET_NOT_STATED = "Not stated";

export interface SitePilotRequest {
  state: PilotRequestState;
  /** When the site asked, or accepted an offer the company sent. Absent while a sent offer waits for the site. */
  requestedAtIso?: string;
  /** When the company sent its offer to this job, only for an offer the company sent first. */
  offeredAtIso?: string;
  /** The company sent its offer first; absent when the site asked first. */
  origin?: "company";
  /** With `declined`: the company's words, with its identity taken out, as the site reads them under Applicants. */
  reason?: string;
  /**
   * With `refused`: why the introduction was not made (`requestIntroduction`'s reason, or the reason the introduction was
   * cancelled after the request was confirmed).
   */
  refusal?: string;
  /**
   * With `refused`, for an introduction cancelled for a reason it may be made again after (`RETRYABLE_CANCEL_REASONS`):
   * the card offers its button again, as Applicants offers Accept.
   */
  retry?: true;
  /** The introduction is made (the company's email went). */
  introducedAtIso?: string;
  /** Only once the introduction is made. */
  sheet?: PilotSheet;
}
/** One offer on the site's page: the company's name and website, the offer's terms, and nothing else of the company. */
export const ANSWER_SPEEDS = ["day", "three_days", "week"] as const;
export type AnswerSpeed = (typeof ANSWER_SPEEDS)[number];
export const ANSWER_SPEED_LINES: Record<AnswerSpeed, string> = { day: "Usually answers within a day",
  three_days: "Usually answers within 3 days", week: "Usually answers within a week" };

export interface SitePilotOffer {
  /** Opaque: a digest of the job and the company. Never the company's id. */
  offerRef: string;
  company: { name: string; website: string | null };
  offer: PilotOfferBody;
  /**
   * A digest of the terms shown (`pilotOfferRevision`): the press sends it back, and an offer changed since is refused
   * (finding E-6). For a request on record, the terms it holds.
   */
  revision?: string;
  /** Facts the fit could not check; shown, never a reason to leave the offer out. */
  unknown: PilotFitFact[];
  /** The site's weight answer is a range only partly under the company's limit. */
  weightPartly?: true;
  /** The company introduces as soon as a site asks (its switch, and nothing else of it): the card's tag. */
  introducesAtOnce?: true;
  /**
   * How fast the company usually answers a site's "Ask to meet", from Fullshift's records of the last 90 days
   * (`companyAnswerSpeed.ts`): a label only, never a figure. Absent when the records earn none.
   */
  answersWithin?: AnswerSpeed;
  /**
   * The company's answer on this job now is Not a fit (owner, 2026-11-30; friction audit S2-5), on an offer the site has
   * not asked for: no "Ask to meet", one line in its place (`pilotSaidNotAFitLine`). `reason`: the company's
   * words as the site reads them under Applicants, only once cleared for the site.
   */
  notAFit?: { reason?: string };
  request?: SitePilotRequest;
  /** How many deployments this company has agreed on Fullshift (owner, 2026-12-08), and where its public page is. */
  deployments?: import("./finalTerms").DeploymentsAgreed;
  /**
   * Fullshift holds a clean copy of the company's own website icon and serves it for this offer on this job
   * (`companyMarkUrl`): only its digest, so a changed icon is not served from the browser's cache.
   */
  mark?: { digest: string };
  /**
   * The company's own standing statements (spec 2026-12-09, `standsBehind.ts`), for the card's one line; `{}` when none may
   * be shown, absent from a server from before they were sent.
   */
  standsBehind?: StandsBehind;
  /**
   * The company's public page slug, when it has one (owner, 2026-12-16): how the job page finds the company the site
   * picked on the post page (`PickedCompanyBanner`). Last, absent from a server from before it was sent.
   */
  companySlug?: string;
}
/** A company's public page slug (`COMPANY_SLUG` in `companySlug.ts`, repeated here so this file imports nothing more). */
export const PUBLIC_COMPANY_SLUG = /^c-[a-f0-9]{20}$/;

/**
 * Where the site's page loads a company's icon: Fullshift's own route for this job's link and this offer's opaque
 * reference, never the company's server and never its id.
 */
export function companyMarkUrl(token: string, offerRef: string, digest: string): string {
  return `/api/site-task-brief/${encodeURIComponent(token)}/offer-marks/${encodeURIComponent(offerRef)}?v=${encodeURIComponent(digest)}`;
}
const MARK_DIGEST = /^[a-f0-9]{64}$/;
export interface SitePilotOffers {
  offers: SitePilotOffer[];
  /** The sentence beside the button, as the introduction sentence true for this job (`siteIntroductions.ts`). */
  introductionStatementVersion: string;
  /** A described job not listed yet (owner, 2026-11-29): the offers that fit, with no button until it is listed. */
  waitingForListing?: true;
}

const pilotDate = (value: string) => {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value
    : date.toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric", timeZone: "UTC" });
};
export const pilotRequestedLine = (atIso: string) => `Asked to meet on ${pilotDate(atIso)}. Waiting for the company.`;
/** A request the company did not answer in time (`ended`): no button on this card, the site asks another company. */
export const pilotNoAnswerLine = (companyName: string) => `${companyName.trim() || "The company"} did not answer. You can ask another company.`;
/** An offer the company sent to the site's job. */
export const pilotOfferedLine = (atIso: string) => `Offered to you ${pilotDate(atIso)}.`;
/**
 * The site's press on an offer the company sent (first-yes design, 2026-12-14: "Accept this offer" until then): the same
 * press, under the same recorded sentence, which says what it shares. Beside it, apart from that sentence and never part
 * of it, `NOT_COMMITTED_LINE`.
 */
export const ACCEPT_OFFER_LABEL = "Agree to meet";
export const ACCEPT_OFFER_BUSY = "Agreeing…";
export const NOT_COMMITTED_LINE = "You haven't committed to a deployment.";
export const PILOT_ACCEPTED_PENDING = "Agreed to meet. We are emailing you both each other's contact details.";
export const PILOT_ACCEPT_REFUSED_LINE = "This could not go ahead. See Applicants.";
export const pilotDeclinedLine = (reason?: string) => reason?.trim()
  ? `The company said not a fit: ${reason.trim().replace(/[.!?]+$/, "")}.` : "The company said not a fit.";
/** In place of the button on an offer whose company's answer on the job is Not a fit (S2-5), with its cleared reason. */
export const pilotSaidNotAFitLine = (reason?: string) => reason?.trim() ? `Said not a fit: “${reason.trim()}”` : "Said not a fit.";
export const PILOT_QUESTION_LINE = "The company asked a question. Reply under Applicants.";
export const PILOT_CONFIRMED_PENDING = "Confirmed. We are emailing you both each other's contact details.";
export const pilotConfirmedLine = (atIso: string) => `Agreed to meet on ${pilotDate(atIso)}. Contact details are under Applicants.`;
export const PILOT_REFUSED_LINE = "Confirmed, but this could not go ahead. See Applicants.";
/**
 * One card per company (walk 2026-12-02, F3): an offer its company's card under Applicants carries is said there, not
 * here (`offerOfApplicant`). The same lines, without sending the site to Applicants: it is there.
 */
export const PILOT_NOT_MADE_LINE = "This could not go ahead.";
/** The offers section when every offer that fits is in its company's card under Applicants. */
export const pilotOffersUnderApplicants = (count: number) => count === 1 ? "The offer that fits your job is shown under Applicants."
  : "The offers that fit your job are shown under Applicants.";

/** The site's request refusals, each in one plain sentence. */
export const PILOT_REQUEST_REFUSALS = ["not_listed", "withdrawn", "offer_unavailable", "already_introduced",
  "statement_not_current", "offer_changed", "not_a_fit"] as const;
export type PilotRequestRefusal = (typeof PILOT_REQUEST_REFUSALS)[number];
export const PILOT_REQUEST_REFUSAL_SENTENCES: Readonly<Record<PilotRequestRefusal, string>> = {
  not_listed: "Your job is not in front of deployment companies right now, so you cannot ask to meet a company.",
  withdrawn: "You withdrew this job, so you cannot ask to meet a company.",
  offer_unavailable: "This deployment offer is not open to your job any more. Reload the page to see the offers that fit.",
  already_introduced: "You have already accepted this company.",
  statement_not_current: "The wording on this page has changed. Reload the page, read it, then press Ask to meet again.",
  /** The company changed its offer after the page was read (owner, 2026-11-30; finding E-6): nothing was recorded. */
  offer_changed: "This offer changed. Reload the page to see its terms.",
  /** The company's answer on the job is Not a fit (S2-5): nothing was recorded and the company was not emailed. */
  not_a_fit: "This company said your job is not a fit, so you cannot ask to meet it.",
};
export const PILOT_REQUEST_FAILED = "We could not send your request just now. Try again shortly.";
export const isPilotRequestRefusal = (value: unknown): value is PilotRequestRefusal => isOneOf(PILOT_REQUEST_REFUSALS, value);

/** A cheap shape check for the site's page: anything else is dropped, never shown. */
export function sanitizeSitePilotOffers(value: unknown): SitePilotOffers | null {
  if (!value || typeof value !== "object" || !Array.isArray((value as Record<string, unknown>).offers)) return null;
  const raw = value as { offers: unknown[]; introductionStatementVersion?: unknown };
  const offers: SitePilotOffer[] = [];
  for (const item of raw.offers) {
    if (!item || typeof item !== "object") continue;
    const row = item as Record<string, any>;
    const offer = sanitizePilotOfferBody(row.offer);
    if (!offer || typeof row.offerRef !== "string" || !/^p-[a-f0-9]{32}$/.test(row.offerRef)
      || typeof row.company?.name !== "string" || !row.company.name.trim()) continue;
    const unknown = Array.isArray(row.unknown) ? row.unknown.filter((fact: unknown) => isOneOf(PILOT_FIT_FACTS, fact)) : [];
    const request = row.request && isOneOf(PILOT_REQUEST_STATES, row.request.state)
      && (typeof row.request.requestedAtIso === "string" || typeof row.request.offeredAtIso === "string")
      ? { state: row.request.state as PilotRequestState,
        ...(typeof row.request.requestedAtIso === "string" ? { requestedAtIso: row.request.requestedAtIso } : {}),
        ...(typeof row.request.offeredAtIso === "string" ? { offeredAtIso: row.request.offeredAtIso } : {}),
        ...(row.request.origin === "company" ? { origin: "company" as const } : {}),
        ...(typeof row.request.reason === "string" ? { reason: row.request.reason } : {}),
        ...(typeof row.request.refusal === "string" ? { refusal: row.request.refusal } : {}),
        ...(row.request.retry === true && row.request.state === "refused" ? { retry: true as const } : {}),
        ...(typeof row.request.introducedAtIso === "string" ? { introducedAtIso: row.request.introducedAtIso } : {}),
        ...(sanitizePilotSheet(row.request.sheet) ? { sheet: sanitizePilotSheet(row.request.sheet)! } : {}) } : undefined;
    offers.push({ offerRef: row.offerRef, company: { name: row.company.name.trim(),
      website: typeof row.company.website === "string" ? row.company.website : null }, offer,
      ...(typeof row.revision === "string" && /^[a-f0-9]{64}$/.test(row.revision) ? { revision: row.revision } : {}), unknown,
      ...(row.weightPartly === true ? { weightPartly: true as const } : {}),
      ...(row.introducesAtOnce === true ? { introducesAtOnce: true as const } : {}),
      ...(isOneOf(ANSWER_SPEEDS, row.answersWithin) ? { answersWithin: row.answersWithin as AnswerSpeed } : {}),
      ...(row.notAFit && typeof row.notAFit === "object" ? { notAFit: typeof row.notAFit.reason === "string" && row.notAFit.reason.trim()
        ? { reason: row.notAFit.reason } : {} } : {}),
      ...(request ? { request } : {}),
      ...(sanitizeDeploymentsAgreed(row.deployments) ? { deployments: sanitizeDeploymentsAgreed(row.deployments)! } : {}),
      ...(typeof row.mark?.digest === "string" && MARK_DIGEST.test(row.mark.digest) ? { mark: { digest: row.mark.digest } } : {}),
      ...(row.standsBehind && typeof row.standsBehind === "object" ? { standsBehind: sanitizeStandsBehind(row.standsBehind) } : {}),
      ...(typeof row.companySlug === "string" && PUBLIC_COMPANY_SLUG.test(row.companySlug) ? { companySlug: row.companySlug } : {}) });
  }
  return { offers, introductionStatementVersion: typeof raw.introductionStatementVersion === "string"
    ? raw.introductionStatementVersion : "",
    ...((value as Record<string, unknown>).waitingForListing === true ? { waitingForListing: true as const } : {}) };
}

export function sanitizePilotSheet(value: unknown): PilotSheet | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as Record<string, any>;
  const offer = sanitizePilotOfferBody({ kinds: ["other"], limits: { maxKg: null, maxSide: null, minHours: null, states: "all_us" },
    terms: raw.terms });
  if (typeof raw.sentence !== "string" || !offer || typeof raw.requestedAtIso !== "string") return null;
  return { sentence: raw.sentence, done: typeof raw.done === "string" && raw.done.trim() ? raw.done : null, terms: offer.terms,
    requestedAtIso: raw.requestedAtIso };
}

/* ------------------------------------------------------------------ the company's side */

export const PILOT_OFFER_FORM_HEADING = "Your deployment offer";
/**
 * Under the form's heading and in Settings: what to do and who sees it, in one line each (owner, 2026-12-01: no "super depth
 * on how something works"). What a site sees of an offer is said in full by the statement under the form's buttons.
 */
export const PILOT_OFFER_FORM_LEAD = "Publish up to three offers, one per kind of job. Sites whose job fits one can ask for it.";
export const PILOT_OFFER_PUBLISHED = "Your deployment offer is published.";
export const PILOT_OFFER_PAUSED = "Your deployment offer is paused. No site sees it.";
export const PILOT_OFFER_NONE_YET = "You have no deployment offer yet.";
/** Under the form's header, while Fullshift holds a copy of the company's website icon and its offer is published. */
export const PILOT_OFFER_MARK_LINE = "Sites see this icon from your website beside your offer.";
export const PILOT_OFFER_SETTINGS_LINK = "Your deployment offer";
/**
 * The company's booking link (owner, 2026-11-28): its own calendar page, one button for the site once introduced. A
 * contact detail: it reaches a site only through an introduction (the site's introduction email and the introduced
 * company's row), never with an offer. Accepted only as an https address without credentials, at most 300 characters,
 * on the company's own website host (`www.` ignored) or a known scheduling service (or its subdomain).
 */
export const BOOKING_LINK_LABEL = "Booking link (optional)";
export const BOOKING_LINK_HINT = "Your calendar page. A site sees it only after you both agree to meet.";
export const BOOKING_LINK_REFUSED = "Use an https link on your website or a calendar service.";
/** The site's one-click link to the company's calendar, in the introduction email (before the link, then a colon) and on the job page. */
export const bookCallLabel = (companyName: string) => `Book a call with ${companyName}`;
/** The nudge to a company with a published offer and no booking link: on its home and on its offer form. */
export const BOOKING_NUDGE = "Add a booking link so a site you meet can book a call in one click.";
export const BOOKING_NUDGE_PRESS = "Add a booking link";
export const BOOKING_URL_MAX = 300;
export const BOOKING_HOSTS = ["calendly.com", "cal.com", "calendar.app.google", "calendar.google.com", "outlook.office.com",
  "outlook.office365.com", "book.ms", "meetings.hubspot.com", "savvycal.com", "tidycal.com", "zcal.co", "koalendar.com",
  "calendar.zoho.com", "app.reclaim.ai", "chilipiper.com"] as const;
const hostWithoutWww = (host: string) => host.toLowerCase().replace(/^www\./, "");

/** The link as stored, or null when it is not one the rule accepts. `website` is the company's own, from its record. */
export function acceptedBookingUrl(value: unknown, website: unknown): string | null {
  if (typeof value !== "string") return null;
  const typed = value.trim();
  if (!typed || typed.length > BOOKING_URL_MAX) return null;
  let url: URL;
  try { url = new URL(typed); } catch { return null; }
  if (url.protocol !== "https:" || url.username || url.password || !url.hostname) return null;
  const host = hostWithoutWww(url.hostname);
  let own: string | null = null;
  if (typeof website === "string" && website.trim()) {
    try { own = hostWithoutWww(new URL(/^https?:\/\//i.test(website.trim()) ? website.trim() : `https://${website.trim()}`).hostname); }
    catch { own = null; }
  }
  const known = BOOKING_HOSTS.some(service => host === service || host.endsWith(`.${service}`));
  return known || (own !== null && host === own) ? url.href : null;
}

/**
 * The offer form's switch (owner, 2026-11-28): the company's Apply given in advance, under its response line, which the
 * form shows under the switch while it is on. Pressing it records `autoIntroduceStatementVersion`, which names the label
 * the company read and the response line its Apply is recorded under (`AUTO_INTRODUCE_STATEMENTS`). Changing a word of a
 * label means a new version.
 *
 * The first label (2026-11-28) was recorded under the response line's own version: it stays as the record for the
 * companies that switched it on, and their choice keeps acting.
 */
export const AUTO_INTRODUCE_LABEL = "Introduce me as soon as a site asks";
export const AUTO_INTRODUCE_LABEL_VERSION = "company-response-2026-11-25.1";
/** The label in the pages' "meet" words (owner, 2026-12-01), shown and recorded from now on. */
export const AUTO_MEET_LABEL = "Agree to meet as soon as a site asks";
export const AUTO_MEET_LABEL_VERSION = "agree-to-meet-switch-2026-12-01.1";
/**
 * The same label over the shorter response line (owner, 2026-12-01, "i approve"; `company-response-2026-12-01.1`), which
 * the form shows under the switch from now on. A switch saved under `AUTO_MEET_LABEL_VERSION` read the 2026-11-25 line,
 * and its Apply stays recorded under that line.
 */
export const AUTO_MEET_LABEL_2_VERSION = "agree-to-meet-switch-2026-12-01.2";
/** Each version the switch may be recorded under: the label the company read, and the response line of its Apply. */
export const AUTO_INTRODUCE_STATEMENTS: Readonly<Record<string, { label: string; responseVersion: string }>> = {
  [AUTO_INTRODUCE_LABEL_VERSION]: { label: AUTO_INTRODUCE_LABEL, responseVersion: "company-response-2026-11-25.1" },
  [AUTO_MEET_LABEL_VERSION]: { label: AUTO_MEET_LABEL, responseVersion: "company-response-2026-11-25.1" },
  [AUTO_MEET_LABEL_2_VERSION]: { label: AUTO_MEET_LABEL, responseVersion: "company-response-2026-12-01.1" },
};
export const AUTO_INTRODUCE_STATEMENT_VERSIONS: readonly string[] = Object.keys(AUTO_INTRODUCE_STATEMENTS);
/** The version the form shows and records now. */
export const AUTO_INTRODUCE_CURRENT_VERSION = AUTO_MEET_LABEL_2_VERSION;
export const AUTO_INTRODUCE_CURRENT_LABEL = AUTO_MEET_LABEL;
/**
 * The response line a switch recorded under `version` gives its Apply under, while an Apply may still be recorded under
 * that line (`acceptedResponseVersions`, the lines the answer form may send: `COMPANY_RESPONSE_FORM_STATEMENT_VERSIONS`);
 * else null, and the switch does not act. A newer line that shares the same leaves an earlier switch acting under the
 * line it read (owner, 2026-12-01: nobody is asked to agree again).
 */
export function autoIntroduceResponseVersion(version: unknown, acceptedResponseVersions: readonly string[]): string | null {
  const entry = typeof version === "string" ? AUTO_INTRODUCE_STATEMENTS[version] : undefined;
  return entry && acceptedResponseVersions.includes(entry.responseVersion) ? entry.responseVersion : null;
}
/**
 * Offered (owner, 2026-11-28: "yes" to the offer statement's sentence for it, "If you choose to be introduced as soon as
 * a site asks, we do that without asking you again."; in `.3`, "to agree to meet"; in `.4`, "with 'Agree to meet as
 * soon as a site asks' on, the site's request is enough"). The form, the save and
 * `autoIntroduceAgreement` read this one value; the tests pin the behaviour with it on and with it off.
 */
let autoIntroduceOffered = true;
export const autoIntroduceIsOffered = (): boolean => autoIntroduceOffered;
export function setAutoIntroduceOfferedForTests(offered: boolean): void { autoIntroduceOffered = offered; }
/** The tag beside the company's name on the site's card, when its switch is on. */
export const INTRODUCES_AT_ONCE_TAG = "Agrees to meet at once";

/** On the company's job page, while the site's request waits. */
export const PILOT_REQUEST_BANNER = "The site asked for your deployment offer.";
export const pilotRequestAskedLine = (atIso: string) => `Your terms when it asked, ${pilotDate(atIso)}`;
export const PILOT_CONFIRM_LABEL = "Confirm";
export const PILOT_CONFIRM_OTHER_ANSWERS = "Or answer below.";
export const PILOT_COMPANY_CONFIRMED_PENDING = "Confirmed. We are emailing you and the site each other's contact details.";
export const pilotCompanyConfirmedLine = (atIso: string) => `Agreed to meet on ${pilotDate(atIso)}. We emailed you and the site each other's contact details.`;
export const PILOT_COMPANY_QUESTION = "You asked a question. You can still confirm.";
export const PILOT_COMPANY_DECLINED = "You said not a fit. You can still confirm.";
/** The introduction could not be made after the company confirmed: its application stands, and the site can accept it. */
export const PILOT_COMPANY_REFUSAL_SENTENCES: Readonly<Record<string, string>> = {
  statement_not_current: "The site's details changed after it asked, so it has to accept you again.",
  not_listed: "The job is not in front of deployment companies right now.",
  already_introduced: "You and the site already agreed to meet.",
  company_not_approved: "Your company cannot agree to meet a site right now.",
  answer_changed: "Your application changed while it was being saved.",
  not_interested: "Your application was not on record.",
  consent_missing: "Your application was not on record.",
};
/** `final`: the site cannot accept again (`CompanyPilotRequest.final`), so the line does not say it can. */
export const pilotCompanyRefusedLine = (reason: string | undefined, final = false) =>
  `Your application is saved, but your agreement to meet did not go through. ${PILOT_COMPANY_REFUSAL_SENTENCES[reason ?? ""]
    ?? "It could not go ahead."}${final ? "" : " The site can still accept your application."}`;
export const PILOT_CONFIRM_FAILED = "We could not save your confirmation just now. Try again shortly.";

/** The company's own press on a job that fits its offer (Part 1, owner 2026-11-28): it sends the offer first. */
export const PILOT_OFFER_FITS_HEADING = "This job fits your deployment offer.";
export const SEND_OFFER_LABEL = "Send my offer";
export const PILOT_OFFER_SENT_HEADING = "You sent your offer.";
export const pilotOfferSentLine = (atIso: string) => `Sent ${pilotDate(atIso)}. Waiting for the site.`;
export const PILOT_COMPANY_QUESTION_SENT = "You asked a question. You can send your offer again.";
export const PILOT_COMPANY_DECLINED_SENT = "You said not a fit. You can send your offer again.";
export const PILOT_SEND_FAILED = "We could not send your offer just now. Try again shortly.";
/** Why a sent offer was refused, each in one short sentence. */
export const PILOT_SEND_REFUSALS = ["company_not_approved", "no_offer", "not_listed", "withdrawn", "offer_does_not_fit",
  "already_introduced"] as const;
export type PilotSendRefusal = (typeof PILOT_SEND_REFUSALS)[number];
export const PILOT_SEND_REFUSAL_SENTENCES: Readonly<Record<PilotSendRefusal, string>> = {
  company_not_approved: "Your company cannot send an offer right now.",
  no_offer: "Publish your deployment offer in Settings first.",
  not_listed: "The job is not in front of deployment companies right now.",
  withdrawn: "The site withdrew this job.",
  offer_does_not_fit: "This job does not fit your deployment offer.",
  already_introduced: "You and the site already agreed to meet.",
};

/** The company's job list: a small tag on a card, from its own offer and what happened on that job. */
export const OFFER_TAGS = ["fits", "asked", "sent", "introduced"] as const;
export type OfferTag = (typeof OFFER_TAGS)[number];
export const OFFER_TAG_LABELS: Readonly<Record<OfferTag, string>> = {
  fits: "Fits your offer", asked: "Asked for your offer", sent: "You sent your offer", introduced: "Agreed to meet",
};
/** The Find jobs filter says what the card's tag says (owner, 2026-12-01). */
export const OFFER_FIT_FILTER_LABEL = OFFER_TAG_LABELS.fits;

/** The company's job page: the site's request, as the company reads it. Nothing of the site. */
export interface CompanyPilotRequest {
  state: PilotRequestState;
  /** When the site asked, or agreed to meet on the offer this company sent. */
  requestedAtIso?: string;
  /** When this company sent its offer to the job, only when it sent it first. */
  offeredAtIso?: string;
  origin?: "company";
  terms: PilotOfferTerms;
  /** With `refused`: why the introduction was not made (`requestIntroduction`'s reason). */
  refusal?: string;
  /** With `refused`: the introduction was cancelled for a reason it cannot be made again after; the site has no button. */
  final?: true;
  introducedAtIso?: string;
  decidedAtIso?: string;
}

/**
 * The email to the company: no figure, no site detail, the job's one-use link. Its subject names the job by its one title
 * for companies (`server/utils/companyJobTitle.ts`; owner-approved 2026-11-30, C2-8), never a company and never the
 * site's city or state; `PILOT_REQUEST_EMAIL_SUBJECT` alone only when the job has no title to give.
 */
export const PILOT_REQUEST_EMAIL_SUBJECT = "A site asked for your deployment offer";
export const pilotRequestEmailSubject = (title: string | null | undefined) =>
  title?.trim() ? `A site asked for your offer: ${title.trim()}` : PILOT_REQUEST_EMAIL_SUBJECT;
/** The kinds an offer takes, as its company's Settings lists them ("Palletizing, Pick and place"). */
export const offerKindsInWords = (kinds: readonly OfferJobType[]) => kinds.map(kind => PILOT_OFFER_JOB_TYPE_LABELS[kind]).join(", ");
/**
 * The first line of the request and of its reminder (C2-8): which job, by its title, and which of the company's offers
 * (up to three), the one the site asked for, by its kinds. "Job: Stack sealed cartons. Your offer: Palletizing."
 */
export function pilotRequestAboutLine(title: string | null | undefined, kinds: readonly OfferJobType[]): string | null {
  const job = title?.trim().replace(/[.]+$/u, "");
  const parts = [...(job ? [`Job: ${job}.`] : []), ...(kinds.length ? [`Your offer: ${offerKindsInWords(kinds)}.`] : [])];
  return parts.length ? parts.join(" ") : null;
}
export const PILOT_REQUEST_EMAIL_BODY = "A site asked for the deployment offer you publish on Fullshift. Open the job to confirm, ask a "
  + "question or say it is not a fit. The terms are on the job's page.";
export const PILOT_REQUEST_EMAIL_LINE = "You get this email because you published a deployment offer. You can pause your offer in Settings.";
/**
 * The site's request waits on the company (owner-approved 2026-11-30, finding X-5): one reminder to the company 3 days
 * after the request, and 14 days after it, still unanswered, the request ends (`server/utils/pilotRequestWaits.ts`).
 */
export const PILOT_REQUEST_REMINDER_AFTER_DAYS = 3;
export const PILOT_REQUEST_ENDS_AFTER_DAYS = 14;
/** The one reminder to the company: no figure, no site detail, the job's one-use link; its subject names the job (C2-8). */
export const PILOT_REQUEST_REMINDER_SUBJECT = "A site is waiting to hear from you";
export const pilotRequestReminderSubject = (title: string | null | undefined) =>
  title?.trim() ? `${PILOT_REQUEST_REMINDER_SUBJECT}: ${title.trim()}` : PILOT_REQUEST_REMINDER_SUBJECT;
const emailDay = (atIso: string) => new Date(atIso).toLocaleDateString("en-US", { month: "long", day: "numeric", timeZone: "UTC" });
export const pilotRequestReminderBody = (requestedAtIso: string, endsAtIso: string) => `A site asked for your deployment offer on `
  + `${emailDay(requestedAtIso)} and is waiting to hear from you. Open the job to confirm, ask a question or say it is not a fit. `
  + `If you do not answer by ${emailDay(endsAtIso)}, the request ends.`;

/** Which of the site's size answers fit under a size limit, and which hours answers meet an hours limit (by order). */
export const SIZE_ORDER: readonly string[] = JOB_FACT_CHOICES.size.map(choice => choice.code).filter(code => code !== "unsure");
export const HOURS_ORDER: readonly string[] = JOB_FACT_CHOICES.hours.map(choice => choice.code).filter(code => code !== "unsure");
/** The site's rate answers, smallest first: what the smallest-job limit is read against. */
export const RATE_ORDER: readonly string[] = JOB_FACT_CHOICES.perHour.map(choice => choice.code).filter(code => code !== "unsure");
