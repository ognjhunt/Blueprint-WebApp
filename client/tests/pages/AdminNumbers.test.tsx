import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import AdminNumbers from "@/pages/AdminNumbers";

/**
 * The staff Numbers page (owner, 2026-12-11: the console made much simpler; everything that sat above the job list
 * moved here): the marketplace numbers, then the totals as label and figure, and the billable events CSV.
 */
vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ currentUser: { uid: "founder", email: "founder@tryblueprint.io" } }),
}));
vi.mock("@/lib/csrf", () => ({
  withCsrfHeader: async (headers: Record<string, string>) => ({ ...headers, "X-CSRF-Token": "csrf" }),
}));
vi.mock("@/lib/firebaseAuthHeaders", () => ({
  withFirebaseAuthHeaders: async (_user: unknown, headers: Record<string, string>) => ({ ...headers, Authorization: "Bearer token" }),
}));

let fetchMock: ReturnType<typeof vi.fn>;
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const csv = "/api/admin/jobs/billable-events.csv";

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}><AdminNumbers /></QueryClientProvider>);
}

beforeEach(() => {
  fetchMock = vi.fn(async () => json({ error: "unexpected" }, 500));
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe("the Numbers page", () => {
  it("shows the owner's totals as label and figure, with the billable events CSV fetched with the admin's sign-in", async () => {
    const totals = { siteJobs: 12, siteJobsThisWeek: 3, withVideo: 10, shownToCompanies: 8, answered: 5,
      introductionsAsked: 4, introductionsMade: null, outcomeAnswers: 1, billableEvents: 4, billableEventsNotMade: 2, approvedNotYetIn: 3 };
    vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:csv");
    const clicked = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);
    fetchMock.mockImplementation(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url === "/api/admin/jobs/totals") return json(totals);
      if (url === csv) return new Response("event_id\r\n", { status: 200, headers: { "Content-Type": "text/csv" } });
      return json({ error: "unexpected" }, 500);
    });
    renderPage();
    expect(screen.getByRole("heading", { level: 1, name: "Numbers" })).toBeInTheDocument();
    const section = await screen.findByRole("region", { name: "Totals" });
    await waitFor(() => expect(within(section).getAllByRole("term")).toHaveLength(10));
    const rows = within(section).getAllByRole("term").map(term => [term.textContent, term.nextElementSibling?.textContent]);
    expect(rows).toEqual([
      ["Site jobs", "12 (3 in the last 7 days)"], ["With a video", "10"], ["Shown to companies", "8"], ["With an answer", "5"],
      ["Introductions asked", "4"], ["Introductions made", "?"], ["Outcome answers", "1"], ["Billable events", "4"],
      ["Recorded but not made (not counted)", "2"], ["Approved companies not in yet", "3"]]);
    expect(section).not.toHaveTextContent(/\$|price/i);
    fireEvent.click(within(section).getByRole("button", { name: "Billable events (CSV)" }));
    await waitFor(() => expect(clicked).toHaveBeenCalled());
    expect((clicked.mock.contexts[0] as HTMLAnchorElement).download).toBe("billable-events.csv");
    const [, init] = fetchMock.mock.calls.find(([url]) => String(url) === csv)!;
    expect(init).toMatchObject({ credentials: "include" });
    expect((init as RequestInit).headers).toMatchObject({ Authorization: "Bearer token" });
  });

  it("keeps the billable events CSV when the totals cannot be read", async () => {
    fetchMock.mockImplementation(async (input: RequestInfo | URL) => String(input) === "/api/admin/jobs/totals"
      ? json({ error: "The totals are unavailable. Try again." }, 503) : json({ error: "unexpected" }, 500));
    renderPage();
    const section = await screen.findByRole("region", { name: "Totals" });
    await waitFor(() => expect(section).toHaveTextContent("The totals are unavailable."));
    expect(within(section).getByRole("button", { name: "Billable events (CSV)" })).toBeTruthy();
  });

  it("holds the marketplace numbers, read with the admin's sign-in, and marks Numbers in the staff nav", async () => {
    renderPage();
    expect(screen.getByRole("region", { name: "Marketplace numbers" })).toBeInTheDocument();
    await waitFor(() => expect(fetchMock.mock.calls.some(([url]) => String(url) === "/api/admin/jobs/marketplace-numbers?window=7&includeTests=0")).toBe(true));
    expect(within(screen.getByRole("navigation", { name: "Staff pages" })).getByRole("link", { name: "Numbers" }))
      .toHaveAttribute("aria-current", "page");
  });
});
