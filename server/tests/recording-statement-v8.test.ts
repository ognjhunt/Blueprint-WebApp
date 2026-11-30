// @vitest-environment node
/**
 * Recording statement 2026-11-30.v8, the sentence at "Add a video" (owner, 2026-11-30; stress-test finding D-6): the v6
 * sentence with the same meaning, saying the simulation is built "if a deployment company asks for one" and beginning
 * "By agreeing" to match its button. Every place that decides sharing from the recording statement treats it exactly as
 * v6: the job is shared with the same companies, with the same video, simulation and city and state, and nothing more.
 */
import { describe, expect, it, vi } from "vitest";

vi.mock("../../client/src/lib/firebaseAdmin", () => ({ dbAdmin: null, default: null }));
const { jobSharingOf } = await import("../utils/siteAnswer");
const { RECORDING_VERSIONS_THAT_SHARE, RECORDING_VERSION_PLACE_LEVEL, teamJobAccess } = await import("../utils/teamJobAccess");
const { buildJobSharedListing, jobIsShared, recordingConsentWrite, recordingStatementShares } = await import("../utils/jobSharedListing");
const { projectWebsiteCaptureRights } = await import("../utils/websiteCaptureRights");
const { hasCurrentRecordingConsent } = await import("../utils/recordingConsent");

const V6 = "2026-11-23.v6";
const V8 = "2026-11-30.v8";
const AT = "2026-11-30T10:00:00.000Z";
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
