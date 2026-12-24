/**
 * The site visit between meeting and final terms (owner, 2026-12-08; words, limits and shapes in `client/src/lib/siteVisit.ts`).
 *
 * Available only between a site and a company that met on the job (an introduction on record, not cancelled) and while the
 * job is not withdrawn. Nothing gates final terms on a visit. Three ways, none required:
 * - the company proposes up to three times (`proposeVisit`); the site picks one (`pickVisitTime`) or says none work and
 *   suggests up to three (`suggestVisitTimes`); the company then picks one of those (`pickSuggestedTime`) or proposes again;
 * - either side records a time agreed OFF Fullshift (`recordAgreedVisit`): confirmed at once, the other side presses nothing
 *   and is emailed the confirmation with a "Wrong? Change it" link;
 * - either side changes or cancels a confirmed visit (`cancelVisit`; "Change time" is a new proposal or a new record).
 *
 * Stored on the introduction record (`siteVisit`, server only, like final terms): the visit's state, its details, a stable
 * `no` (the Nth visit on this introduction; the calendar UID follows it), `rev` (counts every change; the invite's SEQUENCE
 * and each email's key follow it) and a short history (who did what, when). A confirmed visit is recorded as each side's
 * answer in the existing outcome state "Site visit booked or done" (no new state). The reminder the day before and the
 * question the day after run from `siteVisitWaits/{job}__{company}` by the ops monitor's sweep (`sweepSiteVisitWaits`, as the
 * application reminders do); the outbox checks again at dispatch (`siteVisitEmailIsCurrent`). The site's rules for visitors
 * are one field on the job (`site_visit_rules`), read only here, shown to a company only once it met the site (whether or not a visit
 * is planned, since visits can be arranged off Fullshift). No email states an amount; none says "pilot".
 */
import { dbAdmin as db } from "../../client/src/lib/firebaseAdmin";
import admin from "../../client/src/lib/firebaseAdmin";
import { logger } from "../logger";
import { clearSpentDates } from "./dueSweep";
import {
  SITE_VISIT_SECTION, VISIT_RECORD_AHEAD_MS, VISIT_RECORD_PAST_MS, emptySiteVisit, isVisitZone, sanitizeVisitAgreed, sanitizeVisitProposal,
  sanitizeVisitRules, sanitizeVisitTimes, visitAddDays, visitBringInWords, visitInstant, visitInstantInWords, visitLine, visitLocalParts,
  visitPeopleInWords, visitReplacesLine, visitRuleLines, visitWhen, visitZoneForPlace, visitZoneLabel, visitZonedToUtcIso, VISIT_LENGTH_LABELS,
  type CompanySiteVisitData, type SiteVisitDetails, type SiteVisitRules, type SiteVisitState, type SiteVisitView, type VisitLength,
  type VisitZone,
} from "../../client/src/lib/siteVisit";
import { zipState } from "../../client/src/lib/typedUsAddress";
import { INTRODUCTIONS_SUBCOLLECTION as INTRODUCTIONS_COLLECTION } from "./jobOutcomeGate";
// Read at call time: `finalTerms.ts` reaches `jobIntroductions.ts`, which reaches `jobCompanies.ts`, which reads visits from here.
const ft = () => import("./finalTerms");
const withdrawn = async (record: Data) => (await ft()).withdrawn(record);
const mayEmail = async (tx: Tx, to: string) => (await ft()).mayEmail(tx, to);
const siteEmailAddress = async (record: Data) => (await ft()).siteEmailAddress(record);
const companyJobLink = async (requestId: string, companyId: string, company: Data, email: string) => (await ft()).companyJobLink(requestId, companyId, company, email);
const previewOnly = () => process.env.IS_PULL_REQUEST?.trim().toLowerCase() === "true";
import { createSiteVisitToken, type VisitAnswer, type VisitSide } from "./siteVisitToken";
import { VISIT_CALENDAR_CONTENT_TYPE_CANCEL, buildVisitInvite, visitInviteAttachment, visitUid } from "./siteVisitCalendar";
import { appOrigin } from "./appOrigin";
import { hasTwoZones, zoneOfZip } from "./visitZipZone";

type Data = Record<string, any>;
type Tx = FirebaseFirestore.Transaction;

export const SITE_VISIT_WAITS = "siteVisitWaits";
export const SITE_VISIT_SITE_EMAIL_KIND = "site_visit_site" as const;
export const SITE_VISIT_COMPANY_EMAIL_KIND = "site_visit_company" as const;
export const SITE_VISIT_REMINDER_KIND = "site_visit_reminder" as const;
export const SITE_VISIT_FOLLOWUP_KIND = "site_visit_followup" as const;
export const SITE_VISIT_KINDS: ReadonlySet<string> = new Set([SITE_VISIT_SITE_EMAIL_KIND, SITE_VISIT_COMPANY_EMAIL_KIND, SITE_VISIT_REMINDER_KIND,
  SITE_VISIT_FOLLOWUP_KIND]);
/** On the job: the site's rules for visitors. Read by this module alone (never a public page, `/jobs.json`, the Pipeline). */
export const SITE_VISIT_RULES_FIELD = "site_visit_rules";
/** The local hour the reminder (the day before) and the question (the day after) go out, in the site's zone. */
const SEND_HOUR = "10:00";
/** A question later than this after its time is not asked. */
const FOLLOW_UP_LATE_MS = 3 * 86_400_000;
const HISTORY_MAX = 50;
const DAY_MS = 86_400_000;
const WAIT_PAGE = 200;
/** The dates a wait no longer owes: each once it has been sent (its flag), and both once the wait is finished. */
const spentDates = (wait: FirebaseFirestore.DocumentData): string[] => wait.state !== "open" ? ["remindAtIso", "followUpAtIso"]
  : [...(wait.remindedAtIso !== undefined ? ["remindAtIso"] : []), ...(wait.followedAtIso !== undefined ? ["followUpAtIso"] : [])];
const WAITS_PER_PASS = 20;

function requireDb() {
  if (!db) throw new Error("site_visit_store_unavailable");
  return db;
}

/* ------------------------------------------------------------------------------------------------ record */

interface CalendarTime { startIso: string; lengthMinutes: VisitLength }
interface HistoryItem { atIso: string; by: VisitSide; event: string; startIso?: string }
export interface StoredSiteVisit {
  schemaVersion: 1; no: number; rev: number; uid: string; zone: VisitZone; state: Exclude<SiteVisitState, "none">;
  options?: string[]; suggested?: string[]; details: SiteVisitDetails; start?: string; how?: "picked" | "company_picked" | "recorded";
  recordedBy?: VisitSide; confirmedAtIso?: string; everConfirmed?: boolean; cancelledBy?: VisitSide; cancelledAtIso?: string;
  didNotHappen?: boolean; happened?: { by: VisitSide; atIso: string };
  /**
   * The time the calendars hold under this UID: the last confirmed one, until a cancellation is sent for it. A new
   * proposal or suggestion drops `start` and keeps this, so the event can still be cancelled.
   */
  inCalendars?: CalendarTime;
  answers?: Partial<Record<VisitSide, { a: VisitAnswer; atIso: string }>>; history: HistoryItem[];
}

const STATES = ["proposed", "suggested", "confirmed", "cancelled"] as const;
const instant = (value: unknown): string | null => typeof value === "string" && Number.isFinite(Date.parse(value)) ? value : null;
const side = (value: unknown): VisitSide | null => value === "site" || value === "company" ? value : null;

/** The visit an introduction record holds when it is well formed (the server wrote it); null for none or a malformed one. */
export function storedVisitOf(intro: Data | null | undefined): StoredSiteVisit | null {
  const raw = intro?.siteVisit;
  if (!raw || typeof raw !== "object") return null;
  const details = sanitizeVisitAgreed({ zone: raw.zone, start: "2030-01-01T00:00:00.000Z", ...raw.details });
  if (!details || !STATES.includes(raw.state) || !Number.isInteger(raw.rev) || !Number.isInteger(raw.no) || typeof raw.uid !== "string") return null;
  const { start: _start, zone: _zone, ...rest } = details;
  const times = (value: unknown) => Array.isArray(value) ? sanitizeVisitTimes(value) ?? undefined : undefined;
  const answers: StoredSiteVisit["answers"] = {};
  for (const who of ["site", "company"] as const) {
    const answer = raw.answers?.[who];
    if (answer && (answer.a === "yes" || answer.a === "no") && instant(answer.atIso)) answers[who] = { a: answer.a, atIso: answer.atIso };
  }
  const happenedBy = side(raw.happened?.by);
  const held = calendarTimeOf(raw, (rest as SiteVisitDetails).lengthMinutes);
  return { schemaVersion: 1, no: raw.no, rev: raw.rev, uid: raw.uid, zone: details.zone, state: raw.state,
    ...(times(raw.options) ? { options: times(raw.options) } : {}), ...(times(raw.suggested) ? { suggested: times(raw.suggested) } : {}),
    details: rest as SiteVisitDetails, ...(visitInstant(raw.start) ? { start: raw.start } : {}),
    ...(["picked", "company_picked", "recorded"].includes(raw.how) ? { how: raw.how } : {}),
    ...(side(raw.recordedBy) ? { recordedBy: raw.recordedBy } : {}), ...(instant(raw.confirmedAtIso) ? { confirmedAtIso: raw.confirmedAtIso } : {}),
    ...(raw.everConfirmed === true ? { everConfirmed: true } : {}), ...(side(raw.cancelledBy) ? { cancelledBy: raw.cancelledBy } : {}),
    ...(instant(raw.cancelledAtIso) ? { cancelledAtIso: raw.cancelledAtIso } : {}), ...(raw.didNotHappen === true ? { didNotHappen: true } : {}),
    ...(happenedBy && instant(raw.happened?.atIso) ? { happened: { by: happenedBy, atIso: raw.happened.atIso } } : {}),
    ...(Object.keys(answers).length ? { answers } : {}), ...(held ? { inCalendars: held } : {}),
    history: Array.isArray(raw.history) ? raw.history.filter((item: Data) => item && instant(item.atIso) && side(item.by) && typeof item.event === "string")
      .slice(-HISTORY_MAX).map((item: Data) => ({ atIso: item.atIso, by: item.by, event: item.event, ...(visitInstant(item.startIso) ? { startIso: item.startIso } : {}) })) : [] };
}

/**
 * `inCalendars` as stored, or derived for a record from before it was kept: the confirmed time, else the last time the
 * history says was confirmed (its length is not kept there, so the visit's length now stands in). A record already
 * cancelled gives none: whether it was sent a cancellation cannot be told.
 */
function calendarTimeOf(raw: Data, lengthMinutes: VisitLength): CalendarTime | null {
  if (raw.state === "cancelled") return null;
  const stored = raw.inCalendars;
  if (stored && visitInstant(stored.startIso)) return { startIso: stored.startIso,
    lengthMinutes: stored.lengthMinutes in VISIT_LENGTH_LABELS ? stored.lengthMinutes as VisitLength : lengthMinutes };
  if (raw.everConfirmed !== true && raw.state !== "confirmed") return null;
  const last = raw.state === "confirmed" ? raw.start : (Array.isArray(raw.history) ? raw.history : [])
    .filter((item: Data) => item?.event === "picked" || item?.event === "recorded").pop()?.startIso;
  return visitInstant(last) ? { startIso: last as string, lengthMinutes } : null;
}

/**
 * The visit as a page reads it, for `reader`; `zone` is the job's place's zone for a visit not begun, `zoneGuess` the one
 * to check where the place settles none (`jobZoneReading`). Pure.
 */
export function siteVisitViewOf(stored: StoredSiteVisit | null, reader: VisitSide, input: { zone: VisitZone | null; zoneGuess?: VisitZone; rules?: SiteVisitRules | null; nowMs: number }): SiteVisitView {
  const guess = input.zoneGuess ? { zoneGuess: input.zoneGuess } : {};
  if (!stored) return { ...emptySiteVisit(input.zone), ...guess };
  const confirmed = stored.state === "confirmed" && stored.start !== undefined;
  const mine = stored.answers?.[reader]?.a;
  const over = confirmed && input.nowMs >= Date.parse(stored.start!) + stored.details.lengthMinutes * 60_000;
  const offered = stored.state === "proposed" ? stored.options : stored.state === "suggested" ? stored.suggested : undefined;
  const past = offered?.filter(time => Date.parse(time) <= input.nowMs) ?? [];
  return { ...(past.length ? { past } : {}), state: stored.state, zone: stored.zone, ...guess, rev: stored.rev, details: stored.details,
    ...(stored.state === "proposed" && stored.options ? { options: stored.options } : {}),
    ...(stored.state === "suggested" && stored.suggested ? { suggested: stored.suggested } : {}),
    ...(confirmed ? { start: stored.start, how: stored.how, ...(stored.recordedBy ? { recordedBy: stored.recordedBy } : {}),
      rules: input.rules ?? null } : {}),
    ...(stored.cancelledBy && stored.state === "cancelled" ? { cancelledBy: stored.cancelledBy } : {}),
    ...(stored.didNotHappen && stored.state === "cancelled" ? { didNotHappen: true } : {}),
    ...(stored.everConfirmed ? { changed: true } : {}),
    ...((stored.state === "proposed" || stored.state === "suggested") && stored.inCalendars
      ? { replaces: { start: stored.inCalendars.startIso, lengthMinutes: stored.inCalendars.lengthMinutes } } : {}), ...(confirmed && stored.happened ? { happened: stored.happened } : {}),
    ...(mine ? { mine } : {}), ...(over && !mine ? { askHappened: true } : {}) };
}

/* -------------------------------------------------------------------------------------- the job's place */

/**
 * The zone the job's own place gives, and whether it may be stated as the site's: its state (else the state of its ZIP
 * code), and in a state with two zones its ZIP code, else its coordinates. With neither settling it, the state's main zone
 * unsettled. Null zone for no place read.
 */
async function jobPlaceZone(record: Data): Promise<{ zone: VisitZone | null; sure: boolean }> {
  try {
    const { decryptFieldValue } = await import("./field-encryption");
    const metadata = record.request?.siteLocationMetadata ?? {};
    const text = async (value: unknown) => value ? String(await decryptFieldValue(value as never).catch(() => "") ?? "").trim() : "";
    const { usStateCodeOf } = await import("../../client/src/lib/pilotOffers");
    let state = usStateCodeOf(await text(metadata.state));
    let zip = (await text(metadata.postalCode)).match(/^\d{5}/)?.[0];
    if (!zip) zip = (await text(record.request?.siteLocation)).match(/\b(\d{5})(?:-\d{4})?\s*(?:,?\s*(?:u\.?s\.?a?\.?|united states))?\s*$/i)?.[1];
    if (!state) state = zip ? zipState(zip) : null;
    const lat = typeof metadata.lat === "number" ? metadata.lat : null, lng = typeof metadata.lng === "number" ? metadata.lng : null;
    const main = visitZoneForPlace({ state, lat, lng });
    if (!state || !main || !hasTwoZones(state)) return { zone: main, sure: true };
    // A ZIP code of another state says nothing about this one.
    const byZip = zip && zipState(zip) === state ? zoneOfZip(state, zip) : null;
    return byZip ? { zone: byZip, sure: true } : { zone: main, sure: lat !== null && lng !== null };
  } catch (error) {
    logger.warn({ error }, "The job's time zone could not be read; the visit asks the proposer for it");
    return { zone: null, sure: false };
  }
}

/** The zone a visit's form starts from, sure or not (`jobPlaceZone`). */
export const jobVisitZone = async (record: Data): Promise<VisitZone | null> => (await jobPlaceZone(record)).zone;

/** What a page is told of the job's zone: the zone when it may be stated as the site's, else one to check. No ZIP, no address. */
export async function jobZoneReading(record: Data): Promise<{ zone: VisitZone | null; zoneGuess?: VisitZone }> {
  const { zone, sure } = await jobPlaceZone(record);
  return sure || !zone ? { zone } : { zone: null, zoneGuess: zone };
}

/* ------------------------------------------------------------------------------------------ the rules */

/** The rules the site set on its job (well formed), or null for none. */
export function visitRulesOf(record: Data | null | undefined): SiteVisitRules | null {
  const rules = sanitizeVisitRules(record?.[SITE_VISIT_RULES_FIELD]);
  return rules && (rules.choices.length || rules.arrive) ? rules : null;
}

export class SiteVisitRefused extends Error {
  constructor(readonly code: "job_missing" | "consent_withdrawn" | "store_unavailable") { super(code); }
}

/** Save the site's rules (already checked by `sanitizeVisitRules`); empty rules remove the field. Refused for a withdrawn job. */
export async function saveVisitRules(requestId: string, rules: SiteVisitRules): Promise<SiteVisitRules> {
  if (!db) throw new SiteVisitRefused("store_unavailable");
  const store = db;
  const ref = store.collection("inboundRequests").doc(requestId);
  return store.runTransaction(async tx => {
    const snapshot = await tx.get(ref);
    if (!snapshot.exists) throw new SiteVisitRefused("job_missing");
    if (await withdrawn(snapshot.data() as Data)) throw new SiteVisitRefused("consent_withdrawn");
    const empty = !rules.choices.length && !rules.arrive;
    tx.update(ref, { [SITE_VISIT_RULES_FIELD]: empty ? admin.firestore.FieldValue.delete() : { choices: rules.choices, arrive: rules.arrive } });
    return rules;
  });
}

/* ------------------------------------------------------------------------------------------ the emails */

export type VisitEvent = "proposed" | "suggested" | "confirmed" | "changed" | "cancelled";
const clean = (value: string) => value.replace(/[\r\n\t]+/g, " ").replace(/\s{2,}/g, " ").trim().slice(0, 120);

/** The visit's particulars as lines (who is coming, what they will check, what they bring), for an email or the invite. */
export function visitDetailLines(details: SiteVisitDetails): string[] {
  const bring = visitBringInWords(details.bring);
  return [...(visitPeopleInWords(details) ? [visitPeopleInWords(details)!] : []),
    ...(details.check ? [`What they will check: ${details.check}`] : []), ...(bring ? [`What they will bring: ${bring}`] : [])];
}

/**
 * The email about a visit to one side. `proposed` goes to the site ("<Company> wants to visit. Pick a time."), `suggested`
 * to the company; `confirmed`, `changed` and `cancelled` to both, with the calendar invite attached. When the other side
 * recorded a time agreed off Fullshift, the email has a "Wrong? Change it" link to the reader's page. No amount.
 */
export function siteVisitEmail(input: { to: VisitSide; event: VisitEvent; otherName: string; jobUrl: string; zone: VisitZone;
  length: VisitLength; times?: readonly string[]; start?: string; details?: SiteVisitDetails; actor?: VisitSide; recordedByOther?: boolean;
  /** A confirmation of a time one side typed in as agreed, not one picked from times offered. */
  recorded?: boolean;
  /** A proposal made after a confirmed time: the time that no longer stands. */
  replaces?: { startIso: string; lengthMinutes: VisitLength };
  /** A cancellation made because the site withdrew its job. */
  withdrawn?: boolean }):
  { subject: string; body: string } {
  const other = clean(input.otherName) || (input.to === "site" ? "A deployment company" : "The site");
  const when = input.start ? visitWhen(input.start, input.length, input.zone) : "";
  const link = `\n\nThis link opens your job without a password, so please don't forward it.\n\nOpen the job:\n${input.jobUrl}`;
  const lengthLine = `Length: ${VISIT_LENGTH_LABELS[input.length].toLowerCase()}.`;
  const timesList = (input.times ?? []).map(time => `- ${visitInstantInWords(time, input.zone)}`).join("\n");
  const details = input.details ? visitDetailLines(input.details) : [];
  if (input.event === "proposed")
    return { subject: `${other} wants to visit. Pick a time.`,
      body: `${input.replaces ? `${visitReplacesLine(visitWhen(input.replaces.startIso, input.replaces.lengthMinutes, input.zone))} `
        + "Your calendar keeps it until a new time is confirmed or the visit is cancelled.\n\n" : ""}`
        + `${other} proposed a site visit to your job. Pick one of these times (${visitZoneLabel(input.zone)}), or say none of them work and suggest others.\n\n${timesList}\n\n${lengthLine}`
        + `${details.length ? `\n${details.join("\n")}` : ""}${link}` };
  if (input.event === "suggested")
    return { subject: "The site suggested other times for the visit",
      body: `The site said none of your times work and suggested these (${visitZoneLabel(input.zone)}). Pick one, or propose again.\n\n${timesList}${link}` };
  if (input.event === "cancelled") {
    // `start` is given only when calendars hold the visit, and then the invite that cancels it is attached.
    const removed = when ? " The attached calendar message removes it from your calendar." : "";
    if (input.withdrawn)
      return { subject: "Site visit cancelled",
        body: input.to === "site" ? `You withdrew this job, so the site visit with ${other} planned for ${when} is cancelled.${removed}`
          : `The site withdrew this job, so the site visit planned for ${when} is cancelled.${removed}` };
    return { subject: "Site visit cancelled",
      body: `${input.actor === input.to ? "You cancelled" : `${input.to === "site" ? other : "The site"} cancelled`} the site visit that was `
        + `${when ? `planned for ${when}` : "being arranged"}.${removed} You can propose or record a new time on your job page.${link}` };
  }
  const changed = input.event === "changed";
  const recorded = input.recordedByOther === true;
  return { subject: `Site visit ${changed ? "changed" : "confirmed"}: ${when}`,
    body: `${visitLine(when)}\n\n${recorded ? `${input.to === "site" ? other : "The site"} recorded this time as agreed with you outside Fullshift.`
      : input.recorded && input.actor === input.to ? "You recorded this time." : changed ? "The time changed." : "The time is confirmed."}`
      + `\n\n${details.length ? `${details.join("\n")}\n\n` : ""}A calendar invite is attached.`
      + `${recorded ? `\n\nWrong? Change it:\n${input.jobUrl}` : ""}${link}` };
}

/** The reminder the day before (`today` when it is only queued on the day itself): the time, the arrival line and the site's rules, with the job's link. */
export function siteVisitReminderEmail(input: { when: string; rules: SiteVisitRules | null; details: SiteVisitDetails; jobUrl: string; today?: boolean }): { subject: string; body: string } {
  const rules = visitRuleLines(input.rules);
  const details = visitDetailLines(input.details);
  return { subject: `Site visit ${input.today ? "today" : "tomorrow"}: ${input.when}`,
    body: `${visitLine(input.when)}\n\nThis is your one reminder.${rules.length ? `\n\nThe site's rules for visitors:\n${rules.map(line => `- ${line}`).join("\n")}` : ""}`
      + `${details.length ? `\n\n${details.join("\n")}` : ""}\n\nOpen the job:\n${input.jobUrl}` };
}

/** The question the day after, with a signed one-press link for each answer (a GET records nothing). */
export function siteVisitFollowUpEmail(input: { otherName: string; yesUrl: string; noUrl: string; jobUrl: string }): { subject: string; body: string } {
  return { subject: "Did the visit happen?",
    body: `Press one to tell us whether the site visit with ${clean(input.otherName) || "the other side"} happened.\n\nYes:\n${input.yesUrl}\n\nNo:\n${input.noUrl}`
      + `\n\nOr answer on your job page:\n${input.jobUrl}` };
}

/** The invite's description lines: arrival, rules, who is coming, what they will check and bring. */
export function visitInviteLines(details: SiteVisitDetails, rules: SiteVisitRules | null): string[] {
  return [...(rules?.arrive ? [`Where to arrive: ${rules.arrive}`] : []),
    ...(rules?.choices.length ? [`Rules: ${visitRuleLines({ choices: rules.choices, arrive: "" }).join(", ")}`] : []), ...visitDetailLines(details)];
}

/* -------------------------------------------------------------------------------------- the transaction */

export type VisitRefusal = "invalid" | "not_met" | "withdrawn" | "past" | "wrong_state" | "not_offered" | "stale";
/** `stands`: a "No" recorded beside the other side's "Yes", which leaves the visit as happened. */
export type VisitResult = { ok: true; rev: number; already?: true; stands?: true } | { ok: false; reason: VisitRefusal };

type Mail = { to: VisitSide; event: VisitEvent; ics?: "REQUEST" | "CANCEL"; recordedByOther?: boolean };
type Decision = { ok: false; reason: VisitRefusal } | { ok: true; next: StoredSiteVisit; mail: Mail[]; introPatch?: Data; wait: "set" | "close" | "keep"; already?: true; stands?: true };
interface Ctx { visit: StoredSiteVisit | null; intro: Data; record: Data; nowMs: number; atIso: string; companyId: string; requestId: string }

const historyWith = (visit: StoredSiteVisit | null, item: HistoryItem): HistoryItem[] => [...(visit?.history ?? []), item].slice(-HISTORY_MAX);

/** The reminder time (the day before at 10:00 in the visit's zone) and the question's (the day after), or null when past. */
export function visitSchedule(startIso: string, zone: VisitZone, confirmedMs: number): { remindAtIso: string | null; followUpAtIso: string } {
  const date = visitLocalParts(startIso, zone).date;
  const remind = visitZonedToUtcIso(visitAddDays(date, -1), SEND_HOUR, zone);
  const follow = visitZonedToUtcIso(visitAddDays(date, 1), SEND_HOUR, zone) ?? new Date(Date.parse(startIso) + DAY_MS).toISOString();
  return { remindAtIso: remind && Date.parse(remind) > confirmedMs ? remind : null, followUpAtIso: follow };
}

/** `onWithdrawn`: the one step taken for a withdrawn job, cancelling its visit; every other step is refused there. */
async function transact(input: { requestId: string; companyId: string; actor: VisitSide; now?: () => Date; onWithdrawn?: boolean },
  decide: (ctx: Ctx) => Promise<Decision> | Decision): Promise<VisitResult> {
  const store = requireDb();
  const now = input.now ?? (() => new Date());
  const jobRef = store.collection("inboundRequests").doc(input.requestId);
  const introRef = jobRef.collection(INTRODUCTIONS_COLLECTION).doc(input.companyId);
  const waitRef = store.collection(SITE_VISIT_WAITS).doc(`${input.requestId}__${input.companyId}`);
  const { buildOutboxEntry, CAPTURE_OUTBOX_COLLECTION } = await import("./captureOutbox");
  const { captureUploadUrlFor } = await import("./captureUploadToken");
  const { toSection, withApplicantFirst } = await import("../../client/src/lib/jobPageSections");
  const { SITE_RESPONSES_SECTION } = await import("../../client/src/lib/jobPageSections");
  const { storedAliases } = await import("./jobCompanies");
  const { ROBOT_TEAM_ACCESS_COLLECTION } = await import("./robotTeamEarlyAccess");
  const { openShared } = await import("./introductionShared");
  return store.runTransaction(async (tx): Promise<VisitResult> => {
    const [job, introSnap, companySnap, waitSnap] = [await tx.get(jobRef), await tx.get(introRef),
      await tx.get(store.collection(ROBOT_TEAM_ACCESS_COLLECTION).doc(input.companyId)), await tx.get(waitRef)];
    const record = job.data() as Data | undefined, intro = introSnap.data();
    if (!record || !intro || typeof intro.cancelledAtIso === "string") return { ok: false, reason: "not_met" };
    if (await withdrawn(record) !== (input.onWithdrawn === true)) return { ok: false, reason: "withdrawn" };
    const date = now();
    const before = storedVisitOf(intro);
    const decision = await decide({ visit: before, intro, record, nowMs: date.getTime(), atIso: date.toISOString(),
      companyId: input.companyId, requestId: input.requestId });
    if (!decision.ok) return decision;
    const stands = decision.stands ? { stands: true as const } : {};
    if (decision.already) return { ok: true, rev: decision.next.rev, already: true, ...stands };
    const next = decision.next;
    const company = (companySnap.data() ?? {}) as Data;
    const siteTo = await siteEmailAddress(record), companyTo = String(company.email ?? "").trim().toLowerCase();
    const addresses: Record<VisitSide, string> = { site: siteTo, company: companyTo };
    const allowed: Record<VisitSide, boolean> = { site: false, company: false };
    for (const who of decision.mail.map(mail => mail.to)) allowed[who] = !previewOnly() && await mayEmail(tx, addresses[who]);
    // Every read is above; the writes follow.
    tx.update(introRef, { siteVisit: next, ...(decision.introPatch ?? {}) });
    if (decision.wait === "set" && next.start) {
      const schedule = visitSchedule(next.start, next.zone, date.getTime());
      tx.set(waitRef, { schemaVersion: 1, jobId: input.requestId, companyId: input.companyId, rev: next.rev, state: "open",
        remindAtIso: schedule.remindAtIso, followUpAtIso: schedule.followUpAtIso, zone: next.zone });
    } else if (decision.wait === "close" && waitSnap.exists) tx.set(waitRef, { state: "closed", closedAtIso: date.toISOString(), remindAtIso: null, followUpAtIso: null }, { merge: true });
    if (!decision.mail.length) return { ok: true, rev: next.rev, ...stands };
    const letter = storedAliases(record)[input.companyId] ?? null;
    const siteUrl = withApplicantFirst(toSection(captureUploadUrlFor(input.requestId, "owner", { via: "email" }), SITE_RESPONSES_SECTION), letter)
      .replace(/#.*$/, `#${SITE_VISIT_SECTION}`);
    const companyUrl = companyTo ? toSection(await companyJobLink(input.requestId, input.companyId, company, companyTo), SITE_VISIT_SECTION) : "";
    const siteShared = await openShared(intro.siteShared).catch(() => ({} as Record<string, string>));
    const location = siteShared.location || null;
    for (const mail of decision.mail) {
      if (!allowed[mail.to]) continue;
      const to = addresses[mail.to];
      // A cancellation names the time the calendars hold, a confirmation the visit's time now.
      const held = mail.ics === "CANCEL" ? before?.inCalendars : undefined;
      const start = mail.event === "cancelled" ? held?.startIso : next.start;
      const lengthMinutes = held?.lengthMinutes ?? next.details.lengthMinutes;
      const message = siteVisitEmail({ to: mail.to, event: mail.event, otherName: mail.to === "site" ? String(company.company ?? "") : "the site",
        jobUrl: mail.to === "site" ? siteUrl : companyUrl, zone: next.zone, length: lengthMinutes,
        times: mail.event === "proposed" ? next.options : mail.event === "suggested" ? next.suggested : undefined, start,
        details: next.details, actor: input.actor, recordedByOther: mail.recordedByOther, recorded: next.how === "recorded",
        replaces: mail.event === "proposed" ? next.inCalendars : undefined, withdrawn: input.onWithdrawn });
      const key = `${mail.to === "site" ? SITE_VISIT_SITE_EMAIL_KIND : SITE_VISIT_COMPANY_EMAIL_KIND}:${input.requestId}:${input.companyId}:${next.rev}:${mail.to}`;
      // A cancellation on a withdrawn job carries nothing of the site: no address, rules or names.
      const attachments = mail.ics && start ? [visitInviteAttachment(buildVisitInvite({ method: mail.ics, uid: next.uid, sequence: next.rev,
        startIso: start, lengthMinutes,
        summary: `Site visit with ${mail.to === "site" ? clean(String(company.company ?? "")) || "a deployment company" : "the site"}`,
        location: input.onWithdrawn ? null : location, lines: input.onWithdrawn ? [] : visitInviteLines(next.details, visitRulesOf(record)), attendee: to, nowIso: date.toISOString() }), mail.ics)] : undefined;
      tx.create(store.collection(CAPTURE_OUTBOX_COLLECTION).doc(key), buildOutboxEntry({ idempotencyKey: key, requestId: input.requestId,
        kind: mail.to === "site" ? SITE_VISIT_SITE_EMAIL_KIND : SITE_VISIT_COMPANY_EMAIL_KIND, to, subject: message.subject, body: message.body,
        ...(attachments ? { attachments } : {}) }));
    }
    return { ok: true, rev: next.rev };
  });
}

/* ---------------------------------------------------------------------------- outcomes of a booked visit */

/** The introduction's outcomes with "Site visit booked or done" appended for each side not done answering; null when none is added. */
async function visitOutcomes(intro: Data, sides: readonly VisitSide[], atIso: string): Promise<Data | null> {
  const { outcomeQuestionsEnded } = await import("./jobOutcomeGate");
  const { LATEST_OUTCOME_FIELD, latestBySide } = await import("./jobOutcomes");
  const add = sides.filter(who => !outcomeQuestionsEnded({ outcomes: intro.outcomes, finalTerms: intro.finalTerms }, who));
  if (!add.length) return null;
  const outcomes = [...(Array.isArray(intro.outcomes) ? intro.outcomes : []), ...add.map(by => ({ by, state: "site_visit", atIso, source: "visit" }))];
  return { outcomes, [LATEST_OUTCOME_FIELD]: latestBySide(outcomes, intro.finalTerms) };
}

/* ------------------------------------------------------------------------------------------ operations */

const carriesConfirmed = (visit: StoredSiteVisit | null) => Boolean(visit?.everConfirmed && visit.state !== "cancelled");
const carriedCalendar = (visit: StoredSiteVisit | null) =>
  visit && visit.state !== "cancelled" && visit.inCalendars ? { inCalendars: visit.inCalendars } : {};
const futureOnly = (times: readonly string[], nowMs: number) => times.every(time => Date.parse(time) > nowMs);
const newVisit = (visit: StoredSiteVisit | null, input: { requestId: string; companyId: string }): { no: number; uid: string; rev: number } => {
  const fresh = !visit || visit.state === "cancelled";
  const no = fresh ? (visit?.no ?? 0) + 1 : visit!.no;
  return { no, uid: fresh ? visitUid(input.requestId, input.companyId, no) : visit!.uid, rev: (visit?.rev ?? 0) + 1 };
};

/** The company proposes up to three times with the details; replaces an open proposal, or a confirmed or cancelled visit's state. */
export function proposeVisit(input: { requestId: string; companyId: string; proposal: unknown; now?: () => Date }): Promise<VisitResult> {
  const proposal = sanitizeVisitProposal(input.proposal);
  if (!proposal) return Promise.resolve({ ok: false, reason: "invalid" });
  return transact({ ...input, actor: "company" }, ctx => {
    if (!futureOnly(proposal.times, ctx.nowMs)) return { ok: false, reason: "past" };
    const base = newVisit(ctx.visit, input);
    const { times, zone, ...details } = proposal;
    return { ok: true, wait: "close", mail: [{ to: "site", event: "proposed" }], next: { schemaVersion: 1, ...base, zone, state: "proposed", options: times,
      details, ...(carriesConfirmed(ctx.visit) ? { everConfirmed: true } : {}), ...carriedCalendar(ctx.visit),
      history: historyWith(ctx.visit, { atIso: ctx.atIso, by: "company", event: "proposed" }) } };
  });
}

/** The site picks one of the company's proposed times: confirmed. */
export function pickVisitTime(input: { requestId: string; companyId: string; startIso: string; now?: () => Date }): Promise<VisitResult> {
  return transact({ ...input, actor: "site" }, ctx => confirmFrom(ctx, input, "site", "picked"));
}

/** The company picks one of the site's suggested times: confirmed. */
export function pickSuggestedTime(input: { requestId: string; companyId: string; startIso: string; now?: () => Date }): Promise<VisitResult> {
  return transact({ ...input, actor: "company" }, ctx => confirmFrom(ctx, input, "company", "company_picked"));
}

async function confirmFrom(ctx: Ctx, input: { requestId: string; companyId: string; startIso: string }, by: VisitSide,
  how: "picked" | "company_picked"): Promise<Decision> {
  const visit = ctx.visit;
  const offered = by === "site" ? visit?.state === "proposed" ? visit.options : undefined : visit?.state === "suggested" ? visit.suggested : undefined;
  if (!visit || !offered) return { ok: false, reason: "wrong_state" };
  if (!offered.includes(input.startIso)) return { ok: false, reason: "not_offered" };
  if (Date.parse(input.startIso) <= ctx.nowMs) return { ok: false, reason: "past" };
  return confirmed(ctx, { ...visit, ...newVisit(visit, input), start: input.startIso, how, state: "confirmed" }, by, how);
}

async function confirmed(ctx: Ctx, base: StoredSiteVisit, by: VisitSide, how: "picked" | "company_picked" | "recorded"): Promise<Decision> {
  const { options: _o, suggested: _s, cancelledBy: _c, cancelledAtIso: _ca, didNotHappen: _d, happened: _h, answers: _a, recordedBy: _r, ...rest } = base;
  const changed = base.everConfirmed === true;
  const next: StoredSiteVisit = { ...rest, state: "confirmed", how, ...(how === "recorded" ? { recordedBy: by } : {}), confirmedAtIso: ctx.atIso,
    everConfirmed: true, inCalendars: { startIso: base.start!, lengthMinutes: base.details.lengthMinutes }, history: historyWith(ctx.visit, { atIso: ctx.atIso, by, event: how === "recorded" ? "recorded" : "picked", startIso: base.start }) };
  const patch = await visitOutcomes(ctx.intro, ["site", "company"], ctx.atIso);
  const event: VisitEvent = changed ? "changed" : "confirmed";
  return { ok: true, wait: "set", next, introPatch: patch ?? undefined,
    mail: [{ to: "site", event, ics: "REQUEST", recordedByOther: how === "recorded" && by === "company" },
      { to: "company", event, ics: "REQUEST", recordedByOther: how === "recorded" && by === "site" }] };
}

/** The site says none of the proposed times work and suggests up to three of its own. */
export function suggestVisitTimes(input: { requestId: string; companyId: string; times: unknown; zone?: unknown; now?: () => Date }):
  Promise<VisitResult> {
  const times = sanitizeVisitTimes(input.times);
  // The zone the site typed them in, when it changed it; else the proposal's.
  const zone = isVisitZone(input.zone) ? input.zone : undefined;
  if (!times || (input.zone !== undefined && !zone)) return Promise.resolve({ ok: false, reason: "invalid" });
  return transact({ ...input, actor: "site" }, ctx => {
    const visit = ctx.visit;
    if (!visit || visit.state !== "proposed") return { ok: false, reason: "wrong_state" };
    if (!futureOnly(times, ctx.nowMs)) return { ok: false, reason: "past" };
    return { ok: true, wait: "close", mail: [{ to: "company", event: "suggested" }],
      next: { ...visit, ...(zone ? { zone } : {}), rev: visit.rev + 1, state: "suggested", suggested: times, history: historyWith(visit, { atIso: ctx.atIso, by: "site", event: "suggested" }) } };
  });
}

/** Either side records a time the two agreed outside Fullshift: confirmed at once; the other side presses nothing. */
export function recordAgreedVisit(input: { requestId: string; companyId: string; side: VisitSide; agreed: unknown; now?: () => Date }): Promise<VisitResult> {
  const agreed = sanitizeVisitAgreed(input.agreed);
  if (!agreed) return Promise.resolve({ ok: false, reason: "invalid" });
  return transact({ ...input, actor: input.side }, ctx => {
    const ms = Date.parse(agreed.start);
    if (ms < ctx.nowMs - VISIT_RECORD_PAST_MS || ms > ctx.nowMs + VISIT_RECORD_AHEAD_MS) return { ok: false, reason: "invalid" };
    const { zone, start, ...details } = agreed;
    const base = newVisit(ctx.visit, input);
    return confirmed(ctx, { schemaVersion: 1, ...base, zone, state: "confirmed", details, start,
      ...(carriesConfirmed(ctx.visit) ? { everConfirmed: true } : {}), history: ctx.visit?.history ?? [] }, input.side, "recorded");
  });
}

/** Both sides are sent the calendar cancellation when calendars hold the visit; else only the other side is told. */
function cancelled(ctx: Ctx, visit: StoredSiteVisit, by: VisitSide): Decision {
  const other: VisitSide = by === "site" ? "company" : "site";
  const { options: _o, suggested: _s, inCalendars, ...rest } = visit;
  return { ok: true, wait: "close", next: { ...rest, rev: visit.rev + 1, state: "cancelled", cancelledBy: by, cancelledAtIso: ctx.atIso,
    history: historyWith(visit, { atIso: ctx.atIso, by, event: "cancelled" }) },
  mail: inCalendars ? [{ to: "site", event: "cancelled", ics: "CANCEL" }, { to: "company", event: "cancelled", ics: "CANCEL" }]
    : [{ to: other, event: "cancelled" }] };
}

/** Either side cancels a visit that is proposed, suggested or confirmed. One confirmed before is cancelled in both calendars. */
export function cancelVisit(input: { requestId: string; companyId: string; side: VisitSide; now?: () => Date }): Promise<VisitResult> {
  return transact({ ...input, actor: input.side }, ctx => !ctx.visit || ctx.visit.state === "cancelled"
    ? { ok: false, reason: "wrong_state" } : cancelled(ctx, ctx.visit, input.side));
}

/** A visit still planned: in the calendars, not yet over and not said to have happened. */
const stillPlanned = (visit: StoredSiteVisit | null, nowMs: number): visit is StoredSiteVisit =>
  Boolean(visit && visit.state !== "cancelled" && !visit.happened && visit.inCalendars
    && Date.parse(visit.inCalendars.startIso) + visit.inCalendars.lengthMinutes * 60_000 > nowMs);

/** On the job while a withdrawn job's visits are still to be cancelled; the withdrawal's own write sets it. */
export const VISITS_TO_CANCEL_FIELD = "siteVisitCancelPending";

/**
 * Cancel every planned visit of one withdrawn job (the site's withdrawal cancels them), one transaction per company, then
 * clear the note on the job. Safe to run again: a visit already cancelled is left alone. Throws when one could not be done,
 * so the note stays and the worker tries again.
 */
export async function cancelVisitsOfWithdrawnJob(requestId: string, now: () => Date = () => new Date()): Promise<void> {
  const jobRef = requireDb().collection("inboundRequests").doc(requestId);
  const introductions = await jobRef.collection(INTRODUCTIONS_COLLECTION).orderBy("__name__").get();
  let failure: unknown;
  for (const doc of introductions.docs) {
    if (!stillPlanned(storedVisitOf(doc.data()), now().getTime())) continue;
    try {
      await transact({ requestId, companyId: doc.id, actor: "site", now, onWithdrawn: true }, ctx =>
        stillPlanned(ctx.visit, ctx.nowMs) ? cancelled(ctx, ctx.visit, "site") : { ok: false, reason: "wrong_state" });
    } catch (error) { failure ??= error; }
  }
  if (failure) throw failure;
  await jobRef.set({ [VISITS_TO_CANCEL_FIELD]: admin.firestore.FieldValue.delete() }, { merge: true });
}

/** The withdrawal worker's pass: every job whose visits are still to be cancelled. */
export async function cancelPendingWithdrawnVisits(now: () => Date = () => new Date()): Promise<void> {
  if (!db) return;
  const pending = await db.collection("inboundRequests").where(VISITS_TO_CANCEL_FIELD, "==", true).limit(25).get();
  for (const job of pending.docs) await cancelVisitsOfWithdrawnJob(job.id, now)
    .catch(error => logger.warn({ error, requestId: job.id }, "A withdrawn job's site visit is not cancelled yet; the next pass tries again"));
}

/**
 * A side's answer to "Did the visit happen?", from its page or its emailed link (`rev` names the visit the link asked about;
 * a changed visit makes it stale). "Yes" records the visit with its date: the "Site visit" mark with the visit's date for the
 * site, and the site visit answer (existing state) for the side, dated by the visit. "No" ends that visit: the page then
 * offers to propose or record a new time; after the other side's "Yes" it is only recorded. Never before the visit's start.
 */
export function answerVisitHappened(input: { requestId: string; companyId: string; side: VisitSide; answer: VisitAnswer; rev?: number; now?: () => Date }):
  Promise<VisitResult> {
  return transact({ ...input, actor: input.side }, async ctx => {
    const visit = ctx.visit;
    if (!visit || visit.state !== "confirmed" || !visit.start) return { ok: false, reason: "wrong_state" };
    if (input.rev !== undefined && input.rev !== visit.rev) return { ok: false, reason: "stale" };
    if (ctx.nowMs < Date.parse(visit.start)) return { ok: false, reason: "past" };
    const mine = visit.answers?.[input.side];
    // A visit still confirmed after this side's own "No" stands on the other side's "Yes": the same press again says so.
    if (mine?.a === input.answer) return { ok: true, wait: "keep", next: visit, mail: [], already: true, ...(mine.a === "no" ? { stands: true as const } : {}) };
    const answers = { ...(visit.answers ?? {}), [input.side]: { a: input.answer, atIso: ctx.atIso } };
    const history = historyWith(visit, { atIso: ctx.atIso, by: input.side, event: input.answer === "yes" ? "happened" : "did_not_happen" });
    if (input.answer === "no") {
      // The other side's "Yes" settles that it happened; one side's later "No" is kept, and does not overturn it.
      if (visit.answers?.[input.side === "site" ? "company" : "site"]?.a === "yes")
        return { ok: true, wait: "keep", mail: [], next: { ...visit, answers, history }, stands: true };
      const { options: _o, suggested: _s, ...rest } = visit;
      return { ok: true, wait: "close", mail: [], next: { ...rest, rev: visit.rev + 1, state: "cancelled", didNotHappen: true, cancelledBy: input.side,
        cancelledAtIso: ctx.atIso, answers, history } };
    }
    const { LATEST_OUTCOME_FIELD, latestBySide } = await import("./jobOutcomes");
    const { outcomeQuestionsEnded } = await import("./jobOutcomeGate");
    let introPatch: Data = {};
    if (input.side === "site") {
      const { siteProgressMark } = await import("./jobIntroductions");
      const { progress, outcomes } = await siteProgressMark(ctx.intro, "visit", true, () => new Date(ctx.nowMs), { atIso: visit.start });
      introPatch = { progress: { ...progress, updatedAtIso: ctx.atIso, markedBy: "site" }, ...(outcomes ? { outcomes, [LATEST_OUTCOME_FIELD]: latestBySide(outcomes, ctx.intro.finalTerms) } : {}) };
    } else if (!outcomeQuestionsEnded({ outcomes: ctx.intro.outcomes, finalTerms: ctx.intro.finalTerms }, "company")) {
      const outcomes = [...(Array.isArray(ctx.intro.outcomes) ? ctx.intro.outcomes : []), { by: "company", state: "site_visit", atIso: visit.start, source: "visit" }];
      introPatch = { outcomes, [LATEST_OUTCOME_FIELD]: latestBySide(outcomes, ctx.intro.finalTerms) };
    }
    return { ok: true, wait: "keep", mail: [], introPatch, next: { ...visit, rev: visit.rev, answers, happened: visit.happened ?? { by: input.side, atIso: ctx.atIso }, history } };
  });
}

/* ----------------------------------------------------------------------------------------------- pages */

/** The site's company id behind an alias letter on a job, for the site's routes. */
export async function companyIdForAlias(requestId: string, alias: string): Promise<string | undefined> {
  return (await ft()).companyIdForAlias(requestId, alias);
}

/** The visit and rules a site's page reads for one introduction (see `siteVisitViewOf`). */
export function siteVisitForSite(intro: Data, input: { zone: VisitZone | null; zoneGuess?: VisitZone; rules: SiteVisitRules | null; nowMs: number }): SiteVisitView {
  return siteVisitViewOf(storedVisitOf(intro), "site", input);
}

/** What the company's job page adds when it met the site on the job; nothing before. */
export async function companySiteVisitFor(requestId: string, companyId: string, nowMs = Date.now()): Promise<{ siteVisit?: CompanySiteVisitData }> {
  const store = requireDb();
  const jobRef = store.collection("inboundRequests").doc(requestId);
  const [intro, job] = await Promise.all([jobRef.collection(INTRODUCTIONS_COLLECTION).doc(companyId).get().then(s => s.data()), jobRef.get().then(s => s.data())]);
  if (!intro || typeof intro.cancelledAtIso === "string" || !job) return {};
  // The rules come beside the visit for any company that met the site, visit or none: visits can be arranged off Fullshift.
  const rules = visitRulesOf(job);
  return { siteVisit: { visit: siteVisitViewOf(storedVisitOf(intro), "company", { ...await jobZoneReading(job), rules, nowMs }), rules } };
}

/* -------------------------------------------------------------------------------------- the timed emails */

const followUpLinks = (requestId: string, companyId: string, by: VisitSide, rev: number, nowMs: number) => {
  const link = (answer: VisitAnswer) => `${appOrigin()}/api/site-visit/${createSiteVisitToken({ requestId, companyId, by, answer, rev, nowMs })}`;
  return { yes: link("yes"), no: link("no") };
};

/**
 * The ops monitor's pass (`betaOpsMonitor.ts`): every open wait whose reminder (the day before) or question (the day after)
 * has come, at most twenty a pass. Each is read again in its own transaction: only a visit still confirmed at the revision the
 * wait names gets either; a changed or cancelled visit closes the wait. One reminder and one question per side per visit
 * change (the outbox key holds the revision), so a second pass queues nothing new. Returns how many emails were queued.
 */
export async function sweepSiteVisitWaits(nowMs = Date.now()): Promise<number> {
  if (!db || previewOnly()) return 0;
  const store = db;
  // Only the waits whose reminder or question has come, the earliest first: one with neither due costs nothing.
  const due = new Map<string, string>();
  const dueIso = new Date(nowMs).toISOString();
  for (const field of ["remindAtIso", "followUpAtIso"] as const) {
    const done = field === "remindAtIso" ? "remindedAtIso" : "followedAtIso";
    const { docs } = await store.collection(SITE_VISIT_WAITS).where(field, "<=", dueIso).orderBy(field).limit(WAIT_PAGE).get();
    for (const doc of docs) {
      const wait = doc.data();
      if (wait.state !== "open" || wait[done] !== undefined) await clearSpentDates(doc.ref, spentDates);
      else if (!due.has(doc.id) || String(wait[field]) < due.get(doc.id)!) due.set(doc.id, String(wait[field]));
    }
  }
  const { buildOutboxEntry, CAPTURE_OUTBOX_COLLECTION } = await import("./captureOutbox");
  const { captureUploadUrlFor } = await import("./captureUploadToken");
  const { toSection, withApplicantFirst, SITE_RESPONSES_SECTION } = await import("../../client/src/lib/jobPageSections");
  const { storedAliases } = await import("./jobCompanies");
  const { ROBOT_TEAM_ACCESS_COLLECTION } = await import("./robotTeamEarlyAccess");
  let queued = 0;
  for (const [id] of [...due].sort((a, b) => a[1].localeCompare(b[1])).slice(0, WAITS_PER_PASS)) {
    try {
      queued += await store.runTransaction(async (tx): Promise<number> => {
        const waitRef = store.collection(SITE_VISIT_WAITS).doc(id);
        const wait = (await tx.get(waitRef)).data();
        if (!wait || wait.state !== "open") return 0;
        const jobRef = store.collection("inboundRequests").doc(String(wait.jobId));
        const [job, introSnap, companySnap] = [await tx.get(jobRef), await tx.get(jobRef.collection(INTRODUCTIONS_COLLECTION).doc(String(wait.companyId))),
          await tx.get(store.collection(ROBOT_TEAM_ACCESS_COLLECTION).doc(String(wait.companyId)))];
        const record = job.data() as Data | undefined, intro = introSnap.data();
        const visit = storedVisitOf(intro);
        const jobWithdrawn = !!record && await withdrawn(record);
        if (!record || !intro || typeof intro.cancelledAtIso === "string" || !visit || visit.state !== "confirmed" || visit.rev !== wait.rev || !visit.start
          || jobWithdrawn) {
          tx.set(waitRef, { state: "closed", closedAtIso: new Date(nowMs).toISOString(), remindAtIso: null, followUpAtIso: null }, { merge: true });
          // Also a job withdrawn before its withdrawal cancelled visits.
          if (jobWithdrawn && stillPlanned(visit, nowMs)) tx.set(jobRef, { [VISITS_TO_CANCEL_FIELD]: true }, { merge: true });
          return 0;
        }
        const remind = typeof wait.remindAtIso === "string" && wait.remindedAtIso === undefined && Date.parse(wait.remindAtIso) <= nowMs;
        const follow = typeof wait.followUpAtIso === "string" && wait.followedAtIso === undefined && Date.parse(wait.followUpAtIso) <= nowMs;
        const tooLate = nowMs >= Date.parse(visit.start);
        const today = visitLocalParts(new Date(nowMs).toISOString(), visit.zone).date === visitLocalParts(visit.start, visit.zone).date;
        const askFollow = follow && nowMs - Date.parse(wait.followUpAtIso) <= FOLLOW_UP_LATE_MS;
        const company = (companySnap.data() ?? {}) as Data;
        const siteTo = await siteEmailAddress(record), companyTo = String(company.email ?? "").trim().toLowerCase();
        const ok: Record<VisitSide, boolean> = { site: !!(remind || askFollow) && await mayEmail(tx, siteTo), company: !!(remind || askFollow) && await mayEmail(tx, companyTo) };
        const when = visitWhen(visit.start, visit.details.lengthMinutes, visit.zone);
        const letter = storedAliases(record)[String(wait.companyId)] ?? null;
        const siteUrl = withApplicantFirst(toSection(captureUploadUrlFor(String(wait.jobId), "owner", { via: "email" }), SITE_RESPONSES_SECTION), letter)
          .replace(/#.*$/, `#${SITE_VISIT_SECTION}`);
        const companyUrl = ok.company ? toSection(await companyJobLink(String(wait.jobId), String(wait.companyId), company, companyTo), SITE_VISIT_SECTION) : "";
        const rules = visitRulesOf(record);
        const rows: Array<{ key: string; kind: typeof SITE_VISIT_REMINDER_KIND | typeof SITE_VISIT_FOLLOWUP_KIND; to: string; message: { subject: string; body: string } }> = [];
        for (const who of ["site", "company"] as const) {
          if (!ok[who]) continue;
          const answeredAlready = visit.answers?.[who] !== undefined;
          const to = who === "site" ? siteTo : companyTo, jobUrl = who === "site" ? siteUrl : companyUrl;
          if (remind && !tooLate) rows.push({ key: `${SITE_VISIT_REMINDER_KIND}:${wait.jobId}:${wait.companyId}:${visit.rev}:${who}`, kind: SITE_VISIT_REMINDER_KIND, to,
            message: siteVisitReminderEmail({ when, rules, details: visit.details, jobUrl, today }) });
          if (askFollow && !answeredAlready) {
            const links = followUpLinks(String(wait.jobId), String(wait.companyId), who, visit.rev, nowMs);
            rows.push({ key: `${SITE_VISIT_FOLLOWUP_KIND}:${wait.jobId}:${wait.companyId}:${visit.rev}:${who}`, kind: SITE_VISIT_FOLLOWUP_KIND, to,
              message: siteVisitFollowUpEmail({ otherName: who === "site" ? String(company.company ?? "") : "the site", yesUrl: links.yes, noUrl: links.no, jobUrl }) });
          }
        }
        const existing = new Set<string>();
        for (const row of rows) if ((await tx.get(store.collection(CAPTURE_OUTBOX_COLLECTION).doc(row.key))).exists) existing.add(row.key);
        for (const row of rows) if (!existing.has(row.key)) tx.create(store.collection(CAPTURE_OUTBOX_COLLECTION).doc(row.key),
          buildOutboxEntry({ idempotencyKey: row.key, requestId: String(wait.jobId), kind: row.kind, to: row.to, subject: row.message.subject, body: row.message.body }));
        const nowIso = new Date(nowMs).toISOString();
        const finished = follow || (typeof wait.followUpAtIso === "string" && nowMs - Date.parse(wait.followUpAtIso) > FOLLOW_UP_LATE_MS);
        tx.set(waitRef, { ...(remind ? { remindedAtIso: nowIso, remindAtIso: null } : {}), ...(follow ? { followedAtIso: nowIso, followUpAtIso: null } : {}),
          ...(finished ? { state: "done", remindAtIso: null, followUpAtIso: null } : {}) }, { merge: true });
        return rows.filter(row => !existing.has(row.key)).length;
      });
    } catch (error) {
      logger.warn({ error, wait: id }, "Could not send a site visit's reminder or question; the next pass tries again");
    }
  }
  return queued;
}

/**
 * At dispatch (every other kind passes): a visit email is still true only while the introduction stands, the job is not
 * withdrawn and the visit is at the revision the row's key names, so a time that changed or was cancelled since is never sent
 * as the old one. A reminder or question also needs the visit confirmed, and a reminder a visit not begun. A calendar cancellation is for a UID that is
 * finished, so it stays true whatever comes after it. Reads only.
 */
export async function siteVisitEmailIsCurrent(entry: { kind: string; requestId: string; idempotencyKey: string;
  attachments?: ReadonlyArray<{ contentType?: string }> | null }, tx: Tx, now: () => number = Date.now): Promise<boolean> {
  if (!SITE_VISIT_KINDS.has(entry.kind)) return true;
  const parts = entry.idempotencyKey.split(":");
  const [kind, requestId, companyId, rev] = parts;
  if (!db || parts.length !== 5 || kind !== entry.kind || requestId !== entry.requestId || !companyId || !/^\d+$/.test(rev)) return false;
  const jobRef = db.collection("inboundRequests").doc(requestId);
  const [job, intro] = [(await tx.get(jobRef)).data(), (await tx.get(jobRef.collection(INTRODUCTIONS_COLLECTION).doc(companyId))).data()];
  const visit = storedVisitOf(intro);
  if (entry.attachments?.some(file => file.contentType === VISIT_CALENDAR_CONTENT_TYPE_CANCEL)) return !!visit && Number(rev) <= visit.rev;
  if (!job || !intro || typeof intro.cancelledAtIso === "string" || await withdrawn(job)) return false;
  if (!visit || visit.rev !== Number(rev)) return false;
  if (entry.kind === SITE_VISIT_REMINDER_KIND && !(visit.start && now() < Date.parse(visit.start))) return false;
  return entry.kind === SITE_VISIT_REMINDER_KIND || entry.kind === SITE_VISIT_FOLLOWUP_KIND ? visit.state === "confirmed" : true;
}

export { isVisitZone };
