import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import AdminJobConsole, { PACKAGE_URL_REVOKE_DELAY_MS } from "@/pages/AdminJobConsole";
import { queryClient } from "@/lib/queryClient";
vi.mock("@/lib/appCheck", () => ({ withAppCheckHeader: async (headers: object) => headers }));
import type { AdminJobDetail, AdminJobRow } from "@/types/jobConsole";

/**
 * The admin job page (owner, 2026-11-17): one row per job, and a job's page in six parts, each shown only when it has
 * something true to show. The page works out nothing: every line is what the API returned.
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

const siteRow: AdminJobRow = { requestId: "job-a", sentence: "Stack cartons onto the pallet.", internalTest: null,
  phase: "building", standing: "Building the simulation", receivedAtIso: "2026-11-17T08:00:00.000Z" };
const testRow: AdminJobRow = { requestId: "job-t", sentence: "Pick the mug up.", internalTest: { label: "mug to tray" },
  phase: "simulation_ready", standing: "Simulation ready", receivedAtIso: "2026-11-16T18:00:00.000Z" };

const siteJob: AdminJobDetail = {
  requestId: "job-a",
  job: { sentence: "Stack cartons onto the pallet.", drafted: false, site: { name: "Dock 4", place: "Springfield" }, internalTest: null },
  standing: { phase: "building", phrase: "Building the simulation", siteSees: null,
    companies: "Not shared: the site has not accepted the current statement.", pipeline: "The Pipeline reports: building the scene." },
  simulationPackageUrl: null, simulationPackage: null, scenePreviewViewUrl: null, cost: null,
  stops: [{ key: "rights-older_statement", text: "The site agreed to an older statement.", whose: "site", atIso: null }],
  events: [{ key: "received", text: "Job received", atIso: "2026-11-17T08:00:00.000Z" }],
};
const testJob: AdminJobDetail = {
  requestId: "job-t",
  job: { sentence: "Pick the mug up.", drafted: false, site: null, internalTest: { label: "mug to tray" } },
  standing: { phase: "simulation_ready", phrase: "Simulation ready", siteSees: null, companies: null,
    pipeline: "The Pipeline reports: the simulation package is published." },
  simulationPackageUrl: "/api/admin/jobs/job-t/simulation.zip",
  simulationPackage: { files: ["README.txt", "scene.usda"], sizeBytes: 2_000_000, builtAtIso: "2026-11-16T21:40:00.000Z",
    fileName: "simulation-job-t-1a2b3c4d.zip" },
  scenePreviewViewUrl: null,
  cost: { spentOrHeldUsd: 18.42, unreadable: [] },
  stops: [],
  events: [{ key: "received", text: "Job received", atIso: "2026-11-16T18:00:00.000Z" },
    { key: "package", text: "Simulation package built", atIso: "2026-11-16T21:40:00.000Z" }],
};

let fetchMock: ReturnType<typeof vi.fn>;
function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}><AdminJobConsole /></QueryClientProvider>);
}

beforeEach(() => {
  window.sessionStorage.clear();
  window.history.replaceState(null, "", "/admin/jobs");
  fetchMock = vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.endsWith("/staff/checks")) return json({ rows: [], next: null });
    if (url.endsWith("/staff/links")) return json({ rows: [], next: null, on: false });
    if (url === "/api/admin/jobs") return json({ jobs: [siteRow, testRow], nextCursor: null });
    if (url === "/api/admin/jobs/job-a") return json(siteJob);
    if (url === "/api/admin/jobs/job-t") return json(testJob);
    return json({ error: "unexpected" }, 500);
  });
  vi.stubGlobal("fetch", async (path: string, options?: RequestInit) => {
    if (path.endsWith("/staff/activity")) return json({ checks: 4, verified: 1, waitlisted: 2, qualified: 0,
      ads: [{ ad: "120252737435520564", checks: 2, verified: 1, waitlisted: 2, qualified: 0 }] });
    if (path.endsWith("/staff/review") && options?.body === "{}") return json({ rows: [], cursor: null });
    return fetchMock(path, options);
  });
  vi.spyOn(window, "scrollTo").mockImplementation(() => undefined);
});
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe("the job list", () => {
  it("does not say there are no jobs when only internal tests are loaded and older jobs remain", async () => {
    fetchMock.mockImplementation(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith("/staff/checks")) return json({ rows: [], next: null });
      if (url === "/api/admin/jobs") return json({ jobs: [testRow], nextCursor: "older" });
      if (url === "/api/admin/jobs?cursor=older") return json({ jobs: [siteRow], nextCursor: null });
      return json({ error: "unexpected" }, 500);
    });
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Posted jobs" }));
    expect(await screen.findByText("Only internal tests so far. Press Show older jobs.")).toBeTruthy();
    expect(screen.queryByText("No jobs yet.")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Show older jobs" }));
    expect(await screen.findByRole("list", { name: "Jobs" })).toHaveTextContent("Stack cartons onto the pallet.");
    expect(screen.queryByText(/Only internal tests/)).toBeNull();
  });

  it("does not call an empty page internal tests, or no jobs at all, while older jobs remain", async () => {
    fetchMock.mockImplementation(async (input: RequestInfo | URL) => String(input) === "/api/admin/jobs"
      ? json({ jobs: [], nextCursor: "older" }) : String(input).endsWith("/staff/checks") ? json({ rows: [], next: null }) : json({ error: "unexpected" }, 500));
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Posted jobs" }));
    expect(await screen.findByText("No jobs on this page. Press Show older jobs.")).toBeTruthy();
    expect(screen.queryByText(/Only internal tests|No jobs yet/)).toBeNull();
  });

  it("creates a private link per outreach message and clears stale results when the recipients change", async () => {
    renderPage();
    await screen.findByText("No checks found.");
    fireEvent.click(await screen.findByText("Outreach links"));
    // Opening it loads the list, before anything is created.
    await screen.findByText("No links yet.");
    fireEvent.change(screen.getByLabelText("Message label"), { target: { value: "Message A" } });
    const recipients = screen.getByLabelText(/Recipients \(one per/);
    fireEvent.change(recipients, { target: { value: "one@example.test\ntwo@example.test" } });
    fireEvent.change(screen.getByLabelText("Open on"), { target: { value: "post" } });
    fireEvent.change(screen.getByLabelText(/Suggested job/), { target: { value: "Inspect cartons." } });
    const links = ["a", "b"].map(c => "https://fixture.example/post#job-email=" + c.repeat(48));
    fetchMock.mockResolvedValueOnce(json({ links }, 201));
    fireEvent.click(screen.getByRole("button", { name: "Create links" }));
    expect(await screen.findByLabelText("two@example.test")).toHaveValue(links[1]);
    expect(fetchMock).toHaveBeenCalledWith("/api/task-updates/staff/check-links", expect.objectContaining({
      method: "POST", cache: "no-store", body: JSON.stringify({ label: "Message A", recipients: ["one@example.test", "two@example.test"],
        destination: "post", suggestion: "Inspect cartons." }),
    }));
    // The new links are in the list at once.
    await waitFor(() => expect(fetchMock).toHaveBeenLastCalledWith("/api/task-updates/staff/links", expect.anything()));
    fireEvent.change(recipients, { target: { value: "new@example.test" } });
    expect(screen.queryByDisplayValue(links[0])).toBeNull();
    expect(JSON.stringify([window.localStorage, window.sessionStorage, window.location.href])).not.toContain("one@example.test");
  });

  it("reads deployment reviews only on request and keeps the queue link free of case details", async () => {
    renderPage();
    await screen.findByText("No checks found.");
    expect(fetchMock.mock.calls.map(([path]) => path)).toEqual(["/api/task-updates/staff/checks"]);
    fetchMock.mockResolvedValueOnce(json({ items: [] }));
    fireEvent.click(screen.getByRole("button", { name: "Deployment reviews" }));
    await screen.findByText("No matching requests.");
    expect(fetchMock).toHaveBeenLastCalledWith("/api/task-updates/staff/robot-reviews", expect.objectContaining({
      method: "POST", cache: "no-store", referrerPolicy: "no-referrer", body: "{}",
    }));
    expect(window.location.search).toBe("?view=reviews");
    fireEvent.click(screen.getByRole("button", { name: "Job checks" }));
    await screen.findByText("No checks found.");
    expect(window.location.search).toBe("");
    expect(screen.queryByLabelText("Review filter")).toBeNull();
  });

  it("opens a bookmarked deployment queue without fetching the older job archive", async () => {
    window.history.replaceState(null, "", "/admin/jobs?view=reviews");
    fetchMock.mockResolvedValueOnce(json({ items: [] }));
    renderPage();
    await screen.findByText("No matching requests.");
    expect(screen.getByRole("button", { name: "Deployment reviews" })).toHaveAttribute("aria-pressed", "true");
    expect(fetchMock.mock.calls.map(([path]) => path)).toEqual(["/api/task-updates/staff/robot-reviews"]);
  });

  it("opens on checks with the exact ad and decrypts only the selected record", async () => {
    const row = { id: "43ae6783-bfe8-4dc6-bc3b-5cb9210163ab", source: "home", status: "completed",
      kind: "packing_kitting", characters: 42, startedAt: Date.now(), viaEmail: true, video: "7b0d3f0e-5d0a-4c0e-9d57-0f6a2f1f8a11" };
    const cursor = { id: row.id, startedAt: row.startedAt };
    fetchMock.mockResolvedValueOnce(json({ rows: [row, { ...row, id: "ad", ad: "120252737435520564", viaEmail: false },
      { ...row, id: "test", internalTest: true }], next: cursor }));
    renderPage();
    const check = await screen.findByRole("button", { name: /Homepage.*Email link.*completed/ });
    expect(within(screen.getByRole("list", { name: "Job checks" })).getByText("Shelf picking")).toBeInTheDocument();
    expect(screen.getByText("Meta · 120252737435520564")).toBeInTheDocument();
    expect(within(screen.getByRole("list", { name: "Job checks" })).getAllByRole("listitem")).toHaveLength(2);
    expect(fetchMock.mock.calls.map(([path]) => path)).toEqual(["/api/task-updates/staff/checks"]);
    // A check that used a video says so in its row (owner, 2026-12-20).
    expect(check).toHaveTextContent("Video · ");
    const filter = screen.getByLabelText("Filter sources on this page");
    fireEvent.change(filter, { target: { value: "120252737435520564" } });
    expect(within(screen.getByRole("list", { name: "Job checks" })).getAllByRole("listitem")).toHaveLength(1);
    expect(screen.getByText("Meta · 120252737435520564")).toBeInTheDocument();
    fireEvent.change(filter, { target: { value: "all" } });
    const task = "Pack fragile glass ornaments.";
    expect(screen.queryByText(task)).toBeNull();
    fetchMock.mockResolvedValueOnce(json({ id: row.id, task, advice: { approach: "Try a padded tray." }, metadata: row,
      video: "A person wraps each ornament in tissue. Items handled: glass ornaments.",
      outreach: { recipient: "original@example.test", label: "Follow-up", reference: "0123456789ab", createdAt: Date.now() } }));
    fireEvent.click(screen.getByRole("button", { name: /Homepage.*Email link.*completed/ }));
    expect(await screen.findByText(task)).toBeInTheDocument();
    expect(screen.getByText("Try a padded tray.")).toBeInTheDocument();
    // What the check was told its video shows, under the description it came with.
    expect(screen.getByText("What the video showed")).toBeInTheDocument();
    expect(screen.getByText("A person wraps each ornament in tissue. Items handled: glass ornaments.")).toBeInTheDocument();
    expect(screen.getByText("original@example.test")).toBeInTheDocument();
    expect(screen.getByText(/may have been forwarded/)).toBeInTheDocument();
    expect(fetchMock).toHaveBeenLastCalledWith("/api/task-updates/staff/check", expect.objectContaining({
      cache: "no-store", body: JSON.stringify({ id: row.id }),
      headers: expect.objectContaining({ Authorization: "Bearer token", "X-CSRF-Token": "csrf" }),
    }));
    expect(JSON.stringify([window.sessionStorage, window.localStorage, window.location.href])).not.toContain(task);
    fetchMock.mockResolvedValueOnce(json({ rows: [], next: null }));
    fireEvent.click(screen.getByText("Show older checks"));
    expect(await screen.findByText("No checks found.")).toBeInTheDocument();
    expect(screen.queryByText(task)).toBeNull();
    expect(fetchMock).toHaveBeenLastCalledWith("/api/task-updates/staff/checks", expect.objectContaining({
      body: JSON.stringify({ cursor }),
    }));
  });

  it("hides a manually tagged test and lets staff bring it back without deleting it", async () => {
    const row = { id: "test", source: "home", startedAt: Date.now(), characters: 65, status: "completed" };
    fetchMock.mockResolvedValueOnce(json({ rows: [row], next: null }));
    renderPage();
    const show = await screen.findByRole("button", { name: /Unattributed.*completed/ });
    fetchMock.mockResolvedValueOnce(json({ id: row.id, task: "Local example", metadata: {} }));
    fireEvent.click(show);
    fetchMock.mockResolvedValueOnce(json({ ok: true }));
    fireEvent.click(await screen.findByRole("button", { name: "Mark as internal test" }));
    expect(await screen.findByText("No matching checks on this page.")).toBeInTheDocument();
    expect(fetchMock).toHaveBeenLastCalledWith("/api/task-updates/staff/check-test", expect.objectContaining({
      body: JSON.stringify({ id: row.id, internalTest: true }),
    }));
    fireEvent.click(screen.getByLabelText("Show internal tests"));
    expect(screen.getByRole("button", { name: /Internal test.*completed/ })).toBeVisible();
  });

  it("shows one row per job: the site's sentence or the test's label, where it stands, and when it was received", async () => {
    renderPage();
    expect(screen.getByRole("heading", { level: 1, name: "Jobs" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Posted jobs" }));
    await screen.findByRole("list", { name: "Jobs" });
    expect(screen.queryByText("Internal test: mug to tray")).toBeNull();
    fireEvent.click(screen.getByLabelText("Show internal tests"));
    const items = within(await screen.findByRole("list", { name: "Jobs" })).getAllByRole("listitem");
    expect(items).toHaveLength(2);
    expect(items[0]).toHaveTextContent("“Stack cartons onto the pallet.”");
    // Where it stands is the row's one tag; the received date sits beside it.
    expect(within(items[0]).getByText("Building the simulation")).toHaveClass("staff-tag");
    expect(items[0]).toHaveTextContent("Received Nov 17, 2026");
    expect(items[1]).toHaveTextContent("Internal test: mug to tray");
    expect(within(items[1]).getByText("Simulation ready")).toHaveClass("staff-tag");
    expect(items[1]).toHaveTextContent("Received Nov 16, 2026");
    expect(screen.queryByRole("search")).toBeNull();
  });

  it("keeps the privacy request queue, closed until opened", async () => {
    renderPage();
    await screen.findByText("No checks found.");
    expect(screen.getByText("Account and data deletion requests", { selector: "summary" })).toBeInTheDocument();
    expect(fetchMock.mock.calls.some(([url]) => String(url).includes("/api/account-deletion"))).toBe(false);
  });

  it("shows three numbers to watch above the jobs, with a link to all numbers, and not on a job's page", async () => {
    const H = 3_600_000;
    const numbers = { windowDays: 7, includeTests: false, sinceIso: "2026-11-11T00:00:00.000Z", generatedAtIso: "2026-11-17T09:00:00.000Z",
      sharedJobs: 2, limits: [],
      headline: { firstResponse: { measured: 2, medianMs: 5 * H, p90Ms: 6 * H, waiting: 0, notMeasurable: 0 },
        firstApply: { measured: 0, medianMs: null, p90Ms: null, waiting: 2, notMeasurable: 0 },
        jobsWithApply: { count: 1, of: 2, share: 0.5 }, applicationsIntroduced: { count: 0, of: 1, share: 0 } } };
    fetchMock.mockImplementation(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url === "/api/admin/jobs") return json({ jobs: [siteRow, testRow], nextCursor: null });
      if (url === "/api/admin/jobs/job-a") return json(siteJob);
      if (url.startsWith("/api/admin/jobs/marketplace-numbers?")) return json(numbers);
      return json({ error: "unexpected" }, 500);
    });
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Posted jobs" }));
    const three = await screen.findByRole("group", { name: "Three numbers to watch" });
    expect(within(three).getAllByRole("heading", { level: 3 }).map(heading => heading.textContent))
      .toEqual(["Video to first response", "Video to first Apply", "Shared jobs with at least one Apply"]);
    expect(three).toHaveTextContent("Median 5 h");
    expect(three).toHaveTextContent("No data yet");
    expect(three).toHaveTextContent("50% (1 of 2 jobs)");
    // Figure and label only: the definitions are on the Numbers page.
    expect(three).not.toHaveTextContent(/From the site's video arriving/);
    expect(String(fetchMock.mock.calls.find(([url]) => String(url).startsWith("/api/admin/jobs/marketplace-numbers?"))![0]))
      .toBe("/api/admin/jobs/marketplace-numbers?window=7&includeTests=0");
    expect(screen.getByRole("link", { name: "All numbers" })).toHaveAttribute("href", "/admin/numbers");
    // The three numbers come before the jobs, and nothing else from the Numbers page is here.
    expect(three.compareDocumentPosition(screen.getByRole("list", { name: "Jobs" })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.queryByLabelText("After a job is posted")).toBeNull();
    expect(screen.queryByRole("button", { name: "Billable events (CSV)" })).toBeNull();
    fireEvent.click(await screen.findByRole("link", { name: /Stack cartons/ }));
    expect(await screen.findByRole("heading", { level: 1, name: "Dock 4" })).toBeInTheDocument();
    expect(screen.queryByRole("group", { name: "Three numbers to watch" })).toBeNull();
  });

  it("shows ad totals and switches time ranges without reading a private record", async () => {
    renderPage();
    await screen.findByText("No checks found.");
    fireEvent.click(screen.getByRole("button", { name: "Ad performance" }));
    expect(await screen.findByText("2 of 4")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Period for totals and ad performance"), { target: { value: "14" } });
    expect(await screen.findByText(/last 14 days/)).toHaveTextContent("2 of 4");
    expect(screen.getByText(/120252737435520564/)).toBeInTheDocument();
    expect(fetchMock.mock.calls.some(([path]) => String(path).endsWith("/staff/check"))).toBe(false);
  });

  it("marks Jobs in the staff nav, beside Companies and Numbers", async () => {
    renderPage();
    await screen.findByText("No checks found.");
    const nav = screen.getByRole("navigation", { name: "Staff pages" });
    expect(within(nav).getAllByRole("link").map(link => [link.textContent, link.getAttribute("href")])).toEqual([
      ["Jobs", "/admin/jobs"], ["Companies", "/admin/robot-team-access"], ["Numbers", "/admin/numbers"]]);
    expect(within(nav).getByRole("link", { name: "Jobs" })).toHaveAttribute("aria-current", "page");
  });
});

describe("a job's page", () => {
  it("opens a site's job with its name and place, where it stands from the API, what stopped it and what happened", async () => {
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Posted jobs" }));
    fireEvent.click(await screen.findByRole("link", { name: /Stack cartons/ }));
    expect(await screen.findByRole("heading", { level: 1, name: "Dock 4" })).toBeInTheDocument();
    expect(window.location.search).toBe("?job=job-a");
    expect(screen.getByText("Springfield")).toBeInTheDocument();
    expect(screen.getByText("Job job-a")).toBeInTheDocument();
    const standing = screen.getByRole("region", { name: "Where it stands" });
    expect(standing).toHaveTextContent("Building the simulation");
    expect(standing).toHaveTextContent("The Pipeline reports: building the scene.");
    expect(screen.getByRole("region", { name: "What stopped it" })).toHaveTextContent("The site agreed to an older statement. The site's step.");
    // Each event's time sits on its own line above it.
    const happened = within(screen.getByRole("region", { name: "What happened" })).getAllByRole("listitem");
    expect(happened.map(item => item.children.length)).toEqual([2]);
    expect(happened[0].children[1]).toHaveTextContent("Job received");
    // Parts with nothing true to show are left out.
    expect(screen.queryByRole("region", { name: "What was built" })).toBeNull();
    expect(screen.queryByRole("region", { name: "What it has cost so far" })).toBeNull();
    expect(screen.getByText("Deployment companies", { selector: "summary" })).toBeInTheDocument();
    // The one staff tool (owner, 2026-12-11: Site measurements, Evidence questions and Robot fit were removed).
    expect(document.querySelectorAll("details")).toHaveLength(1);
    expect(screen.queryByText(/Site measurements|Evidence questions|Robot fit|Older tools/)).toBeNull();
  });

  it("says in one line that email to the site's address is stopped, only then", async () => {
    window.history.replaceState(null, "", "/admin/jobs?job=job-a");
    const first = renderPage();
    await screen.findByRole("heading", { name: "Dock 4" });
    expect(screen.queryByText(/Email to this site is stopped/)).toBeNull();
    first.unmount();
    fetchMock.mockImplementation(async () => json({ ...siteJob, job: { ...siteJob.job, emailStopped: true } }));
    renderPage();
    expect(await screen.findByText("Email to this site is stopped: a spam report, a bounce or the provider blocked its address.")).toBeInTheDocument();
  });

  it("says the private research of the site's company in the server's one line, only once it has run (owner, 2026-12-01)", async () => {
    window.history.replaceState(null, "", "/admin/jobs?job=job-a");
    const first = renderPage();
    await screen.findByRole("heading", { level: 1, name: "Dock 4" });
    expect(screen.queryByText(/Its company/)).toBeNull();
    first.unmount();
    const line = "Its company's website (acmefoods.example.test): looks like an operating business; the places it names include the job's city or state.";
    fetchMock.mockImplementation(async (input: RequestInfo | URL) => String(input) === "/api/admin/jobs/job-a"
      ? json({ ...siteJob, job: { ...siteJob.job, siteCompany: { looksOperating: true, placeMatches: "yes", line, atIso: "2026-12-01T12:00:00.000Z" } } })
      : json({ error: "unexpected" }, 500));
    renderPage();
    expect(await screen.findByText(line)).toBeInTheDocument();
    // A note for staff, never a stop.
    expect(screen.getByRole("region", { name: "What stopped it" })).not.toHaveTextContent(/company's website/);
  });

  it("reads the job again after a company action, so the sharing line, stops and events above stay true", async () => {
    const panel = { sharing: { state: "shared_visible", words: "Shared and visible to approved companies.", reason: null }, hold: null,
      consentRevoked: false, libraryUrl: "https://fullshift.us/contact/robot-team#job-job-a", companies: [], sends: [], responses: [] };
    let held = false;
    fetchMock.mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url === "/api/admin/jobs/job-a") return json(held ? { ...siteJob, stops: [...siteJob.stops,
        { key: "blueprint-hold", text: "Fullshift stopped showing this job to companies.", whose: "blueprint", atIso: null }] } : siteJob);
      if (url === "/api/admin/jobs/job-a/companies" && !init?.method) return json(panel);
      if (url === "/api/admin/jobs/job-a/companies/hold") { held = true; return json({ hold: { held: true } }); }
      return json({ error: "unexpected" }, 500);
    });
    window.history.replaceState(null, "", "/admin/jobs?job=job-a");
    renderPage();
    await screen.findByRole("heading", { level: 1, name: "Dock 4" });
    const summary = screen.getByText("Deployment companies", { selector: "summary" });
    (summary.parentElement as HTMLDetailsElement).open = true;
    fireEvent(summary.parentElement!, new Event("toggle"));
    const tool = await screen.findByRole("region", { name: "Deployment companies" });
    const reads = () => fetchMock.mock.calls.filter(([url]) => String(url) === "/api/admin/jobs/job-a").length;
    const before = reads();
    fireEvent.change(await within(tool).findByLabelText(/^Why/), { target: { value: "Checking the summary" } });
    fireEvent.click(await within(tool).findByRole("button", { name: "Stop showing this job to companies" }));
    await waitFor(() => expect(reads()).toBe(before + 1));
    expect(await screen.findByText(/Fullshift stopped showing this job to companies\./)).toBeInTheDocument();
  });

  it("has no recommendation form, open gates, coverage, public card, ops notice or claim warning", async () => {
    window.history.replaceState(null, "", "/admin/jobs?job=job-a");
    renderPage();
    await screen.findByRole("heading", { level: 1, name: "Dock 4" });
    const text = document.body.textContent ?? "";
    expect(text).not.toMatch(/recommendation|gate|coverage|public card|ops notice|claimed|location pending|robot team/i);
    expect(screen.queryByRole("link", { name: /recommendation/i })).toBeNull();
  });

  it("shows an internal test job by its label, with no site and no company tool", async () => {
    window.history.replaceState(null, "", "/admin/jobs?job=job-t");
    renderPage();
    expect(await screen.findByRole("heading", { level: 1, name: "Internal test" })).toBeInTheDocument();
    expect(screen.getByText("mug to tray")).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "What it has cost so far" })).toHaveTextContent("$18.42");
    expect(screen.getByRole("region", { name: "What was built" })).toHaveTextContent(/2 files, 2.0 MB, built Nov 16, 2026: README.txt, scene.usda\./);
    expect(screen.queryByRole("region", { name: "What stopped it" })).toBeNull();
    expect(screen.queryByText("Deployment companies", { selector: "summary" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "‹ All jobs" }));
    expect(await screen.findByRole("list", { name: "Jobs" })).toBeInTheDocument();
    expect(window.location.search).toBe("");
  });

  it("offers no simulation package download while the job has none", async () => {
    window.history.replaceState(null, "", "/admin/jobs?job=job-a");
    renderPage();
    await screen.findByRole("heading", { level: 1, name: "Dock 4" });
    expect(screen.queryByRole("button", { name: "Download the simulation package" })).not.toBeInTheDocument();
  });

  describe("a private download for staff", () => {
    const ready: AdminJobDetail = { ...siteJob, stops: [], job: { ...siteJob.job,
      sentence: "Pack the cartons at Dock 4.", siteCompany: { line: "staff notes", atIso: null,
        looksOperating: true, placeMatches: "yes" } } };
    function open(value: AdminJobDetail) {
      const createObjectURL = vi.fn((_file: Blob) => "blob:task");
      vi.stubGlobal("URL", Object.assign(URL, { createObjectURL, revokeObjectURL: vi.fn() }));
      const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);
      fetchMock.mockImplementation(async () => json(value));
      window.history.replaceState(null, "", "/admin/jobs?job=job-a");
      renderPage();
      return { click, createObjectURL };
    }

    it("rechecks the job and saves only its reference and staff-reviewed task", async () => {
      const { click, createObjectURL } = open(ready);
      fireEvent.click(await screen.findByRole("button", { name: "Prepare task for internal use" }));
      const task = screen.getByRole("textbox", { name: /Task to save/ });
      expect(task).toHaveValue(ready.job.sentence);
      fireEvent.change(task, { target: { value: "  Pack cartons. " } });
      fireEvent.click(screen.getByRole("button", { name: "Download task" }));
      await waitFor(() => expect(click).toHaveBeenCalledTimes(1));
      const reads = fetchMock.mock.calls.filter(([path]) => path === "/api/admin/jobs/job-a");
      expect(reads).toHaveLength(2);
      expect(reads[1][1].headers).toMatchObject({ Authorization: "Bearer token" });
      expect((click.mock.contexts[0] as HTMLAnchorElement).download).toBe("job-job-a.json");
      const payload = await createObjectURL.mock.calls[0][0].text();
      expect(JSON.parse(payload)).toEqual({ requestId: "job-a", sentence: "Pack cartons." });
    });

    it.each([
      [siteJob, { phase: "on_hold" }],
      [{ ...ready, standing: { ...ready.standing, phase: "ended_by_site" } }, { phase: "on_hold" }],
      [{ ...ready, job: { ...ready.job, emailStopped: true } }, { emailStopped: true }],
    ] as const)("keeps the sentence out of a stop file %#", async (detail, stop) => {
      const { click, createObjectURL } = open(detail);
      fireEvent.click(await screen.findByRole("button", { name: "Download stop notice" }));
      await waitFor(() => expect(click).toHaveBeenCalledTimes(1));
      expect(JSON.parse(await createObjectURL.mock.calls[0][0].text())).toEqual({ requestId: "job-a", ...stop });
    });

    it.each([
      { ...ready, job: { ...ready.job, drafted: true } },
      { ...ready, standing: { ...ready.standing, phase: null } },
      { ...ready, standing: { ...ready.standing, phase: "waiting_on_site" as const } },
    ])("omits unconfirmed or unreadable tasks %#", async (detail) => {
      open(detail);
      await screen.findByText("Job job-a");
      expect(screen.queryByText("Prepare task for internal use")).toBeNull();
      expect(screen.queryByText("Download stop notice")).toBeNull();
    });

    it.each([
      () => json(siteJob),
      () => json({ ...ready, job: { ...ready.job, sentence: "This task has changed." } }),
      () => json(testJob),
      () => json({ error: "unavailable" }, 403),
    ])("cancels a stale download when the latest read changed or failed %#", async (next) => {
      const { click, createObjectURL } = open(ready);
      fireEvent.click(await screen.findByRole("button", { name: "Prepare task for internal use" }));
      fetchMock.mockImplementation(async () => next());
      fireEvent.click(screen.getByRole("button", { name: "Download task" }));
      expect(await screen.findByRole("alert")).toHaveTextContent(/job changed|Could not verify/);
      expect(createObjectURL).not.toHaveBeenCalled();
      expect(click).not.toHaveBeenCalled();
    });
  });

  it("downloads the simulation package with the admin's sign-in once one is ready", async () => {
    const zip = "/api/admin/jobs/job-t/simulation.zip";
    const createObjectURL = vi.fn(() => "blob:package");
    const revokeObjectURL = vi.fn();
    vi.stubGlobal("URL", Object.assign(URL, { createObjectURL, revokeObjectURL }));
    const clicked = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);
    fetchMock.mockImplementation(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url === "/api/admin/jobs/job-t") return json(testJob);
      if (url === zip) return new Response(new Blob(["PK"]), { status: 200, headers: { "Content-Type": "application/zip" } });
      return json({ error: "unexpected" }, 500);
    });
    window.history.replaceState(null, "", "/admin/jobs?job=job-t");
    renderPage();
    const button = await screen.findByRole("button", { name: "Download the simulation package" });
    // Only the revoke timer is faked; vi.waitFor keeps real timers.
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      fireEvent.click(button);
      await vi.waitFor(() => expect(clicked).toHaveBeenCalledTimes(1));
      expect(createObjectURL).toHaveBeenCalledTimes(1);
      // Saved under the job's id and the package's version (owner, 2026-11-25), never a name two packages could share.
      expect((clicked.mock.contexts[0] as HTMLAnchorElement).download).toBe("simulation-job-t-1a2b3c4d.zip");
      const [, init] = fetchMock.mock.calls.find(([url]) => String(url) === zip)!;
      expect((init as RequestInit).headers).toMatchObject({ Authorization: "Bearer token" });
      // The save gets time to start: the object URL is not revoked with the click, only after the delay.
      expect(revokeObjectURL).not.toHaveBeenCalled();
      vi.advanceTimersByTime(PACKAGE_URL_REVOKE_DELAY_MS / 2);
      expect(revokeObjectURL).not.toHaveBeenCalled();
      vi.advanceTimersByTime(PACKAGE_URL_REVOKE_DELAY_MS / 2);
      expect(revokeObjectURL).toHaveBeenCalledTimes(1);
      expect(revokeObjectURL).toHaveBeenCalledWith("blob:package");
    } finally {
      vi.useRealTimers();
      clicked.mockRestore();
    }
  });

  it("says why when the package cannot be downloaded", async () => {
    const zip = "/api/admin/jobs/job-t/simulation.zip";
    fetchMock.mockImplementation(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url === "/api/admin/jobs/job-t") return json(testJob);
      if (url === zip) return json({ error: "The simulation is not available.", code: "company_simulation_unavailable" }, 404);
      return json({ error: "unexpected" }, 500);
    });
    window.history.replaceState(null, "", "/admin/jobs?job=job-t");
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Download the simulation package" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("The simulation is not available.");
  });

  // #1312's behaviour, on this page: under the download, fetched with the admin's sign-in, only ever the viewer.
  describe("View the simulation of the site", () => {
    const mint = "/api/admin/jobs/job-t/scene-preview-view";
    const viewer = "/splat-viewer/index.html?content=%2Fapi%2Fwebsite-atlas-preview-views%2Fjob-t%2Fwalkthrough-job-t%2Fscene.ply";
    function answers(mintAnswer: () => Response, patch: Partial<AdminJobDetail> = { scenePreviewViewUrl: mint }) {
      fetchMock.mockImplementation(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url === "/api/admin/jobs/job-t") return json({ ...testJob, ...patch });
        if (url === mint) return mintAnswer();
        if (url === "/api/admin/jobs") return json({ jobs: [testRow], nextCursor: null });
        return json({ error: "unexpected" }, 500);
      });
      window.history.replaceState(null, "", "/admin/jobs?job=job-t");
    }

    it("is not offered while the job has no stored preview", async () => {
      window.history.replaceState(null, "", "/admin/jobs?job=job-t");
      renderPage();
      expect(await screen.findByRole("heading", { level: 1, name: "Internal test" })).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "View the simulation of the site" })).not.toBeInTheDocument();
    });

    it("shows under the package download, and shows alone when there is no package", async () => {
      answers(() => json({ url: viewer }), { scenePreviewViewUrl: mint });
      const first = renderPage();
      const built = await screen.findByRole("region", { name: "What was built" });
      const buttons = within(built).getAllByRole("button").map(button => button.textContent);
      expect(buttons).toEqual(["Download the simulation package", "View the simulation of the site"]);
      first.unmount();
      answers(() => json({ url: viewer }), { scenePreviewViewUrl: mint, simulationPackageUrl: null, simulationPackage: null });
      renderPage();
      const alone = await screen.findByRole("region", { name: "What was built" });
      expect(within(alone).getAllByRole("button").map(button => button.textContent)).toEqual(["View the simulation of the site"]);
    });

    it("mints the ticket with the admin's sign-in and sends the tab it opened to the viewer", async () => {
      answers(() => json({ url: viewer }));
      const tab = { opener: {} as unknown, location: { href: "" }, close: vi.fn() };
      const open = vi.spyOn(window, "open").mockReturnValue(tab as unknown as Window);
      renderPage();
      fireEvent.click(await screen.findByRole("button", { name: "View the simulation of the site" }));
      expect(open).toHaveBeenCalledTimes(1);
      await waitFor(() => expect(tab.location.href).toBe(viewer));
      expect(tab.opener).toBeNull();
      const [, init] = fetchMock.mock.calls.find(([url]) => String(url) === mint)!;
      expect((init as RequestInit).headers).toMatchObject({ Authorization: "Bearer token" });
      expect(tab.close).not.toHaveBeenCalled();
    });

    it("offers a link when the browser blocks the new tab", async () => {
      answers(() => json({ url: viewer }));
      vi.spyOn(window, "open").mockReturnValue(null);
      renderPage();
      fireEvent.click(await screen.findByRole("button", { name: "View the simulation of the site" }));
      expect(await screen.findByRole("link", { name: "Open the viewer" })).toHaveAttribute("href", viewer);
    });

    it("closes the tab and says why when the ticket is refused", async () => {
      const tab = { opener: {} as unknown, location: { href: "" }, close: vi.fn() };
      vi.spyOn(window, "open").mockReturnValue(tab as unknown as Window);
      answers(() => json({ error: "The simulation of the site is not available.", code: "scene_preview_unavailable" }, 404));
      renderPage();
      fireEvent.click(await screen.findByRole("button", { name: "View the simulation of the site" }));
      expect(await screen.findByRole("alert")).toHaveTextContent("The simulation of the site is not available.");
      expect(tab.close).toHaveBeenCalledTimes(1);
      expect(tab.location.href).toBe("");
    });

    it("never sends the tab anywhere but the viewer", async () => {
      const tab = { opener: {} as unknown, location: { href: "" }, close: vi.fn() };
      vi.spyOn(window, "open").mockReturnValue(tab as unknown as Window);
      answers(() => json({ url: "https://elsewhere.example/" }));
      renderPage();
      fireEvent.click(await screen.findByRole("button", { name: "View the simulation of the site" }));
      expect(await screen.findByRole("alert")).toBeInTheDocument();
      expect(tab.close).toHaveBeenCalledTimes(1);
      expect(tab.location.href).toBe("");
    });
  });
});

it("sends typed demand filters to private review and keeps them across pages", async () => {
  const calls: object[] = [];
  fetchMock.mockImplementation(async (url: string, init?: RequestInit) => {
    if (url.endsWith("/staff/checks")) return json({ rows: [], next: null });
    if (!url.endsWith("/staff/review")) return json({}, 500);
    calls.push(JSON.parse(String(init?.body)));
    return json({ rows: [], cursor: calls.length === 1 ? "more" : null });
  });
  renderPage();
  fireEvent.click(await screen.findByRole("button", { name: "Waitlist and requests" }));
  await screen.findByText("No matching signups on this page.");
  fireEvent.click(screen.getByText("Filter requests and find matches"));
  for (const [label, value] of [["Equipment preference", "finance"], ["Handling or item keywords", " glass "],
    ["Proven output per hour", "180"], ["Minimum monthly budget ($)", "1500"], ["Minimum robot hours per week", "32"]])
    fireEvent.change(screen.getByLabelText(label), { target: { value } });
  fireEvent.click(screen.getByLabelText(/Skip suggestions/));
  fireEvent.click(screen.getByText("Review requests"));
  fireEvent.click(await screen.findByText("Next page"));
  const query = { payment: "finance", handling: "glass", availablePace: 180, minimumHours: 32, minimumBudget: 1500, answeredOnly: true };
  await waitFor(() => expect(calls).toEqual([query, { ...query, cursor: "more" }]));
  expect(window.location.search).not.toContain("glass");
});

it("reviews one private criterion and clears approval when the company changes", async () => {
  const slug = "c-" + "a".repeat(20);
  const actions: string[] = [];
  fetchMock.mockImplementation(async (input: string, init?: RequestInit) => {
    if (input.endsWith("/staff/checks")) return json({ rows: [], next: null });
    if (!input.startsWith("/api/task-updates/")) return json({}, 500);
    expect(init?.headers).toMatchObject({ Authorization: "Bearer token", "X-CSRF-Token": "csrf" });
    expect(init?.referrerPolicy).toBe("no-referrer");
    const action = input.split("/").at(-1)!;
    actions.push(action);
    const body = JSON.parse(String(init?.body));
    if (action === "review") {
      expect(body).toEqual({ state: "TX" });
      return json({ rows: [{ id: "request", task: "Pack bottles", kind: "packing_kitting", state: "TX", email: "manager@fixture.example", waitlistedAt: 1, welcomeFailed: true, matchesOnly: true, alerts: 0, failed: 0,
        criterion: { barrier: "pace", minimum: { unit: "good_units_hour", value: 200 } }, setup: "setup-clear-table-to-tray",
        destination: { name: "Sam Rivera", contact: "sam@fixture.example", address: "500 Example Street", hours: "Weekdays", spot: "Packing area", internet: false, permission: "setup-destination-v1" } }], cursor: null });
    }
    expect(body.change).toEqual({ offer: slug, proof: { source: "https://fixture.example/test", goodUnitsPerHour: 220 } });
    if (action === "preview") return json({ subject: "An update", text: "220 good units", preview: "digest" });
    expect(body).toMatchObject({ id: "request", comparableWork: true, preview: "digest" });
    return new Response(null, { status: 202 });
  });
  renderPage();
  fireEvent.click(await screen.findByRole("button", { name: "Waitlist and requests" }));
  await screen.findByText("No matching signups on this page.");
  fireEvent.click(screen.getByText("Filter requests and find matches"));
  // The row's own form comes after "Start from a change", which has a company link field too.
  const fill = async (label: string, value: string) => fireEvent.change((await screen.findAllByLabelText(label)).at(-1)!, { target: { value } });
  await fill("Area", "TX");
  expect(actions).toEqual([]);
  fireEvent.click(screen.getByText("Review requests"));
  expect(await screen.findByText("At least 200 good units an hour")).toBeInTheDocument();
  expect(screen.getByText(/^Joined waitlist /)).toBeInTheDocument();
  expect(screen.getByText("Welcome email failed.")).toBeInTheDocument();
  expect(screen.getByText("Email · manager@fixture.example · Not confirmed")).toBeInTheDocument();
  expect(screen.getByText("Agreed to match emails only. Don’t send questions or progress updates.")).toBeInTheDocument();
  for (const line of ["Asked about a setup · Clearing a table onto a tray", "Receives it · Sam Rivera", "Phone or email · sam@fixture.example", "Delivery address · 500 Example Street",
    "Deliveries accepted · Weekdays", "Exact spot · Packing area", "Narrowest door · Not answered", "Power outlet there · Not answered", "Internet there · No"])
    expect(screen.getByText(line)).toBeInTheDocument();
  expect(screen.queryByText(/^Email verified /)).toBeNull();
  fireEvent.click(screen.getByText("Check a company"));
  await fill("Fullshift company link", "https://fullshift.us/companies/" + slug);
  await fill("Measured good units per hour", "220");
  await fill("Public source for that run", "https://fixture.example/test");
  fireEvent.click(screen.getByText("Preview email"));
  await screen.findByText("220 good units");
  expect(actions).toEqual(["review", "preview"]);
  await fill("Fullshift company link", slug);
  expect(screen.queryByText(/Confirm comparable/)).toBeNull();
  fireEvent.click(screen.getByText("Preview email"));
  fireEvent.click(await screen.findByText(/Confirm comparable/));
  await screen.findByText(/One email queued/);
  expect(actions).toEqual(["review", "preview", "preview", "send"]);
});

it("starts from a change, lists only the requests it fits, and prefills that link to preview one email", async () => {
  const slug = "c-" + "b".repeat(20);
  const bodies: [string, unknown][] = [];
  const row = { id: "fits", task: "Stack sealed cases", kind: "palletizing", state: "TX", verifiedAt: 1, alerts: 0, failed: 0, queued: false,
    criterion: { barrier: "price" } };
  fetchMock.mockImplementation(async (input: string, init?: RequestInit) => {
    if (input.endsWith("/staff/checks")) return json({ rows: [], next: null });
    if (!input.startsWith("/api/task-updates/staff/")) return json({}, 500);
    expect(init?.headers).toMatchObject({ Authorization: "Bearer token", "X-CSRF-Token": "csrf" });
    const action = input.split("/").at(-1)!, body = JSON.parse(String(init?.body));
    bodies.push([action, body]);
    if (action === "candidates") return json(body.cursor ? { rows: [], cursor: null } : { rows: [row], cursor: "f".repeat(40) });
    if (action === "preview") return json({ subject: "An update", text: "New terms", preview: "digest" });
    return new Response(null, { status: 202 });
  });
  renderPage();
  fireEvent.click(await screen.findByRole("button", { name: "Waitlist and requests" }));
  await screen.findByText("No matching signups on this page.");
  fireEvent.click(screen.getByText("Filter requests and find matches"));
  const start = await screen.findByRole("form", { name: "Start from a change" });
  fireEvent.change(within(start).getByLabelText("Fullshift company link"), { target: { value: "https://fullshift.us/companies/" + slug + "/" } });
  fireEvent.click(within(start).getByRole("button", { name: "Find matching requests" }));
  expect(await screen.findByText("1 requests this change fits on this page.")).toBeInTheDocument();
  expect(screen.getByText(/^A company link alone fits requests waiting on price, area or no stated condition\. .*use the Condition filter above\.$/)).toBeInTheDocument();
  expect(screen.getByText("Stack sealed cases")).toBeInTheDocument();
  expect(bodies).toEqual([["candidates", { change: { offer: slug } }]]);
  fireEvent.click(screen.getByText("Check a company"));
  const links = screen.getAllByLabelText("Fullshift company link");
  expect(links.at(-1)).toHaveValue("https://fullshift.us/companies/" + slug + "/");
  fireEvent.click(screen.getByText("Preview email"));
  fireEvent.click(await screen.findByText(/Confirm comparable/));
  await screen.findByText(/One email queued/);
  expect(bodies.slice(1)).toEqual([["preview", { id: "fits", change: { offer: slug } }],
    ["send", { id: "fits", change: { offer: slug }, preview: "digest", comparableWork: true }]]);
  expect(window.location.search + window.location.hash).toBe("");
});

it("searches by a reviewed evidence key and pages with the same change", async () => {
  const bodies: unknown[] = [];
  fetchMock.mockImplementation(async (input: string, init?: RequestInit) => {
    if (input.endsWith("/staff/checks")) return json({ rows: [], next: null });
    const body = JSON.parse(String(init?.body));
    bodies.push(body);
    return json({ rows: [{ id: "r" + bodies.length, task: "Pack bottles", kind: "packing_kitting", verifiedAt: 1, alerts: 0, failed: 0, queued: false,
      criterion: { barrier: "pace" } }], cursor: body.cursor ? null : "e".repeat(40) });
  });
  renderPage();
  fireEvent.click(await screen.findByRole("button", { name: "Waitlist and requests" }));
  await screen.findByText("No matching signups on this page.");
  fireEvent.click(screen.getByText("Filter requests and find matches"));
  const start = await screen.findByRole("form", { name: "Start from a change" });
  fireEvent.click(within(start).getByLabelText("Use a reviewed source instead"));
  fireEvent.change(within(start).getByLabelText("Reviewed evidence key"), { target: { value: "fixture-run" } });
  fireEvent.click(within(start).getByRole("button", { name: "Find matching requests" }));
  fireEvent.click(await screen.findByText("Next page"));
  await waitFor(() => expect(bodies).toEqual([{ change: { evidence: "fixture-run" } }, { change: { evidence: "fixture-run" }, cursor: "e".repeat(40) }]));
  fireEvent.click(await screen.findByText("Check a company"));
  expect(screen.getAllByLabelText("Reviewed evidence key").at(-1)).toHaveValue("fixture-run");
});

// The console under the app's own query defaults, which the tests above replace.
describe("what the console shows is read when it is opened", () => {
  const renderApp = () => render(<QueryClientProvider client={queryClient}><AdminJobConsole /></QueryClientProvider>);
  afterEach(() => queryClient.clear());
  const openJob = async () => {
    fireEvent.click(screen.getByRole("button", { name: "Posted jobs" }));
    fireEvent.click(await screen.findByRole("link", { name: /Stack cartons/ }));
    await screen.findByRole("heading", { level: 1, name: "Dock 4" });
  };
  const serve = (now: { standing: string; status: number }) => fetchMock.mockImplementation(async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url === "/api/admin/jobs") return json({ jobs: [{ ...siteRow, standing: now.standing }], nextCursor: null });
    if (url === "/api/admin/jobs/job-a") return now.status === 200
      ? json({ ...siteJob, standing: { ...siteJob.standing, phrase: now.standing } }) : json({ error: "Bad gateway" }, now.status);
    return json({ error: "unexpected" }, 500);
  });

  it("reads the list again on the way back, and a job again when it is opened again", async () => {
    const now = { standing: "Building the simulation", status: 200 };
    serve(now);
    renderApp();
    await openJob();
    now.standing = "Introduced";
    fireEvent.click(screen.getByRole("button", { name: /All jobs/ }));
    expect(await screen.findByText("Introduced")).toHaveClass("staff-tag");
    now.standing = "Held";
    await openJob();
    expect(await screen.findByText("Held")).toBeInTheDocument();
  });

  it("keeps a job on the page when reading it again fails, and says so", async () => {
    const now = { standing: "Building the simulation", status: 200 };
    serve(now);
    renderApp();
    await openJob();
    now.status = 502;
    await act(async () => { await queryClient.refetchQueries({ queryKey: ["admin-job-console", "detail"] }); });
    expect(await screen.findByRole("alert")).toHaveTextContent("Bad gateway");
    expect(screen.getByRole("heading", { level: 1, name: "Dock 4" })).toBeInTheDocument();
  });
});

it("shows each answer about work between businesses beside its own count, and never adds a maybe to a yes", async () => {
  window.history.replaceState(null, "", "/admin/jobs?view=demand");
  const jobs = { requests: 14, payment: { buy: 7, finance: 3, service: 0, flexible: 0, exploring: 4, suggested: 0, blank: 0 },
    nextStep: { trial: 0, proof: 0, proposal: 0, discuss: 0, alerts: 0, suggested: 0, blank: 14 },
    management: { fullshift: 0, team: 0, unsure: 0, blank: 10 }, managedTrials: 0, ownerTrials: 0,
    hire: { yes: 5, maybe: 2, no: 6, blank: 1 }, hireMonthly: { yes: { total: 5000, requests: 4 }, maybe: { total: 750.5, requests: 1 } },
    outsideWork: { yes: 4, maybe: 3, no: 1, blank: 2 } };
  const none = { total: 0, requests: 0 };
  fetchMock.mockImplementation(async (path: string) => String(path).endsWith("/staff/demand") ? json({ visits: null, waitlist: { jobs,
    examples: { ...jobs, requests: 1, hireMonthly: { yes: none, maybe: none } }, excluded: 0, qualified: { facilities: 0, managed: 0, managedTrials: 0 } } })
    : json({ rows: [], next: null }));
  renderPage();
  const rows = async (name: string) => within(await screen.findByRole("table", { name })).getAllByRole("row").slice(1).map(row => row.textContent);
  // Everybody is asked the first, and only who would buy or finance the second: each is a share of whom it was asked.
  expect(await rows("Would pay another business for this work")).toEqual(["Yes5 / 1435.7%", "Maybe2 / 1414.3%", "No6 / 1442.9%", "No answer1 / 147.1%"]);
  expect(await rows("Would take paid work from others")).toEqual(["Yes4 / 1040%", "Maybe3 / 1030%", "No1 / 1010%", "No answer2 / 1020%"]);
  expect(screen.getByText(/most they would pay/)).toHaveTextContent("The most they would pay: $5,000 a month from 4 requests that said yes, and $751 from 1 that said maybe.");
  fireEvent.click(screen.getByRole("button", { name: "Examples (1)" }));
  expect(screen.queryByText(/most they would pay/)).toBeNull();
});

it("loads ownership from its staff link, withholds incomplete rates and switches periods without stale values", async () => {
  window.history.replaceState(null, "", "/admin/jobs?view=demand");
  const base = { requests: 3, payment: { buy: 1, finance: 1, service: 1, flexible: 0, exploring: 0, suggested: 0, blank: 0 },
    nextStep: { trial: 1, proof: 1, proposal: 0, discuss: 0, alerts: 0, suggested: 1, blank: 0 },
    management: { fullshift: 1, team: 0, unsure: 0, blank: 1 }, managedTrials: 1, ownerTrials: 1,
    hire: { yes: 1, maybe: 1, no: 0, blank: 1 }, hireMonthly: { yes: { total: 0, requests: 0 }, maybe: { total: 0, requests: 0 } },
    outsideWork: { yes: 1, maybe: 0, no: 0, blank: 1 } };
  const periods: number[] = [];
  fetchMock.mockImplementation(async (path: string, options: RequestInit) => {
    if (!String(path).endsWith("/staff/demand")) return json({ rows: [], next: null });
    const { days } = JSON.parse(String(options.body));
    periods.push(days);
    return json({ waitlist: days === 7 ? { jobs: base, examples: { ...base, requests: 0 }, excluded: 1,
      qualified: { facilities: 1, managed: 1, managedTrials: 1 } } : null, visits: null });
  });
  renderPage();
  const summary = await screen.findByLabelText("Share of saved requests");
  expect(summary).toHaveTextContent("66.7%");
  expect(summary).toHaveTextContent("33.3%");
  // An earlier answer that is not offered any more is counted while someone holds it, and not listed at zero.
  const equipment = screen.getByRole("table", { name: "Equipment preference" });
  expect(equipment).toHaveTextContent("Service only (not offered)");
  expect(equipment).not.toHaveTextContent("Lowest cost");
  expect(screen.getByRole("table", { name: "Who should manage it?" })).toHaveTextContent("50%");
  expect(screen.getByRole("table", { name: "Among interested requests" })).toHaveTextContent("100%");
  expect(screen.getByText(/Website conversion rates are unavailable/)).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "Examples (0)" }));
  expect(screen.getByText(/No example requests/)).toBeVisible();
  fireEvent.change(screen.getByLabelText(/Period for totals/), { target: { value: "30" } });
  expect(await screen.findByText(/complete set of saved answers is unavailable/)).toBeVisible();
  expect(screen.queryByText("33.3%")).toBeNull();
  expect(periods).toEqual([7, 30]);
  fireEvent.click(screen.getByRole("button", { name: "Job checks" }));
  expect(window.location.search).toBe("");
});
