/**
 * `job_facts` on a site's job (PACKAGE_E E1): the site's tap answers to a few quick questions.
 *
 * The code lists, labels and words live in `client/src/lib/jobFacts.ts` so both pages read the same
 * ones; this file adds what only the server does: validate a choice or bounded measurement, write it (or take it off),
 * and read the stored value back for a payload. Free text is never accepted: an answer to a question of the job's
 * brief (`client/src/lib/jobBrief.ts`) is the index of the choice tapped, under `custom`. An answer the job's brief read
 * from the site's own description is written with the brief (`server/utils/jobBrief.ts`), never here.
 */
import admin, { dbAdmin as db } from "../../client/src/lib/firebaseAdmin";
import { robotKindsOf, type RobotKind } from "../../client/src/lib/companyProfiles";
import { ROBOT_PREFERENCE_FIELD } from "../../client/src/lib/robotPreference";
import { OPEN_TO_FIELD, type OpenToCode } from "../../client/src/lib/openTo";
import { retryOnContention } from "./contentionRetry";
import { questionSaveFields } from "./siteQuestionSaves";
import { JOB_END_DATE_FIELD, JOB_START_DATE_FIELD, type JobDates } from "../../client/src/lib/jobDates";
import { projectWebsiteCaptureRights } from "./websiteCaptureRights";
import {
  CUSTOM_JOB_FACT_ID, JOB_FACT_KEYS, elsewhereCountAsked, factsForYear, timingYearOf, isCustomJobFactAnswer, isJobFactCode, isJobFactKey, sanitizeJobFacts, type CustomJobFactAnswer,
  type JobFactKey, type JobFacts,
} from "../../client/src/lib/jobFacts";

export {
  JOB_FACT_CHOICES, JOB_FACT_KEYS, JOB_FACT_QUESTIONS, JOB_FACTS_NUDGE, WEIGHT_RANGE_KG, jobFactsInWords,
  sanitizeJobFacts, weightLowerBoundKg, weightUpperBoundKg, type JobFactKey, type JobFacts,
} from "../../client/src/lib/jobFacts";

export const JOB_FACTS_FIELD = "job_facts";

export type JobFactTap = { key: JobFactKey; code: string };
export type JobFactTapRefusal = "body_not_object" | "unexpected_field" | "unknown_question" | "unknown_answer";

/** Exactly `{ key, code }` with a known question and a valid answer for it. */
export function parseJobFactTap(body: unknown): { ok: true; tap: JobFactTap } | { ok: false; reason: JobFactTapRefusal } {
  if (!body || typeof body !== "object" || Array.isArray(body)) return { ok: false, reason: "body_not_object" };
  const raw = body as Record<string, unknown>;
  if (Object.keys(raw).some(field => field !== "key" && field !== "code")) return { ok: false, reason: "unexpected_field" };
  if (!isJobFactKey(raw.key)) return { ok: false, reason: "unknown_question" };
  if (!isJobFactCode(raw.key, raw.code)) return { ok: false, reason: "unknown_answer" };
  return { ok: true, tap: { key: raw.key, code: raw.code as string } };
}

/**
 * Exactly `{ remove: key }`: the site takes an answer off (owner, 2026-12-02: an answer read from its description, which
 * it sees as "We read", can be removed). A known question only.
 */
export function parseJobFactRemoval(body: unknown): { ok: true; key: JobFactKey } | { ok: false; reason: JobFactTapRefusal } {
  if (!body || typeof body !== "object" || Array.isArray(body)) return { ok: false, reason: "body_not_object" };
  const raw = body as Record<string, unknown>;
  if (Object.keys(raw).some(field => field !== "remove")) return { ok: false, reason: "unexpected_field" };
  if (!isJobFactKey(raw.remove)) return { ok: false, reason: "unknown_question" };
  return { ok: true, key: raw.remove };
}

/**
 * The stored value with one answer set (`code`) or taken off (null): the brief's own answers stay as they are; an answer
 * read from the description that the site changes or removes is no longer marked as read (it is the site's own now), and
 * one it removes keeps the words it was read from, so the same words never fill it again (`mergeDescriptionReads`).
 */
function withAnswer(current: JobFacts | null, key: JobFactKey, code: string | null, now: Date, postedAtMs?: number): JobFacts {
  const next: Record<string, string> = {};
  for (const item of JOB_FACT_KEYS) if (current?.[item] && item !== key) next[item] = current[item] as string;
  if (code !== null) next[key] = code;
  // How many others goes with the answer on where else that asks it (design 2026-12-14): one that needs no count takes it off.
  if (!elsewhereCountAsked(next.elsewhere)) delete next.elsewhereCount;
  const from = { ...(current?.fromDescription ?? {}) } as Record<string, string>;
  const removed = { ...(current?.removedFromDescription ?? {}) } as Record<string, string>;
  if (code === null && from[key] !== undefined) removed[key] = from[key];
  delete from[key];
  if (code !== null) delete removed[key];
  // "This year" keeps the year it was said in, whatever is answered later.
  const timingYear = next.timing !== "this_year" ? undefined
    : (key !== "timing" && current ? timingYearOf(current, postedAtMs) : null) ?? now.getUTCFullYear();
  return { ...next, ...(timingYear ? { timingYear } : {}), ...(current?.custom ? { custom: current.custom } : {}), ...(Object.keys(from).length ? { fromDescription: from } : {}),
    ...(Object.keys(removed).length ? { removedFromDescription: removed } : {}), updatedAtIso: now.toISOString() } as JobFacts;
}

/** One tap on a question of the job's brief: the row's id, and the index of the choice tapped or "unsure". */
export type CustomJobFactTap = { id: string; code: CustomJobFactAnswer; version: string };

/** The brief's version as the site's page received it (`siteJobBriefPayload`): 16 hex characters. */
const BRIEF_VERSION = /^[0-9a-f]{16}$/;

/**
 * Exactly `{ custom, code, version }`: a brief row's id, a choice index or "unsure", and the version of the brief the
 * site's page showed. Whether the job's current brief is that version and asks that question, with that many choices,
 * is checked when it is saved (`saveCustomJobFactTap`).
 */
export function parseCustomJobFactTap(body: unknown): { ok: true; tap: CustomJobFactTap } | { ok: false; reason: JobFactTapRefusal } {
  if (!body || typeof body !== "object" || Array.isArray(body)) return { ok: false, reason: "body_not_object" };
  const raw = body as Record<string, unknown>;
  if (Object.keys(raw).some(field => field !== "custom" && field !== "code" && field !== "version")) return { ok: false, reason: "unexpected_field" };
  if (typeof raw.custom !== "string" || !CUSTOM_JOB_FACT_ID.test(raw.custom)) return { ok: false, reason: "unknown_question" };
  if (!isCustomJobFactAnswer(raw.code)) return { ok: false, reason: "unknown_answer" };
  if (typeof raw.version !== "string" || !BRIEF_VERSION.test(raw.version)) return { ok: false, reason: "unknown_question" };
  return { ok: true, tap: { id: raw.custom, code: raw.code, version: raw.version } };
}

/** The stored answers of a job record, known codes only, or null. For the site's and the company's payloads. */
export function readJobFacts(record: Record<string, unknown> | null | undefined, now = new Date()): JobFacts | null {
  return factsForYear(sanitizeJobFacts(record?.[JOB_FACTS_FIELD]), now, jobPostedMs(record));
}

/** When the job was posted: its `createdAt`, a stored time or an ISO string. */
export function jobPostedMs(record: Record<string, unknown> | null | undefined): number | undefined {
  const value = record?.createdAt as { toMillis?: () => number } | string | undefined;
  const at = typeof value === "string" ? Date.parse(value) : value?.toMillis?.();
  return at !== undefined && Number.isFinite(at) ? at : undefined;
}

export class JobFactsRefused extends Error {
  constructor(readonly code: "job_missing" | "consent_withdrawn" | "store_unavailable" | "unknown_question" | "unknown_answer"
    | "brief_changed") { super(code); }
}

/**
 * Write one tap onto the job, in one transaction that re-reads the job: a job whose site withdrew is
 * refused, and nothing is written. Returns the stored answers after the write.
 */
export async function saveJobFactTap(requestId: string, tap: JobFactTap, now = new Date()): Promise<JobFacts> {
  return writeJobFact(requestId, tap.key, tap.code, now);
}

/** Take one answer off the job (`parseJobFactRemoval`), in the same kind of transaction as a tap. */
export async function removeJobFactAnswer(requestId: string, key: JobFactKey, now = new Date()): Promise<JobFacts> {
  return writeJobFact(requestId, key, null, now);
}

async function writeJobFact(requestId: string, key: JobFactKey, code: string | null, now: Date): Promise<JobFacts> {
  if (!db) throw new JobFactsRefused("store_unavailable");
  const store = db;
  const ref = store.collection("inboundRequests").doc(requestId);
  return retryOnContention(() => store.runTransaction(async tx => {
    const snapshot = await tx.get(ref);
    if (!snapshot.exists) throw new JobFactsRefused("job_missing");
    const record = (snapshot.data() ?? {}) as Record<string, unknown>;
    if (projectWebsiteCaptureRights(record).consent_revoked) throw new JobFactsRefused("consent_withdrawn");
    const current = readJobFacts(record, now);
    // How many others is asked only once where else is answered with other workstations, other locations or both.
    if (key === "elsewhereCount" && code !== null && !elsewhereCountAsked(current?.elsewhere)) throw new JobFactsRefused("unknown_question");
    // The answers to the job brief's own questions stay as they are.
    const stored = withAnswer(current, key, code, now, jobPostedMs(record));
    // Replace both maps in full so removing an answer also removes its save time. No other fields change.
    const fields = { [JOB_FACTS_FIELD]: stored, ...questionSaveFields(record, stored, key, now) };
    tx.set(ref, fields, { mergeFields: Object.keys(fields) });
    return stored;
  }));
}

/**
 * Write the kinds of robot the site wants (owner, 2026-12-01; `client/src/lib/robotPreference.ts`), already checked as a
 * closed list, each kind once, in one transaction that re-reads the job: a job whose site withdrew is refused and nothing
 * is written. An empty list is any kind: the field is removed, so the job reads as one whose site never chose. Every other
 * field on the job is untouched. Returns the kinds stored.
 */
export async function saveRobotPreference(requestId: string, kinds: readonly RobotKind[]): Promise<RobotKind[]> {
  if (!db) throw new JobFactsRefused("store_unavailable");
  const store = db;
  const ref = store.collection("inboundRequests").doc(requestId);
  const stored = robotKindsOf(kinds);
  return retryOnContention(() => store.runTransaction(async tx => {
    const snapshot = await tx.get(ref);
    if (!snapshot.exists) throw new JobFactsRefused("job_missing");
    const record = (snapshot.data() ?? {}) as Record<string, unknown>;
    if (projectWebsiteCaptureRights(record).consent_revoked) throw new JobFactsRefused("consent_withdrawn");
    tx.update(ref, { [ROBOT_PREFERENCE_FIELD]: stored.length ? stored : admin.firestore.FieldValue.delete() });
    return stored;
  }));
}

/**
 * Write what the site would be open to (design 2026-12-14; `client/src/lib/openTo.ts`), already checked as a closed list,
 * each once, "Just exploring for now" alone, in one transaction that re-reads the job: a job whose site withdrew is refused
 * and nothing is written. An empty list takes the answer and its save time off. Returns the choices stored.
 */
export async function saveOpenTo(requestId: string, openTo: readonly OpenToCode[]): Promise<OpenToCode[]> {
  if (!db) throw new JobFactsRefused("store_unavailable");
  const store = db;
  const ref = store.collection("inboundRequests").doc(requestId);
  const stored = [...openTo];
  return retryOnContention(() => store.runTransaction(async tx => {
    const snapshot = await tx.get(ref);
    if (!snapshot.exists) throw new JobFactsRefused("job_missing");
    const record = (snapshot.data() ?? {}) as Record<string, unknown>;
    if (projectWebsiteCaptureRights(record).consent_revoked) throw new JobFactsRefused("consent_withdrawn");
    const fields = { [OPEN_TO_FIELD]: stored.length ? stored : admin.firestore.FieldValue.delete(),
      ...questionSaveFields(record, readJobFacts(record), "openTo", new Date(), stored.length > 0) };
    tx.set(ref, fields, { mergeFields: Object.keys(fields) });
    return stored;
  }));
}

/**
 * Write the job's dates (owner, 2026-12-08; `client/src/lib/jobDates.ts`), already checked (`parseJobDates`), in one
 * transaction that re-reads the job: a job whose site withdrew is refused and nothing is written. A date left out is removed
 * from the job, so it reads as one whose site never gave it. Every other field on the job is untouched. Returns the dates stored.
 */
export async function saveJobDates(requestId: string, dates: JobDates): Promise<JobDates> {
  if (!db) throw new JobFactsRefused("store_unavailable");
  const store = db;
  const ref = store.collection("inboundRequests").doc(requestId);
  return retryOnContention(() => store.runTransaction(async tx => {
    const snapshot = await tx.get(ref);
    if (!snapshot.exists) throw new JobFactsRefused("job_missing");
    const record = (snapshot.data() ?? {}) as Record<string, unknown>;
    if (projectWebsiteCaptureRights(record).consent_revoked) throw new JobFactsRefused("consent_withdrawn");
    const remove = admin.firestore.FieldValue.delete();
    tx.update(ref, { [JOB_START_DATE_FIELD]: dates.start ?? remove, [JOB_END_DATE_FIELD]: dates.end ?? remove });
    return { start: dates.start, end: dates.end };
  }));
}

/** Whether the site's answer to a brief question (a choice's index) is one of the choices that ask its follow-up. */
function followUpAsked(when: readonly string[], choices: readonly string[], answer: unknown): boolean {
  return typeof answer === "number" && answer >= 0 && answer < choices.length && when.includes(choices[answer]);
}

/**
 * Write one tap on a question of the job's brief, in one transaction that re-reads the job and its sentence: refused
 * for a withdrawn site, and refused (nothing written) unless the brief the site's page shows now asks that question
 * (`siteJobBriefOf`: current, and used) and the choice is one of its choices; a follow-up only once the site's stored
 * answer to its question is a choice that asks it. The catalog answers stay as they are.
 * The tap names the version of the brief the site saw: a brief written again since (its choices may have moved, so the
 * same index may name another answer) refuses it as `brief_changed`, so the site's page reloads its questions rather
 * than record an answer the site did not give (Codex review, 2026-11-25).
 */
export async function saveCustomJobFactTap(requestId: string, tap: CustomJobFactTap, now = new Date()): Promise<JobFacts> {
  if (!db) throw new JobFactsRefused("store_unavailable");
  const store = db;
  const [{ siteJobBriefOf }, { siteJobBriefPayload }] = await Promise.all([import("./jobBrief"), import("../../client/src/lib/jobBrief")]);
  const ref = store.collection("inboundRequests").doc(requestId);
  const briefRef = store.collection("siteTaskBriefs").doc(requestId);
  return retryOnContention(() => store.runTransaction(async tx => {
    const [snapshot, briefSnapshot] = [await tx.get(ref), await tx.get(briefRef)];
    if (!snapshot.exists) throw new JobFactsRefused("job_missing");
    const record = (snapshot.data() ?? {}) as Record<string, any>;
    if (projectWebsiteCaptureRights(record).consent_revoked) throw new JobFactsRefused("consent_withdrawn");
    const shown = siteJobBriefOf(record, briefSnapshot.data() ?? null);
    if (shown && siteJobBriefPayload(shown).version !== tap.version) throw new JobFactsRefused("brief_changed");
    const row = shown?.rows.find(item => item.id === tap.id);
    // A follow-up is asked only once the site tapped a choice of its question that asks it (`follow_up.when`).
    const parent = shown?.rows.find(item => item.evidence === "ask_site" && item.follow_up?.id === tap.id);
    const current = readJobFacts(record, now);
    const asked = row?.evidence === "ask_site" ? row : parent?.evidence === "ask_site" && parent.follow_up
      && followUpAsked(parent.follow_up.when, parent.choices, current?.custom?.[parent.id]) ? parent.follow_up : null;
    if (!asked) throw new JobFactsRefused("unknown_question");
    if (tap.code !== "unsure" && tap.code >= asked.choices.length) throw new JobFactsRefused("unknown_answer");
    const next: Record<string, unknown> = {};
    for (const key of JOB_FACT_KEYS) if (current?.[key]) next[key] = current[key];
    if (current?.timing === "this_year") next.timingYear = timingYearOf(current, jobPostedMs(record)) ?? now.getUTCFullYear();
    // What was read from the description, and what the site removed of it, stay as they are.
    const stored = { ...next, custom: { ...(current?.custom ?? {}), [tap.id]: tap.code },
      ...(current?.fromDescription ? { fromDescription: current.fromDescription } : {}),
      ...(current?.removedFromDescription ? { removedFromDescription: current.removedFromDescription } : {}),
      updatedAtIso: now.toISOString() } as JobFacts;
    const fields = { [JOB_FACTS_FIELD]: stored, ...questionSaveFields(record, stored, "custom", now) };
    tx.set(ref, fields, { mergeFields: Object.keys(fields) });
    return stored;
  }));
}
