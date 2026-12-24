import { describe, expect, it } from "vitest";

import {
  RECORDING_RIGHTS_STATEMENT,
  RECORDING_RIGHTS_STATEMENT_SHORT,
  RECORDING_RIGHTS_STATEMENT_SHORT_VERSION,
  RECORDING_RIGHTS_STATEMENT_V4,
  RECORDING_RIGHTS_STATEMENT_V4_VERSION,
  RECORDING_RIGHTS_STATEMENT_V6,
  RECORDING_RIGHTS_STATEMENT_V6_VERSION,
  RECORDING_RIGHTS_STATEMENT_V8,
  RECORDING_RIGHTS_STATEMENT_V8_VERSION,
  RECORDING_RIGHTS_STATEMENT_V12,
  RECORDING_RIGHTS_STATEMENT_V12_VERSION,
  SHARING_RECORDING_STATEMENT_VERSIONS,
  RECORDING_RIGHTS_STATEMENT_VERSION,
  isSharingRecordingStatementVersion,
  RECORDING_RIGHTS_STATEMENT_VERSIONS,
  isRecordingRightsStatementVersion,
} from "@/lib/recordingRightsStatement";
import { START_FORM_SHORT_CONSENT } from "@/lib/siteStartConsent";
import { termsSections } from "@/pages/Terms";

/**
 * A stored attestation names the exact sentence the site saw, so the wording
 * and its version move together: changing a word needs a new version.
 */
describe("recording-rights statement", () => {
  it("pins the v2 sentence to its version", () => {
    expect(RECORDING_RIGHTS_STATEMENT_VERSION).toBe("2026-11-02.v2");
    expect(RECORDING_RIGHTS_STATEMENT).toBe(
      "I am authorized to record this site and to let Blueprint use the recording to draft the job brief, "
      + "build a simulation of the work area and run candidate robot policies in it.",
    );
  });

  // The start form's one line under "Send video" (owner, 2026-11-11) is what the site sees where it presses, so it is
  // its own version; the full v2 sentence is one tap away, word for word.
  it("pins the start form's one line to its own version", () => {
    expect(RECORDING_RIGHTS_STATEMENT_SHORT_VERSION).toBe("2026-11-11.v3");
    expect(RECORDING_RIGHTS_STATEMENT_SHORT).toBe(
      "By sending, you agree to our Terms and Privacy Policy and confirm you're allowed to film and share this site.",
    );
  });

  // Sharing is the service (owner, 2026-11-12): one sentence says the job is shared, and only it shares a job.
  it("pins v4, the sentence that shares the job, and only v4 shares it", () => {
    expect(RECORDING_RIGHTS_STATEMENT_V4_VERSION).toBe("2026-11-12.v4");
    expect(RECORDING_RIGHTS_STATEMENT_V4).toBe("By sending, you agree to our Terms and Privacy Policy and confirm you're allowed to film and share this site. "
      + "We share your job, including this video and the simulation we build from it, with robot deployment companies we've approved.");
    expect(isSharingRecordingStatementVersion("2026-11-12.v4")).toBe(true);
    for (const older of ["2026-09-18.v1", "2026-11-02.v2", "2026-11-11.v3", "2026-11-12.v5", "", null]) expect(isSharingRecordingStatementVersion(older)).toBe(false);
  });

  // The place a company sees (owner, 2026-11-23): the same sentence naming the city and state. It shares the job, and v4
  // still does for the records made under it.
  it("pins v6, the sharing sentence that names the city and state, and v4 still shares", () => {
    expect(RECORDING_RIGHTS_STATEMENT_V6_VERSION).toBe("2026-11-23.v6");
    expect(RECORDING_RIGHTS_STATEMENT_V6).toBe("By sending, you agree to our Terms and Privacy Policy and confirm you're allowed to film and share this site. "
      + "We share your job, including this video, the simulation we build from it and the city and state it is in, with robot deployment companies we've approved.");
    expect(isSharingRecordingStatementVersion("2026-11-23.v6")).toBe(true);
    expect(isSharingRecordingStatementVersion("2026-11-12.v4")).toBe(true);
  });

  // "Add a video" (owner, 2026-11-30; finding D-6): v6 with the same meaning, where a simulation is built only when a
  // deployment company asks for one and the sentence names its press. It shares exactly as v6 does; v6 and v4 still share.
  it("pins v8, the add-video sentence, which shares as v6 does", () => {
    expect(RECORDING_RIGHTS_STATEMENT_V8_VERSION).toBe("2026-11-30.v8");
    expect(RECORDING_RIGHTS_STATEMENT_V8).toBe("By continuing, you agree to our Terms and Privacy Policy and confirm you're allowed to film and share this site. "
      + "We share your job, including this video, the simulation we build from it if a deployment company asks for one, and the city and state it is in, with robot deployment companies we've approved.");
    // The same sentence as v6 but for its first word and the simulation's condition: nothing else is shared or agreed.
    expect(RECORDING_RIGHTS_STATEMENT_V8.replace("By continuing,", "By sending,").replace(" if a deployment company asks for one,", ""))
      .toBe(RECORDING_RIGHTS_STATEMENT_V6);
    expect(isSharingRecordingStatementVersion("2026-11-30.v8")).toBe(true);
    expect(isSharingRecordingStatementVersion("2026-11-23.v6")).toBe(true);
    expect(isSharingRecordingStatementVersion("2026-11-12.v4")).toBe(true);
    expect([...SHARING_RECORDING_STATEMENT_VERSIONS]).toEqual(["2026-11-12.v4", "2026-11-23.v6", "2026-11-30.v8", "2026-12-24.v12"]);
  });

  // Owner, 2026-12-24 ("Switch simulation off"): v8 without its clause on a simulation. It shares less, and nothing new.
  it("pins v12, v8 without the simulation, which shares the video and the city and state as v8 does", () => {
    expect(RECORDING_RIGHTS_STATEMENT_V12_VERSION).toBe("2026-12-24.v12");
    expect(RECORDING_RIGHTS_STATEMENT_V12).toBe("By continuing, you agree to our Terms and Privacy Policy and confirm you're allowed to film and share this site. "
      + "We share your job, including this video and the city and state it is in, with robot deployment companies we've approved.");
    expect(RECORDING_RIGHTS_STATEMENT_V8.replace(", the simulation we build from it if a deployment company asks for one, and the city and state it is in,",
      " and the city and state it is in,")).toBe(RECORDING_RIGHTS_STATEMENT_V12);
    expect(RECORDING_RIGHTS_STATEMENT_V12).not.toMatch(/simulation/i);
    expect(isSharingRecordingStatementVersion("2026-12-24.v12")).toBe(true);
  });

  it("accepts exactly v1, v2, the start form's v3, v4, v6, v8 and v12, so older records and pages stay valid", () => {
    expect(RECORDING_RIGHTS_STATEMENT_VERSIONS).toEqual(["2026-09-18.v1", "2026-11-02.v2", "2026-11-11.v3", "2026-11-12.v4", "2026-11-23.v6", "2026-11-30.v8", "2026-12-24.v12"]);
    for (const version of RECORDING_RIGHTS_STATEMENT_VERSIONS) expect(isRecordingRightsStatementVersion(version)).toBe(true);
    for (const other of ["2026-11-02.v3", "2026-11-11.v2", "2026-09-18.v2", "2026-11-02.V2", " 2026-11-02.v2", "2026-11-02.v2 ", "",
      "2026-10-06.v1", "2026-09-24.v1", null, undefined, 2, ["2026-11-02.v2"], { version: "2026-11-02.v2" }]) {
      expect(isRecordingRightsStatementVersion(other)).toBe(false);
    }
  });

  it("restates the recording-authority clause of the Terms in force and adds no promise of its own", () => {
    const terms = termsSections.flatMap(section => [...(section.paragraphs ?? []), ...(section.items ?? [])]).join("\n");
    // The clause the sentence comes from, and the uses the Terms describe.
    // Since Terms 2026-11-21.1 (launch copy) the clause says "send a video" and the uses say "job description" for "job
    // brief"; the uses are the same.
    expect(terms).toContain("When you send a video, you confirm that you are authorized to record the site "
      + "and to let Fullshift use the recording as these Terms describe.");
    // Since Terms 2027-01-02.1 (owner, 2026-12-24: "Switch simulation off") the uses name no simulation: fewer than before.
    expect(terms).toContain("may process the recording and derived frames to check the recording, draft the job description and see which robots could fit.");
    // Since Terms 2026-11-19.1 (owner: the early trial dropped) the Terms no longer say Fullshift runs robot software in
    // the simulation. The v2 sentence, which lets Fullshift "run candidate robot policies in it", is a permission a site
    // gave, kept word for word for the records made under it; it is shown only by the long start form, which is off.
    expect(terms).not.toMatch(/early trial|robot software/i);
    expect(START_FORM_SHORT_CONSENT).toBe(true);
    // The sharing has its own clause in the Terms (and its own statement, v4); the older sentence names none.
    // Since Terms 2026-11-29.1 a job is posted from its description and shared with or without a video.
    expect(terms).toContain("Posting a job means that we share it with robot deployment companies we've approved");
    expect(RECORDING_RIGHTS_STATEMENT).not.toMatch(/robot teams?|job card|anonymi[sz]ed|partner|listing/i);
  });
});
