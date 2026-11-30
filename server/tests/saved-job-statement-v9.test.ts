// @vitest-environment node
/**
 * Description statement 2026-11-30.v9, the line under "Save my job" for a site outside the United States (owner,
 * 2026-11-30; stress-test finding A-15): the v3 sentence saying "By saving" for the press it records. A job saved under it
 * is read exactly as the same job under v3: saved, never listed, offered no sharing agreement while it is outside the
 * United States, and shown to no company.
 */
import { describe, expect, it, vi } from "vitest";

vi.mock("../../client/src/lib/firebaseAdmin", () => ({ dbAdmin: null, default: null }));
const { jobSharingOf } = await import("../utils/siteAnswer");
const { teamJobAccess } = await import("../utils/teamJobAccess");
const { describedConsentWrite, descriptionStatementShares, jobIsShared } = await import("../utils/jobSharedListing");
const { describedJobShares, postedAsDescribedJob } = await import("../utils/describedJob");
const { canGrantInitialRecordingConsent } = await import("../utils/descriptionAuthority");

const V3 = "2026-11-11.v3";
const V9 = "2026-11-30.v9";
const AT = "2026-11-29T20:00:00.000Z";

function savedUnder(version: string, request: Record<string, unknown> = {}, extra: Record<string, unknown> = {}) {
  return { request: { buyerType: "site_operator", capture_mode: "self_capture", capture_region: "non_us", consent_attestation: null,
    description_authority: { granted: true, statement_version: version, recorded_at_iso: AT }, ...request }, ...extra };
}
const asV3 = (value: unknown) => JSON.parse(JSON.stringify(value ?? null).replaceAll(V9, V3));

describe("a job saved under v9 is read as the same job under v3", () => {
  it.each([
    ["outside the United States", {}, {}],
    ["outside the United States, proven by its emailed link", {}, { poster_email_proof: { key: `e1-${"a".repeat(64)}`, proven_at_iso: AT },
      poster_email_key: `e1-${"a".repeat(64)}` }],
    ["sent by hand from the United States", { capture_region: "us" }, {}],
  ])("%s", (_name, request, extra) => {
    const v9 = savedUnder(V9, request, extra);
    const v3 = asV3(v9);
    expect(teamJobAccess(v9)).toEqual(teamJobAccess(v3));
    expect(teamJobAccess(v9).listed).toBe(false);
    expect(jobSharingOf(v9)).toEqual(jobSharingOf(v3));
    expect(jobIsShared(v9)).toBe(false);
    expect(descriptionStatementShares(v9)).toBe(descriptionStatementShares(v3));
    expect(describedJobShares(v9)).toBe(false);
    expect(postedAsDescribedJob(v9)).toBe(false);
    expect(canGrantInitialRecordingConsent(v9)).toBe(canGrantInitialRecordingConsent(v3));
    // From inside the United States a job saved under either may take a recording agreement on its page.
    expect(canGrantInitialRecordingConsent(v9)).toBe(v9.request.capture_region === "us");
    // The page's described-job agreement (v7): refused outside the United States, offered from inside it, as under v3.
    expect(asV3(describedConsentWrite({ record: v9, atIso: AT, taskStatement: "Move totes" })))
      .toEqual(describedConsentWrite({ record: v3, atIso: AT, taskStatement: "Move totes" }));
  });

  it("outside the United States: never listed, no sharing agreement offered, and no described-job agreement", () => {
    const v9 = savedUnder(V9);
    expect(teamJobAccess(v9)).toMatchObject({ listed: false });
    expect(canGrantInitialRecordingConsent(v9)).toBe(false);
    expect(describedConsentWrite({ record: v9, atIso: AT, taskStatement: "Move totes" })).toBeNull();
  });
});
