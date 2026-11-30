import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { PostedState, QuickTaps } from "@/components/site/DescribedJob";

vi.mock("@/lib/csrf", () => ({ withCsrfHeader: async (headers: Record<string, string>) => ({ ...headers, "x-csrf-token": "t" }) }));

/**
 * Focus follows the focused steps of a described job (stress test lane H, 2026-11-29): a tap replaced the chips under the
 * keyboard and focus fell to the page's body, so a screen reader heard nothing of the next question; the end of the taps
 * did the same. Each new question, and the end of the taps, now takes focus on its heading.
 */
describe("a described job's focused steps keep the keyboard's place", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("moves focus to each new question's heading after a tap", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ ok: true,
      jobFacts: { weight: "5_15kg", updatedAtIso: "2026-11-29T10:00:00.000Z" } }), { status: 200 })));
    render(<QuickTaps token="tok" taskFamily="Material handling" facts={null} onDone={() => undefined} />);
    // The first question has focus as the step opens (after the start form, nothing else on the page had it).
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("heading", { level: 1 })));
    const first = screen.getByRole("heading", { level: 1 }).textContent;
    const chip = within(screen.getByRole("group")).getAllByRole("button")[0];
    chip.focus();
    fireEvent.click(chip);
    await waitFor(() => expect(screen.getByRole("heading", { level: 1 }).textContent).not.toBe(first));
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("heading", { level: 1 })));
  });

  it("puts focus on the end state's heading", async () => {
    render(<PostedState view={{ posted: true, listed: false, waiting: "proof", askers: 0 }} onContinue={() => undefined} />);
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("heading", { name: "Your job is saved." })));
  });
});
