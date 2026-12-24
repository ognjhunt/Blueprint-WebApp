import { recordOutcome } from "../utils/measurement";
import { newWebsiteCaptureOwnerBinding } from "../utils/websiteCaptureOwner";
import { SCENE_SCREEN_GATE_ENDED_FIELD, sceneScreenGateEndedMarker } from "../utils/sceneScreenGate";
import { buildJobSharedListing } from "../utils/jobSharedListing";
import { DESCRIPTION_AUTHORITY_NO_VIDEO_V5_VERSION, isDescribedJobAuthorityVersion } from "../../client/src/lib/siteSubmissionAuthority";
import { describedJobSentenceHold } from "../utils/describedJob";
import { isSharingRecordingStatementVersion } from "../../client/src/lib/recordingRightsStatement";
import { hasCurrentRecordingConsent } from "../utils/recordingConsent";
import { hasCurrentDescriptionAuthority } from "../utils/descriptionAuthority";
import { createInboundRequestWithReceipt } from "../utils/inboundRequestCommit";
import { buildTaskLifecycleNotification, companiesCanSeeJobs, enqueueTaskLifecycleNotification } from "../utils/taskLifecycleNotifications";
import { Request, Response, Router } from "express";
import crypto from "crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import admin, { dbAdmin as db } from "../../client/src/lib/firebaseAdmin";
import { HTTP_STATUS } from "../constants/http-status";
import { sendEmail } from "../utils/email";
import { CUSTOMER_JOB_EMAIL_IDENTITY, brandedEmail, EMAIL_SIGN_OFF } from "../utils/emailLayout";
import { COMPANY } from "../../client/src/data/company";
import {
  isApprovedCaptureRegion,
  isCaptureRegion,
  type CaptureRegion,
} from "../../client/src/data/captureResidency";
import { PLACEHOLDER_TASK_SUMMARY, TASK_BRIEFS_COLLECTION, briefConfirmedAtSubmission, draftBrief,
  projectConfirmationOntoJob, saveBrief, type SiteTaskSuccessCriteria } from "../utils/siteTaskBrief";
import { deliverIntakeOpsNoticeAtIntake, initialIntakeOpsNotice } from "../utils/intakeOpsNotice";
import { logger } from "../logger";
import { trackBackgroundWork } from "../utils/gracefulShutdown";
import { isValidEmailAddress } from "../utils/validation";
import { checkEmail, EMAIL_REFUSAL_SENTENCES, type EmailRefusal } from "../../client/src/lib/emailAddress";
import { getRateLimitRedisClient, isRedisCommandReady, withRedisTimeout } from "../utils/rate-limit-redis";
import { encryptInboundRequestForStorage } from "../utils/field-encryption";
import { createSiteClaimToken } from "../utils/request-review-auth";
import { captureUploadUrlFor } from "../utils/captureUploadToken";
import { POSTER_EMAIL_KEY_FIELD, emailProvenOnAJob, posterEmailKey } from "../utils/sitePoster";
import { addressProofHolds } from "../utils/siteProof";
import {
  inferHandoffChannel,
  sendFilmLinkHandoff,
  shouldSendFilmerHandoff,
} from "../utils/filmLinkHandoff";
import { incrementInboundRequestStats } from "../utils/inboundRequestStats";
import { isLocalLaunchSmokeProfile } from "../utils/launch-readiness";
import { admitIntake, admitIntakeMessage, intakeMessageSuppression, intakeRefusal } from "../utils/betaAbuseCaps";
import { newPosterEmailCode, POSTER_EMAIL_CODES_FIELD, posterEmailCodeEntry } from "../utils/posterEmailCode";
import { inviteeDecision } from "../utils/inviteeAllowlist";
import { BRAND } from "../../client/src/data/brand";
import {
  COMMERCIAL_REQUEST_PATH_LABELS,
  COMMERCIAL_REQUEST_PATHS,
  HELP_WITH_OPTIONS,
  LEGACY_HELP_WITH_TO_LANE,
  LANE_TO_LEGACY_HELP_WITH,
  REQUESTED_LANES,
} from "../../client/src/lib/requestTaxonomy";
import { getDemandAttributionFromContext } from "../../client/src/lib/demandAttribution";
import { allowedArrivalSource } from "../../client/src/lib/arrivalSource";
import { evaluateStructuredIntake } from "../../client/src/lib/structuredIntake";
import { triageGateAnswers } from "../../client/src/lib/gateTriage";
import {
  defaultCaptureMode,
  isCaptureMode,
} from "../../client/src/data/siteTaskQualification";
import { upsertRobotTeamFromIntake } from "../utils/robotTeamRegistry";
import { clientIpHash, clientIpRateLimitKey } from "../utils/clientIp";
import { robotGateFieldsWithLegacyCoverage as robotGateFields } from "../../client/src/data/robotTeamQualification";
import { INTERNAL_TEST_INTAKE_LOCAL, type InternalTestIntake } from "../utils/internalTestJob";

/**
 * Keep only string answers, trimmed, dropping blanks.
 *
 * The gate values are enums and the triage rules already ignore any value that
 * is not one of the offered options, so a hostile or malformed payload cannot
 * manufacture a pass — an unrecognised value reads as unanswered, and an
 * unanswered gate never qualifies.
 */
/**
 * Accept only an http(s) link, and only a plausible one.
 *
 * This value is rendered into ops surfaces and email, so a `javascript:` or
 * `data:` URL here would be a stored-XSS vector dressed as a helpful video
 * link. Anything that is not a well-formed http(s) URL is dropped rather than
 * sanitised — a broken link is worth nothing and a partially cleaned one is
 * worth less.
 */
function normalizeTaskVideoUrl(input: unknown): string | null {
  if (typeof input !== "string") return null;
  const trimmed = input.trim();
  if (!trimmed || trimmed.length > 2048) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

/** The visitor was told up to five links; everything past that is capped, not silently kept secret. */
const MAX_TASK_VIDEO_URLS = 5;

/**
 * Normalize every footage link the operator pasted, not only the first.
 *
 * Each link goes through the same http(s) check as `taskVideoUrl`; malformed
 * rows are dropped rather than trusted. The first valid link also fills
 * `taskVideoUrl` at the record build, so every existing consumer sees the
 * same primary link it always has.
 */
function normalizeTaskVideoUrls(input: unknown): string[] {
  if (!Array.isArray(input)) return [];
  return input
    .map((item) => normalizeTaskVideoUrl(item))
    .filter((item): item is string => item !== null)
    .slice(0, MAX_TASK_VIDEO_URLS);
}

/**
 * Turn the client's report of an attested statement into the stored record.
 * For recording rights the site attests the sentence quoted where it starts
 * with footage (`client/src/lib/recordingRightsStatement.ts`); there is no
 * separate box on the start form.
 *
 * - `{granted: true}`  → the attestation fact, with the sentence version and
 *   the moment it was made. This is what a takedown request later proves
 *   its basis against. Whether the version can grant anything is checked by
 *   the caller (`hasCurrentRecordingConsent` accepts a closed set).
 * - absent / null      → `null`: the client predated the field. Stored as
 *   "never asked", which must stay distinguishable from a grant.
 * - anything else      → `"refused"`: the caller rejects the submission, so
 *   a withheld grant can never be laundered into consent by a retry.
 */
function buildConsentAttestation(
  input: InboundRequestPayload["consentAttestation"],
): ConsentAttestationRecord | null | "refused" {
  if (input === null || input === undefined) return null;
  if (typeof input !== "object") return "refused";
  if (input.granted !== true) return "refused";
  const version =
    typeof input.statementVersion === "string" && input.statementVersion.trim()
      ? input.statementVersion.trim().slice(0, 80)
      : null;
  return {
    granted: true,
    statement_version: version,
    recorded_at_iso: new Date().toISOString(),
  };
}

/**
 * Keep only the provenance markers we understand, and only the honest one.
 *
 * Anything that is not literally `inferred` becomes `operator_stated`, so a
 * malformed or hostile value fails toward the reading that holds a dispatch
 * rather than the one that starts it.
 */
function normalizeGateAnswerSources(input: unknown): GateAnswerSources {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return {};
  }
  const out: Record<string, GateAnswerSource> = {};
  for (const [key, value] of Object.entries(input as Record<string, unknown>)) {
    if (value !== "inferred") continue;
    out[key.slice(0, 60)] = "inferred";
  }
  return out;
}

/**
 * The success criteria a site typed with its task, if any. Its own words only:
 * a blank form is "not said", never "unknown", and nothing is filled in for it.
 */
function normalizeSuccessCriteria(input: unknown): SiteTaskSuccessCriteria | null {
  if (!input || typeof input !== "object" || Array.isArray(input)) return null;
  const value = input as Record<string, unknown>;
  const successDefinition = typeof value.successDefinition === "string"
    ? value.successDefinition.trim().slice(0, 1000) || null : null;
  const number = (raw: unknown, valid: (n: number) => boolean) =>
    typeof raw === "number" && Number.isFinite(raw) && valid(raw) ? raw : null;
  const successRate = number(value.successRate, (n) => n >= 0 && n <= 100);
  const cycleTimeSeconds = number(value.cycleTimeSeconds, (n) => n > 0 && n <= 86400);
  if (!successDefinition && successRate === null && cycleTimeSeconds === null) return null;
  return { successDefinition, successRate, cycleTimeSeconds, unknown: false };
}

/** Fold confirmed terms into the workspace task a create is writing, keeping its other fields, as a merge write would. */
function mergeWorkspaceTask(existing: Record<string, unknown> | undefined, confirmed: Record<string, unknown>) {
  const terms = (value: unknown) => (value && typeof value === "object" ? value as Record<string, unknown> : undefined);
  const mergedTerms = terms(confirmed.terms) ? { ...terms(existing?.terms), ...terms(confirmed.terms) } : terms(existing?.terms);
  return { ...existing, ...confirmed, ...(mergedTerms ? { terms: mergedTerms } : {}) };
}

/**
 * A site's words without control characters: NUL, BEL, escape and the rest are taken out, a newline and a tab are kept
 * (a carriage return becomes a newline). Applied to the sentence and the answers at intake, before anything is stored
 * (stress test I-14, owner-approved 2026-11-30: NUL and BEL reached the company's job page).
 */
export function withoutControlCharacters(text: string): string {
  return text.replace(/\r\n?/g, "\n").replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F]/g, "");
}

/** The site's free text in the payload, without control characters (`withoutControlCharacters`). */
function withPlainSiteText<T extends InboundRequestPayload>(payload: T): T {
  const fields = ["taskStatement", "taskDescription", "whatGoesWrong", "siteName", "siteLocation", "company", "firstName", "lastName",
    "roleTitle"] as const;
  const out = { ...payload } as unknown as Record<string, unknown>;
  for (const field of fields) if (typeof payload[field] === "string") out[field] = withoutControlCharacters(payload[field] as string);
  const success = payload.successCriteria;
  if (success && typeof success === "object" && typeof success.successDefinition === "string")
    out.successCriteria = { ...success, successDefinition: withoutControlCharacters(success.successDefinition) };
  return out as T;
}

function normalizeGateAnswers(input: unknown): Record<string, string> {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return {};
  }
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(input as Record<string, unknown>)) {
    if (typeof value !== "string") continue;
    const trimmed = withoutControlCharacters(value).trim();
    if (!trimmed || trimmed.length > 120) continue;
    out[key.slice(0, 60)] = trimmed;
  }
  return out;
}
import { START_FORM_VERSIONS_BEFORE_SENT, buildLegalAcceptanceRecord, shownVersionsCount } from "../../client/src/lib/legalAcceptance";
import type {
  GateAnswerSource,
  GateAnswerSources,
} from "../../client/src/lib/gateProvenance";
import type {
  InboundRequestPayload,
  InboundRequest,
  RequestPriority,
  RequestStatus,
  BudgetBucket,
  ConsentAttestationRecord,
  HelpWithOption,
  CommercialRequestPath,
  ProofPathPreference,
  RequestedLane,
  BuyerType,
  RequestQueueKey,
  GrowthWedgeKey,
  SubmitInboundRequestResponse,
  StructuredIntakeSummary,
  PlaceLocationMetadata,
  DisplayAdvisoryScanHint,
  DisplayCaptureMetadata,
  RealSiteRobotEvalFitInput,
  PilotOpportunityInput,
  PilotOpportunityVisibility,
} from "../types/inbound-request";
import { TASK_CONTEXT_AS_WRITTEN_FIELD, TASK_CONTEXT_IDENTITY_FIELD } from "../utils/websiteTaskContext";
import { SIMULATION_ON_REQUEST_FIELD } from "../../client/src/lib/simulationRequest";
import { typedPlaceMetadata, withTypedUsState } from "../utils/typedPlaceState";
import { JOB_DESCRIPTION_MAX_LENGTH, JOB_DESCRIPTION_TOO_LONG, jobDescriptionWords } from "../../client/src/lib/jobDescriptionLimit";
import { COMPANY_NAME_MAX_LENGTH, COMPANY_NAME_TOO_LONG, SITE_PLACE_MAX_LENGTH, SITE_PLACE_REQUIRED, SITE_PLACE_TOO_LONG } from "../../client/src/lib/intakeFieldLimits";
import { ROBOT_PREFERENCE_FIELD, parseRobotPreference } from "../../client/src/lib/robotPreference";
import { jobDatesFields, parseJobDates } from "../utils/jobDates";
import { JOB_NUMBERS_FIELD, jobNumberBands, parseJobNumbers } from "../utils/jobNumbers";
import { JOB_FACTS_FIELD } from "../utils/jobFacts";
import { JOB_WINDOW_SWEEP_DUE_FIELD, listingSweepDueFields } from "../utils/dueSweep";
import { dailyCapSubjectKey } from "../utils/dailyCapSubjectKey";

const router = Router();

/**
 * A site's link to its own submission, or null.
 *
 * Null for robot teams, who have nothing to capture. Never throws: a link is
 * worth handing over and never worth failing a submission for, so a site whose
 * link could not be minted still gets a confirmed submission and hears from us
 * the way it always did.
 */
/**
 * The link, which is the invitation to collect.
 *
 * Legacy recording invitations stay region-checked. An explicitly authorized
 * description can also return to its brief; upload authorization still enforces
 * the region and recording grant independently.
 * Region-checked here as well as in `decideCaptureDispatch`, because this is
 * the synchronous path: the form gets its answer from this call, long before a
 * workflow reads the request. Handing out a link the upload authorization will
 * then refuse would be its own small dishonesty — the site films, and only then
 * finds out.
 *
 * Both callers read `isApprovedCaptureRegion`, so there is one rule rather than
 * two that can drift.
 */
function siteCaptureUrl(
  buyerType: string,
  requestId: string,
  captureRegion: CaptureRegion | null,
  descriptionAuthorized = false,
  /** Only for the link written into an email to the poster's address: opening it proves that address (`sitePoster.ts`). */
  via?: "email",
): string | null {
  if (buyerType !== "site_operator") return null;
  if (!isApprovedCaptureRegion(captureRegion) && !descriptionAuthorized) return null;
  try {
    return via ? captureUploadUrlFor(requestId, "owner", { via }) : captureUploadUrlFor(requestId);
  } catch {
    return null;
  }
}

function intakeRetryTokenHash(value: unknown): string | null {
  if (typeof value !== "string" || !/^[A-Za-z0-9_-]{32,128}$/.test(value)) return null;
  return crypto.createHash("sha256").update(value).digest("hex");
}

/** The intake's text fields: each, when sent at all, must be text (I-9). */
export const INTAKE_TEXT_FIELDS = ["retryToken", "firstName", "lastName", "company", "roleTitle", "email", "buyerType", "budgetBucket",
  "commercialRequestPath", "siteName", "siteLocation", "taskStatement", "captureMode", "captureRegion", "filmerContact", "taskDescription",
  "whatGoesWrong", "taskVideoUrl", "targetSiteType", "proofPathPreference", "existingStackReviewWorkflow", "humanGateTopics",
  "workflowContext", "operatingConstraints", "privacySecurityConstraints", "knownBlockers", "targetRobotTeam", "captureRights",
  "derivedScenePermission", "datasetLicensingPermission", "payoutEligibility", "details", "termsVersion", "privacyVersion"] as const;

/** A link of a real one's shape whose signature is random bytes: it opens nothing (the bot trap's answer, I-7). */
function decoyLink(link: string): string {
  const at = link.lastIndexOf(".");
  return at < 0 ? link : `${link.slice(0, at + 1)}${crypto.randomBytes(32).toString("base64url")}`;
}

/** Issued automatically after intake, never contingent on qualification or staff review. */
function siteClaimUrl(buyerType: string, requestId: string, owned = false): string | null {
  return buyerType === "site_operator" && !owned ? `/claim/${createSiteClaimToken(requestId)}` : null;
}

function mayRecoverSubmission(
  existing: InboundRequest,
  requestedOwner: string | undefined,
  retryToken: unknown,
): boolean {
  const storedOwner = (existing as unknown as Record<string, unknown>).account_owner_uid;
  if (storedOwner || requestedOwner) return Boolean(requestedOwner && storedOwner === requestedOwner);
  const suppliedHash = intakeRetryTokenHash(retryToken);
  const storedHash = existing.intake_retry_token_hash;
  if (!suppliedHash || typeof storedHash !== "string" || !/^[a-f0-9]{64}$/.test(storedHash)) return false;
  return crypto.timingSafeEqual(Buffer.from(suppliedHash, "hex"), Buffer.from(storedHash, "hex"));
}

function recoveredSubmission(existing: InboundRequest): SubmitInboundRequestResponse {
  return {
    ok: true,
    requestId: existing.requestId,
    siteSubmissionId: existing.site_submission_id || existing.requestId,
    status: existing.status,
    claimUrl: siteClaimUrl(existing.request?.buyerType || "", existing.requestId, Boolean((existing as unknown as Record<string, unknown>).account_owner_uid)),
    // A retry reads the saved decision. Changed answers must never lift a
    // region hold or convert another buyer type into a capture invitation.
    captureUrl: siteCaptureUrl(existing.request?.buyerType || "", existing.requestId, existing.request?.capture_region ?? null,
      hasCurrentDescriptionAuthority(existing.request?.description_authority)),
  };
}

async function repairTaskReceivedNotification(existing: InboundRequest): Promise<void> {
  // An authorized retry also recovers an interrupted first-email enqueue.
  // Eligibility comes from the saved intake, never the retry's changed answers.
  // A first email withheld by the daily message caps stays withheld: a retry
  // must not become the way around them.
  if ((existing as unknown as Record<string, unknown>).intake_message_suppression) return;
  if (!siteCaptureUrl(
    existing.request?.buyerType || "",
    existing.requestId,
    existing.request?.capture_region ?? null,
    hasCurrentDescriptionAuthority(existing.request?.description_authority),
  )) return;

  try {
    // The existing outbox create precondition deduplicates concurrent retries
    // and preserves pending, sent and exhausted intents without resetting them.
    await enqueueTaskLifecycleNotification({ requestId: existing.requestId, milestone: "task_received" });
  } catch (error) {
    logger.warn({ error, requestId: existing.requestId }, "Could not repair the task-received email intent");
  }
}

/** A job's request id: one plain path segment (the job id rule of `videoAsks.ts` and `simulationRequest.ts`), never a path. */
export const REQUEST_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,119}$/;

const RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000; // 15 minutes
const RATE_LIMIT_MAX_IP = 10; // Max 10 submissions per IP per window
// Per sender address, never per domain. A domain key throttled everyone on
// gmail.com (and every colleague at one company) after three submissions in
// fifteen minutes, which is exactly the burst an outreach send produces.
const RATE_LIMIT_MAX_EMAIL = 3; // Max 3 submissions per email address per window
// v2: each window holds the request ids it counted (a hash, not a counter), so a copy of one request counts once (B-6).
const RATE_LIMIT_PREFIX = "rl:inbound:v2:";
const LOCAL_RATE_LIMIT_MAX_ENTRIES = 10_000;

const localRateLimitStore = new Map<string, { count: number; members: Map<string, number>; resetAt: number }>();

const rateLimitRedisClient = getRateLimitRedisClient();

/** The request's place in this window: a request id already counted keeps its place, a new one takes the next. */
const RATE_LIMIT_SCRIPT = `
local position = redis.call("HGET", KEYS[1], ARGV[2])
if not position then
  position = redis.call("HINCRBY", KEYS[1], "__count", 1)
  redis.call("HSET", KEYS[1], ARGV[2], position)
  if tonumber(position) == 1 then
    redis.call("PEXPIRE", KEYS[1], ARGV[1])
  end
end
return tonumber(position)
`;

// Valid budget buckets
const VALID_BUDGET_BUCKETS: BudgetBucket[] = [
  "<$50K",
  "$50K-$300K",
  "$300K-$1M",
  ">$1M",
  "Undecided/Unsure",
];

// Valid helpWith options
const VALID_HELP_WITH: HelpWithOption[] = [...HELP_WITH_OPTIONS];

const VALID_REQUESTED_LANES: RequestedLane[] = [...REQUESTED_LANES];
const VALID_COMMERCIAL_REQUEST_PATHS: CommercialRequestPath[] = [
  ...COMMERCIAL_REQUEST_PATHS,
];
const VALID_PROOF_PATH_PREFERENCES: ProofPathPreference[] = [
  "exact_site_required",
  "adjacent_site_acceptable",
  "need_guidance",
];
const VALID_PILOT_OPPORTUNITY_VISIBILITIES: PilotOpportunityVisibility[] = [
  "private",
  "anonymized",
  "approved_robot_teams",
];
const VALID_DISPLAY_ADVISORY_HINTS: DisplayAdvisoryScanHint[] = [
  "slow_down",
  "hold_steady",
  "turn_left",
  "turn_right",
  "capture_doorway",
  "scan_corners",
  "finish_when_complete",
];
const DISPLAY_CAPTURE_PRIVACY_REMINDER =
  "Capture only approved areas. Avoid private, restricted, or sensitive content.";

const DEV_INBOUND_REQUEST_LOG = path.join(
  os.tmpdir(),
  "blueprint-dev-inbound-requests.jsonl"
);

/** Used only where no server secret is set: codes then differ between processes, and still cannot be reversed. */
const PROCESS_CODE_KEY = crypto.randomBytes(32);

/** The one-way code a network or an email address is rate-limited and logged by. Never throws: a job can still be posted. */
function addressCode(kind: "intake-ip" | "intake-email", value: string): string {
  try {
    return dailyCapSubjectKey(kind, value);
  } catch {
    return crypto.createHmac("sha256", PROCESS_CODE_KEY).update(`${kind}\u0000${value}`).digest("hex").slice(0, 40);
  }
}

/**
 * A short code for a request id, so copies of one request count once. Not for an address or an email (`addressCode`): a
 * plain hash of those can be matched by trying them all.
 */
function memberCode(requestId: string): string {
  return crypto.createHash("sha256").update(requestId).digest("hex").slice(0, 16);
}

/**
 * Check rate limit for a given key. `member` is the request id (hashed): identical copies of one request sent at the
 * same moment, which all miss the existing-job read above, count once and share one answer (stress test B-6,
 * owner-approved 2026-11-30); a request refused once stays refused in that window.
 */
async function checkRateLimit(
  key: string,
  maxCount: number,
  member: string,
): Promise<{ allowed: boolean; remaining: number }> {
  const pruneLocalRateLimitStore = (now: number) => {
    for (const [storeKey, record] of localRateLimitStore.entries()) {
      if (record.resetAt <= now) {
        localRateLimitStore.delete(storeKey);
      }
    }

    if (localRateLimitStore.size <= LOCAL_RATE_LIMIT_MAX_ENTRIES) {
      return;
    }

    const entriesToDelete = localRateLimitStore.size - LOCAL_RATE_LIMIT_MAX_ENTRIES;
    let deleted = 0;

    for (const storeKey of localRateLimitStore.keys()) {
      localRateLimitStore.delete(storeKey);
      deleted += 1;

      if (deleted >= entriesToDelete) {
        break;
      }
    }
  };

  const checkLocalRateLimit = () => {
    const now = Date.now();
    pruneLocalRateLimitStore(now);
    const record = localRateLimitStore.get(key);

    if (!record || record.resetAt <= now) {
      localRateLimitStore.set(key, { count: 1, members: new Map([[member, 1]]), resetAt: now + RATE_LIMIT_WINDOW_MS });
      return { allowed: true, remaining: maxCount - 1 };
    }

    let position = record.members.get(member);
    if (position === undefined) {
      record.count += 1;
      position = record.count;
      record.members.set(member, position);
    }
    const remaining = Math.max(maxCount - record.count, 0);
    return { allowed: position <= maxCount, remaining };
  };

  if (!rateLimitRedisClient || !isRedisCommandReady(rateLimitRedisClient)) {
    if (process.env.NODE_ENV === "production") {
      logger.warn("Redis rate limit client unavailable; using local inbound rate limit fallback");
    }
    return checkLocalRateLimit();
  }

  try {
    const count = await withRedisTimeout(rateLimitRedisClient.eval(RATE_LIMIT_SCRIPT, {
      keys: [key],
      arguments: [RATE_LIMIT_WINDOW_MS.toString(), member],
    }));
    const position = typeof count === "number" ? count : Number(count);
    const remaining = Math.max(maxCount - position, 0);
    return { allowed: position <= maxCount, remaining };
  } catch (error) {
    logger.warn({ error }, "Redis rate limit check failed; using local inbound rate limit fallback");
    return checkLocalRateLimit();
  }
}

/**
 * Compute priority based on budget and product interests
 */
function computePriority(
  budgetBucket: BudgetBucket,
  requestedLanes: RequestedLane[]
): RequestPriority {
  // High priority for large budgets
  if (budgetBucket === ">$1M" || budgetBucket === "$300K-$1M") {
    return "high";
  }

  // High priority for high-touch deployment discovery work
  if (
    requestedLanes.includes("managed_tuning") ||
    requestedLanes.includes("deeper_evaluation") ||
    requestedLanes.includes("data_licensing")
  ) {
    return "high";
  }

  if (requestedLanes.includes("preview_simulation")) {
    return "normal";
  }

  // Normal priority for medium budgets
  if (budgetBucket === "$50K-$300K") {
    return "normal";
  }

  if (requestedLanes.includes("qualification")) {
    return "normal";
  }

  // Low priority for small/undecided budgets
  return "low";
}

/**
 * Compute initial owner based on product interests
 */
function computeOwner(
  requestedLanes: RequestedLane[]
): { uid: string | null; email: string | null } {
  if (
    requestedLanes.includes("deeper_evaluation") ||
    requestedLanes.includes("managed_tuning") ||
    requestedLanes.includes("data_licensing")
  ) {
    return {
      uid: null,
      email: process.env.SOLUTIONS_OWNER_EMAIL || "ops@tryblueprint.io",
    };
  }

  return {
    uid: null,
    email: process.env.INTAKE_OWNER_EMAIL || "ops@tryblueprint.io",
  };
}

function normalizeRequestedLanes(
  requestedLanes?: RequestedLane[],
  helpWith?: HelpWithOption[]
): RequestedLane[] {
  const normalized = new Set<RequestedLane>();

  requestedLanes?.forEach((lane) => {
    if (VALID_REQUESTED_LANES.includes(lane)) {
      normalized.add(lane);
    }
  });

  helpWith?.forEach((entry) => {
    const mappedLane = LEGACY_HELP_WITH_TO_LANE[entry];
    if (mappedLane) {
      normalized.add(mappedLane as RequestedLane);
    }
  });

  if (normalized.size === 0) {
    normalized.add("qualification");
  }

  return [...normalized];
}

function normalizeLegacyHelpWith(
  requestedLanes: RequestedLane[],
  helpWith?: HelpWithOption[]
): HelpWithOption[] {
  const normalized = new Set<HelpWithOption>();

  helpWith?.forEach((entry) => {
    if (VALID_HELP_WITH.includes(entry)) {
      normalized.add(entry);
    }
  });

  requestedLanes.forEach((lane) => {
    normalized.add(LANE_TO_LEGACY_HELP_WITH[lane] as HelpWithOption);
  });

  return [...normalized];
}

function normalizeBuyerType(value?: BuyerType): BuyerType {
  return value === "robot_team" ? "robot_team" : "site_operator";
}

function normalizeCommercialRequestPath(params: {
  value?: CommercialRequestPath;
  buyerType: BuyerType;
  requestedLanes: RequestedLane[];
  sourcePageUrl?: string | null;
}): CommercialRequestPath {
  if (
    params.value &&
    VALID_COMMERCIAL_REQUEST_PATHS.includes(params.value)
  ) {
    return params.buyerType === "site_operator" ? "site_claim" : params.value;
  }

  if (params.buyerType === "site_operator") {
    return "site_claim";
  }

  const sourcePageUrl = String(params.sourcePageUrl || "").toLowerCase();
  if (
    sourcePageUrl.includes("path=hosted-review") ||
    sourcePageUrl.includes("path=hosted-evaluation") ||
    sourcePageUrl.includes("interest=hosted-evaluation") ||
    sourcePageUrl.includes("interest=hosted-session")
  ) {
    return "hosted_evaluation";
  }

  if (
    sourcePageUrl.includes("path=new-capture") ||
    sourcePageUrl.includes("path=request-capture") ||
    sourcePageUrl.includes("path=capture-access") ||
    sourcePageUrl.includes("interest=capture-access")
  ) {
    return "capture_access";
  }

  if (
    sourcePageUrl.includes("path=data-package") ||
    sourcePageUrl.includes("path=post-training-data-package") ||
    sourcePageUrl.includes("path=policy-improvement-run") ||
    sourcePageUrl.includes("path=policy-lift") ||
    sourcePageUrl.includes("interest=post-training-data-package") ||
    sourcePageUrl.includes("interest=data-package") ||
    sourcePageUrl.includes("interest=data-licensing") ||
    sourcePageUrl.includes("interest=policy-improvement-run") ||
    sourcePageUrl.includes("interest=policy-lift") ||
    sourcePageUrl.includes("interest=world-model") ||
    sourcePageUrl.includes("path=world-model") ||
    sourcePageUrl.includes("commercialrequestpath=world_model")
  ) {
    return "world_model";
  }

  if (params.requestedLanes.includes("data_licensing")) {
    return "world_model";
  }

  return "hosted_evaluation";
}

function normalizeProofPathPreference(
  value?: ProofPathPreference
): ProofPathPreference | null {
  if (!value) {
    return null;
  }

  return VALID_PROOF_PATH_PREFERENCES.includes(value) ? value : null;
}

function normalizeOptionalString(value: unknown): string | null {
  if (typeof value !== "string") {
    return null;
  }

  const normalized = value.trim();
  return normalized ? normalized : null;
}

function normalizePilotOpportunity(
  value: PilotOpportunityInput | null | undefined,
  buyerType: BuyerType,
): PilotOpportunityInput | null {
  if (buyerType !== "site_operator" || !value?.requested) {
    return null;
  }

  const visibility = VALID_PILOT_OPPORTUNITY_VISIBILITIES.includes(value.visibility)
    ? value.visibility
    : "private";
  const approvedRobotTeamEmails = Array.from(
    new Set(
      (value.approvedRobotTeamEmails || [])
        .map((email) => String(email || "").trim().toLowerCase())
        .filter(Boolean),
    ),
  ).slice(0, 25);

  return {
    requested: true,
    visibility,
    approvedRobotTeamEmails,
    anonymizedSummary: normalizeOptionalString(value.anonymizedSummary),
    benchmarkProfile: normalizeOptionalString(value.benchmarkProfile),
    objectProfile: normalizeOptionalString(value.objectProfile),
    operationalProfile: normalizeOptionalString(value.operationalProfile),
    integrationEnvironment: normalizeOptionalString(value.integrationEnvironment),
    rolloutReadiness: normalizeOptionalString(value.rolloutReadiness),
    dataUsePermissions: {
      evaluateExistingPolicy: "granted",
      siteSpecificAdaptation: ["not_granted", "negotiable", "granted"].includes(
        value.dataUsePermissions?.siteSpecificAdaptation,
      )
        ? value.dataUsePermissions.siteSpecificAdaptation
        : "not_granted",
      retainImprovements: ["not_granted", "negotiable", "granted"].includes(
        value.dataUsePermissions?.retainImprovements,
      )
        ? value.dataUsePermissions.retainImprovements
        : "not_granted",
      generalModelTraining: ["not_granted", "negotiable", "granted"].includes(
        value.dataUsePermissions?.generalModelTraining,
      )
        ? value.dataUsePermissions.generalModelTraining
        : "not_granted",
    },
  };
}

function normalizeOptionalNumber(value: unknown): number | null {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return null;
  }

  return value;
}

function normalizePlaceLocationMetadata(
  value?: PlaceLocationMetadata | null
): PlaceLocationMetadata | null {
  if (!value || typeof value !== "object") {
    return null;
  }

  const normalized: PlaceLocationMetadata = {
    source: normalizeOptionalString(value.source) || "manual",
    placeId: normalizeOptionalString(value.placeId),
    formattedAddress: normalizeOptionalString(value.formattedAddress),
    lat: normalizeOptionalNumber(value.lat),
    lng: normalizeOptionalNumber(value.lng),
    city: normalizeOptionalString(value.city),
    state: normalizeOptionalString(value.state),
    country: normalizeOptionalString(value.country),
    postalCode: normalizeOptionalString(value.postalCode),
  };

  return [
    normalized.placeId,
    normalized.formattedAddress,
    normalized.city,
    normalized.state,
    normalized.country,
    normalized.postalCode,
    normalized.lat,
    normalized.lng,
  ].some((entry) => entry !== null && entry !== undefined && entry !== "")
    ? normalized
    : null;
}

function normalizeDisplayAdvisoryHints(value?: DisplayAdvisoryScanHint[]): DisplayAdvisoryScanHint[] {
  const rawHints = Array.isArray(value) ? value : VALID_DISPLAY_ADVISORY_HINTS;
  return Array.from(
    new Set(rawHints.filter((hint): hint is DisplayAdvisoryScanHint =>
      VALID_DISPLAY_ADVISORY_HINTS.includes(hint)
    ))
  );
}

function normalizeDisplayCaptureMetadata(params: {
  payload: InboundRequestPayload;
  siteName: string;
  siteLocation: string;
  siteLocationMetadata: PlaceLocationMetadata | null;
  taskStatement: string;
  targetSiteType: string;
}): DisplayCaptureMetadata | null {
  const raw = params.payload.displayCaptureMetadata || null;
  const targetName =
    normalizeOptionalString(raw?.targetName) ||
    params.siteName ||
    params.targetSiteType ||
    params.payload.company?.trim() ||
    null;
  const addressLabel =
    normalizeOptionalString(raw?.addressLabel) ||
    params.siteLocation ||
    params.siteLocationMetadata?.formattedAddress ||
    null;
  const captureBrief =
    normalizeOptionalString(raw?.captureBrief) ||
    params.taskStatement ||
    null;
  const metadata: DisplayCaptureMetadata = {
    targetName,
    addressLabel,
    requestId: normalizeOptionalString(raw?.requestId) || params.payload.requestId,
    captureJobId: normalizeOptionalString(raw?.captureJobId),
    captureBrief,
    privacyReminder:
      normalizeOptionalString(raw?.privacyReminder) ||
      DISPLAY_CAPTURE_PRIVACY_REMINDER,
    allowedAdvisoryHints: normalizeDisplayAdvisoryHints(raw?.allowedAdvisoryHints),
  };

  return [
    metadata.targetName,
    metadata.addressLabel,
    metadata.requestId,
    metadata.captureJobId,
    metadata.captureBrief,
  ].some((entry) => entry !== null && entry !== undefined && entry !== "")
    ? metadata
    : null;
}

function hasRealSiteRobotEvalFit(value?: RealSiteRobotEvalFitInput | null): value is RealSiteRobotEvalFitInput {
  if (!value) return false;
  return [
    value.siteCardInput?.siteType,
    value.siteCardInput?.knownGeometryAssets,
    value.siteCardInput?.visualConditions,
    value.siteCardInput?.dynamicConditions,
    value.siteCardInput?.safetyConstraints,
    value.siteCardInput?.robotRelevantMetadata,
    value.taskCardInput?.task,
    value.taskCardInput?.startState,
    value.taskCardInput?.successDefinition,
    value.taskCardInput?.failureDefinition,
    value.taskCardInput?.requiredMetrics,
    value.scenarioCardInput?.normalScenario,
    value.scenarioCardInput?.variation,
    value.scenarioCardInput?.edgeCase,
    value.scenarioCardInput?.knownRisk,
    value.evalCardInput?.robotOrPolicyTested,
    value.evalCardInput?.preferredReviewPath,
    value.evalCardInput?.resultsValidationExpectations,
    value.evalCardInput?.predictedVsActualHistory,
  ].some((entry) => normalizeOptionalString(entry));
}

function normalizeRealSiteRobotEvalFit(
  value?: RealSiteRobotEvalFitInput | null
): RealSiteRobotEvalFitInput | null {
  if (!value || typeof value !== "object") {
    return null;
  }

  const normalized: RealSiteRobotEvalFitInput = {
    siteCardInput: {
      siteType: normalizeOptionalString(value.siteCardInput?.siteType),
      knownGeometryAssets: normalizeOptionalString(value.siteCardInput?.knownGeometryAssets),
      visualConditions: normalizeOptionalString(value.siteCardInput?.visualConditions),
      dynamicConditions: normalizeOptionalString(value.siteCardInput?.dynamicConditions),
      safetyConstraints: normalizeOptionalString(value.siteCardInput?.safetyConstraints),
      robotRelevantMetadata: normalizeOptionalString(value.siteCardInput?.robotRelevantMetadata),
    },
    taskCardInput: {
      task: normalizeOptionalString(value.taskCardInput?.task),
      startState: normalizeOptionalString(value.taskCardInput?.startState),
      successDefinition: normalizeOptionalString(value.taskCardInput?.successDefinition),
      failureDefinition: normalizeOptionalString(value.taskCardInput?.failureDefinition),
      requiredMetrics: normalizeOptionalString(value.taskCardInput?.requiredMetrics),
    },
    scenarioCardInput: {
      normalScenario: normalizeOptionalString(value.scenarioCardInput?.normalScenario),
      variation: normalizeOptionalString(value.scenarioCardInput?.variation),
      edgeCase: normalizeOptionalString(value.scenarioCardInput?.edgeCase),
      knownRisk: normalizeOptionalString(value.scenarioCardInput?.knownRisk),
    },
    evalCardInput: {
      robotOrPolicyTested: normalizeOptionalString(value.evalCardInput?.robotOrPolicyTested),
      preferredReviewPath: normalizeOptionalString(value.evalCardInput?.preferredReviewPath),
      resultsValidationExpectations: normalizeOptionalString(
        value.evalCardInput?.resultsValidationExpectations
      ),
      predictedVsActualHistory: normalizeOptionalString(value.evalCardInput?.predictedVsActualHistory),
    },
  };

  return hasRealSiteRobotEvalFit(normalized) ? normalized : null;
}

function normalizeToken(value: string | null | undefined) {
  return String(value || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

function determineInboundRouting(params: {
  buyerType: BuyerType;
  requestedLanes: RequestedLane[];
  proofPathPreference: ProofPathPreference | null;
  sourcePageUrl?: string | null;
  utmCampaign?: string | null;
  utmSource?: string | null;
}) {
  const sourcePageUrl = String(params.sourcePageUrl || "");
  const normalizedCampaign = normalizeToken(params.utmCampaign);
  const normalizedSource = normalizeToken(params.utmSource);
  const exactSiteSignals = [
    params.buyerType === "robot_team",
    params.requestedLanes.includes("deeper_evaluation"),
    params.proofPathPreference === "exact_site_required"
      || sourcePageUrl.includes("/product")
      || sourcePageUrl.includes("/exact-site-hosted-review")
      || normalizedCampaign.includes("hosted_review")
      || normalizedSource === "exact_site_review",
  ];

  const isExactSiteHostedReview = exactSiteSignals.every(Boolean);
  const queueKey: RequestQueueKey = isExactSiteHostedReview
    ? "exact_site_hosted_review_queue"
    : "inbound_request_review";
  const growthWedge: GrowthWedgeKey | null = isExactSiteHostedReview
    ? "exact_site_hosted_review"
    : null;
  const queueTags = [
    params.buyerType,
    ...params.requestedLanes,
    params.proofPathPreference || null,
    isExactSiteHostedReview ? "exact_site_hosted_review" : null,
  ].filter((value): value is string => Boolean(value));

  return {
    queueKey,
    growthWedge,
    queueTags,
    queueLabel: isExactSiteHostedReview
      ? "Exact-Site Hosted Review"
      : "Inbound Request Review",
    nextAction: isExactSiteHostedReview
      ? "review exact-site hosted-review scope, proof path, and buyer handoff readiness"
      : "generate qualification recommendation",
  };
}

function toStructuredIntakeSummary(
  decision: ReturnType<typeof evaluateStructuredIntake>
): StructuredIntakeSummary {
  return {
    mode: decision.intakeMode,
    primary_cta: decision.primaryCta,
    secondary_cta: decision.secondaryCta,
    calendar_disposition: decision.calendarDisposition,
    calendar_reasons: decision.calendarReasons,
    missing_structured_fields: decision.missingStructuredFields,
    missing_structured_field_labels: decision.missingStructuredFieldLabels,
    owner_lane: decision.ownerLane,
    recommended_path: decision.recommendedPath,
    next_action: decision.nextAction,
    routing_summary: decision.routingSummary,
    calendar_summary: decision.calendarSummary,
    proof_path_summary: decision.proofPathSummary,
    proof_ready_outcome: decision.proofReadyOutcome,
    proof_path_outcome: decision.proofPathOutcome,
    proof_readiness_score: decision.proofReadinessScore,
    proof_ready_criteria: decision.proofReadyCriteria,
    missing_proof_ready_fields: decision.missingProofReadyFields,
    site_operator_claim_outcome: decision.siteOperatorClaimOutcome,
    access_boundary_outcome: decision.accessBoundaryOutcome,
    site_claim_readiness_score: decision.siteClaimReadinessScore,
    site_claim_criteria: decision.siteClaimCriteria,
    missing_site_claim_fields: decision.missingSiteClaimFields,
    pilot_opportunity_outcome: decision.pilotOpportunityOutcome,
    pilot_opportunity_gate_criteria: decision.pilotOpportunityGateCriteria,
    missing_pilot_opportunity_fields: decision.missingPilotOpportunityFields,
  };
}

function isProduction(): boolean {
  return process.env.NODE_ENV === "production";
}

function writeDevInboundRequest(payload: Record<string, unknown>) {
  fs.appendFileSync(DEV_INBOUND_REQUEST_LOG, `${JSON.stringify(payload)}\n`, "utf8");
}

/**
 * Whether we can send the job link to this address: the shared rule the start form also checks before sending
 * (`client/src/lib/emailAddress.ts`). Any well-formed address is accepted (a Gmail name of an unusual length is only a
 * hint in the browser, never a refusal); a malformed one is refused, and so is a throwaway-address domain, since each
 * job costs money to build. The reason code lets the form put the sentence under the email field.
 */
function validateEmail(email: string): { valid: true } | { valid: false; reason: EmailRefusal; error: string } {
  const checked = checkEmail(email);
  if (checked.ok) return { valid: true };
  return { valid: false, reason: checked.reason, error: EMAIL_REFUSAL_SENTENCES[checked.reason] };
}

/**
 * The confirmation a requester gets when no richer first email applies: a
 * robot team, or a site we cannot take a recording from yet. Plain words, no
 * internal terms, and only links that resolve to a real page.
 */
export function requestConfirmationText(params: { firstName: string; buyerType: string }): string {
  const greeting = params.firstName ? `Hi ${params.firstName},` : "Hi,";
  const body = params.buyerType === "site_operator"
    ? "Thanks for telling us about your site and its job. We have your request."
    : `Thanks for getting in touch. Deployment companies request access to the jobs sites send:\n${BRAND.origin}/jobs`;
  return [
    greeting,
    body,
    `How it works:\n${BRAND.origin}/how-it-works`,
    EMAIL_SIGN_OFF,
  ].join("\n\n");
}

/**
 * POST /api/inbound-request
 * Submit a new site submission for capture, evaluation, or policy-improvement scoping
 */
export async function submitInboundRequest(req: Request, res: Response) {
  const startTime = Date.now();
  const network = clientIpRateLimitKey(req);
  const ipHash = clientIpHash(req);

  try {
    let payload = req.body as InboundRequestPayload;
    // Set only by the signed internal test-job route (`internal-test-jobs.ts`), never from a request body: a Fullshift
    // test job made through this same path, with its marker, its own grant and no person, no address and no message.
    const internalTest = res.locals[INTERNAL_TEST_INTAKE_LOCAL] as InternalTestIntake | undefined;

    // 1. Check honeypot (anti-bot)
    if (payload.honeypot) {
      logger.warn("Honeypot triggered - likely bot submission");
      // Return success to not reveal detection: a real post's status and shape, its job links signed with random bytes
      // so they open nothing (stress test I-7, owner-approved 2026-11-30). Nothing is saved, counted or sent.
      const trapId = typeof payload.requestId === "string" && REQUEST_ID_PATTERN.test(payload.requestId) ? payload.requestId : crypto.randomUUID();
      const siteTrap = normalizeBuyerType(payload.buyerType) === "site_operator";
      let links: { claimUrl: string | null; captureUrl: string | null } = { claimUrl: null, captureUrl: null };
      try {
        if (siteTrap) links = { claimUrl: decoyLink(`/claim/${createSiteClaimToken(trapId)}`), captureUrl: decoyLink(captureUploadUrlFor(trapId)) };
      } catch { /* no signing secret: the links stay null, as a real post's would */ }
      return res.status(HTTP_STATUS.CREATED).json({
        ok: true,
        requestId: trapId,
        siteSubmissionId: trapId,
        status: "submitted",
        ...links,
      } satisfies SubmitInboundRequestResponse);
    }

    // 1b. A text field sent as anything but text is a malformed form (stress test I-9, owner-approved 2026-11-30): a 400
    // naming the field, before anything reads it, never a 500.
    const wrongType = INTAKE_TEXT_FIELDS.find(field => {
      const value = (payload as unknown as Record<string, unknown>)[field];
      return value !== undefined && value !== null && typeof value !== "string";
    });
    if (wrongType) {
      return res.status(400).json({ ok: false, requestId: typeof payload.requestId === "string" ? payload.requestId : "", status: "submitted",
        code: "field_invalid", field: wrongType, message: "Some details could not be read. Check the form and try again." } satisfies SubmitInboundRequestResponse);
    }
    // 1c. The site's words without control characters, before anything reads or stores them (I-14).
    payload = withPlainSiteText(payload);

    // 2. Validate required fields
    const requestedLanes = normalizeRequestedLanes(
      payload.requestedLanes,
      payload.helpWith
    );
    const legacyHelpWith = normalizeLegacyHelpWith(
      requestedLanes,
      payload.helpWith
    );
    const buyerType = normalizeBuyerType(payload.buyerType);
    // Free intake needs no customer budget. Retain legacy unknown storage
    // when omitted, without making it a submission or assessment requirement.
    const budgetBucket: BudgetBucket = payload.budgetBucket == null || (payload.budgetBucket as string) === ""
      ? "Undecided/Unsure" : payload.budgetBucket;
    // What the person typed, before the site path fills placeholders below.
    // Emails greet with this, so nobody is ever greeted as "there".
    const typedFirstName = payload.firstName?.trim() || "";
    // The camera-first site path needs a job, an email, and consent — identity
    // fields would only slow the walk to the camera, so they are optional
    // there and the email (required and validated below) stands in: its domain
    // names the company. A shallow copy
    // keeps every downstream consumer unchanged. Robot teams keep the strict
    // required set; they are a business counterpart and these fields matter.
    if (buyerType === "site_operator") {
      payload = {
        ...payload,
        firstName: payload.firstName?.trim() || "there",
        lastName: payload.lastName?.trim() || "—",
        company: payload.company?.trim() || payload.email?.split("@")[1]?.trim() || "unknown",
      };
    }
    const commercialRequestPath = normalizeCommercialRequestPath({
      value: payload.commercialRequestPath,
      buyerType,
      requestedLanes,
      sourcePageUrl: payload.context?.sourcePageUrl || null,
    });
    const siteName = payload.siteName?.trim() || "";
    const siteLocation = payload.siteLocation?.trim() || "";
    // A job in the United States with no structured state (a place typed, not picked) keeps the state its typed place
    // ends with, and nothing else from the text (`withTypedUsState`). A US address the form sent as typed, because no
    // provider could answer for it (owner, 2026-12-02), keeps only what the server reads from it (`typedPlaceMetadata`).
    const siteLocationMetadata = withTypedUsState(typedPlaceMetadata(
      normalizePlaceLocationMetadata(payload.siteLocationMetadata), siteLocation), siteLocation, payload.captureRegion);
    // A sentence with no letter in it ("...!!!???", emoji only) is no sentence, as the start form treats it (A-13).
    const taskStatement = jobDescriptionWords(payload.taskStatement);
    // Sharing is the service (2026-11-12): there is no share box. A `publicTaskListing` sent by a page opened before
    // the change is ignored; the job is shared only when its recording statement is v4 or later (below).
    const targetSiteType = payload.targetSiteType?.trim() || "";
    const displayCaptureMetadata = normalizeDisplayCaptureMetadata({
      payload,
      siteName,
      siteLocation,
      siteLocationMetadata,
      taskStatement,
      targetSiteType,
    });
    const realSiteRobotEvalFit = normalizeRealSiteRobotEvalFit(
      payload.realSiteRobotEvalFit
    );
    const proofPathPreference = normalizeProofPathPreference(
      payload.proofPathPreference
    );
    const pilotOpportunity = normalizePilotOpportunity(
      payload.pilotOpportunity,
      buyerType,
    );
    const missingFields: string[] = [];
    if (!payload.requestId) missingFields.push("requestId");
    // A site starts with a task and an email; no name or company is asked.
    if (buyerType !== "site_operator" && !payload.firstName?.trim()) missingFields.push("firstName");
    if (buyerType !== "site_operator" && !payload.lastName?.trim()) missingFields.push("lastName");
    if (!payload.company?.trim()) missingFields.push("company");
    // A test job has no person and so no address: nothing can be sent to it (`internal-test-jobs.ts`).
    if (!internalTest && !payload.email?.trim()) missingFields.push("email");
    // The video supplies the observed task. Its authorized capture setup can
    // exist before filming; creating that draft grants no recording rights.
    // Recording rights and description authority are validated below too.
    const captureWithoutDescription = buyerType === "site_operator"
      && isCaptureMode(payload.captureMode)
      && ((payload.captureMode === "self_capture" && payload.descriptionOnly !== true
        && hasCurrentRecordingConsent(buildConsentAttestation(payload.consentAttestation)))
        || (payload.descriptionOnly === true && payload.acceptedTerms === true
          && hasCurrentDescriptionAuthority(buildConsentAttestation(payload.descriptionAuthority))));
    if (!taskStatement && !captureWithoutDescription) missingFields.push("taskStatement");
    if (buyerType === "site_operator" && payload.captureMode !== "self_capture") {
      if (!siteName) missingFields.push("siteName");
      if (!siteLocation) missingFields.push("siteLocation");
    }
    if (buyerType === "robot_team") {
      if (!payload.roleTitle?.trim()) missingFields.push("roleTitle");
      if (!targetSiteType && !siteName && !siteLocation) {
        missingFields.push("targetSiteTypeOrSiteNameOrLocation");
      }
      if (!proofPathPreference) missingFields.push("proofPathPreference");
    }

    // The request id names the job's records everywhere (`inboundRequests/{id}`, its brief, its link), and the store reads
    // a slash as a path: one plain segment only, the job id rule the company routes already use, or a request could write
    // inside another job's records (stress test 2026-11-29, finding I-1). Refused before any record, counter or email.
    if (payload.requestId !== undefined && payload.requestId !== null && payload.requestId !== ""
      && !(typeof payload.requestId === "string" && REQUEST_ID_PATTERN.test(payload.requestId))) {
      return res.status(400).json({ ok: false, requestId: "", status: "submitted", code: "request_id_invalid",
        message: "Something went wrong starting this job. Reload the page and try again." } satisfies SubmitInboundRequestResponse);
    }

    // Test job ids are the internal route's own (`internal-test-jobs.ts`): no form may take one first.
    if (!internalTest && String(payload.requestId ?? "").startsWith("itest-")) {
      return res.status(400).json({ ok: false, requestId: payload.requestId, status: "submitted", code: "request_id_reserved",
        message: "Something went wrong starting this job. Reload the page and try again." } satisfies SubmitInboundRequestResponse);
    }

    if (missingFields.length > 0) {
      logger.info({ requestId: payload.requestId, missingFields }, "Inbound request missing required fields");
      return res.status(400).json({
        ok: false,
        requestId: payload.requestId || "",
        status: "submitted",
        // The site sees this text as is, so it names no field ids (they are logged above).
        message: "Some details are missing. Check the form and try again.",
      } satisfies SubmitInboundRequestResponse);
    }

    // A sentence, the place and an email post a site's job (docs/decisions/owner-decisions.md; owner, 2026-11-29): with no place it is refused with
    // the place field named and the start form's own sentence, before anything is recorded (owner, 2026-11-30; S-7). The
    // signed-in start route posts through here too. A test job has no place (`internal-test-jobs.ts`).
    if (buyerType === "site_operator" && !internalTest && !siteLocation) {
      return res.status(400).json({ ok: false, requestId: payload.requestId || "", status: "submitted", code: "site_location_required",
        field: "siteLocation", message: SITE_PLACE_REQUIRED } satisfies SubmitInboundRequestResponse);
    }

    // The one limit on a job description (`JOB_DESCRIPTION_MAX_LENGTH`): the start form says it under the box, and the
    // description editor and its routes take the same length, so a site can always correct what it sent.
    if (taskStatement.length > JOB_DESCRIPTION_MAX_LENGTH) {
      return res.status(400).json({ ok: false, requestId: payload.requestId, status: "submitted", code: "task_statement_too_long",
        message: JOB_DESCRIPTION_TOO_LONG } satisfies SubmitInboundRequestResponse);
    }
    // The place, the site's name and the company, the same way (stress test I-10, `intakeFieldLimits.ts`).
    const tooLongPlace = siteLocation.length > SITE_PLACE_MAX_LENGTH ? "siteLocation" as const
      : siteName.length > SITE_PLACE_MAX_LENGTH ? "siteName" as const : null;
    if (tooLongPlace) {
      return res.status(400).json({ ok: false, requestId: payload.requestId, status: "submitted", code: "site_location_too_long",
        field: tooLongPlace, message: SITE_PLACE_TOO_LONG } satisfies SubmitInboundRequestResponse);
    }
    if ((payload.company?.trim() ?? "").length > COMPANY_NAME_MAX_LENGTH) {
      return res.status(400).json({ ok: false, requestId: payload.requestId, status: "submitted", code: "company_name_too_long",
        field: "company", message: COMPANY_NAME_TOO_LONG } satisfies SubmitInboundRequestResponse);
    }

    // 3. Validate email
    const emailLower = internalTest ? "" : payload.email.toLowerCase().trim();
    const emailValidation = internalTest ? { valid: true as const } : validateEmail(emailLower);
    if (!emailValidation.valid) {
      return res.status(400).json({
        ok: false,
        requestId: payload.requestId,
        status: "submitted",
        message: emailValidation.error,
        field: "email",
        code: emailValidation.reason,
      } satisfies SubmitInboundRequestResponse);
    }

    // 3a. Invited beta: with BLUEPRINT_INVITEE_ALLOWLIST set, only listed
    // emails start a job (public intake and every workspace route that calls
    // this). Refused before any record, counter, event or email; the address
    // is not logged or kept.
    // Workspace routes pass the sign-in token's email, which must be verified;
    // the public form's typed email cannot be.
    const invitee = internalTest ? { allowed: true as const } : inviteeDecision(emailLower, { emailVerified: res.locals.workspaceIntake
      ? res.locals.workspaceIdentity?.verified === true : undefined });
    if (!invitee.allowed) {
      return res.status(invitee.status).json({
        ok: false,
        requestId: payload.requestId,
        status: "submitted",
        code: invitee.code,
        message: invitee.message,
      } satisfies SubmitInboundRequestResponse);
    }

    // 3b. R047: require Terms of Service + Privacy Policy acceptance for the
    // buyer/site-operator account-creation signup path. This gate is scoped to
    // signup submissions so shared lead forms (contact, pilot exchange) that
    // reuse this route are unaffected. The persisted record below derives the
    // version + timestamp on the server rather than trusting client values.
    const isAccountSignup = payload.accountSignup === true;
    if (isAccountSignup && payload.acceptedTerms !== true) {
      return res.status(400).json({
        ok: false,
        requestId: payload.requestId,
        status: "submitted",
        message:
          "You must accept the Terms of Service and Privacy Policy to create an account.",
      } satisfies SubmitInboundRequestResponse);
    }
    // The versions the form showed. A form that sends them records them exactly, when they still count as current; a
    // form opened before forms sent them showed Terms and Privacy 2026-11-12.2. A recorded version is never rewritten to
    // the current one, so a job started from a page opened before Privacy 2026-11-13.1 stays under 2026-11-12.2.
    const sentVersions = typeof payload.termsVersion === "string" || typeof payload.privacyVersion === "string";
    const shownVersions = payload.acceptedTerms !== true ? null
      : sentVersions ? shownVersionsCount(payload.termsVersion, payload.privacyVersion) : START_FORM_VERSIONS_BEFORE_SENT;
    if (payload.acceptedTerms === true && !shownVersions) {
      return res.status(400).json({
        ok: false,
        requestId: payload.requestId,
        status: "submitted",
        message: "The Terms or Privacy Policy changed while this page was open. Reload the page to see the current versions.",
      } satisfies SubmitInboundRequestResponse);
    }
    // Record a server-derived acceptance whenever the submitter accepted. `null`
    // for non-signup lead submissions that do not carry an acceptance.
    const buildTermsAcceptance = <T,>(acceptedAt: T) =>
      payload.acceptedTerms === true
        ? buildLegalAcceptanceRecord({ acceptedAt, acceptedFromIpHash: ipHash, shown: shownVersions })
        : null;

    // 4. Validate enums
    if (!VALID_BUDGET_BUCKETS.includes(budgetBucket)) {
      return res.status(400).json({
        ok: false,
        requestId: payload.requestId,
        status: "submitted",
        message: "Invalid budget bucket",
      } satisfies SubmitInboundRequestResponse);
    }

    const invalidRequestedLanes =
      payload.requestedLanes?.filter((lane) => !VALID_REQUESTED_LANES.includes(lane)) ?? [];
    if (invalidRequestedLanes.length > 0) {
      return res.status(400).json({
        ok: false,
        requestId: payload.requestId,
        status: "submitted",
        message: `Invalid requestedLanes values: ${invalidRequestedLanes.join(", ")}`,
      } satisfies SubmitInboundRequestResponse);
    }

    const invalidHelpWith = (payload.helpWith ?? []).filter((h) => !VALID_HELP_WITH.includes(h));
    if (invalidHelpWith.length > 0) {
      return res.status(400).json({
        ok: false,
        requestId: payload.requestId,
        status: "submitted",
        message: `Invalid helpWith values: ${invalidHelpWith.join(", ")}`,
      } satisfies SubmitInboundRequestResponse);
    }

    // The kinds of robot the site wants (owner, 2026-12-01; `robotPreference.ts`), checked as an offer's robot kinds are at
    // save: a closed list, each kind once. Anything else is refused, the field named, before anything is recorded. None
    // (absent, null or an empty list) is any kind. Only a site's job keeps it.
    const robotKindsWanted = payload.robotKinds === undefined || payload.robotKinds === null ? [] : parseRobotPreference(payload.robotKinds);
    if (robotKindsWanted === null) {
      return res.status(400).json({ ok: false, requestId: payload.requestId, status: "submitted", code: "robot_kinds_invalid",
        field: "robotKinds", message: "Some details could not be read. Check the form and try again." } satisfies SubmitInboundRequestResponse);
    }
    const robotPreferenceFields = buyerType === "site_operator" && robotKindsWanted.length
      ? { [ROBOT_PREFERENCE_FIELD]: robotKindsWanted } : {};

    // The job's dates (owner, 2026-12-08; `jobDates.ts`): an optional start and end, YYYY-MM-DD. Only the format and that the
    // end is not before the start are checked; anything else is refused, the field named, before anything is recorded.
    // Only a site's job keeps them.
    const jobDatesWanted = parseJobDates(payload.jobDates);
    if (!jobDatesWanted.ok) {
      return res.status(400).json({ ok: false, requestId: payload.requestId, status: "submitted", code: "job_dates_invalid",
        field: "jobDates", message: "Check the dates: the end date cannot be before the start date." } satisfies SubmitInboundRequestResponse);
    }
    const jobDateFields = buyerType === "site_operator" ? jobDatesFields(jobDatesWanted.dates) : {};

    // The numbers the site typed for its estimate and changed from the example (owner, 2026-12-16; `jobNumbers.ts`):
    // people on the job, hours a week, times an hour, each optional; never the pay, which stays in the browser. Any other
    // key (the pay included) or a number out of bounds is refused, the field named, before anything is recorded. Only a
    // site's job keeps them, under `job_numbers`, and each also as the site's own answer to the matching quick question
    // (`jobNumberBands`, stored as `saveJobFactTap` stores a tap), so the job page does not ask it again.
    const jobNumbersWanted = parseJobNumbers(payload.jobNumbers);
    if (!jobNumbersWanted.ok) {
      return res.status(400).json({ ok: false, requestId: payload.requestId, status: "submitted", code: "job_numbers_invalid",
        field: "jobNumbers", message: "Some details could not be read. Check the form and try again." } satisfies SubmitInboundRequestResponse);
    }
    const jobNumberBandsWanted = jobNumberBands(jobNumbersWanted.numbers);
    const jobNumberFields = buyerType === "site_operator" && Object.keys(jobNumbersWanted.numbers).length ? {
      [JOB_NUMBERS_FIELD]: jobNumbersWanted.numbers,
      ...(Object.keys(jobNumberBandsWanted).length ? { [JOB_FACTS_FIELD]: { ...jobNumberBandsWanted, updatedAtIso: new Date().toISOString() } } : {}),
    } : {};

    if (payload.proofPathPreference && !proofPathPreference) {
      return res.status(400).json({
        ok: false,
        requestId: payload.requestId,
        status: "submitted",
        message: `Invalid proofPathPreference value: ${payload.proofPathPreference}`,
      } satisfies SubmitInboundRequestResponse);
    }

    if (
      payload.pilotOpportunity?.requested &&
      !VALID_PILOT_OPPORTUNITY_VISIBILITIES.includes(
        payload.pilotOpportunity.visibility,
      )
    ) {
      return res.status(400).json({
        ok: false,
        requestId: payload.requestId,
        status: "submitted",
        message: "Invalid pilot opportunity visibility",
      } satisfies SubmitInboundRequestResponse);
    }

    // The recording-rights attestation is a legal act, so a recorded refusal,
    // an incoherent attestation or a statement version outside the closed set
    // stops the submission — a grant nobody made must never look stored. An
    // absent attestation is the older-client case: it is stored as null, which
    // is "never asked", and is a different thing from a grant.
    // A test job's grant is the one the internal route built (`internal_test.v1`); a form's is built from what it sent,
    // and can never carry the internal basis, so no form can record that version.
    const consentAttestation = internalTest ? internalTest.consentAttestation : buildConsentAttestation(payload.consentAttestation);
    const descriptionAuthority = buildConsentAttestation(payload.descriptionAuthority);
    const descriptionOnly = buyerType === "site_operator" && payload.descriptionOnly === true;
    if (descriptionOnly && payload.acceptedTerms !== true) {
      return res.status(400).json({ ok: false, requestId: payload.requestId, status: "submitted",
        message: "Accept the Terms of Service and Privacy Policy before sharing the job description." } satisfies SubmitInboundRequestResponse);
    }
    if (descriptionAuthority === "refused"
      || (payload.descriptionAuthority != null && !hasCurrentDescriptionAuthority(descriptionAuthority))
      || (descriptionOnly && !hasCurrentDescriptionAuthority(descriptionAuthority))) {
      return res.status(400).json({ ok: false, requestId: payload.requestId, status: "submitted",
        message: "Confirm that you are authorized to share this job description." } satisfies SubmitInboundRequestResponse);
    }
    // Prose can arrive before permission to film. This exception carries its
    // own explicit authority and cannot admit footage or renew recording rights.
    const containsFootage = payload.hasExistingFootage === true
      || Boolean(normalizeTaskVideoUrl(payload.taskVideoUrl))
      || normalizeTaskVideoUrls(payload.taskVideoUrls).length > 0;
    if (consentAttestation === "refused" || (buyerType === "site_operator"
      && (!descriptionOnly || containsFootage || consentAttestation != null)
      && !hasCurrentRecordingConsent(consentAttestation))) {
      return res.status(400).json({
        ok: false,
        requestId: payload.requestId,
        status: "submitted",
        message: "Recording permission was not confirmed, so the request cannot be accepted",
      } satisfies SubmitInboundRequestResponse);
    }


    const invalidApprovedRobotTeamEmails = (
      pilotOpportunity?.approvedRobotTeamEmails || []
    ).filter((email) => !isValidEmailAddress(email));
    if (invalidApprovedRobotTeamEmails.length > 0) {
      return res.status(400).json({
        ok: false,
        requestId: payload.requestId,
        status: "submitted",
        message: "Approved robot-team emails must be valid work email addresses",
      } satisfies SubmitInboundRequestResponse);
    }

    const captureMode = isCaptureMode(payload.captureMode)
      ? payload.captureMode
      : defaultCaptureMode;
    // Stored as the operator stated it, including when they did not state it.
    // `decideCaptureDispatch` holds on both an unapproved region and an absent
    // one, so normalising an absent value into a default here would invent a
    // clearance. Null is the honest token for "nobody was asked".
    const captureRegion = isCaptureRegion(payload.captureRegion)
      ? payload.captureRegion
      : null;
    // The listing record: written with a sharing recording statement (a video job), or, for a job posted by describing it
    // (owner, 2026-11-29), with description authority v7 from a site in the United States and no video. A described job
    // is listed once its poster is proven (`describedJob.ts`); a site outside the United States is saved, never listed.
    const describedPost = buyerType === "site_operator" && !internalTest && descriptionOnly && consentAttestation == null
      && Boolean(descriptionAuthority) && captureRegion === "us"
      && isDescribedJobAuthorityVersion((descriptionAuthority as { statement_version?: unknown } | null)?.statement_version);
    const cardPost = buyerType === "site_operator" && !internalTest && descriptionOnly && consentAttestation == null
      && (descriptionAuthority as { statement_version?: unknown } | null)?.statement_version === DESCRIPTION_AUTHORITY_NO_VIDEO_V5_VERSION;
    const initialPublicListing = buyerType === "site_operator" && consentAttestation
      && isSharingRecordingStatementVersion(consentAttestation.statement_version)
      ? buildJobSharedListing({ taskStatement, atIso: consentAttestation.recorded_at_iso,
        recordingStatementVersion: consentAttestation.statement_version ?? undefined })
      : describedPost && descriptionAuthority
        ? buildJobSharedListing({ taskStatement, atIso: descriptionAuthority.recorded_at_iso,
          descriptionStatementVersion: descriptionAuthority.statement_version ?? undefined })
        // A page opened before 2026-11-29 posts with no video under description statement v5 ("We share your job with robot
        // deployment companies we've approved."): its own words share the job, which is listed as its card only (owner,
        // 2026-12-02; `olderJobCard.ts`), as the jobs posted under it before.
        : cardPost && descriptionAuthority
          ? buildJobSharedListing({ taskStatement, atIso: descriptionAuthority.recorded_at_iso,
            descriptionStatementVersion: DESCRIPTION_AUTHORITY_NO_VIDEO_V5_VERSION })
          : null;
    // The two development authoring consents: the start form shows their boxes only in a development build, so
    // production ignores them from a hand-made request (finding A-04). Development builds keep them.
    const developmentAuthoring = !isProduction();
    const claudeAuthoringConsent = !developmentAuthoring || payload.claudeAuthoringConsent == null
      ? null : buildConsentAttestation(payload.claudeAuthoringConsent);
    const solAgentsApiConsent = !developmentAuthoring || payload.solAgentsApiConsent == null
      ? null : buildConsentAttestation(payload.solAgentsApiConsent);
    if (claudeAuthoringConsent === "refused"
      || (claudeAuthoringConsent && (claudeAuthoringConsent.statement_version !== "2026-09-24.v1"
        || buyerType !== "site_operator" || captureMode !== "self_capture" || captureRegion !== "us"))) {
      return res.status(400).json({
        ok: false, requestId: payload.requestId, status: "submitted",
        message: "Claude authoring needs an explicit United States site-capture disclosure grant",
      } satisfies SubmitInboundRequestResponse);
    }
    if (solAgentsApiConsent === "refused" || (solAgentsApiConsent && (
      solAgentsApiConsent.statement_version !== "2026-09-24.v1"
      || buyerType !== "site_operator" || captureMode !== "self_capture" || captureRegion !== "us"
      || claudeAuthoringConsent !== null))) {
      return res.status(400).json({
        ok: false, requestId: payload.requestId, status: "submitted",
        message: "Managed-agent authoring needs an explicit United States site-capture disclosure grant",
      } satisfies SubmitInboundRequestResponse);
    }

    // Preserve idempotent retries without charging the same request against
    // the intake rate limit again. This read is only a retry fast path; the
    // create precondition below is still the authority when two new owners
    // race after both observing absence here.
    if (db) {
      const existingRequestRef = db.collection("inboundRequests").doc(payload.requestId);
      const existingRequestDoc = await existingRequestRef.get();
      if (existingRequestDoc.exists) {
        const existingData = existingRequestDoc.data() as InboundRequest;
        const requestedOwner = res.locals.workspaceIntake?.account_owner_uid;
        if (!mayRecoverSubmission(existingData, requestedOwner, payload.retryToken)) {
          return res.status(409).json({
            ok: false,
            message: "This job was already started from another page. Open the private link we emailed you to continue.",
          });
        }

        logger.info({ requestId: payload.requestId }, "Duplicate request - returning existing");
        await repairTaskReceivedNotification(existingData);
        return res.status(HTTP_STATUS.OK).json(recoveredSubmission(existingData));
      }
    }

    // An address already proven on another of its jobs passes the limits kept for one address: the 15-minute and daily
    // posting limits and the daily first-email limit (stress test B-1 and I-5, owner-approved 2026-11-30), so a stranger
    // typing a site's address can neither stop the site posting nor keep its link from it. Read once, by the keyed hash
    // only (`emailProvenOnAJob`). The day's global email limit and the intake's kill switch still apply; there is no
    // platform-wide posting cap (owner, 2026-12-02; `admitIntake`).
    // Only for a browser that opened a link emailed to this address (`addressProofHolds`, lead's review of B-1): a
    // stranger typing a proven address is held by the per-address limits as before.
    let provenRead: Promise<boolean> | null = null;
    const addressProven = () => (provenRead ??= addressProofHolds(req, emailLower) ? emailProvenOnAJob(emailLower) : Promise.resolve(false));

    // 5. Check rate limits. Not for a test job: it is not open intake.
    const emailDomain = emailLower.split("@")[1];
    if (!internalTest) {
      const requestMember = memberCode(String(payload.requestId));
      const ipRateLimit = await checkRateLimit(
        `${RATE_LIMIT_PREFIX}ip:${addressCode("intake-ip", network)}`,
        RATE_LIMIT_MAX_IP,
        requestMember,
      );
      if (!ipRateLimit.allowed) {
        logger.warn({ ipHash }, "IP rate limit exceeded");
        return res.status(429).json({
          ok: false,
          requestId: payload.requestId,
          status: "submitted",
          message: "Too many tries in a short time. Please wait a few minutes and try again.",
        } satisfies SubmitInboundRequestResponse);
      }

      const emailHash = addressCode("intake-email", emailLower);
      const emailRateLimit = await checkRateLimit(
        `${RATE_LIMIT_PREFIX}email:${emailHash}`,
        RATE_LIMIT_MAX_EMAIL,
        requestMember,
      );
      if (!emailRateLimit.allowed && !await addressProven()) {
        logger.warn({ emailHash }, "Email address rate limit exceeded");
        return res.status(429).json({
          ok: false,
          requestId: payload.requestId,
          status: "submitted",
          // The words of the limit on one network (stress test I-5, owner-approved 2026-11-30): "You have started several
          // jobs" told a stranger who typed a site's address that the address had just started jobs.
          message: "Too many tries in a short time. Please wait a few minutes and try again.",
        } satisfies SubmitInboundRequestResponse);
      }
    }

    // 6. Compute priority and owner
    const priority = computePriority(budgetBucket, requestedLanes);
    const owner = computeOwner(requestedLanes);
    const demandAttribution = getDemandAttributionFromContext(payload.context);
    const routing = determineInboundRouting({
      buyerType,
      requestedLanes,
      proofPathPreference,
      sourcePageUrl: payload.context?.sourcePageUrl || null,
      utmCampaign: payload.context?.utm?.campaign || null,
      utmSource: payload.context?.utm?.source || null,
    });
    // The deterministic site-task verdict, computed here so it is settled before
    // any model runs and so an auditor sees the same answer the operator saw.
    // Enum answers only — this is the half of qualification that must be
    // reproducible.
    const siteTaskGates = normalizeGateAnswers(payload.siteTaskGates);
    const gateAnswerSources = normalizeGateAnswerSources(payload.gateAnswerSources);
    // Both intakes post their gate answers under the same key. The buyer type
    // selects which gate definitions score them — a robot team answering
    // "hardwareMaturity" must not be scored against the site gates, where that
    // id does not exist and every answer would read as unanswered.
    // The site's own answer decides whether anyone has to travel, which is the
    // only thing the service-area gate was ever about. An unrecognised or
    // absent value falls back to `site_visit`, the stricter reading, so a
    // submission can never relax a gate by omitting the field.
    const siteTaskVerdict = triageGateAnswers(
      siteTaskGates,
      buyerType === "robot_team" ? robotGateFields : undefined,
      captureMode,
    );
    const siteTaskTriage = Object.keys(siteTaskGates).length
      ? {
          disposition: siteTaskVerdict.disposition,
          blocking_field_ids: siteTaskVerdict.blockers.map((blocker) => blocker.fieldId),
          blockers: siteTaskVerdict.blockers.map(
            (blocker) => `${blocker.answer} — ${blocker.detail}`,
          ),
          open_questions: siteTaskVerdict.openQuestions.map(
            (question) => `${question.question} ${question.answer} — ${question.detail}`,
          ),
          open_question_field_ids: siteTaskVerdict.openQuestions.map(
            (question) => question.fieldId,
          ),
          unanswered_field_ids: [...siteTaskVerdict.unanswered],
          incomplete: siteTaskVerdict.incomplete,
          evaluated_at: new Date().toISOString(),
        }
      : null;

    const structuredIntakeDecision = evaluateStructuredIntake({
      buyerType,
      requestedLanes,
      budgetBucket,
      siteName,
      siteLocation,
      taskStatement,
      targetSiteType: payload.targetSiteType?.trim() || null,
      proofPathPreference,
      targetRobotTeam: payload.targetRobotTeam?.trim() || null,
      roleTitle: payload.roleTitle?.trim() || null,
      humanGateTopics: payload.humanGateTopics?.trim() || null,
      workflowContext: payload.workflowContext?.trim() || null,
      operatingConstraints: payload.operatingConstraints?.trim() || null,
      privacySecurityConstraints: payload.privacySecurityConstraints?.trim() || null,
      knownBlockers: payload.knownBlockers?.trim() || null,
      captureRights: payload.captureRights?.trim() || null,
      derivedScenePermission: payload.derivedScenePermission?.trim() || null,
      datasetLicensingPermission: payload.datasetLicensingPermission?.trim() || null,
      payoutEligibility: payload.payoutEligibility?.trim() || null,
      realSiteRobotEvalFit,
      pilotOpportunity,
      details: payload.details?.trim() || null,
    });
    const structuredIntake = toStructuredIntakeSummary(structuredIntakeDecision);
    const queueTags = [...new Set([...routing.queueTags, ...structuredIntakeDecision.filterTags])];
    queueTags.push(`request_path_${commercialRequestPath}`);
    if (!db) {
      // The isolated local launch smoke boots the production build without
      // Firestore; its loopback-guarded profile may use the same tmpdir
      // fallback as dev. A real production deploy still fails loudly here.
      if (isProduction() && !isLocalLaunchSmokeProfile()) {
        logger.error("Firebase Admin SDK not initialized");
        return res.status(500).json({
          ok: false,
          requestId: payload.requestId,
          status: "submitted",
          message: "Something went wrong on our side. Please try again.",
        } satisfies SubmitInboundRequestResponse);
      }

      writeDevInboundRequest({
        requestId: payload.requestId,
        createdAt: new Date().toISOString(),
        ...robotPreferenceFields,
        ...jobDateFields,
        ...jobNumberFields,
        queue_key: routing.queueKey,
        growth_wedge: routing.growthWedge,
        queue_tags: queueTags,
        status: "submitted",
        priority,
        owner,
        contact: {
          firstName: (payload.firstName ?? "").trim(),
          lastName: (payload.lastName ?? "").trim(),
          email: emailLower,
          roleTitle: payload.roleTitle?.trim() || "",
          company: payload.company.trim(),
        },
        request: {
          budgetBucket,
          requestedLanes,
          helpWith: legacyHelpWith,
          buyerType,
          commercialRequestPath,
          siteName,
          siteLocation,
          siteLocationMetadata,
          taskStatement,
          targetSiteType: payload.targetSiteType?.trim() || null,
          proofPathPreference,
          existingStackReviewWorkflow:
            payload.existingStackReviewWorkflow?.trim() || null,
          humanGateTopics: payload.humanGateTopics?.trim() || null,
          workflowContext: payload.workflowContext?.trim() || null,
          operatingConstraints: payload.operatingConstraints?.trim() || null,
          privacySecurityConstraints:
            payload.privacySecurityConstraints?.trim() || null,
          knownBlockers: payload.knownBlockers?.trim() || null,
          targetRobotTeam: payload.targetRobotTeam?.trim() || null,
          captureRights: payload.captureRights?.trim() || null,
          derivedScenePermission: payload.derivedScenePermission?.trim() || null,
          datasetLicensingPermission: payload.datasetLicensingPermission?.trim() || null,
          payoutEligibility: payload.payoutEligibility?.trim() || null,
          pilotOpportunity,
          displayCaptureMetadata,
          realSiteRobotEvalFit,
          details: payload.details?.trim() || null,
          // These mirror the production record below. The dev log exists to
          // rehearse exactly this contract, so the fields the capture flow
          // reads — gates, capture mode and region, the attestation, every
          // footage link — have to survive the dev fallback too, or local
          // QA passes on a shape production never stores.
          siteTaskGates: Object.keys(siteTaskGates).length ? siteTaskGates : null,
          capture_mode: buyerType === "robot_team" ? null : captureMode,
          capture_region: buyerType === "robot_team" ? null : captureRegion,
          has_existing_footage:
            buyerType === "robot_team" ? null : Boolean(payload.hasExistingFootage),
          siteTaskSpec: normalizeGateAnswers(payload.siteTaskSpec) as Record<string, string> | null,
          taskDescription: jobDescriptionWords(payload.taskDescription) || null,
          whatGoesWrong: payload.whatGoesWrong?.trim() || null,
          taskVideoUrls: normalizeTaskVideoUrls(payload.taskVideoUrls),
          // Already past the refusal check above, so this is Record | null.
          consent_attestation: consentAttestation,
          description_authority: descriptionAuthority,
          claude_authoring_consent: claudeAuthoringConsent,
          sol_agents_api_consent: solAgentsApiConsent,
          taskVideoUrl:
            normalizeTaskVideoUrl(payload.taskVideoUrl) ??
            normalizeTaskVideoUrls(payload.taskVideoUrls)[0] ??
            null,
        },
        context: {
          sourcePageUrl: payload.context?.sourcePageUrl || "",
          referrer: payload.context?.referrer || null,
          demandCity: demandAttribution.demandCity,
          buyerChannelSource: demandAttribution.buyerChannelSource,
          buyerChannelSourceCaptureMode:
            demandAttribution.buyerChannelSourceCaptureMode,
          buyerChannelSourceRaw: demandAttribution.buyerChannelSourceRaw,
          utm: payload.context?.utm || {},
          arrivalSource: allowedArrivalSource(payload.context?.arrivalSource),
          userAgent: payload.context?.userAgent || req.get("user-agent") || null,
          timezoneOffset: payload.context?.timezoneOffset ?? null,
          locale: payload.context?.locale || null,
          ipHash,
        },
        ops: {
          assigned_region_id: "managed-alpha",
          rights_status: "unknown",
          capture_policy_tier: "review_required",
          capture_status: "not_requested",
          recapture_reason: null,
          quote_status: "not_started",
          next_step: structuredIntakeDecision.nextAction,
          last_buyer_ready_at: null,
          proof_path: {
            exact_site_requested_at:
              buyerType === "robot_team" && proofPathPreference === "exact_site_required"
                ? new Date().toISOString()
                : null,
            qualified_inbound_at: null,
            proof_pack_delivered_at: null,
            proof_pack_reviewed_at: null,
            hosted_review_ready_at: null,
            hosted_review_started_at: null,
            hosted_review_follow_up_at: null,
            artifact_handoff_delivered_at: null,
            artifact_handoff_accepted_at: null,
            human_commercial_handoff_at: null,
          },
        },
        ops_automation: {
          status: "pending",
          queue: routing.queueKey,
          queue_label: routing.queueLabel,
          wedge_key: routing.growthWedge,
          filter_tags: queueTags,
          intent: "inbound_qualification",
          next_action: structuredIntakeDecision.nextAction,
          recommended_path: structuredIntakeDecision.recommendedPath,
          requires_human_review: structuredIntakeDecision.requiresHumanReview,
        },
        structured_intake: structuredIntake,
        human_review_required: structuredIntakeDecision.requiresHumanReview,
        terms_acceptance: buildTermsAcceptance(new Date().toISOString()),
        ...(payload.acceptedTerms === true && shownVersions ? { privacy_version_at_submission: shownVersions.privacy_version } : {}),
        debug: {
          mode: "dev_fallback",
          logPath: DEV_INBOUND_REQUEST_LOG,
        },
      });

      logger.warn(
        { requestId: payload.requestId, logPath: DEV_INBOUND_REQUEST_LOG },
        "Firebase Admin SDK not initialized; saved inbound request to dev fallback log"
      );

      return res.status(HTTP_STATUS.CREATED).json({
        ok: true,
        requestId: payload.requestId,
        siteSubmissionId: payload.requestId,
        status: "submitted",
        message: "Development mode: request saved locally and notifications were skipped.",
        claimUrl: siteClaimUrl(buyerType, payload.requestId),
        // The dev fallback rehearses the production contract, and production
        // hands the capture link back in this response. Omitting it here let
        // the local path drift from the one real sites take.
        captureUrl: siteCaptureUrl(buyerType, payload.requestId, captureRegion, hasCurrentDescriptionAuthority(descriptionAuthority)),
      } satisfies SubmitInboundRequestResponse);
    }

    // 6b. Durable daily caps: per client IP and per mailbox, and the intake's kill switch; there is no platform-wide
    // daily cap (owner, 2026-12-02). The limiter above resets with the process; these hold across restarts. The
    // request id is the idempotency key, so a retried or racing submission of
    // the same request is charged once. An invited robot team's evaluation
    // request is gated by its invitation instead and is not counted.
    //
    // Production fails closed (503 + Retry-After) when the counter cannot be
    // written: the record below needs the same Firestore a moment later, so
    // the honest answer is "try again shortly", and failing open would make
    // a degraded or contended store the way round the per-network and per-mailbox caps. The site's
    // browser keeps its draft and retry identity on a 5xx or 429.
    const capExempt = Boolean(res.locals.workspaceIntake?.workspace_evaluation);
    // A test job does not use the public intake caps: it is not open intake.
    if (!capExempt && !internalTest) {
      const intakeAdmission = await admitIntake({ requestId: payload.requestId, clientIp: network, email: emailLower,
        failClosed: isProduction(), addressProven });
      if (!intakeAdmission.allowed) {
        const refusal = intakeRefusal(intakeAdmission);
        res.set("Retry-After", String(refusal.retryAfterSeconds));
        return res.status(refusal.status).json({
          ok: false,
          requestId: payload.requestId,
          status: "submitted",
          code: refusal.code,
          message: refusal.message,
        } satisfies SubmitInboundRequestResponse);
      }
    }

    // 7. Build the document
    const now = admin.firestore.FieldValue.serverTimestamp();
    const submittedAtIso = new Date().toISOString();
    const ownerBinding = buyerType === "site_operator"
      ? newWebsiteCaptureOwnerBinding(payload.requestId, res.locals.workspaceIntake?.account_owner_uid, submittedAtIso) : null;
    const inboundRequest: Omit<InboundRequest, "createdAt"> & {
      createdAt: FirebaseFirestore.FieldValue;
    } = {
      requestId: payload.requestId,
      ...(res.locals.workspaceIntake || {}),
      ...(ownerBinding ?? {}),
      // The four-conditions screen gates nothing for a job created after the
      // owner's decision of 2026-11-11: marked in the job's first write, by the
      // server only, before qualification runs. Never part of a digest.
      ...(buyerType === "site_operator" ? { [SCENE_SCREEN_GATE_ENDED_FIELD]:
        sceneScreenGateEndedMarker(payload.requestId, submittedAtIso, "job_created") } : {}),
      intake_retry_token_hash: intakeRetryTokenHash(payload.retryToken),
      site_submission_id: payload.requestId,
      ...robotPreferenceFields,
      ...jobDateFields,
      ...jobNumberFields,
      queue_key: routing.queueKey,
      growth_wedge: routing.growthWedge,
      queue_tags: queueTags,
      createdAt: now,
      status: "submitted" as RequestStatus,
      qualification_state: "submitted",
      opportunity_state: "not_applicable",
      priority,
      owner,
      contact: {
        firstName: (payload.firstName ?? "").trim(),
        lastName: (payload.lastName ?? "").trim(),
        email: emailLower,
        roleTitle: payload.roleTitle?.trim() || "",
        company: payload.company.trim(),
      },
      request: {
        budgetBucket,
        requestedLanes,
        helpWith: legacyHelpWith,
        details: payload.details?.trim() || null,
        buyerType,
        commercialRequestPath,
        siteName,
        siteLocation,
        siteLocationMetadata,
        taskStatement,
        siteTaskGates: Object.keys(siteTaskGates).length ? siteTaskGates : null,
        capture_mode: buyerType === "robot_team" ? null : captureMode,
        capture_region: buyerType === "robot_team" ? null : captureRegion,
        has_existing_footage:
          buyerType === "robot_team" ? null : Boolean(payload.hasExistingFootage),
        siteTaskSpec: normalizeGateAnswers(payload.siteTaskSpec) as Record<string, string> | null,
        taskDescription: jobDescriptionWords(payload.taskDescription) || null,
        whatGoesWrong: payload.whatGoesWrong?.trim() || null,
        // Every link the visitor pasted, and the first one mirrored into
        // `taskVideoUrl` so every existing consumer keeps reading the same
        // primary link. They were told "up to five" and the other four used
        // to be dropped on the floor here.
        taskVideoUrls: normalizeTaskVideoUrls(payload.taskVideoUrls),
        // Already past the refusal check above, so this is Record | null.
        consent_attestation: consentAttestation,
        description_authority: descriptionAuthority,
        claude_authoring_consent: claudeAuthoringConsent,
        sol_agents_api_consent: solAgentsApiConsent,
        taskVideoUrl:
          normalizeTaskVideoUrl(payload.taskVideoUrl) ??
          normalizeTaskVideoUrls(payload.taskVideoUrls)[0] ??
          null,
        targetSiteType: payload.targetSiteType?.trim() || null,
        proofPathPreference,
        existingStackReviewWorkflow:
          payload.existingStackReviewWorkflow?.trim() || null,
        humanGateTopics: payload.humanGateTopics?.trim() || null,
        workflowContext: payload.workflowContext?.trim() || null,
        operatingConstraints: payload.operatingConstraints?.trim() || null,
        privacySecurityConstraints:
          payload.privacySecurityConstraints?.trim() || null,
        knownBlockers: payload.knownBlockers?.trim() || null,
        targetRobotTeam: payload.targetRobotTeam?.trim() || null,
        captureRights: payload.captureRights?.trim() || null,
        derivedScenePermission: payload.derivedScenePermission?.trim() || null,
        datasetLicensingPermission: payload.datasetLicensingPermission?.trim() || null,
        payoutEligibility: payload.payoutEligibility?.trim() || null,
        pilotOpportunity,
        displayCaptureMetadata,
        realSiteRobotEvalFit,
      },
      context: {
        sourcePageUrl: payload.context?.sourcePageUrl || "",
        referrer: payload.context?.referrer || null,
        demandCity: demandAttribution.demandCity,
        buyerChannelSource: demandAttribution.buyerChannelSource,
        buyerChannelSourceCaptureMode:
          demandAttribution.buyerChannelSourceCaptureMode,
        buyerChannelSourceRaw: demandAttribution.buyerChannelSourceRaw,
        utm: {
          source: payload.context?.utm?.source || null,
          medium: payload.context?.utm?.medium || null,
          campaign: payload.context?.utm?.campaign || null,
          term: payload.context?.utm?.term || null,
          content: payload.context?.utm?.content || null,
        },
        // Where the site arrived from: five cleaned values at most, or none (`arrivalSource.ts`).
        arrivalSource: allowedArrivalSource(payload.context?.arrivalSource),
        userAgent: payload.context?.userAgent || req.get("user-agent") || null,
        timezoneOffset: payload.context?.timezoneOffset ?? null,
        locale: payload.context?.locale || null,
      },
      enrichment: {
        companyDomain: emailDomain ?? null,
        companySize: null,
        geo: null,
        notes: null,
      },
      events: {
        confirmationEmailSentAt: null,
        slackNotifiedAt: null,
        crmSyncedAt: null,
      },
      ops_automation: {
        status: "pending",
        queue: routing.queueKey,
        queue_label: routing.queueLabel,
        intent: "inbound_qualification",
        wedge_key: routing.growthWedge,
        filter_tags: queueTags,
        next_action: structuredIntakeDecision.nextAction,
        recommended_path: structuredIntakeDecision.recommendedPath,
        confidence: null,
        requires_human_review: structuredIntakeDecision.requiresHumanReview,
        provider: null,
        runtime: null,
        model: null,
        tool_mode: null,
        execution_id: null,
        session_key: `inbound:${payload.requestId}`,
        last_error: null,
        last_attempt_at: null,
        processed_at: null,
      },
      structured_intake: structuredIntake,
      site_task_triage: siteTaskTriage,
      // Only ever populated for a converted outbound prospect. Stored top-level
      // with the other derived state, where the encryption round trip keeps it.
      site_task_gate_sources: Object.keys(gateAnswerSources).length ? gateAnswerSources : null,
      // A blocked or ambiguous gate verdict is a human-review trigger in its own
      // right, independent of whatever the structured-intake decision concluded.
      // Not for a site job: its screen is a note (owner decision 2026-11-11).
      human_review_required:
        structuredIntakeDecision.requiresHumanReview ||
        buyerType !== "site_operator" && (siteTaskTriage?.disposition === "not_now" ||
        siteTaskTriage?.disposition === "needs_conversation"),
      automation_confidence: null,
      terms_acceptance: buildTermsAcceptance(now),
      // The Privacy Policy version this job's data is received under: the one the form showed, written once, here,
      // only when an acceptance is recorded in this same act. The document is created with an absence precondition
      // and no other path writes this field, so a later acceptance on the job's page never moves the job to a newer
      // version. A job without it (every job stored before it existed) is older: the strictest table.
      ...(payload.acceptedTerms === true && shownVersions ? { privacy_version_at_submission: shownVersions.privacy_version } : {}),
      ops: {
        assigned_region_id: "managed-alpha",
        rights_status: "unknown",
        capture_policy_tier: "review_required",
        capture_status: "not_requested",
        recapture_reason: null,
        quote_status: "not_started",
        next_step: structuredIntakeDecision.nextAction,
        last_buyer_ready_at: null,
        proof_path: {
          exact_site_requested_at:
            buyerType === "robot_team" && proofPathPreference === "exact_site_required"
              ? (now as never)
              : null,
          qualified_inbound_at: null,
          proof_pack_delivered_at: null,
          proof_pack_reviewed_at: null,
          hosted_review_ready_at: null,
          hosted_review_started_at: null,
          hosted_review_follow_up_at: null,
          artifact_handoff_delivered_at: null,
          artifact_handoff_accepted_at: null,
          human_commercial_handoff_at: null,
        },
      },
      debug: {
        schemaVersion: 3,
      },
      // A test job's marker, and its Privacy version with what that version rests on, exactly as the internal route
      // wrote them; in this one create and nowhere else.
      ...(internalTest ? internalTest.recordFields : {}),
    };

    const encryptedInboundRequest = await encryptInboundRequestForStorage(
      inboundRequest
    );

    // Owner decision 2026-11-07 ("Confirm at upload"): a site that submits its
    // task with the one box ticked has confirmed that exact task. The brief is
    // created confirmed, in the site's own words, by the submitter this route
    // binds to the job (the signed-in account, or the job's own owner subject
    // for a guest). Without the box or a description it is drafted as before,
    // and the site's own click confirms it later.
    const successCriteria = buyerType === "site_operator" ? normalizeSuccessCriteria(payload.successCriteria) : null;
    const confirmedBrief = ownerBinding ? briefConfirmedAtSubmission({
      requestId: payload.requestId,
      summary: taskStatement,
      captureMode,
      consent: payload.taskConfirmation,
      // The line the site pressed under, which a confirmation from 2026-12-01 is recorded under.
      descriptionAuthorityVersion: descriptionAuthority && typeof descriptionAuthority === "object"
        ? descriptionAuthority.statement_version : null,
      statedAnswers: siteTaskGates,
      successCriteria,
      confirmedBy: ownerBinding.capture_owner_uid,
      submittedAtIso,
    }) : null;
    // What that confirmation writes onto the job: the same projection the
    // review click uses, so screening, scope, terms and the confirmation mirror
    // are there from the first commit. Gates the form did not ask stay open as
    // disclosed unknowns, never a stop.
    const confirmationFields = confirmedBrief ? projectConfirmationOntoJob({
      brief: confirmedBrief,
      answers: confirmedBrief.operatorAnswers ?? {},
      confirmedAt: confirmedBrief.confirmedAtIso,
      atIso: submittedAtIso,
      workspace: { successCriteria },
    }).jobFields : null;
    const existingWorkspaceTask = (encryptedInboundRequest as { workspace_task?: Record<string, unknown> }).workspace_task;

    // 8. Claim the request id atomically. A get followed by set lets two
    // owners both observe absence and lets the later writer replace the first
    // owner's record. Firestore create carries the absence precondition.
    const requestRef = db.collection("inboundRequests").doc(payload.requestId);
    const receiptUrl = siteCaptureUrl(buyerType, payload.requestId, captureRegion,
      hasCurrentDescriptionAuthority(descriptionAuthority));
    // Every intake sends one first-touch email (the task-received receipt, or
    // the generic confirmation) to an address nobody has verified. Capped per
    // mailbox and per day so a stranger's inbox cannot be flooded through this
    // form; when withheld, the record says why and the response below still
    // hands over the private link. Ops notices are not affected. An address
    // proven on another of its jobs passes the per-mailbox cap (B-1).
    const messageAdmission = capExempt || internalTest ? { send: true as const }
      : await admitIntakeMessage({ requestId: payload.requestId, recipient: emailLower, kind: "confirmation", addressProven });
    const messageSuppression = messageAdmission.send ? null
      : intakeMessageSuppression(receiptUrl ? "task_received" : "confirmation", messageAdmission);
    if (messageSuppression) {
      logger.warn({ requestId: payload.requestId, reason: messageSuppression.reason }, "Intake confirmation email withheld by daily cap");
    }
    // The first email's 6-digit code (stress test S-2, owner-approved 2026-11-30; `posterEmailCode.ts`): typed on the job
    // page, it proves the poster as the email's link does. Stored with the job as a keyed hash only; none for a poster
    // whose verified account proves it, or a site outside the approved region (never listed).
    const firstCode = !internalTest && receiptUrl && messageAdmission.send && isApprovedCaptureRegion(captureRegion)
      && res.locals.workspaceIntake?.poster_account_verified !== true ? newPosterEmailCode() : null;
    const firstCodeEntry = firstCode ? posterEmailCodeEntry(payload.requestId, emailLower, firstCode) : null;
    // A test job gets no first email: it has no address, and nothing about it is sent to anyone.
    const firstReceipt = !internalTest && receiptUrl && messageAdmission.send ? buildTaskLifecycleNotification({ requestId: payload.requestId,
      posterCode: firstCodeEntry ? firstCode : null,
      // The region, so a site outside the US is not asked for a video its saved screen told it not to send (v-B-005).
      // The email's own link, marked as emailed: the browser is handed `receiptUrl`, which proves nothing (found in
      // review: a poster who opened only its first email was never proven, so its jobs were never shown together).
      milestone: "task_received", to: emailLower, captureUrl: siteCaptureUrl(buyerType, payload.requestId, captureRegion,
        hasCurrentDescriptionAuthority(descriptionAuthority), "email") ?? receiptUrl, captureRegion,
      // Whether any approved company can see jobs, so the email says truly where the job goes (outreach audit D6).
      companiesCanSee: await companiesCanSeeJobs(),
      // A described job (owner, 2026-11-29) is posted as it is saved (owner, 2026-12-02): the email is its receipt. A
      // sentence that holds a contact detail or a street address is posted by nothing until it is reworded (`describedJob.ts`).
      described: describedPost ? { proven: res.locals.workspaceIntake?.poster_account_verified === true,
        held: describedJobSentenceHold(taskStatement) !== null } : null }) : null;
    // Non-PII routing facts for the ops notice; committed with the request so
    // "ops has not been told yet" is durable from the first instant.
    const opsNoticeMeta = {
      buyer_type: buyerType,
      priority,
      queue_label: routing.queueLabel,
      // Ops are told a test job is one, by its label.
      request_path_label: internalTest ? `Internal test job "${internalTest.recordFields.internal_test?.label ?? ""}"`
        : COMMERCIAL_REQUEST_PATH_LABELS[commercialRequestPath] || "Fullshift request",
    };
    try {
      await createInboundRequestWithReceipt(db, requestRef, { ...encryptedInboundRequest,
        ops_notice: initialIntakeOpsNotice(opsNoticeMeta),
        // From its first projection, this job's task context reaches the Pipeline without the site's identity
        // (`websiteTaskContext.ts`). Jobs created before this keep theirs as typed, so nothing bound to them changes.
        [TASK_CONTEXT_IDENTITY_FIELD]: true,
        // …and when something is removed from one of its texts, the rest goes as the site wrote it (2026-11-27).
        [TASK_CONTEXT_AS_WRITTEN_FIELD]: true,
        // …and its simulation is built only when an approved deployment company asks for it (owner, 2026-11-28;
        // `simulationRequest.ts`). Set here, once, in the create; never on or off an existing job.
        [SIMULATION_ON_REQUEST_FIELD]: true,
        ...(messageSuppression ? { intake_message_suppression: messageSuppression } : {}),
        ...(firstCodeEntry ? { [POSTER_EMAIL_CODES_FIELD]: [firstCodeEntry] } : {}),
        // The contact email as a keyed hash (`sitePoster.ts`), so the poster's "Your jobs" list finds this job. Not a
        // proof that the poster holds the address: that is recorded only when a link sent to it is opened.
        ...(buyerType === "site_operator" && !internalTest && posterEmailKey(emailLower)
          ? { [POSTER_EMAIL_KEY_FIELD]: posterEmailKey(emailLower) } : {}),
        // Recording statement v4 says the job is shared with approved deployment companies: the listing record is
        // written with it, and the "your job is with deployment companies" email is owed until the job is first visible.
        ...(initialPublicListing ? { public_task_listing: initialPublicListing, summary_shared_notice: { owed: true },
          // …and its thumbnail and its site company research are looked at from now (`dueSweep.ts`).
          ...listingSweepDueFields(Date.now()) } : {}),
        // A site's job is looked at by the window sweep from now: its clock, its window and what it asks of the site.
        ...(buyerType === "site_operator" ? { [JOB_WINDOW_SWEEP_DUE_FIELD]: Date.now() } : {}),
        // A confirmed brief takes no later reading of its description, so it
        // queues none; its confirmation is projected onto the job instead,
        // keeping any workspace fields the intake already set.
        ...(buyerType === "site_operator" ? confirmationFields
          ? { ...confirmationFields, ...(confirmationFields.workspace_task ? { workspace_task: mergeWorkspaceTask(
            existingWorkspaceTask, confirmationFields.workspace_task as Record<string, unknown>) } : {}) }
          : { briefReviewPending: true, briefReviewWork: { state: "pending", attempts: 0, dueAtMs: 0 } } : {}),
      }, firstReceipt, confirmedBrief
        ? { ref: db.collection(TASK_BRIEFS_COLLECTION).doc(payload.requestId), data: confirmedBrief } : null);
    } catch (error) {
      const code = (error as { code?: number | string }).code;
      if (code !== 6 && code !== "already-exists") throw error;

      const existingDoc = await requestRef.get();
      if (!existingDoc.exists) throw error;
      const existingData = existingDoc.data() as InboundRequest;
      const requestedOwner = res.locals.workspaceIntake?.account_owner_uid;
      if (!mayRecoverSubmission(existingData, requestedOwner, payload.retryToken)) {
        return res.status(409).json({
          ok: false,
          message: "This job was already started from another page. Open the private link we emailed you to continue.",
        });
      }

      logger.info({ requestId: payload.requestId }, "Duplicate request - returning existing");
      await repairTaskReceivedNotification(existingData);
      return res.status(HTTP_STATUS.OK).json(recoveredSubmission(existingData));
    }

    if (buyerType === "site_operator" && !internalTest && !res.locals.workspaceIntake?.workspace_evaluation) {
      recordOutcome(req, res, "job_posted", requestRef.id);
    }
    // The first private-link receipt was committed with the request above.
    // Delivery remains the outbox worker's responsibility.

    // A described job is listed as it is posted (owner, 2026-12-02: its poster's proof is asked for only at the presses that
    // share contact details), and so is an older job's card posted from an old page (`olderJobCard.ts`): it goes to the
    // approved companies at once, not at the sweep's next turn. Fire and forget; the sweep catches a lost call.
    if (describedPost || cardPost) void import("../utils/jobAutoSend").then(({ sendJobToCompaniesIfListed }) => sendJobToCompaniesIfListed(payload.requestId))
      .catch(() => undefined);

    // 8a. Draft the task brief, so there is something for the operator to
    // confirm. This is the entry point the Tier 2 mechanism was missing: the
    // brief, the attestation and the readiness ladder all existed, and nothing
    // called `draftBrief` -- so no brief was ever drafted, the confirmation
    // page always read "not ready", and the funnel it was meant to unblock
    // stayed blocked one step further down.
    //
    // Drafted from what the operator gave us: the task statement as the
    // summary, and any gate answers they supplied as `description`-basis
    // proposals. In the bare-bones flow that is often just the summary, which
    // is the honest state -- a one-liner leaves every gate an open question the
    // operator answers when they confirm. Footage, when it arrives, sharpens
    // this later; it does not gate the brief existing now.
    if (buyerType === "site_operator" && !confirmedBrief) {
      try {
        const proposed = Object.entries(siteTaskGates || {})
          .filter(([, value]) => Boolean(value))
          .map(([fieldId, value]) => ({
            fieldId,
            value: String(value),
            basis: "description" as const,
            reading: "From what you told us at intake.",
          }));
        await saveBrief({
          ...draftBrief({
            requestId: payload.requestId,
            summary: taskStatement || PLACEHOLDER_TASK_SUMMARY,
            captureMode,
            proposed,
          }),
          // The site's own words, unconfirmed like the rest of this draft.
          ...(successCriteria ? { successCriteria } : {}),
        });
      } catch (error) {
        // A missing brief means the operator sees "we are still reading it"
        // rather than a confirmable draft -- degraded, not broken -- so this
        // must not fail the submission.
        logger.error(
          { error, requestId: payload.requestId },
          "Could not draft a task brief at submission",
        );
      }

      // The durable review intent is consumed by the capture outbox worker.

    }

    // The job's brief, from the site's description and place, at once (owner, 2026-11-30: the site's quick questions adapt
    // to its job from the moment it posts): any site's job, with or without a video. Fire and forget, after the job and its
    // description are saved: the post never waits for it, and with the brief off, failed or out of room the site is asked
    // today's questions (`server/utils/jobBrief.ts`).
    if (buyerType === "site_operator" && !internalTest) void import("../utils/jobBrief")
      .then(({ requestJobBrief }) => requestJobBrief(payload.requestId)).catch(() => undefined);

    // A test job is not a site's request: it is not counted in the intake figures.
    if (!internalTest) await incrementInboundRequestStats(db, {
      total: 1,
      [`byStatus.submitted`]: 1,
      [`byPriority.${priority}`]: 1,
      [`byQueue.${routing.queueKey}`]: 1,
      [`byRequestPath.${commercialRequestPath}`]: 1,
      ...(routing.growthWedge ? { [`byWedge.${routing.growthWedge}`]: 1 } : {}),
    }).catch((error) => {
      // The job is already saved. Aggregate counters must not turn a durable
      // submission into a failure or prevent its operations handoff.
      logger.warn({ error, requestId: payload.requestId }, "Could not update inbound request statistics");
    });


    logger.info(
      {
        requestId: payload.requestId,
        company: payload.company,
        priority,
        durationMs: Date.now() - startTime,
      },
      "Inbound request created"
    );

    // 9. Trigger async automations (don't block response)
    const automationPromises: Promise<void>[] = [];

    // Ops notice (Slack + ops email), link-only. The pending notice was
    // committed with the request; this records the outcome, and the beta ops
    // monitor retries and escalates anything that did not reach a person.
    automationPromises.push(
      (async () => {
        try {
          const notice = await deliverIntakeOpsNoticeAtIntake({
            requestId: payload.requestId,
            meta: opsNoticeMeta,
          });
          if (notice.channels.slack === "sent") {
            await db
              .collection("inboundRequests")
              .doc(payload.requestId)
              .update({
                "events.slackNotifiedAt":
                  admin.firestore.FieldValue.serverTimestamp(),
              });
          }
        } catch (error) {
          logger.error(
            { error, requestId: payload.requestId },
            "Failed to deliver the intake ops notice"
          );
        }
      })()
    );

    // Route the film link to whoever will actually do the filming, when the
    // operator named someone else on-site at intake. In outreach the person we
    // reach is usually a desk, not the floor; this hands the record-only link
    // straight to the floor from the first touch, so nobody has to open the
    // capture page and forward it. Best effort, and only when the capture could
    // actually run: self-capture, in an approved region (so the link is a live
    // recorder and not a "no region" wall), with a destination given.
    const filmerContact = String(payload.filmerContact || "").trim();
    if (hasCurrentRecordingConsent(consentAttestation)
      && shouldSendFilmerHandoff({ filmerContact, buyerType, captureMode, captureRegion })) {
      automationPromises.push(
        (async () => {
          try {
            // The filmer's address is as unverified as the submitter's, and an
            // SMS costs money: the same daily message caps apply.
            const handoffAdmission = await admitIntakeMessage({ requestId: payload.requestId,
              recipient: filmerContact, kind: "filmer_handoff" });
            if (!handoffAdmission.send) {
              logger.warn({ requestId: payload.requestId, reason: handoffAdmission.reason },
                "Intake film-link handoff withheld by daily cap");
              await db.collection("inboundRequests").doc(payload.requestId).update({
                filmer_handoff_suppression: intakeMessageSuppression("filmer_handoff", handoffAdmission),
              });
              return;
            }
            await sendFilmLinkHandoff({
              requestId: payload.requestId,
              channel: inferHandoffChannel(filmerContact),
              to: filmerContact,
              taskSummary: taskStatement,
            });
          } catch (error) {
            logger.error(
              { error, requestId: payload.requestId },
              "Could not send the intake film-link handoff",
            );
          }
        })(),
      );
    }

    // Confirmation email. A site that has its private link already got the
    // task-received email above, which is the better first message; a second,
    // generic one would only compete with it.
    const siteHasTaskEmail =
      buyerType === "site_operator" && Boolean(siteCaptureUrl(buyerType, payload.requestId, captureRegion, hasCurrentDescriptionAuthority(descriptionAuthority)));
    if (!siteHasTaskEmail && messageAdmission.send) automationPromises.push(
      (async () => {
        try {
          const subject = "We received your request";
          const message = brandedEmail({
            subject,
            text: requestConfirmationText({ firstName: typedFirstName, buyerType }),
          });
          const emailResult = await sendEmail({
            to: emailLower,
            subject,
            text: message.text,
            html: message.html,
            ...CUSTOMER_JOB_EMAIL_IDENTITY,
          });

          if (emailResult.sent) {
            await db
              .collection("inboundRequests")
              .doc(payload.requestId)
              .update({
                "events.confirmationEmailSentAt":
                  admin.firestore.FieldValue.serverTimestamp(),
              });
          }
        } catch (error) {
          logger.error(
            { error, requestId: payload.requestId },
            "Failed to send confirmation email"
          );
        }
      })()
    );

    // The internal ops email is part of the link-only ops notice above.

    // Trigger 1 of the registry's three: a robot team telling us about its own
    // system is authoritative for anything it answered, and arrives already in
    // the enums the matcher speaks.
    if (buyerType === "robot_team") {
      automationPromises.push(
        (async () => {
          try {
            await upsertRobotTeamFromIntake({
              requestId: payload.requestId,
              company: payload.company.trim(),
              contactEmail: emailLower,
              gates: siteTaskGates,
              spec: (normalizeGateAnswers(payload.siteTaskSpec) as Record<string, string>) || {},
              capabilityDescription: payload.taskDescription?.trim() || null,
              evidenceBar: payload.whatGoesWrong?.trim() || null,
              // A workspace evaluation request comes from a signed-in robot
              // team; link this row to the account-bound team its runs use.
              accountUid: res.locals.workspaceIntake?.account_owner_uid ?? null,
            });
          } catch (error) {
            logger.error(
              { error, requestId: payload.requestId },
              "Failed to update the robot-team registry from intake",
            );
          }
        })(),
      );
    }

    // A deploy's shutdown lets these finish within its grace (`gracefulShutdown.ts`).
    trackBackgroundWork(Promise.all(automationPromises)).catch((error) => {
      logger.error({ error }, "Error in automation promises");
    });

    // 10. Return success
    return res.status(HTTP_STATUS.CREATED).json({
      ok: true,
      requestId: payload.requestId,
      siteSubmissionId: payload.requestId,
      status: "submitted",
      claimUrl: siteClaimUrl(buyerType, payload.requestId, Boolean(res.locals.workspaceIntake?.account_owner_uid)),
      captureUrl: siteCaptureUrl(buyerType, payload.requestId, captureRegion, hasCurrentDescriptionAuthority(descriptionAuthority)),
    } satisfies SubmitInboundRequestResponse);
  } catch (error) {
    // Pino renders some thrown values as `{}` — an error with no own
    // enumerable props hid a FIELD_ENCRYPTION_MASTER_KEY failure long enough
    // to cost a full debugging session. `inspected` guarantees the shape and
    // stack are always in the log line.
    const { inspect } = await import("node:util");
    logger.error(
      {
        error,
        durationMs: Date.now() - startTime,
        inspected: error instanceof Error
          ? `${error.name}: ${error.message}\n${error.stack}`
          : inspect(error, { depth: 4 }),
      },
      "Error processing inbound request"
    );
    return res.status(500).json({
      ok: false,
      requestId: req.body?.requestId || "",
      status: "submitted",
      message: "An error occurred processing your request. Please try again.",
    } satisfies SubmitInboundRequestResponse);
  }
}

router.post("/", submitInboundRequest);
export default router;
