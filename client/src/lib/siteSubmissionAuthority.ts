import { SITE_START_CONSENT_DESCRIBED_V10, SITE_START_CONSENT_DESCRIBED_V11, SITE_START_CONSENT_DESCRIBED_V7, SITE_START_CONSENT_NO_VIDEO, SITE_START_CONSENT_NO_VIDEO_V5, SITE_START_CONSENT_SAVED_V9, SITE_START_CONSENT_WITH_VIDEO, SITE_START_CONSENT_WITH_VIDEO_V4, SITE_START_CONSENT_WITH_VIDEO_V6 } from "./siteStartConsent";

/** Sharing a job description grants no recording, listing or fee authority. */
export const DESCRIPTION_AUTHORITY_VERSION = "2026-10-06.v1";
export const DESCRIPTION_AUTHORITY_STATEMENT =
  "I am authorized to share this job description with Blueprint on behalf of the site.";

/**
 * The start form's one-line consent (2026-11-11), recorded as the description authority the site gave: one version
 * for the line under "Send video" and one for the line where no video is sent. The full statement above is shown,
 * word for word, under "What you're agreeing to". Records made under v1 stay valid.
 */
export const DESCRIPTION_AUTHORITY_WITH_VIDEO_VERSION = "2026-11-11.v2";
export const DESCRIPTION_AUTHORITY_NO_VIDEO_VERSION = "2026-11-11.v3";
/**
 * Sharing is the service (owner, 2026-11-12): the start form records these from now on. With a video, the same sentence
 * as recording rights v4; without one, its own sentence. The two above stay as records.
 */
export const DESCRIPTION_AUTHORITY_WITH_VIDEO_V4_VERSION = "2026-11-12.v4";
export const DESCRIPTION_AUTHORITY_NO_VIDEO_V5_VERSION = "2026-11-12.v5";
/** With a video, from 2026-11-23: the same sentence as recording rights v6, which names the city and state. v4 stays as a record. */
export const DESCRIPTION_AUTHORITY_WITH_VIDEO_V6_VERSION = "2026-11-23.v6";
/**
 * A job posted by describing it (owner, 2026-11-29): the sentence under "Post my job" (`SITE_START_CONSENT_DESCRIBED_V7`),
 * which names the job, the site's answers and the city and state. The only statement under which a job with no video is
 * shown to companies (`describedJobShares`). v3 and v5 stay as records; a job under them is listed once its site agrees
 * to this one on its job page.
 */
export const DESCRIPTION_AUTHORITY_DESCRIBED_V7_VERSION = "2026-11-29.v7";
/**
 * A site outside the United States (owner, 2026-11-30; finding A-15): the sentence under "Save my job"
 * (`SITE_START_CONSENT_SAVED_V9`), v3's sentence saying "By saving". It shares nothing, as v3 shares nothing: in no
 * sharing set below, and never the described-job statement. v3 stays valid for the jobs saved under it.
 */
export const DESCRIPTION_AUTHORITY_SAVED_V9_VERSION = "2026-11-30.v9";

/**
 * The described-job statement with its public-page sentence (owner, 2026-12-08): the line under "Post my job" for a site in
 * the United States from 2026-12-08 until 2026-12-15 (`SITE_START_CONSENT_DESCRIBED_V10`). It shares and commits exactly
 * what v7 does, and also lists the job on the public jobs page with the site's identity removed. With v11, one of the
 * versions under which a job gets a public page (`PUBLIC_PAGE_AUTHORITY_VERSIONS`). Stays valid: a job posted under it
 * keeps its sharing and its public page. v7 stays valid and is shared as before, with no public page.
 */
export const DESCRIPTION_AUTHORITY_DESCRIBED_V10_VERSION = "2026-12-08.v10";
/**
 * The same statement with the name taken out (owner, 2026-12-15: "our public jobs page" rather than the old brand's name;
 * `SITE_START_CONSENT_DESCRIBED_V11`): the line under "Post my job" for a site in the United States from now on. It grants
 * exactly what v10 grants. v10 stays valid as the record of what earlier sites agreed to; nobody is asked to agree again.
 */
export const DESCRIPTION_AUTHORITY_DESCRIBED_V11_VERSION = "2026-12-15.v11";

/** Every version a stored or submitted description authority may name, and no other. */
export const DESCRIPTION_AUTHORITY_VERSIONS = [
  DESCRIPTION_AUTHORITY_VERSION, DESCRIPTION_AUTHORITY_WITH_VIDEO_VERSION, DESCRIPTION_AUTHORITY_NO_VIDEO_VERSION,
  DESCRIPTION_AUTHORITY_WITH_VIDEO_V4_VERSION, DESCRIPTION_AUTHORITY_NO_VIDEO_V5_VERSION, DESCRIPTION_AUTHORITY_WITH_VIDEO_V6_VERSION,
  DESCRIPTION_AUTHORITY_DESCRIBED_V7_VERSION, DESCRIPTION_AUTHORITY_SAVED_V9_VERSION, DESCRIPTION_AUTHORITY_DESCRIBED_V10_VERSION,
  DESCRIPTION_AUTHORITY_DESCRIBED_V11_VERSION,
] as const;
export type DescriptionAuthorityVersion = (typeof DESCRIPTION_AUTHORITY_VERSIONS)[number];

/** The exact sentence each version recorded. */
export const DESCRIPTION_AUTHORITY_STATEMENTS: Readonly<Record<DescriptionAuthorityVersion, string>> = {
  [DESCRIPTION_AUTHORITY_VERSION]: DESCRIPTION_AUTHORITY_STATEMENT,
  [DESCRIPTION_AUTHORITY_WITH_VIDEO_VERSION]: SITE_START_CONSENT_WITH_VIDEO,
  [DESCRIPTION_AUTHORITY_NO_VIDEO_VERSION]: SITE_START_CONSENT_NO_VIDEO,
  [DESCRIPTION_AUTHORITY_WITH_VIDEO_V4_VERSION]: SITE_START_CONSENT_WITH_VIDEO_V4,
  [DESCRIPTION_AUTHORITY_NO_VIDEO_V5_VERSION]: SITE_START_CONSENT_NO_VIDEO_V5,
  [DESCRIPTION_AUTHORITY_WITH_VIDEO_V6_VERSION]: SITE_START_CONSENT_WITH_VIDEO_V6,
  [DESCRIPTION_AUTHORITY_DESCRIBED_V7_VERSION]: SITE_START_CONSENT_DESCRIBED_V7,
  [DESCRIPTION_AUTHORITY_SAVED_V9_VERSION]: SITE_START_CONSENT_SAVED_V9,
  [DESCRIPTION_AUTHORITY_DESCRIBED_V10_VERSION]: SITE_START_CONSENT_DESCRIBED_V10,
  [DESCRIPTION_AUTHORITY_DESCRIBED_V11_VERSION]: SITE_START_CONSENT_DESCRIBED_V11,
};

export function isDescriptionAuthorityVersion(value: unknown): value is DescriptionAuthorityVersion {
  return typeof value === "string" && (DESCRIPTION_AUTHORITY_VERSIONS as readonly string[]).includes(value);
}

/**
 * The description authority whose sentence says the job is shared with approved deployment companies when no video is
 * sent: v5 ("We share your job with robot deployment companies we've approved."). Such a job is listed with no video yet.
 */
export const SHARING_DESCRIPTION_AUTHORITY_VERSIONS: readonly DescriptionAuthorityVersion[] = [DESCRIPTION_AUTHORITY_NO_VIDEO_V5_VERSION,
  DESCRIPTION_AUTHORITY_DESCRIBED_V7_VERSION, DESCRIPTION_AUTHORITY_DESCRIBED_V10_VERSION, DESCRIPTION_AUTHORITY_DESCRIBED_V11_VERSION];

export function isSharingDescriptionAuthorityVersion(value: unknown): boolean {
  return typeof value === "string" && (SHARING_DESCRIPTION_AUTHORITY_VERSIONS as readonly string[]).includes(value);
}

/**
 * The described-job statements in force (owner, 2026-12-02: a press agrees to the words shown): the description
 * authorities that list a job with no video, with its answers and its city and state (owner, 2026-11-29), and the
 * versions the start form's "Post my job" and an older job's agreement on its page may record. Today v7, v10 and v11. A change
 * of words that shares and commits the same adds its version here, so a page opened under v7 still posts, and is
 * recorded under v7.
 */
export const DESCRIBED_JOB_AUTHORITY_VERSIONS = [DESCRIPTION_AUTHORITY_DESCRIBED_V7_VERSION, DESCRIPTION_AUTHORITY_DESCRIBED_V10_VERSION,
  DESCRIPTION_AUTHORITY_DESCRIBED_V11_VERSION] as const;

/** The description authority that also lists the job on the public jobs page (owner, 2026-12-08): v10, and v11 (owner, 2026-12-15), which grants the same. */
export const PUBLIC_PAGE_AUTHORITY_VERSIONS = [DESCRIPTION_AUTHORITY_DESCRIBED_V10_VERSION, DESCRIPTION_AUTHORITY_DESCRIBED_V11_VERSION] as const;

/** Whether the statement a job was posted under says it is listed on the public jobs page. */
export function publicPageStatementVersion(value: unknown): boolean {
  return typeof value === "string" && (PUBLIC_PAGE_AUTHORITY_VERSIONS as readonly string[]).includes(value);
}

/** A description authority that lists a job with no video (`DESCRIBED_JOB_AUTHORITY_VERSIONS`). */
export function isDescribedJobAuthorityVersion(value: unknown): boolean {
  return typeof value === "string" && (DESCRIBED_JOB_AUTHORITY_VERSIONS as readonly string[]).includes(value);
}
