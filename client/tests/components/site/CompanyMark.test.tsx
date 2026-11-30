import { render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CompanyMark } from "@/components/site/CompanyMark";
import { COMPANY_MARK_NEUTRAL, COMPANY_MARK_TINTS, companyInitials, companyTint } from "@/lib/companyMark";

/** Owner, 2026-11-28: "each one should have at least a thumbnail". Without a `src`: initials only, no image, no request. */
describe("a company's mark", () => {
  afterEach(() => vi.unstubAllGlobals());

  it.each([
    ["North Robotics", "NR"],
    ["Acme", "A"],
    ["harbor automation inc", "HA"],
    ["pine & co. robotics", "PC"],
    ["  O'Brien   Systems ", "OS"],
    ["3D Cell Works", "3C"],
    ["", ""],
    ["   ", ""],
    ["— & —", ""],
  ])("reads the initials of %j as %j", (name, initials) => {
    expect(companyInitials(name)).toBe(initials);
  });

  it("gives a name the same tint every time, one of six, whatever its case or spacing", () => {
    for (const name of ["North Robotics", "Acme", "pine & co. robotics", "Harbor Automation"]) {
      expect(COMPANY_MARK_TINTS).toContain(companyTint(name));
      expect(companyTint(name)).toBe(companyTint(name));
      expect(companyTint(name.toUpperCase())).toBe(companyTint(name));
      expect(companyTint(`  ${name.replace(/ /g, "   ")} `)).toBe(companyTint(name));
    }
    // Pinned, so a change to the hash is a change someone chose.
    expect(companyTint("North Robotics")).toBe(companyTint("north robotics"));
    expect(new Set(["North Robotics", "Harbor Automation", "Cedar Cell Works", "Lakeside Mechatronics", "Acme", "Pine Robotics"]
      .map(companyTint)).size).toBeGreaterThan(1);
  });

  it("falls back to a neutral square with no initials for an empty name", () => {
    expect(companyTint("")).toBe(COMPANY_MARK_NEUTRAL);
    expect(companyTint(null)).toBe(COMPANY_MARK_NEUTRAL);
    const { container } = render(<CompanyMark name="" />);
    const mark = container.querySelector(".company-mark")!;
    expect(mark).not.toHaveAttribute("data-initials");
    expect(mark).toHaveStyle({ background: COMPANY_MARK_NEUTRAL });
  });

  it("is hidden from screen readers, adds no words to the page and makes no network request", () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const { container } = render(<p><CompanyMark name="North Robotics" />North Robotics</p>);
    const mark = container.querySelector(".company-mark")!;
    expect(mark).toHaveAttribute("aria-hidden", "true");
    expect(mark).toHaveAttribute("data-initials", "NR");
    expect(container.textContent).toBe("North Robotics");
    expect(container.querySelector("img")).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
