/**
 * Optional text alerts (owner, 2026-11-28): a verified phone number on a site's job or a company's access record, the
 * code that proves it, and the way back in by phone. The texts themselves are queued and sent by `textOutbox.ts`.
 *
 * ## Dark until switched on
 *
 * Nothing here is shown, stored or sent unless BOTH hold: Twilio is configured (`isSmsConfigured`) and
 * `BLUEPRINT_TEXT_ALERTS=on`. With either off the routes answer 404, the status read carries no `textAlerts`, no page
 * shows a phone field, the producers queue no text and the pump sends none. The owner turns it on after the Privacy
 * Policy says Blueprint texts and a sender is registered.
 *
 * ## A phone number is a contact detail
 *
 * Stored on the record under one field, `text_alerts`:
 * `{ schemaVersion: 1, state, phone (bound encrypted field), ending (last two digits), phoneHash (keyed hash, for the
 *   lookup by phone), statementVersion, acceptedAtIso, verifiedAtIso, code?: { hash, expiresAtMs, wrongTries, sentAtIso },
 *   stoppedAtIso?, stopReason?, offAtIso?, updatedAtIso }`.
 * The number in the clear exists only in memory, for the one send. It is never logged, never in a URL, an email, an
 * analytics event, a company's or a site's payload, the brief, the task context or anything sent to the Pipeline; a
 * page is told only its last two digits (`textAlertsViewOf`). Turning texts off, or a STOP, deletes the number, its
 * digits and its hash; the consent record stays (`lastConsent`).
 *
 * The keyed hash is an HMAC-SHA256 under a key derived, for this purpose only, from the server's existing signing secret
 * (`BLUEPRINT_REQUEST_REVIEW_TOKEN_SECRET`, else `BLUEPRINT_SESSION_UI_TOKEN_SECRET`, else `PIPELINE_SYNC_TOKEN`: the same
 * resolution as `durableDailyCaps.ts` and the job links). Production refuses without one.
 *
 * ## Consent, recorded
 *
 * A number is texted (beyond its own code) only after the person read the consent sentence beside the field, pressed
 * "Text me a code" (the press carries that sentence's version, which must be the current one) and typed the code back.
 * The version and the times are recorded with the number.
 *
 * ## The code
 *
 * Six digits from `crypto.randomInt`, stored only as a keyed hash bound to the record and the number, good for ten
 * minutes; five wrong tries end it. At most 3 codes an hour and 5 a day per job (or company), and the same per number
 * (`consumeDailyCaps`, fail closed).
 */
import { createHmac, randomInt, timingSafeEqual } from "node:crypto";
import admin, { dbAdmin as db } from "../../client/src/lib/firebaseAdmin";
import { logger } from "../logger";
import { isSmsConfigured, sendSms } from "./sms";
import { consumeDailyCaps } from "./durableDailyCaps";
import { decryptBoundFieldValue, encryptBoundFieldValue, isBoundEncryptedField } from "./field-encryption";
import { COMPANY_TEXT_ALERTS_STATEMENT_VERSION, SITE_TEXT_ALERTS_STATEMENT_VERSION, textAlertsCode, textAlertsCodeText,
  usMobileNumber, type TextAlertsStopReason, type TextAlertsView } from "../../client/src/lib/textAlerts";

export const TEXT_ALERTS_FIELD = "text_alerts";
export type TextAlertsScope = "site" | "company";
type Data = Record<string, any>;
type Tx = FirebaseFirestore.Transaction;

const CODE_TTL_MS = 10 * 60 * 1000;
const CODE_MAX_WRONG = 5;
/** Codes per hour and per day, per job (or company) and per number. */
const CODES_PER_HOUR = 3;
const CODES_PER_DAY = 5;
/** Every text to one number in a UTC day, of any kind, codes included: the ceiling above the per-kind caps. */
export const TEXTS_PER_NUMBER_PER_DAY = 12;
/** Every text Blueprint sends in a UTC day, to anyone: the account's ceiling. */
export const TEXTS_PER_DAY = 300;

/* ------------------------------------------------------------------ the switch */

/** The explicit switch: exactly "on". Anything else, or nothing, is off. */
export function textAlertsSwitchOn(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.BLUEPRINT_TEXT_ALERTS?.trim().toLowerCase() === "on";
}

/** The whole feature: Twilio configured AND the switch on. */
export function textAlertsEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  return textAlertsSwitchOn(env) && isSmsConfigured(env);
}

/* ------------------------------------------------------------------ keyed hashes */

const PHONE_KEY_LABEL = "blueprint.text-alerts.phone-lookup.v1";
const CODE_KEY_LABEL = "blueprint.text-alerts.code.v1";

function signingSecret(env: NodeJS.ProcessEnv = process.env): string {
  const secret = env.BLUEPRINT_REQUEST_REVIEW_TOKEN_SECRET?.trim() || env.BLUEPRINT_SESSION_UI_TOKEN_SECRET?.trim()
    || env.PIPELINE_SYNC_TOKEN?.trim();
  if (secret) return secret;
  if (env.NODE_ENV === "production") throw new Error("text_alerts_secret_required");
  return "blueprint-text-alerts-dev-secret";
}

function derivedKey(label: string): Buffer {
  return createHmac("sha256", signingSecret()).update(label).digest();
}

/** The keyed hash of a number in E.164, for the lookup by phone. Never reversible without the server's secret. */
export function phoneLookupHash(e164: string): string {
  return createHmac("sha256", derivedKey(PHONE_KEY_LABEL)).update(e164).digest("hex");
}

function codeHash(scope: TextAlertsScope, id: string, phoneHash: string, code: string): string {
  return createHmac("sha256", derivedKey(CODE_KEY_LABEL)).update(`${scope}\u0000${id}\u0000${phoneHash}\u0000${code}`).digest("hex");
}

/** The associated data the number's encryption is bound to: it opens only on the record it was stored on. */
const phoneBinding = (scope: TextAlertsScope, id: string) => `${TEXT_ALERTS_FIELD}:${scope}:${id}`;

/* ------------------------------------------------------------------ the record */

export const statementVersionFor = (scope: TextAlertsScope) =>
  scope === "site" ? SITE_TEXT_ALERTS_STATEMENT_VERSION : COMPANY_TEXT_ALERTS_STATEMENT_VERSION;

function recordRef(scope: TextAlertsScope, id: string) {
  if (!db) throw new Error("text_alerts_store_unavailable");
  return db.collection(scope === "site" ? "inboundRequests" : "robotTeamAccess").doc(id);
}

const fieldDelete = () => admin.firestore.FieldValue.delete();
/** Every key that holds the number, its digits, its hash or a code: what "off" and "stopped" take away. */
const NUMBER_KEYS = ["phone", "ending", "phoneHash", "code", "verifiedAtIso"] as const;
const clearedNumber = () => Object.fromEntries(NUMBER_KEYS.map(key => [key, fieldDelete()]));

/** Texts are on: a verified number, under a recorded statement. */
export function textAlertsAreOn(stored: unknown): boolean {
  const value = stored as Data | null | undefined;
  return value?.state === "on" && typeof value.verifiedAtIso === "string" && typeof value.phoneHash === "string"
    && isBoundEncryptedField(value.phone) && (value.statementVersion === SITE_TEXT_ALERTS_STATEMENT_VERSION
      || value.statementVersion === COMPANY_TEXT_ALERTS_STATEMENT_VERSION);
}

/** What a page is told: the state and, while a number is held, its last two digits. Never the number. */
export function textAlertsViewOf(stored: unknown): TextAlertsView {
  const value = (stored && typeof stored === "object" ? stored : {}) as Data;
  const ending = typeof value.ending === "string" && /^\d{2}$/.test(value.ending) ? value.ending : undefined;
  if (value.state === "stopped") {
    const stopReason: TextAlertsStopReason = value.stopReason === "number_failed" ? "number_failed" : "replied_stop";
    return { available: true, state: "stopped", stopReason };
  }
  if (textAlertsAreOn(value)) return { available: true, state: "on", ...(ending ? { ending } : {}) };
  if (value.state === "code_sent" && ending && value.code && Number(value.code.expiresAtMs) > Date.now()
    && Number(value.code.wrongTries ?? 0) < CODE_MAX_WRONG)
    return { available: true, state: "code_sent", ending };
  return { available: true, state: "off" };
}

/** The number in the clear, for one send only, or null. */
export async function openAlertPhone(scope: TextAlertsScope, id: string, stored: unknown): Promise<string | null> {
  const value = stored as Data | null | undefined;
  if (!value || !isBoundEncryptedField(value.phone)) return null;
  try {
    const e164 = usMobileNumber(await decryptBoundFieldValue(value.phone, phoneBinding(scope, id)));
    return e164 && phoneLookupHash(e164) === value.phoneHash ? e164 : null;
  } catch {
    return null;
  }
}

/** A site's job may hold texts: on record, not withdrawn, not an internal test job. */
async function siteMayHoldTexts(record: Data | undefined): Promise<boolean> {
  if (!record) return false;
  const [{ projectWebsiteCaptureRights }, { isInternalTestJob }] = await Promise.all([import("./websiteCaptureRights"),
    import("./internalTestJob")]);
  return !projectWebsiteCaptureRights(record).consent_revoked && !record.capture_withdrawal && !isInternalTestJob(record);
}

/**
 * A STOP (Twilio's 21610) or another permanent refusal of the number: texts are off, the number is deleted, and the page
 * says why. Written in the caller's transaction, after its reads.
 */
export function stopTextAlertsInTransaction(tx: Tx, scope: TextAlertsScope, id: string, reason: TextAlertsStopReason, atIso: string) {
  tx.set(recordRef(scope, id), { [TEXT_ALERTS_FIELD]: { ...clearedNumber(), state: "stopped", stopReason: reason,
    stoppedAtIso: atIso, updatedAtIso: atIso } }, { merge: true });
}

/** Twilio's codes for a number that cannot take our texts: invalid, not a mobile, unreachable, not allowed. */
const NUMBER_REFUSED_CODES = new Set([21211, 21214, 21217, 21401, 21407, 21408, 21421, 21612, 21614]);
export const TWILIO_OPTED_OUT = 21610;
/** A refusal that is about the number, and what it means: STOP, or a number that cannot take texts. */
export function numberRefusalOf(result: { sent: boolean; errorCode?: number }): TextAlertsStopReason | null {
  if (result.sent || typeof result.errorCode !== "number") return null;
  if (result.errorCode === TWILIO_OPTED_OUT) return "replied_stop";
  return NUMBER_REFUSED_CODES.has(result.errorCode) ? "number_failed" : null;
}

/* ------------------------------------------------------------------ the caps */

const utcHour = (now: Date) => String(now.getUTCHours()).padStart(2, "0");

/** The ceiling every text counts against: per number per day, and every text in a day. */
export function sendCaps(e164: string) {
  return [{ name: "text_send_number", limit: TEXTS_PER_NUMBER_PER_DAY, subject: e164 }, { name: "text_send_all", limit: TEXTS_PER_DAY }];
}

/* ------------------------------------------------------------------ start, confirm, off */

export type TextAlertsRefusal = "statement_changed" | "number_invalid" | "too_many_codes" | "number_refused" | "not_available"
  | "wrong_code" | "code_ended" | "unavailable";
export type TextAlertsResult = { ok: true; view: TextAlertsView } | { ok: false; reason: TextAlertsRefusal };

/**
 * "Text me a code": the number, under the consent sentence the page showed. Checks the caps (fail closed), stores the
 * number encrypted with a fresh code's keyed hash, then texts the code once. A number Twilio refuses is not kept.
 */
export async function startTextAlerts(input: { scope: TextAlertsScope; id: string; phone: unknown; statementVersion: unknown },
  now: () => Date = () => new Date()): Promise<TextAlertsResult> {
  if (!textAlertsEnabled() || !db) return { ok: false, reason: "not_available" };
  if (input.statementVersion !== statementVersionFor(input.scope)) return { ok: false, reason: "statement_changed" };
  const e164 = usMobileNumber(input.phone);
  if (!e164) return { ok: false, reason: "number_invalid" };
  const ref = recordRef(input.scope, input.id);
  const current = (await ref.get()).data();
  if (!current || (input.scope === "site" && !await siteMayHoldTexts(current))) return { ok: false, reason: "not_available" };
  const at = now();
  const hour = utcHour(at);
  const caps = await consumeDailyCaps({ scope: "text_alert_codes", failClosed: true, caps: [
    { name: `text_code_${input.scope}`, limit: CODES_PER_DAY, subject: input.id },
    { name: `text_code_${input.scope}_h${hour}`, limit: CODES_PER_HOUR, subject: input.id },
    { name: "text_code_number", limit: CODES_PER_DAY, subject: e164 },
    { name: `text_code_number_h${hour}`, limit: CODES_PER_HOUR, subject: e164 },
    ...sendCaps(e164)] }, { now });
  if (!caps.allowed) return { ok: false, reason: caps.reason === "limit_reached" ? "too_many_codes" : "unavailable" };
  const phoneHash = phoneLookupHash(e164);
  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  const atIso = at.toISOString();
  const phone = await encryptBoundFieldValue(e164, phoneBinding(input.scope, input.id));
  const statementVersion = statementVersionFor(input.scope);
  const written = await db.runTransaction(async tx => {
    const record = (await tx.get(ref)).data();
    if (!record || (input.scope === "site" && !await siteMayHoldTexts(record))) return false;
    // A new number (or the same one again) starts over: whatever was on, stopped or waiting is replaced.
    tx.set(ref, { [TEXT_ALERTS_FIELD]: { ...clearedNumber(), schemaVersion: 1, state: "code_sent", phone, ending: e164.slice(-2),
      phoneHash, statementVersion, acceptedAtIso: atIso, stoppedAtIso: fieldDelete(), stopReason: fieldDelete(), offAtIso: fieldDelete(),
      code: { hash: codeHash(input.scope, input.id, phoneHash, code), expiresAtMs: at.getTime() + CODE_TTL_MS, wrongTries: 0,
        sentAtIso: atIso }, updatedAtIso: atIso } }, { merge: true });
    return true;
  });
  if (!written) return { ok: false, reason: "not_available" };
  // One send, never retried: a code that did not arrive is asked for again, inside the caps.
  const result = await sendSms({ to: e164, body: textAlertsCodeText(code) });
  if (!result.sent && (numberRefusalOf(result) || result.reason === "invalid_number")) {
    await db.runTransaction(async tx => {
      const stored = (await tx.get(ref)).data()?.[TEXT_ALERTS_FIELD];
      if (stored?.phoneHash !== phoneHash || stored?.state !== "code_sent") return;
      tx.set(ref, { [TEXT_ALERTS_FIELD]: { ...clearedNumber(), state: "off", offAtIso: now().toISOString(), updatedAtIso: now().toISOString() } },
        { merge: true });
    });
    return { ok: false, reason: "number_refused" };
  }
  if (!result.sent) logger.warn({ scope: input.scope, httpStatus: result.httpStatus ?? null, errorCode: result.errorCode ?? null },
    "A text alert code may not have been sent; the person can ask for a new one");
  return { ok: true, view: { available: true, state: "code_sent", ending: e164.slice(-2) } };
}

/** "Confirm": the code typed back. Right, texts are on; wrong, one try fewer; ended, a new code is needed. */
export async function confirmTextAlerts(input: { scope: TextAlertsScope; id: string; code: unknown },
  now: () => Date = () => new Date()): Promise<TextAlertsResult> {
  if (!textAlertsEnabled() || !db) return { ok: false, reason: "not_available" };
  const code = textAlertsCode(input.code);
  const ref = recordRef(input.scope, input.id);
  const store = db;
  return store.runTransaction(async (tx): Promise<TextAlertsResult> => {
    const record = (await tx.get(ref)).data();
    if (!record || (input.scope === "site" && !await siteMayHoldTexts(record))) return { ok: false, reason: "not_available" };
    const stored = record[TEXT_ALERTS_FIELD] as Data | undefined;
    const pending = stored?.state === "code_sent" ? stored.code as Data | undefined : undefined;
    const atMs = now().getTime();
    const atIso = now().toISOString();
    if (!pending || typeof pending.hash !== "string" || !(Number(pending.expiresAtMs) > atMs)
      || Number(pending.wrongTries ?? 0) >= CODE_MAX_WRONG || typeof stored?.phoneHash !== "string")
      return { ok: false, reason: "code_ended" };
    const expected = Buffer.from(pending.hash, "hex");
    const given = Buffer.from(code ? codeHash(input.scope, input.id, stored.phoneHash, code) : "", "hex");
    if (!code || given.length !== expected.length || !timingSafeEqual(given, expected)) {
      const wrongTries = Number(pending.wrongTries ?? 0) + 1;
      tx.set(ref, { [TEXT_ALERTS_FIELD]: wrongTries >= CODE_MAX_WRONG ? { code: fieldDelete(), updatedAtIso: atIso }
        : { code: { wrongTries }, updatedAtIso: atIso } }, { merge: true });
      return { ok: false, reason: wrongTries >= CODE_MAX_WRONG ? "code_ended" : "wrong_code" };
    }
    tx.set(ref, { [TEXT_ALERTS_FIELD]: { state: "on", verifiedAtIso: atIso, code: fieldDelete(), updatedAtIso: atIso,
      lastConsent: { statementVersion: stored.statementVersion, acceptedAtIso: stored.acceptedAtIso, verifiedAtIso: atIso } } },
    { merge: true });
    return { ok: true, view: { available: true, state: "on", ending: String(stored.ending ?? "") } };
  });
}

/** "Turn off": the number, its digits and its hash are deleted. The consent record stays. */
export async function turnOffTextAlerts(input: { scope: TextAlertsScope; id: string }, now: () => Date = () => new Date()):
  Promise<TextAlertsResult> {
  if (!textAlertsEnabled() || !db) return { ok: false, reason: "not_available" };
  const ref = recordRef(input.scope, input.id);
  const atIso = now().toISOString();
  await db.runTransaction(async tx => {
    const record = (await tx.get(ref)).data();
    if (!record?.[TEXT_ALERTS_FIELD]) return;
    tx.set(ref, { [TEXT_ALERTS_FIELD]: { ...clearedNumber(), state: "off", offAtIso: atIso, stoppedAtIso: fieldDelete(),
      stopReason: fieldDelete(), updatedAtIso: atIso } }, { merge: true });
  });
  return { ok: true, view: { available: true, state: "off" } };
}

/** The view for a record, read fresh. */
export async function readTextAlertsView(scope: TextAlertsScope, id: string): Promise<TextAlertsView | null> {
  if (!textAlertsEnabled() || !db) return null;
  return textAlertsViewOf((await recordRef(scope, id).get()).data()?.[TEXT_ALERTS_FIELD]);
}

/* ------------------------------------------------------------------ a way back in */

/** Asks per number per UTC day, and per network address per hour. */
const FINDS_PER_NUMBER_PER_DAY = 3;
const FINDS_PER_ADDRESS_PER_HOUR = 5;
/** The most recent jobs a number is on that are texted a link, one text each. */
const FIND_MAX_JOBS = 3;
const FIND_READ_LIMIT = 20;

const inFlight = new Set<Promise<void>>();
/** Tests only: wait for the asks answered so far to finish their work. */
export async function settleFindsForTests(): Promise<void> { await Promise.all([...inFlight]); }

/**
 * "Text me my link", after the asker was already answered (`FIND_BY_PHONE_ANSWER`): nothing here changes what or when
 * the asker is told. Within the caps, it texts a fresh owner link for each of the (at most three) most recent jobs whose
 * texts are on for that number and that are not withdrawn, one text each, queued in the text outbox. Logs nothing
 * that says whether the number is known.
 */
export function findJobsByPhoneSoon(input: { phone: unknown; address: string }, now: () => Date = () => new Date()): void {
  const work = findJobsByPhone(input, now).catch(() => {
    logger.warn({ event: "text_alerts_find_failed" }, "A lost-link ask by phone could not be completed");
  });
  inFlight.add(work);
  void work.finally(() => inFlight.delete(work));
}

async function findJobsByPhone(input: { phone: unknown; address: string }, now: () => Date): Promise<void> {
  if (!textAlertsEnabled() || !db) return;
  const store = db;
  const at = now();
  // The address's cap counts every ask, whatever number it carries.
  const byAddress = await consumeDailyCaps({ scope: "text_find_address", failClosed: true,
    caps: [{ name: `text_find_address_h${utcHour(at)}`, limit: FINDS_PER_ADDRESS_PER_HOUR, subject: input.address || "unknown" }] },
  { now });
  if (!byAddress.allowed) return;
  const e164 = usMobileNumber(input.phone);
  if (!e164) return;
  const byNumber = await consumeDailyCaps({ scope: "text_find_number", failClosed: true,
    caps: [{ name: "text_find_number", limit: FINDS_PER_NUMBER_PER_DAY, subject: e164 }] }, { now });
  if (!byNumber.allowed) return;
  const phoneHash = phoneLookupHash(e164);
  const snapshot = await store.collection("inboundRequests").where(`${TEXT_ALERTS_FIELD}.phoneHash`, "==", phoneHash)
    .limit(FIND_READ_LIMIT).get();
  const candidates: Array<{ id: string; atIso: string }> = [];
  for (const doc of snapshot.docs) {
    const record = doc.data() as Data;
    if (!textAlertsAreOn(record[TEXT_ALERTS_FIELD]) || record[TEXT_ALERTS_FIELD].phoneHash !== phoneHash) continue;
    if (!await siteMayHoldTexts(record)) continue;
    const created = record.createdAt?.toDate?.() instanceof Date ? record.createdAt.toDate().toISOString()
      : typeof record.createdAt === "string" ? record.createdAt : String(record[TEXT_ALERTS_FIELD].verifiedAtIso);
    candidates.push({ id: doc.id, atIso: created });
  }
  candidates.sort((a, b) => b.atIso.localeCompare(a.atIso));
  const { queueLinkByPhoneText, deliverTextOutboxSoon } = await import("./textOutbox");
  for (const job of candidates.slice(0, FIND_MAX_JOBS)) await queueLinkByPhoneText(job.id, phoneHash, at);
  if (candidates.length) deliverTextOutboxSoon();
}
