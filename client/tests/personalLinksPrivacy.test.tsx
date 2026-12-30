// @vitest-environment jsdom
/**
 * Privacy 2026-12-28.1 (owner, 2026-12-28: see who used an outreach link; "just change it to today") is in force the day it
 * is published, 08:00 UTC on December 28, 2026. The Terms do not change: 2027-01-02.1 is still announced for January 2, so
 * until then only the Terms are pending, and after it nothing is. The sentences are those of
 * `docs/legal/privacy-2026-12-28-changes.md`.
 */
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";

vi.mock("@/contexts/AuthContext", () => {
  const auth = { currentUser: null, userData: null, logout: async () => {} };
  return { useAuth: () => auth, useOptionalAuth: () => auth };
});

import { CurrentLegalVersionNote, LegalUpdateBanner, PreviousLegalVersionNote } from "@/components/site/LegalVersionNotes";
import { PERSONAL_LINKS_PRIVACY_VERSION, PREVIOUS_PRIVACY_VERSION, PRIVACY_VERSION, TERMS_VERSION, VISIT_LOCATION_PRIVACY_VERSION,
  acceptedVersionsAreCurrent, legalEffectiveAtMs, legalEffectiveDate } from "@/lib/legalAcceptance";
import Privacy from "@/pages/Privacy";

const VERSION = "2026-12-28.1";
const IN_FORCE = Date.parse("2026-12-28T08:00:00Z");
const TERMS_IN_FORCE = Date.parse("2027-01-02T08:00:00Z");
const BEFORE_TERMS = [Date.parse("2026-12-29T08:00:00Z"), Date.parse("2026-12-31T12:00:00Z"), TERMS_IN_FORCE - 1];
const AFTER_TERMS = [TERMS_IN_FORCE, Date.parse("2027-02-01T00:00:00Z")];

function at(now: number) {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(now);
}
afterEach(() => {
  vi.useRealTimers();
});

const text = (node: Element) => (node.textContent ?? "").replace(/\s+/g, " ");

describe("Privacy 2026-12-28.1", () => {
  it("keeps December 28 as the start date when the privacy address moves", () => {
    expect([PERSONAL_LINKS_PRIVACY_VERSION, PREVIOUS_PRIVACY_VERSION]).toEqual([VERSION, VERSION]);
    expect(PRIVACY_VERSION).toBe("2026-12-29.1");
    expect(legalEffectiveAtMs(VERSION)).toBe(IN_FORCE);
    expect(legalEffectiveDate(VERSION)).toBe("December 28, 2026");
    // The Terms do not change, and a visit's place still starts on January 2.
    expect(TERMS_VERSION).toBe("2027-01-02.3");
    expect(VISIT_LOCATION_PRIVACY_VERSION).toBe("2027-01-02.1");
  });

  it("asks nobody to agree again", () => {
    for (const now of [...BEFORE_TERMS, ...AFTER_TERMS])
      for (const privacy of [VERSION, "2027-01-02.2", "2027-01-02.1", "2026-12-23.2", "2026-11-12.2"])
        expect(acceptedVersionsAreCurrent("2026-12-23.2", privacy, now), `${privacy} ${now}`).toBe(true);
  });

  it("says each new sentence", () => {
    at(BEFORE_TERMS[0]);
    const page = text(render(<Privacy />).container);
    for (const sentence of [
      "When you check a job on our website, we keep your description, the result and any video you add, without its sound. No deployment company sees a check.",
      "When we email you a personal link to our website, we keep the address we sent it to and record when the link is first opened, when someone first types, presses the check button, sees a result or signs up on that visit, and when the link was last used. Our staff see this, so they know whether the link was used and whether to write to you again. We do not record what is typed before it is sent. If you forward the link, or an email security tool opens it, that shows as your link being used.",
      "to check a job you describe on our website, for which OpenAI reads your description and what your video shows, and Google Gemini reads the video; to learn from the job checks we keep what sites need, and to improve them;",
      "From January 2, 2027, while website analytics is on, we use your IP address to work out roughly where a visit comes from:",
      "to see whether the personal links we email are used;",
      "The only use that California law could treat as sharing for cross-context behavioral advertising is Meta advertising measurement, described below. It starts on for visitors in the United States, and you can turn it off at any time.",
      "Website analytics and Meta advertising measurement leave out what you type, your email address, your video and private links.",
      "A personal link we email to one address is separate. While website analytics is on in the browser that opens it, we record the steps taken with that link, as “What we collect” says, beside the address we sent it to. We keep those records on our own servers and do not send them to Google Analytics, PostHog or Meta. “Turn all off” stops this. A job check you send from that page is still linked to the email the link came in.",
      "Personal links we email365 days after we made the link. The address we sent the link to, our own label for the message, and when the link was opened and used. We delete it sooner if you ask.",
      "Job checks on our websiteOne year after the check. The description, the result, technical details and any video the check used, without its sound. A video no check used is deleted after one day. We delete a check sooner if you ask and we can find it.",
    ]) expect(page.split(sentence), sentence).toHaveLength(2);
    expect(page).not.toContain("optional marketing cookies");
    expect(page).toContain("Effective December 29, 2026");
  });

  it("says beside the website analytics choice and in its notice that an emailed link is recorded", () => {
    for (const file of ["client/src/components/CookieConsent.tsx", "client/src/components/site/MeasurementNotice.tsx"])
      expect(readFileSync(file, "utf8").replace(/\s+/g, " "), file).toContain(
        "If you open a personal link we emailed you, we also record when it is opened and used, beside the address we sent it to, for 365 days.");
  });

  it("says on the Questions page what staff see of an invitation", () => {
    expect(readFileSync("client/src/pages/Beta.tsx", "utf8")).toContain(
      "Staff can also see when the link was opened, and whether someone started typing, pressed the check button, saw a result or signed up. They never see what you type before you send it. This includes forwarded links. We keep the invitation details for one year. Turning off website analytics stops us recording these steps. A check you submit is still linked to the invitation.");
  });

  it.each(BEFORE_TERMS)("announces the Terms alone, and no page calls the Privacy Policy pending, at %s", now => {
    at(now);
    render(<LegalUpdateBanner />);
    const banner = screen.getByRole("region", { name: "Terms update" });
    expect(banner).toHaveTextContent("New Terms take effect January 2, 2027. Until then, the previous version applies.");
    expect(banner).not.toHaveTextContent("Privacy");
    expect(within(banner).getByRole("link", { name: "Terms" })).toHaveAttribute("href", "/terms");
    const notes = render(<><CurrentLegalVersionNote document="privacy" /><PreviousLegalVersionNote document="privacy" /></>).container;
    expect(notes).toHaveTextContent("This version replaced the previous version (version 2026-12-28.1, effective December 28, 2026).");
    expect(notes).toHaveTextContent("This version applied until December 29, 2026, when the current Privacy Policy (version 2026-12-29.1) took effect.");
    expect(notes).not.toHaveTextContent(/takes effect on|applies until/);
  });

  it.each(AFTER_TERMS)("announces nothing once the Terms are in force too, at %s", now => {
    at(now);
    const { container } = render(<><LegalUpdateBanner /><CurrentLegalVersionNote document="privacy" /></>);
    expect(screen.queryByRole("region", { name: /update$/ })).toBeNull();
    expect(container).toHaveTextContent("This version replaced the previous version (version 2026-12-28.1, effective December 28, 2026).");
    expect(container).not.toHaveTextContent("takes effect on");
  });
});
