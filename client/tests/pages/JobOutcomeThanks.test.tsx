import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
// The test setup renders no Helmet; here its tags are drawn into the page so the tab title can be read.
vi.mock("@/lib/helmet", () => ({
  Helmet: ({ children }: { children?: ReactNode }) => <div data-testid="helmet">{children}</div>,
  HelmetProvider: ({ children }: { children?: ReactNode }) => children,
}));
import JobOutcomeThanks from "@/pages/JobOutcomeThanks";

// Walk, 2026-12-02 (F2): both sides land here from every follow-up email. The page drew its one sentence in the dark
// theme's text colour on the light page (1.14:1), kept the home page's tab title, and had no way onward.
describe("the page after a follow-up answer", () => {
  afterEach(() => { cleanup(); window.history.replaceState(null, "", "/"); });

  it("shows the answer inside the site's frame, with its own tab title, kept out of search", () => {
    window.history.replaceState(null, "", "/job-outcome/thanks?answer=site_visit");
    render(<JobOutcomeThanks />);
    const main = screen.getByRole("main");
    expect(main).toContainElement(screen.getByRole("heading", { level: 1, name: "Thanks. We've recorded: Site visit booked or done." }));
    expect(screen.getAllByRole("main")).toHaveLength(1);
    // A way onward: the frame's link home and its navigation.
    expect(screen.getByRole("link", { name: "Blueprint home" })).toHaveAttribute("href", "/");
    expect(screen.getByRole("navigation", { name: "Main navigation" })).toBeVisible();
    const head = screen.getByTestId("helmet");
    expect(head.querySelector("title")).toHaveTextContent("Thanks | Blueprint");
    expect(head.querySelector('meta[name="robots"]')).toHaveAttribute("content", "noindex,nofollow");
  });

  it("names no job, no name and no company", () => {
    window.history.replaceState(null, "", "/job-outcome/thanks?answer=not_going_ahead&reason=timing");
    render(<JobOutcomeThanks />);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Thanks. We've recorded: Not going ahead (Timing).");
    expect(screen.getByRole("main")).not.toHaveTextContent(/job\b|company|site/i);
  });
});
