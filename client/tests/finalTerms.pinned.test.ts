/**
 * Final terms (owner, 2026-12-08): the two statements pinned word for word under their versions (the owner approved both
 * on 2026-12-08), their closed sets, the terms' validation and the words a card shows. A change to a statement without a
 * new version, and the owner's approval, fails here.
 */
import { describe, expect, it } from "vitest";
import {
  FINAL_TERMS_INVALID, FINAL_TERMS_COMPANY_LISTING_VERSIONS, FINAL_TERMS_COMPANY_STATEMENT, FINAL_TERMS_COMPANY_STATEMENT_VERSION,
  FINAL_TERMS_COMPANY_STATEMENT_VERSIONS_IN_FORCE, FINAL_TERMS_SITE_LISTING_VERSIONS, FINAL_TERMS_SITE_STATEMENT_VERSION,
  FINAL_TERMS_SITE_STATEMENT_VERSIONS_IN_FORCE, acceptedContractUrl, finalTermsFacts, finalTermsFigureLabel, finalTermsListable,
  FINAL_TERMS_COMPANY_STATEMENT_2, FINAL_TERMS_COMPANY_STATEMENT_2_VERSION, FINAL_TERMS_COMPANY_CURRENT_STATEMENT_VERSION,
  FINAL_TERMS_COMPANY_STATEMENT_TEXTS, FINAL_TERMS_SITE_STATEMENT_2_VERSION, FINAL_TERMS_SITE_CURRENT_STATEMENT_VERSION, finalTermsShowsEnding,
  FINAL_TERMS_COMPANY_STATEMENT_3, FINAL_TERMS_COMPANY_STATEMENT_3_VERSION, FINAL_TERMS_SITE_STATEMENT_3_VERSION,
  FINAL_TERMS_SITE_ORIGINAL_FULLSHIFT_VERSION, finalTermsOriginalFullshift, finalTermsSiteStatement3,
  finalTermsSiteStatement2, finalTermsSiteStatementFor,
  finalTermsSiteStatement, finalTermsWeeks, latestFinalTerms, openFinalTerms, sanitizeDeploymentHistory, sanitizeFinalTerms,
  type FinalTerms, type FinalTermsVersionView,
} from "@/lib/finalTerms";

const GOOD: FinalTerms = { startDate: "2026-12-14", endDate: "2027-01-10", robots: { count: 2, which: "Arm One" }, work: "Fold laundry",
  successRule: "Ten items a minute", siteProvides: ["power", "wifi"], sitePays: { kind: "monthly", low: 1000, high: 1500, setUp: 200 },
  afterPilot: "undecided" };

describe("the two final-terms statements, pinned", () => {
  it("keeps the company's words under its version", () => {
    expect({ version: FINAL_TERMS_COMPANY_STATEMENT_VERSION, text: FINAL_TERMS_COMPANY_STATEMENT }).toEqual({
      version: "final-terms-company-2026-12-08.1",
      text: "By pressing Send final terms, you offer these terms to the site as your own. Blueprint is not a party to them, does not check or guarantee them, and takes no fee or percentage. Any payment goes directly between you and the site. If the site agrees, Blueprint records it, and your Blueprint page may list this deployment by kind of job, length, robots and how it went, never with the site's name, place or contact details." });
  });

  it("keeps the site's words under its version, with the company's name", () => {
    expect(FINAL_TERMS_SITE_STATEMENT_VERSION).toBe("final-terms-site-2026-12-08.1");
    expect(finalTermsSiteStatement("North Robotics")).toBe("By pressing Agree to these terms, you record that you agree these terms with North Robotics. They are North Robotics's own terms: Blueprint is not a party to them, does not check or guarantee them, and charges nothing. Any payment goes directly between you and North Robotics. If you also sign a contract with North Robotics, that contract governs. North Robotics's Blueprint page may list this deployment by kind of job, length, robots and how it went, never with your name, place or contact details, and companies reading your later jobs see how many deployments you have agreed through Blueprint, never with whom.");
  });

  it("keeps the company's .2 words under their version", () => {
    expect({ version: FINAL_TERMS_COMPANY_STATEMENT_2_VERSION, text: FINAL_TERMS_COMPANY_STATEMENT_2 }).toEqual({
      version: "final-terms-company-2026-12-09.2",
      text: "By pressing Send final terms, you offer these terms to the site as your own. Blueprint is not a party to them, does not check or guarantee them, and takes no fee or percentage. Any payment goes directly between you and the site. If the site agrees, Blueprint records it, and your Blueprint page may list this deployment by kind of job, length, robots and how it went, including whether it finished as agreed or stopped early and the reason each of you recorded, never with the site's name, place or contact details. When it stops or its agreed length ends, we ask each of you how it went. Once three sites have answered, your page shows how many said the success rule was met and how many said they would work with you again." });
    expect(FINAL_TERMS_COMPANY_CURRENT_STATEMENT_VERSION).toBe("final-terms-company-2026-12-29.3");
    expect({ ...FINAL_TERMS_COMPANY_STATEMENT_TEXTS }).toEqual({ "final-terms-company-2026-12-08.1": FINAL_TERMS_COMPANY_STATEMENT,
      "final-terms-company-2026-12-09.2": FINAL_TERMS_COMPANY_STATEMENT_2,
      "final-terms-company-2026-12-29.3": FINAL_TERMS_COMPANY_STATEMENT_3 });
    expect([...FINAL_TERMS_COMPANY_STATEMENT_VERSIONS_IN_FORCE]).toEqual(["final-terms-company-2026-12-08.1", "final-terms-company-2026-12-09.2", "final-terms-company-2026-12-29.3"]);
  });

  it("keeps the site's .2 words under their version", () => {
    expect(FINAL_TERMS_SITE_STATEMENT_2_VERSION).toBe("final-terms-site-2026-12-09.2");
    expect(finalTermsSiteStatement2("North Robotics")).toBe("By pressing Agree to these terms, you record that you agree these terms with North Robotics. They are North Robotics's own terms: Blueprint is not a party to them, does not check or guarantee them, and charges nothing. Any payment goes directly between you and North Robotics. If you also sign a contract with North Robotics, that contract governs. North Robotics's Blueprint page may list this deployment by kind of job, length, robots and how it went, including whether it finished as agreed or stopped early and the reason each of you recorded, never with your name, place or contact details, and companies reading your later jobs see how many deployments you have agreed through Blueprint, never with whom. When it stops or its agreed length ends, we ask each of you how it went.");
    expect(FINAL_TERMS_SITE_CURRENT_STATEMENT_VERSION).toBe("final-terms-site-2026-12-29.3");
    expect([...FINAL_TERMS_SITE_STATEMENT_VERSIONS_IN_FORCE]).toEqual(["final-terms-site-2026-12-08.1", "final-terms-site-2026-12-09.2",
      "final-terms-site-2026-12-29.1", "final-terms-site-2026-12-29.3"]);
    expect(finalTermsSiteStatementFor("final-terms-site-2026-12-08.1", "North")).toBe(finalTermsSiteStatement("North"));
    expect(finalTermsSiteStatementFor("final-terms-site-2026-12-09.2", "North")).toBe(finalTermsSiteStatement2("North"));
    expect(finalTermsSiteStatementFor("made-up", "North")).toBeNull();
  });

  it("changes only our name for new offers and for earlier offers still open", () => {
    expect(FINAL_TERMS_COMPANY_STATEMENT_3).toBe(FINAL_TERMS_COMPANY_STATEMENT_2.replaceAll("Blueprint", "Fullshift"));
    for (const [version, current, earlier] of [
      [FINAL_TERMS_SITE_ORIGINAL_FULLSHIFT_VERSION, finalTermsOriginalFullshift, finalTermsSiteStatement],
      [FINAL_TERMS_SITE_STATEMENT_3_VERSION, finalTermsSiteStatement3, finalTermsSiteStatement2],
    ] as const) {
      const expected = earlier("{company}").replaceAll("Blueprint", "Fullshift").replaceAll("{company}", "Blueprint Engineering");
      expect(current("Blueprint Engineering")).toBe(expected);
      expect(finalTermsSiteStatementFor(version, "Blueprint Engineering")).toBe(expected);
    }
  });

  it("lists a deployment only when both sides pressed under wording that says so", () => {
    expect(FINAL_TERMS_COMPANY_LISTING_VERSIONS).toEqual([FINAL_TERMS_COMPANY_STATEMENT_VERSION, FINAL_TERMS_COMPANY_STATEMENT_2_VERSION, FINAL_TERMS_COMPANY_STATEMENT_3_VERSION]);
    expect(FINAL_TERMS_SITE_LISTING_VERSIONS).toEqual([FINAL_TERMS_SITE_STATEMENT_VERSION, FINAL_TERMS_SITE_STATEMENT_2_VERSION,
      FINAL_TERMS_SITE_ORIGINAL_FULLSHIFT_VERSION, FINAL_TERMS_SITE_STATEMENT_3_VERSION]);
    for (const company of [FINAL_TERMS_COMPANY_STATEMENT_VERSION, FINAL_TERMS_COMPANY_STATEMENT_2_VERSION, FINAL_TERMS_COMPANY_STATEMENT_3_VERSION])
      for (const site of [FINAL_TERMS_SITE_STATEMENT_VERSION, FINAL_TERMS_SITE_STATEMENT_2_VERSION,
      FINAL_TERMS_SITE_ORIGINAL_FULLSHIFT_VERSION, FINAL_TERMS_SITE_STATEMENT_3_VERSION])
        expect(finalTermsListable(company, site), `${company} ${site}`).toBe(true);
    expect(finalTermsListable(FINAL_TERMS_COMPANY_STATEMENT_VERSION, FINAL_TERMS_SITE_STATEMENT_VERSION)).toBe(true);
    expect(finalTermsListable(FINAL_TERMS_COMPANY_STATEMENT_VERSION, "other")).toBe(false);
    expect(finalTermsListable(undefined, FINAL_TERMS_SITE_STATEMENT_VERSION)).toBe(false);
  });

  it("shows the ending only when both sides agreed to it, including across the name change", () => {
    const [c1, c2, s1, s2] = [FINAL_TERMS_COMPANY_STATEMENT_VERSION, FINAL_TERMS_COMPANY_STATEMENT_2_VERSION, FINAL_TERMS_SITE_STATEMENT_VERSION,
      FINAL_TERMS_SITE_STATEMENT_2_VERSION];
    for (const company of [c1, c2, FINAL_TERMS_COMPANY_STATEMENT_3_VERSION])
      for (const site of [s1, s2, FINAL_TERMS_SITE_ORIGINAL_FULLSHIFT_VERSION, FINAL_TERMS_SITE_STATEMENT_3_VERSION])
        expect(finalTermsShowsEnding(company, site)).toBe(company !== c1 && (site === s2 || site === FINAL_TERMS_SITE_STATEMENT_3_VERSION));
    expect(finalTermsShowsEnding(c2, s2)).toBe(true);
    expect([finalTermsShowsEnding(c1, s1), finalTermsShowsEnding(c1, s2), finalTermsShowsEnding(c2, s1)]).toEqual([false, false, false]);
    expect([finalTermsShowsEnding(undefined, s2), finalTermsShowsEnding(c2, undefined), finalTermsShowsEnding(undefined, undefined)])
      .toEqual([false, false, false]);
  });
});

describe("final terms validation", () => {
  it("accepts well-formed terms with dates or weeks, and keeps them in one shape", () => {
    expect(sanitizeFinalTerms(GOOD)).toEqual(GOOD);
    const weeks = { ...GOOD, endDate: undefined, weeks: 6 };
    expect(sanitizeFinalTerms(weeks)).toMatchObject({ weeks: 6 });
    expect(finalTermsWeeks(GOOD)).toBe(4);
    expect(finalTermsWeeks({ startDate: "2026-12-14", weeks: 6 })).toBe(6);
  });

  it.each([
    ["end before start", { ...GOOD, endDate: "2026-12-01" }],
    ["both an end and weeks", { ...GOOD, weeks: 4 }],
    ["neither an end nor weeks", { ...GOOD, endDate: undefined }],
    ["a date that is not a day", { ...GOOD, startDate: "2026-02-30" }],
    ["no robots", { ...GOOD, robots: { count: 0, which: "Arm" } }],
    ["51 robots", { ...GOOD, robots: { count: 51, which: "Arm" } }],
    ["a robot name over 120 characters", { ...GOOD, robots: { count: 1, which: "x".repeat(121) } }],
    ["no work", { ...GOOD, work: "  " }],
    ["work over 1000 characters", { ...GOOD, work: "x".repeat(1001) }],
    ["a note over 1000 characters", { ...GOOD, note: "x".repeat(1001) }],
    ["an amount typed as words", { ...GOOD, sitePays: { kind: "once", low: "a lot", high: 5 } }],
    ["an amount below one cent", { ...GOOD, sitePays: { kind: "once", low: 0, high: 5 } }],
    ["by robot with no fleet rates", { ...GOOD, sitePays: { kind: "by_robot" } }],
    ["a duplicated provision", { ...GOOD, siteProvides: ["power", "power"] }],
    ["an unknown provision", { ...GOOD, siteProvides: ["gold"] }],
    ["an unknown field", { ...GOOD, price: 5 }],
    ["an http contract link", { ...GOOD, contractUrl: "http://example.com/c.pdf" }],
    ["a link with a password", { ...GOOD, contractUrl: "https://user:pw@example.com/c.pdf" }],
  ])("refuses %s", (_label, value) => {
    expect(sanitizeFinalTerms(value)).toBeNull();
  });

  it("takes an https link to the company's own document and drops nothing else", () => {
    expect(acceptedContractUrl("https://example.com/quote.pdf")).toBe("https://example.com/quote.pdf");
    expect(sanitizeFinalTerms({ ...GOOD, contractUrl: "https://example.com/quote.pdf", note: "Call us" }))
      .toMatchObject({ contractUrl: "https://example.com/quote.pdf", note: "Call us" });
  });

  it("keeps the known parts of If it stops, drops unknown codes and drops an empty one, never refusing the terms", () => {
    expect(sanitizeFinalTerms({ ...GOOD, ifItStops: { answer: "same_working_day" } })).toEqual({ ...GOOD, ifItStops: { answer: "same_working_day" } });
    expect(sanitizeFinalTerms({ ...GOOD, ifItStops: { answer: "same_working_day", pay: "gold" } })?.ifItStops).toEqual({ answer: "same_working_day" });
    expect(sanitizeFinalTerms({ ...GOOD, ifItStops: { answer: "never" } })).toEqual(GOOD);
    expect(sanitizeFinalTerms({ ...GOOD, ifItStops: {} })).toEqual(GOOD);
    expect(sanitizeFinalTerms({ ...GOOD, ifItStops: "fast" })).toEqual(GOOD);
    expect(sanitizeFinalTerms(GOOD)).not.toHaveProperty("ifItStops");
  });

  it("accepts rates per robot only with a fleet that has rates", () => {
    const fleet = [{ name: "Arm One", kind: "arm", rates: { day: 120 } }];
    expect(sanitizeFinalTerms({ ...GOOD, sitePays: { kind: "by_robot" }, fleet })).toMatchObject({ sitePays: { kind: "by_robot" } });
  });
});

describe("what a card says of the terms", () => {
  it("labels a company's figure as its own, paid directly to it, and names no price of Fullshift's", () => {
    expect(finalTermsFigureLabel("North")).toBe("North's own figure. Paid directly to North, not through Fullshift.");
    const site = finalTermsFacts(GOOD, "North", "site");
    expect(site.find(fact => fact.key === "pays")).toMatchObject({ label: "Cost to you", value: "$1,000 to $1,500 a month",
      more: ["One-time set-up: $200"], note: "North's own figure. Paid directly to North, not through Fullshift." });
    expect(finalTermsFacts({ ...GOOD, sitePays: { kind: "nothing" } }, "North", "site").find(fact => fact.key === "pays"))
      .toEqual({ key: "pays", label: "Cost to you", value: "Free" });
    expect(finalTermsFacts(GOOD, "North", "company").find(fact => fact.key === "pays")?.note)
      .toBe("Your own figure. Paid directly to you, not through Fullshift.");
  });

  it("shows If it stops as one row for both readers, and no row without it", () => {
    const terms = { ...GOOD, ifItStops: { answer: "same_working_day" as const } };
    for (const reader of ["site", "company"] as const) {
      expect(finalTermsFacts(terms, "North", reader)).toContainEqual(expect.objectContaining({ label: "If it stops", value: "A person answers the same working day." }));
      expect(finalTermsFacts(GOOD, "North", reader).some(fact => fact.label === "If it stops")).toBe(false);
    }
  });

  it("finds the open and the latest version", () => {
    const version = (n: number, status: FinalTermsVersionView["status"]): FinalTermsVersionView => ({ n, terms: GOOD, sentAtIso: "2026-12-08T00:00:00.000Z", status });
    expect(openFinalTerms([version(1, "agreed"), version(2, "open")])?.n).toBe(2);
    expect(latestFinalTerms([version(1, "agreed"), version(2, "withdrawn")])?.n).toBe(1);
    expect(openFinalTerms([version(1, "agreed")])).toBeNull();
  });

  it("reads a deployment history without anything but its fixed fields", () => {
    expect(sanitizeDeploymentHistory({ count: 2, items: [{ kind: "palletizing", weeks: 6, robots: 2, agreedMonth: "2026-12", siteName: "Acme",
      latestMark: { by: "site", state: "robot_working", atIso: "2026-12-20T00:00:00.000Z" } }, { weeks: "x" }] }))
      .toEqual({ count: 2, items: [{ kind: "palletizing", weeks: 6, robots: 2, agreedMonth: "2026-12",
        latestMark: { by: "site", state: "robot_working", atIso: "2026-12-20T00:00:00.000Z" }, status: "doing_the_job", recorded: [] }] });
  });
});

describe("a contract link that grows when it is encoded", () => {
  // 193 characters as typed; over 300 once its spaces and accented letters are percent-encoded, which is what is stored.
  const long = `https://files.example.com/${"Devis détaillé ".repeat(11)}.pdf`;

  it("is refused while typed, so nothing is taken that could not be read back", () => {
    expect(long.length).toBeLessThanOrEqual(300);
    expect(new URL(long).toString().length).toBeGreaterThan(300);
    expect(acceptedContractUrl(long)).toBeNull();
  });

  it("is named in the refusal", () => {
    // The box takes 300 typed characters, so the sentence says why a shorter link can still be too long.
    expect(FINAL_TERMS_INVALID).toContain("a link must start with https and be at most 300 characters, counting a space as 3 and an accented letter as 6");
  });
});
