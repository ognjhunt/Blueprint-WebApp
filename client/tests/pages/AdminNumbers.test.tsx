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
  it("only reads the pilot report on demand and never substitutes zero for a failure", async () => {
    renderPage();
    const button = screen.getByRole("button", { name: "View pilot report" });
    const requests = () => fetchMock.mock.calls.filter(([url]) => url === "/api/admin/jobs/pilot-evidence");
    expect(requests()).toHaveLength(0);
    fireEvent.click(button);
    await screen.findByText("The pilot report is unavailable. Try again.");
    expect(requests()).toHaveLength(1);
    expect(requests()[0][1].headers.Authorization).toBe("Bearer token");
    expect(screen.queryByText("Confirmed shifts")).toBeNull();
  });

  it("shows comparable output separately from confirmed and paid, including measured zeros", async () => {
    const jobs = { eligible: 1, assessed: 1, classified: 1, videoEstimates: 0, estimatedCycle: 0, fromDescription: 1, calculator: 0,
      answered: 0, unsure: 0, draftRules: 0, baseline: 1, target: 1, shiftHours: 1, rateOrQuality: 1, siteConditions: 0 };
    const shifts = { pending: 1, disputed: 0, confirmed: 3, paid: 1, unpaid: 0, free: 0, setup: 0, withinEightHours: 0,
      assistance: 0, assistanceMinutes: 0, stops: 0, downtimeMinutes: 0, tests: 0, testPassed: 0, testUnits: 0,
      withPrep: 0, prepMinutes: 0, withInterventions: 0, interventions: 0, withCrewTime: 0, crewMinutes: 0, withService: 0,
      technician: 0, byUnit: [{ unit: "order", shifts: 2, accepted: 1440, minutes: 960, rejects: 0, withRejects: 1 }] };
    const report = { asOf: "2026-12-20T00:00:00Z", jobs, shifts, operators: { active: 1, approved: 1, policyStatements: 0 },
      agreements: { count: 1, measurable: 1, workingMark: 0, helpRequested: 0, sharing: 1 },
      issues: { reported: 0, unresolved: 0, fixed: 0, safetyOrDamage: 0, medianMinutesToFix: null },
      decisions: { responses: 1, human: 1, auto: 0, legacy: 0, changed: 0, passes: 0, questions: 0, reasons: [] },
      tasks: [{ kind: "packing_kitting", jobs: 1, withBaseline: 1, withRule: 1, agreements: 1, confirmed: 3,
        companiesWithConfirmedShifts: 1, comparable: 2, atOrAboveTarget: 1, paid: 1 }], repeat: [] };
    fetchMock.mockImplementation(async (url: string) => url === "/api/admin/jobs/pilot-evidence" ? json(report) : json({}, 503));
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "View pilot report" }));
    const tasks = await screen.findByRole("table", { name: "Work by task" });
    expect(within(tasks).getByText("1 of 2")).toBeInTheDocument();
    fireEvent.click(screen.getByText("Deployment and shift results"));
    const table = screen.getByRole("table", { name: "Confirmed output by unit" });
    expect(within(table).getByText("90.0")).toBeInTheDocument();
    expect(within(table).getByText("0 over 1 shift")).toBeInTheDocument();
    expect(screen.getByText("Payment unknown").nextElementSibling).toHaveTextContent("2");
    expect(screen.getByText("Downtime minutes").nextElementSibling).toHaveTextContent("—");
  });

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
