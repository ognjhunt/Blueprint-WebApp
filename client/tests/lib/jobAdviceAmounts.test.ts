/**
 * Ordinary figures have a phone number's count of digits: a yearly volume, a part number, a list of bag sizes. They are
 * read as what they are only where the words beside them say so, and every way of writing a number to reach someone at
 * stays refused (the privacy hard stop). Pinned both ways.
 */
import { describe, expect, it } from "vitest";
import { containsContactDetails, removeContactDetails } from "@/lib/contactRedaction";
import { safeAdviceText } from "@/lib/jobAdvice";
import { adviceRequest } from "../../../server/routes/job-advice";
import { ADVICE_VERSION } from "@/lib/jobAdvice";

const sent = (task: string) => adviceRequest.safeParse({ task, consent: ADVICE_VERSION }).success;

describe("an ordinary figure is checked", () => {
  it.each([
    "We pick 1200000 units a year",
    "We ship 2500000 parcels per year",
    "Scan part 7731204 labels",
    "Scan part number 7731204 all day",
    "Sort 1.200.000 letters",
    "We pick 1 200 000 units a year",
    "Pack bags of 25 50 100 lb",
    "Cut fabric in sizes 10 12 16 20",
    "Shelves 24 36 48 60 inches",
    "Stack bags of 25 50 100",
  ])("%s", words => {
    expect(removeContactDetails(words)).toBe(words);
    expect(containsContactDetails(words)).toBe(false);
    expect(safeAdviceText(words)).toBe(true);
    expect(sent(words)).toBe(true);
  });
});

describe("a number to reach someone at is still refused", () => {
  it.each([
    "555-222-9111", "555 222 9111", "(555) 222-9111", "555.222.9111", "5552229111", "555-0134", "461 0721", "4610721",
    "5551234", "+1 415 555 0134", "+44 20 7946 0958", "020 7946 0958", "612 345 678", "06 12 34 56 78", "20 30 40 50",
  ])("%s", phone => {
    for (const words of [`Packing work, ${phone}`, `My number is ${phone} for the job`, `Dana ${phone} every day`])
      expect(sent(words), words).toBe(false);
  });
  it.each([
    "call 5551234", "reach me 5551234", "Call 5551234 units", "ring me on 1200000 boxes", "my number is 5551234 units",
    "Call about part 5551234", "text 25 50 100 lb", "call me about sizes 10 12 16 20", "my cell 20 30 40 50 boxes",
    "555 1234 units", "555.123.456 units", "612 345 678 units", "0612345 units 06 12 34 56 boxes", "Order 415-555-0199 units",
    "part 415 555 0199", "bags of 415 555 0199",
    // A count is read by the rules of an amount range: round, with a plural or a period straight after it.
    "Dana 5551234 boxes", "Dana 5551230 parts desk", "Dana 5551230 a day ahead", "Dana 5551230 Boxes arrive at noon",
    "Dana 5551230 picks up after nine", "Dana 5551230 can help", "Parts: 5551230", "Dana 555 600 700 can help",
    // An "@" before figures that is a handle or a number, not a rate.
    "Reach me on insta @ 12345", "call @ 55512", "Text us @ 55512",
  ])("%s", words => {
    expect(sent(`Packing work. ${words}`), words).toBe(false);
  });
});
