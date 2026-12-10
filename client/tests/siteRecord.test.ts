/**
 * A site's record, as a deployment company reading its job sees it (spec 2026-12-09, "The site profile comes back"): numbers,
 * one month and one label only, read back by `sanitizeSiteRecord`, which never throws and keeps nothing it does not know.
 */
import { describe, expect, it } from "vitest";
import {
  SITE_IDENTITY_NOTE, SITE_LOOKS_LINES, SITE_RECORD_HEADING, SITE_RECORD_NOTE, sanitizeSiteRecord, type SiteRecord,
} from "@/lib/siteRecord";
import { SITE_RECORD_VERSION, TERMS_VERSIONS_WITH_SITE_RECORD, legalEffectiveDate } from "@/lib/legalAcceptance";

const RECORD: SiteRecord = { jobsPosted: 2, sinceIso: "2026-12", companiesMet: 3, visits: 1, deployments: 1, looksWithin: "day",
  wouldWorkAgain: { n: 2, m: 3 } };

describe("the words", () => {
  it("are the drafted words, word for word", () => {
    expect(SITE_RECORD_HEADING).toBe("This site on Blueprint");
    expect(SITE_RECORD_NOTE).toBe("Counted since December 10, 2026, from what this site and the companies it met pressed on Blueprint. Blueprint has not checked what happened on site.");
    expect(SITE_IDENTITY_NOTE).toBe("Name, street address and contact details are shared only when you both agree to meet.");
    expect(SITE_LOOKS_LINES).toEqual({ day: "Usually looks at an application within a day",
      three_days: "Usually looks at an application within 3 days", week: "Usually looks at an application within a week" });
  });
});

describe("the note says since when (final2-review, Important 2)", () => {
  it("takes the day from the Terms that cover the record, not from a date typed by hand", () => {
    expect(SITE_RECORD_NOTE.startsWith(`Counted since ${legalEffectiveDate(SITE_RECORD_VERSION)}, `)).toBe(true);
    expect(TERMS_VERSIONS_WITH_SITE_RECORD[0]).toBe(SITE_RECORD_VERSION);
  });
});

describe("sanitizeSiteRecord", () => {
  it("is null for nothing, or for anything that is not a record", () => {
    for (const value of [null, undefined, "record", 3, [], {}, { ...RECORD, jobsPosted: 0 }, { ...RECORD, companiesMet: -1 },
      { ...RECORD, visits: 1.5 }, { ...RECORD, deployments: "1" }]) expect(sanitizeSiteRecord(value)).toBeNull();
  });

  it("keeps a whole record as it is, and only its own fields", () => {
    expect(sanitizeSiteRecord(RECORD)).toEqual(RECORD);
    expect(sanitizeSiteRecord({ ...RECORD, siteName: "Harbor Fresh Foods", jobIds: ["job-1"], again: "yes" })).toEqual(RECORD);
  });

  it("drops a count of fewer than three answers, or one that does not add up", () => {
    expect(sanitizeSiteRecord({ ...RECORD, wouldWorkAgain: { n: 1, m: 2 } })).not.toHaveProperty("wouldWorkAgain");
    expect(sanitizeSiteRecord({ ...RECORD, wouldWorkAgain: { n: 4, m: 3 } })).not.toHaveProperty("wouldWorkAgain");
    expect(sanitizeSiteRecord({ ...RECORD, wouldWorkAgain: { n: 1.5, m: 3 } })).not.toHaveProperty("wouldWorkAgain");
    expect(sanitizeSiteRecord({ ...RECORD, wouldWorkAgain: { n: 0, m: 3 } })?.wouldWorkAgain).toEqual({ n: 0, m: 3 });
  });

  it("drops a malformed month and an unknown label, and keeps the rest", () => {
    const { sinceIso: _kept, ...withoutMonth } = RECORD;
    for (const sinceIso of ["2026-13", "2026-12-01T00:00:00.000Z", "December 2026", 202612, ""])
      expect(sanitizeSiteRecord({ ...RECORD, sinceIso })).toEqual(withoutMonth);
    expect(sanitizeSiteRecord({ ...RECORD, looksWithin: "hour" })).not.toHaveProperty("looksWithin");
  });
});
