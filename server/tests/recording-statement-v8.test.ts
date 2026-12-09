// @vitest-environment node
/**
 * Recording statement 2026-11-30.v8, the sentence at "Add a video" (owner, 2026-11-30; stress-test finding D-6): the v6
 * sentence with the same meaning, saying the simulation is built "if a deployment company asks for one" and beginning
 * "By continuing" for its button, "Agree and continue". Every place that decides sharing from the recording statement
 * treats it exactly as v6: the job is shared with the same companies, with the same video, simulation and city and
 * state, and nothing more.
 */
import { describe, expect, it, vi } from "vitest";

vi.mock("../../client/src/lib/firebaseAdmin", () => ({ dbAdmin: null, default: null }));
const { jobSharingOf } = await import("../utils/siteAnswer");
const { RECORDING_VERSIONS_THAT_SHARE, RECORDING_VERSION_PLACE_LEVEL, teamJobAccess } = await import("../utils/teamJobAccess");
const { buildJobSharedListing, jobIsShared, recordingConsentWrite, recordingStatementShares } = await import("../utils/jobSharedListing");
const { projectWebsiteCaptureRights } = await import("../utils/websiteCaptureRights");
const { hasCurrentRecordingConsent } = await import("../utils/recordingConsent");
const { PRIVACY_VERSION, TERMS_VERSION } = await import("../../client/src/lib/legalAcceptance");
const { RECORDING_RIGHTS_STATEMENT_V6, RECORDING_RIGHTS_STATEMENT_V8 } = await import("../../client/src/lib/recordingRightsStatement");

const V6 = "2026-11-23.v6";
const V8 = "2026-11-30.v8";
// In the past, so a grant recorded at it is current for every reader that checks the time.
const AT = "2026-11-29T20:00:00.000Z";
const grant = (version: string, extra: Record<string, unknown> = {}) => ({ granted: true, statement_version: version, recorded_at_iso: AT, ...extra });

/** A video job shared under `version`, as the recording-consent route leaves it. */
function sharedUnder(version: string, extra: Record<string, unknown> = {}, request: Record<string, unknown> = {}) {
  return { request: { buyerType: "site_operator", capture_region: "us", consent_attestation: grant(version), ...request },
    public_task_listing: buildJobSharedListing({ taskStatement: "Move totes between two stations", atIso: AT, recordingStatementVersion: version }),
    capture_privacy_screen: { proceeded: true, eligibility: "eligible" }, ...extra };
}

/** The same value with every v8 written as v6: what a v8 job must read as. */
const asV6 = (value: unknown) => JSON.parse(JSON.stringify(value ?? null).replaceAll(V8, V6));

describe("recording statement v8 shares exactly as v6", () => {
  it("is in every set of versions that share, at the place level of v6, and grants the same rights", () => {
    expect(RECORDING_VERSIONS_THAT_SHARE).toContain(V8);
    expect(RECORDING_VERSIONS_THAT_SHARE).toContain(V6);
    expect(RECORDING_VERSION_PLACE_LEVEL[V8]).toBe(RECORDING_VERSION_PLACE_LEVEL[V6]);
    expect(hasCurrentRecordingConsent(grant(V8), Date.parse(AT) + 1)).toBe(true);
    expect(hasCurrentRecordingConsent(grant(V8))).toBe(true);
    expect(projectWebsiteCaptureRights(sharedUnder(V8))).toMatchObject({ derived_scene_generation_allowed: true, consent_status: "granted",
      statement_version: V8 });
    expect(asV6(projectWebsiteCaptureRights(sharedUnder(V8)))).toEqual(projectWebsiteCaptureRights(sharedUnder(V6)));
  });

  it.each([
    ["listed", {}, {}],
    ["withdrawn", { consent_revoked: true, capture_withdrawal: { state: "uploads_stopped_cleanup_pending" } }, {}],
    ["withdrawn on its grant", {}, { consent_attestation: grant(V8, { withdrawn_at_iso: AT }) }],
    ["held by Blueprint", { operator_listing_hold: { held: true, atIso: AT, by: "admin-1" } }, {}],
    ["closed by the site", { website_run_closures: { "walkthrough-1": { closed_at_iso: AT } } }, {}],
    ["without its listing record", { public_task_listing: undefined }, {}],
    ["an internal test job", { internal_test: { label: "fixture", footage_id: "f-1" } }, {}],
    ["outside the United States", {}, { capture_region: "non_us" }],
  ])("reads a v8 job %s as the same v6 job", (_name, extra, request) => {
    const v8 = sharedUnder(V8, extra, request);
    const v6 = asV6(v8);
    expect(teamJobAccess(v8)).toEqual(teamJobAccess(v6));
    expect(asV6(jobSharingOf(v8))).toEqual(jobSharingOf(v6));
    expect(recordingStatementShares(v8)).toBe(recordingStatementShares(v6));
    expect(jobIsShared(v8)).toBe(jobIsShared(v6));
  });

  it("is listed under the video rule, as v6 is", () => {
    expect(teamJobAccess(sharedUnder(V8))).toMatchObject({ listed: true });
    expect(recordingStatementShares(sharedUnder(V8))).toBe(true);
  });

  it("agreed on the job page, records what v6 records, with its own version", () => {
    const base = { hasCurrentGrant: false, canGrantInitial: true, revoked: false, atIso: AT, taskStatement: "Move totes" };
    // A job with no recording grant and no listing record yet (a job started without a video before 2026-11-29).
    const fresh = { request: { buyerType: "site_operator", description_authority: grant("2026-10-06.v1"), consent_attestation: null } };
    const first = recordingConsentWrite({ ...base, record: fresh, statementVersion: V8 });
    expect(first).toMatchObject({ outcome: "granted", request: { consent_attestation: { statement_version: V8 } },
      listing: { public_task_listing: { recordingStatementVersion: V8 } } });
    expect(asV6(first)).toEqual(recordingConsentWrite({ ...base, record: fresh, statementVersion: V6 }));
    // A job under an older statement: v8 replaces it as v6 would, the older grant kept.
    const older = { request: { buyerType: "site_operator", consent_attestation: grant("2026-11-11.v3") } };
    const upgraded = recordingConsentWrite({ ...base, hasCurrentGrant: true, record: older, statementVersion: V8 });
    expect(upgraded).toMatchObject({ outcome: "upgraded", request: { consent_attestation_earlier: [grant("2026-11-11.v3")] } });
    expect(asV6(upgraded)).toEqual(recordingConsentWrite({ ...base, hasCurrentGrant: true, record: older, statementVersion: V6 }));
  });

  it("never stacks on another sharing statement: v8 over v6, or v6 over v8, records nothing new", () => {
    const base = { hasCurrentGrant: true, canGrantInitial: false, revoked: false, atIso: AT, taskStatement: "Move totes" };
    for (const [stored, pressed] of [[V6, V8], [V8, V6], ["2026-11-12.v4", V8], [V8, V8]]) {
      const write = recordingConsentWrite({ ...base, record: sharedUnder(stored), statementVersion: pressed });
      expect(write, `${stored} then ${pressed}`).toEqual({ outcome: "existing", request: null, listing: null, unpause: false });
    }
  });
});

/**
 * Finding D-7 (owner, 2026-11-30): v8 begins "By continuing, you agree to our Terms and Privacy Policy", so agreeing to it
 * on a described job records the current Terms and Privacy versions on the job, with the recorder the start form and
 * the described-job agreement use (`buildLegalAcceptanceRecord`), the earlier acceptance kept in
 * `terms_acceptance_earlier`. A described job already has its listing record, which is why v6, which records the
 * acceptance only with the listing record it writes, recorded none there. v6 keeps exactly what it records.
 */
describe("agreeing to v8 on a described job records the Terms and Privacy acceptance its sentence states", () => {
  const POSTED = "2026-11-29T09:00:00.000Z";
  const postedTerms = { accepted_terms: true, terms_version: "2026-11-23.4", privacy_version: "2026-11-23.2", terms_url: "/terms",
    privacy_url: "/privacy", accepted_at: POSTED, accepted_from_ip_hash: "posted-ip-hash" };
  const described = (extra: Record<string, unknown> = {}) => ({
    request: { buyerType: "site_operator", capture_region: "us", consent_attestation: null,
      description_authority: grant("2026-11-29.v7", { recorded_at_iso: POSTED }) },
    public_task_listing: buildJobSharedListing({ taskStatement: "Move totes", atIso: POSTED, descriptionStatementVersion: "2026-11-29.v7" }),
    terms_acceptance: postedTerms, ...extra });
  // The page showed the current Terms and Privacy Policy, and sent them with the press.
  const press = (record: Record<string, any>, statementVersion: string) => recordingConsentWrite({ record, statementVersion, atIso: AT,
    taskStatement: "Move totes", hasCurrentGrant: false, canGrantInitial: true, revoked: false,
    shown: { terms_version: TERMS_VERSION, privacy_version: PRIVACY_VERSION } });

  it("says so in its sentence, as v6's does", () => {
    for (const sentence of [RECORDING_RIGHTS_STATEMENT_V8, RECORDING_RIGHTS_STATEMENT_V6]) expect(sentence).toMatch(/, you agree to our Terms and Privacy Policy /);
  });

  it("records the grant and the current acceptance, keeps the earlier one, and leaves the listing record alone", () => {
    const write = press(described(), V8);
    expect(write).toEqual({ outcome: "granted", unpause: false,
      request: { consent_attestation: { granted: true, statement_version: V8, recorded_at_iso: AT, recorded_by: "signed_owner_link" } },
      listing: { terms_acceptance: { accepted_terms: true, terms_version: TERMS_VERSION, privacy_version: PRIVACY_VERSION, terms_url: "/terms",
        privacy_url: "/privacy", accepted_at: AT, accepted_from_ip_hash: null }, terms_acceptance_earlier: [postedTerms] } });
    // A job that held earlier acceptances keeps all of them, oldest first.
    const older = { ...postedTerms, terms_version: "2026-11-12.2", privacy_version: "2026-11-12.2" };
    expect(press(described({ terms_acceptance_earlier: [older] }), V8)).toMatchObject({ listing: { terms_acceptance_earlier: [older, postedTerms] } });
    // With no acceptance on the job there is nothing earlier to keep.
    const none = press(described({ terms_acceptance: undefined }), V8);
    expect(none.outcome === "held" ? null : none.listing).toEqual({ terms_acceptance: expect.objectContaining({ terms_version: TERMS_VERSION, accepted_at: AT }) });
  });

  it("records 2026-12-09.1, never the newest version, for a press that sends no versions (a page loaded before 2026-12-10.1)", async () => {
    const { describedConsentWrite } = await import("../utils/jobSharedListing");
    const bare = recordingConsentWrite({ record: described(), statementVersion: V8, atIso: AT, taskStatement: "Move totes",
      hasCurrentGrant: false, canGrantInitial: true, revoked: false });
    expect(bare.outcome === "held" ? null : bare.listing?.terms_acceptance).toMatchObject({ terms_version: "2026-12-09.1", privacy_version: "2026-12-09.1" });
    const job = { request: { buyerType: "site_operator", capture_region: "us", consent_attestation: null }, terms_acceptance: postedTerms };
    expect(describedConsentWrite({ record: job, atIso: AT, taskStatement: "Move totes" })?.terms_acceptance)
      .toMatchObject({ terms_version: "2026-12-09.1", privacy_version: "2026-12-09.1" });
  });

  // Finding D-07 (owner, 2026-11-29): v6 begins "By sending, you agree to our Terms and Privacy Policy" too, and it is the
  // sentence "Add a video" shows while v8 is off, so on a described job it records the same acceptance v8 records.
  it("is what v6 records there, the acceptance included", () => {
    const v8 = press(described(), V8);
    const v6 = press(described(), V6);
    expect(v6).toEqual({ outcome: "granted", unpause: false,
      request: { consent_attestation: { granted: true, statement_version: V6, recorded_at_iso: AT, recorded_by: "signed_owner_link" } },
      listing: { terms_acceptance: { accepted_terms: true, terms_version: TERMS_VERSION, privacy_version: PRIVACY_VERSION, terms_url: "/terms",
        privacy_url: "/privacy", accepted_at: AT, accepted_from_ip_hash: null }, terms_acceptance_earlier: [postedTerms] } });
    expect(asV6(v8)).toEqual(v6);
  });

  it("on a job with no listing record yet, records what v6 records: the listing record and the acceptance once", () => {
    const fresh = described({ public_task_listing: undefined });
    const v8 = press(fresh, V8);
    expect(asV6(v8)).toEqual(press(fresh, V6));
    expect(v8).toMatchObject({ listing: { public_task_listing: { recordingStatementVersion: V8 }, terms_acceptance: { accepted_at: AT },
      terms_acceptance_earlier: [postedTerms] } });
  });

  it("records nothing when the press records no grant: a job already under a sharing statement, or one that cannot take it", () => {
    const underV6 = described({ request: { ...described().request, consent_attestation: grant(V6) } });
    expect(recordingConsentWrite({ record: underV6, statementVersion: V8, atIso: AT, taskStatement: null, hasCurrentGrant: true,
      canGrantInitial: false, revoked: false })).toEqual({ outcome: "existing", request: null, listing: null, unpause: false });
    expect(recordingConsentWrite({ record: described(), statementVersion: V8, atIso: AT, taskStatement: null, hasCurrentGrant: false,
      canGrantInitial: false, revoked: false })).toEqual({ outcome: "held" });
    expect(recordingConsentWrite({ record: described(), statementVersion: V8, atIso: AT, taskStatement: null, hasCurrentGrant: false,
      canGrantInitial: true, revoked: true })).toEqual({ outcome: "held" });
  });
});
