// @vitest-environment jsdom
/**
 * Privacy 2027-01-02.1 (approximate location, owner, 2026-12-24) is published ahead: the 2026-12-23.2 policy stays in
 * force until it takes effect, at 08:00 UTC on January 2, 2027 (midnight Pacific), and nothing needs a deploy.
 */
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";

import { CurrentLegalVersionNote, LegalUpdateBanner, PreviousLegalVersionNote } from "@/components/site/LegalVersionNotes";
import { PRIVACY_VERSION, PREVIOUS_PRIVACY_VERSION, REGISTERED_NAME_VERSION, TERMS_VERSION, VISIT_LOCATION_PRIVACY_VERSION,
  acceptedVersionsAreCurrent, buildLegalAcceptanceRecord, isCurrentLegalAcceptance, legalEffectiveAtMs, legalEffectiveDate,
  legalUpdatePending, shownVersionsCount } from "@/lib/legalAcceptance";

const NEW = "2027-01-02.1";
const OLD = "2026-12-23.2";
const PUBLISHED = Date.parse("2026-12-24T12:00:00Z");
const BEFORE_MIDNIGHT = Date.parse("2027-01-01T23:59:59Z");
const AFTER_MIDNIGHT = Date.parse("2027-01-02T00:00:00Z");
const IN_FORCE = Date.parse("2027-01-02T08:00:00Z");
const PENDING = [PUBLISHED, BEFORE_MIDNIGHT, AFTER_MIDNIGHT, IN_FORCE - 1];
const AFTER = [IN_FORCE, Date.parse("2027-02-01T00:00:00Z")];

function at(now: number) {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(now);
}
afterEach(() => {
  vi.useRealTimers();
  window.localStorage.clear();
});

const banner = () => screen.queryByRole("region", { name: "Privacy Policy update" });

describe("Privacy 2027-01-02.1, published ahead", () => {
  it("is the published Privacy Policy, with 2026-12-23.2 before it and the Terms unchanged", () => {
    expect([VISIT_LOCATION_PRIVACY_VERSION, PRIVACY_VERSION, PREVIOUS_PRIVACY_VERSION, TERMS_VERSION])
      .toEqual([NEW, NEW, OLD, REGISTERED_NAME_VERSION]);
    expect(legalEffectiveAtMs(NEW)).toBe(IN_FORCE);
    expect(legalEffectiveDate(NEW)).toBe("January 2, 2027");
  });

  it.each([...PENDING, ...AFTER])("records the published version and keeps counting the one before, at %s", now => {
    at(now);
    expect(buildLegalAcceptanceRecord({ acceptedAt: "now" })).toMatchObject({ terms_version: OLD, privacy_version: NEW });
    // A form opened before this release showed the pair it records.
    expect(shownVersionsCount(OLD, OLD)).toEqual({ terms_version: OLD, privacy_version: OLD });
    expect(shownVersionsCount(OLD, NEW)).toEqual({ terms_version: OLD, privacy_version: NEW });
    // Nobody is asked to agree again, before or after.
    for (const privacy of [OLD, NEW, "2026-12-23.1", "2026-12-15.1", "2026-11-12.2"])
      expect(acceptedVersionsAreCurrent(OLD, privacy), privacy).toBe(true);
    expect(isCurrentLegalAcceptance({ accepted_terms: true, terms_version: OLD, privacy_version: OLD,
      terms_url: "/terms", privacy_url: "/privacy", accepted_at: "then" })).toBe(true);
  });

  it.each(PENDING)("announces the Privacy Policy alone until it takes effect, at %s", now => {
    at(now);
    expect(legalUpdatePending()).toBe(true);
    render(<LegalUpdateBanner />);
    expect(banner()).toHaveTextContent("Our updated Privacy Policy takes effect on January 2, 2027. Until then, the previous version applies.");
    expect(banner()).not.toHaveTextContent("Terms");
    expect(screen.getByRole("link", { name: "Privacy Policy" })).toHaveAttribute("href", "/privacy");
  });

  it.each(AFTER)("drops the notice once it is in force, at %s", now => {
    at(now);
    expect(legalUpdatePending()).toBe(false);
    render(<LegalUpdateBanner />);
    expect(banner()).toBeNull();
  });

  it("says on each policy page which one applies, and leaves the Terms pages as they were", () => {
    at(AFTER_MIDNIGHT);
    const pending = render(<><CurrentLegalVersionNote document="privacy" /><PreviousLegalVersionNote document="privacy" /></>).container;
    expect(pending).toHaveTextContent("This version takes effect on January 2, 2027. Until then, the previous version (version 2026-12-23.2, effective December 23, 2026) applies.");
    expect(pending).toHaveTextContent("This version applies until January 2, 2027, when the updated Privacy Policy (version 2027-01-02.1) takes effect.");
    const terms = render(<><CurrentLegalVersionNote document="terms" /><PreviousLegalVersionNote document="terms" /></>).container;
    expect(terms).toHaveTextContent("This version replaced the previous version (version 2026-12-16.1, effective December 16, 2026).");
    expect(terms).toHaveTextContent("when the current Terms (version 2026-12-23.2) took effect.");
  });

  it("says after it took effect that it replaced 2026-12-23.2", () => {
    at(IN_FORCE);
    const notes = render(<><CurrentLegalVersionNote document="privacy" /><PreviousLegalVersionNote document="privacy" /></>).container;
    expect(notes).toHaveTextContent("This version replaced the previous version (version 2026-12-23.2, effective December 23, 2026).");
    expect(notes).toHaveTextContent("when the current Privacy Policy (version 2027-01-02.1) took effect.");
  });
});

describe("what website analytics records", () => {
  it("is said, with its start date, in the website notice and beside the choice", async () => {
    const read = (file: string) => readFileSync(file, "utf8").replace(/\s+/g, " ");
    const policy = "While website analytics is on, we use your IP address to work out roughly where a visit comes from: the country, the state and the city, never your exact location. We look this up on our own servers. We keep the country, state and city with the visit record for 30 days, and we do not keep the IP address with it. We also use the address to tell people from automated visits.";
    expect(read("client/src/pages/Privacy.tsx")).toContain(policy);
    expect(read("client/src/pages/PrivacyPrevious.tsx")).not.toContain("roughly where");
    expect(read("client/src/components/site/MeasurementNotice.tsx")).toContain("From January 2, 2027, we also use your IP address to work out roughly where a visit comes from: the country, the state and the city, never your exact location.");
    expect(read("client/src/components/CookieConsent.tsx")).toContain("From January 2, 2027, also roughly where you are: country, state and city.");
  });
});
