import { useEffect, useId, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { ExternalLink, Plus, X } from "lucide-react";
import { Link } from "wouter";
import { AppShell } from "@/components/blueprint/app/AppShell";
import { SEO } from "@/components/SEO";
import { useAuth } from "@/contexts/AuthContext";
import { withFirebaseAuthHeaders } from "@/lib/firebaseAuthHeaders";
import { withCsrfHeader } from "@/lib/csrf";
import { CHARGE_MODELS, CHARGE_MODEL_LABELS, COMPANY_RESPONSE_STATEMENT, COMPANY_START_LABELS,
  COMPANY_START_WINDOWS, ESTIMATE_LABEL, type ChargeModel, type CompanyStartWindow } from "@/lib/companyResponses";
import { typedEstimate } from "@/pages/CompanyJob";
import { CompanyMark } from "@/components/site/CompanyMark";
import { websiteHost } from "@/lib/companyMark";
import {
  AUTO_INTRODUCE_CURRENT_LABEL, AUTO_INTRODUCE_CURRENT_VERSION, autoIntroduceIsOffered, BOOKING_LINK_HINT, BOOKING_NUDGE, BOOKING_NUDGE_PRESS, BOOKING_LINK_LABEL, BOOKING_LINK_REFUSED, BOOKING_URL_MAX, PILOT_HOURS_LIMITS, PILOT_HOURS_LIMIT_LABELS, PILOT_OFFER_FORM_HEADING, PILOT_OFFER_FORM_LEAD, PILOT_OFFER_JOB_TYPES,
  PILOT_OFFER_JOB_TYPE_LABELS, PILOT_OFFER_MARK_LINE, PILOT_OFFER_NONE_YET, PILOT_OFFER_PAUSED, PILOT_OFFER_PUBLISHED, PILOT_SIZE_LIMITS,
  PILOT_RATE_LIMITS, PILOT_RATE_LIMIT_LABELS, PAYS_ONCE_AT_RATE_COMPANY, type PilotRateLimit,
  PILOT_SIZE_LIMIT_LABELS, PILOT_WEEKS_MAX, PILOT_WEEKS_MIN, SITE_PROVIDES, SITE_PROVIDES_LABELS, US_STATE_CODES, US_STATE_NAMES,
  acceptedBookingUrl, pilotOfferStatementLists, type OfferJobType, type PilotHoursLimit, type PilotOfferView, type PilotSizeLimit,
  type SiteProvides, PAYS_AS, PILOT_PAY_KINDS, SET_UP_AS, type PilotPayKind, FLEET_MAX, FLEET_MIN_DAYS_MAX, FLEET_RATE_AS, FLEET_RATE_KEYS,
  FLEET_RUNS, FLEET_RUN_LABELS, FLEET_TEXT_MAX, sanitizeFleet, type FleetRateKey, type FleetRobot, type FleetRun, type PilotOfferTerms,
  type PilotSitePays,
} from "@/lib/pilotOffers";
import { robotSuggestionNamed, robotSuggestionsFor, type RobotSuggestion } from "@/lib/robotSuggestions";
import { OfferCardFace } from "@/components/site/PilotOffers";
import {
  PAST_WORK_LINE_MAX_CHARS, PAST_WORK_MAX, PAST_WORK_URL_MAX_CHARS, PAST_WORK_YEAR_MIN, PAST_WORK_YEAR_REFUSED, PROFILE_REFUSAL_SENTENCES,
  ROBOT_KINDS_SHOWN, ROBOT_KIND_LABELS, ROBOT_MODEL_MAX_CHARS, acceptedOwnSiteUrl, companyPagePath, pastWorkYearOk,
  offerRobotKinds, robotKindsOf, type RobotKind,
} from "@/lib/companyProfiles";
import { RobotIcon } from "@/components/site/RobotDrawing";
import { JobDrawing } from "@/components/site/TaskThumbnail";
import { offerJobTypeDrawing } from "@/lib/jobDrawings";
import { CompanyStatementsBlock } from "@/components/workspace/CompanyStatementsBlock";
import { sanitizeStandsBehind, type StandsBehind } from "@/lib/standsBehind";
import { OFFER_DRAFTED_NOTE, OFFER_DRAFT_BUTTON, OFFER_DRAFT_FAILURES, OFFER_DRAFT_LEAD, OFFER_DRAFT_MONEY_NOTE, OFFER_DRAFT_SOURCE_LABEL,
  isOfferDraftFailure, type OfferDraft, type OfferDraftFailure } from "@/lib/offerDraft";
import "@/components/workspace/offer-form.css";

/** The form's own words. */
export const PILOT_FORM_SAVED = "Saved.";
export const PILOT_FORM_FAILED = "Your deployment offer could not be saved just now. Try again.";
export const PILOT_FORM_LOAD_FAILED = "Your deployment offer could not be loaded. Reload the page to try again.";
export const PILOT_FORM_PAYS_INVALID = "Enter what the site pays in US dollars, such as 1,200, with the lower amount first, or choose Nothing.";
export const PILOT_FORM_SET_UP_INVALID = "Enter the one-time set-up in US dollars, such as 10,000, or leave it empty.";
export const PILOT_FORM_SET_UP_LABEL = "One-time set-up, in US dollars (optional)";
/**
 * "Your robots" (an option for the owner, 2026-12-06: "we dont need to reinvent the wheel here - just copy the ui/ux of how
 * robowork does it"): RoboWork's "Robot Fleet" step in Blueprint's own words. A card per robot, up to five, none needed:
 * its name with suggestions, its maker and kind when typed, its rates, its minimum booking and how it works. The robots'
 * rates are the offer's price unless the company charges another way, under one closed fold beneath the cards.
 */
export const ROBOTS_LEGEND = "Your robots";
export const ROBOTS_HINT = "Optional, up to 5. Anyone can see their names and kinds on your company page. Rates, minimum booking and how each works are shown only to sites whose job fits.";
export const ADD_ROBOT_LABEL = "Add a robot";
export const ROBOT_NAME_LABEL = "Robot name";
export const ROBOT_NAME_PLACEHOLDER = "Search or type a name, such as Digit";
export const ROBOT_MAKER_LABEL = "Maker (optional)";
export const ROBOT_KIND_FIELD_LABEL = "Kind of robot";
export const ROBOT_KIND_CHOOSE = "Choose a kind";
export const ROBOT_CHANGE_LABEL = "Change";
export const RATES_LEGEND = "Rates, in US dollars (optional)";
export const RATE_FIELD_LABELS: Readonly<Record<FleetRateKey, string>> = { hour: "Hourly", day: "Daily", week: "Weekly", month: "Monthly" };
export const MIN_DAYS_LABEL = "Minimum booking, in days (optional)";
export const RUNS_LEGEND = "How it works (optional)";
/** On a card while the company charges another way: the rates stay in the form, unsaved and unseen. */
export const RATES_SET_ELSEWHERE = "You charge another way below, so sites see that and not this robot's rates.";
export const ROBOT_RATE_INVALID = "Enter each rate in US dollars, such as 120, or leave it empty.";
export const ROBOT_MIN_DAYS_INVALID = `Enter the minimum booking in whole days from 1 to ${FLEET_MIN_DAYS_MAX}, beside a rate, or leave it empty.`;
export const ROBOT_KIND_REQUIRED = "Choose the kind of each robot you named.";
export const ROBOT_NAME_INVALID = `Name each robot and its maker in up to ${FLEET_TEXT_MAX} characters, without < or >.`;
export const CHARGE_OTHER_WAY = "Charge another way";
export const CHARGE_OTHER_WAY_HINT = "Instead of your robots' rates: nothing, one amount in total, an amount each month or per item";
/** The ways the site pays, as the fold names them: the robots' rates first, then the four ways from before. */
export type PayChoice = "robots" | "nothing" | PilotPayKind;
export const PILOT_PAY_CHOICE_LABELS: Readonly<Record<PayChoice, string>> = {
  robots: "Use my robots' rates above", nothing: "Nothing", once: "A one-time amount", monthly: "An amount each month",
  per_item: "An amount per item (a pick, a meal, a folded piece)",
};
/** RoboWork's "Here's how businesses will find you", in its place on the form: the site's own card, drawn from the form. */
export const OFFER_PREVIEW_TITLE = "How a site whose job fits sees this offer";
export const OFFER_PREVIEW_HINT = "Your company page shows only your robots' names and kinds.";
export const OFFER_PREVIEW_ROBOTS_LATER = "Sites see your robots with this offer once you save a change to it.";
export const PILOT_FORM_KINDS_REQUIRED = "Choose at least one kind of job you take.";
export const PILOT_FORM_STATES_REQUIRED = "Choose at least one state, or every US state.";
/** Spec 10: the blocks under the offer's own fields, and the company's own page. */
export const JOB_KINDS_LEGEND = "Jobs you take";
export const JOB_KINDS_HINT = "Choose at least one.";
export const PAST_WORK_LEGEND = "Past work (optional)";
export const PAST_WORK_HINT = "Jobs you have done, on Blueprint or on your own. Say what the job was, not who it was for. Sites see it as your own claim.";
export const ADD_PAST_WORK_LABEL = "Add past work";
export const REMOVE_LABEL = "Remove";
export const PAST_WORK_LINE_LABEL = "What you did, in one line";
export const PAST_WORK_LINK_FIELD = "Link on your website (optional)";
export const YOUR_PAGE_LINK = "See your company page";
/** The fold over every field but the one required and the switch (owner, 2026-11-30; friction audit C-11). */
export const MORE_ABOUT_OFFER = "More about your offer (optional)";
/**
 * Beside Publish when a company saves a changed offer while "Agree to meet as soon as a site asks" is on (owner,
 * 2026-12-02: remove friction): checked, the same save records the switch again for the offer as changed, under the
 * switch's own version and words (the label and the response line shown under it above); unchecked, the switch turns off.
 */
export const KEEP_AGREEING_LABEL = "Keep agreeing to meet as soon as a site asks";
export const AUTO_MEET_TURNED_OFF = "Saved. \u201cAgree to meet as soon as a site asks\u201d is off now: a site that asks waits for your Confirm.";
/** Up to three offers, one per kind of job (owner, 2026-11-30): the list over the form, and its one line for offers 2 and 3. */
export const OFFERS_NAV_LABEL = "Your deployment offers";
export const ADD_ANOTHER_OFFER = "Add another offer";
export const OFFER_COMPANY_FIELDS_LINE = "Your booking link and past work are on offer 1, and go with each of your offers.";
/** The fold's groups (owner, 2026-12-01: "tidied"). */
export const MORE_GROUP_LIMITS = "What this offer takes";
export const MORE_GROUP_TERMS = "Your terms";
export const MORE_GROUP_COMPANY = "About your company";
export const MORE_GROUP_COMPANY_HINT = "Said once, here on offer 1, and shown with each of your offers.";
/** The parts of the fold a link from the company's home can open (`CompanyHome`'s checklist). */
const FOLDED_TARGETS = ["more", "booking-link", "past-work"];
const MAX_OFFERS = 3;
type OfferLine = { index: number; published: boolean; kinds: OfferJobType[] };
/** The offer the address names (`?offer=2` or `3`), else offer 1. */
function offerIndexOfAddress(): 1 | 2 | 3 {
  const named = typeof window === "undefined" ? null : new URLSearchParams(window.location.search).get("offer");
  return named === "2" ? 2 : named === "3" ? 3 : 1;
}
const offerPath = (index: number) => index === 1 ? "/settings/deployment-offer" : `/settings/deployment-offer?offer=${index}`;

/** The smallest job an offer takes, and its own payment term (owner-approved, 2026-11-30). */
export const SMALLEST_JOB_LEGEND = "Smallest job you take";
export const SMALLEST_JOB_RATE_LABEL = "How often the job is done";
export const SMALLEST_JOB_HINT = "A job below this does not fit your offer.";
export const PAYS_ONCE_AT_RATE_HINT = "A site whose job fits reads: You pay only once it runs at the agreed rate.";

type PastWorkDraft = { kind: OfferJobType; robot: RobotKind; year: string; line: string; url: string };

/** One robot's card as typed. `custom`: its maker and kind are shown as fields, not as the line a suggestion filled. */
export type RobotCard = { name: string; maker: string; kind: RobotKind | ""; rates: Record<FleetRateKey, string>; minDays: string;
  runs: FleetRun[]; custom: boolean };
const NO_RATES: Record<FleetRateKey, string> = { hour: "", day: "", week: "", month: "" };
export const newRobotCard = (): RobotCard => ({ name: "", maker: "", kind: "", rates: { ...NO_RATES }, minDays: "", runs: [], custom: false });

export type Draft = {
  kinds: OfferJobType[]; maxKg: string; maxSide: PilotSizeLimit | ""; minHours: PilotHoursLimit | ""; minRate: PilotRateLimit | "";
  paysOnceAtRate: boolean;
  allStates: boolean; states: string[]; weeks: string; pays: PayChoice; low: string; high: string; setUp: string;
  siteProvides: SiteProvides[]; earliestStart: CompanyStartWindow; afterPilot: ChargeModel; autoIntroduce: boolean;
  bookingUrl: string; robots: RobotCard[]; companyRobots: RobotKind[]; pastWork: PastWorkDraft[];
};
export const EMPTY: Draft = { kinds: [], maxKg: "", maxSide: "", minHours: "", minRate: "", paysOnceAtRate: false, allStates: true, states: [], weeks: "4", pays: "robots",
  low: "", high: "", setUp: "", siteProvides: [], earliestStart: "within_month", afterPilot: "undecided", autoIntroduce: false, bookingUrl: "",
  robots: [], companyRobots: [], pastWork: [] };

const cardOfRobot = (robot: FleetRobot): RobotCard => {
  const known = robot.name ? robotSuggestionNamed(robot.name, robot.maker ?? "") : null;
  return { name: robot.name ?? "", maker: robot.maker ?? "", kind: robot.kind,
    rates: Object.fromEntries(FLEET_RATE_KEYS.map(key => [key, robot.rates?.[key] === undefined ? "" : String(robot.rates[key])])) as Record<FleetRateKey, string>,
    minDays: robot.minDays === undefined ? "" : String(robot.minDays), runs: robot.runs ?? [],
    custom: !known || known.maker !== (robot.maker ?? "") || known.kind !== robot.kind };
};
/**
 * The cards of an offer saved before it had its own robots: each model name (offer 1) a card, with the kind a suggestion
 * of that name has, else the next of the offer's kinds not yet used; each kind left over a card with no name. A model whose
 * kind is not known keeps its card with the kind to choose; it is saved as before, as a model name.
 */
function cardsOfOldOffer(kinds: RobotKind[], models: string[]): RobotCard[] {
  const left = [...kinds];
  const cards = models.slice(0, FLEET_MAX).map(name => {
    const known = robotSuggestionNamed(name);
    const kind: RobotKind | "" = known ? known.kind : left[0] ?? "";
    const at = kind ? left.indexOf(kind) : -1;
    if (at >= 0) left.splice(at, 1);
    return { ...newRobotCard(), name, kind, maker: known?.maker ?? "", custom: !known };
  });
  return [...cards, ...left.slice(0, Math.max(0, FLEET_MAX - cards.length)).map(kind => ({ ...newRobotCard(), kind, custom: true }))];
}

function draftOf(offer: PilotOfferView | null): Draft {
  if (!offer) return EMPTY;
  const pays = offer.terms.sitePays;
  return { kinds: offer.kinds, maxKg: offer.limits.maxKg === null ? "" : String(offer.limits.maxKg), maxSide: offer.limits.maxSide ?? "",
    minHours: offer.limits.minHours ?? "", minRate: offer.limits.minRate ?? "", paysOnceAtRate: offer.terms.paysOnceAtRate === true,
    allStates: offer.limits.states === "all_us",
    states: offer.limits.states === "all_us" ? [] : offer.limits.states, weeks: String(offer.terms.weeks),
    // Nothing reads as the robots' rates with none given, which saves as nothing.
    pays: pays.kind === "nothing" || pays.kind === "by_robot" ? "robots" : pays.kind,
    low: pays.kind === "nothing" || pays.kind === "by_robot" ? "" : String(pays.low),
    high: pays.kind === "nothing" || pays.kind === "by_robot" ? "" : String(pays.high),
    setUp: pays.kind !== "nothing" && pays.setUp !== undefined ? String(pays.setUp) : "",
    siteProvides: offer.terms.siteProvides, earliestStart: offer.terms.earliestStart, afterPilot: offer.terms.afterPilot,
    autoIntroduce: offer.autoIntroduce === true, bookingUrl: offer.bookingUrl ?? "",
    // The offer's robots as cards; an offer saved before had its robots by kind (owner, 2026-12-01) and the company's
    // model names on offer 1. The company's own robots as saved before offers had their own are sent back unchanged with
    // offer 1, so an offer that has not said its own still reads them (`offerRobotKinds`).
    robots: offer.terms.fleet?.length ? offer.terms.fleet.map(cardOfRobot)
      : cardsOfOldOffer(offerRobotKinds({ robotKinds: offer.robotKinds }, offer.robots), offer.robots?.models ?? []),
    companyRobots: robotKindsOf(offer.robots?.kinds),
    pastWork: (offer.pastWork ?? []).map(entry => ({ kind: entry.kind, robot: entry.robot, year: String(entry.year), line: entry.line,
      url: entry.url ?? "" })) };
}
/**
 * A draft from the company's own website (`offerDraft.ts`) laid over the form: only the kinds of job, the robot cards (a name,
 * and the kind and maker where the website's words say them; every rate and money field as a new card has it), the
 * heaviest item and the states. Anything already chosen stays; nothing else of the form changes.
 */
export function applyOfferDraft(form: Draft, found: OfferDraft): Draft {
  const next: Draft = { ...form };
  const kinds = found.kinds.map(item => item.kind).filter((kind): kind is OfferJobType => (PILOT_OFFER_JOB_TYPES as readonly string[]).includes(kind));
  if (kinds.length) next.kinds = PILOT_OFFER_JOB_TYPES.filter(kind => form.kinds.includes(kind) || kinds.includes(kind));
  const named = new Set(form.robots.map(card => words(card.name).toLowerCase()).filter(Boolean));
  const cards = found.robots.filter(robot => !named.has(words(robot.name).toLowerCase())).map((robot): RobotCard => {
    const kind = robotKindsOf([robot.kind])[0] ?? "";
    const maker = robot.maker ?? "";
    const known = robotSuggestionNamed(robot.name, maker);
    return { ...newRobotCard(), name: robot.name, maker, kind, custom: !known || known.maker !== maker || known.kind !== kind };
  });
  if (cards.length) next.robots = [...form.robots, ...cards].slice(0, Math.max(form.robots.length, FLEET_MAX));
  if (found.maxKg) next.maxKg = String(found.maxKg.value);
  if (found.states) {
    next.allStates = found.states.all;
    next.states = found.states.all ? [] : US_STATE_CODES.filter(code => found.states!.codes.includes(code));
  }
  return next;
}
const newPastWork = (kinds: OfferJobType[]): PastWorkDraft => ({ kind: kinds[0] ?? "pick_and_place", robot: "arm",
  year: String(new Date().getFullYear()), line: "", url: "" });
const toggled = <T,>(list: T[], item: T) => list.includes(item) ? list.filter(entry => entry !== item) : [...list, item];
const words = (value: string) => value.normalize("NFKC").replace(/\s+/g, " ").trim();
/** The cards that say anything: a name or a kind. */
const cardsSaid = (cards: RobotCard[]) => cards.filter(card => words(card.name) || card.kind);
const ratesTyped = (card: RobotCard) => FLEET_RATE_KEYS.some(key => card.rates[key].trim());
/** How the site pays as saved: the robots' rates with none typed is nothing. */
const paysSaved = (draft: Draft): "nothing" | "by_robot" | PilotPayKind => draft.pays === "robots"
  ? (cardsSaid(draft.robots).some(ratesTyped) ? "by_robot" : "nothing") : draft.pays;
/** The robots as the revision reads them, to see a changed offer: each card's words, kind, rates (when they are the price) and the rest. */
const robotsKey = (draft: Draft) => cardsSaid(draft.robots).map(card => [words(card.name), words(card.maker), card.kind,
  paysSaved(draft) === "by_robot" ? FLEET_RATE_KEYS.map(key => card.rates[key].trim()) : [], paysSaved(draft) === "by_robot" ? card.minDays.trim() : "",
  FLEET_RUNS.filter(run => card.runs.includes(run))]);
/** What of a draft makes the offer's revision (`pilotOfferRevision`: its kinds, limits and terms), to see a changed offer. */
const termsKey = (draft: Draft) => {
  const pays = paysSaved(draft);
  const ranged = pays !== "nothing" && pays !== "by_robot";
  return JSON.stringify([[...draft.kinds].sort(), draft.maxKg.trim(), draft.maxSide, draft.minHours, draft.minRate,
    draft.paysOnceAtRate, draft.allStates, draft.allStates ? [] : [...draft.states].sort(), draft.weeks.trim(), pays,
    ranged ? draft.low.trim() : "", ranged ? draft.high.trim() : "", pays === "nothing" ? "" : draft.setUp.trim(), [...draft.siteProvides].sort(),
    draft.earliestStart, draft.afterPilot, robotsKey(draft)]);
};

/**
 * What the site pays and the offer's robots as the save sends them, or the sentence that says what to fix. `lenient`, for
 * the preview: a figure not well formed is left out, never refused.
 */
export function pricingOf(draft: Draft, lenient = false): { sitePays: PilotSitePays; fleet: FleetRobot[] | undefined } | { error: string } {
  const pays = paysSaved(draft);
  const cards = cardsSaid(draft.robots);
  const priced = pays === "by_robot";
  const robots: FleetRobot[] = [];
  for (const card of cards) {
    if (!card.kind) { if (lenient) continue; return { error: ROBOT_KIND_REQUIRED }; }
    const rates: Partial<Record<FleetRateKey, number>> = {};
    if (priced) for (const key of FLEET_RATE_KEYS) {
      const typed = card.rates[key].trim();
      if (!typed) continue;
      const rate = typedEstimate(FLEET_RATE_AS[key], typed, typed);
      if (rate && rate !== "invalid") rates[key] = rate.lowUsd;
      else if (!lenient) return { error: ROBOT_RATE_INVALID };
    }
    const minTyped = priced ? card.minDays.normalize("NFKC").trim() : "";
    const minDays = /^\d{1,3}$/.test(minTyped) ? Number(minTyped) : NaN;
    const minOk = minTyped && Number.isInteger(minDays) && minDays >= 1 && minDays <= FLEET_MIN_DAYS_MAX && Object.keys(rates).length > 0;
    if (minTyped && !minOk && !lenient) return { error: ROBOT_MIN_DAYS_INVALID };
    const name = words(card.name).slice(0, FLEET_TEXT_MAX), maker = words(card.maker).slice(0, FLEET_TEXT_MAX);
    robots.push({ ...(name ? { name } : {}), ...(maker && name ? { maker } : {}), kind: card.kind,
      ...(Object.keys(rates).length ? { rates } : {}), ...(minOk ? { minDays } : {}),
      ...(card.runs.length ? { runs: FLEET_RUNS.filter(run => card.runs.includes(run)) } : {}) });
  }
  const sane = robots.length ? sanitizeFleet(robots, priced && robots.some(robot => robot.rates)) : undefined;
  if (sane === null && !lenient) return { error: ROBOT_NAME_INVALID };
  const fleet = sane ?? undefined;
  let setUp: number | undefined;
  if (pays !== "nothing" && draft.setUp.trim()) {
    const typed = typedEstimate(SET_UP_AS, draft.setUp, draft.setUp);
    if (typed && typed !== "invalid") setUp = typed.lowUsd;
    else if (!lenient) return { error: PILOT_FORM_SET_UP_INVALID };
  }
  const extra = setUp !== undefined ? { setUp } : {};
  if (pays === "nothing") return { sitePays: { kind: "nothing" }, fleet };
  if (pays === "by_robot") return fleet?.some(robot => robot.rates) ? { sitePays: { kind: "by_robot", ...extra }, fleet }
    : lenient ? { sitePays: { kind: "nothing" }, fleet: fleet?.map(({ rates: _r, minDays: _m, ...robot }) => robot) } : { error: ROBOT_RATE_INVALID };
  const range = typedEstimate(PAYS_AS[pays], draft.low, draft.high);
  if (range === null || range === "invalid") return lenient ? { sitePays: { kind: "nothing" }, fleet } : { error: PILOT_FORM_PAYS_INVALID };
  return { sitePays: { kind: pays, low: range.lowUsd, high: range.highUsd, ...extra }, fleet };
}

/**
 * "Your deployment offer" (owner, 2026-11-28), one press from the company's home (`/app`) and from its Settings: up to
 * three standing offers, one per kind of job (owner, 2026-11-30), each published, edited or paused on its own (`?offer=2`). Only "Jobs you take" is needed; every other field is folded under "More
 * about your offer (optional)", with its default, and Publish follows the one required field (owner, 2026-11-30; C-10, C-11).
 * Closed choices and numbers only. The statement under the buttons is recorded with the offer. One switch, off by default,
 * right under "Jobs you take" (owner, 2026-12-02): "Agree to meet as soon as a site asks", with the company's response line
 * under it while it is on, word for word. Saving a changed offer while it is on asks beside Publish, checked, whether to
 * keep agreeing (`KEEP_AGREEING_LABEL`), so the switch never stops silently.
 */
export const PILOT_OFFER_SEO_TITLE = "Your deployment offer | Blueprint";
export const PILOT_OFFER_SEO_DESCRIPTION = "Your company's deployment offers, up to three: the kinds of job each takes, where it works and its own terms. A site whose job fits one sees it on its job page.";

export default function PilotOfferSettings() {
  const { currentUser } = useAuth();
  const [state, setState] = useState<"loading" | "ready" | "error" | "refused">("loading");
  const [refusal, setRefusal] = useState("");
  const [offer, setOffer] = useState<PilotOfferView | null>(null);
  const [statement, setStatement] = useState<{ version: string; text: string } | null>(null);
  const [website, setWebsite] = useState<string | null>(null);
  // The company's name and website as a site sees them beside its offer, with its mark (owner, 2026-11-28).
  const [company, setCompany] = useState<{ name: string; website: string | null } | null>(null);
  // The company's own website icon as sites see it, loaded with the sign-in and shown from memory (never its server).
  const [markSrc, setMarkSrc] = useState<string | null>(null);
  // The company's own standing statements, from the same read, for their own block (spec 2026-12-09).
  const [standsBehind, setStandsBehind] = useState<StandsBehind>({});
  const [draft, setDraft] = useState<Draft>(EMPTY);
  // Which of the company's up to three offers this form edits, and each in one line (owner, 2026-11-30).
  const [index] = useState(offerIndexOfAddress);
  const [offers, setOffers] = useState<OfferLine[]>([]);
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);
  // "Keep agreeing to meet as soon as a site asks", beside Publish while it is asked (`keepAsked`): checked by default.
  const [keepAgreeing, setKeepAgreeing] = useState(true);
  // "Draft my offer from our website" (spec 2026-12-09, part C): what was drafted, for its source lines, or why not.
  const [drafted, setDrafted] = useState<OfferDraft | null>(null);
  const [draftFailure, setDraftFailure] = useState<OfferDraftFailure | null>(null);
  const [drafting, setDrafting] = useState(false);
  // Every field but "Jobs you take" sits folded under `MORE_ABOUT_OFFER`; anything said about one of them opens it.
  const more = useRef<HTMLDetailsElement>(null);
  const openMore = () => { if (more.current) more.current.open = true; };
  // "Charge another way", beneath the robots: closed while the robots' rates are the price.
  const charge = useRef<HTMLDetailsElement>(null);
  const openCharge = () => { if (charge.current) charge.current.open = true; };
  useEffect(() => {
    if (!currentUser) return;
    let active = true;
    let objectUrl: string | null = null;
    (async () => {
      const response = await fetch(index > 1 ? `/api/site-worlds/pilot-offer?offer=${index}` : "/api/site-worlds/pilot-offer",
        { headers: await withFirebaseAuthHeaders(currentUser) });
      const body = await response.json().catch(() => null);
      if (!active) return;
      if (!response.ok) { setRefusal(typeof body?.error === "string" ? body.error : PILOT_FORM_LOAD_FAILED); setState("refused"); return; }
      setOffer(body?.offer ?? null); setDraft(draftOf(body?.offer ?? null)); setStatement(body?.statement ?? null);
      setOffers(Array.isArray(body?.offers) ? body.offers.filter((line: OfferLine) => Number.isInteger(line?.index) && Array.isArray(line.kinds)) : []);
      setWebsite(typeof body?.website === "string" ? body.website : null);
      setCompany(typeof body?.company?.name === "string" && body.company.name.trim() ? { name: body.company.name,
        website: typeof body.company.website === "string" ? body.company.website : null } : null);
      setStandsBehind(sanitizeStandsBehind(body?.standsBehind));
      setState("ready");
      const digest = typeof body?.mark?.digest === "string" && /^[a-f0-9]{64}$/.test(body.mark.digest) ? body.mark.digest : null;
      if (digest && typeof URL.createObjectURL === "function") {
        // Any failure leaves the initials.
        const image = await withFirebaseAuthHeaders(currentUser)
          .then(headers => fetch(`/api/site-worlds/pilot-offer/mark?v=${digest}`, { headers }))
          .then(reply => reply.ok && (reply.headers.get("content-type") ?? "").startsWith("image/png") ? reply.blob() : null).catch(() => null);
        if (active && image) { objectUrl = URL.createObjectURL(image); setMarkSrc(objectUrl); }
      }
    })().catch(() => { if (active) setState("error"); });
    return () => { active = false; if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [currentUser?.uid]);

  // A link from the company's home to one part of the form (`CompanyHome`'s checklist): the fold opens when the part is in it.
  useEffect(() => {
    if (state !== "ready" || typeof window === "undefined") return;
    const target = window.location.hash.slice(1);
    if (!target) return;
    if (FOLDED_TARGETS.includes(target)) openMore();
    document.getElementById(target)?.scrollIntoView?.({ block: "start" });
  }, [state]);

  async function save(published: boolean) {
    if (!currentUser || !statement || saving) return;
    if (!draft.kinds.length) { setMessage(PILOT_FORM_KINDS_REQUIRED); return; }
    if (!draft.allStates && !draft.states.length) { openMore(); setMessage(PILOT_FORM_STATES_REQUIRED); return; }
    // What the site pays and the robots: the robots' rates, or another way under "Charge another way".
    const pricing = pricingOf(draft);
    if ("error" in pricing) {
      if (pricing.error === PILOT_FORM_PAYS_INVALID || pricing.error === PILOT_FORM_SET_UP_INVALID) openCharge();
      setMessage(pricing.error); return;
    }
    // The same rule as the server's (`acceptedBookingUrl`): empty removes the link.
    const bookingUrl = draft.bookingUrl.trim() ? acceptedBookingUrl(draft.bookingUrl, website) : null;
    if (index === 1 && draft.bookingUrl.trim() && !bookingUrl) { openMore(); setMessage(BOOKING_LINK_REFUSED); return; }
    // Spec 10: the robots and past work, only under a statement that lists them; the server screens every word again. They
    // are the company's own, said once, on offer 1 (owner, 2026-11-30).
    const lists = pilotOfferStatementLists(statement.version) && index === 1;
    // The robots' names and kinds are the company's public robots, as the tiles and model boxes were: each offer's kinds,
    // and on offer 1 the names, said once for the company.
    const said = cardsSaid(draft.robots);
    const models = said.map(card => words(card.name).slice(0, Math.min(ROBOT_MODEL_MAX_CHARS, FLEET_TEXT_MAX))).filter(Boolean);
    const robotKinds = robotKindsOf([...new Set(said.flatMap(card => card.kind ? [card.kind] : []))]);
    const pastWork = draft.pastWork.filter(entry => entry.line.trim() || entry.url.trim());
    if (lists && pastWork.some(entry => !pastWorkYearOk(Number(entry.year)) || !/^\d{4}$/.test(entry.year.trim()))) { openMore(); setMessage(PAST_WORK_YEAR_REFUSED); return; }
    if (lists && pastWork.some(entry => entry.url.trim() && !acceptedOwnSiteUrl(entry.url, website))) {
      openMore(); setMessage(PROFILE_REFUSAL_SENTENCES.past_work_link); return;
    }
    const { sitePays, fleet } = pricing;
    // On, the switch is agreed again for the offer as this save stores it, unless "Keep agreeing" was unchecked.
    const agrees = draft.autoIntroduce && (!keepAsked || keepAgreeing);
    const turnedOff = keepAsked && !keepAgreeing;
    setSaving(true); setMessage("");
    try {
      const response = await fetch("/api/site-worlds/pilot-offer", { method: "PUT", credentials: "include",
        headers: await withFirebaseAuthHeaders(currentUser, await withCsrfHeader({ "Content-Type": "application/json" })),
        body: JSON.stringify({ published, kinds: draft.kinds,
          limits: { maxKg: draft.maxKg.trim() ? Number(draft.maxKg) : null, maxSide: draft.maxSide || null,
            minHours: draft.minHours || null, states: draft.allStates ? "all_us" : draft.states,
            ...(draft.minRate ? { minRate: draft.minRate } : {}) },
          terms: { weeks: Number(draft.weeks), sitePays, siteProvides: draft.siteProvides, earliestStart: draft.earliestStart,
            afterPilot: draft.afterPilot, ...(draft.paysOnceAtRate ? { paysOnceAtRate: true } : {}),
            // The robots go into the terms when the offer has them already or this save changes the offer; an offer saved
            // before, saved again unchanged, keeps its exact terms and revision.
            ...(fleet && fleetSent ? { fleet } : {}) },
          statementVersion: statement.version,
          // Each offer's own robots, under a statement that lists them (owner, 2026-12-01).
          ...(pilotOfferStatementLists(statement.version) ? { robotKinds } : {}),
          ...(lists ? { robots: { kinds: draft.companyRobots, models: [...new Set(models)] },
            pastWork: pastWork.map(entry => ({ kind: entry.kind, robot: entry.robot, year: Number(entry.year), line: entry.line.trim(),
              url: entry.url.trim() || null })) } : {}),
          // On, the switch is the company's Apply given in advance under its response line, shown under it: its version.
          ...(index === 1 ? { bookingUrl } : { offerIndex: index }),
          // The switch's choice is sent only while the switch is shown (`autoIntroduceIsOffered`); "Keep agreeing" unchecked
          // turns it off with this save.
          ...(autoIntroduceIsOffered() ? { autoIntroduce: agrees } : {}),
          ...(autoIntroduceIsOffered() && agrees ? { autoIntroduceStatementVersion: AUTO_INTRODUCE_CURRENT_VERSION } : {}) }) });
      const body = await response.json().catch(() => null);
      // A refusal by the server may name any field, most of them folded: the fold opens with it.
      if (!response.ok || body?.ok !== true) { openMore(); setMessage(typeof body?.error === "string" ? body.error : PILOT_FORM_FAILED); return; }
      // Saved; a past-work line that could not be checked for names yet is said so (E-3), never "Saved." alone.
      setOffer(body.offer); setDraft(draftOf(body.offer)); setKeepAgreeing(true);
      setMessage(typeof body.fieldError === "string" ? body.fieldError : turnedOff ? AUTO_MEET_TURNED_OFF : PILOT_FORM_SAVED);
      if (body.offer) setOffers(current => [...current.filter(line => line.index !== index),
        { index, published: body.offer.published === true, kinds: body.offer.kinds }].sort((a, b) => a.index - b.index));
    } catch { setMessage(PILOT_FORM_FAILED); }
    finally { setSaving(false); }
  }
  /**
   * One press: the server reads the website on the company's own record and returns what it could check word for word
   * (`offerDraft.ts`). It only fills the form; nothing is saved or shown to anyone until the company publishes.
   */
  async function draftFromWebsite() {
    if (!currentUser || drafting) return;
    setDrafting(true); setDraftFailure(null);
    try {
      const response = await fetch("/api/site-worlds/pilot-offer/draft", { method: "POST", credentials: "include",
        headers: await withFirebaseAuthHeaders(currentUser, await withCsrfHeader({ "Content-Type": "application/json" })),
        body: JSON.stringify(index === 1 ? {} : { offerIndex: index }) });
      const body = await response.json().catch(() => null);
      const found = response.ok ? body?.draft : null;
      if (found && typeof found === "object" && Array.isArray(found.kinds) && Array.isArray(found.robots)) {
        setDraft(current => applyOfferDraft(current, found as OfferDraft)); setDrafted(found as OfferDraft); setMessage("");
        // The heaviest item and the states are in the fold: it opens, so each drafted line can be checked.
        if (found.maxKg || found.states) openMore();
        return;
      }
      setDraftFailure(response.ok && isOfferDraftFailure(body?.reason) ? body.reason : "no_model");
    } catch { setDraftFailure("no_model"); }
    finally { setDrafting(false); }
  }
  /** The website's own words for a robot card the draft filled, by its name as drafted. */
  const robotSource = (card: RobotCard) => drafted?.robots.find(robot => words(robot.name).toLowerCase() === words(card.name).toLowerCase())?.quote;
  const submit = (event: FormEvent<HTMLFormElement>) => { event.preventDefault(); void save(true); };
  const set = (change: Partial<Draft>) => { setDraft(current => ({ ...current, ...change })); setMessage(""); };
  const setRobot = (at: number, change: Partial<RobotCard>) =>
    set({ robots: draft.robots.map((card, index) => index === at ? { ...card, ...change } : card) });
  const setEntry = (index: number, change: Partial<PastWorkDraft>) =>
    set({ pastWork: draft.pastWork.map((entry, at) => at === index ? { ...entry, ...change } : entry) });
  const lists = statement ? pilotOfferStatementLists(statement.version) && index === 1 : false;
  const thisYear = new Date().getFullYear();

  const statusWords = !offer ? PILOT_OFFER_NONE_YET : offer.published ? PILOT_OFFER_PUBLISHED : PILOT_OFFER_PAUSED;
  // The switch is on for this offer, and this save would change the offer it was agreed for (its terms changed here), or the
  // agreement on record no longer acts for the offer as it stands: "Keep agreeing" is asked beside Publish.
  const keepAsked = autoIntroduceIsOffered() && offer?.autoIntroduce === true && draft.autoIntroduce
    && (termsKey(draft) !== termsKey(draftOf(offer)) || offer.autoIntroduceActs === false);
  const listsRobots = statement ? pilotOfferStatementLists(statement.version) : false;
  // The robots go into the terms with a new offer, an offer that has them, or a save that changes the offer.
  const fleetSent = !offer || offer.terms.fleet !== undefined || termsKey(draft) !== termsKey(draftOf(offer));
  const preview = pricingOf(draft, true);
  const previewTerms: PilotOfferTerms | null = "error" in preview ? null : { weeks: Number(draft.weeks) || 1, sitePays: preview.sitePays,
    siteProvides: draft.siteProvides, earliestStart: draft.earliestStart, afterPilot: draft.afterPilot,
    ...(draft.paysOnceAtRate ? { paysOnceAtRate: true as const } : {}), ...(preview.fleet && fleetSent ? { fleet: preview.fleet } : {}) };

  return <AppShell active="settings" breadcrumb={PILOT_OFFER_FORM_HEADING}>
    {/* The page's own tab title and description (owner-approved, stress test J-23): never the home page's. */}
    <SEO title={PILOT_OFFER_SEO_TITLE} description={PILOT_OFFER_SEO_DESCRIPTION} />
    <div className="of-page">
    <p className="of-back"><Link className="ws-link" href="/settings">← Settings</Link></p>
    <h1>{PILOT_OFFER_FORM_HEADING}</h1>
    {state === "loading" && <p role="status">Loading…</p>}
    {state === "error" && <p role="alert">{PILOT_FORM_LOAD_FAILED}</p>}
    {state === "refused" && <p role="alert">{refusal}</p>}
    {state === "ready" && <>
      <p className="of-lead">{PILOT_OFFER_FORM_LEAD}</p>
      {/* The company as a site sees it beside its offer: its mark, name and website, where the offer stands, its page. */}
      <div className="of-company">
        {company && <CompanyMark name={company.name} src={markSrc} size={48} />}
        <div className="of-company-text">
          {company && <strong>{company.name}</strong>}
          {company?.website && <span>{websiteHost(company.website)}</span>}
        </div>
        <p role="status" className={`of-status${offer?.published ? " of-status-on" : ""}`}>{statusWords}</p>
        {offer?.published && offer.publicSlug && pilotOfferStatementLists(offer.statementVersion) && <a className="of-page-link"
          href={companyPagePath(offer.publicSlug)} target="_blank" rel="noreferrer">{YOUR_PAGE_LINK}
          <ExternalLink size={13} aria-hidden="true" /></a>}
      </div>
      {company && markSrc && offer?.published && <p className="ws-note of-note">{PILOT_OFFER_MARK_LINE}</p>}
      {/* Each of the company's offers in one line, this one marked, and the way to another while it has fewer than three. */}
      {(offers.length > 0 || index > 1) && <nav className="ws-offer-list of-offers" aria-label={OFFERS_NAV_LABEL}><ul>
        {offers.map(line => <li key={line.index}><a href={offerPath(line.index)} aria-current={line.index === index ? "page" : undefined}>
          <span className="of-offer-picture" aria-hidden="true"><JobDrawing kind={offerJobTypeDrawing(line.kinds[0] ?? "other")} /></span>
          <span className="of-offer-words"><strong>Offer {line.index}</strong>
          <span>{line.kinds.map(kind => PILOT_OFFER_JOB_TYPE_LABELS[kind]).join(", ")}{line.published ? "" : " · Paused"}</span></span></a></li>)}
        {!offers.some(line => line.index === index) && <li><a href={offerPath(index)} aria-current="page">
          <span className="of-offer-words"><strong>Offer {index}</strong><span>New</span></span></a></li>}
        {offers.length < MAX_OFFERS && offers.some(line => line.index === index) && offers.length >= 1 && <li>
          <a className="ws-offer-add" href={offerPath(offers.length + 1)}><Plus size={14} aria-hidden="true" />{ADD_ANOTHER_OFFER}</a></li>}
      </ul></nav>}
      {/* A published offer with no booking link: one line, and the way to the field (it is on offer 1, in the fold). */}
      {offer?.published && !offer.bookingUrl && <p className="of-nudge" id="booking-nudge">{BOOKING_NUDGE}{" "}
        <a href={index === 1 ? "#booking-link" : `${offerPath(1)}#booking-link`} onClick={index === 1 ? event => {
          event.preventDefault(); openMore();
          const field = document.getElementById("booking-link");
          field?.scrollIntoView?.({ block: "center" }); field?.querySelector("input")?.focus();
        } : undefined}>{BOOKING_NUDGE_PRESS}</a></p>}
      {index > 1 && <p className="ws-note of-note">{OFFER_COMPANY_FIELDS_LINE}</p>}
      {/* The one required field first, then the robots, then Publish; the rest folded, each with its default (owner,
          2026-11-30; C-11; robots by picture, owner 2026-12-01). A field the browser itself refuses (the weeks) opens the
          fold, so its message is never hidden. */}
      {/* An offer never saved: one optional press to draft it from the company's own website (spec 2026-12-09, part C). */}
      {!offer && !drafted && <div className="of-draft" data-offer-draft="">
        <button type="button" className="ws-secondary" disabled={drafting} onClick={() => void draftFromWebsite()}>{OFFER_DRAFT_BUTTON}</button>
        <p className="ws-note" role={draftFailure ? "status" : undefined}>{draftFailure ? OFFER_DRAFT_FAILURES[draftFailure] : OFFER_DRAFT_LEAD}</p>
      </div>}
      <form className="ws-form ws-section ws-pilot-offer of-form" onSubmit={submit} onInvalidCapture={openMore} aria-label={PILOT_OFFER_FORM_HEADING}>
        {drafted && <div className="of-drafted">
          <p className="ws-note">{OFFER_DRAFTED_NOTE}</p>
          <p className="ws-note">{OFFER_DRAFT_MONEY_NOTE}</p>
        </div>}
        <div className="of-step">
          <span className="of-step-number" aria-hidden="true">1</span>
          <fieldset className="of-tiles of-job-tiles" aria-describedby="offer-kinds-hint"><legend>{JOB_KINDS_LEGEND}</legend>
            <p className="of-hint" id="offer-kinds-hint">{JOB_KINDS_HINT}</p>
            <div className="of-tile-grid">
              {PILOT_OFFER_JOB_TYPES.map(kind => <label key={kind} className="of-tile">
                <input type="checkbox" checked={draft.kinds.includes(kind)} onChange={() => set({ kinds: toggled(draft.kinds, kind) })} />
                <span className="of-tile-picture" aria-hidden="true"><JobDrawing kind={offerJobTypeDrawing(kind)} /></span>
                <span className="of-tile-label">{PILOT_OFFER_JOB_TYPE_LABELS[kind]}</span>
              </label>)}
            </div>
            {drafted?.kinds.map(item => <DraftSource key={item.kind} quote={item.quote} />)}
          </fieldset>
        </div>
        {/* The switch, right under the kinds of job (owner, 2026-12-02: the biggest friction remover, never folded away). */}
        {autoIntroduceIsOffered() && <div className="ws-auto-introduce of-auto-introduce" id="agree-to-meet">
          <label className="ws-switch"><input type="checkbox" role="switch" checked={draft.autoIntroduce}
            aria-describedby={draft.autoIntroduce ? "pilot-offer-auto-introduce" : undefined}
            onChange={() => set({ autoIntroduce: !draft.autoIntroduce })} /> {AUTO_INTRODUCE_CURRENT_LABEL}</label>
          {draft.autoIntroduce && <p className="ws-note" id="pilot-offer-auto-introduce">{COMPANY_RESPONSE_STATEMENT}</p>}
        </div>}
        {/* Step 2 (an option for the owner, 2026-12-06, after RoboWork's "Robot Fleet"): the robots, a card each, and the
            other ways to charge folded beneath them; the robots' rates or another way is the price, never both. */}
        <div className="of-step of-robots-step">
          <span className="of-step-number" aria-hidden="true">2</span>
          <div className="of-step-body">
          {listsRobots && <fieldset className="of-robots" id="offer-robots" aria-describedby="offer-robots-hint"><legend>{ROBOTS_LEGEND}</legend>
            <p className="of-hint" id="offer-robots-hint">{ROBOTS_HINT}</p>
            {draft.robots.length > 0 && <ol className="of-robot-cards">
              {draft.robots.map((card, at) => <RobotCardFields key={at} card={card} at={at} ratesShown={draft.pays === "robots"} source={robotSource(card)}
                onChange={change => setRobot(at, change)} onRemove={() => set({ robots: draft.robots.filter((_, index) => index !== at) })} />)}
            </ol>}
            {draft.robots.length < FLEET_MAX && <button type="button" className="ws-add of-add-robot"
              onClick={() => set({ robots: [...draft.robots, newRobotCard()] })}><Plus size={15} aria-hidden="true" />{ADD_ROBOT_LABEL}</button>}
          </fieldset>}
          <details className="of-charge" id="charge-another-way" ref={charge} open={draft.pays !== "robots" || undefined}>
            <summary><span className="of-more-title">{CHARGE_OTHER_WAY}</span><span className="of-more-hint">{CHARGE_OTHER_WAY_HINT}</span></summary>
            <div className="of-charge-fields">
              <fieldset className="of-choices"><legend className="of-visually-hidden">What the site pays for the first stage</legend>
                {(listsRobots ? ["robots", "nothing", ...PILOT_PAY_KINDS] as const : ["nothing", ...PILOT_PAY_KINDS] as const).map(kind =>
                  <label key={kind} className="of-choice"><input type="radio" name="pays" checked={draft.pays === kind || (!listsRobots && kind === "nothing" && draft.pays === "robots")}
                    onChange={() => set({ pays: kind })} /><span>{PILOT_PAY_CHOICE_LABELS[kind]}</span></label>)}
              </fieldset>
              {draft.pays !== "nothing" && <div className="of-amounts" role="group" aria-label="Amount in US dollars">
                {draft.pays !== "robots" && <>
                  <label>From, in US dollars<span className="of-money"><span aria-hidden="true">$</span><input inputMode="decimal" value={draft.low}
                    onChange={event => set({ low: event.target.value })} /></span></label>
                  <label>To, in US dollars<span className="of-money"><span aria-hidden="true">$</span><input inputMode="decimal" value={draft.high}
                    onChange={event => set({ high: event.target.value })} /></span></label>
                </>}
                <label>{PILOT_FORM_SET_UP_LABEL}<span className="of-money"><span aria-hidden="true">$</span><input inputMode="decimal" value={draft.setUp}
                  onChange={event => set({ setUp: event.target.value })} /></span></label>
              </div>}
              <p className="ws-note">{ESTIMATE_LABEL}</p>
            </div>
          </details>
          </div>
        </div>
        <details className="ws-offer-more of-more" id="more" ref={more}>
        <summary><span className="of-more-title">{MORE_ABOUT_OFFER}</span>
          <span className="of-more-hint">Limits, where you work, your terms{index === 1 ? ", booking link and past work" : ""}</span></summary>
        <div className="ws-offer-more-fields">
        <div className="of-group">
        <h2 className="of-group-title">{MORE_GROUP_LIMITS}</h2>
        <label>Heaviest item you handle, in kg (leave empty for no limit)
          <input inputMode="decimal" value={draft.maxKg} onChange={event => set({ maxKg: event.target.value })} /></label>
        {drafted?.maxKg && <DraftSource quote={drafted.maxKg.quote} />}
        <label>Largest item you handle<select value={draft.maxSide} onChange={event => set({ maxSide: event.target.value as PilotSizeLimit | "" })}>
          <option value="">No limit</option>
          {PILOT_SIZE_LIMITS.map(code => <option key={code} value={code}>Items {PILOT_SIZE_LIMIT_LABELS[code]}</option>)}
        </select></label>
        {/* The smallest job the company takes (owner-approved, 2026-11-30): the site's own rate and hours answers. */}
        <fieldset className="ws-offer-smallest"><legend>{SMALLEST_JOB_LEGEND}</legend>
          <label>{SMALLEST_JOB_RATE_LABEL}<select value={draft.minRate} onChange={event => set({ minRate: event.target.value as PilotRateLimit | "" })}>
            <option value="">Any</option>
            {PILOT_RATE_LIMITS.map(code => <option key={code} value={code}>Jobs done {PILOT_RATE_LIMIT_LABELS[code]}</option>)}
          </select></label>
          <label>Shortest working day you take<select value={draft.minHours} onChange={event => set({ minHours: event.target.value as PilotHoursLimit | "" })}>
            <option value="">Any</option>
            {PILOT_HOURS_LIMITS.map(code => <option key={code} value={code}>Jobs that run {PILOT_HOURS_LIMIT_LABELS[code]}</option>)}
          </select></label>
          <p className="ws-note">{SMALLEST_JOB_HINT}</p>
        </fieldset>
        <fieldset><legend>Where you work</legend>
          <label><input type="checkbox" checked={draft.allStates} onChange={() => set({ allStates: !draft.allStates })} /> Every US state</label>
          {!draft.allStates && <div className="ws-checkbox-grid">{US_STATE_CODES.map(code => <label key={code}>
            <input type="checkbox" checked={draft.states.includes(code)} onChange={() => set({ states: toggled(draft.states, code) })} /> {US_STATE_NAMES[code]}
          </label>)}</div>}
          {drafted?.states && <DraftSource quote={drafted.states.quote} />}
        </fieldset>
        </div>
        <div className="of-group">
        <h2 className="of-group-title">{MORE_GROUP_TERMS}</h2>
        <label>First stage, in weeks<input type="number" min={PILOT_WEEKS_MIN} max={PILOT_WEEKS_MAX} step={1} required value={draft.weeks}
          onChange={event => set({ weeks: event.target.value })} /></label>
        <fieldset className="ws-option-columns"><legend>What the site provides</legend>
          {SITE_PROVIDES.map(item => <label key={item}><input type="checkbox" checked={draft.siteProvides.includes(item)}
            onChange={() => set({ siteProvides: toggled(draft.siteProvides, item) })} /> {SITE_PROVIDES_LABELS[item]}</label>)}
        </fieldset>
        <label>Earliest start<select value={draft.earliestStart} onChange={event => set({ earliestStart: event.target.value as CompanyStartWindow })}>
          {COMPANY_START_WINDOWS.map(window => <option key={window} value={window}>{COMPANY_START_LABELS[window]}</option>)}
        </select></label>
        <label>How you charge after the first stage<select value={draft.afterPilot} onChange={event => set({ afterPilot: event.target.value as ChargeModel })}>
          {CHARGE_MODELS.map(model => <option key={model} value={model}>{CHARGE_MODEL_LABELS[model]}</option>)}
        </select></label>
        {/* The company's own term (owner-approved, 2026-11-30); a site whose job fits reads it in its own words. */}
        <div className="of-check-block">
        <label className="ws-check-row"><input type="checkbox" checked={draft.paysOnceAtRate} aria-describedby="pilot-offer-rate-hint"
          onChange={() => set({ paysOnceAtRate: !draft.paysOnceAtRate })} /> {PAYS_ONCE_AT_RATE_COMPANY}</label>
        <p className="ws-note" id="pilot-offer-rate-hint">{PAYS_ONCE_AT_RATE_HINT}</p>
        </div>
        </div>
        {index === 1 && <div className="of-group">
        <h2 className="of-group-title">{MORE_GROUP_COMPANY}</h2>
        <p className="ws-note of-group-hint">{MORE_GROUP_COMPANY_HINT}</p>
        <div className="of-check-block" id="booking-link">
        <label>{BOOKING_LINK_LABEL}
          <input type="url" inputMode="url" maxLength={BOOKING_URL_MAX} value={draft.bookingUrl} aria-describedby="pilot-offer-booking-hint"
            placeholder="https://" onChange={event => set({ bookingUrl: event.target.value })} /></label>
        <p className="ws-note" id="pilot-offer-booking-hint">{BOOKING_LINK_HINT}</p>
        </div>
        {lists && <fieldset className="ws-past-work" id="past-work"><legend>{PAST_WORK_LEGEND}</legend>
          <p className="ws-note">{PAST_WORK_HINT}</p>
          {draft.pastWork.map((entry, index) => <fieldset key={index} className="ws-past-entry">
            <legend>{`Past work ${index + 1}`}</legend>
            <div className="ws-past-row">
              <label>Kind of job<select value={entry.kind} onChange={event => setEntry(index, { kind: event.target.value as OfferJobType })}>
                {PILOT_OFFER_JOB_TYPES.map(kind => <option key={kind} value={kind}>{PILOT_OFFER_JOB_TYPE_LABELS[kind]}</option>)}</select></label>
              <label>Robot<select value={entry.robot} onChange={event => setEntry(index, { robot: event.target.value as RobotKind })}>
                {ROBOT_KINDS_SHOWN.map(kind => <option key={kind} value={kind}>{ROBOT_KIND_LABELS[kind]}</option>)}</select></label>
              <label className="ws-past-year">Year<input inputMode="numeric" maxLength={4} min={PAST_WORK_YEAR_MIN} max={thisYear} value={entry.year}
                onChange={event => setEntry(index, { year: event.target.value.replace(/\D/g, "").slice(0, 4) })} /></label>
            </div>
            <label>{PAST_WORK_LINE_LABEL}<input maxLength={PAST_WORK_LINE_MAX_CHARS} value={entry.line}
              placeholder="Palletized cartons for a beverage plant, two shifts"
              onChange={event => setEntry(index, { line: event.target.value })} /></label>
            <label>{PAST_WORK_LINK_FIELD}<input type="url" inputMode="url" maxLength={PAST_WORK_URL_MAX_CHARS} value={entry.url} placeholder="https://"
              onChange={event => setEntry(index, { url: event.target.value })} /></label>
            <button type="button" className="ws-link ws-past-remove" onClick={() => set({ pastWork: draft.pastWork.filter((_, at) => at !== index) })}>
              <X size={15} aria-hidden="true" />{REMOVE_LABEL}</button>
          </fieldset>)}
          {draft.pastWork.length < PAST_WORK_MAX && <button type="button" className="ws-add"
            onClick={() => set({ pastWork: [...draft.pastWork, newPastWork(draft.kinds)] })}><Plus size={15} aria-hidden="true" />{ADD_PAST_WORK_LABEL}</button>}
        </fieldset>}
        </div>}
        </div>
        </details>
        {/* RoboWork's preview step, in its place before Publish: the site's own card face, from this form as it stands. */}
        {company && previewTerms && <section className="of-preview" aria-labelledby="offer-preview-title">
          <h2 id="offer-preview-title" className="of-preview-title">{OFFER_PREVIEW_TITLE}</h2>
          <p className="of-hint">{OFFER_PREVIEW_HINT}</p>
          <div className="bare-screen of-preview-frame">
            <div className="pilot-offer jp-offer of-preview-card">
              <OfferCardFace name={company.name} website={company.website} markSrc={markSrc} terms={previewTerms}
                introducesAtOnce={autoIntroduceIsOffered() && draft.autoIntroduce} />
            </div>
          </div>
          {!fleetSent && cardsSaid(draft.robots).length > 0 && <p className="ws-note">{OFFER_PREVIEW_ROBOTS_LATER}</p>}
        </section>}
        <div className="ws-form-actions of-actions">
          <button className="ws-primary" disabled={saving} aria-describedby="pilot-offer-statement">
            {saving ? "Saving…" : offer?.published ? "Save changes" : "Publish"}</button>
          {offer?.published && <button type="button" className="ws-link" disabled={saving} onClick={() => void save(false)}>Pause the offer</button>}
          {/* A changed offer while the switch is on: agreed again in the same save unless unchecked (owner, 2026-12-02). */}
          {keepAsked && <label className="ws-check-row of-keep-agreeing"><input type="checkbox" checked={keepAgreeing}
            aria-describedby="pilot-offer-auto-introduce" onChange={() => { setKeepAgreeing(!keepAgreeing); setMessage(""); }} />
            {KEEP_AGREEING_LABEL}</label>}
        </div>
        {statement && <p className="ws-note of-statement" id="pilot-offer-statement">{statement.text}</p>}
        {message && <p role="status" className="of-message">{message}</p>}
      </form>
      {/* Apart from the offers, with its own Save: the company's own statements, said once (spec 2026-12-09). */}
      {currentUser && <CompanyStatementsBlock user={currentUser} initial={standsBehind} />}
    </>}
    </div>
  </AppShell>;
}

/** Under a field the draft filled: the website's own words it rests on, in quotation marks. */
function DraftSource({ quote }: { quote: string }) {
  return <p className="ws-note of-draft-source" style={{ overflowWrap: "anywhere" }}>{OFFER_DRAFT_SOURCE_LABEL} {"\u201c"}{quote}{"\u201d"}</p>;
}

/**
 * One robot's card: its drawing and name (a combobox whose suggestions come from `robotSuggestions.ts`; any name may be
 * typed), what it is (filled by a suggestion, else its maker and kind as fields), its four rates with its minimum
 * booking while the robots' rates are the price, and how it works as chips, more than one allowed.
 */
function RobotCardFields({ card, at, ratesShown, source, onChange, onRemove }: { card: RobotCard; at: number; ratesShown: boolean;
  source?: string; onChange: (change: Partial<RobotCard>) => void; onRemove: () => void }) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const suggestions = robotSuggestionsFor(card.name);
  const known = robotSuggestionNamed(card.name, card.maker);
  const filled = !card.custom && known !== null && known.kind === card.kind;
  const listId = `${id}-suggestions`;
  const shown = open && suggestions.length > 0;
  const pick = (suggestion: RobotSuggestion) => {
    onChange({ name: suggestion.name, maker: suggestion.maker, kind: suggestion.kind, custom: false });
    setOpen(false); setActive(-1);
  };
  const keys = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown") { event.preventDefault(); setOpen(true); setActive(current => Math.min(current + 1, suggestions.length - 1)); }
    else if (event.key === "ArrowUp") { event.preventDefault(); setActive(current => Math.max(current - 1, 0)); }
    else if (event.key === "Enter" && shown && active >= 0 && suggestions[active]) { event.preventDefault(); pick(suggestions[active]); }
    else if (event.key === "Escape" && shown) { event.preventDefault(); setOpen(false); }
  };
  const title = words(card.name) || `Robot ${at + 1}`;
  return <li className="of-robot-card" aria-label={title}>
    <div className="of-robot-head">
      <span className="of-robot-picture" aria-hidden="true">{card.kind ? <RobotIcon kind={card.kind} /> : <span className="of-robot-blank" />}</span>
      <div className="of-robot-name">
        <label htmlFor={`${id}-name`}>{ROBOT_NAME_LABEL}</label>
        <div className="of-combo">
          <input id={`${id}-name`} role="combobox" aria-autocomplete="list" aria-expanded={shown} aria-controls={listId}
            aria-activedescendant={shown && active >= 0 ? `${id}-option-${active}` : undefined} autoComplete="off"
            maxLength={FLEET_TEXT_MAX} value={card.name} placeholder={ROBOT_NAME_PLACEHOLDER}
            onFocus={() => setOpen(true)} onBlur={() => setOpen(false)} onKeyDown={keys}
            onChange={event => { onChange({ name: event.target.value, custom: true }); setOpen(true); setActive(-1); }} />
          {shown && <ul className="of-suggestions" role="listbox" id={listId} aria-label={`${ROBOT_NAME_LABEL} suggestions`}>
            {suggestions.map((suggestion, index) => <li key={`${suggestion.name} ${suggestion.maker}`} id={`${id}-option-${index}`} role="option"
              aria-selected={index === active} className={index === active ? "of-suggestion-active" : undefined}
              onMouseDown={event => event.preventDefault()} onClick={() => pick(suggestion)}>
              <span className="of-suggestion-picture" aria-hidden="true"><RobotIcon kind={suggestion.kind} /></span>
              <span className="of-suggestion-words"><strong>{suggestion.name}</strong>
                <span>{suggestion.maker} · {ROBOT_KIND_LABELS[suggestion.kind]}</span></span>
            </li>)}
          </ul>}
        </div>
      </div>
      <button type="button" className="ws-icon-button of-robot-remove" aria-label={`${REMOVE_LABEL} ${title}`} onClick={onRemove}>
        <X size={16} aria-hidden="true" /></button>
    </div>
    {filled ? <p className="of-robot-known">{card.maker} · {ROBOT_KIND_LABELS[card.kind as RobotKind]}
      <button type="button" className="ws-link" onClick={() => onChange({ custom: true })}>{ROBOT_CHANGE_LABEL}</button></p>
    : <div className="of-robot-row of-robot-what">
      {words(card.name) && <label>{ROBOT_MAKER_LABEL}<input maxLength={FLEET_TEXT_MAX} value={card.maker}
        onChange={event => onChange({ maker: event.target.value })} /></label>}
      <label>{ROBOT_KIND_FIELD_LABEL}<select value={card.kind} onChange={event => onChange({ kind: event.target.value as RobotKind | "" })}>
        <option value="" disabled>{ROBOT_KIND_CHOOSE}</option>
        {ROBOT_KINDS_SHOWN.map(kind => <option key={kind} value={kind}>{ROBOT_KIND_LABELS[kind]}</option>)}
      </select></label>
    </div>}
    {source && <DraftSource quote={source} />}
    {ratesShown ? <>
      <fieldset className="of-robot-rates"><legend>{RATES_LEGEND}</legend>
        <div className="of-rate-grid">
          {FLEET_RATE_KEYS.map(key => <label key={key}>{RATE_FIELD_LABELS[key]}<span className="of-money"><span aria-hidden="true">$</span>
            <input inputMode="decimal" value={card.rates[key]} onChange={event => onChange({ rates: { ...card.rates, [key]: event.target.value } })} />
          </span></label>)}
        </div>
      </fieldset>
      <label className="of-robot-min">{MIN_DAYS_LABEL}<input inputMode="numeric" maxLength={3} value={card.minDays}
        onChange={event => onChange({ minDays: event.target.value })} /></label>
    </> : <p className="ws-note of-rates-elsewhere">{RATES_SET_ELSEWHERE}</p>}
    <fieldset className="of-robot-runs"><legend>{RUNS_LEGEND}</legend>
      <div className="of-chips">
        {FLEET_RUNS.map(run => <button key={run} type="button" className="of-chip" aria-pressed={card.runs.includes(run)}
          onClick={() => onChange({ runs: toggled(card.runs, run) })}>{FLEET_RUN_LABELS[run]}</button>)}
      </div>
    </fieldset>
  </li>;
}
