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
    const section = await screen.findByRole("region", { name: "After a job is posted" });
    expect(within(section).getByRole("heading", { level: 2 })).toHaveTextContent("After a job is posted");
    // Each number is on the page once: site jobs and the companies not in yet are in "Collected so far" above.
    await waitFor(() => expect(within(section).getAllByRole("term")).toHaveLength(8));
    const rows = within(section).getAllByRole("term").map(term => [term.textContent, term.nextElementSibling?.textContent]);
    expect(rows).toEqual([
      ["With a video", "10"], ["Shown to companies", "8"], ["With an answer", "5"],
      ["Introductions asked", "4"], ["Introductions made", "?"], ["Outcome answers", "1"], ["Billable events", "4"],
      ["Recorded but not made (not counted)", "2"]]);
    expect(section).not.toHaveTextContent(/\$|price/i);
    fireEvent.click(within(section).getByRole("button", { name: "Billable events (CSV)" }));
    await waitFor(() => expect(clicked).toHaveBeenCalled());
    expect((clicked.mock.contexts[0] as HTMLAnchorElement).download).toBe("billable-events.csv");
    const [, init] = fetchMock.mock.calls.find(([url]) => String(url) === csv)!;
    expect(init).toMatchObject({ credentials: "include" });
    expect((init as RequestInit).headers).toMatchObject({ Authorization: "Bearer token" });
  });

  // What the site collects before a job is posted (owner, 2026-12-20): first on the page, counts only.
  it("shows what has been collected first: the sites' side and the companies', each number once, with its last 7 days", async () => {
    const totals = { siteJobs: 12, siteJobsThisWeek: 3, withVideo: 10, shownToCompanies: 8, answered: 5, introductionsAsked: 4,
      introductionsMade: 2, outcomeAnswers: 1, billableEvents: 4, billableEventsNotMade: 2, approvedNotYetIn: 3,
      jobChecks: 140, jobChecksThisWeek: 21, jobChecksViaEmail: 30, jobChecksViaEmailThisWeek: 4, updateRequests: 9, updateRequestsThisWeek: 2, waitlistJoins: 5, waitlistJoinsThisWeek: 3,
      companyApplications: 7, companyApplicationsThisWeek: null, companiesWaiting: 1, companiesThatMaySeeJobs: 0,
      jobCheckKinds: [{ key: "packing_kitting", count: 80, week: 12 }, { key: "palletizing", count: 30, week: 5 }, { key: null, count: 30, week: 4 }],
      jobCheckStates: [...["TX", "CA", "OH", "GA", "NV", "AZ", "FL", "NY", "WA"].map((key, i) => ({ key, count: 20 - i, week: 2 })),
        { key: null, count: 14, week: 3 }],
      jobCheckGoals: [{ key: "cost", count: 70, week: 9 }, { key: "nights", count: 20, week: 2 }, { key: null, count: 50, week: 10 }] };
    fetchMock.mockImplementation(async (input: RequestInfo | URL) => String(input) === "/api/admin/jobs/totals" ? json(totals) : json({}, 503));
    renderPage();
    const section = await screen.findByRole("region", { name: "Collected so far" });
    const rowsOf = (group: HTMLElement) => within(group).getAllByRole("term").map(term => [term.textContent, term.nextElementSibling?.textContent]);
    const sites = await within(section).findByRole("group", { name: "Sites" });
    expect(rowsOf(sites)).toEqual([
      ["Job checks", "140 (21 in the last 7 days)"],
      // Whether outreach is producing checks: the ones that came through a link made with "Create outreach links".
      ["Checks from an outreach link", "30 (4 in the last 7 days)"],
      ["Waitlist joins", "5 (3 in the last 7 days)"],
      ["Historical verified requests", "9 (2 in the last 7 days)"],
      ["Site jobs", "12 (3 in the last 7 days)"]]);
    expect(rowsOf(within(section).getByRole("group", { name: "Deployment companies" }))).toEqual([
      // A number that could not be read shows "?", never 0.
      ["Applied", "7 (? in the last 7 days)"],
      ["Waiting for a decision", "1"],
      ["Approved, not in yet", "3"],
      ["Can see jobs", "0"]]);
    // It says what a job check is, so a count is not read as that many sites.
    expect(section).toHaveTextContent("A job check is one attempt, so one site can count more than once.");
    // Which jobs come first: the checks by kind of job, by state and by what the site wants, in plain words.
    const cells = (name: string) => within(within(section).getByRole("table", { name })).getAllByRole("row").slice(1)
      .map(row => [...row.querySelectorAll("th, td")].map(cell => cell.textContent));
    expect(cells("Job checks by kind of job")).toEqual([["Packing and kitting", "80", "12"], ["Palletizing", "30", "5"], ["Not read", "30", "4"]]);
    expect(cells("Job checks by what the site wants")).toEqual([["Lower cost", "70", "9"], ["Cover nights", "20", "2"], ["Not read", "50", "10"]]);
    // The eight states with the most checks, by name; the rest in one row; then those with no state read.
    expect(cells("Job checks by state")).toEqual([["Texas", "20", "2"], ["California", "19", "2"], ["Ohio", "18", "2"], ["Georgia", "17", "2"],
      ["Nevada", "16", "2"], ["Arizona", "15", "2"], ["Florida", "14", "2"], ["New York", "13", "2"], ["Other states", "12", "2"], ["Not read", "14", "3"]]);
    // It comes before everything else on the page.
    expect(screen.getAllByRole("region")[0]).toBe(section);
    expect(section).not.toHaveTextContent(/undefined|NaN/);
  });

  it("shows no table for a breakdown that could not be read or is empty", async () => {
    const totals = { siteJobs: 1, siteJobsThisWeek: 0, withVideo: 0, shownToCompanies: 0, answered: 0, introductionsAsked: 0,
      introductionsMade: 0, outcomeAnswers: 0, billableEvents: 0, billableEventsNotMade: 0, approvedNotYetIn: 0,
      jobChecks: null, jobChecksThisWeek: null, jobChecksViaEmail: null, jobChecksViaEmailThisWeek: null, jobCheckKinds: null, jobCheckStates: [],
      jobCheckGoals: null, updateRequests: 0,
      updateRequestsThisWeek: 0, companyApplications: 0, companyApplicationsThisWeek: 0, companiesWaiting: 0, companiesThatMaySeeJobs: 0 };
    fetchMock.mockImplementation(async (input: RequestInfo | URL) => String(input) === "/api/admin/jobs/totals" ? json(totals) : json({}, 503));
    renderPage();
    const section = await screen.findByRole("region", { name: "Collected so far" });
    await within(section).findByRole("group", { name: "Sites" });
    expect(within(section).queryByRole("table")).toBeNull();
    expect(within(section).getByText("Job checks").nextElementSibling).toHaveTextContent("? (? in the last 7 days)");
  });

  it("says so when what has been collected cannot be read", async () => {
    fetchMock.mockImplementation(async (input: RequestInfo | URL) => String(input) === "/api/admin/jobs/totals"
      ? json({ error: "The totals are unavailable. Try again." }, 503) : json({ error: "unexpected" }, 500));
    renderPage();
    const section = await screen.findByRole("region", { name: "Collected so far" });
    await waitFor(() => expect(section).toHaveTextContent("These numbers are unavailable."));
  });

  it("keeps the billable events CSV when the totals cannot be read", async () => {
    fetchMock.mockImplementation(async (input: RequestInfo | URL) => String(input) === "/api/admin/jobs/totals"
      ? json({ error: "The totals are unavailable. Try again." }, 503) : json({ error: "unexpected" }, 500));
    renderPage();
    const section = await screen.findByRole("region", { name: "After a job is posted" });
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
