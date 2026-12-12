import { useState } from "react";
import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BareGrowingTextarea } from "@/components/bare/BareForm";

// The browser's layout, which the test environment does not compute: a 24 px line, 12 px padding top and bottom, a
// 1 px border (2 px when marked invalid), the content's height and the box's width. A measurement (the forced layout
// this hook keeps to one per keystroke) reads `scrollHeight` twice, as it always has.
let content = 0, width = 400, reads = 0;
const proto = HTMLTextAreaElement.prototype;
beforeEach(() => {
  content = 2 * 24; width = 400; reads = 0;
  Object.defineProperty(proto, "scrollHeight", { configurable: true, get: () => { reads += 1; return content + 24; } });
  Object.defineProperty(proto, "offsetWidth", { configurable: true, get: () => width });
  const real = window.getComputedStyle.bind(window);
  vi.spyOn(window, "getComputedStyle").mockImplementation((element) => {
    if (!(element instanceof HTMLTextAreaElement)) return real(element);
    const edge = element.getAttribute("aria-invalid") === "true" ? "2px" : "1px";
    return { lineHeight: "24px", paddingTop: "12px", paddingBottom: "12px", borderTopWidth: edge, borderBottomWidth: edge } as CSSStyleDeclaration;
  });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  delete (proto as { scrollHeight?: number }).scrollHeight;
  delete (proto as { offsetWidth?: number }).offsetWidth;
});

const measurements = () => reads / 2;
const box = () => document.querySelector("textarea")!;
const px = (lines: number, edge = 1) => `${lines * 24 + 24 + 2 * edge}px`;

function Controlled({ initial = "", invalid = false }: { initial?: string; invalid?: boolean }) {
  const [text, setText] = useState(initial);
  return <>
    <BareGrowingTextarea rows={3} maxRows={6} value={text} aria-invalid={invalid || undefined} onChange={(event) => setText(event.target.value)} />
    <button type="button" onClick={() => setText("A restored draft\n".repeat(5))}>restore</button>
  </>;
}

describe("BareGrowingTextarea measurements", () => {
  it("measures once per keystroke in a controlled box, with the same heights and limits", () => {
    render(<Controlled initial="Stack cartons." />);
    expect(measurements()).toBe(1);
    expect(box().style.height).toBe(px(3));
    content = 4 * 24;
    fireEvent.change(box(), { target: { value: "Stack cartons.\nThen more." } });
    expect(measurements()).toBe(2);
    expect(box().style.height).toBe(px(4));
    expect(box().style.overflowY).toBe("hidden");
    content = 9 * 24;
    fireEvent.change(box(), { target: { value: "Stack cartons.\n".repeat(9) } });
    expect(measurements()).toBe(3);
    expect(box().style.height).toBe(px(6));
    expect(box().style.overflowY).toBe("auto");
    fireEvent.change(box(), { target: { value: "" } });
    expect(measurements()).toBe(3);
    expect(box().style.height).toBe(px(3));
  });

  it("measures once per keystroke in an uncontrolled box", () => {
    render(<BareGrowingTextarea rows={1} maxRows={5} defaultValue="Draft" onChange={() => {}} />);
    expect(measurements()).toBe(1);
    content = 2 * 24;
    fireEvent.change(box(), { target: { value: "Draft, longer" } });
    expect(measurements()).toBe(2);
    expect(box().style.height).toBe(px(2));
  });

  it("measures again for a value set from outside, a resize, a font swap, a new border and a drag", () => {
    const view = render(<Controlled initial="Stack cartons." />);
    expect(measurements()).toBe(1);
    content = 5 * 24;
    fireEvent.click(view.getByText("restore"));
    expect(measurements()).toBe(2);
    expect(box().style.height).toBe(px(5));
    width = 300; content = 6 * 24;
    act(() => { window.dispatchEvent(new Event("resize")); });
    expect(measurements()).toBe(3);
    expect(box().style.height).toBe(px(6));
    // A resize that keeps the width (a font size changed by a breakpoint) still measures.
    act(() => { window.dispatchEvent(new Event("resize")); });
    expect(measurements()).toBe(4);
    // A re-render after the width changed without a resize event (its container narrowed).
    width = 250;
    view.rerender(<Controlled initial="Stack cartons." />);
    expect(measurements()).toBe(5);
    // The 2 px border of an invalid box.
    view.rerender(<Controlled initial="Stack cartons." invalid />);
    expect(measurements()).toBe(6);
    expect(box().style.height).toBe(px(6, 2));
    // A person dragged it taller: the next render sets it back to its fit, as before.
    box().style.height = "400px";
    view.rerender(<Controlled initial="Stack cartons." />);
    expect(box().style.height).toBe(px(6));
    // Nothing changed: no measurement.
    const before = measurements();
    view.rerender(<Controlled initial="Stack cartons." />);
    expect(measurements()).toBe(before);
  });

  it("measures again when web fonts finish loading", () => {
    // The test environment has no FontFaceSet; an event target stands in for it.
    const fonts = new EventTarget();
    Object.defineProperty(document, "fonts", { configurable: true, value: fonts });
    try {
      render(<Controlled initial="Stack cartons." />);
      expect(measurements()).toBe(1);
      act(() => { fonts.dispatchEvent(new Event("loadingdone")); });
      expect(measurements()).toBe(2);
    } finally {
      delete (document as { fonts?: unknown }).fonts;
    }
  });
});
