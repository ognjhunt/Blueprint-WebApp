// @vitest-environment node
/**
 * F-11, the rest of it (owner, 2026-11-30: "fix the letter-O phone number gap too"). A phone number written with the
 * letter O for a zero inside a run of digits ("512-555-O147") has held a described job since 2026-11-29. Probes the same
 * day found four forms that still passed: the letter l or I for a one inside a run ("5125550l47", "OI47"), a look-alike
 * letter standing alone between groups of digits ("512 555 O 1 4 7"), and "O" spoken as a digit in words. Each now holds;
 * the clean sentences below, with units, times and a pronoun beside numbers, still do not. Groups of one digit read as a
 * list, as before, unless a word that calls comes just before them ("Call 512 555 0 1 4 7").
 */
import { describe, expect, it, vi } from "vitest";

vi.mock("../../client/src/lib/firebaseAdmin", () => ({ default: {}, dbAdmin: {}, authAdmin: null, storageAdmin: null }));
vi.mock("../logger", () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }));

const { describedJobSentenceHold } = await import("../utils/describedJob");
const { containsContactDetails, letterOContactRuns, removeContactDetails } = await import("../../client/src/lib/contactRedaction");

describe("a phone number written with look-alike letters holds a described job", () => {
  const held = [
    "Call 512-555-O147 for the layout.",
    "Call 5125550l47 for the layout.",
    "Call 512-555-OI47 for the layout.",
    "Call 512 555 O 1 4 7 for the layout.",
    "Call 512 555 0 1 4 7 for the layout.",
    "Text me on 512 555 0 1 4 7.",
    "Call 512 555 0 I 4 7 for the layout.",
    "Call 512 555 l 1 4 7 for the layout.",
    // A review of PR #1490: every separator the phone detector reads, before the letter and back to the word that calls.
    // (Groups joined by "/" are one only in an area code's shape or after a word that calls, never "24/7", a fraction or a
    // date: `ordinary-job-words.test.ts`.)
    "Call 512,555 l 147 for the layout.",
    "Call (512) 555 · l 147 for the layout.",
    "Call five one two five five five O one four seven for the layout.",
    "Call five one two, five five five, o one four seven.",
  ];
  it.each(held)("%s", sentence => {
    expect(containsContactDetails(sentence)).toBe(true);
    expect(describedJobSentenceHold(sentence)).toBe("contact_detail");
  });

  const clean = [
    "Fill 5l and 10l jugs, about 20 an hour.",
    "Fill the 5l 10l 20l jugs from the tank.",
    "We start at five o'clock and stop at nine.",
    "Stack 12 boxes, I think 14 on Fridays.",
    "Swap the O-ring on press 4 every 200 cycles.",
    "Move 120 totes between line 1 and line 2 each hour.",
    "Rows A to O, bays 1 to 12, two levels.",
    "Sizes 0.5 1.5 2.5 3.5 and 4.5 inches.",
    "Bins 1 2 3 4 5 6 7 8 on the left rack.",
    // A review of PR #1489: alone after a number, "l" is a litre.
    "Fill 500 l 1000 l tanks every shift.",
    "Pour 5 l 10 l 20 l 50 l drums from the line.",
    "Fill 500 l, 1000 l and 2000 l tanks every shift.",
  ];
  it.each(clean)("not %s", sentence => {
    expect(containsContactDetails(sentence)).toBe(false);
    expect(describedJobSentenceHold(sentence)).toBeNull();
  });

  it("names the look-alike runs a name check is asked to confirm", () => {
    expect(letterOContactRuns("Call 512-555-OI47 for the layout.")).toEqual(["OI47"]);
  });

  it("removes a phone number spoken with \"O\" from what the other side reads", () => {
    expect(removeContactDetails("Call five one two five five five O one four seven.")).not.toMatch(/five|seven/i);
  });
});
