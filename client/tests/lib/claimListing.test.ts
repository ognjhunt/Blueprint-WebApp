import { describe, expect, it } from "vitest";
import { COMPANIES_NOT_JOINED, notJoinedByClaimKey } from "@/data/companiesNotJoined";
import {
  applicationHref, claimArrivalRef, claimKeyFromSearch, claimKeyOf, claimKeyShape, jobLibraryPathWithClaim,
} from "@/lib/claimListing";
import { authReturnPath } from "@/lib/authReturnPath";
import { cleanArrivalTag } from "@/lib/arrivalSource";

describe("a listing's claim key (owner, 2026-12-16)", () => {
  it("is unique for every company not on Fullshift yet, and maps back to that company", () => {
    const keys = COMPANIES_NOT_JOINED.map(company => claimKeyOf(company.name));
    expect(new Set(keys).size).toBe(keys.length);
    for (const company of COMPANIES_NOT_JOINED) {
      const key = claimKeyOf(company.name);
      expect(claimKeyShape(key)).toBe(key);
      expect(notJoinedByClaimKey(key)).toBe(company);
      // The arrival ref survives the server's own cleaning unchanged.
      expect(cleanArrivalTag(claimArrivalRef(key))).toBe(claimArrivalRef(key));
    }
    expect(claimKeyOf("Collaborative Robotics (Cobot)")).toBe("collaborative-robotics-cobot");
    expect(claimKeyOf("Robot.com")).toBe("robot-com");
  });

  it("maps nothing but a key in our list", () => {
    for (const key of [null, "", "not-a-company", "Ultra", "ultra ", "<script>", "ultra--x"]) expect(notJoinedByClaimKey(key)).toBeNull();
  });

  it("is read from the address's own claim, or from inside next, and nothing else", () => {
    expect(claimKeyFromSearch("?claim=ultra")).toBe("ultra");
    expect(claimKeyFromSearch(`?next=${encodeURIComponent("/contact/robot-team?claim=dyna-robotics")}`)).toBe("dyna-robotics");
    for (const search of ["", "?claim=", "?claim=Acme%20Robotics", "?claim=%3Cscript%3E", "?claim=-x", `?claim=${"a".repeat(61)}`,
      "?company=Ultra", "?next=%2Fcontact%2Frobot-team"]) expect(claimKeyFromSearch(search)).toBeNull();
  });

  it("goes on the application link and through a sign-in, and is taken back only in its own shape", () => {
    expect(applicationHref("ultra")).toBe("/jobs?claim=ultra#partner-application");
    expect(applicationHref(null)).toBe("/jobs#partner-application");
    expect(applicationHref("Bad Key")).toBe("/jobs#partner-application");
    expect(jobLibraryPathWithClaim("/contact/robot-team", "ultra")).toBe("/contact/robot-team?claim=ultra");
    expect(jobLibraryPathWithClaim("/contact/robot-team#job-1", "ultra")).toBe("/contact/robot-team?claim=ultra#job-1");
    expect(jobLibraryPathWithClaim("/contact/robot-team", null)).toBe("/contact/robot-team");
    expect(authReturnPath("/contact/robot-team?claim=collaborative-robotics-cobot")).toBe("/contact/robot-team?claim=collaborative-robotics-cobot");
    expect(authReturnPath("/contact/robot-team?claim=ultra#job-abc")).toBe("/contact/robot-team?claim=ultra#job-abc");
    for (const path of ["/contact/robot-team?claim=", "/contact/robot-team?claim=Ultra", "/contact/robot-team?claim=a&next=x",
      "/contact/robot-team?other=ultra", "/contact/robot-team?claim=ultra\n"]) expect(authReturnPath(path)).toBeNull();
  });
});
