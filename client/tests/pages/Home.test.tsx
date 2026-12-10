import { fireEvent, render, screen, within } from "@testing-library/react";
import { act } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import Home from "@/pages/Home";
import { siteResponseTag } from "@/lib/companyResponses";
import { EXAMPLE_CLIPS_HEAD_NOTE, EXAMPLE_CLIP_LOOP_SECONDS, HOME_CLIPS } from "@/lib/exampleClips";
import { HOME_SUB_LINE, HOW_COMPANY_STEPS, HOW_STEPS } from "@/lib/publicCopy";
import { JOB_EXAMPLES, JOB_EXAMPLES_TITLE } from "@/lib/jobExamples";
import { exampleFromLink, jobFromLink } from "@/lib/jobLink";
import { JOB_DESCRIPTION_MAX_LENGTH } from "@/lib/jobDescriptionLimit";

describe("Site-led homepage", () => {
  // The 2026-12-06 redesign: one sentence for who it is for, "Post a job" and "I deploy robots", the money line and
  // the United States line under them. "AI robots" names the companies that answer (owner's focus, 2026-12-06).
  it("says the outcome and offers the site's button and the company's way in", () => {
    const { container } = render(<Home />);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Post a job for robots.");
    expect(container).toHaveTextContent(HOME_SUB_LINE);
    const posts = screen.getAllByRole("link", { name: "Post a job" });
    expect(posts).toHaveLength(2);
    for (const post of posts) expect(post).toHaveAttribute("href", "/post");
    const deploys = screen.getAllByRole("link", { name: "I deploy robots" });
    expect(deploys).toHaveLength(2);
    for (const deploy of deploys) expect(deploy).toHaveAttribute("href", "/jobs");
    expect(screen.getByText("Free for sites and for deployment companies. No account needed to post.")).toBeInTheDocument();
    // Owner, 2026-12-02: a site outside the United States learns it by the button, before it starts.
    const region = screen.getByText("For now, jobs are shown to deployment companies only from sites in the United States.");
    expect(region.closest(".pp-hero")).toBe(posts[0].closest(".pp-hero"));
    expect(container.textContent).not.toMatch(/pick-up-and-put-down|safety check/i);
    // No price, no invented test result, no model or product names.
    expect(container.textContent).not.toMatch(/\$\s?\d|beta|did best|AI software|how sure|confidence|%|pilot|vendor|integrator|\bOEM\b/i);
    expect((container.textContent ?? "").replace(/companies (?:that deploy|deploying) AI robots/gi, "")).not.toMatch(/AI robot/i);
  });

  it("offers six example jobs, each opening the posting form with its words in the box", () => {
    render(<Home />);
    const tiles = within(screen.getByRole("list", { name: JOB_EXAMPLES_TITLE })).getAllByRole("link");
    expect(tiles.map(tile => tile.querySelector(".pp-tile-title")?.textContent)).toEqual(JOB_EXAMPLES.map(example => example.title));
    tiles.forEach((tile, index) => {
      const href = new URL(tile.getAttribute("href")!, "https://tryblueprint.io");
      expect(href.pathname).toBe("/post");
      expect(jobFromLink(href.search)).toBe(JOB_EXAMPLES[index].starter);
      expect(new URLSearchParams(href.search).get("job")).toBe(JOB_EXAMPLES[index].starter);
      // The starter is the job's one sentence, with no label and no bracket; the example's key rides along for its hints.
      expect(JOB_EXAMPLES[index].starter).not.toMatch(/[\[\]\n:]/);
      expect(exampleFromLink(href.search)).toBe(JOB_EXAMPLES[index].key);
      expect(JOB_EXAMPLES[index].starter.length).toBeLessThan(JOB_DESCRIPTION_MAX_LENGTH);
    });
  });

  // The site's three steps only (2026-12-09): a deployment company's three are on Find jobs, beside its application.
  it("shows the site's three steps, each with its title, fact and line, and the video aside", () => {
    const { container } = render(<Home />);
    expect(document.getElementById("how-it-works")).not.toBeNull();
    const items = within(screen.getByRole("list", { name: "How it works for sites" })).getAllByRole("listitem");
    expect(items).toHaveLength(3);
    HOW_STEPS.forEach((step, index) => {
      expect(items[index]).toHaveTextContent(`0${index + 1}`);
      expect(items[index]).toHaveTextContent(step.title);
      expect(items[index]).toHaveTextContent(step.fact);
      expect(items[index]).toHaveTextContent(step.line);
    });
    expect(document.getElementById("how-it-works")).toHaveTextContent("Add a video any time.");
    expect(screen.queryByRole("list", { name: "How it works for deployment companies" })).toBeNull();
    for (const step of HOW_COMPANY_STEPS) expect(container).not.toHaveTextContent(step.line);
  });

  it("shows the three cards on privacy, approval and cost", () => {
    render(<Home />);
    const cards = within(screen.getByRole("list", { name: "What you can count on" })).getAllByRole("listitem");
    expect(cards.map(card => within(card).getByRole("heading", { level: 3 }).textContent))
      .toEqual(["Your identity stays private", "Every company is approved", "Free for both sides"]);
  });

  // The card (owner, 2026-12-10: the clips in the hero card, six here and six on /jobs): a small job page once companies
  // answer, with a computer-made clip as its picture. It says "Example job" in words, its answers use only the real
  // labels a site sees, and it shows no count of views or responses (owner, 2026-12-01; 2026-12-09).
  const card = () => screen.getByRole("region", { name: "Example job" });
  const next = () => fireEvent.click(within(card()).getByRole("button", { name: "Next example" }));
  const shownPanel = (c: HTMLElement) => [...c.querySelectorAll<HTMLElement>(".bare-example-panel")].find(panel => !panel.hidden)!;

  it("shows the six clips of the example tiles in order, each marked as an example, with the tag a site sees for each answer", () => {
    const { container } = render(<Home />);
    expect(within(card()).getByText("Example job")).toBeVisible();
    expect(within(card()).getByText("Computer-made, not a real site")).toBeVisible();
    expect(EXAMPLE_CLIPS_HEAD_NOTE).toBe("Computer-made, not a real site");
    expect(HOME_CLIPS.map(c => c.slug)).toEqual(["pack-orders", "fold-towels", "palletize", "portion-food", "move-totes", "sort-parcels"]);
    const panels = [...container.querySelectorAll<HTMLElement>(".bare-example-panel")];
    expect(panels.map(panel => panel.querySelector("h2")?.textContent)).toEqual(HOME_CLIPS.map(c => c.title));
    expect(HOME_CLIPS.map(c => c.title)).toEqual(["Pack orders into cartons", "Fold towels and linens", "Stack cases on a pallet",
      "Portion food into meal trays", "Move totes onto a conveyor", "Feed parcels onto a sorter"]);
    expect(HOME_CLIPS.map(c => c.answers.map(a => siteResponseTag(a, a.sentOffer)))).toEqual([
      ["Sent its offer", "Applied", "Need more details"], ["Sent its offer", "Applied"], ["Confirmed your request", "Applied", "Need more details"],
      [], ["Applied", "Need more details"], ["Sent its offer", "Need more details"]]);
    expect(within(card()).queryByText(/Computer-made examples, not real sites/)).toBeNull();
    expect(within(card()).getByText("1 of 6")).toBeVisible();
    HOME_CLIPS.forEach((clip, index) => {
      const panel = shownPanel(card());
      expect(panels.indexOf(panel)).toBe(index);
      expect(within(panel).getByRole("heading", { level: 2 })).toHaveTextContent(clip.title);
      expect(panel).toHaveTextContent(clip.line);
      expect(panel).not.toHaveTextContent(/views|\d responses?/i);
      expect(panel).not.toHaveTextContent(/did best|AI robot|AI software|how sure|confidence|held|%|\$|tries|Tested it|pilot/i);
      const answers = within(panel).queryAllByRole("listitem");
      expect(answers.length).toBeLessThanOrEqual(3);
      answers.forEach((answer, i) => {
        const alias = `Company ${"ABC"[i]}`;
        expect(within(answer).getByText(alias)).toBeVisible();
        expect(answer.textContent?.slice(alias.length)).toBe(siteResponseTag(clip.answers[i], clip.answers[i].sentOffer));
      });
      if (!clip.answers.length) expect(panel).toHaveTextContent("No responses yet.");
      next();
    });
    expect(within(card()).getByText("1 of 6")).toBeVisible();
  });

  it("keeps the first example's answers: Company A Sent its offer, B Applied, C Need more details", () => {
    render(<Home />);
    expect(shownPanel(card())).toHaveTextContent(/Pack orders into cartons.*Company A.*Sent its offer.*Company B.*Applied.*Company C.*Need more details/);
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

  it("starts buffering the next clip only once the active one can play through, and gives each video its sources once", () => {
    inView();
    const { container } = render(<Home />);
    const all = videos(container);
    expect(sourcesOf(all[1])).toEqual([]);
    fireEvent.canPlayThrough(all[0]);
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

  it("moves on after each clip's own length, and holds while a keyboard user is inside the card", () => {
    vi.useFakeTimers();
    try {
      render(<Home />);
      act(() => { vi.advanceTimersByTime(EXAMPLE_CLIP_LOOP_SECONDS * 1000); });
      expect(within(card()).getByText("2 of 6")).toBeVisible();
      act(() => within(card()).getByRole("button", { name: "Next example" }).focus());
      act(() => { vi.advanceTimersByTime(60000); });
      expect(within(card()).getByText("2 of 6")).toBeVisible();
      act(() => within(card()).getByRole("button", { name: "Next example" }).blur());
      act(() => { vi.advanceTimersByTime(EXAMPLE_CLIP_LOOP_SECONDS * 1000); });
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
});
