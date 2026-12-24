// @vitest-environment node
/**
 * Recording statement 2026-12-24.v12 (owner, 2026-12-24: "Switch simulation off"): v8, the sentence at "Add a video", without
 * its clause on a simulation. Every place that decides sharing from the recording statement treats it as v8: the job is
 * shared with the same companies, with the same video and city and state. It is shown nowhere until the owner approves it and
 * the Pipeline lists it (`ADD_VIDEO_STATEMENT_V12`); the server already accepts it, as it did v8.
 */
import { describe, expect, it, vi } from "vitest";

vi.mock("../../client/src/lib/firebaseAdmin", () => ({ dbAdmin: null, default: null }));
const { jobSharingOf } = await import("../utils/siteAnswer");
const { RECORDING_VERSIONS_THAT_SHARE, RECORDING_VERSION_PLACE_LEVEL, teamJobAccess } = await import("../utils/teamJobAccess");
const { buildJobSharedListing, jobIsShared, recordingConsentWrite, recordingStatementShares } = await import("../utils/jobSharedListing");
const { projectWebsiteCaptureRights } = await import("../utils/websiteCaptureRights");
const { hasCurrentRecordingConsent } = await import("../utils/recordingConsent");
const { PRIVACY_VERSION, TERMS_VERSION } = await import("../../client/src/lib/legalAcceptance");

const V8 = "2026-11-30.v8";
const V12 = "2026-12-24.v12";
// In the past, so a grant recorded at it is current for every reader that checks the time.
const AT = "2026-11-30T20:00:00.000Z";
const grant = (version: string, extra: Record<string, unknown> = {}) => ({ granted: true, statement_version: version, recorded_at_iso: AT, ...extra });

/** A video job shared under `version`, as the recording-consent route leaves it. */
function sharedUnder(version: string, extra: Record<string, unknown> = {}, request: Record<string, unknown> = {}) {
  return { request: { buyerType: "site_operator", capture_region: "us", consent_attestation: grant(version), ...request },
    public_task_listing: buildJobSharedListing({ taskStatement: "Move totes between two stations", atIso: AT, recordingStatementVersion: version }),
    capture_privacy_screen: { proceeded: true, eligibility: "eligible" }, ...extra };
}

/** The same value with every v12 written as v8: what a v12 job must read as. */
const asV8 = (value: unknown) => JSON.parse(JSON.stringify(value ?? null).replaceAll(V12, V8));

describe("recording statement v12 shares the job as v8 does", () => {
  it("is in every set of versions that share, at the place level of v8, and stands until it is withdrawn", () => {
    expect(RECORDING_VERSIONS_THAT_SHARE).toEqual(expect.arrayContaining([V8, V12]));
    expect(RECORDING_VERSION_PLACE_LEVEL[V12]).toBe(RECORDING_VERSION_PLACE_LEVEL[V8]);
    expect(hasCurrentRecordingConsent(grant(V12))).toBe(true);
    expect(hasCurrentRecordingConsent(grant(V12, { withdrawn_at_iso: AT }))).toBe(false);
    expect(asV8(projectWebsiteCaptureRights(sharedUnder(V12)))).toEqual(projectWebsiteCaptureRights(sharedUnder(V8)));
  });

  it.each([
    ["listed", {}, {}],
    ["withdrawn", { consent_revoked: true, capture_withdrawal: { state: "uploads_stopped_cleanup_pending" } }, {}],
    ["withdrawn on its grant", {}, { consent_attestation: grant(V12, { withdrawn_at_iso: AT }) }],
    ["held by Fullshift", { operator_listing_hold: { held: true, atIso: AT, by: "admin-1" } }, {}],
    ["closed by the site", { website_run_closures: { "walkthrough-1": { closed_at_iso: AT } } }, {}],
    ["without its listing record", { public_task_listing: undefined }, {}],
    ["outside the United States", {}, { capture_region: "non_us" }],
  ])("reads a v12 job %s as the same v8 job", (_name, extra, request) => {
    const v12 = sharedUnder(V12, extra, request);
    const v8 = asV8(v12);
    expect(teamJobAccess(v12)).toEqual(teamJobAccess(v8));
    expect(asV8(jobSharingOf(v12))).toEqual(jobSharingOf(v8));
    expect(recordingStatementShares(v12)).toBe(recordingStatementShares(v8));
    expect(jobIsShared(v12)).toBe(jobIsShared(v8));
  });

  it("is listed under the video rule, and closed once withdrawn", () => {
    expect(teamJobAccess(sharedUnder(V12))).toMatchObject({ listed: true });
    expect(teamJobAccess(sharedUnder(V12, { consent_revoked: true }))).toMatchObject({ listed: false });
  });
});

describe("agreeing to v12", () => {
  const base = { hasCurrentGrant: false, canGrantInitial: true, revoked: false, atIso: AT, taskStatement: "Move totes" };
  const posted = { accepted_terms: true, terms_version: "2026-11-23.4", privacy_version: "2026-11-23.2", accepted_at: "2026-11-29T09:00:00.000Z" };
  const described = { request: { buyerType: "site_operator", capture_region: "us", consent_attestation: null, description_authority: grant("2026-11-29.v7") },
    public_task_listing: buildJobSharedListing({ taskStatement: "Move totes", atIso: AT, descriptionStatementVersion: "2026-11-29.v7" }), terms_acceptance: posted };

  it("on a described job, records the grant and the Terms and Privacy acceptance its sentence states, as v8 does", () => {
    const write = recordingConsentWrite({ ...base, record: described, statementVersion: V12 });
    expect(write).toMatchObject({ outcome: "granted", request: { consent_attestation: { statement_version: V12 } },
      listing: { terms_acceptance: { terms_version: TERMS_VERSION, privacy_version: PRIVACY_VERSION, accepted_at: AT }, terms_acceptance_earlier: [posted] } });
    expect(asV8(write)).toEqual(recordingConsentWrite({ ...base, record: described, statementVersion: V8 }));
  });

  it("on a job under an older statement, replaces it as v8 does and keeps the older grant", () => {
    const older = { request: { buyerType: "site_operator", consent_attestation: grant("2026-11-11.v3") } };
    const write = recordingConsentWrite({ ...base, hasCurrentGrant: true, record: older, statementVersion: V12 });
    expect(write).toMatchObject({ outcome: "upgraded", request: { consent_attestation_earlier: [grant("2026-11-11.v3")] },
      listing: { public_task_listing: { recordingStatementVersion: V12 } } });
    expect(asV8(write)).toEqual(recordingConsentWrite({ ...base, hasCurrentGrant: true, record: older, statementVersion: V8 }));
  });

  it("asks nothing new of a site that agreed before: over v4, v6 or v8 it records nothing, and v8 over it neither", () => {
    for (const [stored, pressed] of [["2026-11-12.v4", V12], ["2026-11-23.v6", V12], [V8, V12], [V12, V8], [V12, V12]])
      expect(recordingConsentWrite({ ...base, hasCurrentGrant: true, canGrantInitial: false, record: sharedUnder(stored), statementVersion: pressed }),
        `${stored} then ${pressed}`).toEqual({ outcome: "existing", request: null, listing: null, unpause: false });
  });

  it("never lifts a withdrawal", () => {
    expect(recordingConsentWrite({ ...base, record: described, statementVersion: V12, revoked: true })).toEqual({ outcome: "held" });
  });
});
