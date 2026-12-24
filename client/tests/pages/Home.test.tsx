import { fireEvent, render, screen, within } from "@testing-library/react";
import { act } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import Home from "@/pages/Home";
import { ClipEstimateRows, ExampleClipCard } from "@/components/site/ExampleClips";
import { EXAMPLE_CLIPS_HEAD_NOTE, EXAMPLE_CLIP_SHOWN_SECONDS, HOME_CLIPS, HOME_CLIP_ESTIMATES } from "@/lib/exampleClips";
import { EXAMPLE_PAY_BY_KIND } from "@/lib/jobEstimate";
import { HOME_SEO_DESCRIPTION, HOME_SUB_LINE, HOW_COMPANY_STEPS, HOW_STEPS } from "@/lib/publicCopy";
import { JOB_EXAMPLES, JOB_EXAMPLES_TITLE, MORE_TYPED_STARTERS, TYPED_IMPROVEMENTS, TYPED_STARTERS, fullerTypedExample } from "@/lib/jobExamples";
import { HERO_FULLER_PLACEHOLDER_MEDIA, HERO_TAB_HINT_MEDIA } from "@/components/site/HeroJobBox";
import { jobFromHandoff } from "@/lib/jobLink";
import { TYPING_ERASE_MS, TYPING_GAP_MS, TYPING_HOLD_MS, TYPING_PREFIX, TYPING_REDUCED_SWAP_MS, TYPING_TYPE_MS } from "@/lib/useTypingPlaceholder";
import { HERO_EMPTY_PRESS_PHONE, HERO_EMPTY_PRESS_TAB, HERO_EXAMPLE_SHORT_TITLES } from "@/lib/publicCopy";
import { JOB_DESCRIPTION_MAX_LENGTH } from "@/lib/jobDescriptionLimit";

describe("Site-led homepage", () => {
  // The 2026-12-06 redesign: one sentence for who it is for, "Post a job" and "I deploy robots", the money line and
  // the United States line under them. "AI robots" names the companies that answer (owner's focus, 2026-12-06).
  it("says the outcome and offers the site's button and the company's way in", () => {
    const { container } = render(<Home />);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Could a robot handle this task?");
    expect(HOME_SUB_LINE).toBe("Describe one task. See what a robot could do today and what could get in the way.");
    expect(container).toHaveTextContent(HOME_SUB_LINE);
    // The hero holds the box and Continue (2026-12-10); the only other way in is the closing band's link, which names the
    // check while posting is off (owner, 2026-12-21).
    expect(screen.getByRole("button", { name: "Check my job" }).closest(".pp-hero")).not.toBeNull();
    expect(screen.queryByRole("link", { name: /^Post / })).toBeNull();
    const posts = screen.getAllByRole("link", { name: "Check my job" });
    expect(posts).toHaveLength(1);
    expect(posts[0]).toHaveAttribute("href", "/post");
    expect(posts[0].closest(".pp-hero")).toBeNull();
    const deploys = screen.getAllByRole("link", { name: /I deploy robots/ });
    expect(deploys).toHaveLength(2);
    for (const deploy of deploys) expect(deploy).toHaveAttribute("href", "/jobs");
    expect(deploys[0].closest(".pp-hero")).not.toBeNull();
    expect(screen.getByText("Free. No email needed to check.").closest(".pp-hero")).not.toBeNull();
    // The United States line left the hero (2026-12-10); the posting form still says it.
    expect(container).not.toHaveTextContent("For now, jobs are shown to deployment companies only from sites in the United States.");
    expect(container.textContent).not.toMatch(/pick-up-and-put-down|safety check/i);
    // No price, no invented test result, no model or product names. The example card's estimates are the one place with
    // dollar figures (owner, 2026-12-16: example figures, labelled as examples); everything outside them has none.
    const outside = container.cloneNode(true) as HTMLElement;
    outside.querySelectorAll("[data-example-estimate]").forEach(block => block.remove());
    expect(outside.textContent).not.toMatch(/\$\s?\d/);
    expect(container.textContent).not.toMatch(/beta|did best|AI software|how sure|confidence|%|pilot|vendor|integrator|\bOEM\b/i);
    expect((container.textContent ?? "").replace(/companies (?:that deploy|deploying) AI robots/gi, "")).not.toMatch(/AI robot/i);
  });

  // The description search engines read (site audit, 2026-12-17): the private check, and what comes after it.
  // `client/index.html` says the same.
  it("says the home page's promise in the search description", () => {
    expect(HOME_SEO_DESCRIPTION).toBe("Describe a repetitive job and check privately whether a robot could do it. "
      + "Ask for an email when a company could help. Free for everyone.");
  });

  const box = () => screen.getByRole("textbox", { name: "What does your team do by hand, and what makes it tricky?" }) as HTMLTextAreaElement;
  const goTo = (to: string) => { window.history.replaceState(null, "", to); };
  afterEach(() => { window.history.replaceState(null, "", "/"); });

  it("has the labelled description box, two rows, with no example section under the hero", () => {
    render(<Home />);
    expect(box().tagName).toBe("TEXTAREA");
    expect(box()).toHaveAttribute("rows", "2");
    expect(box()).toHaveValue("");
    expect(document.getElementById("examples")).toBeNull();
    expect(screen.queryByRole("list", { name: JOB_EXAMPLES_TITLE })).toBeNull();
  });

  // Owner, 2026-12-17: "make the example buttons add the second sentence too": a press fills the starter and what that
  // site wants to improve, the same words Tab takes.
  it("offers six example buttons with a drawing and a short title each; a press fills the box with the starter and what the site wants to improve, the cursor at its end", () => {
    render(<Home />);
    const buttons = within(screen.getByRole("group", { name: JOB_EXAMPLES_TITLE })).getAllByRole("button");
    expect(buttons).toHaveLength(6);
    expect(buttons.map(button => button.textContent)).toEqual(JOB_EXAMPLES.map(example => HERO_EXAMPLE_SHORT_TITLES[example.key]));
    buttons.forEach((button, index) => {
      // Bench's drawn job icons (2026-12-11).
      expect(button.querySelector("svg.bench-task")).not.toBeNull();
      fireEvent.click(button);
      const starter = JOB_EXAMPLES[index].starter;
      const words = fullerTypedExample(starter);
      expect(words).toBe(`${starter} ${TYPED_IMPROVEMENTS[JOB_EXAMPLES[index].key as keyof typeof TYPED_IMPROVEMENTS]}`);
      expect(box()).toHaveValue(words);
      expect(box()).toHaveFocus();
      expect([box().selectionStart, box().selectionEnd]).toEqual([words.length, words.length]);
      expect(words).not.toMatch(/[\[\]\n:]/);
      expect(words.length).toBeLessThan(JOB_DESCRIPTION_MAX_LENGTH);
    });
  });

  it("Continue carries the words to /post in the history state, never in the address", () => {
    render(<Home />);
    fireEvent.change(box(), { target: { value: "We fold towels from a laundry cart and stack them by size." } });
    fireEvent.click(screen.getByRole("button", { name: "Check my job" }));
    expect(window.location.pathname).toBe("/post");
    expect(window.location.search).toBe("");
    expect(decodeURIComponent(window.location.href)).not.toContain("fold towels");
    expect(window.history.state).toMatchObject({ bpJob: "We fold towels from a laundry cart and stack them by size." });
    expect(jobFromHandoff()).toBe("We fold towels from a laundry cart and stack them by size.");
  });

  // Owner, 2026-12-17: "why is 'check my job' enabled with just placeholder text/without my own input?" (then "Build all
  // three"). An empty box no longer opens /post: the press stays here, the cursor goes to the box and one line under it
  // says what to do. The button stays enabled.
  describe("Check my job with an empty box", () => {
    const media = (tabHint: boolean) => vi.spyOn(window, "matchMedia").mockImplementation(query => ({
      matches: tabHint && query === HERO_TAB_HINT_MEDIA, media: query, addEventListener: () => {}, removeEventListener: () => {} }) as unknown as MediaQueryList);
    const button = () => screen.getByRole("button", { name: "Check my job" });
    const described = () => (box().getAttribute("aria-describedby") ?? "").split(" ");
    afterEach(() => { vi.restoreAllMocks(); });

    it("stays on the page with nothing handed over, puts the cursor in the box and says what to do, for an empty box or only spaces", () => {
      media(false);
      goTo("/");
      render(<Home />);
      // Nothing before a press, and the button is never held.
      expect(screen.queryByRole("alert")).toBeNull();
      expect(box()).not.toHaveAttribute("aria-invalid");
      expect(button()).toBeEnabled();
      expect(button()).not.toHaveAttribute("aria-disabled");
      for (const value of ["", "   "]) {
        fireEvent.change(box(), { target: { value } });
        fireEvent.click(button());
        expect(window.location.pathname + window.location.search).toBe("/");
        expect(jobFromHandoff()).toBeNull();
        expect(box()).toHaveFocus();
        const alert = screen.getByRole("alert");
        expect(alert).toHaveTextContent(HERO_EMPTY_PRESS_PHONE);
        // Under the box, before the six example buttons.
        expect(alert.previousElementSibling).toContainElement(box());
        expect(alert.nextElementSibling).toBe(screen.getByRole("group", { name: JOB_EXAMPLES_TITLE }));
        expect(described()).toContain(alert.id);
        expect(described()).toEqual(expect.arrayContaining(["home-free", "home-us"]));
        expect(box()).toHaveAttribute("aria-invalid", "true");
        expect(button()).toBeEnabled();
        expect(button()).not.toHaveAttribute("aria-disabled");
      }
      // Submitting the form (Enter on the button) does the same.
      fireEvent.submit(button().closest("form")!);
      expect(window.location.pathname).toBe("/");
      expect(screen.getAllByRole("alert")).toHaveLength(1);
      expect(HERO_EMPTY_PRESS_PHONE).toBe("Describe your job first, or pick an example below.");
    });

    it("names Tab where the Tab hint can show", () => {
      media(true);
      render(<Home />);
      fireEvent.click(button());
      expect(screen.getByRole("alert")).toHaveTextContent(HERO_EMPTY_PRESS_TAB);
      expect(HERO_EMPTY_PRESS_TAB).toBe("Describe your job first, or press Tab to use the example.");
    });

    it("goes away once the box holds words: typed, from Tab or from an example button", () => {
      media(true);
      render(<Home />);
      const gone = () => {
        expect(screen.queryByRole("alert")).toBeNull();
        expect(box()).not.toHaveAttribute("aria-invalid");
        expect(described().some(id => id.endsWith("-empty"))).toBe(false);
      };
      fireEvent.click(button());
      expect(screen.getByRole("alert")).toBeInTheDocument();
      fireEvent.change(box(), { target: { value: "W" } });
      gone();
      // Emptied again, it does not come back by itself; only a press brings it.
      fireEvent.change(box(), { target: { value: "" } });
      gone();
      fireEvent.click(button());
      expect(screen.getByRole("alert")).toBeInTheDocument();
      act(() => { fireEvent.keyDown(box(), { key: "Tab" }); });
      expect(box().value.length).toBeGreaterThan(0);
      gone();
      fireEvent.change(box(), { target: { value: "" } });
      fireEvent.click(button());
      expect(screen.getByRole("alert")).toBeInTheDocument();
      fireEvent.click(within(screen.getByRole("group", { name: JOB_EXAMPLES_TITLE })).getAllByRole("button")[0]);
      gone();
    });
  });

  it("keeps the page's ref and utm tags on the address Continue opens", () => {
    goTo("/?ref=Robot-Week&utm_source=newsletter");
    render(<Home />);
    fireEvent.change(box(), { target: { value: "Wrap pallets in film" } });
    fireEvent.click(screen.getByRole("button", { name: "Check my job" }));
    expect(window.location.pathname).toBe("/post");
    expect(window.location.search).toBe("?ref=robot-week&utm_source=newsletter");
  });

  it("grows the box with the words, up to six rows", () => {
    render(<Home />);
    const lines = (n: number) => Array.from({ length: n }, (_, i) => `line ${i}`).join("\n");
    const heights: number[] = [];
    for (const n of [1, 3, 8]) {
      Object.defineProperty(box(), "scrollHeight", { configurable: true, value: 20 * n + 14 });
      fireEvent.change(box(), { target: { value: lines(n) } });
      heights.push(parseFloat(box().style.height));
    }
    expect(heights[1]).toBeGreaterThan(heights[0]);
    expect(heights[2]).toBeGreaterThanOrEqual(heights[1]);
    expect(heights[2]).toBeLessThanOrEqual(6 * 22);
  });

  // The placeholder types itself out, sentence by sentence (owner, 2026-12-11, "steady"); it is not tied to the clip card.
  const starters = [...TYPED_STARTERS];
  const placeholder = () => box().getAttribute("placeholder");
  const advance = (ms: number) => act(() => { vi.advanceTimersByTime(ms); });
  const reducedMotion = () => vi.spyOn(window, "matchMedia").mockImplementation(query => ({
    matches: query === "(prefers-reduced-motion: reduce)", media: query }) as MediaQueryList);
  // Fake timers, and no jitter (Math.random 0.5 is the middle of the +/- range), so each character takes exactly TYPING_TYPE_MS.
  // No media query matches: the box is phone-sized, where it types the short sentences (2026-12-17). jsdom's window is
  // 1024 wide, where it would type the fuller ones; "Tab takes the example" below tests those.
  const typingSetup = () => {
    vi.useFakeTimers();
    vi.spyOn(Math, "random").mockReturnValue(0.5);
    vi.spyOn(window, "matchMedia").mockImplementation(query => ({
      matches: false, media: query, addEventListener: () => {}, removeEventListener: () => {} }) as unknown as MediaQueryList);
  };
  const typingTeardown = () => { vi.restoreAllMocks(); vi.useRealTimers(); };
  const whole = (n: number) => starters[n].length;

  it("starts at the fixed \"e.g. \" (never the old constant), types the first starter a character at a time and reaches it whole", () => {
    typingSetup();
    try {
      render(<Home />);
      expect(placeholder()).toBe(TYPING_PREFIX);
      advance(TYPING_TYPE_MS);
      expect(placeholder()).toBe(`e.g. ${starters[0].slice(0, 1)}`);
      advance(TYPING_TYPE_MS * 4);
      expect(placeholder()).toBe(`e.g. ${starters[0].slice(0, 5)}`);
      advance(TYPING_TYPE_MS * (whole(0) - 5));
      expect(placeholder()).toBe(`e.g. ${starters[0]}`);
      // Held for the hold time, then erased.
      advance(TYPING_HOLD_MS - 1);
      expect(placeholder()).toBe(`e.g. ${starters[0]}`);
      advance(1 + TYPING_ERASE_MS);
      expect(placeholder()).toBe(`e.g. ${starters[0].slice(0, whole(0) - 2)}`);
    } finally { typingTeardown(); }
  });

  it("keeps a random jitter of at most 15 ms either side of 40 ms per character", () => {
    vi.useFakeTimers();
    const random = vi.spyOn(Math, "random");
    try {
      random.mockReturnValue(0); // the quickest: 40 - 15 ms for each character after the first
      render(<Home />);
      advance(TYPING_TYPE_MS);
      expect(placeholder()).toBe(`e.g. ${starters[0].slice(0, 1)}`);
      advance(24);
      expect(placeholder()).toBe(`e.g. ${starters[0].slice(0, 1)}`);
      advance(1);
      expect(placeholder()).toBe(`e.g. ${starters[0].slice(0, 2)}`);
      random.mockReturnValue(1); // the slowest: 40 + 15 ms
      advance(25); // the next was already waiting at the quick delay
      expect(placeholder()).toBe(`e.g. ${starters[0].slice(0, 3)}`);
      advance(54);
      expect(placeholder()).toBe(`e.g. ${starters[0].slice(0, 3)}`);
      advance(1);
      expect(placeholder()).toBe(`e.g. ${starters[0].slice(0, 4)}`);
    } finally { typingTeardown(); }
  });

  it("types twelve distinct sentences: every hero example's starter alternating with one of the six more, in that order", () => {
    const more = Object.values(MORE_TYPED_STARTERS);
    expect(starters).toHaveLength(12);
    expect(new Set(starters).size).toBe(12);
    for (const example of JOB_EXAMPLES) expect(starters).toContain(example.starter);
    expect(starters).toEqual([0, 1, 2, 3, 4, 5].flatMap(i => [JOB_EXAMPLES[i].starter, more[i]]));
    expect(Object.keys(MORE_TYPED_STARTERS)).toEqual(["pharmacy", "machine-tending", "hospital-carts", "grocery-restock", "hotel-rooms", "trailer-loading"]);
    expect(JOB_EXAMPLES).toHaveLength(6);
  });

  it("holds, erases, waits and then types the second starter, and goes on through the twelve in order and round again", () => {
    typingSetup();
    try {
      render(<Home />);
      advance(TYPING_TYPE_MS * whole(0) + TYPING_HOLD_MS + TYPING_ERASE_MS * (whole(0) - 1));
      expect(placeholder()).toBe(TYPING_PREFIX);
      advance(TYPING_GAP_MS - 1);
      expect(placeholder()).toBe(TYPING_PREFIX);
      advance(1 + TYPING_TYPE_MS * 2); // the gap ends with the first character
      expect(placeholder()).toBe(`e.g. ${starters[1].slice(0, 3)}`);
      for (let n = 1; n < starters.length + 1; n++) {
        advance(TYPING_TYPE_MS * (n === 1 ? whole(1) - 3 : whole(n % starters.length) - 1));
        expect(placeholder()).toBe(`e.g. ${starters[n % starters.length]}`);
        advance(TYPING_HOLD_MS + TYPING_ERASE_MS * (whole(n % starters.length) - 1) + TYPING_GAP_MS);
      }
    } finally { typingTeardown(); }
  });

  it("takes the placeholder from nothing but the hook: React gives the box none, and a re-render does not overwrite it", () => {
    typingSetup();
    try {
      const { rerender } = render(<Home />);
      advance(TYPING_TYPE_MS * 6);
      const typed = placeholder();
      expect(typed).toBe(`e.g. ${starters[0].slice(0, 6)}`);
      rerender(<Home />);
      expect(placeholder()).toBe(typed);
    } finally { typingTeardown(); }
  });

  it("is not tied to the clip: stepping the clip card does not change the sentence being typed", () => {
    typingSetup();
    try {
      render(<Home />);
      advance(TYPING_TYPE_MS * 6);
      for (let i = 0; i < 6; i++) {
        next();
        expect(placeholder()).toBe(`e.g. ${starters[0].slice(0, 6)}`);
      }
      advance(TYPING_TYPE_MS * 2);
      expect(placeholder()).toBe(`e.g. ${starters[0].slice(0, 8)}`);
    } finally { typingTeardown(); }
  });

  it("on focus shows the current sentence whole and holds it for as long as the focus stays, then erases and goes on at blur", () => {
    typingSetup();
    try {
      render(<Home />);
      advance(TYPING_TYPE_MS * 6);
      act(() => box().focus());
      expect(placeholder()).toBe(`e.g. ${starters[0]}`);
      advance(60000);
      expect(placeholder()).toBe(`e.g. ${starters[0]}`);
      act(() => box().blur());
      advance(TYPING_ERASE_MS);
      expect(placeholder()).toBe(`e.g. ${starters[0].slice(0, whole(0) - 1)}`);
      advance(TYPING_ERASE_MS * whole(0) + TYPING_GAP_MS + TYPING_TYPE_MS * whole(1));
      expect(placeholder()).toBe(`e.g. ${starters[1]}`);
    } finally { typingTeardown(); }
  });

  it("pauses while the tab is hidden and goes on when it is visible again", () => {
    typingSetup();
    const state = vi.spyOn(document, "visibilityState", "get");
    try {
      render(<Home />);
      advance(TYPING_TYPE_MS * 6);
      state.mockReturnValue("hidden");
      act(() => { document.dispatchEvent(new Event("visibilitychange")); });
      advance(60000);
      expect(placeholder()).toBe(`e.g. ${starters[0].slice(0, 6)}`);
      state.mockReturnValue("visible");
      act(() => { document.dispatchEvent(new Event("visibilitychange")); });
      advance(TYPING_TYPE_MS * 2);
      expect(placeholder()).toBe(`e.g. ${starters[0].slice(0, 8)}`);
    } finally { typingTeardown(); }
  });

  it("under reduced motion types nothing: it shows each whole sentence and swaps every 4 seconds", () => {
    typingSetup();
    reducedMotion();
    try {
      render(<Home />);
      expect(placeholder()).toBe(`e.g. ${starters[0]}`);
      advance(TYPING_REDUCED_SWAP_MS - 1);
      expect(placeholder()).toBe(`e.g. ${starters[0]}`);
      advance(1);
      expect(placeholder()).toBe(`e.g. ${starters[1]}`);
      advance(TYPING_REDUCED_SWAP_MS);
      expect(placeholder()).toBe(`e.g. ${starters[2]}`);
      expect(TYPING_REDUCED_SWAP_MS).toBe(4000);
    } finally { typingTeardown(); }
  });

  it("once words are typed the value stays and the placeholder stops changing, whatever the clip", () => {
    typingSetup();
    try {
      render(<Home />);
      advance(TYPING_TYPE_MS * 5);
      fireEvent.change(box(), { target: { value: "Sort returned parcels" } });
      const stopped = placeholder();
      advance(60000);
      next();
      expect(box()).toHaveValue("Sort returned parcels");
      expect(placeholder()).toBe(stopped);
    } finally { typingTeardown(); }
  });

  it("when the box is emptied again it goes on with the NEXT sentence from empty, not back to the first", () => {
    typingSetup();
    try {
      render(<Home />);
      advance(TYPING_TYPE_MS * 5);
      fireEvent.change(box(), { target: { value: "Sort returned parcels" } });
      advance(10000);
      fireEvent.change(box(), { target: { value: "" } });
      expect(placeholder()).toBe(TYPING_PREFIX);
      advance(TYPING_TYPE_MS * 3);
      expect(placeholder()).toBe(`e.g. ${starters[1].slice(0, 3)}`);
      advance(TYPING_TYPE_MS * (whole(1) - 3));
      expect(placeholder()).toBe(`e.g. ${starters[1]}`);
    } finally { typingTeardown(); }
  });

  it("stops its timers and listeners when the page goes away", () => {
    typingSetup();
    try {
      const { unmount } = render(<Home />);
      advance(TYPING_TYPE_MS * 3);
      const removed = vi.spyOn(document, "removeEventListener");
      unmount();
      expect(removed).toHaveBeenCalledWith("visibilitychange", expect.any(Function));
      expect(vi.getTimerCount()).toBe(0);
    } finally { typingTeardown(); }
  });

  // Owner, 2026-12-17: "hit tab and then basically it populates/keeps the writing of the placeholder (or even adds more
  // too it)". Tab in the focused empty box takes the sentence the placeholder shows, without "e.g. ", and adds what that
  // site wants to improve; once the box has words Tab moves on, and Shift+Tab is never taken. jsdom has no execCommand,
  // so these run the fallback; e2e/home.spec.ts runs the real one.
  describe("Tab takes the example", () => {
    const keyboard = (fine: boolean) => vi.spyOn(window, "matchMedia").mockImplementation(query => ({
      matches: fine && query === HERO_TAB_HINT_MEDIA, media: query, addEventListener: () => {}, removeEventListener: () => {} }) as unknown as MediaQueryList);
    const tab = (init: Partial<KeyboardEventInit> = {}) => fireEvent.keyDown(box(), { key: "Tab", ...init });
    const hint = () => document.querySelector(".hero-box-tab-hint");
    const described = () => (box().getAttribute("aria-describedby") ?? "").split(" ");
    const status = () => screen.getByRole("status");

    it("fills the focused empty box with the shown sentence and what the site wants to improve, the cursor at the end", () => {
      typingSetup();
      try {
        render(<Home />);
        advance(TYPING_TYPE_MS * 4 + TYPING_TYPE_MS * whole(0) + TYPING_HOLD_MS + TYPING_ERASE_MS * whole(0) + TYPING_GAP_MS + TYPING_TYPE_MS * 3);
        act(() => box().focus());
        expect(placeholder()).toBe(`e.g. ${starters[1]}`);
        let allowed = true;
        act(() => { allowed = tab(); });
        expect(allowed).toBe(false);
        expect(box()).toHaveValue(fullerTypedExample(starters[1]));
        expect(box().value).toBe(`${starters[1]} ${TYPED_IMPROVEMENTS["pharmacy"]}`);
        expect(box().value).not.toMatch(/^e\.g\./);
        expect(box()).toHaveFocus();
        expect([box().selectionStart, box().selectionEnd]).toEqual([box().value.length, box().value.length]);
        expect(status()).toHaveTextContent("Example added. Press Tab again to move on.");
        // The box has words now: a second Tab moves on, as always.
        expect(tab()).toBe(true);
        // Emptied again (say by undo), the hook goes on to the NEXT sentence, held whole while the box has focus.
        fireEvent.change(box(), { target: { value: "" } });
        expect(status()).toHaveTextContent("");
        expect(placeholder()).toBe(`e.g. ${starters[2]}`);
      } finally { typingTeardown(); }
    });

    it("never takes Shift+Tab, a Tab with another key held, or a Tab once the box has words", () => {
      render(<Home />);
      act(() => box().focus());
      expect(tab({ shiftKey: true })).toBe(true);
      expect(tab({ ctrlKey: true })).toBe(true);
      expect(tab({ altKey: true })).toBe(true);
      expect(tab({ metaKey: true })).toBe(true);
      expect(box()).toHaveValue("");
      fireEvent.change(box(), { target: { value: "Sort returned parcels" } });
      expect(tab()).toBe(true);
      expect(box()).toHaveValue("Sort returned parcels");
      expect(screen.getByRole("status")).toHaveTextContent("");
    });

    it("shows the hint, and names it to a screen reader, only while the box is focused and empty on a device with a keyboard", () => {
      keyboard(true);
      try {
        render(<Home />);
        expect(hint()).toBeNull();
        act(() => box().focus());
        expect(hint()).toHaveTextContent("Press Tab to use this example");
        expect(hint()!.querySelector("kbd")).toHaveTextContent("Tab");
        expect(described()).toContain(hint()!.id);
        expect(described()).toEqual(expect.arrayContaining(["home-free", "home-us"]));
        act(() => { tab(); });
        expect(hint()).toBeNull();
        expect(described()).toEqual(["home-free", "home-us"]);
        fireEvent.change(box(), { target: { value: "" } });
        expect(hint()).not.toBeNull();
        act(() => box().blur());
        expect(hint()).toBeNull();
        expect(described()).toEqual(["home-free", "home-us"]);
      } finally { vi.restoreAllMocks(); }
    });

    it("shows no hint on a phone, nor where the width or height is too small for it", () => {
      keyboard(false);
      try {
        render(<Home />);
        act(() => box().focus());
        expect(hint()).toBeNull();
        expect(described()).toEqual(["home-free", "home-us"]);
        // Tab still works where it can reach the box.
        act(() => { tab(); });
        expect(box().value.length).toBeGreaterThan(0);
      } finally { vi.restoreAllMocks(); }
      expect(HERO_TAB_HINT_MEDIA).toBe("(hover: hover) and (pointer: fine) and (min-width: 470px), (hover: hover) and (pointer: fine) and (min-width: 389px) and (min-height: 701px)");
    });

    // Owner, 2026-12-17: "just add the second sentence in genreal for the placeholders". Where the box has room
    // (HERO_FULLER_PLACEHOLDER_MEDIA) the placeholder types the fuller example, and Tab takes exactly what is shown.
    it("types the fuller example where the box has room, the same example in turn, and Tab takes exactly what is shown", () => {
      typingSetup();
      vi.spyOn(window, "matchMedia").mockImplementation(query => ({
        matches: query === HERO_FULLER_PLACEHOLDER_MEDIA, media: query, addEventListener: () => {}, removeEventListener: () => {} }) as unknown as MediaQueryList);
      try {
        const fuller = starters.map(fullerTypedExample);
        render(<Home />);
        advance(TYPING_TYPE_MS * 3);
        expect(placeholder()).toBe(`e.g. ${fuller[0].slice(0, 3)}`);
        advance(TYPING_TYPE_MS * fuller[0].length);
        expect(placeholder()).toBe(`e.g. ${fuller[0]}`);
        advance(TYPING_HOLD_MS + TYPING_ERASE_MS * fuller[0].length + TYPING_GAP_MS + TYPING_TYPE_MS * fuller[1].length);
        expect(placeholder()).toBe(`e.g. ${fuller[1]}`);
        act(() => box().focus());
        expect(placeholder()).toBe(`e.g. ${fuller[1]}`);
        act(() => { tab(); });
        expect(box()).toHaveValue(fuller[1]);
      } finally { typingTeardown(); }
    });

    it("on a phone types the short sentence, and Tab still adds what the site wants to improve", () => {
      typingSetup();
      try {
        render(<Home />);
        advance(TYPING_TYPE_MS * whole(0));
        expect(placeholder()).toBe(`e.g. ${starters[0]}`);
        act(() => box().focus());
        act(() => { tab(); });
        expect(box()).toHaveValue(fullerTypedExample(starters[0]));
      } finally { typingTeardown(); }
    });
  });

  // The site's three steps only (2026-12-09): a deployment company's three are on Find jobs, beside its application.
  it("shows the site's three steps, each with its title and line, and the video aside", () => {
    const { container } = render(<Home />);
    expect(document.getElementById("how-it-works")).not.toBeNull();
    const items = within(screen.getByRole("list", { name: "How it works for sites" })).getAllByRole("listitem");
    expect(items).toHaveLength(3);
    HOW_STEPS.forEach((step, index) => {
      // Numerals 01, 02, 03, as Bench draws them (2026-12-11).
      expect(items[index].querySelector(".pp-step-number")).toHaveTextContent(new RegExp(`^0${index + 1}$`));
      expect(items[index]).toHaveTextContent(step.title);
      // Bench's site steps have a title and a line, no separate fact (2026-12-11).
      expect(step.fact).toBeUndefined();
      expect(items[index]).toHaveTextContent(step.line);
    });
    expect(document.getElementById("how-it-works")).toHaveTextContent("Add a video any time.");
    expect(screen.queryByRole("list", { name: "How it works for deployment companies" })).toBeNull();
    // A deployment company's three are behind the switch, not shown until it is chosen.
    for (const step of HOW_COMPANY_STEPS) expect(screen.queryByText(step.line)).not.toBeVisible();
  });

  // The "How it works" switch (owner, 2026-12-10): the site's three steps (default) or a deployment company's three.
  describe("the How it works switch", () => {
    const tab = (name: string) => screen.getByRole("tab", { name });
    it("shows the site's steps first, with the video line, and no company step", () => {
      render(<Home />);
      expect(screen.getAllByRole("tab").map(t => t.textContent)).toEqual(["For sites", "For deployment companies"]);
      expect(tab("For sites")).toHaveAttribute("aria-selected", "true");
      expect(tab("For deployment companies")).toHaveAttribute("aria-selected", "false");
      expect(screen.getByRole("tabpanel", { name: "For sites" })).toHaveTextContent("Add a video any time.");
      expect(screen.getByRole("list", { name: "How it works for sites" })).toBeVisible();
    });
    it("switches to the company's three steps, unchanged, with the Request access link and no video line", () => {
      render(<Home />);
      fireEvent.click(tab("For deployment companies"));
      expect(tab("For deployment companies")).toHaveAttribute("aria-selected", "true");
      const panel = screen.getByRole("tabpanel", { name: "For deployment companies" });
      const items = within(within(panel).getByRole("list", { name: "How it works for deployment companies" })).getAllByRole("listitem");
      expect(items).toHaveLength(3);
      HOW_COMPANY_STEPS.forEach((step, i) => {
        expect(items[i]).toHaveTextContent(step.title);
        expect(items[i]).toHaveTextContent(step.fact!);
        expect(items[i]).toHaveTextContent(step.line);
      });
      expect(within(panel).getByRole("link", { name: "Request access" })).toHaveAttribute("href", "/jobs#partner-application");
      expect(panel).not.toHaveTextContent("Add a video any time.");
      expect(screen.queryByRole("list", { name: "How it works for sites" })).toBeNull();
      fireEvent.click(tab("For sites"));
      expect(screen.getByRole("tabpanel", { name: "For sites" })).toHaveTextContent("Add a video any time.");
    });
    it("moves between the two with the arrow keys, Home and End, the selected tab alone in the tab order", () => {
      render(<Home />);
      act(() => tab("For sites").focus());
      fireEvent.keyDown(tab("For sites"), { key: "ArrowRight" });
      expect(tab("For deployment companies")).toHaveAttribute("aria-selected", "true");
      expect(tab("For deployment companies")).toHaveFocus();
      expect(tab("For deployment companies")).toHaveAttribute("tabindex", "0");
      expect(tab("For sites")).toHaveAttribute("tabindex", "-1");
      fireEvent.keyDown(tab("For deployment companies"), { key: "ArrowRight" });
      expect(tab("For sites")).toHaveAttribute("aria-selected", "true");
      fireEvent.keyDown(tab("For sites"), { key: "ArrowLeft" });
      expect(tab("For deployment companies")).toHaveAttribute("aria-selected", "true");
      fireEvent.keyDown(tab("For deployment companies"), { key: "Home" });
      expect(tab("For sites")).toHaveAttribute("aria-selected", "true");
      fireEvent.keyDown(tab("For sites"), { key: "End" });
      expect(tab("For deployment companies")).toHaveAttribute("aria-selected", "true");
    });
    it("keeps both panels in the page, one shown, so the section keeps its height", () => {
      const { container } = render(<Home />);
      const panels = [...container.querySelectorAll<HTMLElement>(".how-panel")];
      expect(panels).toHaveLength(2);
      expect(panels.filter(panel => !panel.hidden)).toHaveLength(1);
    });
  });

  it("shows the three cards on privacy, approval and cost", () => {
    render(<Home />);
    const cards = within(screen.getByRole("list", { name: "What you can count on" })).getAllByRole("listitem");
    expect(cards.map(card => within(card).getByRole("heading", { level: 3 }).textContent))
      .toEqual(["Your check stays private", "You choose who to meet", "Free for sites and for deployment companies."]);
  });

  // The card (owner, 2026-12-10: the clips in the hero card, six here and six on /jobs): a small job page once companies
  // answer, with a computer-made clip as its picture. It says "Example job" in words, its answers use only the real
  // labels a site sees, and it shows no count of views or responses (owner, 2026-12-01; 2026-12-09).
  const card = () => screen.getByRole("region", { name: "Example job" });
  const next = () => fireEvent.click(within(card()).getByRole("button", { name: "Next example" }));
  const shownPanel = (c: HTMLElement) => [...c.querySelectorAll<HTMLElement>(".bare-example-panel")].find(panel => !panel.hidden)!;

  // Owner, 2026-12-16 ("Build the figures"): every one of the six examples has its own estimate under its title, worked
  // out at run time from its own numbers. The answer rows are no longer on the home card.
  it("shows the six clips of the example tiles in order, each marked as an example, each with its own estimate", () => {
    const { container } = render(<Home />);
    expect(within(card()).getByText("Example job")).toBeVisible();
    expect(within(card()).getByText("Computer-made, not a real site")).toBeVisible();
    expect(EXAMPLE_CLIPS_HEAD_NOTE).toBe("Computer-made, not a real site");
    expect(HOME_CLIPS.map(c => c.slug)).toEqual(["pack-orders", "fold-towels", "palletize", "portion-food", "move-totes", "sort-parcels"]);
    const panels = [...container.querySelectorAll<HTMLElement>(".bare-example-panel")];
    expect(panels.map(panel => panel.querySelector("h2")?.textContent)).toEqual(HOME_CLIPS.map(c => c.title));
    expect(HOME_CLIPS.map(c => c.title)).toEqual(["Pack orders into cartons", "Fold towels and linens", "Stack cases on a pallet",
      "Portion food into meal trays", "Move totes onto a conveyor", "Feed parcels onto a sorter"]);
    expect(within(card()).queryByText(/Computer-made examples, not real sites/)).toBeNull();
    expect(within(card()).getByText("1 of 6")).toBeVisible();
    expect(container.querySelectorAll("[data-example-estimate]")).toHaveLength(6);
    expect(HOME_CLIP_ESTIMATES.map(e => e.slug)).toEqual(HOME_CLIPS.map(c => c.slug));
    HOME_CLIPS.forEach((clip, index) => {
      const panel = shownPanel(card());
      expect(panels.indexOf(panel)).toBe(index);
      expect(within(panel).getByRole("heading", { level: 2 })).toHaveTextContent(clip.title);
      expect(panel).toHaveTextContent(clip.line);
      expect(panel).not.toHaveTextContent(/views|\d responses?|Sent its offer|Applied|Need more details/i);
      expect(panel).not.toHaveTextContent(/did best|AI robot|AI software|how sure|confidence|held|%|tries|Tested it|pilot/i);
      expect(panel.querySelectorAll("[data-example-estimate]")).toHaveLength(1);
      next();
    });
    expect(within(card()).getByText("1 of 6")).toBeVisible();
  });

  // The figures the owner approved (2026-12-16), as the site's own maths works them out from each example's numbers.
  const EXPECTED_ESTIMATES: Record<string, { rows: string[]; note: string }> = {
    "pack-orders": { rows: ["Today$5,893 a month", "Company A · $14 an hourSaves $1,040 a month",
      "Company B · $0.34 an orderSaves $1,179 a month", "Company C · 2 robots at $18 an hourCosts $6,587 more"],
    note: "1 person packing 40 orders an hour, 80 hours a week at $17 an hour. Example figures." },
    "fold-towels": { rows: ["Today$4,125 a month", "Company A · 2 robots at $14 an hourCosts $2,669 more",
      "Company B · $0.13 a pieceSaves $971 a month", "Company C · 2 robots at $18 an hourCosts $4,611 more"],
    note: "1 person folding 100 pieces an hour, 56 hours a week at $17 an hour. Example figures." },
    palletize: { rows: ["Today$6,587 a month", "Company A · $14 an hourSaves $1,733 a month",
      "Company B · $0.06 a caseSaves $1,387 a month", "Company C · $18 an hourSaves $347 a month"],
    note: "1 person stacking 250 cases an hour, 80 hours a week at $19 an hour. Example figures." },
    "portion-food": { rows: ["Today$5,893 a month", "Company A · $12 an hourSaves $1,733 a month",
      "Company B · $0.01 a portionSaves $2,773 a month", "Company C · $16 an hourSaves $347 a month"],
    note: "1 person making 900 portions an hour, 80 hours a week at $17 an hour. Example figures." },
    "move-totes": { rows: ["Today$6,587 a month", "Company A · 2 robots at $2,500 a monthSaves $1,587 a month",
      "Company B · $0.12 a tripSaves $1,595 a month", "Company C · 2 robots at $8,500 a monthCosts $10,413 more"],
    note: "1 person making 120 trips an hour, 80 hours a week at $19 an hour. Example figures." },
    "sort-parcels": { rows: ["Today$6,240 a month", "Company A · $2,500 a monthSaves $3,740 a month",
      "Company B · $0.01 an itemSaves $2,080 a month", "Company C · 2 robots at $8,500 a monthCosts $10,760 more"],
    note: "1 person feeding 1,200 items an hour, 80 hours a week at $18 an hour. Example figures." },
  };

  it("works out each example's estimate from its own numbers: today, three example companies, and says they are example figures", () => {
    render(<Home />);
    expect(Object.keys(EXPECTED_ESTIMATES)).toEqual(HOME_CLIPS.map(c => c.slug));
    HOME_CLIPS.forEach(clip => {
      const block = shownPanel(card()).querySelector<HTMLElement>("[data-example-estimate]")!;
      const expected = EXPECTED_ESTIMATES[clip.slug];
      const rows = within(block).getAllByRole("listitem");
      expect(block).toHaveTextContent("We assumed the robot costs and speeds.");
      expect(rows.map(row => row.textContent)).toEqual(expected.rows);
      for (const row of rows) {
        const value = row.querySelector("strong")!;
        if (/^Costs /.test(value.textContent ?? "")) expect(value).toHaveClass("clip-estimate-costs");
        else expect(value).not.toHaveClass("clip-estimate-costs");
      }
      // The note carries the job's pace, so the robot counts can be read from the card (owner, 2026-12-16).
      expect(block.querySelector(".clip-estimate-note")?.textContent).toBe(expected.note);
      next();
    });
  });

  it("names the example companies A, B and C in every example, and pays the post page's starting pay for each kind", () => {
    expect(HOME_CLIP_ESTIMATES).toHaveLength(6);
    for (const estimate of HOME_CLIP_ESTIMATES) {
      expect(estimate.companies.map(c => c.name)).toEqual(["Company A", "Company B", "Company C"]);
      expect(estimate.numbers.payAnHour).toBe(EXAMPLE_PAY_BY_KIND[estimate.kind]);
      expect(estimate.numbers.people).toBe(1);
    }
  });

  it("with no pace, the note keeps its old form and no robot count is shown", () => {
    const first = HOME_CLIP_ESTIMATES[0];
    const estimate = { ...first, numbers: { ...first.numbers, perHour: null } };
    const { container } = render(<ClipEstimateRows estimate={estimate} />);
    expect(container.querySelector(".clip-estimate-note")).toHaveTextContent(/^1 person, 80 hours a week at \$17 an hour\. Example figures\.$/);
    expect(container).not.toHaveTextContent(/robots at|Saves|Costs .* more/);
  });

  // Loading (owner, 2026-12-10: faster clips, most of all on a phone). One video per clip, stacked in one frame. The first has
  // its sources in the page itself (AV1 first, then H.264), `preload="auto"` and no `autoplay` (a reduced-motion visitor sees
  // no motion before the page wakes); the others have nothing until they are the active or the next clip.
  const videos = (container: HTMLElement) => [...container.querySelectorAll<HTMLVideoElement>(".clip-media video")];
  const sourcesOf = (video: HTMLVideoElement) => [...video.querySelectorAll("source")].map(source => [source.getAttribute("src"), source.getAttribute("type")]);
  const sourcesOfClip = (slug: string) => [
    [`/example-clips/${slug}.av1.mp4`, 'video/mp4; codecs="av01.0.04M.08"'],
    [`/example-clips/${slug}.mp4`, "video/mp4"],
  ];

  it("gives no clip sources until the card is seen (so the page hydrates fast), only the first poster", () => {
    // The observer never reports the card (the test environment's own): this is the page as it first renders.
    const { container } = render(<Home />);
    const all = videos(container);
    expect(all).toHaveLength(6);
    expect(all[0]).toHaveAttribute("poster", "/example-clip-posters/pack-orders.webp");
    for (const video of all) {
      expect(sourcesOf(video)).toEqual([]);
      expect(video).toHaveAttribute("preload", "none");
      expect(video).not.toHaveAttribute("autoplay");
      expect(video).not.toHaveAttribute("src");
    }
    for (const video of all.slice(1)) expect(video).not.toHaveAttribute("poster");
  });

  it("gives the shown clip its sources once the card is seen, and every other clip nothing", () => {
    inView();
    const { container } = render(<Home />);
    const all = videos(container);
    const [first, ...others] = all;
    expect(first).toHaveAttribute("poster", "/example-clip-posters/pack-orders.webp");
    expect(first).toHaveAttribute("preload", "auto");
    expect(first).not.toHaveAttribute("autoplay");
    expect(first).not.toHaveAttribute("src");
    expect(first).toHaveAttribute("aria-label", expect.stringContaining("Example job: Pack orders into cartons"));
    expect(sourcesOf(first)).toEqual(sourcesOfClip("pack-orders"));
    for (const video of others) {
      expect(sourcesOf(video)).toEqual([]);
      expect(video).toHaveAttribute("preload", "none");
      expect(video).not.toHaveAttribute("poster");
      expect(video).not.toHaveAttribute("src");
      expect(video).not.toHaveAttribute("aria-label");
      expect(video).toHaveAttribute("aria-hidden", "true");
      expect(video).toHaveAttribute("tabindex", "-1");
    }
    expect(first).not.toHaveAttribute("aria-hidden");
    expect(container.querySelectorAll(".clip-media video:not([aria-hidden])")).toHaveLength(1);
  });

  afterEach(() => vi.unstubAllGlobals());
  // The card is in view (the browser's observer is stood in for) in the tests that follow.
  const inView = () => vi.stubGlobal("IntersectionObserver", class {
    constructor(private readonly callback: (entries: Array<{ isIntersecting: boolean }>) => void) {}
    observe() { this.callback([{ isIntersecting: true }]); }
    disconnect() {}
  });

  /** The clip has been watched to `at` of its eight seconds. */
  const watchedTo = (video: Element, at: number) => {
    Object.defineProperty(video, "duration", { configurable: true, value: 8 });
    (video as HTMLVideoElement).currentTime = at;
    fireEvent.timeUpdate(video);
  };

  it("buffers the next clip only once the active one can play through and is half watched, and gives each video its sources once", () => {
    inView();
    const { container } = render(<Home />);
    const all = videos(container);
    expect(sourcesOf(all[1])).toEqual([]);
    // Downloaded or not, a visitor who leaves in the first seconds costs no second clip.
    fireEvent.canPlayThrough(all[0]);
    watchedTo(all[0], 3);
    expect(sourcesOf(all[1])).toEqual([]);
    watchedTo(all[0], 4);
    expect(sourcesOf(all[1])).toEqual(sourcesOfClip("fold-towels"));
    expect(all[1]).toHaveAttribute("preload", "auto");
    expect(all[1]).toHaveAttribute("poster", "/example-clip-posters/fold-towels.webp");
    expect(sourcesOf(all[2])).toEqual([]);
    // Pressing Next shows the buffered clip: the same source elements, not new ones.
    const given = [...all[1].querySelectorAll("source")];
    next();
    expect(all[1]).not.toHaveAttribute("aria-hidden");
    expect(all[0]).toHaveAttribute("aria-hidden", "true");
    expect(all[1]).toHaveAttribute("aria-label", expect.stringContaining("Example job: Fold towels and linens"));
    expect([...all[1].querySelectorAll("source")]).toEqual(given);
    expect(sourcesOf(all[0])).toEqual(sourcesOfClip("pack-orders"));
    // The clip after it waits for this one to play through.
    expect(sourcesOf(all[2])).toEqual([]);
    fireEvent.canPlayThrough(all[1]);
    watchedTo(all[1], 5);
    expect(sourcesOf(all[2])).toEqual(sourcesOfClip("palletize"));
  });

  it("gives a clip its sources when it is stepped to before it was buffered, and winds a hidden clip back", () => {
    inView();
    const { container } = render(<Home />);
    const all = videos(container);
    const play = vi.spyOn(window.HTMLMediaElement.prototype, "play").mockImplementation(() => Promise.resolve());
    try {
      all[0].currentTime = 4;
      next();
      expect(sourcesOf(all[1])).toEqual(sourcesOfClip("fold-towels"));
      expect(all[0].currentTime).toBe(0);
      fireEvent.click(within(card()).getByRole("button", { name: "Previous example" }));
      expect(all[0]).not.toHaveAttribute("aria-hidden");
    } finally {
      play.mockRestore();
    }
  });

  it("keeps the matching example first while only the top of its video is visible", () => {
    const visibility: Array<(ratio: number) => void> = [];
    vi.stubGlobal("IntersectionObserver", class {
      constructor(private readonly callback: (entries: Array<{ isIntersecting: boolean; intersectionRatio: number }>) => void) {}
      observe(element: Element) {
        const show = (ratio: number) => this.callback([{ isIntersecting: ratio > 0, intersectionRatio: ratio }]);
        if (element.matches(".clip-media")) visibility.push(show);
        show(element.matches(".clip-media") ? 0.2 : 1);
      }
      disconnect() {}
    });
    vi.useFakeTimers();
    try {
      const { container } = render(<Home />);
      const [first] = videos(container);
      act(() => { vi.advanceTimersByTime(15000); });
      expect(first).not.toHaveAttribute("aria-hidden");
      expect(sourcesOf(first)).toEqual([]);
      act(() => { visibility.forEach(show => show(1)); });
      expect(sourcesOf(first)).toEqual(sourcesOfClip("pack-orders"));
      act(() => { vi.advanceTimersByTime(11000); });
      expect(first).toHaveAttribute("aria-hidden", "true");
    } finally {
      vi.useRealTimers();
    }
  });

  it("moves on the moment a clip ends, all the way round", () => {
    inView();
    vi.useFakeTimers();
    const play = vi.spyOn(window.HTMLMediaElement.prototype, "play").mockResolvedValue();
    try {
      const { container } = render(<Home />);
      const all = videos(container);
      for (const video of all) expect(video.loop).toBe(false);
      for (let i = 0; i < 7; i++) {
        const shown = all[i % 6];
        expect(shown).not.toHaveAttribute("aria-hidden");
        fireEvent.play(shown);
        act(() => { vi.advanceTimersByTime(8000); });
        expect(shown).not.toHaveAttribute("aria-hidden");
        fireEvent.ended(shown);
        expect(screen.queryByRole("button", { name: "Replay example" })).toBeNull();
        act(() => { vi.advanceTimersByTime(0); });
        expect(shown).toHaveAttribute("aria-hidden", "true");
      }
    } finally {
      play.mockRestore();
      vi.useRealTimers();
    }
  });

  it("does not cut off a clip that was slow to start", () => {
    inView();
    vi.useFakeTimers();
    try {
      const { container } = render(<Home />);
      const [first, fold] = videos(container);
      act(() => { vi.advanceTimersByTime(6000); });
      fireEvent.playing(first);
      act(() => { vi.advanceTimersByTime(8000); });
      expect(first).not.toHaveAttribute("aria-hidden");
      fireEvent.ended(first);
      act(() => { vi.advanceTimersByTime(0); });
      expect(fold).not.toHaveAttribute("aria-hidden");
    } finally {
      vi.useRealTimers();
    }
  });

  it("stays on a clip that ends while its arrows have focus, and offers a full replay", () => {
    inView();
    vi.useFakeTimers();
    const play = vi.spyOn(window.HTMLMediaElement.prototype, "play").mockResolvedValue();
    try {
      const { container } = render(<Home />);
      const [first, fold] = videos(container);
      const arrow = within(card()).getByRole("button", { name: "Next example" });
      act(() => arrow.focus());
      first.currentTime = 8;
      fireEvent.ended(first);
      act(() => { vi.advanceTimersByTime(60000); });
      expect(first).not.toHaveAttribute("aria-hidden");
      // Pressing Replay takes the focus off the arrows first; that alone must not move the card on.
      act(() => arrow.blur());
      act(() => { vi.advanceTimersByTime(500); });
      fireEvent.click(screen.getByRole("button", { name: "Replay example" }));
      expect(first.currentTime).toBe(0);
      expect(play.mock.instances.at(-1)).toBe(first);
      fireEvent.play(first);
      expect(screen.queryByRole("button", { name: "Replay example" })).toBeNull();
      act(() => { vi.advanceTimersByTime(8000); });
      expect(first).not.toHaveAttribute("aria-hidden");
      fireEvent.ended(first);
      act(() => { vi.advanceTimersByTime(0); });
      expect(fold).not.toHaveAttribute("aria-hidden");
    } finally {
      play.mockRestore();
      vi.useRealTimers();
    }
  });

  it("plays only the shown clip, and none while paused", () => {
    inView();
    const { container } = render(<Home />);
    const all = videos(container);
    const play = vi.spyOn(window.HTMLMediaElement.prototype, "play").mockImplementation(function (this: HTMLMediaElement) { return Promise.resolve(); });
    const pause = vi.spyOn(window.HTMLMediaElement.prototype, "pause").mockImplementation(() => undefined);
    try {
      next();
      expect(play.mock.instances.at(-1)).toBe(all[1]);
      play.mockClear();
      fireEvent.click(screen.getByRole("button", { name: "Pause examples" }));
      expect(play).not.toHaveBeenCalled();
      expect(pause.mock.instances).toContain(all[1]);
    } finally {
      play.mockRestore();
      pause.mockRestore();
    }
  });

  // The card keeps one height: the six panels share one grid cell, the inactive ones hidden from sight and from
  // assistive tech, so nothing under the card moves as it rotates.
  it("keeps all six panels in the card, one shown", () => {
    const { container } = render(<Home />);
    const panels = [...container.querySelectorAll<HTMLElement>(".bare-example-panel")];
    expect(panels).toHaveLength(6);
    for (let i = 0; i < 6; i++) {
      expect(panels.filter(panel => !panel.hidden)).toEqual([panels[i]]);
      next();
    }
  });

  it("steps back and forward through the examples", () => {
    render(<Home />);
    fireEvent.click(within(card()).getByRole("button", { name: "Previous example" }));
    expect(within(card()).getByText("6 of 6")).toBeVisible();
    expect(shownPanel(card())).toHaveTextContent("Feed parcels onto a sorter");
  });

  it("keeps a chosen example still while paused", () => {
    vi.useFakeTimers();
    try {
      render(<Home />);
      fireEvent.click(screen.getByRole("button", { name: "Pause examples" }));
      next();
      act(() => { vi.advanceTimersByTime(60000); });
      expect(within(card()).getByText("2 of 6")).toBeVisible();
      expect(screen.getByRole("button", { name: "Play examples" })).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it("starts paused on the poster when reduced motion is preferred, and still allows stepping", () => {
    vi.useFakeTimers();
    const matchMedia = vi.spyOn(window, "matchMedia").mockImplementation(query => ({
      matches: query === "(prefers-reduced-motion: reduce)",
      media: query,
    }) as MediaQueryList);
    try {
      const { container } = render(<Home />);
      expect(screen.getByRole("button", { name: "Play examples" })).toBeInTheDocument();
      expect(container.querySelector("video")!.autoplay).toBe(false);
      act(() => { vi.advanceTimersByTime(60000); });
      expect(within(card()).getByText("1 of 6")).toBeVisible();
      next();
      expect(shownPanel(card())).toHaveTextContent("Fold towels and linens");
    } finally {
      matchMedia.mockRestore();
      vi.useRealTimers();
    }
  });

  it("moves on by itself when no video ever plays, and holds while a keyboard user is inside the card", () => {
    vi.useFakeTimers();
    try {
      render(<Home />);
      act(() => { vi.advanceTimersByTime(EXAMPLE_CLIP_SHOWN_SECONDS * 1000); });
      expect(within(card()).getByText("2 of 6")).toBeVisible();
      act(() => within(card()).getByRole("button", { name: "Next example" }).focus());
      act(() => { vi.advanceTimersByTime(60000); });
      expect(within(card()).getByText("2 of 6")).toBeVisible();
      act(() => within(card()).getByRole("button", { name: "Next example" }).blur());
      act(() => { vi.advanceTimersByTime(EXAMPLE_CLIP_SHOWN_SECONDS * 1000); });
      expect(within(card()).getByText("3 of 6")).toBeVisible();
    } finally {
      vi.useRealTimers();
    }
  });

  it("resumes rotating after pause and play, though the button keeps focus", () => {
    vi.useFakeTimers();
    try {
      render(<Home />);
      act(() => screen.getByRole("button", { name: "Pause examples" }).focus());
      fireEvent.click(screen.getByRole("button", { name: "Pause examples" }));
      act(() => { vi.advanceTimersByTime(11000); });
      expect(within(card()).getByText("1 of 6")).toBeVisible();
      fireEvent.click(screen.getByRole("button", { name: "Play examples" }));
      expect(screen.getByRole("button", { name: "Pause examples" })).toHaveFocus();
      act(() => { vi.advanceTimersByTime(11000); });
      expect(within(card()).getByText("2 of 6")).toBeVisible();
    } finally {
      vi.useRealTimers();
    }
  });

  // Site audit, 2026-12-17: "Pause motion while the user types." The card stands still while the hero box has focus or
  // holds words, and goes back to the visitor's own play or pause choice once it has neither.
  it("holds the card still while the hero box has focus or holds words, then moves on again", () => {
    vi.useFakeTimers();
    try {
      render(<Home />);
      act(() => box().focus());
      act(() => { vi.advanceTimersByTime(60000); });
      expect(within(card()).getByText("1 of 6")).toBeVisible();
      // The visitor's control still says what the visitor chose.
      expect(screen.getByRole("button", { name: "Pause examples" })).toBeInTheDocument();
      fireEvent.change(box(), { target: { value: "We pack orders" } });
      act(() => box().blur());
      act(() => { vi.advanceTimersByTime(60000); });
      expect(within(card()).getByText("1 of 6")).toBeVisible();
      fireEvent.change(box(), { target: { value: "" } });
      act(() => { vi.advanceTimersByTime(EXAMPLE_CLIP_SHOWN_SECONDS * 1000); });
      expect(within(card()).getByText("2 of 6")).toBeVisible();
    } finally {
      vi.useRealTimers();
    }
  });

  it("pauses the shown clip while the visitor types and plays it again afterwards", () => {
    inView();
    const { container } = render(<Home />);
    const all = videos(container);
    const play = vi.spyOn(window.HTMLMediaElement.prototype, "play").mockImplementation(function (this: HTMLMediaElement) { return Promise.resolve(); });
    const pause = vi.spyOn(window.HTMLMediaElement.prototype, "pause").mockImplementation(() => undefined);
    try {
      play.mockClear();
      act(() => box().focus());
      expect(play).not.toHaveBeenCalled();
      expect(pause.mock.instances).toContain(all[0]);
      act(() => box().blur());
      expect(play.mock.instances.at(-1)).toBe(all[0]);
    } finally {
      play.mockRestore();
      pause.mockRestore();
    }
  });
});

describe("ExampleClipCard holdMotion", () => {
  const card = () => screen.getByRole("region", { name: "Example job" });

  it("stops moving on while held, and does not change the visitor's own pause or play", () => {
    vi.useFakeTimers();
    try {
      const { rerender } = render(<ExampleClipCard clips={HOME_CLIPS} showAnswers={false} holdMotion />);
      act(() => { vi.advanceTimersByTime(60000); });
      expect(within(card()).getByText("1 of 6")).toBeVisible();
      expect(screen.getByRole("button", { name: "Pause examples" })).toBeInTheDocument();
      // Stepping by hand still works while held.
      fireEvent.click(within(card()).getByRole("button", { name: "Next example" }));
      expect(within(card()).getByText("2 of 6")).toBeVisible();
      // The visitor pauses during the hold: when the hold ends the card stays paused.
      fireEvent.click(screen.getByRole("button", { name: "Pause examples" }));
      rerender(<ExampleClipCard clips={HOME_CLIPS} showAnswers={false} holdMotion={false} />);
      act(() => { vi.advanceTimersByTime(60000); });
      expect(within(card()).getByText("2 of 6")).toBeVisible();
      expect(screen.getByRole("button", { name: "Play examples" })).toBeInTheDocument();
      // Played again, it moves on after the clip's own length.
      fireEvent.click(screen.getByRole("button", { name: "Play examples" }));
      act(() => { vi.advanceTimersByTime(EXAMPLE_CLIP_SHOWN_SECONDS * 1000); });
      expect(within(card()).getByText("3 of 6")).toBeVisible();
    } finally {
      vi.useRealTimers();
    }
  });

  it("under reduced motion stays paused after a hold ends", () => {
    vi.useFakeTimers();
    const matchMedia = vi.spyOn(window, "matchMedia").mockImplementation(query => ({
      matches: query === "(prefers-reduced-motion: reduce)",
      media: query,
    }) as MediaQueryList);
    try {
      const { rerender } = render(<ExampleClipCard clips={HOME_CLIPS} showAnswers={false} holdMotion />);
      rerender(<ExampleClipCard clips={HOME_CLIPS} showAnswers={false} holdMotion={false} />);
      act(() => { vi.advanceTimersByTime(60000); });
      expect(within(card()).getByText("1 of 6")).toBeVisible();
      expect(screen.getByRole("button", { name: "Play examples" })).toBeInTheDocument();
    } finally {
      matchMedia.mockRestore();
      vi.useRealTimers();
    }
  });
});

const adLink = "/?utm_source=ig&utm_medium=paid_social&utm_campaign=120252725030740564&utm_content=";
it.each([
  ["120252725030760564", "Stack cases", "Take cases", "Stack cases on a pallet", "crushed cases"],
  ["120252725164200564", "Pack orders", "Pick the items", "Pack orders into cartons", "leaking bottles"],
  ["120252737493370564", "Fold towels", "Fold clean towels", "Fold towels and linens", "tangled"],
  ["120252737435520564&fs_example=pick", "Pick items", "Pick boxed items", "Pick items from shelves", "Labels look alike"],
  ["6789123456&utm_term=120252725030750564&fs_example=sort", "Feed parcels", "Feed boxes", "Feed parcels onto a sorter", "Flat mailers"],
  ["6789123456&utm_term=120252725030750564&fs_example=totes", "Move totes", "Take totes", "Move totes onto a conveyor", "arrive sideways"],
])("matches the first prompt, starter and video to %s without autofilling a task", (ad, title, prompt, name, detail) => {
  const original = window.location.href;
  try {
    history.replaceState({}, "", adLink + ad);
    const view = render(<Home />);
    const summary = view.container.querySelector("#home-summary");
    expect(summary).toHaveTextContent(/^See if a robot could .+ Free\. No email needed\.$/);
    if (title === "Feed parcels") expect(summary).toHaveTextContent("feed parcels onto your sorter");
    if (title === "Move totes") expect(summary).toHaveTextContent("move totes onto your conveyor");
    if (title === "Pack orders") expect(summary).toHaveTextContent("busiest packing shift");
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Could a robot handle this task?");
    expect(screen.getByRole("button", { name: "Check my job" })).toBeVisible();
    expect(screen.queryByRole("link", { name: "I deploy robots" })).toBeNull();
    expect(screen.getByRole("list", { name: "Example description" })).toHaveTextContent(detail);
    const field = screen.getByRole("textbox", { name: "What do you do by hand, how often, and what gets in the way?" });
    expect(field).toHaveValue("");
    expect(field.getAttribute("placeholder")).toContain(prompt);
    const starters = within(screen.getByRole("group", { name: JOB_EXAMPLES_TITLE })).getAllByRole("button");
    expect(starters).toHaveLength(6);
    expect(starters[0]).toHaveTextContent(title);
    const card = within(screen.getByRole("region", { name: "Example job" }));
    expect(card.getByRole("heading", { name })).toBeVisible();
    expect(screen.getByText("Hear when there’s a match")).toBeVisible();
    const slug = { "Feed parcels": "sort-parcels", "Move totes": "move-totes", "Pick items": "pick-shelves", "Stack cases": "palletize", "Pack orders": "pack-orders", "Fold towels": "fold-towels" }[title];
    const video = view.container.querySelector(".clip-media video:not([aria-hidden])");
    expect(video).toHaveAttribute("poster", `/example-clip-posters/${slug}.webp`);
    expect(video).not.toHaveAttribute("loop");
    if (title === "Pack orders") {
      expect(screen.getByRole("list", { name: "Example description" })).toHaveTextContent("bottles, tubes, jars and small boxes");
    }
    if (title === "Pick items") {
      expect(card.queryByRole("list", { name: "Example estimate" })).toBeNull();
      expect(card.getByText("What to test at your site")).toBeVisible();
      expect(card.getAllByRole("listitem")).toHaveLength(3);
      fireEvent.click(card.getByRole("button", { name: "Next example" }));
      expect(card.getByRole("heading", { name: "Pack orders into cartons" })).toBeVisible();
      fireEvent.click(card.getByRole("button", { name: "Previous example" }));
      expect(video).not.toHaveAttribute("aria-hidden");
    }
    fireEvent.click(starters[0]);
    expect((field as HTMLTextAreaElement).value.startsWith(prompt)).toBe(true);
    view.unmount();
  } finally { act(() => history.replaceState({}, "", original)); }
});

it("follows a new landing without overwriting the visitor’s words", () => {
  const original = window.location.href;
  try {
    history.replaceState({}, "", adLink + "120252725164200564");
    const view = render(<Home />);
    const field = screen.getByRole("textbox");
    fireEvent.change(field, { target: { value: "Our own job" } });
    act(() => history.pushState({}, "", adLink + "6789123456&fs_example=pick"));
    expect(screen.getByRole("heading", { name: "Pick items from shelves" })).toBeVisible();
    expect(field).toHaveValue("Our own job");
    fireEvent.change(field, { target: { value: "" } });
    fireEvent.keyDown(field, { key: "Tab" });
    expect((field as HTMLTextAreaElement).value).toContain("Pick boxed items");
    view.unmount();
  } finally { act(() => history.replaceState({}, "", original)); }
});
