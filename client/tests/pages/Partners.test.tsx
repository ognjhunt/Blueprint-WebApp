import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import Partners from "@/pages/Partners";
import { resetFindJobsPostersNearForTests } from "@/components/site/ExampleClips";
import { JOBS_CLIPS } from "@/lib/exampleClips";
import { EXAMPLE_CLIPS_HEAD_NOTE } from "@/lib/exampleClips";
import { EXAMPLE_TAG, PARTNERS_BENEFITS, SAMPLE_JOB, SAMPLE_JOBS } from "@/lib/publicCopy";

describe("the page for deployment companies", () => {
  afterEach(() => { cleanup(); vi.unstubAllGlobals(); resetFindJobsPostersNearForTests(); window.history.replaceState(null, "", "/"); });
  it("explains the offer and gives new and approved companies their own next step", () => {
    render(<Partners />);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Find work your robots can do.");
    // Site audit, 2026-12-17: the lead says what a company gets, and the small print under the buttons what it costs and asks.
    const lead = document.querySelector(".fj-lead")!;
    expect(lead.textContent).toBe("See what businesses need before you make a site visit. Choose which new jobs you hear about, show your past "
      + "deployments and publish an offer whenever you're ready.");
    // The second sentence has its own element so a phone can hide it (owner, 2026-12-10); the lead's words are the same.
    expect(lead.querySelector(".fj-lead-more")!.textContent!.trim()).toBe("Choose which new jobs you hear about, show your past deployments and publish an offer whenever you're ready.");
    expect(screen.getByText("Free. We verify that your company deploys robots. Publishing an offer is optional.")).toBeVisible();
    expect(document.body.textContent).not.toMatch(/Once approved, you can also publish/);
    expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute("href", "/sign-in?next=%2Fcontact%2Frobot-team");
    expect(screen.getByRole("form", { name: "Deployment company access request" })).toBeVisible();
    expect(document.body.textContent).not.toMatch(/\btest (?:it|on|in)\b|to test\b|can test\b/i);
  });

  // Site audit, 2026-12-17: what an approved company gets, right after the open jobs and before the request form, so a
  // company that sees no job that fits still sees why joining is worth it.
  it("says what an approved company gets, after the open jobs and before the request form", async () => {
    vi.stubGlobal("fetch", vi.fn(async (url: string) => String(url).startsWith("/jobs.json")
      ? new Response(JSON.stringify(jobsBody([oneJob])), { status: 200 }) : new Response("{}", { status: 404 })));
    render(<Partners />);
    await screen.findByRole("link", { name: "Move a capsule into a container" });
    const benefits = screen.getByRole("region", { name: "What you get once approved" });
    expect(within(benefits).getAllByRole("listitem").map(item => item.textContent)).toEqual(PARTNERS_BENEFITS.map(item => `${item.title} ${item.line}`));
    expect(document.getElementById("open-jobs")!.compareDocumentPosition(benefits) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(benefits.compareDocumentPosition(document.getElementById("partner-application")!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(benefits).not.toHaveTextContent(/pilot|\$\s?\d|guarantee/i);
  });

  // Owner, 2026-12-16 ("Add all four"): from a listing's claim link, the form starts with the listing's name and website from
  // our own list, and the sign-in link keeps the key so the form after a sign-in is prefilled too.
  it("from a listing's claim link: the form prefilled from our list and the key kept through the sign-in", async () => {
    window.history.replaceState(null, "", "/jobs?claim=tutor-intelligence#partner-application");
    render(<Partners />);
    await waitFor(() => expect(screen.getByLabelText("Company")).toHaveValue("Tutor Intelligence"));
    expect(screen.getByLabelText("Company website")).toHaveValue("tutorintelligence.com");
    expect(screen.getByRole("link", { name: "Sign in" }))
      .toHaveAttribute("href", `/sign-in?next=${encodeURIComponent("/contact/robot-team?claim=tutor-intelligence")}`);
  });

  // Owner, 2026-12-10: six computer-made clips with made-up details replaced the five real sample jobs. Bench's look
  // (2026-12-11): the tabs across the top, then the player: "Example job" and "Computer-made, not a real site" over the
  // clip with its controls, and the job beside it; what a live job adds follows the section. `id="sample-job"` stays for
  // links already sent. The first-yes design (2026-12-14, 8): a seventh example leads, with a full packet.
  const TABS = ["Order packing", "Pharmacy pickups", "Night restock", "Supply carts", "Café drinks", "Patch cords", "Tomato harvest"];

  it("shows seven example jobs as tabs, the first selected, said to be made up and computer-made, not a real site", () => {
    render(<Partners />);
    const sample = screen.getByRole("region", { name: "Example jobs" });
    expect(sample).toHaveAttribute("id", "sample-job");
    expect(within(sample).getByText(SAMPLE_JOB.lead)).toBeVisible();
    expect(SAMPLE_JOB.lead).toMatch(/made up/);
    expect(within(sample).getByText(EXAMPLE_TAG)).toBeVisible();
    expect(within(sample).getByText(EXAMPLE_CLIPS_HEAD_NOTE)).toBeVisible();
    const tabs = within(sample).getAllByRole("tab");
    expect(tabs.map(tab => tab.textContent)).toEqual(TABS);
    expect(tabs[0]).toHaveAttribute("aria-selected", "true");
    expect(within(sample).getAllByRole("tabpanel")).toHaveLength(1);
    expect(within(sample).getByText("1 of 7")).toBeVisible();
    expect(within(sample).getByRole("heading", { name: "Pack orders into cartons" })).toBeVisible();
    expect(screen.getByRole("link", { name: "See example jobs" })).toHaveAttribute("href", "#sample-job");
    expect(screen.queryByRole("link", { name: "See sample jobs" })).toBeNull();
    expect(document.body.textContent).not.toMatch(/Sample jobs|real deployments|YouTube|Ultra Robotics|Chef Robotics|The story|Source:/);
    expect(sample).not.toHaveTextContent(/pilot|\$\s?\d|Tested it|first look/i);
    // No company answers: the reader is a company.
    expect(sample.querySelector(".bare-example-answers")).toBeNull();
    expect(sample).not.toHaveTextContent(/Company [ABC]|No responses yet/);
  });

  it("gives each example its job, what counts as done and facts, in the site's words, with its own clip", () => {
    // Every clip is near the screen (the browser's observer is stood in for): each is given its sources.
    vi.stubGlobal("IntersectionObserver", class {
      constructor(private readonly callback: (entries: Array<{ isIntersecting: boolean }>) => void) {}
      observe() { this.callback([{ isIntersecting: true }]); }
      disconnect() {}
    });
    render(<Partners />);
    const sample = document.getElementById("sample-job")!;
    expect(SAMPLE_JOBS.map(entry => entry.tab)).toEqual(TABS);
    expect(SAMPLE_JOBS.map(entry => entry.slug)).toEqual(JOBS_CLIPS.map(clip => clip.slug));
    for (const [i, tab] of within(sample).getAllByRole("tab").entries()) {
      fireEvent.click(tab);
      const entry = SAMPLE_JOBS[i]!;
      const clip = JOBS_CLIPS[i]!;
      expect(entry.title).toBe(clip.title);
      expect(within(sample).getByRole("heading", { name: entry.title })).toBeVisible();
      const panel = within(sample).getByRole("tabpanel");
      expect(within(sample).getByText(EXAMPLE_CLIPS_HEAD_NOTE)).toBeVisible();
      const job = within(panel).getByRole("region", { name: "The job" });
      expect(job).toHaveTextContent(entry.sentence);
      expect(job).toHaveTextContent(entry.done);
      for (const fact of entry.facts) expect(within(job).getByText(fact)).toBeVisible();
      // The clip: only this tab's video exists; it is muted, looping, has its poster and says it is a computer-made example.
      const videos = sample.querySelectorAll("video");
      expect(videos).toHaveLength(1);
      expect(videos[0]).toHaveAttribute("poster", `/example-clip-posters/${entry.slug}.webp`);
      // Lazy: within 300 px it is given its sources once, the AV1 copy first and the H.264 copy after it, and no `src` of its own.
      expect(videos[0]).not.toHaveAttribute("src");
      expect([...videos[0]!.querySelectorAll("source")].map(source => [source.getAttribute("src"), source.getAttribute("type")])).toEqual([
        [`/example-clips/${entry.slug}.av1.mp4`, 'video/mp4; codecs="av01.0.04M.08"'],
        [`/example-clips/${entry.slug}.mp4`, "video/mp4"],
      ]);
      expect(videos[0]).not.toHaveAttribute("autoplay");
      expect(videos[0]!.muted).toBe(true);
      expect(videos[0]!.loop).toBe(true);
      expect(videos[0]).toHaveAttribute("aria-label", `Example job: ${entry.title}. A computer-made example, not a real site.`);
      expect(sample.querySelector("iframe")).toBeNull();
      // No story, link out or credit: these jobs have no source.
      expect(within(sample).queryByRole("region", { name: "The story" })).toBeNull();
      expect(within(job).queryByRole("link")).toBeNull();
      // The job comes after its title and setting line; the clip is beside it (above it on a phone), in its own column.
      const legend = panel.querySelector(".fj-legend")!;
      expect(legend.compareDocumentPosition(job) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(panel.querySelector(".fj-clip")).toContainElement(videos[0]!);
    }
  });

  // On a phone the clip is nearly three screens down: its poster waits until the clip is within 1000 px of the screen (its
  // sources until 300 px), so the page does not download it alongside the scripts that show the open jobs.
  it("gives the example clips their posters only once a clip has been near the screen", () => {
    const observers: Array<{ rootMargin?: string; callback: (entries: Array<{ isIntersecting: boolean }>) => void }> = [];
    vi.stubGlobal("IntersectionObserver", class {
      constructor(callback: (entries: Array<{ isIntersecting: boolean }>) => void, options?: IntersectionObserverInit) {
        observers.push({ rootMargin: options?.rootMargin, callback });
      }
      observe() {}
      disconnect() {}
    });
    render(<Partners />);
    const sample = document.getElementById("sample-job")!;
    const posterOf = (i: number) => `/example-clip-posters/${SAMPLE_JOBS[i]!.slug}.webp`;
    const wide = () => observers.filter(observer => observer.rootMargin === "1000px");
    expect(wide()).toHaveLength(1);
    expect(sample.querySelector("video")).not.toHaveAttribute("poster");
    // Before any clip has been near, another tab's clip has no poster either.
    fireEvent.click(within(sample).getByRole("tab", { name: TABS[1] }));
    expect(sample.querySelector("video")).not.toHaveAttribute("poster");
    expect(wide()).toHaveLength(2);
    act(() => wide()[1]!.callback([{ isIntersecting: true }]));
    const video = sample.querySelector("video")!;
    expect(video).toHaveAttribute("poster", posterOf(1));
    expect(video.querySelector("source")).toBeNull();
    // Scrolled away again, it keeps its poster.
    act(() => wide()[1]!.callback([{ isIntersecting: false }]));
    expect(video).toHaveAttribute("poster", posterOf(1));
    // Once one has been near, each clip shown after it has its poster from its first render: the stand-in observer never
    // answers the new clip's, so nothing but that first render can give it one, and the panel is never shown empty.
    for (const i of [2, 0]) {
      fireEvent.click(within(sample).getByRole("tab", { name: TABS[i] }));
      const next = sample.querySelector("video")!;
      expect(next).not.toBe(video);
      expect(next).toHaveAttribute("poster", posterOf(i));
    }
    expect(wide()).toHaveLength(4);
  });

  // The first-yes design (2026-12-14, 8): the example that leads is a full packet in the labels an approved company reads,
  // what counts as done, what a visit needs to confirm, and the three answers, shown but pressing nothing.
  it("leads with a made-up packing job: a full packet, what counts as done, what a visit confirms, and the three answers, inert", () => {
    render(<Partners />);
    const sample = document.getElementById("sample-job")!;
    expect(within(sample).getByText(SAMPLE_JOB.lead).compareDocumentPosition(within(sample).getAllByRole("tab")[0]!)
      & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const panel = within(sample).getByRole("tabpanel");
    expect(within(panel).getByRole("heading", { name: "Pack orders into cartons" })).toBeVisible();
    const job = within(panel).getByRole("region", { name: "The job" });
    expect(job).toHaveTextContent(/fulfilment centre in Texas/i);
    expect(job).toHaveTextContent(/personal care/i);
    expect(within(job).getByRole("heading", { name: "The site's answers" })).toBeVisible();
    const packet = job.querySelector("dl")!;
    const rows = [...packet.querySelectorAll("div")].map(row => [row.querySelector("dt")!.textContent, row.querySelector("dd")!.textContent]);
    expect(rows).toEqual([
      ["Times an hour", "180 orders"],
      ["Hours a week", "40–80"],
      ["People on the job", "2"],
      ["Weight", "Up to 3 lb"],
      ["Items per order", "1–4"],
      ["When", "Within three months"],
      ["Approval", "Yes, approved"],
      ["Video", "On file"],
      ["Where else", "Other locations we operate"],
      ["How many others", "4"],
    ]);
    expect(within(job).getByRole("heading", { name: "What counts as done" })).toBeVisible();
    expect(job).toHaveTextContent("Every order has the right items, is sealed, and has the right shipping label on it.");
    expect(within(job).getByRole("heading", { name: "What a visit needs to confirm" })).toBeVisible();
    expect(job).toHaveTextContent("Whether the conveyor, label printer and packing station that are there now can be used as they are.");
    const answers = within(job).getByRole("list", { name: "The answers you can give" });
    expect([...answers.querySelectorAll("li")].map(item => item.textContent)).toEqual(["Apply", "Need more details", "Not a fit"]);
    // Shown, not pressed: no link, button, field or form anywhere in the example.
    expect(within(panel).queryByRole("link")).toBeNull();
    expect(panel.querySelector("button, input, form, a")).toBeNull();
    expect(panel).not.toHaveTextContent(/pilot|\$\s?\d|Tested it|\bAI robot/i);
  });

  // Owner, 2026-12-15: only the first had the site's answers, what a visit confirms and the three answers, and the other
  // six showed empty space under them. Every example shows all of them now, inert like the first.
  it("gives every example the site's answers, what a visit needs to confirm and the three answers, inert", () => {
    render(<Partners />);
    const sample = document.getElementById("sample-job")!;
    for (const [i, tab] of within(sample).getAllByRole("tab").entries()) {
      fireEvent.click(tab);
      const entry = SAMPLE_JOBS[i]!;
      const panel = within(sample).getByRole("tabpanel");
      const job = within(panel).getByRole("region", { name: "The job" });
      expect(within(job).getByRole("heading", { name: "The site's answers" })).toBeVisible();
      const rows = [...job.querySelectorAll("dl > div")].map(row => [row.querySelector("dt")!.textContent, row.querySelector("dd")!.textContent]);
      expect(rows).toEqual(entry.packet.map(row => [row.label, row.value]));
      expect(rows.length).toBeGreaterThanOrEqual(8);
      expect(within(job).getByRole("heading", { name: "What a visit needs to confirm" })).toBeVisible();
      expect(job).toHaveTextContent(entry.visitConfirms);
      const answers = within(job).getByRole("list", { name: "The answers you can give" });
      expect([...answers.querySelectorAll("li")].map(item => item.textContent)).toEqual(["Apply", "Need more details", "Not a fit"]);
      expect(panel.querySelector("button, input, form, a")).toBeNull();
      expect(panel).not.toHaveTextContent(/pilot|\$\s?\d|Tested it|\bAI robot/i);
    }
  });

  it("clicking a tab or Next shows that example and hides the others; Previous goes back", () => {
    render(<Partners />);
    const sample = document.getElementById("sample-job")!;
    fireEvent.click(within(sample).getByRole("tab", { name: "Night restock" }));
    expect(within(sample).getByRole("tab", { name: "Night restock" })).toHaveAttribute("aria-selected", "true");
    expect(within(sample).getByRole("heading", { name: "Restock the dairy shelves overnight" })).toBeVisible();
    expect(within(sample).queryByRole("heading", { name: "Pick a medicine box for a pickup order" })).toBeNull();
    expect(within(sample).getByText("3 of 7")).toBeVisible();
    fireEvent.click(within(sample).getByRole("button", { name: "Next example" }));
    expect(within(sample).getByText("4 of 7")).toBeVisible();
    expect(within(sample).getByRole("heading", { name: "Move a supply cart into its bay" })).toBeVisible();
    for (let i = 0; i < 3; i += 1) fireEvent.click(within(sample).getByRole("button", { name: "Next example" }));
    expect(within(sample).getByText("7 of 7")).toBeVisible();
    expect(within(sample).getByRole("button", { name: "Next example" })).toBeDisabled();
    fireEvent.click(within(sample).getByRole("button", { name: "Previous example" }));
    expect(within(sample).getByText("6 of 7")).toBeVisible();
    expect(within(sample).getByRole("heading", { name: "Move a fibre patch cord to another port" })).toBeVisible();
  });

  it("moves between tabs with the arrow, Home and End keys", () => {
    render(<Partners />);
    const sample = document.getElementById("sample-job")!;
    const first = within(sample).getByRole("tab", { name: "Order packing" });
    fireEvent.keyDown(first, { key: "ArrowRight" });
    expect(within(sample).getByRole("tab", { name: "Pharmacy pickups" })).toHaveFocus();
    fireEvent.keyDown(within(sample).getByRole("tab", { name: "Pharmacy pickups" }), { key: "End" });
    expect(within(sample).getByRole("tab", { name: "Tomato harvest" })).toHaveFocus();
    fireEvent.keyDown(within(sample).getByRole("tab", { name: "Tomato harvest" }), { key: "ArrowRight" });
    expect(within(sample).getByRole("tab", { name: "Order packing" })).toHaveFocus();
  });

  // Bench (2026-12-11): what a live job adds and how a company answers, once, after the example jobs (not beside each one).
  it("says once, after the examples, what else a live job shows and how a company answers", () => {
    render(<Partners />);
    const sample = document.getElementById("sample-job")!;
    const more = screen.getByRole("region", { name: "On a live job" });
    expect(sample.compareDocumentPosition(more) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(within(more).getByRole("heading", { name: SAMPLE_JOB.liveAlsoTitle })).toBeVisible();
    expect(within(more).getByText(SAMPLE_JOB.liveAlso)).toBeVisible();
    expect(within(more).getByRole("heading", { name: "How you answer" })).toBeVisible();
    expect(within(more).getByText("Choose Apply, Not a fit or Need more details. The site sees your company's name. You get its contact details when you both agree to meet. "
      + "Agreeing to meet shares contact details both ways and commits neither side to hire or deploy.")).toBeVisible();
    expect(within(more).getByRole("link", { name: "Request access" })).toHaveAttribute("href", "#partner-application");
    expect(more).not.toHaveTextContent(/pilot|\$\s?\d/i);
  });

  // Owner, 2026-12-10 ("can we loop through these as well?"): the examples move on after each clip's length, then wrap.
  describe("the examples moving on by themselves", () => {
    const ms = (clip: { seconds?: number }) => (clip.seconds ?? 11) * 1000;
    const run = (body: (sample: HTMLElement) => void, setup?: () => void) => {
      vi.useFakeTimers();
      try {
        setup?.();
        render(<Partners />);
        body(document.getElementById("sample-job")!);
      } finally {
        vi.useRealTimers();
      }
    };
    const wait = (time: number) => act(() => { vi.advanceTimersByTime(time); });
    const counter = (sample: HTMLElement) => within(sample).getByText(/^\d of 7$/).textContent;
    const announced = (sample: HTMLElement) => sample.querySelector('[aria-live="polite"]')!.textContent;

    it("moves to the next example after the clip's seconds and wraps from the seventh to the first", () => run(sample => {
      expect(counter(sample)).toBe("1 of 7");
      wait(ms(JOBS_CLIPS[0]!) - 1);
      expect(counter(sample)).toBe("1 of 7");
      wait(1);
      expect(counter(sample)).toBe("2 of 7");
      expect(within(sample).getByRole("tab", { name: "Pharmacy pickups" })).toHaveAttribute("aria-selected", "true");
      expect(within(sample).getByRole("heading", { name: "Pick a medicine box for a pickup order" })).toBeVisible();
      for (const clip of JOBS_CLIPS.slice(1, 6)) wait(ms(clip));
      expect(counter(sample)).toBe("7 of 7");
      // The greenhouse clip is 10.5 seconds, the others 11.
      wait(10499);
      expect(counter(sample)).toBe("7 of 7");
      wait(1);
      expect(counter(sample)).toBe("1 of 7");
      expect(within(sample).getByRole("tab", { name: "Order packing" })).toHaveAttribute("aria-selected", "true");
      expect(sample.querySelectorAll("video")).toHaveLength(1);
    }));

    it("makes no sound for a screen reader when it moves on by itself, and announces the visitor's own moves", () => run(sample => {
      expect(announced(sample)).toBe("");
      wait(ms(JOBS_CLIPS[0]!));
      expect(counter(sample)).toBe("2 of 7");
      expect(announced(sample)).toBe("");
      expect(within(sample).getByText("2 of 7")).toHaveAttribute("aria-live", "off");
      fireEvent.click(within(sample).getByRole("button", { name: "Next example" }));
      expect(announced(sample)).toBe("Showing example 3 of 7");
    }));

    it.each([
      ["a tab click", (sample: HTMLElement) => fireEvent.click(within(sample).getByRole("tab", { name: "Supply carts" })), "4 of 7"],
      ["Next", (sample: HTMLElement) => fireEvent.click(within(sample).getByRole("button", { name: "Next example" })), "2 of 7"],
      ["Previous", (sample: HTMLElement) => { fireEvent.click(within(sample).getByRole("button", { name: "Next example" })); fireEvent.click(within(sample).getByRole("button", { name: "Previous example" })); }, "1 of 7"],
      ["an arrow key", (sample: HTMLElement) => fireEvent.keyDown(within(sample).getByRole("tab", { name: "Order packing" }), { key: "ArrowRight" }), "2 of 7"],
      ["End", (sample: HTMLElement) => fireEvent.keyDown(within(sample).getByRole("tab", { name: "Order packing" }), { key: "End" }), "7 of 7"],
    ])("stops for good after %s", (_name, choose, shown) => run(sample => {
      choose(sample);
      expect(counter(sample)).toBe(shown);
      act(() => (document.activeElement as HTMLElement | null)?.blur());
      wait(10 * 60 * 1000);
      expect(counter(sample)).toBe(shown);
    }));

    it("is not stopped by a key that is not a tab key", () => run(sample => {
      fireEvent.keyDown(within(sample).getByRole("tab", { name: "Order packing" }), { key: "a" });
      wait(ms(JOBS_CLIPS[0]!));
      expect(counter(sample)).toBe("2 of 7");
    }));

    it("does not move on while the clip is paused, and moves on again after Play", () => run(sample => {
      fireEvent.click(within(sample).getByRole("button", { name: "Pause examples" }));
      act(() => (document.activeElement as HTMLElement | null)?.blur());
      wait(60000);
      expect(counter(sample)).toBe("1 of 7");
      fireEvent.click(within(sample).getByRole("button", { name: "Play examples" }));
      act(() => (document.activeElement as HTMLElement | null)?.blur());
      wait(ms(JOBS_CLIPS[0]!));
      expect(counter(sample)).toBe("2 of 7");
      // The pause carries over to the next example's clip.
      fireEvent.click(within(sample).getByRole("button", { name: "Pause examples" }));
      wait(60000);
      expect(counter(sample)).toBe("2 of 7");
    }));

    it("keeps moving on with the pointer over the section", () => run(sample => {
      fireEvent.pointerEnter(sample);
      fireEvent.mouseOver(sample);
      fireEvent.pointerMove(sample);
      wait(ms(JOBS_CLIPS[0]!));
      expect(counter(sample)).toBe("2 of 7");
      wait(ms(JOBS_CLIPS[1]!));
      expect(counter(sample)).toBe("3 of 7");
    }));

    it("holds while focus is inside the section, and resumes when it leaves", () => run(sample => {
      const link = within(sample).getByRole("tab", { name: "Order packing" });
      act(() => link.focus());
      wait(60000);
      expect(counter(sample)).toBe("1 of 7");
      act(() => link.blur());
      wait(ms(JOBS_CLIPS[0]!));
      expect(counter(sample)).toBe("2 of 7");
    }));

    it("does not move on while the browser tab is hidden or the section is off screen", () => {
      let state: DocumentVisibilityState = "visible";
      const visibility = vi.spyOn(document, "visibilityState", "get").mockImplementation(() => state);
      let notify: (entries: { isIntersecting: boolean }[]) => void = () => undefined;
      vi.stubGlobal("IntersectionObserver", class { constructor(callback: typeof notify) { notify = callback; } observe() {} disconnect() {} });
      try {
        run(sample => {
          act(() => { state = "hidden"; document.dispatchEvent(new Event("visibilitychange")); });
          wait(60000);
          expect(counter(sample)).toBe("1 of 7");
          act(() => { state = "visible"; document.dispatchEvent(new Event("visibilitychange")); });
          act(() => notify([{ isIntersecting: false }]));
          wait(60000);
          expect(counter(sample)).toBe("1 of 7");
          act(() => notify([{ isIntersecting: true }]));
          wait(ms(JOBS_CLIPS[0]!));
          expect(counter(sample)).toBe("2 of 7");
        });
      } finally {
        visibility.mockRestore();
      }
    });

    it("does not move on under reduced motion", () => {
      const matchMedia = vi.spyOn(window, "matchMedia").mockImplementation(query => ({ matches: query === "(prefers-reduced-motion: reduce)", media: query }) as MediaQueryList);
      try {
        run(sample => {
          wait(10 * 60 * 1000);
          expect(counter(sample)).toBe("1 of 7");
          // Play shows the clip, but the examples still stay where they are.
          fireEvent.click(within(sample).getByRole("button", { name: "Play examples" }));
          act(() => (document.activeElement as HTMLElement | null)?.blur());
          wait(10 * 60 * 1000);
          expect(counter(sample)).toBe("1 of 7");
        });
      } finally {
        matchMedia.mockRestore();
      }
    });

    it("keeps every example's text in the page so the section never changes height, with only the selected one shown and its clip loaded", () => run(sample => {
      const panels = sample.querySelectorAll('[role="tabpanel"]');
      expect(panels).toHaveLength(7);
      expect(sample.querySelectorAll("[role=tabpanel]:not([hidden])")).toHaveLength(1);
      expect(sample.querySelectorAll("video")).toHaveLength(1);
      expect(within(sample).getAllByRole("tabpanel")).toHaveLength(1);
    }));
  });

  it("starts the clip paused on its poster under reduced motion, and the pause button toggles it", () => {
    const matchMedia = vi.spyOn(window, "matchMedia").mockImplementation(query => ({ matches: query === "(prefers-reduced-motion: reduce)", media: query }) as MediaQueryList);
    try {
      render(<Partners />);
      const sample = document.getElementById("sample-job")!;
      expect(sample.querySelector("video")!.autoplay).toBe(false);
      fireEvent.click(within(sample).getByRole("button", { name: "Play examples" }));
      expect(within(sample).getByRole("button", { name: "Pause examples" })).toBeVisible();
    } finally {
      matchMedia.mockRestore();
    }
  });

  it("shows the application beside the steps, above the example jobs, and /jobs#sample-job opens on them", () => {
    const scroll = vi.fn();
    Element.prototype.scrollIntoView = scroll;
    window.history.replaceState(null, "", "/jobs#sample-job");
    render(<Partners />);
    const sample = document.getElementById("sample-job")!;
    const application = screen.getByRole("form", { name: "Deployment company access request" });
    expect(sample.compareDocumentPosition(application) & Node.DOCUMENT_POSITION_PRECEDING).toBeTruthy();
    expect(document.getElementById("how-it-works")!.contains(application)).toBe(true);
    expect(scroll).toHaveBeenCalledTimes(1);
    expect(scroll.mock.contexts[0]).toBe(sample);
  });

  // Owner, 2026-11-30 (friction audit C-4): the page leads with what a company does next, "Request access" (to the
  // form; it was "Get access to jobs" until the site audit, 2026-12-17) and "Already approved? Sign in", before the live
  // jobs and the example jobs.
  it("leads with Request access and Already approved? Sign in, before the live jobs and the example jobs", () => {
    render(<Partners />);
    const intro = screen.getByRole("heading", { level: 1 }).parentElement!;
    const apply = within(intro).getByRole("link", { name: "Request access" });
    expect(apply).toHaveAttribute("href", "#partner-application");
    // The page's filled button (2026-12-06 redesign: one button style for the public pages).
    expect(apply).toHaveClass("pp-button");
    const signIn = within(intro).getByRole("link", { name: "Sign in" });
    expect(signIn.closest("p")).toHaveTextContent(/^Already approved\? Sign in$/);
    const sample = document.getElementById("sample-job")!;
    for (const press of [apply, signIn]) expect(press.compareDocumentPosition(sample) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(apply.compareDocumentPosition(signIn) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(document.getElementById("partner-application")).toContainElement(screen.getByRole("form", { name: "Deployment company access request" }));
  });

  // Owner, 2026-12-10: one list. No Live jobs box in the hero, no Open now counts; the list is directly under the hero.
  const jobsBody = (jobs: unknown[], more = 0) => ({ total: jobs.length, page: 1, pages: 1, jobs, moreForApprovedCompanies: more, filters: { robots: [], states: [] } });
  const oneJob = { slug: `j-${"1".repeat(32)}`, title: "Move a capsule into a container", kind: "Move materials", kindKey: "pick_and_place", robot: "Any kind of robot",
    robotKinds: [], state: "Maryland", stateCode: "MD", summary: "Move a capsule.", facts: [], postedOn: "2026-12-09", postedAgo: "Posted 1 day ago" };

  it("shows one list of open jobs directly under a one-column hero: no Live jobs box, no Open now counts, one Request access in the hero", async () => {
    vi.stubGlobal("fetch", vi.fn(async (url: string) => String(url).startsWith("/jobs.json")
      ? new Response(JSON.stringify(jobsBody([oneJob], 2)), { status: 200 }) : new Response("{}", { status: 404 })));
    render(<Partners />);
    const jobs = await screen.findByRole("link", { name: "Move a capsule into a container" });
    expect(screen.getByText("1 open job, plus 2 more shown only to approved companies")).toBeVisible();
    const hero = screen.getByRole("heading", { level: 1 }).closest("section")!;
    expect(hero.querySelector(".pp-hero-grid")).toBeNull();
    expect(within(hero).getAllByRole("link", { name: "Request access" })).toHaveLength(1);
    expect(jobs.compareDocumentPosition(document.getElementById("how-it-works")!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(hero.compareDocumentPosition(document.getElementById("open-jobs")!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(document.getElementById("open-jobs")!.previousElementSibling).toBe(hero);
    expect(document.body.textContent).not.toMatch(/Live jobs|Open now|Elsewhere in the US|No open jobs right now/);
    expect(screen.queryByRole("status")).toBeNull();
  });

  // Bench (2026-12-11): the list sits right under the intro, titled "Open jobs" with its count; no link jumps down to it.
  it("titles the list Open jobs with its count once it shows a card, and links down to it from nowhere", async () => {
    const serve = (body: unknown) => vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(body), { status: 200 })));
    serve(jobsBody([oneJob], 2));
    render(<Partners />);
    await screen.findByRole("link", { name: "Move a capsule into a container" });
    expect(within(document.getElementById("open-jobs")!).getByRole("heading", { level: 2 })).toHaveTextContent(/^Open jobs 1$/);
    expect(screen.queryByRole("link", { name: /open jobs? ↓/ })).toBeNull();
    cleanup();
    // Jobs shown only to approved companies: a count line, but no card to land on.
    serve({ ...jobsBody([], 2), total: 0 });
    render(<Partners />);
    await screen.findByText("2 open jobs, shown only to approved companies");
    expect(screen.queryByRole("link", { name: /open jobs? ↓/ })).toBeNull();
    cleanup();
    serve(jobsBody([]));
    render(<Partners />);
    await screen.findByText("No open jobs right now. New jobs appear here when a site posts one.");
    expect(screen.queryByRole("link", { name: /open jobs? ↓/ })).toBeNull();
  });

  it("says near the sample job that no job is open, once the list was read and holds none", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(jobsBody([])), { status: 200 })));
    render(<Partners />);
    expect(await screen.findByText("No open jobs right now. New jobs appear here when a site posts one.")).toBeVisible();
    expect(document.getElementById("open-jobs")).toBeNull();
  });

  it("says nothing about empty while the list is unread or cannot be read", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 503 })));
    render(<Partners />);
    await waitFor(() => expect(fetch).toHaveBeenCalled());
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(screen.queryByText(/No open jobs right now/)).toBeNull();
  });
});
