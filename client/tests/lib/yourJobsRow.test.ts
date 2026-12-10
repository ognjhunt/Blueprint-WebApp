import { describe, expect, it } from "vitest";
import { placeLine, postedDate, rowTitle } from "@/lib/yourJobsRow";

describe("the place line of a row in Your jobs", () => {
  it("says the place once when the name and the place are the same or one holds the other", () => {
    expect(placeLine("Austin, TX", "Austin, TX")).toBe("Austin, TX");
    expect(placeLine("6801 Burnet Road, Austin, TX", "6801 Burnet Road, Austin, TX")).toBe("6801 Burnet Road, Austin, TX");
    expect(placeLine("austin tx", "Austin, TX")).toBe("Austin, TX");
    expect(placeLine("Burnet Road", "6801 Burnet Road, Austin, TX")).toBe("6801 Burnet Road, Austin, TX");
    expect(placeLine("6801 Burnet Road, Austin, TX", "Austin, TX")).toBe("6801 Burnet Road, Austin, TX");
  });
  it("keeps both when they differ, and the one that is given when only one is", () => {
    expect(placeLine("UT Austin", "Austin, TX")).toBe("UT Austin · Austin, TX");
    expect(placeLine("UT Austin", "")).toBe("UT Austin");
    expect(placeLine("", "Austin, TX")).toBe("Austin, TX");
  });
});

describe("the title of a row in Your jobs", () => {
  it("keeps the job's own words", () => {
    expect(rowTitle("  Move totes  to the line ", null)).toBe("Move totes to the line");
  });
  it("never shows the server's old placeholder; it says when the job was posted", () => {
    expect(postedDate("2026-12-03T15:00:00Z")).toBe("Dec 3, 2026");
    expect(rowTitle("Task statement pending", "2026-12-03T15:00:00Z")).toBe("Untitled job, posted Dec 3, 2026");
    expect(rowTitle("", "2026-12-03T15:00:00Z")).toBe("Untitled job, posted Dec 3, 2026");
    expect(rowTitle("", null)).toBe("Untitled job");
  });
});
