/**
 * How long the place, the site's name and the company may be when a job is posted (stress test I-10, owner-approved
 * 2026-11-30): the public start route took any length, so a 300 KB company name was saved and a 220 KB place crashed the
 * save. The place keeps the signed-in start route's own limit (300, `server/routes/workspace.ts`); the site's name is a
 * place too. A longer text is refused with the field named and a plain sentence, as the description's limit is
 * (`jobDescriptionLimit.ts`); nothing is cut off silently.
 */
export const SITE_PLACE_MAX_LENGTH = 300;
export const COMPANY_NAME_MAX_LENGTH = 200;

export const SITE_PLACE_TOO_LONG = `Shorten the place to ${SITE_PLACE_MAX_LENGTH} characters or fewer.`;
/**
 * A site's job is posted with a description, the place and an email (docs/decisions/owner-decisions.md; owner, 2026-11-29): with no place, the
 * start form says this under the place, and the intake refuses the job with the place field named (owner, 2026-11-30;
 * S-7). The place asked for is the site's street address (owner, 2026-12-01).
 */
export const SITE_PLACE_REQUIRED = "Add the site's address.";
export const COMPANY_NAME_TOO_LONG = `Shorten the company name to ${COMPANY_NAME_MAX_LENGTH} characters or fewer.`;
