/**
 * Sharing requires recording statement `2026-11-12.v4` or later and its listing record. `loadCompanyJobAccess`
 * also checks for a usable video and job description before approved companies can see the job.
 *
 * The listing record keeps the statement version and category-only details (`anonymizedOpportunityDraft`). Older
 * jobs may carry a listing under description statement v5, and an older job whose own agreement covered its anonymized
 * job card gets one marked `terms_card` (owner, 2026-12-02; `olderJobCard.ts`): each lists the job as its card only
 * (`isOlderJobCardListing`), and a sharing statement agreed since replaces it with its own.
 */
import { anonymizedOpportunityDraft } from "../../client/src/types/taskBrowse";
import { RECORDING_RIGHTS_STATEMENT_V4_VERSION, RECORDING_RIGHTS_STATEMENT_V6_VERSION, RECORDING_RIGHTS_STATEMENT_V8_VERSION,
  isSharingRecordingStatementVersion }
  from "../../client/src/lib/recordingRightsStatement";
import { DESCRIPTION_AUTHORITY_DESCRIBED_V7_VERSION, DESCRIPTION_AUTHORITY_NO_VIDEO_V5_VERSION, isDescribedJobAuthorityVersion,
  isSharingDescriptionAuthorityVersion } from "../../client/src/lib/siteSubmissionAuthority";
import { describedJobShares } from "./describedJob";
import { hasCurrentDescriptionAuthority } from "./descriptionAuthority";
import { JOB_PAGE_VERSIONS_BEFORE_SENT, buildLegalAcceptanceRecord, type ShownLegalVersions } from "../../client/src/lib/legalAcceptance";
import { listingSweepDueFields } from "./dueSweep";

import { JOB_SHARED_LISTING_VERSION } from "./taskListingDetails";
export { JOB_SHARED_LISTING_VERSION };

export interface JobSharedListing {
  enabled: true;
  details: ReturnType<typeof anonymizedOpportunityDraft>;
  consentVersion: typeof JOB_SHARED_LISTING_VERSION;
  approvedAtIso: string;
  wentLiveIso: string;
  /**
   * `terms_card`: an older job listed as its anonymized job card under the Terms it accepted (owner, 2026-12-02;
   * `olderJobCard.ts`), never as more.
   */
  approvedBy: "recording_statement" | "description_statement" | "terms_card";
  /** The recording statement the job is shared under, or null for a job shared by its description statement (v5) or its card. */
  recordingStatementVersion: string | null;
  /** Only for a job sent without a video: the description statement (v5, or v7 for a described job) it is shared under. */
  descriptionStatementVersion?: string;
  /** Only for `terms_card`: the Terms version whose card clause lists it (`TERMS_VERSIONS_WITH_JOB_CARD`). */
  termsVersion?: string;
  /** The job's thumbnail (`jobThumbnail.ts`): none when the listing is written; set once the frame is made. */
  thumbnailDigest: string | null;
  reviewRequired: false;
}

export function buildJobSharedListing(params: { taskStatement: string | null | undefined; atIso: string;
  recordingStatementVersion?: string; descriptionStatementVersion?: string;
  /** An older job's card under the Terms it accepted (`olderJobCard.ts`): that Terms version. */
  olderJobCardTermsVersion?: string }): JobSharedListing {
  const byDescription = Boolean(params.descriptionStatementVersion) && !params.recordingStatementVersion;
  return {
    enabled: true,
    details: anonymizedOpportunityDraft(params.taskStatement ?? ""),
    consentVersion: JOB_SHARED_LISTING_VERSION,
    approvedAtIso: params.atIso,
    wentLiveIso: params.atIso,
    ...(params.olderJobCardTermsVersion && !byDescription && !params.recordingStatementVersion
      ? { approvedBy: "terms_card" as const, recordingStatementVersion: null, termsVersion: params.olderJobCardTermsVersion }
      : byDescription
      ? { approvedBy: "description_statement" as const, recordingStatementVersion: null,
        descriptionStatementVersion: params.descriptionStatementVersion }
      : { approvedBy: "recording_statement" as const,
        recordingStatementVersion: params.recordingStatementVersion ?? RECORDING_RIGHTS_STATEMENT_V4_VERSION }),
    thumbnailDigest: null,
    reviewRequired: false,
  };
}

/** The job's listing record is the one written under recording v4 (not an older card or share). */
export function isJobSharedListing(record: unknown): boolean {
  const listing = (record as { public_task_listing?: Record<string, unknown> } | null)?.public_task_listing;
  return Boolean(listing) && listing!.consentVersion === JOB_SHARED_LISTING_VERSION && listing!.enabled === true;
}

/**
 * The listing record lists the job as its card only (`olderJobCard.ts`): written under the Terms' card clause, or under
 * description statement v5. A sharing statement agreed since replaces it with its own (`recordingConsentWrite`,
 * `describedConsentWrite`), so the record names what the job is shared under.
 */
export function isOlderJobCardListing(record: unknown): boolean {
  const listing = (record as { public_task_listing?: Record<string, unknown> } | null)?.public_task_listing;
  return isJobSharedListing(record) && (listing!.approvedBy === "terms_card"
    || (listing!.approvedBy === "description_statement" && listing!.descriptionStatementVersion === DESCRIPTION_AUTHORITY_NO_VIDEO_V5_VERSION));
}

/** The site accepted a sharing recording statement (v4 or later), granted and not withdrawn. */
export function recordingStatementShares(record: unknown): boolean {
  const attestation = (record as { request?: { consent_attestation?: Record<string, unknown> } } | null)?.request?.consent_attestation;
  return Boolean(attestation) && attestation!.granted === true && isSharingRecordingStatementVersion(attestation!.statement_version)
    && !attestation!.revoked_at_iso && !attestation!.withdrawn_at_iso;
}

/**
 * A job sent without a video under a sharing description statement (v5), granted and not withdrawn, that holds no
 * recording grant at all. A job that later records under an older recording statement is not shared by this.
 */
export function descriptionStatementShares(record: unknown): boolean {
  const request = (record as { request?: Record<string, any> } | null)?.request;
  return request?.buyerType === "site_operator" && request.consent_attestation == null
    && hasCurrentDescriptionAuthority(request.description_authority)
    && isSharingDescriptionAuthorityVersion(request.description_authority.statement_version);
}

/**
 * The job is shared under the current rule: a sharing statement accepted (a recording statement v4 or later, or a
 * described job's description authority v7, `describedJobShares`) and its listing record written.
 */
export function jobIsShared(record: unknown): boolean {
  return (recordingStatementShares(record) || describedJobShares(record)) && isJobSharedListing(record);
}

/**
 * What agreeing to the described-job statement (v7) on a job's page does to a stored job started without a video under an
 * older statement (`POST /api/site-task-brief/:token/description-consent`, owner 2026-11-29): v7 becomes the job's
 * description authority (the older one kept in `description_authority_earlier`), the listing record is written when
 * missing, and the current Terms and Privacy versions are recorded ("By posting, you agree to our Terms and Privacy
 * Policy"). Null when it cannot take v7: not a site's job, outside the United States, withdrawn, an internal test job, or
 * already under v7. Nothing about a video is recorded by it.
 */
export function describedConsentWrite(params: { record: Record<string, any>; atIso: string; taskStatement: string | null;
  /** The described-job statement pressed (`DESCRIBED_JOB_AUTHORITY_VERSIONS`), recorded as pressed; v7 when not given. */
  statementVersion?: string;
  /**
   * The Terms and Privacy versions the page showed, as `shownVersionsCount` accepted them (the route works them out); none
   * given: a page loaded before 2026-12-10.1 was released (`JOB_PAGE_VERSIONS_BEFORE_SENT`), never the newest version.
   */
  shown?: ShownLegalVersions | null })
  : Record<string, unknown> | null {
  const { record, atIso } = params;
  const statementVersion = params.statementVersion ?? DESCRIPTION_AUTHORITY_DESCRIBED_V7_VERSION;
  if (!isDescribedJobAuthorityVersion(statementVersion)) return null;
  const request = record?.request;
  if (request?.buyerType !== "site_operator" || request.capture_region !== "us" || record.capture_withdrawal
    || record.internal_test || isDescribedJobAuthorityVersion(request.description_authority?.statement_version)) return null;
  const attestation = request.consent_attestation;
  if (attestation && (attestation.revoked_at_iso || attestation.withdrawn_at_iso)) return null;
  const earlier = Array.isArray(request.description_authority_earlier) ? request.description_authority_earlier : [];
  const earlierTerms = Array.isArray(record.terms_acceptance_earlier) ? record.terms_acceptance_earlier : [];
  // The whole stored `request`, read in the same transaction, with the new authority: no other field of it changes.
  return {
    request: { ...request, description_authority: { granted: true, statement_version: statementVersion,
      recorded_at_iso: atIso, recorded_by: "signed_owner_link" },
      ...(request.description_authority ? { description_authority_earlier: [...earlier, request.description_authority] } : {}) },
    // The listing record, with the time its thumbnail and its site company research are first looked at (`dueSweep.ts`); an
    // older job's card listing is replaced by the full one once its site agrees (`olderJobCard.ts`).
    ...(isJobSharedListing(record) && !isOlderJobCardListing(record) ? {} : { public_task_listing: buildJobSharedListing({
      taskStatement: params.taskStatement, atIso, descriptionStatementVersion: statementVersion }), ...listingSweepDueFields(Date.parse(atIso)) }),
    terms_acceptance: buildLegalAcceptanceRecord({ acceptedAt: atIso, shown: params.shown ?? JOB_PAGE_VERSIONS_BEFORE_SENT }),
    ...(record.terms_acceptance ? { terms_acceptance_earlier: [...earlierTerms, record.terms_acceptance] } : {}),
  };
}

/**
 * What accepting a recording statement on the job page does to a stored job (`POST /api/self-capture/uploads/:token/recording-consent`).
 * - `granted`: the job had no recording grant; it now holds this one (and, under v4, is shared).
 * - `upgraded`: the job held an older grant, not withdrawn; v4 replaces it as the current grant, the older one is kept in
 *   `consent_attestation_earlier`, and the job is shared.
 * - `existing`: nothing to change (or, under v4, only a missing listing record is written).
 * - `held`: the job cannot take this grant (withdrawn, or no description authority to fill an absent grant).
 *
 * `request` is merged into the stored `request`; `listing` holds top-level fields written with `update`, so the listing
 * record replaces any older card whole and no older card detail survives inside it. The v4 sentence begins "By sending,
 * you agree to our Terms and Privacy Policy", so accepting it records the current Terms and Privacy versions on the job
 * (`terms_acceptance`), keeping the earlier acceptance in `terms_acceptance_earlier`. Under v4 that acceptance is written
 * with the listing record; v6 and v8 record it with every grant they record (`TERMS_WITH_EVERY_GRANT`).
 */
export type RecordingConsentWrite =
  | { outcome: "granted" | "upgraded" | "existing"; request: Record<string, unknown> | null; listing: Record<string, unknown> | null;
      /** A site-set pause from before sharing was the service (`workspace_task.paused`) is lifted with v4 (never for a withdrawn job). */
      unpause: boolean }
  | { outcome: "held" };

/**
 * The recording statements that record the current Terms and Privacy versions with every grant they record, not only with
 * a listing record they write: v8, the sentence at "Add a video" (owner, 2026-11-30; stress-test finding D-7), and v6, the
 * sentence "Add a video" shows while v8 is off (owner, 2026-11-29; finding D-07). Each begins "By …, you agree to our
 * Terms and Privacy Policy", and on a described job, which has its listing record from posting, it would otherwise record
 * no acceptance. Recorded as the described-job agreement records it (`describedConsentWrite`), with the start form's
 * recorder (`buildLegalAcceptanceRecord`). v4 keeps exactly what it records.
 */
const TERMS_WITH_EVERY_GRANT: readonly string[] = [RECORDING_RIGHTS_STATEMENT_V6_VERSION, RECORDING_RIGHTS_STATEMENT_V8_VERSION];

export function recordingConsentWrite(params: {
  record: Record<string, any>;
  statementVersion: string;
  atIso: string;
  taskStatement: string | null;
  /** Whether the stored grant is current (closed set, granted, not revoked). */
  hasCurrentGrant: boolean;
  /** Whether an absent grant may be filled (`canGrantInitialRecordingConsent`). */
  canGrantInitial: boolean;
  /** Whether the job's rights are withdrawn. */
  revoked: boolean;
  /**
   * The Terms and Privacy versions the page showed, as `shownVersionsCount` accepted them (the route works them out); none
   * given: a page loaded before 2026-12-10.1 was released (`JOB_PAGE_VERSIONS_BEFORE_SENT`), never the newest version.
   */
  shown?: ShownLegalVersions | null;
}): RecordingConsentWrite {
  const { record, statementVersion, atIso } = params;
  if (record?.request?.buyerType !== "site_operator" || params.revoked) return { outcome: "held" };
  const sharing = isSharingRecordingStatementVersion(statementVersion);
  const attestation = { granted: true, statement_version: statementVersion, recorded_at_iso: atIso, recorded_by: "signed_owner_link" };
  const unpause = sharing && record.workspace_task?.paused === true;
  const earlierTerms = Array.isArray(record.terms_acceptance_earlier) ? record.terms_acceptance_earlier : [];
  const termsAcceptance = { terms_acceptance: buildLegalAcceptanceRecord({ acceptedAt: atIso, shown: params.shown ?? JOB_PAGE_VERSIONS_BEFORE_SENT }),
    ...(record.terms_acceptance ? { terms_acceptance_earlier: [...earlierTerms, record.terms_acceptance] } : {}) };
  // A job listed as its card only (`olderJobCard.ts`) gets the listing record of the statement it now agrees to.
  const listing = sharing && (!isJobSharedListing(record) || isOlderJobCardListing(record))
    ? { public_task_listing: buildJobSharedListing({ taskStatement: params.taskStatement, atIso, recordingStatementVersion: statementVersion }),
      ...listingSweepDueFields(Date.parse(atIso)), summary_shared_notice: { owed: true }, ...termsAcceptance } : null;
  // What a recorded grant writes beside it: the listing record when missing (with the acceptance), else, under v6 and v8,
  // the acceptance alone. Nothing else of the job changes.
  const withGrant = listing ?? (TERMS_WITH_EVERY_GRANT.includes(statementVersion) ? termsAcceptance : null);
  if (params.hasCurrentGrant) {
    const stored = record.request.consent_attestation as Record<string, unknown>;
    // Not a sharing statement, or already under one: no second grant (a missing listing record is still written).
    if (!sharing || isSharingRecordingStatementVersion(stored.statement_version)) return { outcome: "existing", request: null, listing, unpause: unpause && listing !== null };
    const earlier = Array.isArray(record.request.consent_attestation_earlier) ? record.request.consent_attestation_earlier : [];
    return { outcome: "upgraded", request: { consent_attestation: attestation, consent_attestation_earlier: [...earlier, stored] }, listing: withGrant, unpause };
  }
  if (!params.canGrantInitial) return { outcome: "held" };
  return { outcome: "granted", request: { consent_attestation: attestation }, listing: withGrant, unpause };
}
