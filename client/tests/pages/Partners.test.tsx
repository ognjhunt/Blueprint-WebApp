import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import Partners from "@/pages/Partners";
import { EXAMPLE_CLIPS_NOTE, JOBS_CLIPS } from "@/lib/exampleClips";

describe("the page for deployment companies", () => {
  afterEach(() => { cleanup(); window.history.replaceState(null, "", "/"); });
  it("explains the offer and gives new and approved companies their own next step", () => {
    render(<Partners />);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Find jobs for the robots you deploy.");
    // Owner, 2026-12-01: what to do, and what the packet is for; how a meeting is made is said once, by the sample job.
    expect(screen.getByText(/^Review real jobs and apply to the ones you can do\. Know from the job packet whether a site visit is worth it; the visit confirms\.$/)).toBeVisible();
    expect(document.body.textContent).not.toMatch(/Once approved, you can also publish/);
    expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute("href", "/sign-in?next=%2Fcontact%2Frobot-team");
    expect(screen.getByRole("form", { name: "Deployment company application" })).toBeVisible();
    expect(document.body.textContent).not.toMatch(/\btest (?:it|on|in)\b|to test\b|can test\b/i);
  });

  // Owner, 2026-11-20: the Find jobs page shows sample jobs, laid out as a live job, so a company sees what it gets.
  // Owner, 2026-12-07: six recent real ones from the companies' own pages and official videos, to click through.
  it("shows six sample jobs as tabs, the first selected, each said to be not a live job and dated", () => {
    render(<Partners />);
    const sample = screen.getByRole("region", { name: "Sample jobs" });
    expect(sample).toHaveAttribute("id", "sample-job");
    const tabs = within(sample).getAllByRole("tab");
    expect(tabs.map(tab => tab.textContent)).toEqual(["Pack orders", "Portion meals", "Sequence parts", "Palletize cases", "Move totes", "Feed the sorter"]);
    expect(tabs[0]).toHaveAttribute("aria-selected", "true");
    for (const tab of tabs.slice(1)) expect(tab).toHaveAttribute("aria-selected", "false");
    expect(tabs[0]).toHaveAttribute("aria-controls", "sample-job-panel");
    expect(within(sample).getAllByRole("tabpanel")).toHaveLength(1);
    expect(within(sample).getByText("1 of 6")).toBeVisible();
    expect(within(sample).getByRole("heading", { name: "Pack orders on the morning shift" })).toBeVisible();
    expect(within(sample).getByText("Not a live job. Written from a video Ultra Robotics published in August 2026 of its robot at a warehouse in Pennsylvania. Ultra is not connected with Blueprint.")).toBeVisible();
    expect(within(sample).getByText("Pennsylvania")).toBeVisible();
    const story = within(sample).getByRole("link", { name: /^Watch it on YouTube/ });
    expect(story).toHaveAttribute("href", "https://www.youtube.com/watch?v=9BQX2Pwf7XE");
    expect(within(sample).getByText(/^Source: Ultra Robotics, "Fast packing, unique workflows \| OP1", August 2026/)).toBeVisible();
    expect(within(sample).getByRole("button", { name: /^Play video: Fast packing/ })).toBeVisible();
    // A live job's simulation is named, never imitated: no viewer, download or result on the sample. No first look.
    expect(within(sample).queryByRole("link", { name: /Download|View the simulation/ })).toBeNull();
    expect(sample).not.toHaveTextContent(/Tested it|first look|in a minute|busiest/);
    expect(screen.getByRole("link", { name: "See sample jobs" })).toHaveAttribute("href", "#sample-job");
  });

  it("every sample's meta line says it is not a live job and gives a month and year", () => {
    render(<Partners />);
    const sample = document.getElementById("sample-job")!;
    for (const tab of within(sample).getAllByRole("tab")) {
      fireEvent.click(tab);
      const meta = sample.querySelector(".opportunity-meta")!.textContent!;
      expect(meta).toMatch(/^Not a live job\. Written from /);
      expect(meta).toMatch(/(January|February|March|April|May|June|July|August|September|October|November|December) 2026/);
      expect(meta).toMatch(/connected with Blueprint\.$/);
    }
  });

  it("clicking a tab or Next shows that sample and hides the others; Previous goes back", () => {
    render(<Partners />);
    const sample = document.getElementById("sample-job")!;
    fireEvent.click(within(sample).getByRole("tab", { name: "Portion meals" }));
    expect(within(sample).getByRole("tab", { name: "Portion meals" })).toHaveAttribute("aria-selected", "true");
    expect(within(sample).getByRole("heading", { name: "Portion ingredients for medically tailored meals" })).toBeVisible();
    expect(within(sample).queryByText("Pack orders on the morning shift")).toBeNull();
    expect(within(sample).getByText("2 of 6")).toBeVisible();
    fireEvent.click(within(sample).getByRole("button", { name: "Next" }));
    expect(within(sample).getByText("3 of 6")).toBeVisible();
    expect(within(sample).getByRole("heading", { name: "Sequence parts for the assembly line" })).toBeVisible();
    expect(within(sample).queryByText("Portion ingredients for medically tailored meals")).toBeNull();
    for (let i = 0; i < 3; i += 1) fireEvent.click(within(sample).getByRole("button", { name: "Next" }));
    expect(within(sample).getByText("6 of 6")).toBeVisible();
    expect(within(sample).getByRole("button", { name: "Next" })).toBeDisabled();
    fireEvent.click(within(sample).getByRole("button", { name: "Previous" }));
    expect(within(sample).getByText("5 of 6")).toBeVisible();
  });

  it("moves between tabs with the arrow keys", () => {
    render(<Partners />);
    const sample = document.getElementById("sample-job")!;
    const tabs = within(sample).getAllByRole("tab");
    tabs[0]!.focus();
    fireEvent.keyDown(tabs[0]!, { key: "ArrowRight" });
    expect(tabs[1]).toHaveFocus();
    expect(tabs[1]).toHaveAttribute("aria-selected", "true");
    fireEvent.keyDown(tabs[1]!, { key: "ArrowLeft" });
    fireEvent.keyDown(tabs[0]!, { key: "ArrowLeft" });
    expect(tabs[5]).toHaveFocus();
    expect(tabs[5]).toHaveAttribute("aria-selected", "true");
    expect(within(sample).getByRole("tabpanel")).toHaveAccessibleName("Feed the sorter");
  });

  it("links each sample to its source, opens it in a new tab, and loads no frame until play", () => {
    render(<Partners />);
    const sample = document.getElementById("sample-job")!;
    const expected = [
      [/^Watch it on YouTube/, "https://www.youtube.com/watch?v=9BQX2Pwf7XE"],
      [/^Read it on Chef Robotics' site/, "https://chefrobotics.ai/case-studies/project-open-hand"],
      [/^Watch it on Figure AI's site/, "https://figure.ai/news/f-03-at-bmw"],
      [/^Watch it on Tutor Intelligence's site/, "https://tutorintelligence.com/palletizing"],
      [/^Watch it on Humanoid's site/, "https://thehumanoid.ai/siemens-and-humanoid-bring-physical-ai-to-the-factory-floor-deploying-humanoids-in-industrial-operations-with-nvidia/"],
      [/^Watch it on YouTube/, "https://www.youtube.com/watch?v=DVXPjs64Ucw"],
    ] as const;
    const credits: string[] = [];
    const tabs = within(sample).getAllByRole("tab");
    for (const [i, [name, href]] of expected.entries()) {
      fireEvent.click(tabs[i]!);
      const link = within(sample).getByRole("link", { name });
      expect(link).toHaveAttribute("href", href);
      expect(link).toHaveAttribute("target", "_blank");
      expect(link).toHaveAttribute("rel", "noopener noreferrer");
      expect(sample.querySelector("video, iframe")).toBeNull();
      expect(within(sample).getByRole("button", { name: /^Play video: / })).toBeVisible();
      // The site's name is only in the source line; the job's words and the meta line carry none.
      const jobText = [within(sample).getByRole("region", { name: "The job" }).textContent, sample.querySelector(".opportunity-meta")!.textContent].join(" ");
      credits.push(within(sample).getByText(/^Source: /).textContent!);
      expect(jobText).not.toMatch(/Productiv|Project Open Hand|BMW|Siemens|China Post|Cassie|Digit|Taku|HMND|OP1|Figure 0?3|F\.03/);
    }
    expect(credits[0]).toMatch(/customer is not named/);
    expect(credits[1]).toMatch(/Project Open Hand/);
    expect(credits[2]).toMatch(/BMW/);
    expect(credits[3]).toMatch(/Productiv/);
    expect(credits[4]).toMatch(/Siemens/);
    expect(credits[5]).toMatch(/China Post/);
  });

  it("gives each sample its official YouTube video, ahead of the job's words, with the place shown", () => {
    render(<Partners />);
    const sample = document.getElementById("sample-job")!;
    const expected = [
      ["9BQX2Pwf7XE", "Pennsylvania"],
      ["36YDoSRzEBo", "San Francisco, California"],
      ["tv90GFM9RAo", "Spartanburg, South Carolina"],
      ["xoQNAxOvy5Q", "Dallas, Texas"],
      ["3FIXjy2GWTg", "Erlangen, Germany"],
      ["DVXPjs64Ucw", "Guangdong, China"],
    ] as const;
    const channels = ["Ultra Robotics", "Chef Robotics", "Figure", "Tutor Intelligence", "Humanoid", "ROBOTERA"];
    for (const [i, tab] of within(sample).getAllByRole("tab").entries()) {
      fireEvent.click(tab);
      const [id, place] = expected[i]!;
      const thumb = sample.querySelector<HTMLImageElement>(".sample-visual img")!;
      // YouTube's own image of the video: oEmbed's thumbnail, or for Figure (a title card) its still of the robot at work.
      expect(thumb.getAttribute("src")).toBe(`https://i.ytimg.com/vi/${id}/${id === "tv90GFM9RAo" ? "maxres2" : "hqdefault"}.jpg`);
      expect(within(sample).getByText(`Video: ${channels[i]} on YouTube.`)).toBeVisible();
      expect(within(sample).getByText(place)).toBeVisible();
      const meta = sample.querySelector(".opportunity-meta")!;
      const job = within(sample).getByRole("region", { name: "The job" });
      expect(meta.compareDocumentPosition(thumb) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(thumb.compareDocumentPosition(job) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(sample.querySelector("iframe")).toBeNull();
    }
  });

  it("keeps the right column the same on every sample", () => {
    render(<Partners />);
    const sample = document.getElementById("sample-job")!;
    for (const tab of within(sample).getAllByRole("tab")) {
      fireEvent.click(tab);
      expect(within(sample).getByRole("link", { name: "Apply to see jobs" })).toHaveAttribute("href", "#partner-application");
      expect(within(sample).getByRole("heading", { name: "A live job can also include" })).toBeVisible();
      expect(within(sample).getByRole("heading", { name: "How you answer" })).toBeVisible();
      expect(within(sample).getByText("Choose Apply, Not a fit or Need more details.", { exact: true })).toBeVisible();
      expect(within(sample).getByText("The site sees your company's name and website when you answer. You see no site name, address or contact details until the site accepts you. Then we email you both each other's details.")).toBeVisible();
    }
  });

  it("shows the application beside the steps, above the sample job, and /jobs#sample-job opens on the sample", () => {
    const scroll = vi.fn();
    Element.prototype.scrollIntoView = scroll;
    window.history.replaceState(null, "", "/jobs#sample-job");
    render(<Partners />);
    const sample = document.getElementById("sample-job")!;
    const application = screen.getByRole("form", { name: "Deployment company application" });
    expect(sample.compareDocumentPosition(application) & Node.DOCUMENT_POSITION_PRECEDING).toBeTruthy();
    expect(document.getElementById("how-it-works")!.contains(application)).toBe(true);
    expect(scroll).toHaveBeenCalledTimes(1);
    expect(scroll.mock.contexts[0]).toBe(sample);
  });

  // Owner, 2026-11-30 (friction audit C-4): the page leads with what a company does next, "Apply to see jobs" (to the
  // form) and "Already approved? Sign in", before the live jobs and the sample job.
  it("leads with Apply to see jobs and Already approved? Sign in, before the live jobs and the sample job", () => {
    render(<Partners />);
    const intro = screen.getByRole("heading", { level: 1 }).parentElement!;
    const apply = within(intro).getByRole("link", { name: "Apply to see jobs" });
    expect(apply).toHaveAttribute("href", "#partner-application");
    // The page's filled button (2026-12-06 redesign: one button style for the public pages).
    expect(apply).toHaveClass("pp-button");
    const signIn = within(intro).getByRole("link", { name: "Sign in" });
    expect(signIn.closest("p")).toHaveTextContent(/^Already approved\? Sign in$/);
    const sample = document.getElementById("sample-job")!;
    for (const press of [apply, signIn]) expect(press.compareDocumentPosition(sample) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(apply.compareDocumentPosition(signIn) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(document.getElementById("partner-application")).toContainElement(screen.getByRole("form", { name: "Deployment company application" }));
  });

  // Owner, 2026-12-10: the other six computer-made clips, in a section of their own after the sample jobs, never inside
  // them (the samples are real deployments with the companies' own videos). No company answers: the reader is a company.
  it("has its own Example jobs section after the sample jobs, with six clips and no company answers", () => {
    const { container } = render(<Partners />);
    const section = document.getElementById("example-jobs")!;
    expect(section).toHaveTextContent("Example jobs");
    expect(within(section).getByRole("heading", { level: 2, name: "What a job can look like once a company puts a robot to work on it." })).toBeVisible();
    const sample = document.getElementById("sample-job")!;
    expect(sample.contains(section)).toBe(false);
    expect(sample.compareDocumentPosition(section) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(JOBS_CLIPS.map(c => c.slug)).toEqual(["pharmacy", "grocery-restock", "hospital-carts", "cafe-cups", "datacentre-cables", "greenhouse-tomatoes"]);
    const card = within(section).getByRole("region", { name: "Example job" });
    expect(within(card).getByText("Example job")).toBeVisible();
    expect(within(card).getByText(EXAMPLE_CLIPS_NOTE)).toBeVisible();
    const panels = [...card.querySelectorAll<HTMLElement>(".bare-example-panel")];
    expect(panels.map(panel => panel.querySelector("h2")?.textContent)).toEqual(JOBS_CLIPS.map(c => c.title));
    expect(within(card).getByText("1 of 6")).toBeVisible();
    expect(card.querySelector("video")).toHaveAttribute("poster", "/example-clip-posters/pharmacy.jpg");
    expect(card.querySelector(".bare-example-answers")).toBeNull();
    expect(card).not.toHaveTextContent(/Company [ABC]|No responses yet|Applied|Not a fit|Need more details/);
    expect(container.querySelectorAll("video").length).toBeGreaterThanOrEqual(1);
    expect(section).not.toHaveTextContent(/pilot|\$\s?\d/i);
  });

  // The greenhouse clip is 10.5 seconds, so the card moves on after the clip's own length rather than a fixed 11.
  it("moves on from the 10.5-second greenhouse clip after 10.5 seconds", () => {
    vi.useFakeTimers();
    try {
      render(<Partners />);
      const card = within(document.getElementById("example-jobs")!).getByRole("region", { name: "Example job" });
      for (let i = 0; i < 5; i += 1) fireEvent.click(within(card).getByRole("button", { name: "Next example" }));
      expect(within(card).getByText("6 of 6")).toBeVisible();
      act(() => { vi.advanceTimersByTime(10400); });
      expect(within(card).getByText("6 of 6")).toBeVisible();
      act(() => { vi.advanceTimersByTime(200); });
      expect(within(card).getByText("1 of 6")).toBeVisible();
    } finally {
      vi.useRealTimers();
    }
  });
});
