/**
 * Which Privacy Policy versions still count beside the current Terms. Pinned exactly: a new Privacy version must
 * decide, in `EARLIER_PRIVACY_VERSIONS_STILL_COUNTING` (client/src/lib/legalAcceptance.ts), whether an earlier
 * acceptance still counts. List an earlier version only when the new version changes nothing for existing accounts.
 */
import { describe, expect, it } from "vitest";
import { CITY_STATE_PRIVACY_VERSION, COMPANY_APPLICATION_VERSION, COMPANY_ESTIMATE_TERMS_VERSION, LAUNCH_COPY_VERSION, LIBRARY_MODEL_TERMS_VERSION,
  DEPLOYMENT_RECORD_VERSION, DESCRIBE_FIRST_VERSION, FREE_FOR_ALL_TERMS_VERSION, FULLSHIFT_NAME_VERSION, MEET_WORDS_VERSION, NO_CHARGE_TERMS_VERSION, NO_EARLY_TRIAL_VERSION, NO_FACE_BLUR_VERSION, NO_TESTED_ANSWER_VERSION, RATES_BEFORE_POSTING_TERMS_VERSION, REGISTERED_NAME_VERSION, US_MEASUREMENT_PRIVACY_VERSION, PERSONAL_LINKS_PRIVACY_VERSION, POSTED_VIDEO_PRIVACY_VERSION, VISIT_LOCATION_PRIVACY_VERSION, legalEffectiveAtMs }
  from "@/lib/legalAcceptance";
import { PREVIOUS_PRIVACY_VERSION, PRIVACY_VERSION, PRIVACY_VERSIONS_CURRENT_WITH_TERMS,
  acceptedVersionsAreCurrent, TERMS_VERSION } from "@/lib/legalAcceptance";

const DECIDE = "The Privacy Policy version changed. Decide in EARLIER_PRIVACY_VERSIONS_STILL_COUNTING whether an "
  + "acceptance of an earlier version still counts (only if the new version changes nothing for existing accounts), "
  + "then update this test.";

// Owner, 2026-11-17: 2026-11-17.1 (no face blurring for a job started under it) changes nothing for an existing
// account, and earlier acceptances keep counting: both versions that counted beside the Terms before it still do.
// 2026-11-19.1 (no early trial; owner permission of 2026-11-19) only narrows, so 2026-11-17.1 and every version that
// counted beside the Terms before it still count: nobody is asked again. 2026-11-21.1 (launch copy; owner approval of
// 2026-11-21) corrects the policy to what the Service already does: 2026-11-19.1 and every version that counted before
// it still count, and nobody is asked again. Privacy 2026-11-23.1 (a company sees the city, state and country of a job
// started under it; owner, 2026-11-23) changes nothing for an existing account: 2026-11-21.1 and every version that
// counted before it still count, and nobody is asked again. Privacy 2026-11-23.2 (a company applies; a site sees its
// name and website, under the answer line the company answered under; owner, 2026-11-23) changes nothing for an
// existing account: 2026-11-23.1 and every version that counted before it still count, and nobody is asked again.
// Terms 2026-11-23.3 (an estimate a company gives is its own, not a quote; owner, 2026-11-23) leaves the Privacy Policy
// at 2026-11-23.2: the same Privacy versions count beside it as beside Terms 2026-11-23.2. Terms 2026-11-23.4 (a model
// in a simulation from a public library stays under its own license; owner, 2026-11-23) leaves it at 2026-11-23.2 too:
// the same Privacy versions count beside it as beside Terms 2026-11-23.3. Privacy 2026-11-25.2 (our first look is no
// longer among what a company receives; owner, 2026-11-25: "approve terms") only narrows: 2026-11-23.2 and every version
// that counted before it still count, and nobody is asked again. Privacy 2026-11-29.1 (the policy says what is live;
// owner, 2026-11-29, a draft for the owner) asks nobody again by default: 2026-11-25.2 and every version that counted
// before it still count. The facts for deciding otherwise are in the 2026-11-29 note in `legalAcceptance.ts`. Privacy
// 2026-12-01.1 ("meet", never "introduction", and reading the public website of the company a site's work email names;
// owner, 2026-12-01: "go with recs") asks nobody again: 2026-11-29.1 and every version that counted before it still count.
// Terms 2026-12-01.2 (the company section's money line; owner, 2026-12-01: "i approve") leaves the Privacy Policy at
// 2026-12-01.1: the same Privacy versions count beside it as beside Terms 2026-12-01.1, and so does Terms 2026-12-08.1.
// Privacy 2026-12-09.1 (what is kept about a deployment followed on Fullshift, a company's record and statements, agent
// keys, the AI speed-ups and the reminders; owner, 2026-12-09) asks nobody again: 2026-12-01.1 and every version that
// counted before it still count.
// Privacy 2026-12-15.1 (the documents call the company Fullshift, "doing business as Fullshift"; owner, 2026-12-15) change
// only the name: 2026-12-09.1 and every version that counted before it still count, and nobody is asked again.
// Privacy 2026-12-23.1 (website analytics and Meta advertising measurement start on in the United States; owner, 2026-12-22)
// changes nothing done with an account or a job: 2026-12-15.1 and every version that counted before it still count.
// Privacy 2026-12-23.2 (the company's new registered name, Fullshift Robotics, Inc.; owner, 2026-12-23) changes only that name:
// 2026-12-23.1 and every version that counted before it still count, and nobody is asked again.
// Privacy 2027-01-02.1 (the approximate location of a website visit; owner, 2026-12-24), published ahead of January 2, 2027,
// changes nothing done with an account or a job: 2026-12-23.2 and every version that counted before it still count.
// Privacy 2027-01-02.2 (the video companies look at is one on a posted job; owner, 2026-12-24) changes one sentence and nothing
// we do: 2027-01-02.1, which it replaced before it took effect, and every version that counted before it still count.
// Privacy 2026-12-28.1 (what a used personal link and a job check record; owner, 2026-12-28), in force the day it was published,
// changes nothing done with an account or a job: 2027-01-02.2, which it replaced before that version took effect, and every
// version that counted before it still count.
describe("Privacy versions that still count beside the current Terms", () => {
  it("is exactly the current version, 2026-12-28.1, 2027-01-02.2, 2027-01-02.1, 2026-12-23.2, 2026-12-23.1, 2026-12-15.1, 2026-12-09.1, 2026-12-01.1, 2026-11-29.1, 2026-11-25.2, 2026-11-23.2, 2026-11-23.1, 2026-11-21.1, 2026-11-19.1, 2026-11-17.1, 2026-11-13.1 and 2026-11-12.2", () => {
    expect(PRIVACY_VERSION, DECIDE).toBe("2026-12-29.1");
    expect(PREVIOUS_PRIVACY_VERSION, DECIDE).toBe(PERSONAL_LINKS_PRIVACY_VERSION);
    expect([...PRIVACY_VERSIONS_CURRENT_WITH_TERMS].sort(), DECIDE)
      .toEqual(["2026-11-12.2", "2026-11-13.1", NO_FACE_BLUR_VERSION, NO_EARLY_TRIAL_VERSION, LAUNCH_COPY_VERSION, CITY_STATE_PRIVACY_VERSION,
        COMPANY_APPLICATION_VERSION, NO_TESTED_ANSWER_VERSION, DESCRIBE_FIRST_VERSION, MEET_WORDS_VERSION, DEPLOYMENT_RECORD_VERSION, FULLSHIFT_NAME_VERSION, US_MEASUREMENT_PRIVACY_VERSION, REGISTERED_NAME_VERSION, VISIT_LOCATION_PRIVACY_VERSION, POSTED_VIDEO_PRIVACY_VERSION, PERSONAL_LINKS_PRIVACY_VERSION, PRIVACY_VERSION].sort());
  });

  it("counts an acceptance of the current version, 2026-12-28.1, 2027-01-02.2, 2027-01-02.1, 2026-12-23.2, 2026-12-23.1, 2026-12-15.1, 2026-12-09.1, 2026-12-01.1, 2026-11-29.1, 2026-11-25.2, 2026-11-23.2, 2026-11-23.1, 2026-11-21.1, 2026-11-19.1, 2026-11-17.1, 2026-11-13.1 or 2026-11-12.2 beside a Terms version that counts, and no other", () => {
    const after = legalEffectiveAtMs(VISIT_LOCATION_PRIVACY_VERSION) + 10 * 3_600_000;
    for (const terms of [TERMS_VERSION, RATES_BEFORE_POSTING_TERMS_VERSION, FULLSHIFT_NAME_VERSION, DEPLOYMENT_RECORD_VERSION, FREE_FOR_ALL_TERMS_VERSION, NO_CHARGE_TERMS_VERSION, MEET_WORDS_VERSION, DESCRIBE_FIRST_VERSION, NO_TESTED_ANSWER_VERSION, LIBRARY_MODEL_TERMS_VERSION, COMPANY_ESTIMATE_TERMS_VERSION, COMPANY_APPLICATION_VERSION, LAUNCH_COPY_VERSION,
      NO_EARLY_TRIAL_VERSION, NO_FACE_BLUR_VERSION, "2026-11-12.2"]) {
      for (const privacy of [PRIVACY_VERSION, PERSONAL_LINKS_PRIVACY_VERSION, POSTED_VIDEO_PRIVACY_VERSION, VISIT_LOCATION_PRIVACY_VERSION, REGISTERED_NAME_VERSION, US_MEASUREMENT_PRIVACY_VERSION, FULLSHIFT_NAME_VERSION, DEPLOYMENT_RECORD_VERSION, MEET_WORDS_VERSION, DESCRIBE_FIRST_VERSION, NO_TESTED_ANSWER_VERSION, COMPANY_APPLICATION_VERSION, CITY_STATE_PRIVACY_VERSION, LAUNCH_COPY_VERSION, NO_EARLY_TRIAL_VERSION,
        NO_FACE_BLUR_VERSION, "2026-11-13.1", "2026-11-12.2"])
        expect(acceptedVersionsAreCurrent(terms, privacy, after), `${terms} ${privacy}`).toBe(true);
      for (const privacy of ["2026-11-12.1", "2026-11-02.1", "2026-11-25.1", "2026-11-15.5", "", null])
        expect(acceptedVersionsAreCurrent(terms, privacy, after), `${terms} ${String(privacy)}`).toBe(false);
    }
  });
});
