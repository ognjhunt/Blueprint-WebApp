import { fireEvent, render } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CompanyMark } from "@/components/site/CompanyMark";
import { PilotOffers } from "@/components/site/PilotOffers";
import { companyMarkUrl, sanitizeSitePilotOffers, type SitePilotOffer } from "@/lib/pilotOffers";

vi.mock("@/lib/csrf", () => ({ withCsrfHeader: async (headers: Record<string, string>) => ({ ...headers, "x-csrf-token": "t" }) }));

/**
 * The company's own website icon as its mark (owner, 2026-11-28): only a Blueprint address, only when the site's payload
 * carries the offer's `mark`, and the initials back whenever the image fails to load. Applicant rows keep initials.
 */
const REF = `p-${"b".repeat(32)}`;
const DIGEST = "d".repeat(64);
const offer = (overrides: Partial<SitePilotOffer> = {}): SitePilotOffer => ({
  offerRef: REF, company: { name: "North Robotics", website: "https://north.example" }, unknown: [],
  offer: { kinds: ["palletizing"], limits: { maxKg: 25, maxSide: null, minHours: null, states: ["TX"] },
    terms: { weeks: 6, sitePays: { kind: "nothing" }, siteProvides: ["floor_space"], earliestStart: "within_month",
      afterPilot: "per_task" } }, ...overrides });

describe("a company's mark with its website icon", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("shows the image when src is given, with no initials drawn over it, and the initials after an image error", () => {
    const { container } = render(<CompanyMark name="North Robotics" src="/api/site-task-brief/t/offer-marks/x?v=1" />);
    const mark = container.querySelector(".company-mark")!;
    const img = mark.querySelector("img")!;
    expect(img).toHaveAttribute("src", "/api/site-task-brief/t/offer-marks/x?v=1");
    expect(img).toHaveAttribute("alt", "");
    expect(mark).not.toHaveAttribute("data-initials");
    expect(mark).toHaveAttribute("aria-hidden", "true");
    fireEvent.error(img);
    expect(mark.querySelector("img")).toBeNull();
    expect(mark).toHaveAttribute("data-initials", "NR");
  });

  it("puts the offer's icon on the site's card from Blueprint's own route only, and nothing for an offer without one", () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    render(<PilotOffers token="tok/1" pilot={{ introductionStatementVersion: "introduction-request-2026-11-24",
      offers: [offer({ mark: { digest: DIGEST } }), offer({ offerRef: `p-${"c".repeat(32)}`, company: { name: "South Robotics", website: null } })] }} />);
    const [north, south] = [...document.querySelectorAll(".pilot-offer .company-mark")];
    expect(north.querySelector("img")).toHaveAttribute("src", `/api/site-task-brief/tok%2F1/offer-marks/${REF}?v=${DIGEST}`);
    expect(north.querySelector("img")!.getAttribute("src")).not.toContain("north.example");
    expect(south.querySelector("img")).toBeNull();
    expect(south).toHaveAttribute("data-initials", "SR");
    expect(fetchMock).not.toHaveBeenCalled();
    expect(companyMarkUrl("tok", REF, DIGEST)).toBe(`/api/site-task-brief/tok/offer-marks/${REF}?v=${DIGEST}`);
  });

  it("keeps a mark from the payload only as a digest", () => {
    const read = (mark: unknown) => sanitizeSitePilotOffers({ introductionStatementVersion: "v", offers: [{ ...offer(), mark }] })!.offers[0];
    expect(read({ digest: DIGEST }).mark).toEqual({ digest: DIGEST });
    for (const mark of [{ digest: "https://north.example/apple.png" }, { digest: DIGEST, src: "https://north.example/a.png" }, "x", null]) {
      const kept = read(mark).mark;
      expect(kept === undefined || (Object.keys(kept).length === 1 && kept.digest === DIGEST)).toBe(true);
    }
  });

  it("never gives an applicant row a src", () => {
    const source = readFileSync(resolve(__dirname, "../../../src/components/site/SiteAnswer.tsx"), "utf8");
    const marks = source.match(/<CompanyMark\b[^>]*>/g) ?? [];
    expect(marks.length).toBeGreaterThan(0);
    for (const mark of marks) expect(mark).not.toMatch(/\bsrc=/);
  });
});
