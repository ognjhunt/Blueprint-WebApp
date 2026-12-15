import { describe, expect, it } from "vitest";

import {
  DESCRIPTION_AUTHORITY_DESCRIBED_V11_VERSION,
  DESCRIPTION_AUTHORITY_NO_VIDEO_V5_VERSION,
  DESCRIPTION_AUTHORITY_NO_VIDEO_VERSION,
  DESCRIPTION_AUTHORITY_SAVED_V9_VERSION,
  isDescribedJobAuthorityVersion,
  isSharingDescriptionAuthorityVersion,
  DESCRIPTION_AUTHORITY_WITH_VIDEO_V4_VERSION,
  DESCRIPTION_AUTHORITY_WITH_VIDEO_V6_VERSION,
  DESCRIPTION_AUTHORITY_STATEMENT,
  DESCRIPTION_AUTHORITY_STATEMENTS,
  DESCRIPTION_AUTHORITY_VERSION,
  DESCRIPTION_AUTHORITY_VERSIONS,
  DESCRIPTION_AUTHORITY_WITH_VIDEO_VERSION,
  isDescriptionAuthorityVersion,
  publicPageStatementVersion,
} from "@/lib/siteSubmissionAuthority";
import { SITE_START_CONSENT_DESCRIBED_V10, SITE_START_CONSENT_DESCRIBED_V11, SITE_START_CONSENT_DESCRIBED_V7, SITE_START_CONSENT_NO_VIDEO, SITE_START_CONSENT_NO_VIDEO_V5, SITE_START_CONSENT_SAVED_V9, SITE_START_CONSENT_WITH_VIDEO, SITE_START_CONSENT_WITH_VIDEO_V4, SITE_START_CONSENT_WITH_VIDEO_V6 } from "@/lib/siteStartConsent";

/**
 * A stored description authority names the exact sentence the site saw where it pressed. The start form's one line
 * (owner, 2026-11-11) is two new versions; the v1 sentence stays valid for records made under it.
 */
describe("description authority statement", () => {
  it("pins each version to its exact sentence", () => {
    expect(DESCRIPTION_AUTHORITY_VERSION).toBe("2026-10-06.v1");
    expect(DESCRIPTION_AUTHORITY_STATEMENT).toBe("I am authorized to share this job description with Blueprint on behalf of the site.");
    expect(DESCRIPTION_AUTHORITY_WITH_VIDEO_VERSION).toBe("2026-11-11.v2");
    expect(DESCRIPTION_AUTHORITY_NO_VIDEO_VERSION).toBe("2026-11-11.v3");
    expect(DESCRIPTION_AUTHORITY_STATEMENTS).toEqual({
      "2026-10-06.v1": DESCRIPTION_AUTHORITY_STATEMENT,
      "2026-11-11.v2": SITE_START_CONSENT_WITH_VIDEO,
      "2026-11-11.v3": SITE_START_CONSENT_NO_VIDEO,
      "2026-11-12.v4": SITE_START_CONSENT_WITH_VIDEO_V4,
      "2026-11-12.v5": SITE_START_CONSENT_NO_VIDEO_V5,
      "2026-11-23.v6": SITE_START_CONSENT_WITH_VIDEO_V6,
      "2026-11-29.v7": SITE_START_CONSENT_DESCRIBED_V7,
      "2026-11-30.v9": SITE_START_CONSENT_SAVED_V9,
      "2026-12-08.v10": SITE_START_CONSENT_DESCRIBED_V10,
      "2026-12-15.v11": SITE_START_CONSENT_DESCRIBED_V11,
    });
    // The place a company sees (2026-11-23): with a video, the start form records v6, the same sentence as recording v6.
    expect(DESCRIPTION_AUTHORITY_WITH_VIDEO_V6_VERSION).toBe("2026-11-23.v6");
    // Sharing is the service (2026-11-12): the start form records these now.
    expect(DESCRIPTION_AUTHORITY_WITH_VIDEO_V4_VERSION).toBe("2026-11-12.v4");
    expect(DESCRIPTION_AUTHORITY_NO_VIDEO_V5_VERSION).toBe("2026-11-12.v5");
    expect(SITE_START_CONSENT_NO_VIDEO_V5).toBe("By continuing, you agree to our Terms and Privacy Policy and confirm you're allowed to share this job for the site. We share your job with robot deployment companies we've approved.");
    expect(SITE_START_CONSENT_NO_VIDEO_V5).not.toMatch(/film/);
    expect(SITE_START_CONSENT_WITH_VIDEO).toBe("By sending, you agree to our Terms and Privacy Policy and confirm you're allowed to film and share this site.");
    expect(SITE_START_CONSENT_NO_VIDEO).toBe("By continuing, you agree to our Terms and Privacy Policy and confirm you're allowed to share this job for the site.");
    // No filming claim where no video is sent.
    expect(SITE_START_CONSENT_NO_VIDEO).not.toMatch(/film/);
  });

  // A site outside the United States (owner, 2026-11-30; finding A-15): the v3 sentence, saying "By saving" for its button
  // "Save my job". It shares nothing, as v3 shares nothing: such a job is saved and never listed.
  it("pins v9, the saved-job line outside the United States, which means what v3 means", () => {
    expect(DESCRIPTION_AUTHORITY_SAVED_V9_VERSION).toBe("2026-11-30.v9");
    expect(SITE_START_CONSENT_SAVED_V9).toBe("By saving, you agree to our Terms and Privacy Policy and confirm you're allowed to share this job for the site.");
    expect(SITE_START_CONSENT_SAVED_V9.replace("By saving,", "By continuing,")).toBe(SITE_START_CONSENT_NO_VIDEO);
    expect(SITE_START_CONSENT_SAVED_V9).not.toMatch(/film/);
    for (const version of ["2026-11-11.v3", "2026-11-30.v9"]) {
      expect(isSharingDescriptionAuthorityVersion(version), version).toBe(false);
      expect(isDescribedJobAuthorityVersion(version), version).toBe(false);
    }
  });

  it("accepts exactly the ten versions", () => {
    expect(DESCRIPTION_AUTHORITY_VERSIONS).toEqual(["2026-10-06.v1", "2026-11-11.v2", "2026-11-11.v3", "2026-11-12.v4", "2026-11-12.v5", "2026-11-23.v6", "2026-11-29.v7", "2026-11-30.v9", "2026-12-08.v10", "2026-12-15.v11"]);
    for (const version of DESCRIPTION_AUTHORITY_VERSIONS) expect(isDescriptionAuthorityVersion(version)).toBe(true);
    for (const other of ["2026-10-06.v2", "2026-11-11.v4", "2026-11-12.v3", "2026-11-02.v2", " 2026-10-06.v1", "", null, undefined, 1]) {
      expect(isDescriptionAuthorityVersion(other)).toBe(false);
    }
  });

  // Public pages per job (owner, 2026-12-08): v10 is v7's line plus one sentence. It shares and commits what v7 does and,
  // with v11, is a statement under which a job gets a public page; v7 keeps its jobs, shared as before, with no page.
  it("pins v10, v7 plus the public-page sentence, as a statement that gives a job a public page", () => {
    expect(SITE_START_CONSENT_DESCRIBED_V10).toBe(`${SITE_START_CONSENT_DESCRIBED_V7} We also list your job on Blueprint's public jobs page, without your business's name, address or contact details.`);
    for (const version of ["2026-11-29.v7", "2026-12-08.v10"]) {
      expect(isDescribedJobAuthorityVersion(version), version).toBe(true);
      expect(isSharingDescriptionAuthorityVersion(version), version).toBe(true);
    }
    expect(publicPageStatementVersion("2026-12-08.v10")).toBe(true);
    for (const other of [...DESCRIPTION_AUTHORITY_VERSIONS.filter(version => version !== "2026-12-08.v10" && version !== "2026-12-15.v11"), "", null, undefined, 10])
      expect(publicPageStatementVersion(other), String(other)).toBe(false);
  });

  // Owner, 2026-12-15: "our public jobs page" for the name. v11 is v10 with that one word changed and grants exactly what v10
  // grants; v10 stays valid for the jobs posted under it.
  it("pins v11, v10 with \"our\" for the name, which grants exactly what v10 grants", () => {
    expect(DESCRIPTION_AUTHORITY_DESCRIBED_V11_VERSION).toBe("2026-12-15.v11");
    expect(SITE_START_CONSENT_DESCRIBED_V11).toBe(`${SITE_START_CONSENT_DESCRIBED_V7} We also list your job on our public jobs page, without your business's name, address or contact details.`);
    expect(SITE_START_CONSENT_DESCRIBED_V11).toBe(SITE_START_CONSENT_DESCRIBED_V10.replace("Blueprint's", "our"));
    expect(DESCRIPTION_AUTHORITY_STATEMENTS["2026-12-15.v11"]).toBe(SITE_START_CONSENT_DESCRIBED_V11);
    expect(isDescriptionAuthorityVersion("2026-12-15.v11")).toBe(true);
    for (const check of [isDescribedJobAuthorityVersion, isSharingDescriptionAuthorityVersion, publicPageStatementVersion]) {
      expect(check("2026-12-15.v11"), check.name).toBe(check("2026-12-08.v10"));
      expect(check("2026-12-15.v11"), check.name).toBe(true);
    }
    expect(SITE_START_CONSENT_DESCRIBED_V11).not.toMatch(/Blueprint/);
  });
});
