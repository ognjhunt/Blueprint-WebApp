// @vitest-environment jsdom
/**
 * The home page's header plays the owner's animation once a visit ("Twin puts the dot on the i"): a moment after the
 * page settles, an overlay draws the bee and the dot while the still mark and dot are hidden, and when it ends the still
 * logo is whole again. Never under reduced motion, never twice in a tab, never off the home page, never where the
 * browser has no SVG animation; in those cases the still logo is left alone.
 */
import { act, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BrandLogo, BRAND_MOTION_PLAYED_KEY, BRAND_MOTION_DELAY_MS } from "@/components/site/BrandLogo";
import { MOTION } from "@/components/site/brandMotion";

const win = window as unknown as Record<string, unknown>;
let reduced = false;

beforeEach(() => {
  reduced = false;
  window.sessionStorage.clear();
  vi.useFakeTimers();
  vi.spyOn(window, "matchMedia").mockImplementation(query => ({
    matches: reduced && query === "(prefers-reduced-motion: reduce)", media: query,
    addEventListener: () => {}, removeEventListener: () => {} }) as unknown as MediaQueryList);
  // jsdom draws no SVG animation; the browsers the site supports do. Stand in for them unless a test says otherwise.
  win.SVGAnimateTransformElement = class {};
  (window.SVGSVGElement.prototype as unknown as Record<string, unknown>).setCurrentTime = function setCurrentTime() {};
});

afterEach(() => {
  vi.runOnlyPendingTimers();
  vi.useRealTimers();
  vi.restoreAllMocks();
  delete win.SVGAnimateTransformElement;
  delete (window.SVGSVGElement.prototype as unknown as Record<string, unknown>).setCurrentTime;
});

/** Lets the delay run out and the overlay's module load. */
async function settle() {
  await act(async () => { vi.advanceTimersByTime(BRAND_MOTION_DELAY_MS); });
  await act(async () => { await vi.dynamicImportSettled(); });
  await act(async () => { await Promise.resolve(); });
}

const overlay = (container: HTMLElement) => container.querySelector(".ms-brand-motion, .ms-brand-motion-dot");

describe("the header's animation", () => {
  it("is drawn for the current name and symbol", () => {
    expect(MOTION).not.toBeNull();
  });

  it("plays once on the home page: it hides the still mark and dot, then restores them and is gone", async () => {
    const { container } = render(<BrandLogo motion />);
    const link = container.querySelector("a.ms-brand")!;
    expect(overlay(container)).toBeNull();
    expect(link).not.toHaveClass("ms-brand-playing");
    await settle();
    expect(overlay(container)).not.toBeNull();
    expect(link).toHaveClass("ms-brand-playing");
    expect(overlay(container)).toHaveAttribute("aria-hidden", "true");
    expect(link).toHaveAttribute("aria-label", "Fullshift home");
    expect(window.sessionStorage.getItem(BRAND_MOTION_PLAYED_KEY)).toBe("1");
    // Its frames run a little over 5.6 s; the timer behind the animation's own end takes it away.
    await act(async () => { vi.advanceTimersByTime(8000); });
    expect(overlay(container)).toBeNull();
    expect(link).not.toHaveClass("ms-brand-playing");
    expect(container.querySelector(".ms-brand-mark")).not.toBeNull();
    expect(container.querySelector(".ms-wordmark-dot")).not.toBeNull();
  });

  it("ends when the animation says it has ended", async () => {
    const { container } = render(<BrandLogo motion />);
    await settle();
    expect(overlay(container)).not.toBeNull();
    const timeline = container.querySelector(".ms-brand-motion [data-motion-clock]")!;
    act(() => { timeline.dispatchEvent(new Event("endEvent")); });
    expect(overlay(container)).toBeNull();
    expect(container.querySelector("a.ms-brand")).not.toHaveClass("ms-brand-playing");
  });

  it("does not play again in the same tab", async () => {
    window.sessionStorage.setItem(BRAND_MOTION_PLAYED_KEY, "1");
    const { container } = render(<BrandLogo motion />);
    await settle();
    expect(overlay(container)).toBeNull();
  });

  it("does not play when the device asks for reduced motion", async () => {
    reduced = true;
    const { container } = render(<BrandLogo motion />);
    await settle();
    expect(overlay(container)).toBeNull();
    expect(window.sessionStorage.getItem(BRAND_MOTION_PLAYED_KEY)).toBeNull();
  });

  it("does not play off the home page (no motion asked for)", async () => {
    const { container } = render(<BrandLogo />);
    await settle();
    expect(overlay(container)).toBeNull();
  });

  it("does not play where the browser has no SVG animation", async () => {
    delete win.SVGAnimateTransformElement;
    const { container } = render(<BrandLogo motion />);
    await settle();
    expect(overlay(container)).toBeNull();
  });

  it("stays the still logo, quietly, when the overlay's module fails to load, and leaves the tab free to try again", async () => {
    const unhandled: unknown[] = [];
    const record = (reason: unknown) => { unhandled.push(reason); };
    process.on("unhandledRejection", record);
    // A network drop, or a tab left open across a deploy: the chunk is not there.
    vi.doMock("@/components/site/BrandMotion.tsx", () => { throw new Error("Failed to fetch dynamically imported module"); });
    try {
      const { container } = render(<BrandLogo motion />);
      await settle();
      // One real turn of the event loop, in which an unhandled rejection would be reported.
      vi.useRealTimers();
      await act(async () => { await new Promise((resolve) => { setTimeout(resolve, 0); }); });
      vi.useFakeTimers();
      expect(overlay(container)).toBeNull();
      expect(container.querySelector("a.ms-brand")).not.toHaveClass("ms-brand-playing");
      expect(window.sessionStorage.getItem(BRAND_MOTION_PLAYED_KEY)).toBeNull();
      expect(unhandled).toEqual([]);
    } finally {
      vi.doUnmock("@/components/site/BrandMotion.tsx");
      process.off("unhandledRejection", record);
    }
  });

  it("waits while the tab is hidden, and plays once it is shown", async () => {
    const visibility = vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
    const { container } = render(<BrandLogo motion />);
    await settle();
    expect(overlay(container)).toBeNull();
    visibility.mockReturnValue("visible");
    act(() => { document.dispatchEvent(new Event("visibilitychange")); });
    await settle();
    expect(overlay(container)).not.toBeNull();
  });
});
