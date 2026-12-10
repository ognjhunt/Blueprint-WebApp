import { fireEvent, render, screen, within } from "@testing-library/react";
import { act } from "react";
import { describe, expect, it, vi } from "vitest";
import Home from "@/pages/Home";
import { SITE_RESPONSE_LABELS } from "@/lib/companyResponses";
import { HOME_SUB_LINE, HOW_COMPANY_STEPS, HOW_STEPS } from "@/lib/publicCopy";
import { JOB_EXAMPLES, JOB_EXAMPLES_TITLE } from "@/lib/jobExamples";
import { exampleFromLink, jobFromLink } from "@/lib/jobLink";
import { JOB_DESCRIPTION_MAX_LENGTH } from "@/lib/jobDescriptionLimit";

const SITES = ["Warehouse", "Café", "Lab"];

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

  // The card: a small job page once companies answer. Every example says "Example" in words, its accessible name says
  // it is an example, and its answers use only the real labels a site sees. The job page shows no count of views or
  // responses (owner, 2026-12-01), so the card shows none (2026-12-09).
  it("marks every example as an example and uses only the real answer labels", () => {
    render(<Home />);
    const card = screen.getByRole("region", { name: "Example job" });
    expect(within(card).getByText("Example job")).toBeVisible();
    expect(within(card).getAllByRole("tab").map(tab => tab.textContent)).toEqual(SITES);
    const labels = Object.values(SITE_RESPONSE_LABELS);
    for (const tab of within(card).getAllByRole("tab")) {
      fireEvent.click(tab);
      const panel = within(card).getByRole("tabpanel");
      expect(within(panel).getByRole("heading", { level: 2 })).toBeVisible();
      expect(panel).not.toHaveTextContent(/views|\d responses?/i);
      const answers = within(panel).queryAllByRole("listitem");
      expect(answers.length).toBeLessThanOrEqual(3);
      answers.forEach((answer, i) => {
        const alias = `Company ${"ABC"[i]}`;
        expect(within(answer).getByText(alias)).toBeVisible();
        expect(labels).toContain(answer.textContent?.slice(alias.length));
      });
      expect(panel).not.toHaveTextContent(/did best|AI robot|AI software|how sure|confidence|held|%|\$|tries/i);
    }
    fireEvent.click(within(card).getByRole("tab", { name: "Warehouse" }));
    expect(within(card).getByRole("tabpanel")).toHaveTextContent(
      /Picking small parcels.*Company A.*Applied.*Company B.*Need more details.*Company C.*Not a fit/);
    // No example shows a "Tested it" answer: no company can give one (owner, 2026-11-25).
    for (const tab of within(card).getAllByRole("tab")) {
      fireEvent.click(tab);
      expect(within(card).getByRole("tabpanel")).not.toHaveTextContent(/Tested it/);
    }
    // One example shows the state before any answer.
    fireEvent.click(within(card).getByRole("tab", { name: "Lab" }));
    expect(within(card).getByRole("tabpanel")).toHaveTextContent(/Placing sample tubes.*No responses yet\./);
  });

  // The card keeps one height (2026-12-09): the three panels share one grid cell, the inactive two hidden from sight
  // and from assistive tech, so nothing under the card moves as it rotates.
  it("keeps all three examples' panels in the card, one shown and tied to its tab", () => {
    const { container } = render(<Home />);
    const panels = [...container.querySelectorAll<HTMLElement>('[role="tabpanel"]')];
    expect(panels).toHaveLength(3);
    for (const tab of screen.getAllByRole("tab")) {
      fireEvent.click(tab);
      const shown = panels.filter(panel => !panel.hidden);
      expect(shown).toHaveLength(1);
      expect(shown[0].id).toBe(tab.getAttribute("aria-controls"));
      expect(shown[0]).toHaveAttribute("aria-labelledby", tab.id);
    }
  });

  it.each([
    ["Warehouse", /humanoid robot/i],
    ["Café", /fixed robot arm/i],
    ["Lab", /fixed robot arm/i],
  ])("pairs the %s example with its matching illustration", (site, embodiment) => {
    render(<Home />);
    const tab = screen.getByRole("tab", { name: site });
    fireEvent.click(tab);
    expect(tab).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("tabpanel", { name: site })).toBeVisible();
    expect(screen.getByRole("img", { name: new RegExp(`${site} example`, "i") })).toHaveAccessibleName(embodiment);
  });

  it("keeps a chosen example selected and still while paused", () => {
    vi.useFakeTimers();
    try {
      render(<Home />);
      fireEvent.click(screen.getByRole("button", { name: "Pause examples" }));
      fireEvent.click(screen.getByRole("tab", { name: "Lab" }));
      const art = screen.getByRole("img", { name: /lab example/i });
      const stillFrame = art.innerHTML;
      act(() => { vi.advanceTimersByTime(31000); });
      expect(screen.getByRole("tab", { name: "Lab" })).toHaveAttribute("aria-selected", "true");
      expect(screen.getByRole("button", { name: "Play examples" })).toBeInTheDocument();
      expect(art.innerHTML).toBe(stillFrame);
    } finally {
      vi.useRealTimers();
    }
  });

  it("allows manual selection without motion when reduced motion is preferred", () => {
    vi.useFakeTimers();
    const matchMedia = vi.spyOn(window, "matchMedia").mockImplementation(query => ({
      matches: query === "(prefers-reduced-motion: reduce)",
      media: query,
    }) as MediaQueryList);
    try {
      render(<Home />);
      expect(screen.getByRole("button", { name: "Play examples" })).toBeInTheDocument();
      fireEvent.click(screen.getByRole("tab", { name: "Café" }));
      const art = screen.getByRole("img", { name: /café example/i });
      const stillFrame = art.innerHTML;
      act(() => { vi.advanceTimersByTime(31000); });
      expect(screen.getByRole("tab", { name: "Café" })).toHaveAttribute("aria-selected", "true");
      expect(screen.getByRole("tabpanel")).toHaveTextContent(/clean cups/i);
      expect(art.innerHTML).toBe(stillFrame);
    } finally {
      matchMedia.mockRestore();
      vi.useRealTimers();
    }
  });

  it("supports keyboard navigation across the examples", () => {
    render(<Home />);
    const first = screen.getByRole("tab", { name: "Warehouse" });
    fireEvent.keyDown(first, { key: "ArrowRight" });
    const next = screen.getByRole("tab", { name: "Café" });
    expect(next).toHaveFocus();
    expect(next).toHaveAttribute("aria-selected", "true");
    expect(first).toHaveAttribute("tabindex", "-1");
    fireEvent.keyDown(next, { key: "End" });
    expect(screen.getByRole("tab", { name: "Lab" })).toHaveFocus();
  });

  it("keeps rotating while the pointer rests on the card, and holds while a keyboard user is inside it", () => {
    vi.useFakeTimers();
    try {
      render(<Home />);
      const section = screen.getByRole("tabpanel").closest("section")!;
      fireEvent.mouseEnter(section);
      act(() => { vi.advanceTimersByTime(11000); });
      expect(screen.getByRole("tab", { name: "Café" })).toHaveAttribute("aria-selected", "true");
      act(() => screen.getByRole("tab", { name: "Café" }).focus());
      act(() => { vi.advanceTimersByTime(11000); });
      expect(screen.getByRole("tab", { name: "Café" })).toHaveAttribute("aria-selected", "true");
      act(() => screen.getByRole("tab", { name: "Café" }).blur());
      act(() => { vi.advanceTimersByTime(11000); });
      expect(screen.getByRole("tab", { name: "Lab" })).toHaveAttribute("aria-selected", "true");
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
      expect(screen.getByRole("tab", { name: "Warehouse" })).toHaveAttribute("aria-selected", "true");
      fireEvent.click(screen.getByRole("button", { name: "Play examples" }));
      expect(screen.getByRole("button", { name: "Pause examples" })).toHaveFocus();
      act(() => { vi.advanceTimersByTime(11000); });
      expect(screen.getByRole("tab", { name: "Café" })).toHaveAttribute("aria-selected", "true");
    } finally {
      vi.useRealTimers();
    }
  });
});
