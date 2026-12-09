/**
 * Which Terms versions still count. Pinned exactly: a new Terms version must decide, in
 * `EARLIER_TERMS_VERSIONS_STILL_COUNTING` (client/src/lib/legalAcceptance.ts), whether an earlier acceptance still
 * counts. List an earlier version only when the new Terms change nothing for existing accounts and deployment companies.
 * A deployment company's side (`companyMaySeeJobs`) is in `server/tests/company-terms-gate.test.ts`.
 */
import { describe, expect, it } from "vitest";
import { ANNOUNCED_SUPERSEDED_VERSION, CITY_STATE_PRIVACY_VERSION, COMPANY_APPLICATION_VERSION, COMPANY_ESTIMATE_TERMS_VERSION, LAUNCH_COPY_VERSION,
  DEPLOYMENT_RECORD_VERSION, DESCRIBE_FIRST_VERSION, LEGAL_VERSIONS_THAT_ASK_AGAIN, SITE_RECORD_VERSION, TERMS_VERSIONS_WITH_SITE_RECORD,
  FREE_FOR_ALL_TERMS_VERSION, LIBRARY_MODEL_TERMS_VERSION, MEET_WORDS_VERSION, NO_CHARGE_TERMS_VERSION, NO_EARLY_TRIAL_VERSION,
  NO_FACE_BLUR_VERSION, NO_TESTED_ANSWER_VERSION, legalEffectiveAtMs, termsCoverSiteRecord, versionsStillCounting } from "@/lib/legalAcceptance";
import { PAIRS_A_PAGE_SHOWED, ANTIQUATED_TERMS_VERSION, PREVIOUS_TERMS_VERSION, PRIVACY_VERSION, TERMS_VERSION, TERMS_VERSIONS_CURRENT,
  acceptedVersionsAreCurrent, buildLegalAcceptanceRecord, isCurrentLegalAcceptance, shownVersionsCount } from "@/lib/legalAcceptance";

const DECIDE = "The Terms version changed. Decide in EARLIER_TERMS_VERSIONS_STILL_COUNTING whether an acceptance of an "
  + "earlier version still counts (only if the new Terms change nothing for existing accounts and deployment "
  + "companies), then update this test.";

const AFTER = legalEffectiveAtMs(SITE_RECORD_VERSION) + 10 * 3_600_000;
const acceptance = (terms: string, privacy: string) => ({ ...buildLegalAcceptanceRecord({ acceptedAt: "2026-11-13T09:00:00.000Z" }),
  terms_version: terms, privacy_version: privacy });

// Owner, 2026-11-17: 2026-11-17.1 (no face blurring for a job started under it) changes nothing for an existing account
// or deployment company; nobody is asked to accept again and no deployment company loses access. 2026-11-19.1 (no
// early trial; owner permission of 2026-11-19) only narrows: 2026-11-17.1 and 2026-11-12.2 still count, the same way.
// 2026-11-21.1 (launch copy; owner approval of 2026-11-21) corrects the Terms to what the Service already does and asks
// nothing new: 2026-11-19.1, 2026-11-17.1 and 2026-11-12.2 still count, and nobody is asked again. 2026-11-23.2 (a
// company applies; a site sees its name and website and accepts it; owner, 2026-11-23) asks nothing new of an account or
// a deployment company, since a company's name reaches a site under the answer line it answered under, not under the
// Terms: 2026-11-21.1 and every version that counted before it still count, and nobody is asked again. Terms 2026-11-23.3
// (an estimate a company gives with its answer is its own, before a site visit, not a quote; owner, 2026-11-23: "yes
// build it this way") asks nothing new either, since an estimate reaches a site under the answer line it was given
// under (`company-response-2026-11-23.2`), not under the Terms: 2026-11-23.2 and every version that counted before it
// still count, and nobody is asked again. Terms 2026-11-23.4 (a model in a simulation from a public library stays under
// that library's license; Blueprint does not own it and the Terms do not restrict it; owner, 2026-11-23) only loosens
// restrictions and asks nothing new: 2026-11-23.3 and every version that counted before it still count, and nobody is
// asked again. Terms 2026-11-25.2 (our first look stays with the site; a company answers Apply, Not a fit or Need more
// details, and a stored "Tested it: can do" can still be accepted; owner, 2026-11-25: "approve terms") only narrows and
// asks nothing new: 2026-11-23.4 and every version that counted before it still count, and nobody is asked again. Its id
// is not 2026-11-25.1, the version published ahead and replaced before it took effect, whose acceptances stay asked again.
// Terms 2026-11-29.1 (the Terms say what is live; owner, 2026-11-29, a draft for the owner) does not change what a
// deployment company may do with a job, and asks nobody again by default: 2026-11-25.2 and every version that counted
// before it still count. The facts for deciding otherwise are in the 2026-11-29 note in `legalAcceptance.ts`. Terms
// 2026-12-01.1 ("agree to meet" for an introduction, with the same meaning; owner, 2026-12-01: "go with recs") asks
// nothing new of an account or a deployment company: 2026-11-29.1 and every version that counted before it still count.
// Terms 2026-12-01.2 ("Blueprint does not charge companies today, and no price has been set." in place of the
// billable-event sentence; owner, 2026-12-01: "i approve") asks nothing new either: 2026-12-01.1 and every version that
// counted before it still count. The Privacy Policy keeps 2026-12-01.1.
// Terms 2026-12-08.1 ("Free for sites and for deployment companies." in place of "Free for sites."; owner, 2026-12-08:
// "yes update the terms too") asks nothing new either: 2026-12-01.2 and every version that counted before it still count.
// The Privacy Policy keeps 2026-12-01.1.
// Terms 2026-12-09.1 (a site's record, a company's record and statements, a deployment followed on Blueprint, the AI
// speed-ups and an agent key; owner, 2026-12-09) change nothing a company may do with a job (`COMPANY_USE_SENTENCE` stays
// word for word), and everything new shown about a company rests on a press it makes afterwards: 2026-12-08.1 and every
// version that counted before it still count, and nobody is asked again.
// Terms 2026-12-10.1 (a site's record shown to a deployment company looking at its job; owner, 2026-12-09) change nothing
// a company may do with a job, and what they newly show about a site rests on the site's own agreement to these Terms on
// each job counted: 2026-12-09.1 and every version that counted before it still count, and nobody is asked again.
describe("Terms versions that still count", () => {
  it("is exactly the current version, 2026-12-09.1, 2026-12-08.1, 2026-12-01.2, 2026-12-01.1, 2026-11-29.1, 2026-11-25.2, 2026-11-23.4, 2026-11-23.3, 2026-11-23.2, 2026-11-21.1, 2026-11-19.1, 2026-11-17.1 and 2026-11-12.2", () => {
    expect(TERMS_VERSION, DECIDE).toBe(SITE_RECORD_VERSION);
    expect(SITE_RECORD_VERSION).toBe("2026-12-10.1");
    expect(PREVIOUS_TERMS_VERSION, DECIDE).toBe(DEPLOYMENT_RECORD_VERSION);
    expect([...TERMS_VERSIONS_CURRENT].sort(), DECIDE)
      .toEqual(["2026-11-12.2", NO_FACE_BLUR_VERSION, NO_EARLY_TRIAL_VERSION, LAUNCH_COPY_VERSION, COMPANY_APPLICATION_VERSION,
        COMPANY_ESTIMATE_TERMS_VERSION, LIBRARY_MODEL_TERMS_VERSION, NO_TESTED_ANSWER_VERSION, DESCRIBE_FIRST_VERSION, MEET_WORDS_VERSION,
        NO_CHARGE_TERMS_VERSION, FREE_FOR_ALL_TERMS_VERSION, DEPLOYMENT_RECORD_VERSION, SITE_RECORD_VERSION].sort());
    expect(TERMS_VERSIONS_CURRENT.has(ANNOUNCED_SUPERSEDED_VERSION)).toBe(false);
  });

  it("keeps an account's acceptance of Terms 2026-12-09.1, 2026-12-08.1, 2026-12-01.2, 2026-12-01.1, 2026-11-29.1, 2026-11-25.2, 2026-11-23.4, 2026-11-23.3, 2026-11-23.2, 2026-11-21.1, 2026-11-19.1, 2026-11-17.1 or 2026-11-12.2 current, and still asks whoever accepted an older version", () => {
    for (const privacy of ["2026-11-12.2", "2026-11-13.1", NO_FACE_BLUR_VERSION, NO_EARLY_TRIAL_VERSION, LAUNCH_COPY_VERSION, CITY_STATE_PRIVACY_VERSION,
      COMPANY_APPLICATION_VERSION, NO_TESTED_ANSWER_VERSION, DESCRIBE_FIRST_VERSION, MEET_WORDS_VERSION, DEPLOYMENT_RECORD_VERSION, SITE_RECORD_VERSION]) {
      expect(acceptedVersionsAreCurrent("2026-11-12.2", privacy, AFTER), privacy).toBe(true);
      expect(acceptedVersionsAreCurrent(NO_FACE_BLUR_VERSION, privacy, AFTER), privacy).toBe(true);
      expect(acceptedVersionsAreCurrent(NO_EARLY_TRIAL_VERSION, privacy, AFTER), privacy).toBe(true);
      expect(acceptedVersionsAreCurrent(LAUNCH_COPY_VERSION, privacy, AFTER), privacy).toBe(true);
      expect(acceptedVersionsAreCurrent(COMPANY_APPLICATION_VERSION, privacy, AFTER), privacy).toBe(true);
      expect(acceptedVersionsAreCurrent(COMPANY_ESTIMATE_TERMS_VERSION, privacy, AFTER), privacy).toBe(true);
      expect(acceptedVersionsAreCurrent(LIBRARY_MODEL_TERMS_VERSION, privacy, AFTER), privacy).toBe(true);
      expect(acceptedVersionsAreCurrent(NO_TESTED_ANSWER_VERSION, privacy, AFTER), privacy).toBe(true);
      expect(acceptedVersionsAreCurrent(DESCRIBE_FIRST_VERSION, privacy, AFTER), privacy).toBe(true);
      expect(acceptedVersionsAreCurrent(MEET_WORDS_VERSION, privacy, AFTER), privacy).toBe(true);
      expect(acceptedVersionsAreCurrent(NO_CHARGE_TERMS_VERSION, privacy, AFTER), privacy).toBe(true);
      expect(acceptedVersionsAreCurrent(FREE_FOR_ALL_TERMS_VERSION, privacy, AFTER), privacy).toBe(true);
      expect(acceptedVersionsAreCurrent(DEPLOYMENT_RECORD_VERSION, privacy, AFTER), privacy).toBe(true);
      expect(acceptedVersionsAreCurrent(ANTIQUATED_TERMS_VERSION, privacy, AFTER), privacy).toBe(false);
    }
    for (const terms of ["2026-11-02.1", "2026-11-25.1", "2026-11-15.4", "", null, undefined])
      expect(acceptedVersionsAreCurrent(terms, PRIVACY_VERSION, AFTER), String(terms)).toBe(false);
  });

  it("records the new versions for a new acceptance, and leaves an earlier recorded acceptance as it is", () => {
    expect(buildLegalAcceptanceRecord({ acceptedAt: "now" })).toMatchObject({ terms_version: SITE_RECORD_VERSION, privacy_version: SITE_RECORD_VERSION });
    for (const earlier of [acceptance("2026-11-12.2", "2026-11-13.1"), acceptance(NO_FACE_BLUR_VERSION, NO_FACE_BLUR_VERSION),
      acceptance(NO_EARLY_TRIAL_VERSION, NO_EARLY_TRIAL_VERSION), acceptance(LAUNCH_COPY_VERSION, LAUNCH_COPY_VERSION),
      acceptance(LAUNCH_COPY_VERSION, CITY_STATE_PRIVACY_VERSION), acceptance(COMPANY_APPLICATION_VERSION, COMPANY_APPLICATION_VERSION),
      acceptance(COMPANY_ESTIMATE_TERMS_VERSION, COMPANY_APPLICATION_VERSION), acceptance(LIBRARY_MODEL_TERMS_VERSION, COMPANY_APPLICATION_VERSION),
      acceptance(NO_TESTED_ANSWER_VERSION, NO_TESTED_ANSWER_VERSION), acceptance(DESCRIBE_FIRST_VERSION, DESCRIBE_FIRST_VERSION),
      acceptance(MEET_WORDS_VERSION, MEET_WORDS_VERSION), acceptance(NO_CHARGE_TERMS_VERSION, MEET_WORDS_VERSION),
      acceptance(FREE_FOR_ALL_TERMS_VERSION, MEET_WORDS_VERSION), acceptance(DEPLOYMENT_RECORD_VERSION, DEPLOYMENT_RECORD_VERSION)]) {
      const kept = structuredClone(earlier);
      expect(isCurrentLegalAcceptance(earlier)).toBe(true);
      expect(earlier).toEqual(kept);
    }
  });
});

// Review, 2026-11-17: a form records only a pair some page showed. Terms 2026-11-12.2 promises the face blur, so it may
// never be recorded beside the no-blur Privacy version, which would leave that job unblurred.
describe("the versions a form may record", () => {
  it("records exactly a pair a page showed, and refuses a pair no page showed", () => {
    expect(PAIRS_A_PAGE_SHOWED[0]).toEqual({ terms_version: TERMS_VERSION, privacy_version: PRIVACY_VERSION });
    // A start under 2026-11-25.2 records the current pair: both 2026-11-25.2. A form opened before it still records the
    // pair it showed: Terms 2026-11-23.4 beside Privacy 2026-11-23.2, or, before Terms 2026-11-23.4, Terms 2026-11-23.3
    // beside Privacy 2026-11-23.2, or, before Terms 2026-11-23.3, both 2026-11-23.2, or, before 2026-11-23.2, Terms
    // 2026-11-21.1 beside Privacy 2026-11-23.1, or, before Privacy 2026-11-23.1, the 2026-11-21.1 pair.
    // Since 2026-11-29.1 a start records both 2026-11-29.1, and a form opened before it the 2026-11-25.2 pair it showed.
    // Since 2026-12-01.1 a start records both 2026-12-01.1, and a form opened before it the 2026-11-29.1 pair it showed.
    // Since Terms 2026-12-01.2 a start records Terms 2026-12-01.2 beside Privacy 2026-12-01.1, and a form opened before
    // it the 2026-12-01.1 pair it showed.
    // Since Terms 2026-12-08.1 a start records Terms 2026-12-08.1 beside Privacy 2026-12-01.1, and a form opened before it
    // the 2026-12-01.2 pair it showed.
    // Since 2026-12-09.1 a start records both 2026-12-09.1, and a form opened before it the Terms 2026-12-08.1 and Privacy
    // 2026-12-01.1 pair it showed.
    // Since 2026-12-10.1 a start records both 2026-12-10.1, and a form opened before it the 2026-12-09.1 pair it showed.
    expect(shownVersionsCount(SITE_RECORD_VERSION, SITE_RECORD_VERSION, AFTER))
      .toEqual({ terms_version: SITE_RECORD_VERSION, privacy_version: SITE_RECORD_VERSION });
    expect(shownVersionsCount(DEPLOYMENT_RECORD_VERSION, DEPLOYMENT_RECORD_VERSION, AFTER))
      .toEqual({ terms_version: DEPLOYMENT_RECORD_VERSION, privacy_version: DEPLOYMENT_RECORD_VERSION });
    expect(shownVersionsCount(FREE_FOR_ALL_TERMS_VERSION, MEET_WORDS_VERSION, AFTER))
      .toEqual({ terms_version: FREE_FOR_ALL_TERMS_VERSION, privacy_version: MEET_WORDS_VERSION });
    expect(shownVersionsCount(NO_CHARGE_TERMS_VERSION, MEET_WORDS_VERSION, AFTER))
      .toEqual({ terms_version: NO_CHARGE_TERMS_VERSION, privacy_version: MEET_WORDS_VERSION });
    expect(shownVersionsCount(MEET_WORDS_VERSION, MEET_WORDS_VERSION, AFTER))
      .toEqual({ terms_version: MEET_WORDS_VERSION, privacy_version: MEET_WORDS_VERSION });
    expect(shownVersionsCount(DESCRIBE_FIRST_VERSION, DESCRIBE_FIRST_VERSION, AFTER))
      .toEqual({ terms_version: DESCRIBE_FIRST_VERSION, privacy_version: DESCRIBE_FIRST_VERSION });
    expect(shownVersionsCount(NO_TESTED_ANSWER_VERSION, NO_TESTED_ANSWER_VERSION, AFTER))
      .toEqual({ terms_version: NO_TESTED_ANSWER_VERSION, privacy_version: NO_TESTED_ANSWER_VERSION });
    expect(shownVersionsCount(LIBRARY_MODEL_TERMS_VERSION, COMPANY_APPLICATION_VERSION, AFTER))
      .toEqual({ terms_version: LIBRARY_MODEL_TERMS_VERSION, privacy_version: COMPANY_APPLICATION_VERSION });
    expect(shownVersionsCount(COMPANY_ESTIMATE_TERMS_VERSION, COMPANY_APPLICATION_VERSION, AFTER))
      .toEqual({ terms_version: COMPANY_ESTIMATE_TERMS_VERSION, privacy_version: COMPANY_APPLICATION_VERSION });
    expect(shownVersionsCount(COMPANY_APPLICATION_VERSION, COMPANY_APPLICATION_VERSION, AFTER))
      .toEqual({ terms_version: COMPANY_APPLICATION_VERSION, privacy_version: COMPANY_APPLICATION_VERSION });
    expect(shownVersionsCount(LAUNCH_COPY_VERSION, CITY_STATE_PRIVACY_VERSION, AFTER))
      .toEqual({ terms_version: LAUNCH_COPY_VERSION, privacy_version: CITY_STATE_PRIVACY_VERSION });
    expect(shownVersionsCount(LAUNCH_COPY_VERSION, LAUNCH_COPY_VERSION, AFTER))
      .toEqual({ terms_version: LAUNCH_COPY_VERSION, privacy_version: LAUNCH_COPY_VERSION });
    // A form opened before 2026-11-21.1 still records the 2026-11-19.1 pair it showed, and one opened before 2026-11-19.1
    // the 2026-11-17.1 pair.
    expect(shownVersionsCount(NO_EARLY_TRIAL_VERSION, NO_EARLY_TRIAL_VERSION, AFTER))
      .toEqual({ terms_version: NO_EARLY_TRIAL_VERSION, privacy_version: NO_EARLY_TRIAL_VERSION });
    expect(shownVersionsCount(NO_FACE_BLUR_VERSION, NO_FACE_BLUR_VERSION, AFTER))
      .toEqual({ terms_version: NO_FACE_BLUR_VERSION, privacy_version: NO_FACE_BLUR_VERSION });
    for (const pair of PAIRS_A_PAGE_SHOWED)
      expect(shownVersionsCount(pair.terms_version, pair.privacy_version, AFTER)).toEqual(pair);
    for (const [terms, privacy] of [["2026-11-12.2", NO_FACE_BLUR_VERSION], [NO_FACE_BLUR_VERSION, "2026-11-13.1"],
      [NO_FACE_BLUR_VERSION, "2026-11-12.2"], ["2026-11-12.1", "2026-11-12.1"], ["2026-11-12.2", "2026-11-02.1"],
      [NO_FACE_BLUR_VERSION, NO_EARLY_TRIAL_VERSION], [NO_EARLY_TRIAL_VERSION, NO_FACE_BLUR_VERSION], ["2026-11-12.2", NO_EARLY_TRIAL_VERSION],
      [NO_EARLY_TRIAL_VERSION, LAUNCH_COPY_VERSION], [LAUNCH_COPY_VERSION, NO_EARLY_TRIAL_VERSION], [NO_FACE_BLUR_VERSION, LAUNCH_COPY_VERSION],
      ["2026-11-12.2", LAUNCH_COPY_VERSION], [NO_EARLY_TRIAL_VERSION, CITY_STATE_PRIVACY_VERSION],
      [LAUNCH_COPY_VERSION, COMPANY_APPLICATION_VERSION], [COMPANY_APPLICATION_VERSION, CITY_STATE_PRIVACY_VERSION],
      [COMPANY_APPLICATION_VERSION, LAUNCH_COPY_VERSION], [COMPANY_ESTIMATE_TERMS_VERSION, CITY_STATE_PRIVACY_VERSION],
      [COMPANY_ESTIMATE_TERMS_VERSION, LAUNCH_COPY_VERSION], [COMPANY_ESTIMATE_TERMS_VERSION, COMPANY_ESTIMATE_TERMS_VERSION],
      [LIBRARY_MODEL_TERMS_VERSION, CITY_STATE_PRIVACY_VERSION], [LIBRARY_MODEL_TERMS_VERSION, LAUNCH_COPY_VERSION],
      [LIBRARY_MODEL_TERMS_VERSION, LIBRARY_MODEL_TERMS_VERSION], [NO_TESTED_ANSWER_VERSION, COMPANY_APPLICATION_VERSION],
      [LIBRARY_MODEL_TERMS_VERSION, NO_TESTED_ANSWER_VERSION], [COMPANY_ESTIMATE_TERMS_VERSION, NO_TESTED_ANSWER_VERSION],
      [NO_TESTED_ANSWER_VERSION, ANNOUNCED_SUPERSEDED_VERSION], [ANNOUNCED_SUPERSEDED_VERSION, NO_TESTED_ANSWER_VERSION],
      [DESCRIBE_FIRST_VERSION, NO_TESTED_ANSWER_VERSION], [NO_TESTED_ANSWER_VERSION, DESCRIBE_FIRST_VERSION],
      [DESCRIBE_FIRST_VERSION, COMPANY_APPLICATION_VERSION], [LIBRARY_MODEL_TERMS_VERSION, DESCRIBE_FIRST_VERSION],
      [MEET_WORDS_VERSION, DESCRIBE_FIRST_VERSION], [DESCRIBE_FIRST_VERSION, MEET_WORDS_VERSION], [MEET_WORDS_VERSION, NO_TESTED_ANSWER_VERSION],
      [NO_CHARGE_TERMS_VERSION, DESCRIBE_FIRST_VERSION], [NO_CHARGE_TERMS_VERSION, NO_CHARGE_TERMS_VERSION], [DESCRIBE_FIRST_VERSION, NO_CHARGE_TERMS_VERSION],
      [FREE_FOR_ALL_TERMS_VERSION, DESCRIBE_FIRST_VERSION], [FREE_FOR_ALL_TERMS_VERSION, FREE_FOR_ALL_TERMS_VERSION], [MEET_WORDS_VERSION, FREE_FOR_ALL_TERMS_VERSION],
      [DEPLOYMENT_RECORD_VERSION, MEET_WORDS_VERSION], [FREE_FOR_ALL_TERMS_VERSION, DEPLOYMENT_RECORD_VERSION], [NO_CHARGE_TERMS_VERSION, DEPLOYMENT_RECORD_VERSION],
      [DEPLOYMENT_RECORD_VERSION, DESCRIBE_FIRST_VERSION], [SITE_RECORD_VERSION, DEPLOYMENT_RECORD_VERSION],
      [DEPLOYMENT_RECORD_VERSION, SITE_RECORD_VERSION], [SITE_RECORD_VERSION, MEET_WORDS_VERSION]])
      expect(shownVersionsCount(terms, privacy, AFTER), `${terms} ${privacy}`).toBeNull();
    // An account that holds such a pair from before is still current: the check is on what a form may record.
    expect(acceptedVersionsAreCurrent(NO_FACE_BLUR_VERSION, "2026-11-13.1", AFTER)).toBe(true);
  });
});

// Audit G-13: a new Terms or Privacy version keeps counting earlier acceptances unless it is marked as asking again.
describe("a new version with no decision written", () => {
  const earlier = { [NO_EARLY_TRIAL_VERSION]: [NO_FACE_BLUR_VERSION, "2026-11-12.2"] };
  it("keeps counting the previous version and what counted beside it", () => {
    expect([...versionsStillCounting("2099-01-01.1", NO_EARLY_TRIAL_VERSION, earlier, new Set())].sort())
      .toEqual(["2026-11-12.2", NO_FACE_BLUR_VERSION, NO_EARLY_TRIAL_VERSION, "2099-01-01.1"]);
  });
  it("asks everyone again when it is marked as asking again", () => {
    expect([...versionsStillCounting("2099-01-01.1", NO_EARLY_TRIAL_VERSION, earlier, new Set(["2099-01-01.1"]))])
      .toEqual(["2099-01-01.1"]);
  });
  it("follows a written decision over the default", () => {
    expect([...versionsStillCounting(NO_EARLY_TRIAL_VERSION, NO_FACE_BLUR_VERSION, earlier, new Set())].sort())
      .toEqual(["2026-11-12.2", NO_FACE_BLUR_VERSION, NO_EARLY_TRIAL_VERSION]);
  });
  it("marks no current version as asking again", () => expect([...LEGAL_VERSIONS_THAT_ASK_AGAIN]).toEqual([]));
});

// Terms 2026-12-10.1 (spec 2026-12-09, "The site profile comes back"): only Terms whose words say a site's record is shown
// to a company reading its job cover it; every earlier version does not.
describe("Terms that cover a site's record", () => {
  it("is exactly 2026-12-10.1", () => {
    expect([...TERMS_VERSIONS_WITH_SITE_RECORD]).toEqual(["2026-12-10.1"]);
    expect(termsCoverSiteRecord("2026-12-10.1")).toBe(true);
    for (const version of ["2026-12-09.1", "2026-12-08.1", "2026-12-01.2", "2026-11-12.2", "", null, undefined, 20261210])
      expect(termsCoverSiteRecord(version), String(version)).toBe(false);
  });
});

// Task 30 review, Important 1: the Terms 2026-11-15.4 / Privacy 2026-11-15.5 pair (the words of 2026-11-02.1, which no
// longer counts) counted while a Terms update was announced. It counts at no time now.
describe("the 2026-11-15.4 / 2026-11-15.5 pair", () => {
  it("never counts, before the current version's effective moment or after it", () => {
    const effective = legalEffectiveAtMs(TERMS_VERSION);
    for (const now of [effective - 3_600_000, effective - 1, effective, effective + 86_400_000])
      expect(acceptedVersionsAreCurrent("2026-11-15.4", "2026-11-15.5", now), String(now)).toBe(false);
  });
});
