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
  afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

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

  // CI on 6c284cb (job 145325518884): the test above once read focus on the page's body. The answer took focus in an
  // effect React runs after the commit that drew it and took the button away: in the same task when the commit was quick,
  // in a later one when it was slow (a busy machine), and for that moment focus was on the body (a frame in a browser).
  // Here every commit is slow (React's scheduler reads 10 ms gone at each look), and focus is read as the answer is drawn.
  it("has focus on the answer when the answer is drawn, not a moment later, however slow the commit", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 202 })));
    let clock = performance.now();
    vi.spyOn(performance, "now").mockImplementation(() => (clock += 10));
    render(<YourJobsLink token="tok" />);
    const region = screen.getByRole("status");
    const focusWhenDrawn: Array<Element | null> = [];
    const observer = new MutationObserver(() => { if (region.textContent) focusWhenDrawn.push(document.activeElement); });
    observer.observe(region, { childList: true, characterData: true, subtree: true });
    const button = screen.getByRole("button", { name: /Your jobs/ });
    button.focus();
    fireEvent.click(button);
    await waitFor(() => expect(focusWhenDrawn.length).toBeGreaterThan(0));
    observer.disconnect();
    expect(focusWhenDrawn[0]).toBe(region);
  });
});
