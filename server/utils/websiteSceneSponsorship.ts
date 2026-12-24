import { websitePreparationCaptureId, websitePreparationRenewal, websitePreparationRevision } from "./websitePreparationRevision";
import { simulationOn } from "../../client/src/lib/simulationRequest";
import { sceneScreenGateEnded } from "./sceneScreenGate";
import { websiteDevelopmentTestEnvironment } from "./websiteDevelopmentTest";
/** Fullshift funds preparation; capture consent never authorizes a site-owner charge. */
import { z } from "zod";
import { assertWebsiteRunOpen } from "./websiteRunClosure";
import { internalTestRightsMarker } from "./internalTestJob";
import { SIMULATION_ON_REQUEST_FIELD } from "../../client/src/lib/simulationRequest";
import { dbAdmin as db } from "../../client/src/lib/firebaseAdmin";
import { TASK_BRIEFS_COLLECTION, isPlaceholderSummary, type SiteTaskBriefRecord } from "./siteTaskBrief";
import { preparationGrantFollowsBrief, UNNAMED_TASK_GRANT_FIELD } from "./preparationGrantTask";
import { projectWebsiteTaskContext, legacyRoutingTaskContextDigest, preparationGrantContextDigest,
  taskContextSiteIdentity } from "./websiteTaskContext";
import type { KnownSiteIdentity } from "../../client/src/lib/contactRedaction";
import { projectWebsiteCaptureRights } from "./websiteCaptureRights";
import { crossRuntimeDigest as digest } from "./crossRuntimeCanonical";
import { withTaskEvaluationLaunchStoreTimeout as storeTimeout } from "./taskEvaluationLaunchStore";
import { sceneProviderTerms } from "./taskEvaluationSceneIntake";
import { websiteAtlasRuntimePolicy, atlasAllowanceUsage, resolveWebsiteAtlasGrant, websiteAtlasAutomaticLane,
  websiteAtlasGrantOwner, websiteAtlasGrantPolicy, websiteAtlasSourceVideoIdentity, type AtlasAuxiliaryProvider,
  } from "./websiteAtlasAuthorization";
import { triageGateAnswers } from "../../client/src/lib/gateTriage";
import type { TaskItemInventoryRecord } from "./taskItemInventory";
import { assertWebsiteCaptureBindingInTransaction, resolveWebsiteCaptureBinding } from "./websiteCaptureBinding";
import { isTaskFamilyStrategy, websiteFamilySourceBinding } from "./taskFamilySceneIntake";
import { isNavigationStrategy, navigationIntakeTask } from "./navigationSceneIntake";
import { websitePreparationAccounting } from "./websitePreparationAccounting";
import { websiteCaptureInferenceAccounting } from "./websiteCaptureInferenceAccounting";
import { checkWebsiteJobCeiling, transactionJobLedgerReader, websiteJobCeiling, websiteJobCeilingSummary,
  websiteJobSpend } from "./websiteJobCeiling";
import { SCENE_EXECUTION_WINDOW_MAX_SECONDS, sponsorshipExecutionWindowUntil,
  sponsorshipWindowIntake } from "./sceneExecutionWindowExtension";
import { WEBSITE_JOB_WINDOW_DEFAULT_SECONDS, WEBSITE_JOB_WINDOW_MAX_SECONDS, WEBSITE_JOB_WINDOW_MIN_SECONDS,
  issuedWebsiteJobWindowSeconds } from "./websiteJobWindow";
import { recordedWebsiteJobNoGrantEnding, recordedWebsiteJobWindowEnding, WEBSITE_JOB_WINDOW_ENDING_FIELD } from "./websiteJobWindowEnding";
import { SITE_CONSENT_STATEMENTS, websiteJobPrivacyPolicyVersion, websiteSiteConsents } from "./siteConsentStatements";
import { earlierDue, JOB_WINDOW_SWEEP_DUE_FIELD } from "./dueSweep";

function continuationAuthority(authority: Record<string, any>, input: {
  brief: SiteTaskBriefRecord; record: Record<string, any>; inventory?: TaskItemInventoryRecord | null;
  captureId?: string; captureBinding?: Record<string, any>; siteIdentity: KnownSiteIdentity | null;
}) {
  const context = projectWebsiteTaskContext(input.brief, projectWebsiteCaptureRights(input.record), {
    siteIdentity: input.siteIdentity, inventory: input.inventory, captureId: input.captureId, captureBinding: input.captureBinding, purpose: authority.purpose,
    preparationGrantContextDigest: preparationGrantContextDigest(input.record) });
  if (authority.capture_id === context.capture_id && authority.task_context_digest === context.context_digest) return authority;
  const { authority_digest: parentDigest, assessment_preparation_proposal: _legacyProposal, ...retained } = authority;
  const value = { ...retained, capture_id: context.capture_id, task_context_digest: context.context_digest,
    consent: { ...retained.consent, task_confirmed: context.confirmed },
    ...(input.captureBinding ? { continuation_parent_authority_digest: parentDigest } : { assessment_parent_authority_digest: parentDigest }) };
  return { ...value, authority_digest: digest(value) };
}

function routingProjectionMatches(context: ReturnType<typeof projectWebsiteTaskContext>,
  authority: Record<string, any> | undefined) {
  return authority?.purpose === "scene_preparation"
    && authority.task_context_digest !== context.context_digest
    && authority.task_context_digest === legacyRoutingTaskContextDigest(context);
}

const money = z.number().finite().positive().max(1000);
/** The `execution.max_retries` a Website scene intent may carry. 0 is every intent
 * issued before 2026-11-10 (still accepted); 1 lets the Pipeline give a scene whose
 * rented machine was lost mid-run one more attempt, inside the same dollar cap and
 * `max_paid_attempts`. A new grant names 1 (`scene_configuration_max_retries`); the
 * Pipeline builds the intent's request from the grant it signs against, so a grant
 * issued before this names nothing and its request stays 0. */
export const WEBSITE_SCENE_MAX_RETRIES: readonly number[] = [0, 1];
export const WEBSITE_SCENE_CONFIGURATION_MAX_RETRIES = 1;
/**
 * Owner decision 2026-11-19, "One cap at $40": a job's only dollar stop is its spending cap
 * (`websiteJobCeiling.ts`), with the account's monthly limit on top. The grant's inner dollar figures
 * (the upstream preparation cap, the Atlas allowance) are no longer read as money, and nothing raises a
 * job's cap: the automatic budget extension, its over-budget pass and the $100 safety limit are gone. A
 * grant issued before this may still name `automatic_budget_extension: true`; it is kept for the grant's
 * digest and its intent's validation, and changes nothing.
 *
 * The refusal at the cap keeps the code the Pipeline already reads (`job_ceiling_reached`, now
 * `spending_cap_reached`): no further paid call starts and the job ships what it has, flagged.
 */
export const WEBSITE_JOB_SPEND_CAP_REACHED = "website_scene_preparation_budget_exhausted";
const SPEND_CAP_REACHED = Symbol("website_job_spend_cap_reached");
/** How long a SpAItial reservation stays open for its settlement: a world takes 65 minutes to 4+ hours to build, so a week with room for retries. Consent withdrawal and the job's cap are the stops, not this clock. */
const SPAITIAL_RESERVATION_WINDOW_SECONDS = 7 * 24 * 60 * 60;
const OVER_BUDGET_ALERT_COLLECTION = "opsWebsiteJobOverBudgetAlerts";
/**
 * One ops alert per job and kind, each a job a person needs to look at: `safety_limit`, spend refused at
 * the job's safety limit (no longer written since 2026-11-19; kept so stored alerts still read);
 * `screening_over_safety_limit`, the Pipeline reported testing above it;
 * `screening_job_ceiling`, testing held robots back at the job's limit; `spend_unreadable`, a record the
 * job's spend is counted from cannot be read, so a person needs to look at it.
 */
export const WEBSITE_JOB_ALERT_KINDS = ["safety_limit", "screening_over_safety_limit", "screening_job_ceiling", "spend_unreadable"] as const;
export type WebsiteJobAlertKind = typeof WEBSITE_JOB_ALERT_KINDS[number];
export const websiteJobAlertId = (requestId: string, kind: WebsiteJobAlertKind) => `${requestId}-${kind.replace(/_/g, "-")}`;
/** Reads (inside the caller's transaction, before its writes) whether this job already has its one
 * alert of this kind, and returns the write that records it if not. */
export async function websiteJobAlert(store: { collection(name: string): any },
  transaction: { get(reference: any): Promise<any>; set(reference: any, value: any): void }, requestId: string,
  kind: WebsiteJobAlertKind, value: Record<string, unknown>) {
  const alertRef = store.collection(OVER_BUDGET_ALERT_COLLECTION).doc(websiteJobAlertId(requestId, kind));
  if ((await transaction.get(alertRef)).exists) return () => {};
  return () => transaction.set(alertRef, { request_id: requestId, [kind]: value, delivery: null,
    next_attempt_at_ms: Date.now(), alerted_at_iso: null });
}
/** The job's one `spend_unreadable` alert, when any record its spend is counted from cannot be read. */
export async function websiteJobSpendUnreadableAlert(store: { collection(name: string): any },
  transaction: { get(reference: any): Promise<any>; set(reference: any, value: any): void }, requestId: string,
  spend: { unreadable: string[] }, at: Record<string, string>) {
  if (!spend.unreadable.length) return () => {};
  return websiteJobAlert(store, transaction, requestId, "spend_unreadable", { schema_version: "website_job_spend_unreadable.v1",
    records: spend.unreadable.slice(0, 20), record_count: spend.unreadable.length, ...at, recorded_at_epoch: Date.now() / 1000 });
}
const policySchema = z.object({
  owner: z.object({ user_id: z.string().trim().min(1), organization_id: z.string().trim().min(1) }).strict(),
  upstream_max_spend_usd: money,
  native_max_spend_usd: money,
  max_total_spend_usd: money,
  max_paid_attempts: z.number().int().min(1).max(32),
  // The website job window (websiteJobWindow.ts): this grant and its scene intent
  // share one expiry, at most the bound the Pipeline mirrors.
  ttl_seconds: z.number().int().min(WEBSITE_JOB_WINDOW_MIN_SECONDS).max(WEBSITE_JOB_WINDOW_MAX_SECONDS)
    .default(WEBSITE_JOB_WINDOW_DEFAULT_SECONDS),
  provider_terms_reference: z.string().regex(/^sha256:[0-9a-f]{64}$/),
}).strict().refine(p => p.upstream_max_spend_usd + p.native_max_spend_usd <= p.max_total_spend_usd);

const agentsApiPolicySchema = z.object({
  schema_version: z.literal("scene_configuration_agents_api_policy.v1"),
  disclosure_scope: z.literal("task_asset_source_frames_and_metric_envelope"),
  session_retention: z.literal("until_deleted"),
  trace_retention: z.literal("provider_default"),
  region: z.literal("us"),
  budget_policy: z.literal("project_guard_accepted_uncertainty"),
  project_guard_receipt_digest: z.string().regex(/^sha256:[0-9a-f]{64}$/),
  ttl_seconds: z.number().int().min(60).max(1800),
  maximum_review_cycles: z.number().int().min(1).max(3),
}).strict();

function policy() {
  try { return policySchema.parse(JSON.parse(process.env.BLUEPRINT_WEBSITE_SCENE_SPONSORSHIP_JSON || "null")); }
  catch { throw new Error("website_scene_sponsorship_not_configured"); }
}

/**
 * How long a grant issued now would stay valid: the policy's `ttl_seconds`, or the default window
 * when the policy is not configured (an unconfigured policy is itself one reason no grant is issued).
 * The clock of a job that never received a grant runs this long (`websiteJobWindowSweep`).
 */
export function websiteJobWindowSeconds(): number {
  try { return policy().ttl_seconds; } catch { return WEBSITE_JOB_WINDOW_DEFAULT_SECONDS; }
}

function agentsApiPolicy() {
  try { return agentsApiPolicySchema.parse(JSON.parse(process.env.BLUEPRINT_WEBSITE_AGENTS_API_POLICY_JSON || "null")); }
  catch { throw new Error("website_agents_api_policy_not_configured"); }
}

function agentsApiTaskAuthorized(contextDigest: string) {
  let allowed: unknown;
  try { allowed = JSON.parse(process.env.BLUEPRINT_WEBSITE_AGENTS_API_TASK_DIGESTS || "[]"); }
  catch { return false; }
  return Array.isArray(allowed) && allowed.includes(contextDigest);
}

/**
 * An owner-approved development test may use an exploratory self-captured site
 * without claiming that site is qualified for a robot-team deployment. The
 * allowlist is scoped to the confirmed task context, never to a user or model.
 * Scene stability and access window may stay unknown for this test; that
 * absence remains in triage and bars captured-room or deployment readiness.
 * It is separate from the allowlist for an authored fixture later in the run.
 */
export function developmentTestSiteEligible(record: Record<string, any>) {
  if (record.request?.capture_mode !== "self_capture") return false;
  const gates = record.siteTaskGates;
  if (!gates || typeof gates !== "object" || gates.deploymentTimeline !== "exploratory") return false;
  const verified = triageGateAnswers(gates, undefined, "self_capture");
  const retained = record.site_task_triage;
  const allowedUnknowns = new Set(["sceneStability", "accessWindow"]);
  const unknowns = verified.unanswered;
  return verified.disposition === "not_now"
    && verified.blockers.length === 1
    && verified.blockers[0].fieldId === "deploymentTimeline"
    && verified.openQuestions.length === 0
    && unknowns.every(field => allowedUnknowns.has(field))
    && retained?.disposition === "not_now"
    && retained.blocking_field_ids?.length === 1
    && retained.blocking_field_ids[0] === "deploymentTimeline"
    && retained.open_question_field_ids?.length === 0
    && Array.isArray(retained.unanswered_field_ids)
    && digest(retained.unanswered_field_ids) === digest(unknowns);
}

function developmentTestSiteAuthorized(record: Record<string, any>, contextDigest: string) {
  let allowed: unknown;
  try { allowed = JSON.parse(process.env.BLUEPRINT_WEBSITE_DEVELOPMENT_TEST_SITE_TASK_DIGESTS || "[]"); }
  catch { return false; }
  return Array.isArray(allowed) && allowed.includes(contextDigest)
    && developmentTestSiteEligible(record);
}

/** When a retained grant stops being valid: its own expiry, or the verified time-only
 * window of its bound scene intent (sponsorshipExecutionWindowUntil), never past
 * the grant's expiry + 7 days. The grant itself is unchanged. */
export function sponsorshipValidUntil(grant: Record<string, any>, executionWindowUntil?: number): number {
  return executionWindowUntil === undefined ? grant.expires_at_epoch
    : Math.min(Math.max(grant.expires_at_epoch, executionWindowUntil),
      grant.expires_at_epoch + SCENE_EXECUTION_WINDOW_MAX_SECONDS);
}

/**
 * What a job page may say about the time Fullshift is authorized to work on a job: the retained
 * grant's "still valid until", with the owner's one allowed extension when it verifies. Never a
 * guess: no grant, an unreadable extension or a date already past gives no date. `ended` is a
 * passed window while the rights still allow the work, so the end was the window and not the rights.
 * It is what holds today, not a promise that the job stops on that date. `endingRecorded` is the
 * WebApp's own stored ending for this exact grant (`websiteJobWindowSweep`), read only while the
 * window is still past: an extension granted afterwards reopens the job and hides it. A job that never
 * received a grant has no window; `endingRecorded` with `noGrantWaitingOn` is the same sweep's ending
 * for it, read only while the job still has no grant.
 */
export async function websiteJobWorkWindow(record: Record<string, any> | undefined,
  nowEpoch = Date.now() / 1000): Promise<{ untilEpoch: number | null; ended: boolean; endedAtEpoch?: number; endingRecorded?: true;
    noGrantWaitingOn?: "site" | "blueprint"; noGrantReason?: "video_over_ingest_limit" }> {
  const none = { untilEpoch: null, ended: false };
  const grant = record?.website_scene_sponsorship;
  const noGrantEnding = recordedWebsiteJobNoGrantEnding(record);
  if (noGrantEnding) return { ...none, endingRecorded: true, noGrantWaitingOn: noGrantEnding.waiting_on,
    ...(noGrantEnding.reason ? { noGrantReason: noGrantEnding.reason } : {}) };
  if (!grant || typeof grant.expires_at_epoch !== "number" || !Number.isFinite(grant.expires_at_epoch)) return none;
  let executionWindowUntil: number | undefined;
  if (record!.website_scene_sponsorship_execution_window) {
    try {
      executionWindowUntil = sponsorshipExecutionWindowUntil(grant, record,
        await sponsorshipWindowIntake({ get: (ref: any) => ref.get() }, record));
    } catch { return none; }
  }
  const until = sponsorshipValidUntil(grant, executionWindowUntil);
  if (until > nowEpoch) return { untilEpoch: until, ended: false };
  return { untilEpoch: null, ended: projectWebsiteCaptureRights(record).derived_scene_generation_allowed, endedAtEpoch: until,
    ...(recordedWebsiteJobWindowEnding(record) ? { endingRecorded: true as const } : {}) };
}

/**
 * The host asked to read a job's grant, or to reserve spend under it, and the job has none. When the
 * job's no-grant ending is recorded (`websiteJobWindowSweep`), the answer says the job has ended, by
 * that ending: the Pipeline then ends its own preparation as it does for `consent_expired`. Otherwise
 * it is today's `website_scene_sponsorship_missing`. Only answers that never create a grant use it, so a
 * grant issued later (which the ending stops speaking for) still reopens the job.
 */
export const WEBSITE_JOB_NO_GRANT_ENDED_CODE = "website_scene_job_no_grant_ended";
function noGrantRefusal(record: Record<string, any>, requestId: string): Error {
  return new Error(recordedWebsiteJobNoGrantEnding(record, requestId) ? WEBSITE_JOB_NO_GRANT_ENDED_CODE
    : "website_scene_sponsorship_missing");
}

/**
 * The policy digest a grant for this job and task context is issued under: the configured sponsor policy, with the
 * agents-API policy or the development test site's binding when the job has one. Throws as issuing does when the job's
 * managed-agents disclosure is invalid or its task is not authorized for it.
 */
function sponsorPolicyDigests(record: Record<string, any>, grantContextDigest: string) {
  const managedConsent = record.request?.sol_agents_api_consent;
  const managedAgents = managedConsent !== undefined && managedConsent !== null;
  if (managedAgents && (managedConsent.granted !== true
    || managedConsent.statement_version !== SITE_CONSENT_STATEMENTS.sol_agents_api_consent.statement_version
    || record.request?.capture_region !== "us"
    || record.request?.capture_mode !== "self_capture"
    || record.request?.claude_authoring_consent))
    throw new Error("website_agents_api_disclosure_authority_invalid");
  if (managedAgents && !agentsApiTaskAuthorized(grantContextDigest))
    throw new Error("website_agents_api_task_not_authorized");
  const managedPolicy = managedAgents ? agentsApiPolicy() : null;
  const developmentSiteTest = developmentTestSiteAuthorized(record, grantContextDigest);
  const policyDigestFor = (sponsorPolicy: z.infer<typeof policySchema>) => developmentSiteTest
    ? digest({ policy: sponsorPolicy, development_test_site_context_digest: grantContextDigest,
      ...(managedPolicy ? { agents_api_policy: managedPolicy } : {}),
      development_test_site_gates: record.siteTaskGates,
      development_test_site_triage: {
        disposition: record.site_task_triage.disposition,
        blocking_field_ids: record.site_task_triage.blocking_field_ids,
        unanswered_field_ids: record.site_task_triage.unanswered_field_ids,
      } })
    : digest(managedPolicy ? { policy: sponsorPolicy, agents_api_policy: managedPolicy } : sponsorPolicy);
  return { managedPolicy, developmentSiteTest, policyDigestFor };
}

/** Whether a retained grant was issued under the configured policy: exactly, or with only the window length changed
 * since (the grant then keeps the window it was issued with). */
function grantIssuedUnderPolicy(grant: Record<string, any>, configured: z.infer<typeof policySchema>,
  policyDigestFor: (sponsorPolicy: z.infer<typeof policySchema>) => string) {
  const issuedWindow = issuedWebsiteJobWindowSeconds(grant);
  return grant.policy_digest === policyDigestFor(configured) || issuedWindow !== null
    && grant.policy_digest === policyDigestFor({ ...configured, ttl_seconds: issuedWindow });
}

export function websiteSceneSponsorship(input: {
  requestId: string; brief: SiteTaskBriefRecord; record: Record<string, any>; now: number;
  /** `taskContextSiteIdentity(record)`: every digest of the job is computed from the same text. */
  siteIdentity: KnownSiteIdentity | null;
  inventory?: TaskItemInventoryRecord | null; captureId?: string; captureBinding?: Record<string, any>;
  purpose?: "scene_preparation"; expected_task_context_digest?: string;
  /** A verified time-only extension of the bound scene intent: the non-creating read and
   * native/Marble paid reservations only, never a new grant. */
  executionWindowUntil?: number;
  /** Only `reissueWebsiteSceneSponsorshipForSimulationRequest`, on a record without its grant: the window the grant
   * being re-issued was issued with, so the new grant is issued under that grant's own proven policy when the
   * configured window length alone has changed since. It never sets caps, attempts or terms. */
  reissueWindowSeconds?: number;
}) {
  if (input.reissueWindowSeconds !== undefined && input.record.website_scene_sponsorship)
    throw new Error("website_scene_sponsorship_changed");
  const configured = input.reissueWindowSeconds === undefined ? policy() : (() => {
    const parsed = policySchema.safeParse({ ...policy(), ttl_seconds: input.reissueWindowSeconds });
    if (!parsed.success) throw new Error("website_scene_sponsorship_changed");
    return parsed.data;
  })();
  const rights = projectWebsiteCaptureRights(input.record);
  if (!rights.derived_scene_generation_allowed) throw new Error("source_revoked");
  if (input.purpose !== undefined && input.purpose !== "scene_preparation") throw new Error("website_scene_sponsorship_changed");
  const preparationOnly = input.purpose === "scene_preparation";
  const sealed = preparationGrantContextDigest(input.record);
  const context = projectWebsiteTaskContext(input.brief, rights, { siteIdentity: input.siteIdentity, inventory: input.inventory,
    purpose: input.purpose, preparationGrantContextDigest: sealed });
  const current = projectWebsiteTaskContext(input.brief, rights, { siteIdentity: input.siteIdentity, inventory: input.inventory,
    captureId: input.captureId, captureBinding: input.captureBinding, purpose: input.purpose, preparationGrantContextDigest: sealed });
  if (input.expected_task_context_digest !== undefined && input.expected_task_context_digest !== current.context_digest
    || preparationOnly && !input.record.website_scene_sponsorship && input.expected_task_context_digest !== current.context_digest)
    throw new Error("website_task_context_changed");
  // Preparation uses the received, consented source; advisory completion is not admission.
  if (!context.confirmed && !preparationOnly) throw new Error("website_task_context_not_confirmed");
  const previous = input.record.website_scene_sponsorship;
  const sourceContinuation = preparationOnly && input.captureBinding && previous
    && input.captureBinding.original_capture_id === `walkthrough-${input.requestId}`
    && input.captureBinding.capture_id === current.capture_id
    && (previous.source_task_context_digest ?? previous.task_context_digest) === context.context_digest
    && input.captureBinding.lineage?.some((entry: any) => entry.parent?.capture_id === previous.capture_id
      || entry.child?.capture_id === previous.capture_id)
    && previous.consent?.rights_reference === digest(rights);
  // Rebind verified source updates while retaining this job's allowance, clock and spending history.
  const grantContextDigest = sourceContinuation || preparationOnly && (routingProjectionMatches(context, previous)
    || preparationGrantFollowsBrief(previous, input)) ? previous.task_context_digest : context.context_digest;
  const { managedPolicy, developmentSiteTest, policyDigestFor } = sponsorPolicyDigests(input.record, grantContextDigest);
  const policyDigest = policyDigestFor(configured);
  if (previous) {
    const { authority_digest: retainedDigest, ...payload } = previous;
    // A change to the window length alone leaves an issued grant on the window it
    // was issued with; any other policy change still refuses it.
    const issuedUnderThisPolicy = grantIssuedUnderPolicy(previous, configured, policyDigestFor);
    if (digest(payload) !== retainedDigest || !issuedUnderThisPolicy
      || previous.request_id !== input.requestId || previous.task_context_digest !== grantContextDigest
      || previous.purpose !== input.purpose)
      throw new Error("website_scene_sponsorship_changed");
    // Only "still valid now" moves with an owner-approved extension; the grant,
    // its caps and its issued window are returned exactly as retained.
    if (sponsorshipValidUntil(previous, input.executionWindowUntil) <= input.now) throw new Error("consent_expired");
    return continuationAuthority(previous, input);
  }
  // Scene preparation proceeds while site questions remain open. This does not
  // update triage or qualify a robot deployment.
  // The four-conditions screen no longer gates the simulation (owner decision
  // 2026-11-11): a job whose video arrived after the change gets its grant
  // whatever the screen's disposition, which stays a note for staff. A job
  // uploaded before it keeps the old refusal, typed so the Pipeline holds the
  // capture and retries, until the owner decides about it. Checked when the
  // grant is first made, never on an existing grant, so spend already
  // authorized still settles.
  if (input.record.site_task_triage?.disposition !== "qualified"
    && !developmentSiteTest && !preparationOnly && !sceneScreenGateEnded(input.record, input.requestId)) {
    throw new Error("website_scene_site_not_qualified");
  }
  // The brief screen's task-kind reading (`site_task_scope`) is a display and demand hint,
  // never a spend gate: the Pipeline decides from the job's compiled task what it can
  // simulate and score, and holds with a typed code naming the missing piece.
  // Source ownership and spending remain distinct from optional account setup.
  const claudeConsent = input.record.request?.claude_authoring_consent;
  const authoringProvider = claudeConsent ? "anthropic" : "openai";
  if (claudeConsent && (claudeConsent.granted !== true
    || claudeConsent.statement_version !== SITE_CONSENT_STATEMENTS.claude_authoring_consent.statement_version
    || input.record.request?.capture_region !== "us"))
    throw new Error("website_anthropic_disclosure_authority_invalid");
  const privacyPolicyVersion = websiteJobPrivacyPolicyVersion(input.record);
  // Only a Claude-authored grant carries Anthropic terms: today's Pipeline refuses an OpenAI grant that names them.
  const anthropicTerms = authoringProvider === "anthropic" ? sceneProviderTerms().anthropic?.digest : null;
  if (authoringProvider === "anthropic" && !anthropicTerms)
    throw new Error("website_anthropic_provider_terms_not_configured");
  const value = {
    schema_version: "website_scene_sponsorship.v1", sponsor: "blueprint",
    ...(input.purpose ? { purpose: input.purpose } : {}),
    request_id: input.requestId, capture_id: context.capture_id, scene_id: context.scene_id,
    task_context_digest: context.context_digest, policy_digest: policyDigest,
    ...(input.captureBinding ? { source_task_context_digest: context.context_digest } : {}),
    ...(developmentSiteTest ? { development_test_site: {
      claim_scope: "development_only", commercial_site_qualification: false,
      captured_room_readiness: false,
      unresolved_gate_ids: input.record.site_task_triage.unanswered_field_ids,
    } } : {}),
    authoring_provider: authoringProvider,
    ...(managedPolicy ? { authoring_agent_runtime: "openai_agents_api",
      authoring_model: SITE_CONSENT_STATEMENTS.sol_agents_api_consent.model, agents_api_policy: managedPolicy } : {}),
    ...(privacyPolicyVersion ? { privacy_policy_version: privacyPolicyVersion } : {}),
    site_consents: websiteSiteConsents(input.record),
    // An internal test job's marker, beside its rights (`internalTestJob.ts`); absent on every other job's grant.
    ...internalTestRightsMarker(input.record),
    ...(anthropicTerms ? { anthropic_provider_terms_reference: anthropicTerms } : {}),
    owner: configured.owner,
    // These are disjoint caps, not two authorizations for the whole budget.
    preparation_max_total_spend_usd: configured.max_total_spend_usd,
    upstream_max_spend_usd: configured.upstream_max_spend_usd,
    max_total_spend_usd: configured.native_max_spend_usd,
    max_paid_attempts: configured.max_paid_attempts,
    scene_configuration_max_retries: WEBSITE_SCENE_CONFIGURATION_MAX_RETRIES,
    expires_at_epoch: input.now + configured.ttl_seconds,
    consent: {
      rights_reference: digest(rights), provider_terms_reference: configured.provider_terms_reference,
      accepted_by: configured.owner.user_id, accepted_at_epoch: input.now,
      private_processing_authorized: true, provider_training_authorized: false,
      task_confirmed: context.confirmed, spend_authorized: true,
    },
  };
  return continuationAuthority({ ...value, authority_digest: digest(value) }, input);
}

/** Existing signed publication checks: a purpose label alone never grants processing. */
export function currentWebsiteSceneContext(input: {
  requestId: string; captureId: string; brief: SiteTaskBriefRecord; record: Record<string, any>;
  inventory?: TaskItemInventoryRecord | null; captureBinding?: Record<string, any>; siteIdentity: KnownSiteIdentity | null;
}) {
  assertWebsiteRunOpen(input.record, input.requestId, input.captureId);
  const purpose = retainedWebsiteScenePurpose(input.record);
  const context = projectWebsiteTaskContext(input.brief, projectWebsiteCaptureRights(input.record), {
    siteIdentity: input.siteIdentity, inventory: input.inventory, captureId: input.captureId, captureBinding: input.captureBinding, purpose,
    preparationGrantContextDigest: preparationGrantContextDigest(input.record) });
  if (purpose === "scene_preparation") {
    const authority = websiteSceneSponsorship({ ...input, purpose, now: Date.now() / 1000 });
    if (authority.task_context_digest !== context.context_digest) throw new Error("website_task_context_changed");
  } else if (!context.confirmed) throw new Error("website_task_context_not_confirmed");
  return context;
}

/** Status/closeout evidence only. An expired retained grant never gains a new clock or dispatch. */
export function currentWebsitePreparationStatusContext(input: {
  requestId: string; captureId: string; brief: SiteTaskBriefRecord; record: Record<string, any>;
  inventory?: TaskItemInventoryRecord | null; captureBinding?: Record<string, any>; siteIdentity: KnownSiteIdentity | null;
}) {
  const purpose = retainedWebsiteScenePurpose(input.record);
  const context = projectWebsiteTaskContext(input.brief, projectWebsiteCaptureRights(input.record), {
    siteIdentity: input.siteIdentity, inventory: input.inventory, captureId: input.captureId, captureBinding: input.captureBinding, purpose,
    preparationGrantContextDigest: preparationGrantContextDigest(input.record) });
  if (purpose !== "scene_preparation") {
    if (!context.confirmed) throw new Error("website_task_context_not_confirmed");
    return context;
  }
  const retained = input.record.website_scene_sponsorship;
  const baseContext = projectWebsiteTaskContext(input.brief, projectWebsiteCaptureRights(input.record), {siteIdentity: input.siteIdentity,
    inventory: input.inventory, purpose,
    preparationGrantContextDigest: preparationGrantContextDigest(input.record)});
  const {authority_digest: retainedDigest, ...retainedPayload} = retained ?? {};
  if (retainedDigest !== digest(retainedPayload)) throw new Error("website_scene_sponsorship_binding_invalid");
  const sourceContinuation = input.captureBinding
    && input.captureBinding.original_capture_id === `walkthrough-${input.requestId}`
    && input.captureBinding.capture_id === context.capture_id
    && (retained.source_task_context_digest ?? retained.task_context_digest) === baseContext.context_digest
    && input.captureBinding.lineage?.some((entry: any) => entry.parent?.capture_id === retained.capture_id
      || entry.child?.capture_id === retained.capture_id)
    && retained.consent?.rights_reference === digest(context.capture_rights);
  const authority = sourceContinuation || routingProjectionMatches(baseContext, retained)
    || preparationGrantFollowsBrief(retained, input) ? continuationAuthority(retained, input) : retained;
  const {authority_digest, ...payload} = authority;
  if (authority_digest !== digest(payload) || authority.schema_version !== "website_scene_sponsorship.v1"
    || authority.sponsor !== "blueprint" || authority.request_id !== input.requestId || authority.capture_id !== context.capture_id
    || authority.scene_id !== context.scene_id || authority.task_context_digest !== context.context_digest
    || authority.consent?.task_confirmed !== context.confirmed || authority.consent?.private_processing_authorized !== true
    || authority.consent?.provider_training_authorized !== false || authority.consent?.spend_authorized !== true
    || !context.capture_rights.derived_scene_generation_allowed)
    throw new Error("website_scene_sponsorship_binding_invalid");
  return context;
}

/** One retained grant per upload. Replays never renew its clock or its budget.
 * `honour_execution_window` (the Pipeline's non-creating read only) lets a
 * verified time-only extension of the bound scene intent keep the grant readable;
 * a native/Marble paid reservation follows the same window (reserveWebsitePreparationSpend). */
export type WebsiteSceneSponsorshipRequest = { purpose?: "scene_preparation"; expected_task_context_digest?: string;
  honour_execution_window?: true };
/** Trusted background reads reuse stored scope; explicit signed requests never infer new authority. */
export function retainedWebsiteScenePurpose(record: Record<string, any> | undefined): "scene_preparation" | undefined {
  const purpose = record?.website_scene_sponsorship?.purpose;
  if (purpose !== undefined && purpose !== "scene_preparation") throw new Error("website_scene_sponsorship_changed");
  return purpose;
}
export async function loadWebsiteSceneSponsorship(requestId: string, create = false, captureId = `walkthrough-${requestId}`,
  options?: WebsiteSceneSponsorshipRequest) {
  if (!db) throw new Error("website_capture_rights_store_unavailable");
  const store = db;
  const captureBinding = await resolveWebsiteCaptureBinding(requestId, `site-${requestId}`, captureId);
  return storeTimeout(store.runTransaction(async transaction => {
    const ref = store.collection("inboundRequests").doc(requestId);
    const [request, brief, inventory] = await Promise.all([
      transaction.get(ref), transaction.get(store.collection(TASK_BRIEFS_COLLECTION).doc(requestId)),
      transaction.get(store.collection("siteTaskItemInventories").doc(requestId)),
    ]);
    if (!request.exists || !brief.exists) throw new Error("task_brief_missing");
    await assertWebsiteCaptureBindingInTransaction(transaction, requestId, captureBinding);
    const record = request.data()!;
    if (!create && !record.website_scene_sponsorship) throw noGrantRefusal(record, requestId);
    const purpose = options ? options.purpose : !create ? retainedWebsiteScenePurpose(record) : undefined;
    const executionWindowUntil = !create && options?.honour_execution_window === true
      && record.website_scene_sponsorship_execution_window
      ? sponsorshipExecutionWindowUntil(record.website_scene_sponsorship, record,
        await sponsorshipWindowIntake(transaction, record)) : undefined;
    const input = { requestId, record, purpose, brief: brief.data() as SiteTaskBriefRecord,
      inventory: inventory.exists ? inventory.data() as TaskItemInventoryRecord : null,
      siteIdentity: await taskContextSiteIdentity(record),
      ...(executionWindowUntil === undefined ? {} : { executionWindowUntil }) };
    const current = projectWebsiteTaskContext(input.brief, projectWebsiteCaptureRights(record), { siteIdentity: input.siteIdentity,
      inventory: input.inventory, captureId, captureBinding, purpose, preparationGrantContextDigest: preparationGrantContextDigest(record) });
    if (options?.expected_task_context_digest !== undefined && options.expected_task_context_digest !== current.context_digest
      || purpose === "scene_preparation" && create && options?.expected_task_context_digest !== current.context_digest)
      throw new Error("website_task_context_changed");
    // Validate the caller's full child snapshot BEFORE creating the immutable
    // original allowance. Only the returned continuation binds the child.
    const authority = websiteSceneSponsorship({...input, ...(purpose === "scene_preparation" ? { captureId, captureBinding } : {}), now: Date.now() / 1000,
      ...(options?.expected_task_context_digest !== undefined ? {expected_task_context_digest: purpose === "scene_preparation" ? current.context_digest
        : projectWebsiteTaskContext(input.brief, projectWebsiteCaptureRights(record), {siteIdentity: input.siteIdentity,
          inventory: input.inventory, purpose,
          preparationGrantContextDigest: preparationGrantContextDigest(record)}).context_digest} : {})});
    // The window sweep looks at the job when its window ends (`websiteJobWindowSweep.ts`).
    if (!record.website_scene_sponsorship) transaction.update(ref, { website_scene_sponsorship: authority,
      [JOB_WINDOW_SWEEP_DUE_FIELD]: earlierDue(record[JOB_WINDOW_SWEEP_DUE_FIELD], authority.expires_at_epoch * 1000, Date.now()),
      ...(authority.purpose === "scene_preparation" && isPlaceholderSummary(input.brief.summary)
        ? { [UNNAMED_TASK_GRANT_FIELD]: authority.authority_digest } : {}) });
    return continuationAuthority(authority, {...input, captureId, captureBinding});
  }));
}

/**
 * On the job: the one re-issue of its grant for a company's first simulation request
 * (`reissueWebsiteSceneSponsorshipForSimulationRequest`): when, why, and the grant it replaced. The replaced grant itself
 * is appended unchanged to `website_scene_sponsorship_history`, as the removed renewal did, so its readers keep working.
 */
export const WEBSITE_SCENE_SPONSORSHIP_REISSUE_FIELD = "website_scene_sponsorship_reissue";
export const SIMULATION_REQUEST_REISSUE_REASON = "simulation_request";
/** The job's request summary and push (`simulationRequest.ts`, which imports this module, so they are named here). */
const SIMULATION_REQUEST_RECORD_FIELDS = ["simulation_request", "simulation_request_push"] as const;
/** The owner's request-limit amendments, all bound to the grant's digest: never carried or dropped by a machine. */
const PREPARATION_AMENDMENT_FIELDS = ["website_preparation_limit_amendment", "website_preparation_limit_extension",
  "website_preparation_amendment_history"] as const;

export type SimulationRequestReissueRefusal = { ok: false; reason: string };

/** Every field of a grant except what a re-issue changes: its digest, its expiry and its issue time. */
function reissueScope(grant: Record<string, any>) {
  const { authority_digest: _digest, expires_at_epoch: _expires, consent, ...rest } = grant;
  const { accepted_at_epoch: _accepted, ...terms } = consent ?? {};
  return digest({ ...rest, consent: terms });
}

/**
 * Whether a company's first simulation request may re-issue the job's grant, from the job record alone (no read, no
 * write): null when every guard the record can show holds, else the refusal. The page reads use it, and the request's
 * transaction runs it first (`reissueWebsiteSceneSponsorshipForSimulationRequest`), which then also reads the brief,
 * the item inventory and the job's scene intakes. `minRemainingSeconds` is the room a build needs
 * (`SIMULATION_BUILD_MIN_REMAINING_SECONDS`): a grant with that much left is never re-issued.
 *
 * Each refusal protects money (one new spending window per job, the grant's own proof, its policy, an owner's extension
 * or amendment, a reservation), rights (the site's consent and withdrawal), or keeps a build that could not happen from
 * being asked for (no grant to re-issue, one that still covers a build, a window too short to cover one, a recorded
 * window ending: the Pipeline ended that preparation on the expired grant, and a request starts only a preparation held
 * waiting for one). Two that protected none of these were removed (owner, 2026-12-02: remove friction): an internal test
 * job (Fullshift's own internal test company may ask as any company does; its grant is re-issued by the same issuing
 * code, with its internal-test marker, and proven unchanged in scope) and a no-grant ending left on a job that holds a
 * grant (the ending stops speaking for the job once a grant is issued, and the Pipeline reads it only before a capture's
 * first grant).
 */
export function simulationRequestReissueRefusal(record: Record<string, any> | null | undefined, requestId: string,
  nowEpoch: number, minRemainingSeconds: number): SimulationRequestReissueRefusal | null {
  const refuse = (reason: string): SimulationRequestReissueRefusal => ({ ok: false, reason });
  if (!simulationOn()) return refuse("simulation_off");
  if (!record || record[SIMULATION_ON_REQUEST_FIELD] !== true) return refuse("not_on_request");
  if (SIMULATION_REQUEST_RECORD_FIELDS.some(field => record[field] !== undefined)) return refuse("request_on_record");
  if (record[WEBSITE_SCENE_SPONSORSHIP_REISSUE_FIELD] !== undefined || record.website_scene_sponsorship_history !== undefined)
    return refuse("grant_already_reissued");
  if (record.capture_withdrawal || !projectWebsiteCaptureRights(record).derived_scene_generation_allowed) return refuse("rights");
  const grant = record.website_scene_sponsorship;
  if (!grant || typeof grant !== "object" || Array.isArray(grant)) return refuse("no_grant");
  const { authority_digest: grantDigest, ...payload } = grant;
  if (typeof grantDigest !== "string" || digest(payload) !== grantDigest || grant.schema_version !== "website_scene_sponsorship.v1"
    || grant.sponsor !== "blueprint" || grant.purpose !== "scene_preparation" || grant.request_id !== requestId
    || typeof grant.task_context_digest !== "string" || !/^sha256:[a-f0-9]{64}$/.test(grant.task_context_digest))
    return refuse("grant_unproven");
  if (typeof grant.expires_at_epoch !== "number" || !Number.isFinite(grant.expires_at_epoch)
    || !Number.isFinite(nowEpoch) || !Number.isFinite(minRemainingSeconds) || minRemainingSeconds <= 0)
    return refuse("grant_unproven");
  if (grant.expires_at_epoch - nowEpoch >= minRemainingSeconds) return refuse("grant_still_covers_build");
  const window = issuedWebsiteJobWindowSeconds(grant);
  if (window === null || window < WEBSITE_JOB_WINDOW_MIN_SECONDS || window > WEBSITE_JOB_WINDOW_MAX_SECONDS)
    return refuse("grant_window_unproven");
  // The re-issue keeps the grant's own window. One shorter than the room a build needs would be re-issued already
  // unable to cover a build: the request would be recorded and its push stopped, with no second re-issue possible.
  if (window < minRemainingSeconds) return refuse("grant_window_too_short_for_build");
  if (record.website_scene_sponsorship_execution_window !== undefined) return refuse("execution_window_recorded");
  if (record[WEBSITE_JOB_WINDOW_ENDING_FIELD] !== undefined) return refuse("window_ending_recorded");
  const reservations = record.website_preparation_reservations;
  if (reservations !== undefined && (!reservations || typeof reservations !== "object" || Object.keys(reservations).length))
    return refuse("reservation_recorded");
  if (PREPARATION_AMENDMENT_FIELDS.some(field => record[field] !== undefined)) return refuse("amendment_recorded");
  try {
    const { policyDigestFor } = sponsorPolicyDigests(record, grant.task_context_digest);
    if (!grantIssuedUnderPolicy(grant, policy(), policyDigestFor)) return refuse("policy_changed");
  } catch { return refuse("policy_unproven"); }
  return null;
}

/**
 * Owner decision 2026-11-28: a company's FIRST simulation request for a job starts a spending window of its own. Inside
 * the request's transaction (`askForSimulation`), and only when the job's grant has ended or has less than
 * `minRemainingSeconds` left, this re-issues the same grant: the same scope, a new issue time and a new expiry, under the
 * policy the grant was proven issued under. It only reads; the caller writes `update` in the same transaction before the
 * request row and the push. Any guard that does not hold, or any refusal of the issuing code, returns a refusal and
 * nothing is to be written:
 * - every guard of `simulationRequestReissueRefusal` (the job record);
 * - the brief is there, and no scene intake exists for the job (one made under the old grant binds it);
 * - the job's task context, as every reader projects it, is the old grant's, and the issuing code is held to it;
 * - the new grant equals the old in every field but its digest, expiry and issue time.
 * Caps, attempts, retries, terms, consents and rights are never set here: they come from the same issuing code and are
 * proven unchanged. Reservations, intakes and every other spend ledger key on the job, so nothing spent stops counting.
 */
export async function reissueWebsiteSceneSponsorshipForSimulationRequest(input: {
  transaction: { get(reference: any): Promise<any> }; requestId: string; record: Record<string, any>;
  nowEpoch: number; minRemainingSeconds: number;
}): Promise<{ ok: true; grant: Record<string, any>; update: Record<string, any> } | SimulationRequestReissueRefusal> {
  const { transaction, requestId, record, nowEpoch } = input;
  const refuse = (reason: string): SimulationRequestReissueRefusal => ({ ok: false, reason });
  const refused = simulationRequestReissueRefusal(record, requestId, nowEpoch, input.minRemainingSeconds);
  if (refused) return refused;
  if (!db) return refuse("store_unavailable");
  const store = db;
  const previous = record.website_scene_sponsorship as Record<string, any>;
  const [briefSnap, inventorySnap, intakes] = await Promise.all([
    transaction.get(store.collection(TASK_BRIEFS_COLLECTION).doc(requestId)),
    transaction.get(store.collection("siteTaskItemInventories").doc(requestId)),
    transaction.get(store.collection("taskEvaluationSceneIntakes").where("website_request_id", "==", requestId).limit(1)),
  ]);
  if (!Array.isArray(intakes?.docs) || intakes.docs.length) return refuse("scene_intake_recorded");
  if (!briefSnap.exists) return refuse("task_brief_missing");
  const brief = briefSnap.data() as SiteTaskBriefRecord;
  const inventory = inventorySnap.exists ? inventorySnap.data() as TaskItemInventoryRecord : null;
  if (inventory && (inventory.requestId !== requestId || !Array.isArray(inventory.items))) return refuse("task_item_inventory_invalid");
  const siteIdentity = await taskContextSiteIdentity(record);
  const rights = projectWebsiteCaptureRights(record);
  // The job's context as every later reader projects it (the retained grant's digest sealed into it, which the new
  // grant keeps): it must be the old grant's.
  const sealed = projectWebsiteTaskContext(brief, rights, { siteIdentity, inventory, purpose: "scene_preparation",
    preparationGrantContextDigest: preparationGrantContextDigest(record) });
  if (sealed.context_digest !== previous.task_context_digest) return refuse("task_context_changed");
  const { website_scene_sponsorship: _replaced, ...unsponsored } = record;
  let issued: Record<string, any>;
  try {
    issued = websiteSceneSponsorship({ requestId, record: unsponsored, brief, inventory, siteIdentity, now: nowEpoch,
      purpose: "scene_preparation", expected_task_context_digest: previous.task_context_digest,
      reissueWindowSeconds: issuedWebsiteJobWindowSeconds(previous)! });
  } catch (error) {
    return refuse(error instanceof Error && /^[a-z_]+$/.test(error.message) ? error.message : "issuing_refused");
  }
  const { authority_digest: issuedDigest, ...issuedPayload } = issued;
  if (issuedDigest !== digest(issuedPayload) || issuedDigest === previous.authority_digest
    || issued.consent?.accepted_at_epoch !== nowEpoch || !(issued.expires_at_epoch > previous.expires_at_epoch)
    || issuedWebsiteJobWindowSeconds(issued) !== issuedWebsiteJobWindowSeconds(previous)
    || digest(Object.keys(issued).sort()) !== digest(Object.keys(previous).sort())
    || reissueScope(issued) !== reissueScope(previous))
    return refuse("scope_changed");
  const update: Record<string, any> = {
    website_scene_sponsorship: issued,
    website_scene_sponsorship_history: [previous],
    // The window sweep looks at the job when the new window ends (`websiteJobWindowSweep.ts`).
    [JOB_WINDOW_SWEEP_DUE_FIELD]: earlierDue(record[JOB_WINDOW_SWEEP_DUE_FIELD], issued.expires_at_epoch * 1000, nowEpoch * 1000),
    [WEBSITE_SCENE_SPONSORSHIP_REISSUE_FIELD]: { schema_version: "website_scene_sponsorship_reissue.v1",
      reason: SIMULATION_REQUEST_REISSUE_REASON, reissued_at_epoch: nowEpoch, parent_authority_digest: previous.authority_digest,
      parent_expires_at_epoch: previous.expires_at_epoch, authority_digest: issuedDigest },
    // The marker that the grant was issued before the site named its job follows the grant it named.
    ...(record[UNNAMED_TASK_GRANT_FIELD] === previous.authority_digest ? { [UNNAMED_TASK_GRANT_FIELD]: issuedDigest } : {}),
  };
  return { ok: true, grant: issued, update };
}

export const preparationSpendRequest = z.object({
  task_context_digest: z.string().regex(/^sha256:[a-f0-9]{64}$/),
  allocation_binding_digest: z.string().regex(/^sha256:[a-f0-9]{64}$/),
  resource_class: z.enum(["evaluator_api", "openai_api_candidate", "provider_reconstruction_api", "gpu_render"]),
  provider: z.enum(["meta", "google", "openai", "world_labs", "world_labs_atlas", "vast", "spaitial"]),
  source_video_digest: z.string().regex(/^sha256:[a-f0-9]{64}$/).optional(),
  atlas_auxiliary: z.literal(true).optional(),
  maximum_cost_usd: money, request_count: z.number().int().min(1).max(32),
  // Several objects per job, stage 6 (owner decision 2026-11-23): what the job's scored object still needs from its
  // cap (its scene intake's allowance, not yet held, and the scan's share left), counted beside this quote when the
  // cap is checked and never written as a hold, so a further object's reservation never takes that money. Echoed on
  // the admission: a WebApp that answers without it never counted it.
  held_ahead_usd: money.optional(),
}).strict().refine(value => (["meta", "google"].includes(value.provider) && value.resource_class === "evaluator_api")
  || (value.provider === "openai" && value.resource_class === "openai_api_candidate")
  || (["world_labs", "world_labs_atlas", "spaitial"].includes(value.provider) && value.resource_class === "provider_reconstruction_api")
  || (value.provider === "vast" && value.resource_class === "gpu_render"),
  "website_preparation_provider_resource_mismatch").refine(value => !value.atlas_auxiliary ||
    (["meta", "google"].includes(value.provider) && Boolean(value.source_video_digest)),
    "website_atlas_auxiliary_binding_invalid");

const completedPreparationSettlement = z.object({
  task_context_digest: z.string().regex(/^sha256:[a-f0-9]{64}$/),
  allocation_binding_digest: z.string().regex(/^sha256:[a-f0-9]{64}$/),
  provider: z.literal("world_labs"), operation_id: z.string().min(1).max(200),
  operation_done: z.literal(true), total_credits: z.number().int().min(0).max(1_250_000),
  provider_receipt_digest: z.string().regex(/^sha256:[a-f0-9]{64}$/),
}).strict();
const rejectedPreparationSettlement = z.object({
  task_context_digest: z.string().regex(/^sha256:[a-f0-9]{64}$/),
  allocation_binding_digest: z.string().regex(/^sha256:[a-f0-9]{64}$/),
  provider: z.literal("world_labs"),
  rejection_code: z.literal("insufficient_api_credits_before_generation"),
  provider_receipt_digest: z.string().regex(/^sha256:[a-f0-9]{64}$/),
}).strict();
const vastSettlementRequest = z.object({
  task_context_digest: z.string().regex(/^sha256:[a-f0-9]{64}$/),
  allocation_binding_digest: z.string().regex(/^sha256:[a-f0-9]{64}$/),
  provider: z.literal("vast"), instance_id: z.string().regex(/^[1-9][0-9]{0,17}$/),
  provider_charge_source: z.string().regex(/^instance-[1-9][0-9]{0,17}$/),
  provider_charge_amount_usd: z.number().finite().min(0).max(1000),
  provider_charge_receipt_digest: z.string().regex(/^sha256:[a-f0-9]{64}$/),
  execution_result_digest: z.string().regex(/^sha256:[a-f0-9]{64}$/),
  teardown_receipt_digest: z.string().regex(/^sha256:[a-f0-9]{64}$/),
  provider_zero_digest: z.string().regex(/^sha256:[a-f0-9]{64}$/),
}).strict().refine(value => value.provider_charge_source === `instance-${value.instance_id}`);
// Vast's instance API reports no charge for a short rental, so a terminal run
// with no posted bill settles at its adapter's budget-ledger estimate (observed
// all-in hourly rate over the observed live time, plus the priced transfer),
// labelled as an estimate, never as a provider charge. It is accepted only for
// one torn-down instance with no continuing spend and nothing left staged; like
// every settlement it is written once and never above the reservation's quote.
const vastEstimatedSettlementRequest = z.object({
  task_context_digest: z.string().regex(/^sha256:[a-f0-9]{64}$/),
  allocation_binding_digest: z.string().regex(/^sha256:[a-f0-9]{64}$/),
  provider: z.literal("vast"), instance_id: z.string().regex(/^[1-9][0-9]{0,17}$/),
  provider_charge_basis: z.literal("adapter_budget_ledger_estimate"),
  provider_charge_amount_usd: z.number().finite().min(0).max(1000),
  budget_ledger_digest: z.string().regex(/^sha256:[a-f0-9]{64}$/),
  execution_result_digest: z.string().regex(/^sha256:[a-f0-9]{64}$/),
  teardown_receipt_digest: z.string().regex(/^sha256:[a-f0-9]{64}$/),
  provider_zero_digest: z.string().regex(/^sha256:[a-f0-9]{64}$/),
  continuing_spend_from_this_run: z.literal(false), all_staged_objects_absent: z.literal(true),
}).strict();
// A signed allocator refusal can release a hold without inventing an instance
// or billing receipt. The original admission and request count stay retained.
const vastNoAllocationSettlementRequest = z.object({
  task_context_digest: z.string().regex(/^sha256:[a-f0-9]{64}$/),
  allocation_binding_digest: z.string().regex(/^sha256:[a-f0-9]{64}$/),
  provider: z.literal("vast"), allocation_status: z.literal("not_created"),
  provider_create_attempted: z.literal(false), provider_mutations_performed: z.literal(0),
  provider_instance_ids: z.array(z.never()).max(0),
  provider_charge_amount_usd: z.literal(0),
  all_staged_objects_absent: z.literal(true), continuing_spend_from_this_run: z.literal(false),
  execution_result_digest: z.string().regex(/^sha256:[a-f0-9]{64}$/),
  adapter_result_digest: z.string().regex(/^sha256:[a-f0-9]{64}$/),
  teardown_receipt_digest: z.string().regex(/^sha256:[a-f0-9]{64}$/),
  staged_object_absence_digest: z.string().regex(/^sha256:[a-f0-9]{64}$/),
  watchdog_receipt_digest: z.string().regex(/^sha256:[a-f0-9]{64}$/),
}).strict();
// Image edits are billed per request from the provider's usage. Release the
// unused quote only once every request the reservation covered has a completed
// receipt, so an uncertain in-flight request keeps its full hold.
const openaiImageSettlementRequest = z.object({
  task_context_digest: z.string().regex(/^sha256:[a-f0-9]{64}$/),
  allocation_binding_digest: z.string().regex(/^sha256:[a-f0-9]{64}$/),
  provider: z.literal("openai"), completed_request_count: z.number().int().min(1).max(64),
  provider_charge_amount_usd: z.number().finite().min(0).max(100),
  usage_receipt_digest: z.string().regex(/^sha256:[a-f0-9]{64}$/),
}).strict();
// A Gemini call is billed from the usage its answer reports. The Pipeline settles its one request at what that
// usage costs at the quote's own rates (owner decision 2026-11-20, every paid call counted exactly on its job), never
// above the quote; a call with no reported usage sends nothing and keeps its full hold.
const googleUsageSettlementRequest = z.object({
  task_context_digest: z.string().regex(/^sha256:[a-f0-9]{64}$/),
  allocation_binding_digest: z.string().regex(/^sha256:[a-f0-9]{64}$/),
  provider: z.literal("google"), completed_request_count: z.literal(1),
  provider_charge_amount_usd: z.number().finite().min(0).max(100),
  usage_receipt_digest: z.string().regex(/^sha256:[a-f0-9]{64}$/),
}).strict();
// World Labs exposes no per-operation bill for Atlas. The Pipeline reports each
// closed attempt's outcome from its retained provider record: a completed
// operation settles at the reviewed price it was reserved at, and a failed
// operation or a refused submission bought nothing and releases its hold. An
// attempt whose outcome is unknown reports nothing and keeps its full hold.
const atlasSettlementRequest = z.object({
  task_context_digest: z.string().regex(/^sha256:[a-f0-9]{64}$/),
  allocation_binding_digest: z.string().regex(/^sha256:[a-f0-9]{64}$/),
  provider: z.literal("world_labs_atlas"), outcome: z.enum(["completed", "failed", "refused"]),
  operation_id: z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_.-]{0,127}$/).nullable(),
  outcome_receipt_digest: z.string().regex(/^sha256:[a-f0-9]{64}$/),
}).strict().refine(value => (value.outcome === "refused") === (value.operation_id === null),
  "website_atlas_settlement_operation_invalid");
// Meta's SAM bills each request by the usage its answer reports (frames processed, or one image) at its published
// rates (round 2, 2026-11-24: its holds stayed whole, so the job's cap counted every SAM call at its quote). As for
// image edits, the Pipeline settles a reservation once every request it covered has a completed receipt, at what that
// usage costs at the quote's own rates, never above the quote; a request with no reported usage sends nothing and keeps
// the full hold.
const metaUsageSettlementRequest = z.object({
  task_context_digest: z.string().regex(/^sha256:[a-f0-9]{64}$/),
  allocation_binding_digest: z.string().regex(/^sha256:[a-f0-9]{64}$/),
  provider: z.literal("meta"), completed_request_count: z.number().int().min(1).max(32),
  provider_charge_amount_usd: z.number().finite().min(0).max(100),
  usage_receipt_digest: z.string().regex(/^sha256:[a-f0-9]{64}$/),
}).strict();
// SpAItial Proxima-1 (owner, 2026-12-16) bills in credits, one cent each, and reports each closed attempt: a
// completed world settles at the credits it was charged (never above its reservation's quote), and a failed,
// cancelled or refused one bought nothing (0 credits) and releases its hold. `world_request_id` is null exactly when
// the submission was refused, because nothing was created.
const spaitialSettlementRequest = z.object({
  task_context_digest: z.string().regex(/^sha256:[a-f0-9]{64}$/),
  allocation_binding_digest: z.string().regex(/^sha256:[a-f0-9]{64}$/),
  provider: z.literal("spaitial"), outcome: z.enum(["completed", "failed", "cancelled", "refused"]),
  world_request_id: z.string().regex(/^req_[A-Za-z0-9._-]{1,200}$/).nullable(),
  credits_charged: z.number().int().min(0).max(1_000_000),
  outcome_receipt_digest: z.string().regex(/^sha256:[a-f0-9]{64}$/),
}).strict().refine(value => (value.outcome === "refused") === (value.world_request_id === null),
  "website_spaitial_settlement_world_request_invalid")
  .refine(value => value.outcome === "completed" || value.credits_charged === 0,
    "website_spaitial_settlement_credits_invalid");
export const preparationSettlementRequest = z.union([
  completedPreparationSettlement, rejectedPreparationSettlement, vastSettlementRequest, vastEstimatedSettlementRequest,
  vastNoAllocationSettlementRequest, openaiImageSettlementRequest, atlasSettlementRequest, googleUsageSettlementRequest,
  metaUsageSettlementRequest, spaitialSettlementRequest,
]);
type PreparationSettlement = z.infer<typeof preparationSettlementRequest>;

/** The debit a settlement records against its reservation's quote. */
export function preparationSettlementCost(command: PreparationSettlement, reservedMaximumUsd: number) {
  if (command.provider === "vast" || command.provider === "openai" || command.provider === "google" || command.provider === "meta")
    return command.provider_charge_amount_usd;
  if (command.provider === "world_labs_atlas") return command.outcome === "completed" ? reservedMaximumUsd : 0;
  // One credit is one cent; the debit never passes what the reservation held.
  if (command.provider === "spaitial") return Math.min(command.credits_charged / 100, reservedMaximumUsd);
  return "total_credits" in command ? command.total_credits / 1250 : 0;
}

/** Pipeline-signed final provider billing releases only the unused reservation. */
export async function settleWebsitePreparationSpend(requestId: string, input: z.infer<typeof preparationSettlementRequest>) {
  const command = preparationSettlementRequest.parse(input);
  if (!db) throw new Error("website_capture_rights_store_unavailable");
  const store = db;
  return storeTimeout(store.runTransaction(async transaction => {
    const ref = store.collection("inboundRequests").doc(requestId);
    const record = (await transaction.get(ref)).data();
    const key = command.allocation_binding_digest.slice(7);
    const row = record?.website_preparation_reservations?.[key];
    const resourceClass = { vast: "gpu_render", openai: "openai_api_candidate", world_labs: "provider_reconstruction_api",
      world_labs_atlas: "provider_reconstruction_api", google: "evaluator_api", meta: "evaluator_api",
      spaitial: "provider_reconstruction_api" }[command.provider];
    if (!row || row.admission.provider !== command.provider
      || row.admission.resource_class !== resourceClass
      || row.admission.task_context_digest !== command.task_context_digest
      || ((command.provider === "openai" || command.provider === "google" || command.provider === "meta")
        && command.completed_request_count !== row.admission.request_count))
      throw new Error("website_scene_preparation_settlement_invalid");
    const actualCost = preparationSettlementCost(command, row.admission.maximum_cost_usd);
    if (!(actualCost <= row.admission.maximum_cost_usd)) throw new Error("website_scene_preparation_settlement_invalid");
    const settlement = { ...command, actual_cost_usd: actualCost, status: "settled" };
    if (row.settlement) {
      if (digest(row.settlement) !== digest(settlement)) throw new Error("idempotency_conflict");
      return row.settlement;
    }
    transaction.update(ref, { website_preparation_reservations: {
      ...record!.website_preparation_reservations, [key]: { ...row, settlement },
    } });
    return settlement;
  }));
}

const preparationLimitAmendment = z.object({
  authority_digest: z.string().regex(/^sha256:[a-f0-9]{64}$/),
  max_requests: z.number().int().min(1).max(64),
  approved_by: z.string().trim().min(1),
  approval_reference: z.string().trim().min(1).max(1000),
}).strict();

function preparationRequestLimit(record: Record<string, any>, authority: Record<string, any>) {
  const amendment = record.website_preparation_limit_amendment;
  if (!amendment) return authority.max_paid_attempts;
  const { amendment_digest, approved_at_epoch, ...raw } = amendment;
  const value = preparationLimitAmendment.parse(raw);
  if (digest({ ...value, approved_at_epoch }) !== amendment_digest
    || !Number.isFinite(approved_at_epoch)
    || value.authority_digest !== authority.authority_digest
    || value.approved_by !== authority.owner.user_id
    || value.max_requests < authority.max_paid_attempts)
    throw new Error("website_preparation_amendment_invalid");
  const extension = record.website_preparation_limit_extension;
  if (!extension) return value.max_requests;
  const { extension_digest, approved_at_epoch: extendedAt, prior_amendment_digest, ...extendedRaw } = extension;
  const extended = preparationLimitAmendment.parse(extendedRaw);
  if (digest({ ...extended, approved_at_epoch: extendedAt, prior_amendment_digest }) !== extension_digest
    || !Number.isFinite(extendedAt) || prior_amendment_digest !== amendment_digest
    || extended.authority_digest !== authority.authority_digest
    || extended.approved_by !== authority.owner.user_id
    || extended.max_requests <= value.max_requests)
    throw new Error("website_preparation_amendment_invalid");
  return extended.max_requests;
}

/** Operator-only amendment: never exposed as a public or Pipeline API. */
export async function amendWebsitePreparationRequestLimit(
  requestId: string, input: z.infer<typeof preparationLimitAmendment>, apply = false,
) {
  const command = preparationLimitAmendment.parse(input);
  if (!db) throw new Error("website_capture_rights_store_unavailable");
  const store = db;
  return storeTimeout(store.runTransaction(async transaction => {
    const ref = store.collection("inboundRequests").doc(requestId);
    const snapshot = await transaction.get(ref);
    const record = snapshot.data();
    const authority = record?.website_scene_sponsorship;
    if (!authority) throw new Error("website_scene_sponsorship_missing");
    const { authority_digest, ...payload } = authority;
    if (digest(payload) !== authority_digest || command.authority_digest !== authority_digest
      || authority.request_id !== requestId || command.approved_by !== authority.owner.user_id)
      throw new Error("website_scene_sponsorship_binding_invalid");
    if (authority.expires_at_epoch <= Date.now() / 1000) throw new Error("consent_expired");
    if (!projectWebsiteCaptureRights(record!).derived_scene_generation_allowed) throw new Error("source_revoked");
    const previous = record!.website_preparation_limit_amendment;
    const current = preparationRequestLimit(record!, authority);
    if (previous) {
      const extension = record!.website_preparation_limit_extension;
      if (extension?.max_requests === command.max_requests && extension.approval_reference === command.approval_reference)
        return extension;
      if (!extension && previous.max_requests === command.max_requests && previous.approval_reference === command.approval_reference)
        return previous;
      if (command.max_requests <= current) throw new Error("website_preparation_amendment_conflict");
      // Further owner-approved increases preserve both prior signed records.
      // Carry the last approved limit forward without replenishing usage or
      // changing the sponsorship, dollar allowance, expiry, or reservations.
      let base = previous;
      let history: Record<string, any>[] | undefined;
      if (extension) {
        const { extension_digest: _extensionDigest, prior_amendment_digest: _priorDigest, ...payload } = extension;
        base = { ...payload, amendment_digest: digest(payload) };
        history = [...(record!.website_preparation_amendment_history ?? []), previous, extension];
      }
      const value = { ...command, approved_at_epoch: Date.now() / 1000,
        prior_amendment_digest: base.amendment_digest };
      const receipt = { ...value, extension_digest: digest(value) };
      if (apply) transaction.update(ref, { website_preparation_limit_extension: receipt,
        ...(history ? { website_preparation_limit_amendment: base,
          website_preparation_amendment_history: history } : {}) });
      return receipt;
    }
    if (command.max_requests <= current) throw new Error("website_preparation_limit_not_increased");
    const value = { ...command, approved_at_epoch: Date.now() / 1000 };
    const receipt = { ...value, amendment_digest: digest(value) };
    if (apply) transaction.update(ref, { website_preparation_limit_amendment: receipt });
    return receipt;
  }));
}

function preparationObservationBinding(requestId: string, captureId: string, command: z.infer<typeof preparationSpendRequest>) {
  return { request_id: requestId, scene_id: `site-${requestId}`, capture_id: captureId,
    command_digest: digest(command), task_context_digest: command.task_context_digest,
    ...(command.source_video_digest ? { source_video_digest: command.source_video_digest } : {}) };
}

/** Historical accounting only. Neither absence nor a retained admission fences
 * an earlier in-flight reservation RPC or authorizes dispatch, retry or release.
 * This transaction deliberately has no writes and checks no current grant clock.
 */
export async function observeWebsitePreparationSpend(requestId: string, input: z.infer<typeof preparationSpendRequest>,
  captureId = `walkthrough-${requestId}`) {
  const command = preparationSpendRequest.parse(input);
  if (!db) throw new Error("website_capture_rights_store_unavailable");
  const store = db;
  const captureBinding = await resolveWebsiteCaptureBinding(requestId, `site-${requestId}`, captureId);
  return storeTimeout(store.runTransaction(async transaction => {
    const [request, brief, inventory] = await Promise.all([
      transaction.get(store.collection("inboundRequests").doc(requestId)),
      transaction.get(store.collection(TASK_BRIEFS_COLLECTION).doc(requestId)),
      transaction.get(store.collection("siteTaskItemInventories").doc(requestId)),
    ]);
    if (!request.exists) throw new Error("task_brief_missing");
    await assertWebsiteCaptureBindingInTransaction(transaction, requestId, captureBinding);
    const record = request.data()!;
    const reservations = record.website_preparation_reservations === undefined ? {} : record.website_preparation_reservations;
    const ledgerPrototype = reservations && typeof reservations === "object" ? Object.getPrototypeOf(reservations) : undefined;
    // Firestore maps are plain records; Timestamp and other native scalar
    // classes cannot establish that an exact reservation key is absent.
    if (!reservations || typeof reservations !== "object"
      || ledgerPrototype !== Object.prototype && ledgerPrototype !== null)
      throw new Error("website_scene_preparation_observation_invalid");
    const key = command.allocation_binding_digest.slice(7), row = reservations[key];
    const commandDigest = digest(command);
    if (Object.hasOwn(reservations, key) && (!row || typeof row !== "object" || Array.isArray(row)))
      throw new Error("website_scene_preparation_observation_invalid");
    if (row && row.command_digest !== commandDigest) throw new Error("idempotency_conflict");
    if (row) {
      const retainedCommand = preparationSpendRequest.safeParse(Object.fromEntries(
        Object.keys(preparationSpendRequest.shape).filter(field => Object.hasOwn(row.admission ?? {}, field))
          .map(field => [field, row.admission[field]])));
      if (!retainedCommand.success || digest(retainedCommand.data) !== commandDigest
        || row.admission.schema_version !== "paid_lane_admission.v1" || row.admission.status !== "admitted"
        || digest(row.admission.blockers) !== digest([]) || row.admission.external_disclosure_allowed !== true
        || !/^sha256:[a-f0-9]{64}$/.test(row.admission.sponsorship_digest)
        || !Number.isFinite(row.admission.expires_at_epoch) || row.admission.expires_at_epoch <= 0)
        throw new Error("website_scene_preparation_observation_invalid");
      if (row.settlement !== undefined) {
        const { actual_cost_usd: actual, status, ...settledCommand } = row.settlement ?? {};
        const settled = preparationSettlementRequest.safeParse(settledCommand);
        const expected = settled.success ? preparationSettlementCost(settled.data, command.maximum_cost_usd) : null;
        if (!settled.success || status !== "settled" || actual !== expected || actual > command.maximum_cost_usd
          || settled.data.task_context_digest !== command.task_context_digest
          || settled.data.allocation_binding_digest !== command.allocation_binding_digest || settled.data.provider !== command.provider
          || settled.data.provider === "openai" && settled.data.completed_request_count !== command.request_count)
          throw new Error("website_scene_preparation_observation_invalid");
      }
    }
    // New rows retain their exact capture mapping. Legacy rows need a retained
    // native grant/history, an exact Atlas grant, or the current source projection.
    // Missing provenance is unknown, never an authoritative not_reserved result.
    const binding = preparationObservationBinding(requestId, captureId, command);
    let sourceKnown = false;
    if (row?.observation_binding !== undefined) {
      if (digest(row.observation_binding) !== digest(binding))
        throw new Error("website_scene_preparation_observation_source_mismatch");
      sourceKnown = true;
    } else {
      const grants = [record.website_scene_sponsorship, ...(record.website_scene_sponsorship_history ?? [])];
      const native = grants.some(grant => {
        if (!grant || typeof grant !== "object") return false;
        const { authority_digest, ...payload } = grant;
        return authority_digest === digest(payload) && grant.schema_version === "website_scene_sponsorship.v1"
          && grant.request_id === requestId && grant.scene_id === binding.scene_id && grant.capture_id === captureId
          && grant.task_context_digest === command.task_context_digest
          && (!row || row.admission.sponsorship_digest === authority_digest);
      });
      const atlas = record.website_atlas_grants?.[captureId];
      const sourceIdentity = command.source_video_digest ? websiteAtlasSourceVideoIdentity(
        (await transaction.get(store.collection("captureUploadSessions").doc(captureId))).data()) : null;
      const atlasMatches = atlas?.schema_version === "website_atlas_authorization.v2" && atlas.request_id === requestId
        && atlas.capture_id === captureId && Boolean(command.source_video_digest)
        && atlas.source_video_digest === command.source_video_digest
        && sourceIdentity !== null && digest(atlas.source_video_identity) === digest(sourceIdentity)
        && (!row || row.admission.atlas_authorization_digest === digest(atlas));
      sourceKnown = native && !command.source_video_digest || Boolean(row && atlasMatches);
      if (!sourceKnown && brief.exists && brief.data()!.requestId === requestId) {
        const items = inventory.exists ? inventory.data() as TaskItemInventoryRecord : null;
        if (items && (items.requestId !== requestId || !Array.isArray(items.items)))
          throw new Error("website_task_item_inventory_invalid");
        const context = projectWebsiteTaskContext(brief.data() as SiteTaskBriefRecord, projectWebsiteCaptureRights(record), {
          siteIdentity: await taskContextSiteIdentity(record), inventory: items, captureId, captureBinding,
          purpose: retainedWebsiteScenePurpose(record),
          preparationGrantContextDigest: preparationGrantContextDigest(record) });
        // SpAItial's scan binds to the job's task context and its video's digest with no grant to name either.
        sourceKnown = context.context_digest === command.task_context_digest
          && (!command.source_video_digest || atlasMatches || command.provider === "spaitial");
      }
    }
    if (!sourceKnown) throw new Error("website_scene_preparation_observation_source_unknown");
    const observation = { schema_version: "website_preparation_spend_observation.v1", request_id: requestId,
      scene_id: binding.scene_id, capture_id: captureId, command_digest: commandDigest,
      allocation_binding_digest: command.allocation_binding_digest,
      status: row ? "reserved" : "not_reserved", dispatch_authorized: false, observed_at_epoch: Date.now() / 1000,
      ...(row ? { admission: row.admission, ...(row.settlement === undefined ? {} : { settlement: row.settlement }) } : {}) };
    if (Buffer.byteLength(JSON.stringify(observation), "utf8") > 200_000)
      throw new Error("website_scene_preparation_observation_too_large");
    return observation;
  }));
}

/** Reserve the full quote once; retries never replenish the preparation cap. */
export async function reserveWebsitePreparationSpend(requestId: string, input: z.infer<typeof preparationSpendRequest>,
  captureId = `walkthrough-${requestId}`) {
  const command = preparationSpendRequest.parse(input);
  if (!db) throw new Error("website_capture_rights_store_unavailable");
  const store = db;
  const captureBinding = await resolveWebsiteCaptureBinding(requestId, `site-${requestId}`, captureId);
  const atlasRequested = command.provider === "world_labs_atlas" || command.provider === "openai" && Boolean(command.source_video_digest)
    || command.atlas_auxiliary === true;
  // An automatic Atlas grant is a side lane: it needs no native/Marble
  // sponsorship. Without the grant policy, or when an explicit env row applies,
  // this is exactly the existing path.
  const automaticAtlas = atlasRequested && websiteAtlasAutomaticLane({ requestId, captureId,
    taskContextDigest: command.task_context_digest, sourceVideoDigest: command.source_video_digest });
  // SpAItial's simulation of a job's video (owner, 2026-12-16) is neither a native/Marble sponsorship nor an Atlas
  // grant: the site's consent (the rights check below), the job's open run and the job's one cap are what admit it.
  const spaitial = command.provider === "spaitial";
  const result = await storeTimeout(store.runTransaction(async transaction => {
    const ref = store.collection("inboundRequests").doc(requestId);
    const [request, brief, inventory] = await Promise.all([
      transaction.get(ref), transaction.get(store.collection(TASK_BRIEFS_COLLECTION).doc(requestId)),
      transaction.get(store.collection("siteTaskItemInventories").doc(requestId)),
    ]);
    if (!request.exists || !brief.exists) throw new Error("task_brief_missing");
    await assertWebsiteCaptureBindingInTransaction(transaction, requestId, captureBinding);
    const record = request.data()!;
    assertWebsiteRunOpen(record, requestId, captureId);
    // Simulation is switched off (owner, 2026-12-24), and everything this ledger pays for is a simulation: no new
    // reservation, whichever provider asks. The Pipeline reads the cap's code as final. A reservation already made
    // still replays below, settles and is observed. Ended rights are said first, and it comes before every check
    // whose refusal the Pipeline would ask about again.
    if (!simulationOn() && !record.website_preparation_reservations?.[command.allocation_binding_digest.slice(7)]) {
      if (!projectWebsiteCaptureRights(record).derived_scene_generation_allowed) throw new Error("source_revoked");
      return SPEND_CAP_REACHED;
    }
    if (!record.website_scene_sponsorship && !automaticAtlas && !spaitial) throw noGrantRefusal(record, requestId);
    // Reservations never create a grant; only atlas-configuration does.
    const atlas = atlasRequested ? (await resolveWebsiteAtlasGrant({
      requestId, captureId, taskContextDigest: command.task_context_digest,
      sourceVideoDigest: command.source_video_digest, termsDigest: sceneProviderTerms().world_labs_atlas?.digest,
      now: Date.now() / 1000,
      planning: command.provider === "openai", plannerTermsDigest: sceneProviderTerms().openai?.digest,
      record, captureRights: projectWebsiteCaptureRights(record), create: false,
      readSession: async () => (await transaction.get(store.collection("captureUploadSessions").doc(captureId))).data(),
    })).grant : null;
    const rights = projectWebsiteCaptureRights(record);
    if (!rights.derived_scene_generation_allowed) throw new Error("source_revoked");
    if (atlas && atlas.accepted_by !== websiteAtlasGrantOwner(record, atlas))
      throw new Error("website_atlas_source_owner_mismatch");
    const atlasContext = atlas || spaitial ? projectWebsiteTaskContext(brief.data() as SiteTaskBriefRecord, rights, {
      siteIdentity: await taskContextSiteIdentity(record), inventory: inventory.exists ? inventory.data() as TaskItemInventoryRecord : null,
      purpose: retainedWebsiteScenePurpose(record), captureId, captureBinding,
      preparationGrantContextDigest: preparationGrantContextDigest(record),
    }) : null;
    // The native/Marble grant stays spendable inside an owner-approved, time-only
    // window of its bound scene intent (operator door -> Pipeline -> signed notice,
    // mirrored on this job), re-verified here against the intake in this transaction.
    // Only the clock moves: caps, attempts, request limits, provider terms, rights and
    // the run-open check below are unchanged. Atlas grants keep their own clock.
    const executionWindowUntil = !atlas && !spaitial && record.website_scene_sponsorship_execution_window
      ? sponsorshipExecutionWindowUntil(record.website_scene_sponsorship, record,
        await sponsorshipWindowIntake(transaction, record)) : undefined;
    // This fresh Atlas-only grant does not renew the expired native/Marble
    // sponsorship or reopen any other preparation work.
    const spaitialExpiresAt = Date.now() / 1000 + SPAITIAL_RESERVATION_WINDOW_SECONDS;
    const authority = spaitial ? { task_context_digest: atlasContext!.context_digest,
      authority_digest: digest({ lane: "website_spaitial_simulation.v1", request_id: requestId, capture_id: captureId,
        task_context_digest: atlasContext!.context_digest }), expires_at_epoch: spaitialExpiresAt }
      : atlas ? { task_context_digest: atlasContext!.context_digest,
      authority_digest: atlas.authorization_digest, expires_at_epoch: atlas.expires_at_epoch } : websiteSceneSponsorship({ requestId, record, purpose: retainedWebsiteScenePurpose(record),
      brief: brief.data() as SiteTaskBriefRecord, inventory: inventory.exists ? inventory.data() as TaskItemInventoryRecord : null,
      captureId, captureBinding, now: Date.now() / 1000, siteIdentity: await taskContextSiteIdentity(record),
      ...(executionWindowUntil === undefined ? {} : { executionWindowUntil }) });
    if (command.task_context_digest !== authority.task_context_digest)
      throw new Error("website_scene_sponsorship_binding_invalid");
    if (!atlas && !spaitial && sceneProviderTerms()[command.provider]?.digest !== (authority as Record<string, any>).consent.provider_terms_reference)
      throw new Error("provider_terms_not_configured_or_changed");
    // Atlas auxiliary work shares the Atlas source cap, but never inherits Atlas's
    // provider disclosure. An automatic preview grant carries its own consent for
    // Meta segmentation and Google independent review, pinned to their terms when
    // it was made; every other grant keeps the native sponsorship/terms check.
    let auxiliaryTerms: string | undefined;
    let auxiliaryConsentDigest: string | undefined;
    let auxiliaryExpiresAt = Infinity;
    const automaticAuxiliary = atlas && "grant_basis" in atlas && atlas.grant_basis === "automatic_consented_preview"
      ? atlas.auxiliary?.[command.provider as AtlasAuxiliaryProvider] : undefined;
    if (automaticAuxiliary) {
      auxiliaryTerms = sceneProviderTerms()[command.provider]?.digest;
      if (!auxiliaryTerms || auxiliaryTerms !== automaticAuxiliary.provider_terms_reference)
        throw new Error("provider_terms_not_configured_or_changed");
      auxiliaryConsentDigest = atlas!.authorization_digest;
    } else if (atlas && ["meta", "google"].includes(command.provider)) {
      if (!record.website_scene_sponsorship) throw noGrantRefusal(record, requestId);
      const auxiliary = websiteSceneSponsorship({ requestId, record, purpose: retainedWebsiteScenePurpose(record),
        brief: brief.data() as SiteTaskBriefRecord, inventory: inventory.exists ? inventory.data() as TaskItemInventoryRecord : null,
        captureId, captureBinding, now: Date.now() / 1000, siteIdentity: await taskContextSiteIdentity(record) });
      auxiliaryConsentDigest = auxiliary.authority_digest;
      auxiliaryExpiresAt = auxiliary.expires_at_epoch;
      if (auxiliary.task_context_digest !== authority.task_context_digest)
        throw new Error("website_scene_sponsorship_binding_invalid");
      auxiliaryTerms = sceneProviderTerms()[command.provider]?.digest;
      if (!auxiliaryTerms || auxiliaryTerms !== auxiliary.consent.provider_terms_reference)
        throw new Error("provider_terms_not_configured_or_changed");
    }
    const reservations: Record<string, any> = record.website_preparation_reservations || {};
    const key = command.allocation_binding_digest.slice(7);
    if (reservations[key]) {
      if (reservations[key].command_digest !== digest(command)) throw new Error("idempotency_conflict");
      // Only the first transaction may dispatch. A retry on another worker
      // cannot spend again just because it lacks the first worker's files.
      return { ...reservations[key].admission, status: "already_reserved" };
    }
    // The native ledger's request count is a runaway bound on how many calls a job makes, never a dollar one.
    const previous = Object.values(reservations).filter(row => !atlas && !spaitial && !row.admission.atlas_authorization_digest
      && row.admission.provider !== "world_labs_atlas" && row.admission.provider !== "spaitial");
    const rootAuthority = record.website_scene_sponsorship;
    if (!atlas && !spaitial && previous.reduce((sum, row) => sum + row.admission.request_count, 0) + command.request_count
        > preparationRequestLimit(record, rootAuthority))
      throw new Error("website_scene_preparation_budget_exhausted");
    // Owner decision 2026-11-19, one cap (then $40, now $75): what the job already spent or holds on every ledger (every
    // provider, every retry), plus this call's quote, must fit under the job's cap. It is the only dollar check.
    // A further object's reservation also counts what the scored object still needs (`held_ahead_usd`): checked
    // here, never held, so the row below counts only its own quote.
    const job = await checkWebsiteJobCeiling({ record,
      reader: transactionJobLedgerReader(store, transaction, requestId),
      additionalCostUsd: command.maximum_cost_usd + (command.held_ahead_usd ?? 0) });
    // A record whose figure cannot be read is counted as unbounded (so nothing more is admitted) and reported
    // once per job, whatever this admission decides (so a refusal records it too).
    const recordUnreadable = await websiteJobSpendUnreadableAlert(store, transaction, requestId, job.spend,
      { stage: "preparation_reservation", reservation_key: key });
    if (job.exceeded) { recordUnreadable(); return SPEND_CAP_REACHED; }
    const admission = { ...command, schema_version: "paid_lane_admission.v1", status: "admitted",
      blockers: [], external_disclosure_allowed: true, sponsorship_digest: authority.authority_digest,
      ...(atlas ? { atlas_authorization_digest: atlas.authorization_digest,
        provider_terms_reference: auxiliaryTerms ?? (command.provider === "openai" ? atlas.planner!.provider_terms_reference : atlas.provider_terms_reference),
        provider_retention: auxiliaryTerms ? "accepted_auxiliary_provider_terms" : atlas.provider_retention,
        ...(auxiliaryConsentDigest ? { auxiliary_consent_digest: auxiliaryConsentDigest } : {}),
        provider_training_authorized: command.provider === "openai" || Boolean(auxiliaryTerms) ? false : atlas.provider_training_authorized } : {}),
      // The native grant's window (its own expiry unless a verified intent window
      // extends it, never past expiry + 7 days), inside every other bound.
      expires_at_epoch: Math.min(sponsorshipValidUntil(authority, executionWindowUntil),
        atlas?.expires_at_epoch ?? Infinity, auxiliaryExpiresAt) };
    transaction.update(ref, { website_preparation_reservations: { ...reservations,
      [key]: { command_digest: digest(command), admission,
        observation_binding: preparationObservationBinding(requestId, captureId, command) } } });
    recordUnreadable();
    return admission;
  }));
  // Thrown once the transaction committed, so the unreadable-record alert above is kept.
  if (result === SPEND_CAP_REACHED) throw new Error(WEBSITE_JOB_SPEND_CAP_REACHED);
  return result;
}

/** Planning configuration, never dispatch authority. create:false is strictly
 * non-authorizing; existing callers may still create the first automatic grant. */
export async function loadWebsiteAtlasConfiguration(requestId: string, captureId: string,
  input: { task_context_digest: string; source_video_digest: string; create?: false }) {
  if (!db) throw new Error("website_capture_rights_store_unavailable");
  const binding = await resolveWebsiteCaptureBinding(requestId, `site-${requestId}`, captureId);
  const store = db;
  return storeTimeout(store.runTransaction(async transaction => {
    const ref = store.collection("inboundRequests").doc(requestId);
    const [request, brief, inventory] = await Promise.all([
      transaction.get(ref),
      transaction.get(store.collection(TASK_BRIEFS_COLLECTION).doc(requestId)),
      transaction.get(store.collection("siteTaskItemInventories").doc(requestId)),
    ]);
    await assertWebsiteCaptureBindingInTransaction(transaction, requestId, binding);
    const record = request.data();
    if (!record || !brief.exists) throw new Error("task_brief_missing");
    // Simulation is switched off (owner, 2026-12-24): no new Atlas allowance. An existing one still reads, for the
    // settlement and observation of what was already reserved.
    if (!simulationOn() && input.create !== false && !record.website_atlas_grants?.[captureId]) {
      if (!projectWebsiteCaptureRights(record).derived_scene_generation_allowed) throw new Error("source_revoked");
      throw new Error(WEBSITE_JOB_SPEND_CAP_REACHED);
    }
    // The brief is there: no sponsorship and no grant policy configured is Fullshift's own setup, never the site's to
    // give (round 2, 2026-11-24), so it is said with its own code rather than as a missing description.
    if (!record.website_scene_sponsorship && !websiteAtlasGrantPolicy()) throw new Error("website_scene_grant_policy_unconfigured");
    const rights = projectWebsiteCaptureRights(record);
    if (!rights.derived_scene_generation_allowed) throw new Error("source_revoked");
    const context = projectWebsiteTaskContext(brief.data() as SiteTaskBriefRecord, rights, {
      siteIdentity: await taskContextSiteIdentity(record), inventory: inventory.exists ? inventory.data() as TaskItemInventoryRecord : null,
      purpose: retainedWebsiteScenePurpose(record), captureId, captureBinding: binding,
      preparationGrantContextDigest: preparationGrantContextDigest(record) });
    if (context.context_digest !== input.task_context_digest) throw new Error("website_scene_sponsorship_binding_invalid");
    const { grant: authority, created } = await resolveWebsiteAtlasGrant({ requestId, captureId,
      taskContextDigest: context.context_digest, sourceVideoDigest: input.source_video_digest,
      termsDigest: sceneProviderTerms().world_labs_atlas?.digest,
      plannerTermsDigest: sceneProviderTerms().openai?.digest, planning: true, now: Date.now() / 1000,
      auxiliaryTermsDigests: { meta: sceneProviderTerms().meta?.digest, google: sceneProviderTerms().google?.digest },
      record, captureRights: rights, create: input.create !== false,
      readSession: async () => (await transaction.get(store.collection("captureUploadSessions").doc(captureId))).data() });
    if (authority.accepted_by !== websiteAtlasGrantOwner(record, authority))
      throw new Error("website_atlas_source_owner_mismatch");
    const accounting = input.create === false
      ? websitePreparationAccounting(record.website_preparation_reservations ?? {}) : null;
    const inferenceAccounting = input.create === false ? await websiteCaptureInferenceAccounting({
      requestId, captureId, sourceVideoDigest: input.source_video_digest, record,
      reader: {
        document: async (collection, id) => (await transaction.get(store.collection(collection).doc(id))).data() ?? null,
        calls: async (budgetId, limit) => (await transaction.get(store.collection("captureCoverageReviews").doc(budgetId)
          .collection("calls").orderBy("__name__").limit(limit))).docs.map(row => ({ id: row.id, value: row.data() })),
      },
    }) : null;
    const usage = atlasAllowanceUsage(record.website_preparation_reservations || {});
    const policy = websiteAtlasRuntimePolicy();
    // The job's one cap across all of its ledgers (owner, 2026-11-19), the only dollar refusal.
    const jobCeiling = websiteJobCeilingSummary(websiteJobCeiling(),
      await websiteJobSpend({ record, reader: transactionJobLedgerReader(store, transaction, requestId) }));
    // First writer wins: a concurrent creation retries this transaction and then reads it.
    if (created && input.create !== false)
      transaction.update(ref, { website_atlas_grants: { ...(record.website_atlas_grants ?? {}), [captureId]: created } });
    const configuration = { schema_version: "website_atlas_configuration.v1", authority, policy,
      // What the Pipeline plans Atlas purchases within: the grant's figure as Atlas's share, never more than the
      // job has left under its cap. A planning figure; the cap alone refuses a reservation.
      reserved_or_settled_cost_usd: usage.cost,
      remaining_cost_usd: Math.min(Math.max(0, authority.maximum_cost_usd - usage.cost), jobCeiling.remaining_cost_usd),
      job_ceiling: jobCeiling, task_context_digest: context.context_digest,
      source_video_digest: input.source_video_digest, dispatch_authorized: false,
      ...(accounting ? { grant_creation_allowed: false, ...accounting, capture_inference_accounting: inferenceAccounting } : {}) };
    // Authority/policy strings are configuration-owned and not all have schema
    // maxima. Bound the entire read without omitting any reservation or hold.
    if (input.create === false && Buffer.byteLength(JSON.stringify(configuration), "utf8") > 200_000)
      throw new Error("website_atlas_accounting_response_too_large");
    return configuration;
  }));
}

/** The subject was removed from the capture before reconstruction, or is a designed object the task adds
 * to the preserved capture (the Pipeline's website_synthetic_subject). Either way the scene is the capture's own. */
const WEBSITE_SUBJECT_ORIGINS = new Set(["removed_before_reconstruction", "synthetic_design"]);

export function validateWebsiteSponsoredIntake(request: Record<string, any>, authority: Record<string, any>) {
  const preparationOnly = request.execution?.purpose === "scene_preparation";
  // A correction or a renewal is a derivative of a preparation grant's own capture.
  const revision = websitePreparationRevision(request) ?? websitePreparationRenewal(request);
  if (revision && authority.purpose !== "scene_preparation") throw new Error("website_scene_sponsorship_binding_invalid");
  const family = isTaskFamilyStrategy(request.task?.strategy);
  if (family) {
    websiteFamilySourceBinding(request.task, authority as Parameters<typeof websiteFamilySourceBinding>[1]);
    if (!preparationOnly || request.execution.policy_candidates?.length !== 0)
      throw new Error("website_scene_sponsorship_family_binding_invalid");
  }
  // A navigation intake keeps its scene as filmed: preparation only, no policies, the
  // same task, capture, owner, consent and rights binding as any other intake below,
  // and only for a brief the site confirmed (the consent is the sponsorship's own, so
  // its task_confirmed is the website's reading of the brief, never the caller's).
  const navigation = isNavigationStrategy(request.task?.strategy);
  if (navigation) {
    if (!navigationIntakeTask.safeParse(request.task).success || !preparationOnly
      || request.execution.policy_candidates?.length !== 0)
      throw new Error("website_scene_sponsorship_navigation_binding_invalid");
    if (authority.consent?.task_confirmed !== true) throw new Error("website_task_context_not_confirmed");
    // The site's brief is confirmed but the request still says otherwise: a stale request, not an
    // unconfirmed brief.
    if (request.consent?.task_confirmed !== true) throw new Error("website_scene_sponsorship_binding_invalid");
  }
  // An unconfirmed task binds only a Fullshift preparation grant's own scope.
  if (authority.purpose === "scene_preparation" && !preparationOnly
    || request.consent?.task_confirmed !== true && !(preparationOnly && authority.purpose === "scene_preparation"
      && request.consent?.task_confirmed === false)
    || preparationOnly && (request.execution.policy_candidates?.length !== 0
      || [request.task, request.execution].some(value => ["robot_binding_id", "robot_profile_id", "evaluation_run_id", "evaluation_binding_id", "evaluation_source"]
        .some(key => Object.hasOwn(value ?? {}, key)))))
    throw new Error("website_scene_sponsorship_binding_invalid");
  const test = request.task?.subject?.test_environment;
  const development = test !== undefined;
  if (development) {
    const parsed = websiteDevelopmentTestEnvironment.safeParse(test);
    let allowed: unknown;
    try { allowed = JSON.parse(process.env.BLUEPRINT_WEBSITE_DEVELOPMENT_TEST_TASK_DIGESTS || "[]"); }
    catch { throw new Error("website_scene_development_test_not_authorized"); }
    if (!parsed.success || !Array.isArray(allowed) || !allowed.includes(authority.task_context_digest)
      || test.source_task_context_digest !== authority.task_context_digest)
      throw new Error("website_scene_development_test_not_authorized");
  }
  const prefix = development ? "website-development-" : "website-splat-";

  if (websitePreparationCaptureId(request) !== authority.capture_id
    || digest(request.owner) !== digest(authority.owner)
    || digest(request.consent) !== digest(authority.consent)
    || request.source?.kind !== (development ? "mesh" : "gaussian_splat")
    || typeof request.source?.binding_id !== "string"
    || !/^sha256:[0-9a-f]{64}$/.test(request.source?.content_digest || "")
    || request.source.binding_id !== `${prefix}${request.source.content_digest.slice(7, 39)}`
    || request.task?.task_id !== `website-${authority.task_context_digest.slice(7, 27)}${development ? "-development" : ""}`
    || !family && !navigation && !WEBSITE_SUBJECT_ORIGINS.has(request.task?.subject?.geometry_origin)
    // A further object is built as the scored one is: removed before reconstruction or designed, never a test
    // environment's (that is the scored subject's alone, checked above).
    || (request.task?.additional_objects ?? []).some((row: Record<string, any>) =>
      !WEBSITE_SUBJECT_ORIGINS.has(row?.subject?.geometry_origin) || Object.hasOwn(row?.subject ?? {}, "test_environment"))
    || request.execution?.max_total_spend_usd !== authority.max_total_spend_usd
    || request.execution?.max_paid_attempts !== authority.max_paid_attempts
    || request.execution?.expires_at_epoch !== authority.expires_at_epoch
    // At most what THIS grant allows: a grant issued before the allowance names none, so only 0 passes.
    || !WEBSITE_SCENE_MAX_RETRIES.includes(request.execution?.max_retries)
    || request.execution.max_retries > (authority.scene_configuration_max_retries ?? 0)
    // Like the retry allowance: an intent names the extension only when its grant does.
    || request.execution.automatic_budget_extension !== undefined
      && (request.execution.automatic_budget_extension !== true || authority.automatic_budget_extension !== true)
    || request.execution?.claim_scope !== "development_only"
    || digest(request.execution?.allowed_providers) !== digest(authority.authoring_provider === "anthropic"
      ? ["vast", "openai", "anthropic"] : ["vast", "openai"]))
    throw new Error("website_scene_sponsorship_binding_invalid");
}

/** Sponsored Claude disclosure has its own signed terms reference. */
export function validateWebsiteSponsoredProviderTerms(
  command: { execution: { allowed_providers: string[] }; consent: { provider_terms_reference: string } },
  authority: Record<string, any>,
) {
  const terms = sceneProviderTerms();
  if (!command.execution.allowed_providers.every(provider => provider === "anthropic"
    ? authority.authoring_provider === "anthropic"
      && terms.anthropic?.digest === authority.anthropic_provider_terms_reference
    : terms[provider]?.digest === command.consent.provider_terms_reference))
    throw new Error("provider_terms_not_configured_or_changed");
}
