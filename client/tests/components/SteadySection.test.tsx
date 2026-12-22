// @vitest-environment jsdom
import { useLayoutEffect } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { SteadySection } from "@/components/site/SteadySection";

// Where things are drawn: `above` pixels of content, then the section with its field 100 px into it, in a page scrolled
// by `scrolled`.
let above = 0, scrolled = 0;
const scrollBy = vi.fn((to: ScrollToOptions) => { scrolled += to.top ?? 0; });

beforeEach(() => {
  above = 500; scrolled = 300;
  scrollBy.mockClear();
  vi.stubGlobal("scrollBy", scrollBy);
  vi.spyOn(window, "scrollY", "get").mockImplementation(() => scrolled);
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
    if (this.closest("[hidden]")) return { top: 0, bottom: 0, height: 0 } as DOMRect;
    const top = above - scrolled + (this.matches("section") ? 0 : 100), height = this.matches("section") ? 400 : 40;
    return { top, bottom: top + height, height } as DOMRect;
  });
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

/** Content of this height above the section, drawn in the same step as the section is. */
function Loaded({ height, browserHolds }: { height: number; browserHolds?: boolean }) {
  useLayoutEffect(() => {
    if (browserHolds) scrolled += height - above;
    above = height;
  });
  return null;
}
/** The field's own scroll as it draws, as the address suggestions bring themselves into view. */
function OwnScroll({ by }: { by: number }) {
  useLayoutEffect(() => { scrolled += by; });
  return null;
}
const page = ({ height = 500, browserHolds = false, ownScroll = 0, hidden = false }) => <>
  <input aria-label="Above" />
  <Loaded height={height} browserHolds={browserHolds} />
  <SteadySection hidden={hidden} aria-label="Post your job"><input aria-label="Site address" /><OwnScroll by={ownScroll} /></SteadySection>
</>;
const field = () => screen.getByLabelText("Site address");
const fieldTop = () => field().getBoundingClientRect().top;

it("keeps the field being filled in where it is on the screen as content above it comes in", () => {
  const { rerender } = render(page({}));
  field().focus();
  const before = fieldTop();
  rerender(page({ height: 980 }));
  expect(fieldTop()).toBe(before);
  expect(scrollBy).toHaveBeenCalledExactlyOnceWith({ top: 480, behavior: "instant" });
  rerender(page({ height: 900 }));
  expect(fieldTop()).toBe(before);
});

it("adds nothing when the browser held the page itself", () => {
  const { rerender } = render(page({}));
  field().focus();
  const before = fieldTop();
  rerender(page({ height: 980, browserHolds: true }));
  expect(fieldTop()).toBe(before);
  expect(scrollBy).not.toHaveBeenCalled();
});

it("moves nothing for a person who is elsewhere on the page", () => {
  const { rerender } = render(page({}));
  rerender(page({ height: 980 }));
  screen.getByLabelText("Above").focus();
  rerender(page({ height: 1100 }));
  // Still in the field, but scrolled away from it, past it and then before it: what they are reading stays put.
  field().focus();
  scrolled = 2000;
  rerender(page({ height: 1300 }));
  scrolled = 0;
  rerender(page({ height: 1500 }));
  expect(scrollBy).not.toHaveBeenCalled();
});

it("leaves the field's own scroll as it is, and does not follow a section that closes", () => {
  const { rerender } = render(page({}));
  field().focus();
  rerender(page({ ownScroll: 60 }));
  expect(scrolled).toBe(360);
  rerender(page({ height: 980, hidden: true }));
  expect(scrollBy).not.toHaveBeenCalled();
});
