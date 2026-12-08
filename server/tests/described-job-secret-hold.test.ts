// @vitest-environment node
/** Secrets in a description hold the job like a phone number does; ordinary job numbers do not (stress test, 2026-12-08). */
import { describe, expect, it } from "vitest";
import { describedJobSentenceHold } from "../utils/describedJob";
import { FREE_TEXT_REDACTION_INSTRUCTION } from "../agents/tasks/free-text-redaction";

describe("describedJobSentenceHold: secrets", () => {
  it.each([
    "Pick cartons at the dock. The door code 4512 opens the cage.",
    "Gate code: ask the guard, then the lift is on the left.",
    "gate code is 77#",
    "The alarm code is 9921, we turn it off at six.",
    "Wifi password is Pelican-Tango-88 on the shop floor.",
    "wifi password Pelican88",
    "The wifi password is Pelican",
    "Use password: hunter2 for the tablet.",
    "The passcode 0420 unlocks the cabinet.",
    "Pay with card 4111 1111 1111 1111 please.",
    "card 4111-1111-1111-1111",
    "4111111111111111",
    "IBAN DE89 3704 0044 0532 0130 00",
    "iban GB82WEST12345698765432",
  ])("holds %s", text => {
    expect(describedJobSentenceHold(text)).toBe("contact_detail");
  });

  it.each([
    "Move 12 cartons of 40 lb each, about 100 an hour, three shifts.",
    "Each carton has a barcode and a QR code on the side.",
    "Scan the QR code 4512 times a day? No, 450 times.",
    "SKU 48213 and part 4111 are on the label, bay 12.",
    "Order 20261 ships on 2026 pallets, weight 4111 lb, 1 to 9 per tote.",
    "The error code shows on the screen when the code is wrong.",
    "Robots log in with a password manager that the shop already has.",
    "The door code panel is new. The gate code reader is old.",
    "Rate 1,200 units per hour, 24 hours, 7 days, 4111 boxes.",
  ])("does not hold %s", text => {
    expect(describedJobSentenceHold(text)).toBeNull();
  });
});

describe("FREE_TEXT_REDACTION_INSTRUCTION", () => {
  it("covers secrets, plates and street names without a number", () => {
    for (const word of ["door, gate, alarm", "passwords", "wifi", "payment card", "IBAN", "licence plates", "no number", "spelled out"])
      expect(FREE_TEXT_REDACTION_INSTRUCTION).toContain(word);
  });
});
