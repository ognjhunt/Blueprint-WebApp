// @vitest-environment jsdom
/**
 * Terms and Privacy 2027-01-02.1 (owner, 2026-12-24: the approximate location of a website visit; a notice on the website
 * in place of an email before a material change) are published ahead: the 2026-12-23.2 versions stay in force until they
 * take effect, at 08:00 UTC on January 2, 2027 (midnight Pacific), and nothing needs a deploy. Privacy 2027-01-02.2 (owner, the
 * same day: one sentence about a video) replaced 2027-01-02.1 before that date. Privacy 2026-12-28.1 (owner,
 * 2026-12-28) replaced that in turn and is in force already, so what is still announced is the Terms, and the place of a visit
 * still starts on January 2.
 */
import { readFileSync } from "node:fs";
import type { ReactElement } from "react";
import { hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, within } from "@testing-library/react";

vi.mock("@/contexts/AuthContext", () => {
  const auth = { currentUser: { uid: "u1", email: "ops@example.test" }, userData: { finishedOnboarding: true }, logout: async () => {} };
  return { useAuth: () => auth, useOptionalAuth: () => auth };
});
vi.mock("@/lib/firebaseAuthHeaders", () => ({ withFirebaseAuthHeaders: async () => ({}) }));

import { AppShell } from "@/components/blueprint/app/AppShell";
import { MinimalSiteLayout } from "@/components/site/MinimalSiteLayout";
import { CurrentLegalVersionNote, LegalUpdateBanner, PreviousLegalVersionNote } from "@/components/site/LegalVersionNotes";
import { PRIVACY_VERSION, PREVIOUS_PRIVACY_VERSION, REGISTERED_NAME_VERSION, TERMS_VERSION, PERSONAL_LINKS_PRIVACY_VERSION, POSTED_VIDEO_PRIVACY_VERSION, VISIT_LOCATION_PRIVACY_VERSION,
  acceptedVersionsAreCurrent, buildLegalAcceptanceRecord, isCurrentLegalAcceptance, legalEffectiveAtMs, legalEffectiveDate,
  legalUpdatePending, PREVIOUS_TERMS_VERSION, shownVersionsCount, WEBSITE_NOTICE_TERMS_VERSION } from "@/lib/legalAcceptance";

const NEW = "2027-01-02.1";
const NEW_PRIVACY = "2027-01-02.2";
const LINKS_PRIVACY = "2026-12-28.1";
const CONTACT_TERMS = "2027-01-02.3";
const CONTACT_PRIVACY = "2026-12-29.1";
const OLD = "2026-12-23.2";
const PUBLISHED = Date.parse("2026-12-29T12:00:00Z");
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
  document.body.innerHTML = "";
});

const banner = () => screen.queryByRole("region", { name: "Terms update" });

describe("Terms and Privacy 2027-01-02.1, published ahead", () => {
  it("keep their original dates after the contact changes", () => {
    expect([POSTED_VIDEO_PRIVACY_VERSION, PRIVACY_VERSION, PREVIOUS_PRIVACY_VERSION]).toEqual([NEW_PRIVACY, CONTACT_PRIVACY, LINKS_PRIVACY]);
    expect(PERSONAL_LINKS_PRIVACY_VERSION).toBe(LINKS_PRIVACY);
    expect(legalEffectiveDate(LINKS_PRIVACY)).toBe("December 28, 2026");
    expect(VISIT_LOCATION_PRIVACY_VERSION).toBe(NEW);
    expect([WEBSITE_NOTICE_TERMS_VERSION, TERMS_VERSION, PREVIOUS_TERMS_VERSION]).toEqual([NEW, CONTACT_TERMS, REGISTERED_NAME_VERSION]);
    for (const version of [NEW, NEW_PRIVACY, CONTACT_TERMS]) {
      expect(legalEffectiveAtMs(version)).toBe(IN_FORCE);
      expect(legalEffectiveDate(version)).toBe("January 2, 2027");
    }
  });

  it.each([...PENDING, ...AFTER])("records the published versions and keeps counting the ones before, at %s", now => {
    at(now);
    expect(buildLegalAcceptanceRecord({ acceptedAt: "now" })).toMatchObject({ terms_version: CONTACT_TERMS, privacy_version: CONTACT_PRIVACY });
    // A form opened before this release showed the pair it records.
    expect(shownVersionsCount(OLD, OLD)).toEqual({ terms_version: OLD, privacy_version: OLD });
    expect(shownVersionsCount(NEW, NEW)).toEqual({ terms_version: NEW, privacy_version: NEW });
    expect(shownVersionsCount(NEW, NEW_PRIVACY)).toEqual({ terms_version: NEW, privacy_version: NEW_PRIVACY });
    expect(shownVersionsCount(NEW, LINKS_PRIVACY)).toEqual({ terms_version: NEW, privacy_version: LINKS_PRIVACY });
    // No page showed the releases mixed.
    expect([shownVersionsCount(OLD, NEW), shownVersionsCount(NEW, OLD), shownVersionsCount(OLD, NEW_PRIVACY)]).toEqual([null, null, null]);
    // Nobody is asked to agree again, before or after.
    for (const terms of [CONTACT_TERMS, NEW, OLD, "2026-12-16.1", "2026-11-12.2"])
      for (const privacy of [CONTACT_PRIVACY, LINKS_PRIVACY, NEW_PRIVACY, NEW, OLD, "2026-12-23.1", "2026-12-15.1", "2026-11-12.2"])
        expect(acceptedVersionsAreCurrent(terms, privacy), `${terms} ${privacy}`).toBe(true);
    // Whoever was already asked again still is: announcing this update brings no older acceptance back.
    for (const [terms, privacy] of [["2026-11-12.1", "2026-11-12.1"], ["2026-11-15.4", "2026-11-15.5"], ["2026-11-25.1", "2026-11-25.1"]])
      expect(acceptedVersionsAreCurrent(terms, privacy), `${terms} ${privacy}`).toBe(false);
    expect(isCurrentLegalAcceptance({ accepted_terms: true, terms_version: OLD, privacy_version: OLD,
      terms_url: "/terms", privacy_url: "/privacy", accepted_at: "then" })).toBe(true);
  });

  // The new "Changes" wording promises this notice, so it has to reach public and signed-in pages.
  const layouts = [["a public page", () => <MinimalSiteLayout>page</MinimalSiteLayout>],
    ["a signed-in page", () => <AppShell active="overview" breadcrumb="Overview">page</AppShell>]] as const;
  describe.each(layouts)("the notice on %s", (_name, layout) => {
    it.each(PENDING)("names only the Terms until they take effect, at %s", now => {
      at(now);
      expect(legalUpdatePending()).toBe(true);
      render(layout());
      expect(banner()).toHaveTextContent("New Terms take effect January 2, 2027. Until then, the previous version applies.");
      expect(banner()).not.toHaveTextContent("Privacy");
      expect(within(banner()!).getByRole("link", { name: "Terms" })).toHaveAttribute("href", "/terms");
    });

    it.each(AFTER)("is gone once they are in force, at %s", now => {
      at(now);
      expect(legalUpdatePending()).toBe(false);
      render(layout());
      expect(banner()).toBeNull();
    });
  });

  it("says on the Terms pages which one applies, before and after", () => {
    at(AFTER_MIDNIGHT);
    const notes = () => render(<><CurrentLegalVersionNote document="terms" /><PreviousLegalVersionNote document="terms" /></>);
    const pending = notes();
    expect(pending.container).toHaveTextContent("This version takes effect on January 2, 2027. Until then, the previous version (version 2026-12-23.2, effective December 23, 2026) applies.");
    expect(pending.container).toHaveTextContent(`This version applies until January 2, 2027, when the updated Terms (version ${CONTACT_TERMS}) take effect.`);
    pending.unmount();
    at(IN_FORCE);
    const after = notes().container;
    expect(after).toHaveTextContent("This version replaced the previous version (version 2026-12-23.2, effective December 23, 2026).");
    expect(after).toHaveTextContent(`when the current Terms (version ${CONTACT_TERMS}) took effect.`);
  });

  it.each([...PENDING, ...AFTER])("says on the privacy pages that 2026-12-29.1 is in force and pending nowhere, at %s", now => {
    at(now);
    const { container } = render(<><CurrentLegalVersionNote document="privacy" /><PreviousLegalVersionNote document="privacy" /></>);
    expect(container).toHaveTextContent("This version replaced the previous version (version 2026-12-28.1, effective December 28, 2026).");
    expect(container).toHaveTextContent(`This version applied until December 29, 2026, when the current Privacy Policy (version ${CONTACT_PRIVACY}) took effect.`);
    expect(container).not.toHaveTextContent(/takes effect on|applies until/);
  });
});

/**
 * The public pages are built once, on a deploy, and React takes up the built markup (`scripts/prerender.tsx`, `main.tsx`). A
 * page built before January 2 and opened after it, or by someone who closed the notice, must not be drawn again from nothing.
 */
describe("a public page built while the notice was up", () => {
  const Legal = () => <MinimalSiteLayout><CurrentLegalVersionNote document="terms" /><CurrentLegalVersionNote document="privacy" /></MinimalSiteLayout>;
  async function open(page: ReactElement, builtAt: number, openedAt: number) {
    at(builtAt);
    // jsdom defines `document` and `window`; the build has neither.
    vi.stubGlobal("document", undefined);
    vi.stubGlobal("window", undefined);
    let html: string;
    try { html = renderToString(page); } finally { vi.unstubAllGlobals(); }
    const container = document.body.appendChild(document.createElement("div"));
    container.innerHTML = html;
    const built = { header: container.querySelector("header"), notice: banner(), text: container.querySelector("main")?.textContent };
    at(openedAt);
    const redrawn = vi.fn();
    let root!: ReturnType<typeof hydrateRoot>;
    await act(async () => { root = hydrateRoot(container, page, { onRecoverableError: redrawn }); });
    return { container, built, redrawn, close: () => { act(() => root.unmount()); container.remove(); } };
  }

  it.each(AFTER)("loses it without being redrawn, at %s", async now => {
    const { container, built, redrawn, close } = await open(<Legal />, PUBLISHED, now);
    expect(built.notice).not.toBeNull();
    expect(built.text).toContain("This version takes effect on January 2, 2027.");
    expect(redrawn).not.toHaveBeenCalled();
    expect(container.querySelector("header")).toBe(built.header);
    expect(banner()).toBeNull();
    expect(container).not.toHaveTextContent("This version takes effect on");
    expect(container).toHaveTextContent("This version replaced the previous version (version 2026-12-23.2, effective December 23, 2026).");
    close();
  });

  it("keeps it until then", async () => {
    const { container, built, redrawn, close } = await open(<Legal />, PUBLISHED, IN_FORCE - 1);
    expect(redrawn).not.toHaveBeenCalled();
    expect(banner()).toBe(built.notice);
    expect(container.querySelector("main")?.textContent).toBe(built.text);
    close();
  });

  it("does not show it again to someone who closed it, and is not redrawn for them", async () => {
    const first = await open(<Legal />, PUBLISHED, PUBLISHED);
    fireEvent.click(screen.getByRole("button", { name: "Dismiss the Terms update notice" }));
    expect(banner()).toBeNull();
    first.close();
    const { container, built, redrawn, close } = await open(<Legal />, PUBLISHED, PUBLISHED + 1);
    expect(built.notice).not.toBeNull();
    expect(redrawn).not.toHaveBeenCalled();
    expect(container.querySelector("header")).toBe(built.header);
    expect(banner()).toBeNull();
    close();
  });

  it("built after January 2 has no notice to lose", async () => {
    const { container, built, redrawn, close } = await open(<Legal />, IN_FORCE, IN_FORCE + 1);
    expect(built.notice).toBeNull();
    expect(redrawn).not.toHaveBeenCalled();
    expect(container.querySelector("main")?.textContent).toBe(built.text);
    close();
  });
});

describe("what website analytics records", () => {
  it("is said, with its start date, in the website notice and beside the choice", async () => {
    const read = (file: string) => readFileSync(file, "utf8").replace(/\s+/g, " ");
    const policy = "From January 2, 2027, while website analytics is on, we use your IP address to work out roughly where a visit comes from: the country, the state and the city, never your exact location. We look this up on our own servers. We keep the country, state and city with the visit record for 30 days, and we do not keep the IP address with it. We also use the address to tell people from automated visits.";
    expect(read("client/src/pages/Privacy.tsx")).toContain(policy);
    expect(read("client/src/pages/PrivacyPrevious.tsx")).toContain(policy);
    expect(read("client/src/pages/PrivacyRegistered.tsx")).not.toContain("roughly where");
    const notice = read("client/src/components/site/MeasurementNotice.tsx");
    expect(notice).toContain("From January 2, 2027, we also use it to work out roughly where a visit comes from: the country, the state and the city, never your exact location. We look this up on our own servers. We keep the country, state and city with the visit record for 30 days, and we do not keep the IP address with it.");
    // Automated visits are told apart from the day this ships, so the notice does not date that.
    expect(notice).toContain("We use your IP address to tell people from automated visits. From January 2, 2027,");
    // A city someone types never reaches analytics; the visit's own city does from January 2.
    expect(notice).toContain("The code, the city you type and your job role stay out of analytics.");
    expect(notice).not.toContain("city name");
    expect(read("client/src/components/CookieConsent.tsx")).toContain("From January 2, 2027, also roughly where you are: country, state and city.");
  });
});
