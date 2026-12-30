import type { SiteTaskBriefRecord } from "./siteTaskBrief";
import { screenTaskScope } from "./siteTaskScope";
import { canonicalArtifactDigest } from "./taskCandidateContract";
import { dbAdmin as db } from "../../client/src/lib/firebaseAdmin";
import { projectWebsiteCaptureRights } from "./websiteCaptureRights";
import type { TaskItem, TaskItemInventoryRecord } from "./taskItemInventory";
import { REMOVED, asWritten, identifyingDetailsRemoved, removeIdentifyingDetails, type KnownSiteIdentity, type RedactionRules }
  from "../../client/src/lib/contactRedaction";
import { knownSiteIdentity } from "./siteIdentity";
import { SIMULATION_ON_REQUEST_FIELD } from "../../client/src/lib/simulationRequest";
import { CONTACT_PRIVACY_VERSION, PERSONAL_LINKS_PRIVACY_VERSION, POSTED_VIDEO_PRIVACY_VERSION, REGISTERED_NAME_VERSION, US_MEASUREMENT_PRIVACY_VERSION, VISIT_LOCATION_PRIVACY_VERSION } from "../../client/src/lib/legalAcceptance";
import { websiteJobPrivacyPolicyVersion } from "./siteConsentStatements";

/**
 * The Pipeline never receives the site's identity (data minimisation, 2026-11-19). The site's own words in the task
 * context (its sentence, its answers, the object details, the success definition it typed, and each listed item's
 * name, place and count) go to the Pipeline
 * with the site's name, organisation, contact names, typed address, email, phone and any street address or contact
 * detail removed: the same `removeIdentifyingDetails` the sentence a deployment company reads goes through
 * (`companyJobPage.ts`). A text with nothing to remove is sent exactly as stored, byte for byte, so its context and
 * its digest are what they were before.
 *
 * Which jobs: a job created from this change on carries this field, set once when it is created. A job created before
 * it does not, and keeps its task context as typed, byte for byte: the Pipeline already holds that text (the upload
 * manifest and the context it sealed for preparation), and every record bound to the context's digest (the
 * preparation grant and its continuations, Atlas grants, preparation status, target choices, the Pipeline's own
 * sealed context and lineage) stays valid. So no job in flight sees its digest change, and nothing paid is bought
 * again. A new job is cleaned from its very first projection, before anything is bound to it.
 */
export const TASK_CONTEXT_IDENTITY_FIELD = "task_context_without_site_identity";

/**
 * A job created from 2026-11-27 on carries this field, set once when it is created: when something is removed from one
 * of its texts, the rest of that text reaches the Pipeline as the site wrote it (`asWritten`), not in the folded form
 * the removal reads (stress test, 2026-11-27: a sentence that held a phone number reached the Pipeline's reading with
 * every accent and Japanese voicing mark dropped, "ガラス棚", a glass shelf, as "カラス棚", a crow shelf). The removals
 * themselves are the 2026-11-19 rules' as before. A job created before keeps its folded text, byte for byte, so nothing
 * bound to its context's digest changes.
 */
export const TASK_CONTEXT_AS_WRITTEN_FIELD = "task_context_as_written";

/**
 * The identity a job's task context is cleaned of: the record's decrypted identity for a job created with
 * `TASK_CONTEXT_IDENTITY_FIELD`, else null (its text goes as typed). Every projection whose text or digest matters
 * passes this, so every digest of one job is computed from the same text.
 */
export async function taskContextSiteIdentity(record: Record<string, any> | null | undefined): Promise<TaskContextIdentity | null> {
  if (record?.[TASK_CONTEXT_IDENTITY_FIELD] !== true) return null;
  const privacyPolicyVersion = taskContextPrivacyPolicyVersion(record);
  // The identity as its digests were sealed with, the start form's stand-in names included (`siteIdentity.ts`).
  const identity = await knownSiteIdentity(record, { placeholderNames: "keep" });
  return { ...identity, ...(record?.[TASK_CONTEXT_AS_WRITTEN_FIELD] === true ? { asWritten: true as const } : {}),
    ...(record?.[SIMULATION_ON_REQUEST_FIELD] === true ? { simulationOnRequest: true as const } : {}),
    ...(privacyPolicyVersion ? { privacyPolicyVersion } : {}) };
}

/**
 * The first Privacy Policy version the task context names (2026-12-16). The Pipeline sends a job's footage to SpAItial
 * only under a version that names it (its `covered_privacy_versions`), and none published before this date does, so a
 * job under an earlier version leaves the field out and its context, and every digest bound to it, stays byte for byte
 * what it was. A version is `YYYY-MM-DD.n`, so the date compares as text. 2026-12-23.1 changes only how the website is
 * measured, 2026-12-23.2 only the company's registered name, 2027-01-02.1 only what a visit's record says about its
 * place and that we no longer build simulations, 2027-01-02.2 only one sentence about a video, 2026-12-28.1 only what a personal link and a job check record, and 2026-12-29.1 only the contact addresses. None names
 * SpAItial, so a job under them leaves the field out too.
 */
export const TASK_CONTEXT_PRIVACY_VERSION_FROM = "2026-12-16";
const VERSIONS_SINCE_WITHOUT_SPAITIAL: readonly string[] = [US_MEASUREMENT_PRIVACY_VERSION, REGISTERED_NAME_VERSION,
  VISIT_LOCATION_PRIVACY_VERSION, POSTED_VIDEO_PRIVACY_VERSION,
  PERSONAL_LINKS_PRIVACY_VERSION, CONTACT_PRIVACY_VERSION];

/** The Privacy Policy version the job's site accepted (`websiteJobPrivacyPolicyVersion`), when the context names it. */
function taskContextPrivacyPolicyVersion(record: Record<string, any>): string | undefined {
  const version = websiteJobPrivacyPolicyVersion(record);
  return version && version.slice(0, 10) >= TASK_CONTEXT_PRIVACY_VERSION_FROM && !VERSIONS_SINCE_WITHOUT_SPAITIAL.includes(version) ? version : undefined;
}

/**
 * The identity a job's task context is cleaned of, whether its kept words go as written (`TASK_CONTEXT_AS_WRITTEN_FIELD`),
 * and whether its simulation is built only on request (`SIMULATION_ON_REQUEST_FIELD`, `simulationRequest.ts`). The last
 * rides here because every projection whose digest matters already passes this one value: so every digest of one job is
 * computed with the same field. A job is only ever given that field at creation, alongside `TASK_CONTEXT_IDENTITY_FIELD`.
 */
export type TaskContextIdentity = KnownSiteIdentity & { asWritten?: true; simulationOnRequest?: true; privacyPolicyVersion?: string };

/**
 * The rules the task context is cleaned with: those of 2026-11-19, fixed. The rules for what crosses between a site and
 * a company were widened on 2026-11-24; this copy keeps the rules its digests were sealed under, so a job in flight keeps
 * the same text and nothing bound to its digest is bought again.
 */
export const TASK_CONTEXT_REDACTION_RULES: RedactionRules = "2026-11-19";

/** One text without the site's identity, or the very same text when there is nothing to remove. A text that was
 * nothing but the site's identity reads `[removed]`, never empty: the Pipeline refuses a context with no description. */
function withoutIdentity(text: string, identity: TaskContextIdentity): string {
  if (!identifyingDetailsRemoved(text, identity, TASK_CONTEXT_REDACTION_RULES)) return text;
  const folded = removeIdentifyingDetails(text, identity, { rules: TASK_CONTEXT_REDACTION_RULES });
  const cleaned = identity.asWritten ? asWritten(text, folded, TASK_CONTEXT_REDACTION_RULES) : folded;
  return cleaned.trim() ? cleaned : REMOVED;
}

/**
 * The site's sentence as the upload manifest carries it to the Pipeline (`browserCaptureManifest.ts`): the same text the
 * task context carries, so a job created with `TASK_CONTEXT_IDENTITY_FIELD` never sends its identity there either.
 */
export async function manifestTaskDescription(requestId: string, summary: string): Promise<string> {
  if (!db) throw new Error("website_capture_rights_store_unavailable");
  const identity = await taskContextSiteIdentity((await db.collection("inboundRequests").doc(requestId).get()).data());
  return identity ? withoutIdentity(summary, identity) : summary;
}

/** The brief with the site's identity removed from every free text the task context carries. Pure. */
export function briefWithoutSiteIdentity(brief: SiteTaskBriefRecord, identity: TaskContextIdentity | null): SiteTaskBriefRecord {
  if (!identity) return brief;
  const text = (value: unknown) => typeof value === "string" ? withoutIdentity(value, identity) : value;
  const texts = <T extends Record<string, unknown> | null | undefined>(value: T): T => value && typeof value === "object"
    ? Object.fromEntries(Object.entries(value).map(([key, item]) => [key, text(item)])) as T : value;
  const criteria = brief.successCriteria;
  return { ...brief, summary: text(brief.summary) as string,
    ...(brief.operatorAnswers !== undefined ? { operatorAnswers: texts(brief.operatorAnswers) } : {}),
    ...(brief.operatorTaskDetails !== undefined ? { operatorTaskDetails: texts(brief.operatorTaskDetails) } : {}),
    ...(criteria ? { successCriteria: { ...criteria, ...(typeof criteria.successDefinition === "string"
      ? { successDefinition: text(criteria.successDefinition) as string } : {}) } } : {}) };
}

export async function loadWebsiteCaptureRights(requestId: string) {
  if (!db) throw new Error("website_capture_rights_store_unavailable");
  const snapshot = await db.collection("inboundRequests").doc(requestId).get();
  if (!snapshot.exists) return projectWebsiteCaptureRights(undefined);
  // Consent is stored in plaintext; owner/contact fields are not needed here.
  return projectWebsiteCaptureRights(snapshot.data());
}

/** A suggestion is our reading of the brief, never the owner's statement, so it joins the
 * task only once the owner photographs it. Seeding one on the first read of the item list
 * must not redefine the task a running preparation grant is bound to. */
export function countsTowardTask(item: Pick<TaskItem, "basis" | "images">): boolean {
  return item.basis !== "suggested" || item.images.length > 0;
}

function projectTaskItem(item: TaskItem, requestId: string, identity: TaskContextIdentity | null) {
  const typed = <T extends string | null>(value: T) => identity && typeof value === "string" ? withoutIdentity(value, identity) : value;
  return { item_id: item.itemId, label: typed(item.label), location_note: typed(item.locationNote),
    quantity_hint: typed(item.quantityHint), basis: item.basis,
    // Coverage/asset status are deliberately excluded: images are observations.
    images: item.images.map(image => {
      const prefix = `scenes/site-${requestId}/items/`;
      if (!image.storagePath.startsWith(`${prefix}${item.itemId}/`) || image.storagePath.split("/").some(p => p === ".." || p === "." || !p))
        throw new Error("website_task_item_source_mismatch");
      return { image_id: image.imageId, storage_path: image.storagePath, uploaded_at_iso: image.uploadedAtIso,
        source: image.source ?? null, basis: "owner_supplied_photo", physical_metrology: false };
    }),
  };
}

type TaskContextEvidence = {
  /** The identity the job's text is cleaned of (`taskContextSiteIdentity`); null sends the text as typed. Required, so
   * every digest of one job is computed from the same text. */
  siteIdentity: KnownSiteIdentity | null;
  inventory?: TaskItemInventoryRecord | null; captureId?: string; captureBinding?: Record<string, unknown>; purpose?: "scene_preparation";
  /** The task context the job's retained preparation grant was issued for (`preparationGrantContextDigest`). */
  preparationGrantContextDigest?: string;
};

/** The task context digest the job's retained preparation grant was issued for: what its preparation sealed. */
export function preparationGrantContextDigest(record: Record<string, any> | undefined): string | undefined {
  const grant = record?.website_scene_sponsorship;
  return grant?.purpose === "scene_preparation" && typeof grant.task_context_digest === "string"
    && /^sha256:[a-f0-9]{64}$/.test(grant.task_context_digest) ? grant.task_context_digest : undefined;
}

/** Minimal, current task snapshot. Never forwards owner contact or identity.
 *
 * A brief the site confirmed after its preparation sealed the unconfirmed one names that parent
 * (`confirmation_parent_context_digest`) when the confirmation changed nothing the task is: every answer it
 * added accepts our own proposal unchanged, or marks a gate unknown, and its success criteria state nothing
 * (`confirmationParentContextDigests`). The parent is the context the retained preparation grant was issued
 * for, so it is the digest preparation sealed, byte for byte. Only a confirmation that changed answers names
 * it: one that changed nothing but the confirmation is recognised from the context itself. */
export function projectWebsiteTaskContext(stored: SiteTaskBriefRecord, captureRights: ReturnType<typeof projectWebsiteCaptureRights> | undefined,
  evidence: TaskContextEvidence) {
  // The site's identity out of its own words first: everything below, the digest and its parents included, reads them.
  const brief = briefWithoutSiteIdentity(stored, evidence?.siteIdentity ?? null);
  // Legacy confirmed captures retain their digest. An unconfirmed proposal
  // must bind its explicit task semantics before any native preparation can
  // default it into a narrower evaluator; old ambiguous grants fail closed.
  // A brief the Pipeline's reading decides (`taskFamilyFromReading`, every brief from 2026-11-23) is sent as
  // general_task: the Pipeline reads the whole job, word-checked against the site's own text, rather than taking a
  // keyword guess. Every older brief keeps the family it was sealed with, so no retained grant's digest moves.
  const inferred = screenTaskScope({ summary: brief.summary, successDefinition: brief.successCriteria?.successDefinition });
  const family = brief.taskFamilyFromReading ? "general_task"
    : brief.taskFamily !== undefined || !brief.confirmedAtIso || !inferred.supported ? inferred.kind ?? "general_task" : undefined;
  const value = {
    schema_version: "website_site_task_context.v1",
    ...(evidence?.purpose ? { purpose: evidence.purpose } : {}),
    request_id: brief.requestId,
    scene_id: `site-${brief.requestId}`,
    capture_id: evidence?.captureId ?? `walkthrough-${brief.requestId}`,
    description: brief.summary,
    ...(family ? { task_family: family } : {}),
    confirmed: Boolean(brief.confirmedAtIso),
    confirmed_at: brief.confirmedAtIso,
    operator_answers: brief.operatorAnswers ?? {},
    unresolved: brief.operatorUnknown ?? brief.unresolved,
    capture_rights: captureRights ?? projectWebsiteCaptureRights(undefined),
    // An internal test job's marker, as its capture rights carry it (`internalTestJob.ts`); absent on every other job.
    ...(captureRights?.internal_test ? { internal_test: captureRights.internal_test } : {}),
    ...(brief.operatorTaskDetails ? { operator_task_details: brief.operatorTaskDetails } : {}),
    ...(brief.successCriteria ? { success_criteria: brief.successCriteria } : {}),
    ...(brief.operatorTaskDetails || brief.successCriteria ? { task_evidence_provenance: {
      item_details: "owner_stated_unverified", success_criteria: "owner_stated_target",
      success_rate_unit: "percent", cycle_time_unit: "seconds", physical_measurements_verified: false,
    } } : {}),
    ...(evidence?.captureBinding ? { capture_binding: evidence.captureBinding } : {}),
    ...(evidence?.inventory?.items.some(countsTowardTask) ? { task_items: evidence.inventory.items.filter(countsTowardTask)
      .map(item => projectTaskItem(item, brief.requestId, evidence.siteIdentity ?? null)) } : {}),
    // A job created from 2026-11-28 on (`SIMULATION_ON_REQUEST_FIELD`): the Pipeline builds its simulation only once an
    // approved deployment company asks for it (`simulationRequest.ts`). Absent on every earlier job, whose context and
    // digest stay byte for byte what they were.
    ...((evidence?.siteIdentity as TaskContextIdentity | null | undefined)?.simulationOnRequest === true
      ? { simulation_on_request: true as const } : {}),
    // The Privacy Policy version the job's site accepted, from 2026-12-16 versions on (`TASK_CONTEXT_PRIVACY_VERSION_FROM`):
    // sealed in the digest. Absent when unknown, and the Pipeline then sends nothing to SpAItial.
    ...((evidence?.siteIdentity as TaskContextIdentity | null | undefined)?.privacyPolicyVersion
      ? { privacy_policy_version: (evidence!.siteIdentity as TaskContextIdentity).privacyPolicyVersion } : {}),
  };
  const sealed = evidence?.preparationGrantContextDigest;
  const parent = brief.confirmedAtIso && sealed && confirmationParents(stored, captureRights, evidence).answered.includes(sealed)
    ? sealed : undefined;
  const stated = parent ? { ...value, confirmation_parent_context_digest: parent } : value;
  return { ...stated, context_digest: canonicalArtifactDigest(stated, "context_digest") };
}

/** What a site's confirmation of its brief may change in its task context without changing the task (the
 * Pipeline's `website_task_context_lineage`): the consent itself, the site's answers to the screening gates and
 * a success criterion that states nothing. */
const CONFIRMATION_FIELDS = ["confirmed", "confirmed_at", "operator_answers", "unresolved", "success_criteria",
  "task_evidence_provenance", "confirmation_parent_context_digest"] as const;
/** The proposals a confirmation may accept unchanged: what the site told us and what we saw, which preparation was built on. */
const ACCEPTABLE_PROPOSAL_BASES: ReadonlySet<string> = new Set(["description", "observation"]);

/** Success criteria that state nothing: no definition, and unknown or without a rate and a cycle time. */
export function successCriteriaStateNothing(criteria: SiteTaskBriefRecord["successCriteria"]): boolean {
  if (!criteria) return true;
  const definition = criteria.successDefinition;
  return (definition === null || definition === undefined || (typeof definition === "string" && !definition.trim()))
    && (criteria.unknown === true || (criteria.successRate == null && criteria.cycleTimeSeconds == null));
}

/** The brief before the site confirmed it, when the confirmation changed nothing else: its confirmation time not
 * yet stored (null, or absent as older briefs had it), and, when every answer it added accepts our own proposal
 * unchanged, its answers, unknown gates and empty success criteria not yet given. An answer that differs from the
 * proposal is a correction: task content, so no such parent exists. */
function confirmationParentBriefs(brief: SiteTaskBriefRecord) {
  const at = [null, undefined] as unknown as SiteTaskBriefRecord["confirmedAtIso"][];
  const pure = at.map(confirmedAtIso => ({ ...brief, confirmedAtIso }));
  const accepted = Object.entries(brief.operatorAnswers ?? {}).every(([fieldId, value]) => (brief.proposed ?? []).some(answer =>
    answer.fieldId === fieldId && answer.value === value && ACCEPTABLE_PROPOSAL_BASES.has(answer.basis)));
  const answered = (accepted ? [null, brief.operatorAnswers] : [brief.operatorAnswers]).flatMap(operatorAnswers =>
    (successCriteriaStateNothing(brief.successCriteria) ? [null, brief.successCriteria ?? null] : [brief.successCriteria ?? null])
      .flatMap(successCriteria => at.map(confirmedAtIso => ({ ...brief, confirmedAtIso, operatorAnswers,
        operatorUnknown: null, successCriteria }))));
  return { pure, answered };
}

function confirmationParents(brief: SiteTaskBriefRecord, captureRights: ReturnType<typeof projectWebsiteCaptureRights> | undefined,
  evidence: TaskContextEvidence): { pure: string[]; answered: string[] } {
  if (!brief.confirmedAtIso) return { pure: [], answered: [] };
  const base = { ...evidence, preparationGrantContextDigest: undefined };
  const without = (context: Record<string, unknown>, fields: readonly string[]) => canonicalArtifactDigest(
    Object.fromEntries(Object.entries(context).filter(([key]) => !fields.includes(key))), "context_digest");
  const current = projectWebsiteTaskContext(brief, captureRights, base);
  const parents = (briefs: SiteTaskBriefRecord[], fields: readonly string[]) => [...new Set(briefs
    .map(parent => projectWebsiteTaskContext(parent, captureRights, base))
    .filter(parent => without(parent, fields) === without(current, fields)).map(parent => parent.context_digest))];
  const { pure, answered } = confirmationParentBriefs(brief);
  // Only the confirmation changed: the Pipeline recognises that parent from the context itself.
  const confirmationOnly = parents(pure, ["confirmed", "confirmed_at"]);
  return { pure: confirmationOnly,
    answered: parents(answered, CONFIRMATION_FIELDS).filter(digest => !confirmationOnly.includes(digest)) };
}

/** The digests this brief's context had before the site confirmed it, while confirming changed nothing the task is.
 * Confirming a brief records consent and the site's answers to the screening gates; neither changes what the task
 * is. So a context that differs from the earlier one only in `confirmed`, `confirmed_at`, answers that accept our
 * own proposals unchanged, gates marked unknown and success criteria that state nothing is that context's
 * confirmed successor (the Pipeline's `website_task_context_lineage`). Empty for an unconfirmed brief, or when
 * the confirmation corrected an answer or changed anything else (the summary, the task family it infers, a stated
 * success definition, item details, rights). Only a digest a retained record holds is ever matched against
 * these. The confirmation itself is the brief's own. */
export function confirmationParentContextDigests(brief: SiteTaskBriefRecord,
  captureRights: ReturnType<typeof projectWebsiteCaptureRights> | undefined,
  evidence: Parameters<typeof projectWebsiteTaskContext>[2]): string[] {
  const { pure, answered } = confirmationParents(brief, captureRights, evidence);
  return [...pure, ...answered];
}

/** Reconstruct only the earlier v1 routing projection; no owner fact is removed.
 * Callers must independently admit the current assessment and retained grant.
 */
export function legacyRoutingTaskContextDigest(context: ReturnType<typeof projectWebsiteTaskContext>) {
  if (!context.task_family) return undefined;
  const { context_digest: _digest, task_family: _family, ...value } = context;
  return canonicalArtifactDigest(value, "context_digest");
}

/** One projection used by the signed read and the spending/publication checks. */
export async function loadWebsiteTaskInventory(requestId: string): Promise<TaskItemInventoryRecord | null> {
  if (!db) throw new Error("website_capture_rights_store_unavailable");
  const record = (await db.collection("siteTaskItemInventories").doc(requestId).get()).data();
  if (!record) return null;
  if (record.requestId !== requestId || !Array.isArray(record.items)) throw new Error("website_task_item_inventory_invalid");
  return record as TaskItemInventoryRecord;
}
