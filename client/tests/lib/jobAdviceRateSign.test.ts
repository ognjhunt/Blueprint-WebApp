/**
 * "@" written as a rate ("5 workers @ $18/hr") does not stop the job check. Every other "@" still does, and emails and
 * handles are refused by the screen or by the contact detector that runs straight after it, in the page and on the server.
 */
import { describe, expect, it } from "vitest";
import { containsContactDetails } from "@/lib/contactRedaction";
import { safeAdviceText } from "@/lib/jobAdvice";

const sent = (words: string) => safeAdviceText(words) && !containsContactDetails(words);

describe("@ as a rate sign", () => {
  it.each([
    "5 workers @ $18/hr pack boxes.",
    "Pack kits. 5 workers @ 60 per hour.",
    "Boxes come 24 @ 12 lb each.",
    "We fold towels @ 300 an hour.",
    "Two lines @ 40/min, 6 days a week.",
    "3 packers @$18 an hour.",
    "We pack 500 bags @ 2.5 kg each.",
    "The robot cell runs @ 60 parts per hour.",
  ])("is checked: %s", words => {
    expect(sent(words)).toBe(true);
  });

  it.each([
    "Write to owner@example.test today.",
    "Write to owner @ example.test today.",
    "Write to ops @ acmefoods . com today.",
    "Write to ops @ 24 . com today.",
    "Reach us @acmefoods for boxes.",
    "Reach us @ acmefoods for boxes.",
    "Find us @5starfoods for boxes.",
    "Find us @ 5starfoods for boxes.",
    "Our handle is @5551234 for boxes.",
    "Mail owner@siteplant about boxes.",
    "We pack boxes. @harborfresh",
    "Call us @ 415-555-0134 about boxes.",
    "Call us @ 4155550134 about boxes.",
    "We pack boxes @ 12 Market Street.",
    "Text us @ 55512 about boxes.",
    "Text Dana @ 55512 about boxes.",
    "Call the dock @ 4417 about boxes.",
    "Find us on instagram @ 12345 for boxes.",
    "Our insta @ 24 for boxes.",
    "Write to ops@24 about boxes.",
    "Write to ops @24hourpacking about boxes.",
    "Write to ops @ 24 dot com today.",
    "Write to 5 @ 6.com today.",
    "Pack boxes @ 415 555 0134.",
    "Pack boxes @ +1 415 555 0134.",
    "Pack boxes @ 555-0134.",
  ])("is still refused: %s", words => {
    expect(sent(words)).toBe(false);
  });
});
