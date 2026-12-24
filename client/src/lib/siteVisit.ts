/**
 * The site visit between meeting and final terms (owner, 2026-12-08: "ok build this version", and "im sure a lot of visit
 * times will be discussed and agreed to on a call/meeting (that happens OFF Fullshift) - if so, then isnt there some
 * friction to 'accept/confirm' the visit time/place back on Fullshift?").
 *
 * Once a site and a deployment company have agreed to meet on a job, either can get a visit onto the record in three ways,
 * none of them required: the company proposes up to three times and the site picks one (or says none work and suggests up
 * to three, and the company picks one); or either side records a time the two agreed OFF Fullshift, which is confirmed at
 * once and needs nothing from the other side. Fullshift hosts no meeting and keeps no calendar of anyone's availability: it
 * records the agreed time, sends both sides a calendar invite, one reminder the day before and one question the day after.
 *
 * Times are stored as UTC instants plus the IANA zone they were entered in (the site's), and shown in that zone. The code
 * keeps "introduction" in names; the pages say "meet", "site visit" and "deployment company".
 */

/* ----------------------------------------------------------------------------------------------- limits */

export const VISIT_MAX_TIMES = 3;
/** Length of a visit in minutes: 1 hour, 2 hours, half a day. */
export const VISIT_LENGTHS = [60, 120, 240] as const;
export type VisitLength = (typeof VISIT_LENGTHS)[number];
export const VISIT_LENGTH_LABELS: Readonly<Record<VisitLength, string>> = { 60: "1 hour", 120: "2 hours", 240: "Half a day" };
export const VISIT_PEOPLE_MIN = 1;
export const VISIT_PEOPLE_MAX = 10;
export const VISIT_NAMES_MAX = 5;
export const VISIT_NAME_MAX = 80;
export const VISIT_CHECK_MAX = 1000;
export const VISIT_ARRIVE_MAX = 200;
/** A time may be recorded as agreed up to this long before now (a visit already made) and this long ahead. */
export const VISIT_RECORD_PAST_MS = 30 * 86_400_000;
export const VISIT_RECORD_AHEAD_MS = 365 * 86_400_000;

/** What the visitors bring: measuring tools and/or a demo robot; none is nothing. */
export const VISIT_BRING = ["tools", "demo"] as const;
export type VisitBring = (typeof VISIT_BRING)[number];
export const VISIT_BRING_LABELS: Readonly<Record<VisitBring, string>> = { tools: "Measuring tools", demo: "A demo robot" };

/** The site's one-tap rules for visitors. */
export const VISIT_RULE_CHOICES = ["safety_shoes", "hi_vis", "photo_id", "escort", "no_photos", "nda_first"] as const;
export type VisitRuleChoice = (typeof VISIT_RULE_CHOICES)[number];
export const VISIT_RULE_LABELS: Readonly<Record<VisitRuleChoice, string>> = {
  safety_shoes: "Safety shoes", hi_vis: "Hi-vis vest", photo_id: "Photo ID at the front desk", escort: "An escort is needed",
  no_photos: "No photos", nda_first: "An NDA first",
};
export interface SiteVisitRules { choices: VisitRuleChoice[]; arrive: string }

/* ------------------------------------------------------------------------------------------------ words */

export const SITE_VISIT_HEADING = "Site visit";
export const SITE_VISIT_SECTION = "site-visit";
export const SITE_VISIT_FAILED = "That could not be saved. Please try again.";
export const SITE_VISIT_INVALID = "Check the times, the length and who is coming, then try again.";
export const SITE_VISIT_NOT_MET = "You can plan a site visit once you and this company have agreed to meet.";
export const SITE_VISIT_PAST = "Pick times that are still ahead.";
export const PROPOSE_VISIT_LABEL = "Propose a site visit";
export const PROPOSE_VISIT_AGAIN_LABEL = "Propose other times";
export const SEND_VISIT_PROPOSAL_LABEL = "Send these times to the site";
export const NONE_OF_THESE_LABEL = "None of these work";
export const SEND_SUGGESTED_TIMES_LABEL = "Send these times";
export const AGREED_ALREADY_LABEL = "We already agreed a time";
export const RECORD_AGREED_LABEL = "Record this time";
export const CHANGE_VISIT_TIME_LABEL = "Change time";
export const CANCEL_VISIT_LABEL = "Cancel visit";
export const VISIT_HAPPENED_QUESTION = "Did the visit happen?";
export const VISIT_HAPPENED_YES = "Yes";
export const VISIT_HAPPENED_NO = "No";
export const SEND_FINAL_TERMS_NUDGE = "The visit happened. Send final terms.";
export const VISIT_RULES_SETTINGS_LABEL = "Rules for visitors";
export const VISIT_RULES_SHARED_LINE = "Companies you have agreed to meet on this job read these when a visit is planned. No one else does.";
export const VISIT_ARRIVE_LABEL = "Where to arrive";
export const VISIT_ARRIVE_EXAMPLE = "Dock 4, ask for the shift lead";
export const VISIT_RULES_SAVED = "Saved.";
export const VISIT_RULES_NOT_SAVED = "Your rules could not be saved. Try again shortly.";
export const VISIT_TIME_ZONE_HINT = "Times are in the site's time zone.";
export const VISIT_ZONE_UNKNOWN_HINT = "Pick the site's time zone: the job holds no place to read it from.";
export const VISIT_ZONE_CHECK_HINT = "Check the site's time zone: this state has two.";
export const VISIT_PICK_ZONE = "Pick the site's time zone.";
export const VISIT_CHOOSE_ZONE = "Choose a time zone";

/** The visit as both pages and every email say it: "Site visit: Tue 6 Jan, 10:00–12:00 Central Time (site's time zone)". */
export const visitLine = (when: string) => `Site visit: ${when} (site's time zone)`;
export const visitNobodyIsComing = "No names given.";
export const visitProposedLine = (company: string) => `${company} wants to visit. Pick a time.`;
export const visitWaitingForSite = "Waiting for the site to pick a time.";
export const visitReplacesLine = (when: string) => `This replaces the visit planned for ${when}. That time no longer stands.`;
export const visitWaitingForCompany = (company: string) => `Waiting for ${company} to pick one of your times.`;
/** When none of the times offered is still ahead. */
export const VISIT_TIMES_PASSED_SITE = `These times have passed. Press ${NONE_OF_THESE_LABEL} and suggest others.`;
export const VISIT_PROPOSED_PASSED_COMPANY = "The times you proposed have passed. Propose other times.";
export const VISIT_SUGGESTED_PASSED_COMPANY = "The site's times have passed. Propose other times.";
export const visitSuggestedPassedSite = (company: string) => `Your times have passed. ${company} can propose others.`;
export const visitDidNotHappenLine = "The visit did not happen. Propose or record a new time.";
export const visitCancelledLine = (by: "site" | "company", company: string) => `${by === "site" ? "The site" : company || "The company"} cancelled the visit.`;

/* ---------------------------------------------------------------------------------------------- zones */

/** The US zones a visit may be set in: one IANA name each, with the name the pages use. */
export const VISIT_ZONES = [
  { id: "America/New_York", label: "Eastern Time" }, { id: "America/Chicago", label: "Central Time" },
  { id: "America/Denver", label: "Mountain Time" }, { id: "America/Phoenix", label: "Arizona time (no daylight saving)" },
  { id: "America/Los_Angeles", label: "Pacific Time" }, { id: "America/Anchorage", label: "Alaska Time" },
  { id: "Pacific/Honolulu", label: "Hawaii Time" },
] as const;
export type VisitZone = (typeof VISIT_ZONES)[number]["id"];
export const isVisitZone = (value: unknown): value is VisitZone => VISIT_ZONES.some(zone => zone.id === value);
export const visitZoneLabel = (zone: string) => VISIT_ZONES.find(item => item.id === zone)?.label ?? zone;

const E = "America/New_York", C = "America/Chicago", M = "America/Denver", P = "America/Los_Angeles";
/** The primary zone of each state (and DC): used when a job's place is known only down to its state. */
export const STATE_PRIMARY_ZONE: Readonly<Record<string, VisitZone>> = {
  AL: C, AK: "America/Anchorage", AZ: "America/Phoenix", AR: C, CA: P, CO: M, CT: E, DE: E, DC: E, FL: E, GA: E, HI: "Pacific/Honolulu",
  ID: M, IL: C, IN: E, IA: C, KS: C, KY: E, LA: C, ME: E, MD: E, MA: E, MI: E, MN: C, MS: C, MO: C, MT: M, NE: C, NV: P, NH: E, NJ: E,
  NM: M, NY: E, NC: E, ND: C, OH: E, OK: C, OR: P, PA: E, RI: E, SC: E, SD: C, TN: C, TX: C, UT: M, VT: E, VA: E, WA: P, WV: E,
  WI: C, WY: M,
} as Record<string, VisitZone>;

/**
 * Where a state is split across zones, the coordinates (when the job has them) move the zone from the state's primary one:
 * rough lines of longitude and latitude, never a boundary survey. The proposer can always change the zone, so a job near a
 * boundary is one pick away from right. The server reads a ZIP code before these (`server/utils/visitZipZone.ts`).
 */
const SPLIT_STATES: Readonly<Partial<Record<string, (lat: number, lng: number) => VisitZone>>> = {
  TX: (_lat, lng) => lng < -104.9 ? "America/Denver" : "America/Chicago",
  FL: (lat, lng) => lng < -85 && (lat > 30 || lng < -85.5) ? "America/Chicago" : "America/New_York",
  IN: (lat, lng) => (lat > 40.7 && (lng < -86.9 || (lat > 41.2 && lng < -86.47))) || (lat < 38.2 && lng < -86.65)
    || (lat < 38.55 && lng < -87.2) ? "America/Chicago" : "America/New_York",
  KY: (lat, lng) => lng < (lat < 37.25 ? -85.05 : -86.2) ? "America/Chicago" : "America/New_York",
  TN: (lat, lng) => lng > (lat < 35.6 ? -85.45 : -84.8) ? "America/New_York" : "America/Chicago",
  KS: (_lat, lng) => lng < -101.4 ? "America/Denver" : "America/Chicago",
  NE: (_lat, lng) => lng < -101 ? "America/Denver" : "America/Chicago",
  ND: (lat, lng) => lat < 47.6 && lng < -102 ? "America/Denver" : "America/Chicago",
  SD: (_lat, lng) => lng < -100.4 ? "America/Denver" : "America/Chicago",
  MI: (lat, lng) => (lng < -89.4 && lat < 46.8) || (lat > 45 && lat < 46.25 && lng < -87.45) ? "America/Chicago" : "America/New_York",
  ID: (lat) => lat > 45.6 ? "America/Los_Angeles" : "America/Denver",
  NV: (lat, lng) => lat > 40.5 && lng > -114.2 ? "America/Denver" : "America/Los_Angeles",
  OR: (lat, lng) => lng > -117.3 && lat < 44.5 ? "America/Denver" : "America/Los_Angeles",
};

/**
 * The zone a job's place gives, or null when it gives none: its state (a name or code; else the state its ZIP code's first
 * three digits name, via `zipStateOf`), then, where the state is split, its coordinates. Never a guess from nothing.
 */
export function visitZoneForPlace(place: { state?: string | null; lat?: number | null; lng?: number | null }): VisitZone | null {
  const code = typeof place.state === "string" ? place.state.trim().toUpperCase() : "";
  const primary = STATE_PRIMARY_ZONE[code];
  if (!primary) return null;
  const split = SPLIT_STATES[code];
  const { lat, lng } = place;
  return split && typeof lat === "number" && typeof lng === "number" && Number.isFinite(lat) && Number.isFinite(lng) ? split(lat, lng) : primary;
}

/* ------------------------------------------------------------------------------------------------ time */

const partsFormatter = (zone: string) => new Intl.DateTimeFormat("en-US", { timeZone: zone, hourCycle: "h23", year: "numeric",
  month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" });

/** The zone's offset from UTC at an instant, in milliseconds. */
function zoneOffsetMs(zone: string, utcMs: number): number {
  const parts = Object.fromEntries(partsFormatter(zone).formatToParts(new Date(utcMs)).map(part => [part.type, part.value]));
  const asUtc = Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day), Number(parts.hour) % 24, Number(parts.minute), Number(parts.second));
  return asUtc - Math.floor(utcMs / 1000) * 1000;
}

/** The local date (YYYY-MM-DD) and time (HH:MM) an instant has in a zone. */
export function visitLocalParts(iso: string, zone: string): { date: string; time: string } {
  const parts = Object.fromEntries(partsFormatter(zone).formatToParts(new Date(iso)).map(part => [part.type, part.value]));
  return { date: `${parts.year}-${parts.month}-${parts.day}`, time: `${String(Number(parts.hour) % 24).padStart(2, "0")}:${parts.minute}` };
}

/** A date and time typed in a zone as a UTC ISO instant; null for a time that is not real there (a clock change skips it). */
export function visitZonedToUtcIso(date: string, time: string, zone: string): string | null {
  const day = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date), clock = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(time);
  if (!day || !clock || !isVisitZone(zone)) return null;
  const guess = Date.UTC(Number(day[1]), Number(day[2]) - 1, Number(day[3]), Number(clock[1]), Number(clock[2]));
  if (!Number.isFinite(guess)) return null;
  let utc = guess - zoneOffsetMs(zone, guess);
  utc = guess - zoneOffsetMs(zone, utc);
  const iso = new Date(utc).toISOString();
  const back = visitLocalParts(iso, zone);
  return back.date === date && back.time === time ? iso : null;
}

/** The date a number of days from a YYYY-MM-DD date. */
export function visitAddDays(date: string, days: number): string {
  const ms = Date.parse(`${date}T00:00:00.000Z`) + days * 86_400_000;
  return new Date(ms).toISOString().slice(0, 10);
}

/** "Tue 6 Jan, 10:00–12:00 Central Time" for a visit's start and length in its zone. */
export function visitWhen(startIso: string, lengthMinutes: number, zone: string): string {
  const start = new Date(startIso), end = new Date(start.getTime() + lengthMinutes * 60_000);
  const day = new Intl.DateTimeFormat("en-GB", { timeZone: zone, weekday: "short", day: "numeric", month: "short" });
  const from = visitLocalParts(startIso, zone), to = visitLocalParts(end.toISOString(), zone);
  const endText = to.date === from.date ? to.time : `${day.format(end)} ${to.time}`;
  return `${day.format(start)}, ${from.time}–${endText} ${visitZoneLabel(zone)}`;
}

/** One instant as a day and time in the zone, for a list of proposed times ("Tue 6 Jan, 10:00"). */
export function visitInstantInWords(startIso: string, zone: string): string {
  const day = new Intl.DateTimeFormat("en-GB", { timeZone: zone, weekday: "short", day: "numeric", month: "short" });
  return `${day.format(new Date(startIso))}, ${visitLocalParts(startIso, zone).time}`;
}

/** A UTC ISO instant exactly as `toISOString` writes it; null for anything else. */
export function visitInstant(value: unknown): string | null {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value)) return null;
  const ms = Date.parse(value);
  return Number.isFinite(ms) && new Date(ms).toISOString() === value ? value : null;
}

/* ------------------------------------------------------------------------------------------- the shapes */

export interface SiteVisitDetails {
  lengthMinutes: VisitLength;
  /** How many people are coming (1 to 10), when the side said. */
  people?: number;
  /** Their names for the front desk, up to five, when given. */
  names?: string[];
  /** What they will check, up to 1,000 characters. */
  check?: string;
  /** What they bring; absent when not said, empty for nothing. */
  bring?: VisitBring[];
}

/** What a company sends to propose: up to three start times (UTC) in the zone, with the details. */
export interface SiteVisitProposal extends SiteVisitDetails { zone: VisitZone; times: string[] }
/** What either side sends to record a time agreed off Fullshift. */
export interface SiteVisitAgreed extends Omit<SiteVisitDetails, "lengthMinutes"> { zone: VisitZone; start: string; lengthMinutes: VisitLength }

export type SiteVisitState = "none" | "proposed" | "suggested" | "confirmed" | "cancelled";

/** The visit as a page reads it (the same for both sides, but for `mine`). Never a history, never a statement version. */
export interface SiteVisitView {
  state: SiteVisitState;
  /** The zone times are shown in: the visit's own, else the job's place gave this one (null when it gave none). */
  zone: VisitZone | null;
  /** The job's state has two zones and its place settles neither: the one its forms start from, for the reader to check. */
  zoneGuess?: VisitZone;
  /** Counts every change of the visit; the day-after answer names the one it asks about. */
  rev: number;
  /** The company's proposed start times (UTC), while `proposed`. */
  options?: string[];
  /** The site's suggested start times, while `suggested`. */
  suggested?: string[];
  /** Those of the times offered (`options` or `suggested`) that are no longer ahead: shown, never offered. */
  past?: string[];
  details?: SiteVisitDetails;
  /** The confirmed start (UTC). */
  start?: string;
  how?: "picked" | "company_picked" | "recorded";
  /** Who recorded the time agreed off Fullshift. */
  recordedBy?: "site" | "company";
  cancelledBy?: "site" | "company";
  didNotHappen?: boolean;
  /** A time was confirmed before (so a new confirmation is a change). */
  changed?: boolean;
  /** While `proposed` or `suggested` after a confirmed time: that time, which the calendars still hold. */
  replaces?: { start: string; lengthMinutes: VisitLength };
  /** The visit happened: who said so and when (either side's "Yes"). */
  happened?: { by: "site" | "company"; atIso: string };
  /** The reader's own answer to "Did the visit happen?". */
  mine?: "yes" | "no";
  /** The visit is over and the reader has not answered yet: its page asks. */
  askHappened?: boolean;
  /** The site's rules and arrival line, while the visit is confirmed (never before). */
  rules?: SiteVisitRules | null;
}

export const emptySiteVisit = (zone: VisitZone | null): SiteVisitView => ({ state: "none", zone, rev: 0 });

/** The company's page, once it met the site: the visit, and what its form prefills from. */
export interface CompanySiteVisitData { visit: SiteVisitView; /** The site's rules for visitors, whenever it set them (null for none). */ rules?: SiteVisitRules | null }

/* ----------------------------------------------------------------------------------------- sanitizers */

const CONTROL = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/;
const cleanLine = (value: unknown, max: number): string | null => {
  if (typeof value !== "string") return null;
  const text = value.replace(/\s+/g, " ").trim();
  return text && text.length <= max && !CONTROL.test(text) ? text : null;
};
const cleanBlock = (value: unknown, max: number): string | null => {
  if (typeof value !== "string") return null;
  const text = value.trim();
  return text && text.length <= max && !CONTROL.test(text) ? text : null;
};

const isLength = (value: unknown): value is VisitLength => VISIT_LENGTHS.some(length => length === value);

/** Up to three distinct UTC instants, earliest first, or null when any is malformed, none is given or too many are. */
export function sanitizeVisitTimes(value: unknown): string[] | null {
  if (!Array.isArray(value) || value.length < 1 || value.length > VISIT_MAX_TIMES) return null;
  const times = value.map(visitInstant);
  if (times.some(time => time === null) || new Set(times).size !== times.length) return null;
  return (times as string[]).sort();
}

/** The optional details of a visit as sent: false for malformed ones; `{}` parts left out stay out. */
function sanitizeOptionalDetails(raw: Record<string, any>): Omit<SiteVisitDetails, "lengthMinutes"> | null {
  const out: Omit<SiteVisitDetails, "lengthMinutes"> = {};
  if (raw.people !== undefined && raw.people !== null) {
    if (!Number.isInteger(raw.people) || raw.people < VISIT_PEOPLE_MIN || raw.people > VISIT_PEOPLE_MAX) return null;
    out.people = raw.people;
  }
  if (raw.names !== undefined && raw.names !== null) {
    if (!Array.isArray(raw.names) || raw.names.length > VISIT_NAMES_MAX) return null;
    const names = raw.names.map(name => cleanLine(name, VISIT_NAME_MAX));
    if (names.some(name => name === null)) return null;
    if (names.length) out.names = names as string[];
  }
  if (raw.check !== undefined && raw.check !== null && raw.check !== "") {
    const check = cleanBlock(raw.check, VISIT_CHECK_MAX);
    if (!check) return null;
    out.check = check;
  }
  if (raw.bring !== undefined && raw.bring !== null) {
    if (!Array.isArray(raw.bring) || raw.bring.some(item => !(VISIT_BRING as readonly string[]).includes(item)) || new Set(raw.bring).size !== raw.bring.length) return null;
    out.bring = VISIT_BRING.filter(item => raw.bring.includes(item));
  }
  return out;
}

const only = (raw: Record<string, any>, allowed: readonly string[]) => Object.keys(raw).every(key => allowed.includes(key));
const isObject = (value: unknown): value is Record<string, any> => Boolean(value) && typeof value === "object" && !Array.isArray(value);

/** A company's proposal: a zone, 1 to 3 times, a length, how many are coming (required) and the optional details. */
export function sanitizeVisitProposal(value: unknown): SiteVisitProposal | null {
  if (!isObject(value) || !only(value, ["zone", "times", "lengthMinutes", "people", "names", "check", "bring"])) return null;
  const times = sanitizeVisitTimes(value.times);
  if (!times || !isVisitZone(value.zone) || !isLength(value.lengthMinutes) || value.people === undefined || value.people === null) return null;
  const rest = sanitizeOptionalDetails(value);
  if (!rest || (rest.names && rest.people !== undefined && rest.names.length > rest.people)) return null;
  return { zone: value.zone, times, lengthMinutes: value.lengthMinutes, ...rest };
}

/** A time recorded as agreed off Fullshift: zone, start, length, and whatever else the side knows. */
export function sanitizeVisitAgreed(value: unknown): SiteVisitAgreed | null {
  if (!isObject(value) || !only(value, ["zone", "start", "lengthMinutes", "people", "names", "check", "bring"])) return null;
  const start = visitInstant(value.start);
  if (!start || !isVisitZone(value.zone) || !isLength(value.lengthMinutes)) return null;
  const rest = sanitizeOptionalDetails(value);
  if (!rest || (rest.names && rest.people !== undefined && rest.names.length > rest.people)) return null;
  return { zone: value.zone, start, lengthMinutes: value.lengthMinutes, ...rest };
}

/** The site's rules for visitors: any of the six choices, each once, and one arrival line (may be empty). */
export function sanitizeVisitRules(value: unknown): SiteVisitRules | null {
  if (!isObject(value) || !only(value, ["choices", "arrive"])) return null;
  const choices = value.choices;
  if (!Array.isArray(choices) || choices.some(choice => !(VISIT_RULE_CHOICES as readonly string[]).includes(choice)) || new Set(choices).size !== choices.length) return null;
  const arriveRaw = value.arrive === undefined || value.arrive === null ? "" : value.arrive;
  if (typeof arriveRaw !== "string") return null;
  const arrive = arriveRaw.replace(/\s+/g, " ").trim();
  if (arrive.length > VISIT_ARRIVE_MAX || CONTROL.test(arrive)) return null;
  return { choices: VISIT_RULE_CHOICES.filter(choice => choices.includes(choice)), arrive };
}

/** The rules as lines, for a page or an email: each chosen rule, then "Arrive: …". Empty for none. */
export function visitRuleLines(rules: SiteVisitRules | null | undefined): string[] {
  if (!rules) return [];
  return [...rules.choices.map(choice => VISIT_RULE_LABELS[choice]), ...(rules.arrive ? [`Where to arrive: ${rules.arrive}`] : [])];
}

/** What the visitors bring, in words. */
export function visitBringInWords(bring: readonly VisitBring[] | undefined): string | null {
  if (!bring) return null;
  return bring.length ? bring.map(item => VISIT_BRING_LABELS[item]).join(" and ").replace(/^(.)/, c => c.toUpperCase()) : "Nothing";
}

/** The people line: "3 people coming: A, B, C". */
export function visitPeopleInWords(details: Pick<SiteVisitDetails, "people" | "names">): string | null {
  if (details.people === undefined && !details.names?.length) return null;
  const count = details.people ?? details.names!.length;
  return `${count} ${count === 1 ? "person" : "people"} coming${details.names?.length ? `: ${details.names.join(", ")}` : ""}`;
}

/** What a refusal says, by its reason (`server/utils/siteVisit.ts`). */
export const SITE_VISIT_REFUSALS: Readonly<Record<string, string>> = {
  invalid: SITE_VISIT_INVALID, not_met: SITE_VISIT_NOT_MET, withdrawn: "The site withdrew this job.", past: SITE_VISIT_PAST,
  wrong_state: "The visit changed. Reload the page to see where it stands.", not_offered: "That time is not one of the times offered. Reload the page.",
  stale: "The visit changed since that link was sent. Open your job page to see where it stands.",
};
