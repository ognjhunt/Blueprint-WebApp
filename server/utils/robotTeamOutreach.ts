/**
 * The owner's outreach log on the research record (outreach playbook, section
 * 2, "Where each contact is tracked", and fix 8).
 *
 * One small object on a `robotTeams` record says who was written to, when,
 * by which channel, with which message version, under which dated go-ahead,
 * what they said, the next step, and whether they must not be contacted.
 * Every change is also kept in the record's `outreachEvents` subcollection.
 *
 * What it is not:
 * - Not a relationship. `robotTeamSeed.ts` says nothing about a researched
 *   company "may be presented to anyone as a relationship"; writing to one does
 *   not change that, so nothing here touches `status` or supply.
 * - Not a gate. Nothing refuses a contact. A missing go-ahead date, or a
 *   contact recorded after "do not contact", is shown to the owner as a flag.
 * - Not public. Registry reads drop it (`readTeamRecord`); only the admin
 *   routes in `admin-robot-teams.ts` read it.
 *
 * "Do not contact" stays set once set: an opt-out is honoured and never
 * removed (FTC CAN-SPAM guide; outreach playbook risk 17).
 */
import crypto from "node:crypto";
import { z } from "zod";

import { dbAdmin as db } from "../../client/src/lib/firebaseAdmin";
import { allDocsPaged } from "./pagedQuery";
import { aiRobotReferenceEntry, referenceSiteOf, type AiRobotReferenceGroup } from "../../client/src/data/aiRobotReferenceList";
import { applicantWebsiteWithScheme } from "../../client/src/lib/companyApplicant";
import {
  ROBOT_TEAM_OUTREACH_ANSWERS,
  ROBOT_TEAM_OUTREACH_CHANNELS,
  ROBOT_TEAM_OUTREACH_EVENTS_COLLECTION,
  ROBOT_TEAM_OUTREACH_SCHEMA_VERSION,
  ROBOT_TEAMS_COLLECTION,
  type RobotTeamOutreach,
  type RobotTeamRecord,
} from "../types/robot-team-registry";

const day = z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/, "Use a calendar day, YYYY-MM-DD.")
  .refine((value) => !Number.isNaN(Date.parse(`${value}T00:00:00Z`)) && new Date(`${value}T00:00:00Z`).toISOString().startsWith(value),
    "Use a real calendar day, YYYY-MM-DD.");

/** Every field is optional: a change names only what it changes. `null` clears a field. */
export const robotTeamOutreachChangeSchema = z.object({
  contactedOn: day.nullable().optional(),
  channel: z.enum(ROBOT_TEAM_OUTREACH_CHANNELS).nullable().optional(),
  messageVersion: z.string().trim().regex(/^[A-Za-z0-9._:-]{1,60}$/, "A short version label, such as company-first.v1. Never the message text.").nullable().optional(),
  goAheadEntryOn: day.nullable().optional(),
  answer: z.enum(ROBOT_TEAM_OUTREACH_ANSWERS).nullable().optional(),
  nextStep: z.string().trim().max(200).nullable().optional(),
  nextStepOn: day.nullable().optional(),
  doNotContact: z.boolean().optional(),
  doNotContactSince: day.optional(),
}).strict();

export type RobotTeamOutreachChange = z.infer<typeof robotTeamOutreachChangeSchema>;

/** What the owner should see beside a row. Flags only; none refuses anything. */
export type RobotTeamOutreachFlag = "no_go_ahead_date" | "no_message_version" | "contacted_after_do_not_contact";

export function outreachFlags(outreach: RobotTeamOutreach | null | undefined): RobotTeamOutreachFlag[] {
  if (!outreach?.contactedOn) return [];
  const flags: RobotTeamOutreachFlag[] = [];
  if (!outreach.goAheadEntryOn) flags.push("no_go_ahead_date");
  if (!outreach.messageVersion) flags.push("no_message_version");
  if (outreach.doNotContact && outreach.doNotContactSince && outreach.contactedOn > outreach.doNotContactSince) {
    flags.push("contacted_after_do_not_contact");
  }
  return flags;
}

/** Applies one change. Returns a problem instead when it would remove an opt-out. */
export function applyOutreachChange(current: RobotTeamOutreach | null | undefined, change: RobotTeamOutreachChange,
  recordedBy: string, atIso: string): { ok: true; outreach: RobotTeamOutreach } | { ok: false; problem: string } {
  const before: RobotTeamOutreach = current ?? {
    schemaVersion: ROBOT_TEAM_OUTREACH_SCHEMA_VERSION, contactedOn: null, channel: null, messageVersion: null,
    goAheadEntryOn: null, answer: null, nextStep: null, nextStepOn: null, doNotContact: false, doNotContactSince: null,
    recordedBy, recordedAtIso: atIso,
  };
  if (before.doNotContact && change.doNotContact === false) {
    return { ok: false, problem: "This company asked not to be contacted, or was marked so. That stays on the record and is never removed." };
  }
  const pick = <K extends keyof RobotTeamOutreachChange>(key: K, fallback: RobotTeamOutreach[K & keyof RobotTeamOutreach]) =>
    (change[key] === undefined ? fallback : change[key]) as RobotTeamOutreach[K & keyof RobotTeamOutreach];
  const answer = pick("answer", before.answer);
  const doNotContact = before.doNotContact || change.doNotContact === true || answer === "asked_to_stop";
  const nextStep = pick("nextStep", before.nextStep);
  return { ok: true, outreach: {
    schemaVersion: ROBOT_TEAM_OUTREACH_SCHEMA_VERSION,
    contactedOn: pick("contactedOn", before.contactedOn),
    channel: pick("channel", before.channel),
    messageVersion: pick("messageVersion", before.messageVersion),
    goAheadEntryOn: pick("goAheadEntryOn", before.goAheadEntryOn),
    answer,
    nextStep: typeof nextStep === "string" && nextStep ? nextStep : null,
    nextStepOn: pick("nextStepOn", before.nextStepOn),
    doNotContact,
    doNotContactSince: doNotContact ? (before.doNotContactSince ?? change.doNotContactSince ?? atIso.slice(0, 10)) : null,
    recordedBy,
    recordedAtIso: atIso,
  } };
}

export type RobotTeamOutreachWrite =
  | { status: "ok"; outreach: RobotTeamOutreach }
  | { status: "not_found" }
  | { status: "invalid"; problem: string }
  | { status: "unavailable" };

/**
 * Write one change and its event in one transaction. Only the `outreach` field
 * is written: the record's `updatedAt` is left alone, because it says when the
 * research was last updated, and outreach is not research.
 */
export async function recordRobotTeamOutreach(params: { teamId: string; change: RobotTeamOutreachChange; recordedBy: string;
  now?: () => string }): Promise<RobotTeamOutreachWrite> {
  if (!db) return { status: "unavailable" };
  const store = db;
  const at = (params.now ?? (() => new Date().toISOString()))();
  const ref = store.collection(ROBOT_TEAMS_COLLECTION).doc(params.teamId);
  return store.runTransaction(async (tx) => {
    const snapshot = await tx.get(ref);
    if (!snapshot.exists) return { status: "not_found" } as const;
    const before = (snapshot.data() as RobotTeamRecord).outreach ?? null;
    const applied = applyOutreachChange(before, params.change, params.recordedBy, at);
    if (!applied.ok) return { status: "invalid", problem: applied.problem } as const;
    tx.set(ref, { outreach: applied.outreach }, { merge: true });
    const eventId = `${at.replace(/[^0-9]/g, "")}_${crypto.randomBytes(6).toString("hex")}`;
    // Create-only: an event is never written over another.
    tx.create(ref.collection(ROBOT_TEAM_OUTREACH_EVENTS_COLLECTION).doc(eventId), {
      teamId: params.teamId, change: params.change, before, after: applied.outreach, recordedBy: params.recordedBy, recordedAt: at,
    });
    return { status: "ok", outreach: applied.outreach } as const;
  });
}

/** One row of the owner's outreach list: the record's identity, its log and its flags. Nothing else. */
export interface RobotTeamOutreachRow {
  teamId: string;
  name: string;
  website: string | null;
  status: RobotTeamRecord["status"];
  outreach: RobotTeamOutreach | null;
  flags: RobotTeamOutreachFlag[];
  /**
   * The website is on the AI-robot reference list (`aiRobotReferenceList.ts`): its group, A to E. Information for the
   * owner only; it changes nothing about who may apply or be approved.
   */
  referenceGroup: AiRobotReferenceGroup | null;
}

export function outreachRow(id: string, record: Partial<RobotTeamRecord>): RobotTeamOutreachRow {
  const outreach = record.outreach ?? null;
  const website = typeof record.website === "string" ? record.website : null;
  return { teamId: id, name: typeof record.name === "string" ? record.name : id, website,
    status: (record.status ?? "prospect") as RobotTeamRecord["status"], outreach, flags: outreachFlags(outreach),
    referenceGroup: aiRobotReferenceEntry(website)?.group ?? null };
}

export async function getRobotTeamOutreach(teamId: string): Promise<RobotTeamOutreachRow | null> {
  if (!db) return null;
  const snapshot = await db.collection(ROBOT_TEAMS_COLLECTION).doc(teamId).get();
  return snapshot.exists ? outreachRow(snapshot.id, snapshot.data() as RobotTeamRecord) : null;
}

/** Every record on the research list, read a page at a time: the owner's page and its counts see them all. */
export async function listRobotTeamOutreach(): Promise<RobotTeamOutreachRow[]> {
  if (!db) return [];
  const docs = await allDocsPaged(db.collection(ROBOT_TEAMS_COLLECTION) as never);
  return docs.map((doc) => outreachRow(doc.id, doc.data() as unknown as RobotTeamRecord))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** "Add a company": a name and a website. Typed without https://, the website is read as https. */
export const researchCompanySchema = z.object({
  name: z.string().trim().min(1).max(120),
  website: z.string().trim().min(3).max(300).transform(applicantWebsiteWithScheme)
    .refine(value => /^https?:\/\//i.test(value) && URL.canParse(value) && referenceSiteOf(value) !== null,
      { message: "Check the website's address, such as example.com." }),
}).strict();

/** A website's host without `www.`, for "this domain already has a record". */
export function websiteDomain(website: string | null | undefined): string | null {
  return referenceSiteOf(website)?.split("/")[0] ?? null;
}

function idSlug(name: string): string {
  return name.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "company";
}

export type ResearchCompanyWrite =
  | { status: "ok"; row: RobotTeamOutreachRow }
  | { status: "domain_exists"; domain: string; existing: { teamId: string; name: string } }
  | { status: "unavailable" };

/** One doc per domain added by hand, so two "Add a company" presses for one domain cannot both pass. */
export const RESEARCH_COMPANY_DOMAINS_COLLECTION = "robotTeamWebsiteDomains";
/** How many ids (`team-x`, `team-x-2`, …) one add tries before it gives up rather than write over anything. */
const ID_TRIES = 50;

/**
 * The owner adds a company to the research list by hand: a record of the same shape and status as the researched
 * prospects (`scripts/seed-robot-teams.ts`): a prospect with no capability on record, plus who added it. A website whose
 * domain (its host without `www.`) already has a record is refused, with that record named.
 *
 * - The domain check reads the whole registry, a page at a time (`allDocsPaged`), however large it is.
 * - Two adds of one domain at once: each claims the domain in `robotTeamWebsiteDomains/<domain>` inside its transaction,
 *   so the second sees the first's claim (or its create fails) and is refused.
 * - The record never replaces another: inside the transaction each candidate id is read, moving on (`-2`, `-3`, …) until
 *   one is free, and the record is written with `create`, which fails rather than overwrite if a record appeared there
 *   meanwhile.
 */
export async function addResearchCompany(params: { name: string; website: string; addedBy: string; now?: () => string }):
  Promise<ResearchCompanyWrite> {
  if (!db) return { status: "unavailable" };
  const store = db;
  const at = (params.now ?? (() => new Date().toISOString()))();
  const domain = websiteDomain(params.website);
  if (!domain) return { status: "unavailable" };
  const collection = store.collection(ROBOT_TEAMS_COLLECTION);
  const existing = await allDocsPaged(collection as never);
  const same = existing.find(doc => websiteDomain((doc.data() as Partial<RobotTeamRecord> | undefined)?.website) === domain);
  const named = (id: string, data: Partial<RobotTeamRecord> | undefined) => ({ teamId: id, name: String(data?.name ?? id) });
  if (same) return { status: "domain_exists", domain, existing: named(same.id, same.data() as Partial<RobotTeamRecord>) };
  return store.runTransaction(async tx => {
    const claimRef = store.collection(RESEARCH_COMPANY_DOMAINS_COLLECTION).doc(domain);
    const claim = await tx.get(claimRef);
    const claimedId = claim.exists ? String(claim.data()?.teamId ?? "") : "";
    if (claimedId) {
      // A claim whose record is gone (deleted since) does not hold the domain.
      const claimed = await tx.get(collection.doc(claimedId));
      if (claimed.exists) return { status: "domain_exists", domain, existing: named(claimedId, claimed.data() as Partial<RobotTeamRecord>) } as const;
    }
    const base = `team-${idSlug(params.name)}`;
    let id: string | null = null;
    for (let n = 1; n <= ID_TRIES && id === null; n += 1) {
      const candidate = n === 1 ? base : `${base}-${n}`;
      if (!(await tx.get(collection.doc(candidate))).exists) id = candidate;
    }
    if (id === null) throw new Error("research_company_no_free_id");
    const record: RobotTeamRecord = { id, name: params.name, website: params.website, status: "prospect",
      capability: {}, fieldProvenance: {}, createdAt: at, updatedAt: at, addedBy: params.addedBy };
    tx.create(collection.doc(id), record);
    tx.set(claimRef, { domain, teamId: id, claimedAtIso: at });
    return { status: "ok", row: outreachRow(id, record) } as const;
  });
}
