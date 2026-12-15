/**
 * The one line a site reads under the start form's button (owner decision 2026-11-11: "one line plus a link"). The
 * full statements it stands for are one tap away, word for word, under "What you're agreeing to", which opens in place
 * beneath the line (owner, 2026-11-12: a drop-down, not a screen of its own). Because this line is
 * what the site sees where it presses, it is recorded as its own statement version: the description authority and,
 * when a video is attached, the recording grant (see `siteSubmissionAuthority.ts`, `recordingRightsStatement.ts`).
 *
 * Changing a word means a new version in both files.
 */
/**
 * The switch for the one-line consent: on. The Pipeline has accepted recording-rights 2026-11-11.v3 since its release
 * deployed on 2026-11-11 (`capture_original_owner_observer.py`, `RECORDING_RIGHTS_STATEMENT_VERSIONS`); it refuses any
 * capture recorded under a version it does not list.
 *
 * On: the one line below, "What you're agreeing to" opening the full statements in place, and the 2026-11-11 versions.
 * Off (set it to false to return to the long form): under the button the start form quotes the recorded statements
 * word for word and records description authority 2026-10-06.v1 and recording rights 2026-11-02.v2, and no 2026-11-11
 * version is sent. The server accepts both either way.
 */
export const START_FORM_SHORT_CONSENT = true;

export const SITE_START_CONSENT_WITH_VIDEO =
  "By sending, you agree to our Terms and Privacy Policy and confirm you're allowed to film and share this site.";
/** The same line where no video is sent with the form (film it next, or a site outside the region we take video from). */
export const SITE_START_CONSENT_NO_VIDEO =
  "By continuing, you agree to our Terms and Privacy Policy and confirm you're allowed to share this job for the site.";

/**
 * Sharing is the service (owner, 2026-11-12): the line under "Send video" from now on, recorded as recording rights and
 * description authority `2026-11-12.v4`, and on the job page as the agreement for a job started without a video or
 * under an older statement. The lines above stay as the records of what earlier sites agreed to.
 */
export const SITE_START_CONSENT_WITH_VIDEO_V4 =
  "By sending, you agree to our Terms and Privacy Policy and confirm you're allowed to film and share this site. "
  + "We share your job, including this video and the simulation we build from it, with robot deployment companies we've approved.";
/**
 * The place a company sees (owner, 2026-11-23: "city and state, yes to the wording"): the line under "Send video" from
 * now on, recorded as recording rights and description authority `2026-11-23.v6`, and on the job page and the upload
 * page where v4 was shown. A job recorded under it shows a company the city and state it is in; v4 stays as the record
 * of what earlier sites agreed to, with the country alone.
 */
export const SITE_START_CONSENT_WITH_VIDEO_V6 =
  "By sending, you agree to our Terms and Privacy Policy and confirm you're allowed to film and share this site. "
  + "We share your job, including this video, the simulation we build from it and the city and state it is in, with robot deployment companies we've approved.";
/** The same where no video is sent with the form: description authority `2026-11-12.v5`. */
export const SITE_START_CONSENT_NO_VIDEO_V5 =
  "By continuing, you agree to our Terms and Privacy Policy and confirm you're allowed to share this job for the site. "
  + "We share your job with robot deployment companies we've approved.";
/**
 * A job posted by describing it (owner, 2026-11-29: "remove all outdated rules"; the video is optional): the line under
 * "Post my job" from now on for a site in the United States, recorded as description authority `2026-11-29.v7`, and on
 * the job page as the agreement for a job started without a video under an older statement. It names what a company
 * reads of a job with no video: the job, the site's answers and the city and state. Nothing about filming is agreed by
 * it: adding a video keeps its own agreement (recording rights `2026-11-23.v6`) at that moment. The lines above stay as
 * the records of what earlier sites agreed to.
 */
export const SITE_START_CONSENT_DESCRIBED_V7 =
  "By posting, you agree to our Terms and Privacy Policy and confirm you're allowed to share this job for the site. "
  + "We share your job, your answers and the city and state it is in with robot deployment companies we've approved.";
/**
 * The same line with one sentence more (owner, 2026-12-08: public pages per job, with identity removed): the line under
 * "Post my job" for a site in the United States from 2026-12-08 until 2026-12-15, recorded as description authority
 * `2026-12-08.v10`. The added sentence is what lets Fullshift list the job on its public jobs page (`publicJobPages.ts`);
 * a job posted or agreed under this version (or v11) gets a public page. v10 stays as the record of what the sites that
 * agreed to it saw: its words name the old brand and are not changed. v7 stays valid as the record of what earlier sites agreed to: such a job is shared
 * with approved companies as before and has no public page.
 */
export const SITE_START_CONSENT_DESCRIBED_V10 =
  `${SITE_START_CONSENT_DESCRIBED_V7} We also list your job on Blueprint's public jobs page, without your business's name, address or contact details.`;
/**
 * The v10 line with the name taken out of its last sentence (owner, 2026-12-15: the line named Blueprint after the rename to
 * Fullshift; of the two options offered, "Fullshift's" or "our", the owner chose "our", so a later rename needs no new
 * version): the line under "Post my job" from now on for a site in the United States, recorded as description authority
 * `2026-12-15.v11`. It grants exactly what v10 grants. v10 stays valid as the record of what earlier sites agreed to.
 */
export const SITE_START_CONSENT_DESCRIBED_V11 =
  `${SITE_START_CONSENT_DESCRIBED_V7} We also list your job on our public jobs page, without your business's name, address or contact details.`;
/**
 * A site outside the United States saves its job (owner, 2026-11-30; stress-test finding A-15): the line under "Save my
 * job" from now on, recorded as description authority `2026-11-30.v9`. It is the v3 line (`SITE_START_CONSENT_NO_VIDEO`)
 * saying "By saving" for the press it records, and means what v3 means: such a job is saved and never listed. v3 stays
 * as the record of what earlier sites agreed to.
 */
export const SITE_START_CONSENT_SAVED_V9 =
  "By saving, you agree to our Terms and Privacy Policy and confirm you're allowed to share this job for the site.";
/**
 * The "Your details" line under "What you're agreeing to" (PACKAGE_E).Not a recorded statement. The Terms and Privacy
 * Policy are named, with links, in the consent line right above it, so they are not repeated here.
 */
export const AGREEING_ALSO_LINE =
  "We share your name, address and contact details only with a company you agree to meet.";
