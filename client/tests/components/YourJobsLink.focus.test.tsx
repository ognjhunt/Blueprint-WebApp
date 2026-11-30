import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { YourJobsLink } from "@/components/site/YourJobsLink";
import { YOUR_JOBS_SENT } from "@/lib/siteJobs";

/**
 * "Your jobs ›" is replaced by its answer when pressed (stress test lane H, 2026-11-29): the button the keyboard was on
 * went away and focus fell to the page's body, and the answer arrived in a status region created with it (not reliably
 * read out). The region is now on the page from the start, and the answer takes focus.
 */
describe("Your jobs ›: the answer keeps the keyboard's place", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("keeps one status region and moves focus to the answer", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 202 })));
    render(<YourJobsLink token="tok" />);
    const region = screen.getByRole("status");
    expect(region).toBeEmptyDOMElement();
    const button = screen.getByRole("button", { name: /Your jobs/ });
    button.focus();
    fireEvent.click(button);
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent(YOUR_JOBS_SENT));
    expect(screen.getByRole("status")).toBe(region);
    expect(document.activeElement).toBe(region);
  });
});
