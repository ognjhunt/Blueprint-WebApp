/**
 * The 2026-10-15 reissue: the updated Terms and Privacy Policy are published
 * ahead of their effective date, the previous versions stay in force and stay
 * linked, and a dismissible banner announces the date until it arrives.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";

import { CurrentLegalVersionNote, LegalUpdateBanner, PreviousLegalVersionNote } from "@/components/site/LegalVersionNotes";
import { CONTACT_PRIVACY_VERSION, VISIT_LOCATION_PRIVACY_VERSION, legalEffectiveAtMs, legalEffectiveDate } from "@/lib/legalAcceptance";

// The 2026-11-11 revision (filming visits retired) follows the same convention. So does Privacy 2027-01-02.1, published
// ahead on 2026-12-24 (`visitLocationPrivacy.test.tsx` reads both sides of its date); these read after it.
const AFTER = new Date("2027-01-03T12:00:00Z");

function at(date: Date) {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(date);
}

afterEach(() => {
  vi.useRealTimers();
  window.localStorage.clear();
});

// 2026-11-12 (sharing is the service): the new version 2026-11-12.1 took effect at once, replacing the version published
// ahead for November 25 before that date, so no update is announced; the notes say which version replaced which. Later the
// same day 2026-11-12.2 replaced 2026-11-12.1 at once (owner: no limit on introductions), so the Terms' previous version
// is now 2026-11-12.1 (effective November 12). On 2026-11-13 Privacy 2026-11-13.1 replaced Privacy 2026-11-12.2 at once
// (owner decision 1: Anthropic for new jobs); the Terms did not change and keep 2026-11-12.2. On 2026-11-17 Terms and
// Privacy 2026-11-17.1 replaced Terms 2026-11-12.2 (effective November 12) and Privacy 2026-11-13.1 (effective
// November 13) at once (owner: no face blurring for new jobs). On 2026-11-19 Terms and Privacy 2026-11-19.1 replaced
// both 2026-11-17.1 documents (effective November 17) at once (owner: the early trial dropped). On 2026-11-21 Terms and
// Privacy 2026-11-21.1 replaced both 2026-11-19.1 documents (effective November 19) at once (owner: the launch-copy
// legal edits), and the current version's note lists the past versions by date (launch copy g-047). On 2026-11-23
// Privacy 2026-11-23.1 replaced Privacy 2026-11-21.1 (effective November 21) at once (owner: a company sees the city,
// state and country of a job); the Terms did not change and kept 2026-11-21.1. Later on 2026-11-23 Terms and Privacy
// 2026-11-23.2 replaced Terms 2026-11-21.1 (effective November 21) and Privacy 2026-11-23.1 (effective the same day) at
// once (owner: a company applies, and a site sees its name and website and accepts it). Later again on 2026-11-23 Terms
// 2026-11-23.3 replaced Terms 2026-11-23.2 (effective the same day) at once (owner: a company's estimate is its own,
// before a site visit, not a quote); the Privacy Policy did not change and kept 2026-11-23.2. Later still on 2026-11-23
// Terms 2026-11-23.4 replaced Terms 2026-11-23.3 (effective the same day) at once (owner: a model in a simulation from a
// public library stays under its own license; Fullshift does not own it and the Terms do not restrict it); the Privacy
// Policy did not change and kept 2026-11-23.2. On 2026-11-25 Terms and Privacy 2026-11-25.2 replaced Terms 2026-11-23.4
// and Privacy 2026-11-23.2 (both effective November 23) at once (owner: our first look stays with the site, and a
// company answers Apply, Not a fit or Need more details). On 2026-11-29 Terms and Privacy 2026-11-29.1 (a draft for the
// owner: the documents say what is live) replace both 2026-11-25.2 documents (effective November 25) at once. On
// 2026-12-01 Terms and Privacy 2026-12-01.1 (owner, "go with recs": pages say "meet", and the Privacy Policy names
// reading the public website of the company a site's work email names) replace both 2026-11-29.1 documents (effective
// November 29) at once. Later on 2026-12-01 Terms 2026-12-01.2 (owner, "i approve": the company section's money line says
// only that Fullshift does not charge companies today and that no price has been set) replace Terms 2026-12-01.1
// (effective the same day) at once; the Privacy Policy does not change and keeps 2026-12-01.1. On 2026-12-08 Terms
// 2026-12-08.1 (owner, "yes update the terms too": the site section says "Free for sites and for deployment companies.")
// replace Terms 2026-12-01.2 (effective December 1) at once; the Privacy Policy does not change and keeps 2026-12-01.1. On
// 2026-12-09 Terms and Privacy 2026-12-09.1 (owner, 2026-12-09: the words for the deployment record and the profiles, the
// AI speed-ups and an agent key) replace Terms 2026-12-08.1 (effective December 8) and Privacy 2026-12-01.1 (effective
// December 1) at once. On 2026-12-15 Terms and Privacy 2026-12-15.1 (owner, 2026-12-15: the documents call the company
// Fullshift, "doing business as Fullshift"; nothing else changes) replace both 2026-12-09.1 documents (effective
// December 9) at once. On 2026-12-16 Terms 2026-12-16.1 (owner, 2026-12-16, "yes approve the terms sentence": under the
// current offer statement, anyone who describes a job of a kind a company takes also sees its terms) replace Terms
// 2026-12-15.1 (effective December 15) at once; the Privacy Policy does not change and keeps 2026-12-15.1.
// On 2026-12-23 Privacy 2026-12-23.1 (owner, 2026-12-22: website analytics and Meta advertising measurement start on in the
// United States) replaces Privacy 2026-12-15.1; the Terms do not change and keep 2026-12-16.1. Later on 2026-12-23 Terms and
// Privacy 2026-12-23.2 (owner, 2026-12-23: the company is legally renamed Fullshift Robotics, Inc.) replace Terms 2026-12-16.1
// (effective December 16) and Privacy 2026-12-23.1 (effective the same day) at once. On 2027-01-02 Privacy 2027-01-02.1
// (owner, 2026-12-24: approximate location of a website visit; a notice on the website, not an email, before a material
// change) and Terms 2027-01-02.1 (the same change in section 11), published ahead, replace both 2026-12-23.2 documents. Privacy
// 2027-01-02.2 (owner, 2026-12-24: one sentence about a video) replaces Privacy 2027-01-02.1, which never took effect. On 2026-12-28 Privacy 2026-12-28.1 (owner: see who used an outreach
// link) replaces 2027-01-02.2 before that took effect, and is in force the same day, ahead of the Terms.
describe("legal update notice", () => {
  it("announces nothing from the moment the pending version takes effect", () => {
    at(new Date(legalEffectiveAtMs(VISIT_LOCATION_PRIVACY_VERSION)));
    render(<LegalUpdateBanner />);
    expect(screen.queryByRole("region", { name: /update$/ })).toBeNull();
  });

  it("is gone later too", () => {
    at(AFTER);
    render(<LegalUpdateBanner />);
    expect(screen.queryByRole("region", { name: /update$/ })).toBeNull();
  });

  it("links each version to the other and says which one applies", () => {
    at(AFTER);
    const { unmount } = render(<><CurrentLegalVersionNote document="terms" /><PreviousLegalVersionNote document="privacy" /></>);
    // Stress test, 2026-11-24: same-day versions are told apart by their ids, said in these shared notes only.
    expect(screen.getByText("Version 2027-01-02.3.")).toBeVisible();
    expect(screen.getByText("Version 2026-12-28.1.")).toBeVisible();
    expect(screen.getByText(/This version replaced the/)).toHaveTextContent("(version 2026-12-23.2, effective December 23, 2026).");
    expect(screen.getByRole("link", { name: "previous version" })).toHaveAttribute("href", "/terms/previous");
    expect(screen.getByText(`This version applied until ${legalEffectiveDate(CONTACT_PRIVACY_VERSION)}, when the`, { exact: false }))
      .toHaveTextContent("current Privacy Policy (version 2026-12-29.1) took effect.");
    expect(screen.getByRole("link", { name: "current Privacy Policy" })).toHaveAttribute("href", "/privacy");
    unmount();
    // Terms 2027-01-02.3 replaced Terms 2026-12-23.2; the previous Terms say so.
    render(<PreviousLegalVersionNote document="terms" />);
    expect(screen.getByText("Version 2026-12-23.2.")).toBeVisible();
    expect(screen.getByText(`This version applied until ${legalEffectiveDate(VISIT_LOCATION_PRIVACY_VERSION)}, when the`, { exact: false }))
      .toHaveTextContent("current Terms (version 2027-01-02.3) took effect.");
    expect(screen.getByRole("link", { name: "current Terms" })).toHaveAttribute("href", "/terms");
  });

  // Launch copy g-047 (Terms and Privacy 2026-11-21.1): a site's job keeps the Privacy version it was started under, so
  // the current version lists every past version kept here by its effective date. Only the previous one is online.
  it("lists the past versions by date under the current version, linking only the previous one", () => {
    at(AFTER);
    const { container, unmount } = render(<CurrentLegalVersionNote document="terms" />);
    const details = container.querySelector("details")!;
    expect(details.querySelector("summary")).toHaveTextContent("Past versions");
    // Terms 2026-12-23.2 is replaced on January 2, 2027, 2026-12-16.1 was replaced on December 23, 2026-12-15.1 on December 16, 2026-12-09.1 on December 15, 2026-12-08.1 on December 9, and 2026-12-01.2 on December 8. Terms 2026-12-01.1 was replaced by 2026-12-01.2 on the day it took
    // effect. Terms 2026-11-29.1 was replaced on
    // December 1, 2026-11-25.2 on November 29, and 2026-11-23.4 on November 25. 2026-11-23.3 was replaced by 2026-11-23.4,
    // and 2026-11-23.2 by 2026-11-23.3, on the day each took effect, as 2026-11-12.1 was by 2026-11-12.2.
    expect([...details.querySelectorAll("li")].map(item => item.textContent)).toEqual([
      "Version 2026-12-23.2, effective December 23, 2026",
      "Version 2026-12-16.1, effective December 16, 2026",
      "Version 2026-12-15.1, effective December 15, 2026",
      "Version 2026-12-09.1, effective December 9, 2026",
      "Version 2026-12-08.1, effective December 8, 2026",
      "Version 2026-12-01.2, effective December 1, 2026",
      "Version 2026-12-01.1, effective December 1, 2026, replaced the same day",
      "Version 2026-11-29.1, effective November 29, 2026",
      "Version 2026-11-25.2, effective November 25, 2026",
      "Version 2026-11-23.4, effective November 23, 2026",
      "Version 2026-11-23.3, effective November 23, 2026, replaced the same day",
      "Version 2026-11-23.2, effective November 23, 2026, replaced the same day",
      "Version 2026-11-21.1, effective November 21, 2026", "Version 2026-11-19.1, effective November 19, 2026",
      "Version 2026-11-17.1, effective November 17, 2026", "Version 2026-11-12.2, effective November 12, 2026",
      "Version 2026-11-12.1, effective November 12, 2026, replaced the same day", "Version 2026-11-02.1, effective November 2, 2026",
    ]);
    expect([...details.querySelectorAll("li a")].map(link => link.getAttribute("href"))).toEqual(["/terms/previous"]);
    expect(details.querySelector('a[href^="mailto:"]')).toHaveAttribute("href", "mailto:legal@fullshift.us");
    expect(details).toHaveTextContent("Only the previous version is online.");
    unmount();
    const privacy = render(<CurrentLegalVersionNote document="privacy" />).container.querySelector("details")!;
    // Privacy 2026-12-23.1 was replaced by 2026-12-23.2 on the day it took effect. 2026-12-15.1 was replaced on December 23, 2026-12-09.1 on December 15, 2026-12-01.1 on December 9, 2026-11-29.1 on December 1, 2026-11-25.2 on November 29, and 2026-11-23.2 on November 25;
    // 2026-11-23.1 was replaced by 2026-11-23.2 on the day it took effect.
    expect([...privacy.querySelectorAll("li")].map(item => item.textContent)).toEqual([
      "Version 2026-12-28.1, effective December 28, 2026",
      "Version 2026-12-23.2, effective December 23, 2026",
      "Version 2026-12-23.1, effective December 23, 2026, replaced the same day",
      "Version 2026-12-15.1, effective December 15, 2026",
      "Version 2026-12-09.1, effective December 9, 2026",
      "Version 2026-12-01.1, effective December 1, 2026",
      "Version 2026-11-29.1, effective November 29, 2026",
      "Version 2026-11-25.2, effective November 25, 2026",
      "Version 2026-11-23.2, effective November 23, 2026",
      "Version 2026-11-23.1, effective November 23, 2026, replaced the same day", "Version 2026-11-21.1, effective November 21, 2026",
      "Version 2026-11-19.1, effective November 19, 2026", "Version 2026-11-17.1, effective November 17, 2026",
      "Version 2026-11-13.1, effective November 13, 2026", "Version 2026-11-12.2, effective November 12, 2026",
      "Version 2026-11-02.1, effective November 2, 2026",
    ]);
    expect([...privacy.querySelectorAll("li a")].map(link => link.getAttribute("href"))).toEqual(["/privacy/previous"]);
    expect(privacy.querySelector('a[href^="mailto:"]')).toHaveAttribute("href", "mailto:privacy@fullshift.us");
  });
});
