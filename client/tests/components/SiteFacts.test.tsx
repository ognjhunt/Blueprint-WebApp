import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { SITE_FACTS_NOT_SAVED, SiteFacts } from "@/components/site/SiteFacts";

vi.mock("@/lib/csrf", () => ({ withCsrfHeader: async (headers: Record<string, string>) => ({ ...headers, "x-csrf-token": "t" }) }));

type Call = [string, RequestInit];

/** A server that stores what it is sent, as the route does. */
function savingServer(initial: Record<string, string> = {}) {
  const stored: Record<string, string> = { ...initial };
  return vi.fn(async (_url: string, init: RequestInit) => {
    const { key, code } = JSON.parse(String(init.body));
    stored[key] = code;
    return new Response(JSON.stringify({ ok: true, jobFacts: { ...stored, updatedAtIso: "2026-12-06T10:00:00.000Z" } }), { status: 200 });
  });
}

// Owner brief, 2026-12-06: what an AI-robot deployment company judges a job by, asked on the job page after posting.
describe("SiteFacts", () => {
  afterEach(() => { vi.unstubAllGlobals(); });

  it("shows all five at once, says companies see the answers with the job, and saves one tap as a fixed code", async () => {
    const fetchMock = savingServer();
    vi.stubGlobal("fetch", fetchMock);
    render(<SiteFacts token="tok" />);
    const block = screen.getByRole("region", { name: "About your site" });
    expect(within(block).getByText("Optional, one tap each. Companies see your answers with your job.")).toBeVisible();
    const recording = within(block).getByRole("group", { name: "Could a deployment company record video at the work area while its robot works?" });
    expect(recording).toHaveAccessibleDescription("Your answer is not a permission. Any recording is agreed between you and the company.");
    const place = within(block).getByRole("group", { name: "What kind of place is it?" });
    expect(place).toHaveAccessibleDescription("Companies see this with the city and state.");
    expect(within(block).getAllByRole("group")).toHaveLength(5);
    // No typing anywhere.
    expect(within(block).queryByRole("textbox")).toBeNull();
    fireEvent.click(within(place).getByRole("button", { name: "Laundry" }));
    expect(await within(place).findByRole("button", { name: "Laundry", pressed: true })).toBeVisible();
    const [url, init] = fetchMock.mock.calls[0] as unknown as Call;
    expect(url).toBe("/api/job-facts/tok");
    expect(JSON.parse(String(init.body))).toEqual({ key: "siteKind", code: "laundry" });
    // Another tap changes it.
    fireEvent.click(within(place).getByRole("button", { name: "Hotel" }));
    expect(await within(place).findByRole("button", { name: "Hotel", pressed: true })).toBeVisible();
    expect(within(place).getByRole("button", { name: "Laundry" })).toHaveAttribute("aria-pressed", "false");
  });

  it("shows stored answers, and says so when a tap could not be saved", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ ok: false }), { status: 503 })));
    render(<SiteFacts token="tok" facts={{ training: "this_site_only", updatedAtIso: "2026-12-06T10:00:00.000Z" }} />);
    const training = screen.getByRole("group", { name: "Could the company use those recordings to improve its robot?" });
    expect(within(training).getByRole("button", { name: "Only for the robot working here" })).toHaveAttribute("aria-pressed", "true");
    const near = screen.getByRole("group", { name: "Who is near the work area while the job runs?" });
    fireEvent.click(within(near).getByRole("button", { name: "Staff work alongside" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(SITE_FACTS_NOT_SAVED);
    expect(within(near).getByRole("button", { name: "Staff work alongside" })).toHaveAttribute("aria-pressed", "false");
  });
});
