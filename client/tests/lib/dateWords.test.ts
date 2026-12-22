import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { calendarDateInWords } from "@/lib/dateWords";
import { siteSawApplicationLine } from "@/lib/companyJobActivity";
import { postedOnInWords, sharedOnInWords } from "@/lib/companyJobPage";
import { FINAL_TERMS_AGREED_LINE } from "@/lib/finalTerms";
import { pilotOfferedLine, pilotRequestReminderBody } from "@/lib/pilotOffers";
import { simulationAskedOn } from "@/lib/simulationRequest";
import { dateInWords } from "@/lib/siteAnswer";

/** 5 pm on 21 December in California, when UTC is already the 22nd. */
const EVENING = "2026-12-22T01:00:00.000Z";
const zone = process.env.TZ;
beforeAll(() => { process.env.TZ = "America/Los_Angeles"; });
afterAll(() => { if (zone === undefined) delete process.env.TZ; else process.env.TZ = zone; });

describe("a press or a posting on a page", () => {
  it("reads as the reader's own day", () => {
    expect(FINAL_TERMS_AGREED_LINE(EVENING)).toBe("Agreed Dec 21, 2026.");
    expect(postedOnInWords(EVENING)).toBe("Posted Dec 21, 2026");
    expect(pilotOfferedLine(EVENING)).toBe("Offered to you Dec 21, 2026.");
    expect(dateInWords(EVENING)).toBe("December 21, 2026");
    expect(siteSawApplicationLine(EVENING)).toBe("The site saw your application on December 21, 2026.");
    expect(simulationAskedOn(EVENING)).toBe("December 21, 2026");
  });
});

describe("a calendar date a person picked", () => {
  it("is that date in every zone", () => {
    expect(calendarDateInWords("2026-12-22", { year: "numeric", month: "short", day: "numeric" })).toBe("Dec 22, 2026");
  });
});

describe("an email or a PDF", () => {
  it("says the day in Eastern time, wherever it is written", () => {
    // 11 pm on the 21st in New York.
    const late = "2026-12-22T04:00:00.000Z";
    expect(sharedOnInWords(late)).toBe("Shared December 21, 2026");
    expect(pilotRequestReminderBody(late, late)).toContain("on December 21 and");
  });
});
