// @vitest-environment node
/** Secrets are taken out span by span where a company reads a site's words; the job is not held (stress test, 2026-12-08). */
import { describe, expect, it, vi } from "vitest";

vi.mock("../utils/field-encryption", () => ({ decryptFieldValue: async (value: unknown) => value }));
vi.mock("../../client/src/lib/firebaseAdmin", () => ({ default: {}, dbAdmin: {}, authAdmin: null, storageAdmin: null }));
vi.mock("../logger", () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }));

const { siteWordsDeterministic } = await import("../utils/freeTextScreening");
const { describedJobSentenceHold } = await import("../utils/describedJob");
const none = { names: [], addresses: [], contacts: [] };

describe("the company's view of a site's words", () => {
  it.each([
    ["The door code 4512 opens the cage.", "The door code [removed] opens the cage."],
    ["Gate code is 77# and the dock is left.", "Gate code is [removed] and the dock is left."],
    ["The alarm code: 9921, off at six.", "The alarm code: [removed], off at six."],
    ["Wifi password is Pelican-Tango-88 on the floor.", "Wifi password is [removed] on the floor."],
    ["wifi password Pelican88", "wifi password [removed]"],
    ["Use password: hunter2 for the tablet.", "Use password: [removed] for the tablet."],
    ["Card 4111 1111 1111 1111 pays.", "Card [removed] pays."],
    ["card 4111-1111-1111-1111", "card [removed]"],
    ["IBAN DE89 3704 0044 0532 0130 00 please", "IBAN [removed] please"],
    ["iban GB82WEST12345698765432", "iban [removed]"],
  ])("removes the span of %j", (typed, shown) => {
    expect(siteWordsDeterministic(typed, none)).toBe(shown);
  });

  it("leaves ordinary numbers and words alone", () => {
    for (const text of [
      "Move 12 cartons of 40 lb each, about 100 an hour, three shifts.",
      "Each carton has a barcode and a QR code on the side.",
      "SKU 48213 and part 4111 are on the label, bay 12.",
      "Order 20261 ships on 2026 pallets, weight 4111 lb.",
      "The error code shows on the screen when the code is wrong.",
      "Robots log in with a password manager the shop already has.",
      "The door code panel is new. The gate code reader is old.",
      "Gate code: ask the guard.",
      "Rate 1,200 units per hour, 4111 boxes.",
    ]) expect(siteWordsDeterministic(text, none)).toBe(text);
  });

  it("does not hold the job for a secret", () => {
    for (const text of ["The door code 4512 opens the cage.", "Wifi password is Pelican-Tango-88.", "Card 4111 1111 1111 1111 pays.",
      "IBAN DE89 3704 0044 0532 0130 00 please"]) expect(describedJobSentenceHold(text)).toBeNull();
  });
});
