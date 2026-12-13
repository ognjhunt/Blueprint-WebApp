import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FoldedDescription, SHOW_LESS_DESCRIPTION, SHOW_WHOLE_DESCRIPTION } from "@/components/site/FoldedDescription";

/**
 * Phone profile (4x CPU), the site's job page once a company has applied: reading the description's clientHeight and
 * scrollHeight inside React's commit made the browser style and lay out all of the new content at once, 124 ms of forced
 * layout in one 148 ms task. Where the browser has a ResizeObserver, the sizes are read only in its callback, after the
 * browser's own layout; where it has none, they are read in the commit and on resize, as before.
 */
class AfterLayoutObserver {
  static made: AfterLayoutObserver[] = [];
  targets: Element[] = [];
  disconnected = false;
  constructor(private readonly callback: ResizeObserverCallback) { AfterLayoutObserver.made.push(this); }
  observe(target: Element) { this.targets.push(target); }
  unobserve() {}
  disconnect() { this.disconnected = true; }
  /** What the browser does once it has laid the page out. */
  laidOut() {
    act(() => this.callback(this.targets.map(target => ({ target }) as ResizeObserverEntry), this as unknown as ResizeObserver));
  }
}

const SHORT = "Stack cartons onto the pallet.";
const LONG = Array.from({ length: 30 }, (_, index) => `Line ${index + 1}: stack each carton on the pallet, labels out.`).join("\n");
/** The description's box as the browser lays it out, and each read of it. */
const box = { clientHeight: 0, scrollHeight: 0 };
const reads: string[] = [];
const toggle = () => screen.queryByRole("button", { name: new RegExp(`${SHOW_WHOLE_DESCRIPTION}|${SHOW_LESS_DESCRIPTION}`) });

beforeEach(() => {
  AfterLayoutObserver.made = [];
  reads.length = 0;
  Object.assign(box, { clientHeight: 0, scrollHeight: 0 });
  vi.stubGlobal("ResizeObserver", AfterLayoutObserver);
  for (const size of ["clientHeight", "scrollHeight"] as const) {
    const owner = size === "clientHeight" ? HTMLElement.prototype : Element.prototype;
    const own = Object.getOwnPropertyDescriptor(owner, size)!.get!;
    vi.spyOn(owner, size, "get").mockImplementation(function (this: Element) {
      if (!this.classList.contains("company-job-description")) return own.call(this);
      reads.push(size);
      return box[size];
    });
  }
});
afterEach(() => vi.restoreAllMocks());

describe("a description's fold, measured after the browser lays the page out", () => {
  it("reads no size while React renders and commits, and shows the button once the observer finds the text taller than its box", () => {
    render(<FoldedDescription text={SHORT} />);
    const words = document.querySelector(".company-job-description")!;
    expect(reads).toEqual([]);
    expect(AfterLayoutObserver.made).toHaveLength(1);
    expect(AfterLayoutObserver.made[0].targets).toEqual([words]);
    // A short text is taken as fitting until it is laid out.
    expect(toggle()).toBeNull();

    Object.assign(box, { clientHeight: 120, scrollHeight: 300 });
    AfterLayoutObserver.made[0].laidOut();
    expect(reads).toEqual(expect.arrayContaining(["clientHeight", "scrollHeight"]));
    const button = screen.getByRole("button", { name: SHOW_WHOLE_DESCRIPTION });
    expect(button).toHaveAttribute("aria-expanded", "false");
    expect(button).toHaveAttribute("aria-controls", words.id);
    expect(words).toHaveClass("company-job-description-folded");
    expect(words.textContent).toBe(SHORT);

    // Open, nothing is measured; closed again, it is observed again.
    reads.length = 0;
    fireEvent.click(button);
    expect(AfterLayoutObserver.made[0].disconnected).toBe(true);
    expect(AfterLayoutObserver.made).toHaveLength(1);
    expect(button).toHaveAttribute("aria-expanded", "true");
    expect(button).toHaveTextContent(SHOW_LESS_DESCRIPTION);
    fireEvent.click(button);
    expect(reads).toEqual([]);
    expect(AfterLayoutObserver.made).toHaveLength(2);
    expect(AfterLayoutObserver.made[1].targets).toEqual([words]);
    expect(button).toHaveAttribute("aria-expanded", "false");
  });

  it("keeps the button hidden when the observer finds the text fits, and takes it away when a long text turns out to fit", () => {
    render(<FoldedDescription text={SHORT} />);
    Object.assign(box, { clientHeight: 120, scrollHeight: 120 });
    AfterLayoutObserver.made[0].laidOut();
    expect(toggle()).toBeNull();
    cleanup();
    AfterLayoutObserver.made = [];
    reads.length = 0;

    render(<FoldedDescription text={LONG} />);
    expect(reads).toEqual([]);
    // The estimate before layout: longer than six lines, so the button shows in the first paint.
    expect(screen.getByRole("button", { name: SHOW_WHOLE_DESCRIPTION })).toBeVisible();
    Object.assign(box, { clientHeight: 900, scrollHeight: 900 });
    AfterLayoutObserver.made[0].laidOut();
    expect(toggle()).toBeNull();
    expect(document.querySelector(".company-job-description")!.textContent).toBe(LONG);
  });

  it("measures during the commit and on resize, as before, where the browser has no ResizeObserver", () => {
    vi.stubGlobal("ResizeObserver", undefined);
    Object.assign(box, { clientHeight: 120, scrollHeight: 300 });
    render(<FoldedDescription text={SHORT} />);
    expect(reads).toEqual(expect.arrayContaining(["clientHeight", "scrollHeight"]));
    expect(screen.getByRole("button", { name: SHOW_WHOLE_DESCRIPTION })).toBeVisible();

    Object.assign(box, { clientHeight: 300, scrollHeight: 300 });
    act(() => { window.dispatchEvent(new Event("resize")); });
    expect(toggle()).toBeNull();
  });
});
