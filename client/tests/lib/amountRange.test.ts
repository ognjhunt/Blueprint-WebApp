/**
 * An amount range ("500-1000 orders a day") has the shape of a seven-digit phone number. It is read as an amount only when
 * both figures are round and what they count, or a period, follows them. Every common shape of a phone number is still
 * removed, a round one too (the privacy hard stop).
 */
import { describe, expect, it } from "vitest";
import { containsContactDetails, removeContactDetails } from "@/lib/contactRedaction";
import { safeAdviceText } from "@/lib/jobAdvice";
import { waitlistSchema } from "../../../server/utils/taskUpdateInput";
import { WAITLIST_VERSION } from "@/lib/taskUpdates";

const signup = (task: string) => waitlistSchema.safeParse(
  { email: "owner@plant.example", task, kind: "packing_kitting", source: "self", consent: WAITLIST_VERSION }).success;

describe("an amount range is not a phone number", () => {
  it.each([
    "We pack 500-1000 orders a day into boxes.",
    "We pack 500\u20131000 orders a day into boxes.",
    "We ship 800-1200 packages a night.",
    "Pick 800-1200 boxes a day.",
    "We make 1500-2500 sandwiches a day by hand.",
    "We pick 2000-3000 lines per shift.",
    "We wash 5000-8000 trays.",
    "We take 5000-10000 orders.",
    "We fold 500-1,000 towels an hour.",
    "We sort 500 - 1500 garments each day.",
    "We label 750-1250 widgets per shift.",
    "We pack 500-1000 small orders a day.",
    "We make 900-1100 meals.",
    "We strip 600-1400 sheets a day.",
    "We pack 500-1000/day into boxes.",
    "We pack 500-1000 orders/day.",
    "We pack 500-1000 a day.",
    "WE PACK 500-1000 ORDERS A DAY.",
    "We sort 750-1250 blue widgets per shift.",
    "Parts weigh 200-1000 g each.",
    "We pack 125-1000 cans an hour.",
    "We grill 500-1000 burgers a day.",
    "We press 400-1000 clean uniforms a day in two shifts.",
    "We stock 500-1200 SKUs.",
  ])("%s", words => {
    expect(removeContactDetails(words)).toBe(words.normalize("NFKC"));
    expect(containsContactDetails(words)).toBe(false);
    expect(safeAdviceText(words)).toBe(true);
    expect(signup(words)).toBe(true);
  });

  it.each([
    "461-0721", "461 0721", "555-0134", "555-222-9111", "555 222 9111", "(555) 222-9111", "555.222.9111", "5552229111",
    "415-5550199", "461-7210", "555-2368", "+1 415 555 0134", "(415) 555-0134", "020 7946 0958", "07700900123",
    "0171-1234567", "2345-6789", "612 345 678", "461\u20130721",
  ])("still removes %s", phone => {
    // "Orders:" reads an ungrouped or en-dash number as a reference number, as it did before this rule; not tried here.
    for (const words of [`Ring ${phone} about the boxes.`, `Ask for Dana at ${phone} about boxes.`,
      ...(/^0\d+$|\u2013/.test(phone) ? [] : [`Orders: ${phone}`])]) {
      expect(removeContactDetails(words), words).toContain("[removed]");
      expect(containsContactDetails(words), words).toBe(true);
      expect(signup(words), words).toBe(false);
    }
  });

  it.each([
    "Call 500-1000 orders a day.",
    "Text 500-1000 boxes",
    "Our number is 500-1000 orders",
    "Orders: 461-0721 each day",
    "Ask for Dana at 461-7210 every day.",
    "Ask for Dana at 461-7210, 500 boxes.",
    "555-2368 customers can call",
    "Fax 500-1000 per day",
    "555 500-1000 orders",
    "500-1000-2000 orders",
  ])("keeps refusing %s", words => {
    expect(containsContactDetails(words), words).toBe(true);
    expect(signup(words), words).toBe(false);
  });

  // Round numbers are phone numbers too. What people write after one ("M-F", "can help", "days") is not an amount.
  it.each([
    "Dana 450-2500 M-F 9 to 5.", "Dana 450-2500 m-f.", "Dana 450-2500 T/Th.", "Dana is on 450-2500 can show you the dock.",
    "Dana, 450-2500 days.", "Dana: 450-2500 days, 450-2600 nights.", "Dana 450-2500 hours 9 to 5.", "Dana 450-2500 each day.",
    "Front desk 450-2500 every day.", "Ask for Dana at 450-2500 every weekday.", "Dana 450-2500 twice a day.",
    "Dana 450-2500 once per shift.", "Dana 450-2500 three times a week.", "Dana 450-2500 before noon every day.",
    "Dana 450-2500 works a night shift.",
    "Dana 450-2500 needs a day's notice.", "Dana 450-2500 needs a day to answer.", "Dana 450-2500 is a day person.", "Dana 450-2500 runs a day crew.",
    "Dana 450-2500 mornings a day before.", "Dana 450-2500 a few times a day.", "Tell Dana at 450-2500 a day ahead.", "Tell Dana at 450-2500 a day or two before.", "Tell Dana at 450-2500 at least a day ahead.",
    "Dana 450-2500 within an hour.", "Dana 450-2500 case manager.", "Dana 450-2500 parts desk.", "Dana 450-2500 picks up after nine.", "Dana 450-2500 orders the boxes.", "Dana 450-2500 orders department.",
    "Dana 450-2500 unit 5.", "Dana 450-2500 order desk.", "Dana 450-2500 Boxes arrive at noon.", "Dana 450-2500\nBoxes arrive at noon.",
    "Dana 450-2500, boxes arrive at noon.", "Dana 450-2500 or 450-2600.", "Dana (450-2500) orders.",
    "Area code 415, 450-2500 orders.", "Dana 415 450-2500 orders.", "Dana (415) 450-2500 orders.", "Dana 1-415-450-2500 orders.",
    "Dana 450-2500-1 orders.", "Dana 455-2500 orders.", "Dana 555-2350 orders.", "Dana 450-2501 orders.", "Dana 950-2500 per our agreement.",
    "Text Dana at 450-2500 orders", "Phone: 450-2500 orders", "WhatsApp 450-2500 orders", "Dana 20-7946-0950 orders.", "Dana 98760-43210 orders.",
  ])("removes a round phone number: %s", words => {
    expect(removeContactDetails(words), words).toContain("[removed]");
    expect(containsContactDetails(words), words).toBe(true);
    expect(signup(words), words).toBe(false);
  });

  it("does not read the next line as what the figures count", () => {
    expect(removeContactDetails("Dana 450-2500\nboxes arrive at noon.")).toBe("Dana [removed]\nboxes arrive at noon.");
  });

  it.each(["450-2500 M-F", "450-2500 days", "450-2500 can help", "450-2500 every day", "415 450-2500 orders", "461-0721 boxes", "555-222-9111 boxes a day", "Call 415-5550199", "Phone 500-1000 orders", "461-7210 each day"])(
    "the quick screen still refuses %s", words => {
      expect(safeAdviceText(`We pack boxes. ${words}`)).toBe(false);
    });

  it("leaves the 2026-11-19 rules giving the text they gave", () => {
    expect(removeContactDetails("We pack 500-1000 orders a day.", "2026-11-19")).toBe("We pack [removed] orders a day.");
    expect(removeContactDetails("We pack 800-1200 boxes a day.", "2026-11-19")).toBe("We pack [removed] boxes a day.");
    expect(removeContactDetails("1000-2000 boxes, 461-0721", "2026-11-19")).toBe("1000-2000 boxes, [removed]");
  });
});
