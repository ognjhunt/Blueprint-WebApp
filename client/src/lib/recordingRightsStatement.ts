import { SITE_START_CONSENT_WITH_VIDEO, SITE_START_CONSENT_WITH_VIDEO_V4, SITE_START_CONSENT_WITH_VIDEO_V6 } from "./siteStartConsent";

/**
 * The recording-rights sentence a site attests before Fullshift takes its
 * video, quoted verbatim where it is attested: next to the Start button when a
 * job starts with footage (SiteCaptureStart), and as the recording-permission
 * checkbox label on the private job link (SelfCaptureUpload).
 *
 * It restates the recording-authority clause of the Terms in force
 * (2026-11-02.1, section 3: "authorized to record the site and to let Blueprint
 * use the recording as these Terms describe") with the uses those Terms
 * describe, and adds no promise of its own. The anonymized job card has its
 * own Terms clause and is not part of this grant.
 *
 * A stored attestation names the exact sentence the site saw: changing a word
 * means a new version, added to the closed set below.
 */
export const RECORDING_RIGHTS_STATEMENT_VERSION = "2026-11-02.v2";
export const RECORDING_RIGHTS_STATEMENT =
  "I am authorized to record this site and to let Blueprint use the recording to draft the job brief, "
  + "build a simulation of the work area and run candidate robot policies in it.";

/**
 * Every version a submitted or stored grant may name, and no other. 2026-09-18.v1
 * ("I am authorized to record this site and to let Blueprint use the recording
 * to build a scene robot teams can evaluate against.") stays valid for records
 * made under it and for pages opened before v2. The Pipeline's owner read
 * (`capture_original_owner_observer.py`) accepts the same two.
 */
/**
 * The start form's one-line consent under "Send video" (2026-11-11): the sentence the site sees where it presses, with
 * the full statement above one tap away. NOTE: the Pipeline's owner read
 * (`capture_original_owner_observer.py`, `RECORDING_RIGHTS_STATEMENT_VERSIONS`) must list this version too before a
 * capture recorded under it is processed there.
 */
export const RECORDING_RIGHTS_STATEMENT_SHORT_VERSION = "2026-11-11.v3";
export const RECORDING_RIGHTS_STATEMENT_SHORT = SITE_START_CONSENT_WITH_VIDEO;

/**
 * Sharing is the service (owner, 2026-11-12): the one sentence a site agrees to with its video, on the start form and,
 * for a job started without a video or under an older statement, on the job's page. It says the job is shared with
 * the deployment companies Fullshift has approved; accepting it is the only switch (`server/utils/jobSharedListing.ts`
 * writes the listing record). One text, one version, every surface. NOTE: the Pipeline's owner read
 * (`capture_original_owner_observer.py`) must list this version before the website records it.
 */
export const RECORDING_RIGHTS_STATEMENT_V4_VERSION = "2026-11-12.v4";
export const RECORDING_RIGHTS_STATEMENT_V4 = SITE_START_CONSENT_WITH_VIDEO_V4;

/**
 * The same sharing sentence naming the city and state the job is in (owner, 2026-11-23). It replaces v4 on every
 * surface; v4 stays valid, and sharing, for the records made under it. A company sees the city and state of a job
 * recorded under v6 (`RECORDING_VERSION_PLACE_LEVEL`, `server/utils/teamJobAccess.ts`). NOTE: the Pipeline's owner read
 * (`capture_original_owner_observer.py`) must list this version before the website records it.
 */
export const RECORDING_RIGHTS_STATEMENT_V6_VERSION = "2026-11-23.v6";
export const RECORDING_RIGHTS_STATEMENT_V6 = SITE_START_CONSENT_WITH_VIDEO_V6;

/**
 * "Add a video" on a job's page (owner, 2026-11-30; stress-test finding D-6): the v6 sentence with the same meaning. A
 * simulation is built only when a deployment company asks for one on a job with a video (owner, 2026-11-28), so it says
 * "the simulation we build from it if a deployment company asks for one"; and it begins "By continuing", for its button,
 * "Agree and continue", which comes before the upload. It shares exactly what v6 shares, with the city and state, and
 * every reader treats it as v6 (`SHARING_RECORDING_STATEMENT_VERSIONS`, `RECORDING_VERSION_PLACE_LEVEL` in
 * `server/utils/teamJobAccess.ts`). v6 stays valid, and sharing, for the records made under it.
 */
export const RECORDING_RIGHTS_STATEMENT_V8_VERSION = "2026-11-30.v8";
export const RECORDING_RIGHTS_STATEMENT_V8 =
  "By continuing, you agree to our Terms and Privacy Policy and confirm you're allowed to film and share this site. "
  + "We share your job, including this video, the simulation we build from it if a deployment company asks for one, and the city and state it is in, with robot deployment companies we've approved.";

/**
 * The switch for v8 at "Add a video": off until the Pipeline lists 2026-11-30.v8. The Pipeline refuses a capture recorded
 * under a version it does not list (`capture_original_owner_observer.py`, `RECORDING_RIGHTS_STATEMENT_VERSIONS`, which
 * takes the sharing versions from `sharing_statement.py`, `SHARING_STATEMENT_VERSIONS`, today v4 and v6), and makes no
 * company clip for one, so a video added under v8 before then would never join its job.
 *
 * Off: "Add a video" and the older job's agreement show and record v6, as before, and the Pipeline is sent nothing new.
 * On: they show and record v8.
 * The server accepts both either way, and reads a job under either the same way.
 */
export const ADD_VIDEO_STATEMENT_V8 = true;

/**
 * v8 without its clause on a simulation (owner, 2026-12-24: "Switch simulation off"; the words need the owner's approval
 * before they are shown). A job under it shares less than under v8: the video and the city and state, and no simulation. So a
 * site that agreed to v8 is asked nothing new, and v8 stays valid, and sharing, for the records made under it. If simulations
 * are ever switched on again, a job under v12 has not agreed to share one.
 */
export const RECORDING_RIGHTS_STATEMENT_V12_VERSION = "2026-12-24.v12";
export const RECORDING_RIGHTS_STATEMENT_V12 =
  "By continuing, you agree to our Terms and Privacy Policy and confirm you're allowed to film and share this site. "
  + "We share your job, including this video and the city and state it is in, with robot deployment companies we've approved.";

/**
 * The switch for v12, off until the owner approves its words and the Pipeline lists 2026-12-24.v12, for the reason v8 waited:
 * the Pipeline refuses a capture recorded under a version it does not list. Off: the pages show and record v8. On: v12. The
 * server accepts both either way.
 */
export const ADD_VIDEO_STATEMENT_V12: boolean = false;

/**
 * The sentence "Add a video" shows above "Agree and continue", and the version its press records: one pair, never apart.
 * The older job's agreement on its page ("Agree and send my job", `SiteAnswer.tsx`) shows and records the same pair.
 */
export function addVideoRecordingStatement(on: boolean = ADD_VIDEO_STATEMENT_V8, noSimulation: boolean = ADD_VIDEO_STATEMENT_V12):
  { version: RecordingRightsStatementVersion; text: string } {
  if (!on) return { version: RECORDING_RIGHTS_STATEMENT_V6_VERSION, text: RECORDING_RIGHTS_STATEMENT_V6 };
  return noSimulation ? { version: RECORDING_RIGHTS_STATEMENT_V12_VERSION, text: RECORDING_RIGHTS_STATEMENT_V12 }
    : { version: RECORDING_RIGHTS_STATEMENT_V8_VERSION, text: RECORDING_RIGHTS_STATEMENT_V8 };
}

export const RECORDING_RIGHTS_STATEMENT_VERSIONS = ["2026-09-18.v1", RECORDING_RIGHTS_STATEMENT_VERSION, RECORDING_RIGHTS_STATEMENT_SHORT_VERSION,
  RECORDING_RIGHTS_STATEMENT_V4_VERSION, RECORDING_RIGHTS_STATEMENT_V6_VERSION, RECORDING_RIGHTS_STATEMENT_V8_VERSION,
  RECORDING_RIGHTS_STATEMENT_V12_VERSION] as const;
export type RecordingRightsStatementVersion = (typeof RECORDING_RIGHTS_STATEMENT_VERSIONS)[number];

export function isRecordingRightsStatementVersion(value: unknown): value is RecordingRightsStatementVersion {
  return typeof value === "string" && (RECORDING_RIGHTS_STATEMENT_VERSIONS as readonly string[]).includes(value);
}

/** The versions whose sentence says the job is shared with approved deployment companies: v4 and any later one. */
export const SHARING_RECORDING_STATEMENT_VERSIONS: readonly RecordingRightsStatementVersion[] = [RECORDING_RIGHTS_STATEMENT_V4_VERSION,
  RECORDING_RIGHTS_STATEMENT_V6_VERSION, RECORDING_RIGHTS_STATEMENT_V8_VERSION, RECORDING_RIGHTS_STATEMENT_V12_VERSION];

export function isSharingRecordingStatementVersion(value: unknown): boolean {
  return typeof value === "string" && (SHARING_RECORDING_STATEMENT_VERSIONS as readonly string[]).includes(value);
}
