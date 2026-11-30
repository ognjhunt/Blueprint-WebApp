import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { LOST_JOB_LINK_ANSWER, LOST_JOB_LINK_BUTTON, LOST_JOB_LINK_LABEL, LostJobLinkForm } from "@/components/auth/LostJobLinkForm";

vi.mock("@/lib/csrf", () => ({ withCsrfHeader: async (headers: Record<string, string>) => ({ ...headers, "x-csrf-token": "t" }) }));

/**
 * "Email me links to my jobs" (stress test S-3, owner-approved 2026-11-30): the sign-in page's way back for a site that
 * lost its tab and its emails. One field, one press, one answer that never says whether the address has jobs.
 */
describe("Email me links to my jobs", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("sends the typed address to the server and answers the same whatever it holds", async () => {
    const calls: Array<{ url: string; body: unknown }> = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
      calls.push({ url, body: JSON.parse(String(init?.body)) });
      return new Response(JSON.stringify({ ok: true }), { status: 202 });
    }));
    render(<LostJobLinkForm />);
    fireEvent.change(screen.getByLabelText(LOST_JOB_LINK_LABEL), { target: { value: " Site.Owner@Example.test " } });
    fireEvent.click(screen.getByRole("button", { name: LOST_JOB_LINK_BUTTON }));
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent(LOST_JOB_LINK_ANSWER));
    expect(calls).toEqual([{ url: "/api/your-jobs/by-email", body: { email: "site.owner@example.test" } }]);
    expect(LOST_JOB_LINK_ANSWER).toBe("If that address has jobs on Blueprint, we've emailed links to them.");
    expect(document.body).not.toHaveTextContent(/hello@tryblueprint\.io/);
  });

  it("refuses an address the start form would refuse, with its sentence, and sends nothing", () => {
    const fetcher = vi.fn();
    vi.stubGlobal("fetch", fetcher);
    render(<LostJobLinkForm />);
    fireEvent.change(screen.getByLabelText(LOST_JOB_LINK_LABEL), { target: { value: "not an address" } });
    fireEvent.click(screen.getByRole("button", { name: LOST_JOB_LINK_BUTTON }));
    expect(screen.getByText("Check your email address.")).toBeVisible();
    expect(screen.getByLabelText(LOST_JOB_LINK_LABEL)).toHaveAttribute("aria-invalid", "true");
    expect(fetcher).not.toHaveBeenCalled();
  });
});
