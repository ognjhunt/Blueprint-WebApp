import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import Partners from "@/pages/Partners";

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
  // Owner, 2026-12-07: five real ones from the companies' own pages, linked as sources, to click through.
  it("shows five sample jobs as tabs, the first selected, each said to be not a live job", () => {
    render(<Partners />);
    const sample = screen.getByRole("region", { name: "Sample jobs" });
    expect(sample).toHaveAttribute("id", "sample-job");
    const tabs = within(sample).getAllByRole("tab");
    expect(tabs.map(tab => tab.textContent)).toEqual(["Palletize cases", "Portion curries", "Move totes", "Load parts", "Fold towels"]);
    expect(tabs[0]).toHaveAttribute("aria-selected", "true");
    for (const tab of tabs.slice(1)) expect(tab).toHaveAttribute("aria-selected", "false");
    expect(tabs[0]).toHaveAttribute("aria-controls", "sample-job-panel");
    expect(within(sample).getAllByRole("tabpanel")).toHaveLength(1);
    expect(within(sample).getByText("1 of 5")).toBeVisible();
    expect(within(sample).getByRole("heading", { name: "Palletize cases at the end of a line" })).toBeVisible();
    expect(within(sample).getByText("Not a live job. Written from a customer story Tutor Intelligence published about its robot at a packaging and fulfillment site in Dallas, Texas. Neither company is connected with Blueprint.")).toBeVisible();
    expect(within(sample).getByText("Dallas, Texas")).toBeVisible();
    const story = within(sample).getByRole("link", { name: /^Watch it on Tutor Intelligence's site/ });
    expect(story).toHaveAttribute("href", "https://tutorintelligence.com/palletizing");
    expect(within(sample).getByText(/^Source: Tutor Intelligence, its palletizing page and Productiv case study/)).toBeVisible();
    // The official video leads, right after the meta line, and loads nothing from YouTube but its thumbnail until pressed.
    expect(within(sample).getByRole("button", { name: /^Play video: Productive From Day One/ })).toBeVisible();
    expect(within(sample).getByText("Video: Tutor Intelligence on YouTube.")).toBeVisible();
    // A live job's simulation is named, never imitated: no viewer, download or result on the sample. No first look.
    expect(within(sample).queryByRole("link", { name: /Download|View the simulation/ })).toBeNull();
    expect(sample).not.toHaveTextContent(/Tested it|first look|in a minute|busiest/);
    expect(screen.getByRole("link", { name: "See sample jobs" })).toHaveAttribute("href", "#sample-job");
  });

  it("clicking a tab or Next shows that sample and hides the others; Previous goes back", () => {
    render(<Partners />);
    const sample = document.getElementById("sample-job")!;
    fireEvent.click(within(sample).getByRole("tab", { name: "Portion curries" }));
    expect(within(sample).getByRole("tab", { name: "Portion curries" })).toHaveAttribute("aria-selected", "true");
    expect(within(sample).getByRole("heading", { name: "Portion curries into two-compartment trays" })).toBeVisible();
    expect(within(sample).queryByText("Palletize cases at the end of a line")).toBeNull();
    expect(within(sample).getByText("2 of 5")).toBeVisible();
    fireEvent.click(within(sample).getByRole("button", { name: "Next" }));
    expect(within(sample).getByText("3 of 5")).toBeVisible();
    expect(within(sample).getByRole("heading", { name: "Move totes in a warehouse" })).toBeVisible();
    expect(within(sample).queryByText("Portion curries into two-compartment trays")).toBeNull();
    fireEvent.click(within(sample).getByRole("button", { name: "Next" }));
    expect(within(sample).getByText("4 of 5")).toBeVisible();
    fireEvent.click(within(sample).getByRole("button", { name: "Next" }));
    expect(within(sample).getByText("5 of 5")).toBeVisible();
    expect(within(sample).getByRole("button", { name: "Next" })).toBeDisabled();
    fireEvent.click(within(sample).getByRole("button", { name: "Previous" }));
    expect(within(sample).getByText("4 of 5")).toBeVisible();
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
    expect(tabs[4]).toHaveFocus();
    expect(tabs[4]).toHaveAttribute("aria-selected", "true");
    expect(within(sample).getByRole("tabpanel")).toHaveAccessibleName("Fold towels");
  });

  it("links each sample to its company's own page, opens it in a new tab, and hosts no video of theirs and loads no frame until play", () => {
    render(<Partners />);
    const sample = document.getElementById("sample-job")!;
    const expected = [
      [/^Watch it on Tutor Intelligence's site/, "https://tutorintelligence.com/palletizing"],
      [/^Watch it on Chef Robotics' site/, "https://www.chefrobotics.ai/case-studies/cafe-spice"],
      [/^Watch it on Agility Robotics' site/, "https://www.agilityrobotics.com/content/digit-moves-over-100k-totes"],
      [/^Watch it on Figure AI's site/, "https://www.figure.ai/news/production-at-bmw"],
      [/^Watch it on Dyna Robotics' site/, "https://www.dyna.co/news/monster-laundry"],
    ] as const;
    const names: string[] = [];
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
      const credit = within(sample).getByText(/^Source: /);
      const jobText = [within(sample).getByRole("region", { name: "The job" }).textContent, sample.querySelector(".opportunity-meta")!.textContent].join(" ");
      names.push(credit.textContent!);
      expect(jobText).not.toMatch(/Monster|Productiv|Cafe Spice|GXO|BMW|Cassie|Sophy|Digit|Taku|Figure 0?2|F\.02|Spice/);
    }
    expect(names).toHaveLength(5);
    expect(names[0]).toMatch(/Productiv/);
    expect(names[1]).toMatch(/Cafe Spice/);
    expect(names[2]).toMatch(/GXO/);
    expect(names[3]).toMatch(/BMW/);
    expect(names[4]).toMatch(/Monster Laundry/);
  });

  it("gives each sample its official YouTube video, honestly captioned, ahead of the job's words", () => {
    render(<Partners />);
    const sample = document.getElementById("sample-job")!;
    const expected = [
      ["xoQNAxOvy5Q", "Video: Tutor Intelligence on YouTube."],
      ["7Cvdbz61JNM", "Video: Chef Robotics on YouTube."],
      ["AJpTpUqjgrY", "Video: Agility on YouTube. It is from Digit's first day at GXO, in 2024."],
      ["WoXCHr1IaTM", "Video: Figure on YouTube."],
      ["pU_jC2SwaSA", "Video: Dyna Robotics, Inc. on YouTube. It shows Dyna's robots at work, not this laundromat, whose own timelapse is on Dyna's page."],
    ] as const;
    for (const [i, tab] of within(sample).getAllByRole("tab").entries()) {
      fireEvent.click(tab);
      const [id, caption] = expected[i]!;
      const thumb = sample.querySelector<HTMLImageElement>(".sample-visual img")!;
      expect(thumb.getAttribute("src")).toBe(`https://i.ytimg.com/vi/${id}/hqdefault.jpg`);
      expect(within(sample).getByText(caption)).toBeVisible();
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

  it("shows the sample job before the application, and /jobs#sample-job opens on the sample", () => {
    const scroll = vi.fn();
    Element.prototype.scrollIntoView = scroll;
    window.history.replaceState(null, "", "/jobs#sample-job");
    render(<Partners />);
    const sample = document.getElementById("sample-job")!;
    const application = screen.getByRole("form", { name: "Deployment company application" });
    expect(sample.compareDocumentPosition(application) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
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
});
