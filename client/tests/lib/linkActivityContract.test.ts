import { expect, it } from "vitest";
import { linkActivityOn } from "@/lib/linkActivityContract";
import { legalEffectiveAtMs, PERSONAL_LINKS_PRIVACY_VERSION } from "@/lib/legalAcceptance";

it("is on from the moment the policy that says so takes effect, and not before", () => {
  expect(PERSONAL_LINKS_PRIVACY_VERSION).toBe("2026-12-28.1");
  const from = legalEffectiveAtMs(PERSONAL_LINKS_PRIVACY_VERSION);
  expect(linkActivityOn(from - 1)).toBe(false);
  expect(linkActivityOn(from)).toBe(true);
});
