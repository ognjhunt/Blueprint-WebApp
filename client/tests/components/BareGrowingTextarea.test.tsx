import { useState } from "react";
import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BareGrowingTextarea, useGrowingTextarea } from "@/components/bare/BareForm";
import { renderToString } from "react-dom/server";
import { readFileSync } from "node:fs";
import path from "node:path";
import postcss from "postcss";
import { criticalCss } from "../../../scripts/criticalCss";

// The browser's layout, which the test environment does not compute: a 24 px line, 12 px padding top and bottom, a
// 1 px border (2 px when marked invalid), the content's height and the box's width. A measurement (the forced layout
// this hook keeps to one per keystroke) reads `scrollHeight`; another read of the same text at the same height, with no
// height written in between, is the same measurement. `heights` records each height written (a measurement of the whole
// text writes "auto" first), `widths` and `styles` count the reads of the box's width and computed style.
let content = 0, width = 400, line = 24, reads = 0, widths = 0, styles = 0, lastRead = "";
let heights: ReturnType<typeof vi.spyOn>;
const proto = HTMLTextAreaElement.prototype;
beforeEach(() => {
  content = 2 * 24; width = 400; line = 24; reads = 0; widths = 0; styles = 0; lastRead = "";
  heights = vi.spyOn(Object.getPrototypeOf(document.createElement("textarea").style), "height", "set");
  Object.defineProperty(proto, "scrollHeight", { configurable: true, get(this: HTMLTextAreaElement) {
    const read = `${heights.mock.calls.length}/${this.style.height}/${this.value}`;
    if (read !== lastRead) reads += 1;
    lastRead = read;
    return content + 24;
  } });
  Object.defineProperty(proto, "offsetWidth", { configurable: true, get: () => { widths += 1; return width; } });
  const real = window.getComputedStyle.bind(window);
  vi.spyOn(window, "getComputedStyle").mockImplementation((element) => {
    if (!(element instanceof HTMLTextAreaElement)) return real(element);
    styles += 1;
    const edge = element.getAttribute("aria-invalid") === "true" ? "2px" : "1px";
    return { lineHeight: `${line}px`, paddingTop: "12px", paddingBottom: "12px", borderTopWidth: edge, borderBottomWidth: edge } as CSSStyleDeclaration;
  });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  delete (proto as { scrollHeight?: number }).scrollHeight;
  delete (proto as { offsetWidth?: number }).offsetWidth;
});

const measurements = () => reads;
const wholes = () => heights.mock.calls.filter(([value]) => value === "auto").length;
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

describe("BareGrowingTextarea typing", () => {
  it("measures text typed at the end as the box stands, never at height auto, and grows it only when it no longer fits", () => {
    render(<Controlled initial="Stack cartons." />);
    expect(wholes()).toBe(1);
    expect(box().style.height).toBe(px(3));
    // A letter that still fits: one read at the box's own height, and the box is left as it was.
    fireEvent.change(box(), { target: { value: "Stack cartons. T" } });
    expect(measurements()).toBe(2);
    expect(wholes()).toBe(1);
    expect(box().style.height).toBe(px(3));
    // Words that need a fourth line: one read at the box's own height, then it grows.
    content = 4 * 24;
    fireEvent.change(box(), { target: { value: "Stack cartons. Then the next pallet" } });
    expect(measurements()).toBe(3);
    expect(box().style.height).toBe(px(4));
    expect(box().style.overflowY).toBe("hidden");
    // Past `maxRows`: it stops at six lines and scrolls inside.
    content = 9 * 24;
    fireEvent.change(box(), { target: { value: `Stack cartons. Then the next pallet${"\nand more".repeat(5)}` } });
    expect(measurements()).toBe(4);
    expect(box().style.height).toBe(px(6));
    expect(box().style.overflowY).toBe("auto");
    // Typed on at its tallest: one read, nothing changes.
    content = 10 * 24;
    fireEvent.change(box(), { target: { value: `Stack cartons. Then the next pallet${"\nand more".repeat(6)}` } });
    expect(measurements()).toBe(5);
    expect(box().style.height).toBe(px(6));
    expect(box().style.overflowY).toBe("auto");
    expect(wholes()).toBe(1);
  });

  it("does not read the height or the width again in the re-render of a keystroke that left the box as it was", () => {
    const view = render(<Controlled initial="Stack cartons." />);
    widths = 0;
    fireEvent.change(box(), { target: { value: "Stack cartons. T" } });
    expect(measurements()).toBe(2);
    expect(widths).toBe(1);
    // A later render reads the width again (a container can narrow without a resize) and measures the narrower box.
    width = 300; content = 3 * 24;
    view.rerender(<Controlled initial="Stack cartons." />);
    expect(widths).toBeGreaterThan(1);
    expect(measurements()).toBe(3);
    expect(wholes()).toBe(2);
    expect(box().style.height).toBe(px(3));
  });

  it("measures any other edit whole: a deletion shrinks the box, as do a word put in the middle, a new width and a drag", () => {
    content = 5 * 24;
    render(<Controlled initial={"Stack cartons.\n".repeat(5)} />);
    expect(box().style.height).toBe(px(5));
    content = 2 * 24;
    fireEvent.change(box(), { target: { value: "Stack cartons.\nThen" } });
    expect(wholes()).toBe(2);
    expect(box().style.height).toBe(px(3));
    content = 4 * 24;
    fireEvent.change(box(), { target: { value: "Stack the big cartons.\nThen" } });
    expect(wholes()).toBe(3);
    expect(box().style.height).toBe(px(4));
    // Narrower (its container changed, no resize): a letter typed at the end is measured whole.
    width = 300; content = 5 * 24;
    fireEvent.change(box(), { target: { value: "Stack the big cartons.\nThen s" } });
    expect(wholes()).toBe(4);
    expect(box().style.height).toBe(px(5));
    // Dragged taller: the next letter is measured whole and sets it back to its fit.
    box().style.height = "400px";
    fireEvent.change(box(), { target: { value: "Stack the big cartons.\nThen st" } });
    expect(wholes()).toBe(5);
    expect(box().style.height).toBe(px(5));
    expect(measurements()).toBe(5);
  });

  it("keeps an empty box at rows lines whatever its placeholder says, and measures its first letter whole", () => {
    // A long example would make the box's own content tall.
    content = 12 * 24;
    render(<BareGrowingTextarea rows={3} maxRows={6} placeholder={"Stack cartons onto the pallet. ".repeat(40)} onChange={() => {}} />);
    expect(box().style.height).toBe(px(3));
    expect(measurements()).toBe(0);
    content = 24;
    fireEvent.change(box(), { target: { value: "S" } });
    expect(wholes()).toBe(1);
    expect(box().style.height).toBe(px(3));
    content = 12 * 24;
    fireEvent.change(box(), { target: { value: "" } });
    expect(box().style.height).toBe(px(3));
    expect(box().style.overflowY).toBe("hidden");
    expect(measurements()).toBe(1);
  });

  it("reads no style on a keystroke, and reads it again on a resize", () => {
    render(<BareGrowingTextarea rows={1} maxRows={5} defaultValue="Draft" onChange={() => {}} />);
    expect(styles).toBe(1);
    fireEvent.change(box(), { target: { value: "Draft, longer" } });
    expect(styles).toBe(1);
    expect(box().style.height).toBe(px(2));
    // A breakpoint's larger font: the resize reads the new line height.
    line = 30; content = 2 * 30;
    act(() => { window.dispatchEvent(new Event("resize")); });
    expect(styles).toBe(2);
    expect(box().style.height).toBe(`${2 * 30 + 24 + 2}px`);
  });

  it("takes up a border that changes in the keystroke's own re-render", () => {
    function Limited() {
      const [text, setText] = useState("Stack cartons.");
      return <BareGrowingTextarea rows={3} maxRows={6} value={text} aria-invalid={text.length > 20 || undefined}
        onChange={(event) => setText(event.target.value)} />;
    }
    render(<Limited />);
    expect(box().style.height).toBe(px(3));
    fireEvent.change(box(), { target: { value: "Stack cartons. Too long" } });
    expect(box().style.height).toBe(px(3, 2));
    fireEvent.change(box(), { target: { value: "Stack cartons." } });
    expect(box().style.height).toBe(px(3));
  });
});

// Where the browser can size a box to its text (`field-sizing: content`, Chromium 123+), the stylesheet does it
// (bare-public.css) and the hook measures nothing: on a phone, measuring was ~20 ms of the post form's hydration.
describe("BareGrowingTextarea where the browser sizes it", () => {
  // The test environment lays nothing out and is told to say no (client/tests/setup.ts); here it says what a browser would.
  const sizes = (yes: boolean) => vi.spyOn(CSS, "supports").mockImplementation(((property: string, value?: string) =>
    yes && property === "field-sizing" && value === "content") as typeof CSS.supports);

  it("reads no style, height or width on render, keystroke, a value set from outside, resize or font load, and writes no height", () => {
    sizes(true);
    const fonts = new EventTarget();
    Object.defineProperty(document, "fonts", { configurable: true, value: fonts });
    try {
      const view = render(<Controlled initial="Stack cartons." />);
      content = 4 * 24;
      fireEvent.change(box(), { target: { value: "Stack cartons. Then the next pallet" } });
      fireEvent.change(box(), { target: { value: "Stack the big cartons. Then the next pallet" } });
      fireEvent.change(box(), { target: { value: "" } });
      fireEvent.click(view.getByText("restore"));
      act(() => { window.dispatchEvent(new Event("resize")); });
      act(() => { fonts.dispatchEvent(new Event("loadingdone")); });
      view.rerender(<Controlled initial="Stack cartons." invalid />);
      expect(box().value).toBe("A restored draft\n".repeat(5));
      expect({ styles, measurements: measurements(), widths, heights: heights.mock.calls.length })
        .toEqual({ styles: 0, measurements: 0, widths: 0, heights: 0 });
      expect(box().style.height).toBe("");
      expect(box().style.overflowY).toBe("");
      // Its least and most lines, for the stylesheet.
      expect(box().style.getPropertyValue("--bare-rows")).toBe("3");
      expect(box().style.getPropertyValue("--bare-max-rows")).toBe("6");
    } finally {
      delete (document as { fonts?: unknown }).fonts;
    }
  });

  it("is measured as before where the browser cannot size it", () => {
    sizes(false);
    render(<Controlled initial="Stack cartons." />);
    expect(measurements()).toBe(1);
    expect(styles).toBe(1);
    expect(box().style.height).toBe(px(3));
    content = 4 * 24;
    fireEvent.change(box(), { target: { value: "Stack cartons.\nThen more." } });
    expect(box().style.height).toBe(px(4));
    const before = styles;
    act(() => { window.dispatchEvent(new Event("resize")); });
    expect(styles).toBe(before + 1);
  });

  it("measures a box the stylesheet does not size (no `bare-textarea-grows`), as the brief's summary is", () => {
    sizes(true);
    function Plain() {
      const grows = useGrowingTextarea<HTMLTextAreaElement>(3, 6);
      return <textarea rows={3} defaultValue="Stack cartons." ref={grows.ref} onChange={grows.onChange} />;
    }
    render(<Plain />);
    expect(measurements()).toBe(1);
    expect(box().style.height).toBe(px(3));
  });

  it("is reached by the stylesheet's rule in the prerendered page, before any script runs", () => {
    const markup = renderToString(<BareGrowingTextarea id="start-task" rows={3} maxRows={18} placeholder="Describe the job." />);
    expect(markup).toContain('style="--bare-rows:3;--bare-max-rows:18"');
    const css = readFileSync(path.resolve(__dirname, "../../src/components/bare/bare-public.css"), "utf8");
    const sized: string[] = [];
    postcss.parse(criticalCss(css, markup)).walkAtRules("supports", group => {
      if (group.params !== "(field-sizing: content)") return;
      group.walkRules(rule => {
        // Only while it has text: an empty box sized to its content would take the height of its example.
        if (rule.selector.includes(":not(:placeholder-shown)")) rule.walkDecls(decl => { sized.push(`${decl.prop}: ${decl.value}`); });
      });
    });
    expect(sized).toEqual(expect.arrayContaining(["field-sizing: content", "min-height: calc(var(--bare-rows) * 1lh + 28px)",
      "max-height: calc(var(--bare-max-rows) * 1lh + 28px)", "overflow-y: auto"]));
  });
});
