/**
 * The consent line's links (stress test 2026-11-30, STMT-2): a recorded sentence that names our Terms and Privacy Policy
 * links those two words, on the start form and at "Add a video" alike, and its text stays exactly the recorded sentence.
 */
import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ConsentWithLinks } from "@/components/site/ConsentLine";
import { PRIVACY_URL, TERMS_URL } from "@/lib/legalAcceptance";
import { RECORDING_RIGHTS_STATEMENT_V6, RECORDING_RIGHTS_STATEMENT_V8, RECORDING_RIGHTS_STATEMENT_V12 } from "@/lib/recordingRightsStatement";
import { SITE_START_CONSENT_DESCRIBED_V10, SITE_START_CONSENT_DESCRIBED_V11, SITE_START_CONSENT_SAVED_V9 } from "@/lib/siteStartConsent";

const linksOf = (element: HTMLElement) => [...element.querySelectorAll("a")].map(link =>
  [link.textContent, link.getAttribute("href"), link.getAttribute("target"), link.getAttribute("rel")]);

describe("ConsentWithLinks", () => {
  it.each([RECORDING_RIGHTS_STATEMENT_V6, RECORDING_RIGHTS_STATEMENT_V8, RECORDING_RIGHTS_STATEMENT_V12, SITE_START_CONSENT_DESCRIBED_V10, SITE_START_CONSENT_DESCRIBED_V11, SITE_START_CONSENT_SAVED_V9])(
    "keeps the recorded sentence word for word and links Terms and Privacy Policy: %s", line => {
      const { container } = render(<p data-consent-line><ConsentWithLinks line={line} /></p>);
      const paragraph = container.querySelector<HTMLElement>("[data-consent-line]")!;
      expect(paragraph.textContent).toBe(line);
      expect(linksOf(paragraph)).toEqual([["Terms", TERMS_URL, "_blank", "noreferrer"], ["Privacy Policy", PRIVACY_URL, "_blank", "noreferrer"]]);
    });

  it("leaves a sentence that names neither word as it is, with no link", () => {
    const { container } = render(<p><ConsentWithLinks line="We share your job with robot deployment companies we've approved." /></p>);
    expect(container.textContent).toBe("We share your job with robot deployment companies we've approved.");
    expect(container.querySelectorAll("a")).toHaveLength(0);
  });

  it("links only the first of each word and drops no text after it", () => {
    const line = "You agree to our Terms and Privacy Policy. Our Terms and Privacy Policy say more.";
    const { container } = render(<p><ConsentWithLinks line={line} /></p>);
    expect(container.textContent).toBe(line);
    expect(linksOf(container)).toHaveLength(2);
  });
});
