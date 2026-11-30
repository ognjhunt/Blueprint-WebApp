import { describe, expect, it } from "vitest";
import { BOOKING_HOSTS, BOOKING_LINK_REFUSED, acceptedBookingUrl } from "@/lib/pilotOffers";
import { priceFindings } from "../../../scripts/qa/price-statements";

/** The company's booking link (owner, 2026-11-28, Part E): one pure rule, used by the offer route and the form. */
describe("the booking link rule", () => {
  it("accepts an https link on every listed scheduling service and on a subdomain of one", () => {
    for (const host of BOOKING_HOSTS) expect(acceptedBookingUrl(`https://${host}/team/intro`, null)).toBe(`https://${host}/team/intro`);
    expect(acceptedBookingUrl("https://acme.chilipiper.com/book/demo", null)).toBe("https://acme.chilipiper.com/book/demo");
    expect(acceptedBookingUrl("https://www.calendly.com/acme", null)).toBe("https://www.calendly.com/acme");
    expect(acceptedBookingUrl("  https://cal.com/acme  ", null)).toBe("https://cal.com/acme");
  });

  it("accepts the company's own website host, www. ignored on either side", () => {
    expect(acceptedBookingUrl("https://north.example/meet", "https://www.north.example")).toBe("https://north.example/meet");
    expect(acceptedBookingUrl("https://www.north.example/meet", "north.example")).toBe("https://www.north.example/meet");
    expect(acceptedBookingUrl("https://north.example/meet", null)).toBeNull();
  });

  it("refuses http, credentials, another host, a look-alike, too long, and anything that is not a URL", () => {
    for (const refused of ["http://calendly.com/acme", "https://user:secret@calendly.com/acme", "https://user@calendly.com/acme",
      "https://south.example/meet", "https://calendly.com.evil.example/acme", "https://notcalendly.com/acme",
      `https://calendly.com/${"a".repeat(300)}`, "calendly.com/acme", "not a url", "", "javascript:alert(1)", 42, null])
      expect(acceptedBookingUrl(refused, "https://north.example")).toBeNull();
  });

  it("says what is accepted in one short sentence, with no price", () => {
    expect(BOOKING_LINK_REFUSED).toBe("Use an https link on your website or a calendar service.");
    expect(priceFindings(BOOKING_LINK_REFUSED)).toEqual([]);
  });
});
