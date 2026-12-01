import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CompanyJobPage, TaskBrowseCard } from "@/types/taskBrowse";
import { COMPANY_RESPONSE_STATEMENT, COMPANY_RESPONSE_STATEMENT_VERSION } from "@/lib/companyResponses";
import { SITE_ALSO_SEEN, YOUR_JOBS_SENT, posterJobStatusLabel, type PosterJobRow } from "@/lib/siteJobs";

/**
 * A site with many jobs (owner, 2026-11-28): "More from this site" on a company's job page, the chip and its filter on
 * Find jobs, the site's own line and its "Your jobs" link, and the "Your jobs" list a site without an account opens.
 */
const auth = vi.hoisted(() => ({ loading: false, currentUser: { uid: "u1", email: "team@example.test" } as null | { uid: string; email: string } }));
const params = vi.hoisted(() => ({ value: { jobId: "job-1", token: "yj1.fixture" } as Record<string, string> }));
vi.mock("@/contexts/AuthContext", () => ({ useOptionalAuth: () => auth, useAuth: () => auth }));
vi.mock("@/lib/firebaseAuthHeaders", () => ({ withFirebaseAuthHeaders: async (user: unknown, headers: Record<string, string> = {}) =>
  user ? { ...headers, Authorization: "Bearer test-token" } : headers }));
vi.mock("@/lib/csrf", () => ({ withCsrfHeader: async (headers: Record<string, string>) => ({ ...headers, "X-CSRF-Token": "local-test" }) }));
vi.mock("wouter", () => ({ useParams: () => params.value, Link: ({ href, children }: { href: string; children: unknown }) =>
  <a href={href}>{children as never}</a> }));

const { default: CompanyJob } = await import("@/pages/CompanyJob");
const { default: YourJobs } = await import("@/pages/YourJobs");
const { TaskBrowse } = await import("@/components/site/TaskBrowse");
const { JobCompanyResponses } = await import("@/components/site/SiteAnswer");
const { YourJobsLink } = await import("@/components/site/YourJobsLink");

const REF = `s-${"a".repeat(32)}`;
const item = (overrides: Partial<CompanyJobPage> = {}): CompanyJobPage => ({
  schemaVersion: "company_job_page.v1", id: "job-1", title: "Carton palletizing opportunity", taskFamily: "Pallet handling",
  headline: "Stack cartons on pallets", headlineFacts: [], fitSummary: [], simulationStatus: null, visitMustConfirm: [], aboutSite: [],
  publishedAtIso: "2026-11-12T10:00:00.000Z", sentence: "Stack cartons onto the pallet.", jobFacts: [], country: "United States",
  video: { state: "preparing" }, simulation: { state: "not_finished" }, simulationDownload: { state: "not_finished" }, myAnswer: null,
  packetFacts: null, responseStatement: { version: COMPANY_RESPONSE_STATEMENT_VERSION, text: COMPANY_RESPONSE_STATEMENT }, ...overrides });
const siteCard = (index: number) => ({ id: `other-${index}`, headline: `Other job ${index}`, taskFamily: "Machine tending",
  place: "Ohio, United States", thumbnailUrl: null });
const card = (overrides: Partial<TaskBrowseCard> = {}): TaskBrowseCard => ({
  id: "job-1", title: "Carton palletizing opportunity", taskFamily: "Pallet handling", siteType: "", region: "", objects: "Cartons",
  cycleTarget: "", pilotTiming: "", pilotBudget: "", opportunity: "open", stage: "capture", evaluationAvailable: false,
  publishedAtIso: "2026-11-11T10:00:00.000Z", thumbnailUrl: null, ...overrides });
const access = { status: "approved", signedIn: true, emailVerified: true, allowed: true, staff: false };
const fetchMock = vi.fn();
beforeEach(() => {
  fetchMock.mockReset(); vi.stubGlobal("fetch", fetchMock);
  params.value = { jobId: "job-1", token: "yj1.fixture" };
  window.history.replaceState(null, "", "/");
});

describe("More from this site, on a company's job page", () => {
  it("says the count and the split, shows six cards that open their jobs, and See all opens Find jobs for this site", async () => {
    fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ item: item({ moreFromSite: { siteRef: REF, others: 9,
      here: 6, elsewhere: 3, jobs: [1, 2, 3, 4, 5, 6].map(siteCard) } }) }) });
    render(<CompanyJob />);
    const section = await screen.findByRole("region", { name: "More from this site" });
    expect(within(section).getByRole("heading", { name: "This site has 9 other jobs" })).toBeVisible();
    expect(within(section).getByText("6 at this location · 3 elsewhere")).toBeVisible();
    const links = within(section).getAllByRole("link");
    expect(links.slice(0, 6).map(link => link.getAttribute("href"))).toEqual([1, 2, 3, 4, 5, 6].map(index => `/jobs/other-${index}`));
    expect(within(links[0]).getByText("Ohio, United States")).toBeVisible();
    expect(within(section).getByRole("link", { name: "See all 9" })).toHaveAttribute("href", `/contact/robot-team?site=${REF}`);
    for (const icon of section.querySelectorAll("svg[class*='lucide']")) expect(icon).toHaveAttribute("aria-hidden", "true");
  });

  it("gives one line with no split when every other job is in one place, no See all when every card is shown, and nothing with none", async () => {
    fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ item: item({ moreFromSite: { siteRef: REF, others: 1,
      here: 1, elsewhere: 0, jobs: [siteCard(1)] } }) }) });
    const { unmount } = render(<CompanyJob />);
    const section = await screen.findByRole("region", { name: "More from this site" });
    expect(within(section).getByRole("heading", { name: "This site has 1 other job" })).toBeVisible();
    expect(within(section).queryByText(/at this location|elsewhere/)).toBeNull();
    expect(within(section).queryByText(/See all/)).toBeNull();
    unmount();
    fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ item: item() }) });
    render(<CompanyJob />);
    await screen.findByRole("heading", { level: 1, name: "Stack cartons on pallets" });
    expect(screen.queryByRole("region", { name: "More from this site" })).toBeNull();
  });
});

describe("Find jobs: the chip and the site filter", () => {
  const items = [card({ id: "a", headline: "Job A", siteRef: REF, siteJobs: 3 }), card({ id: "b", headline: "Job B", siteRef: REF, siteJobs: 3 }),
    card({ id: "c", headline: "Job C", siteRef: REF, siteJobs: 3 }), card({ id: "d", headline: "Job D" })];
  it("marks each card of a site with other jobs, and the chip filters to that site", async () => {
    fetchMock.mockResolvedValueOnce({ ok: true, json: async () => ({ access, items }) });
    render(<TaskBrowse />);
    const row = async (name: string) => (await screen.findByRole("heading", { name })).closest("li")!;
    expect(within(await row("Job A")).getByRole("button", { name: "1 of 3 from one site" })).toBeVisible();
    expect(within(await row("Job D")).queryByText(/from one site/)).toBeNull();
    fireEvent.click(within(await row("Job B")).getByRole("button", { name: "1 of 3 from one site" }));
    expect(screen.getAllByRole("listitem").map(entry => within(entry).getByRole("heading").textContent)).toEqual(["Job A", "Job B", "Job C"]);
    expect(screen.getByRole("status")).toHaveTextContent("3 jobs");
    fireEvent.click(screen.getByRole("button", { name: /Jobs from one site/ }));
    expect(screen.getAllByRole("listitem")).toHaveLength(4);
  });

  it("opens filtered from a job page's See all, and ignores a value that is not a site reference", async () => {
    window.history.replaceState(null, "", `/?site=${REF}`);
    fetchMock.mockResolvedValueOnce({ ok: true, json: async () => ({ access, items }) });
    const { unmount } = render(<TaskBrowse />);
    await screen.findByRole("heading", { name: "Job A" });
    expect(screen.getAllByRole("listitem")).toHaveLength(3);
    unmount();
    window.history.replaceState(null, "", "/?site=dana%40harborfresh.example.com");
    fetchMock.mockResolvedValueOnce({ ok: true, json: async () => ({ access, items }) });
    render(<TaskBrowse />);
    await screen.findByRole("heading", { name: "Job A" });
    expect(screen.getAllByRole("listitem")).toHaveLength(4);
  });
});

describe("the site's own job page", () => {
  it("says companies see its other listed jobs only when the server says it has one", () => {
    const { rerender } = render(<JobCompanyResponses token="t" sharing={{ state: "visible", sharedAtIso: "2026-11-12T10:00:00.000Z" }} />);
    expect(screen.queryByText(SITE_ALSO_SEEN)).toBeNull();
    rerender(<JobCompanyResponses token="t" sharing={{ state: "visible", sharedAtIso: "2026-11-12T10:00:00.000Z", otherListedJobs: true }} />);
    expect(screen.getByText(SITE_ALSO_SEEN)).toBeVisible();
    rerender(<JobCompanyResponses token="t" sharing={{ state: "not_visible", sharedAtIso: "2026-11-12T10:00:00.000Z", otherListedJobs: true }} />);
    expect(screen.queryByText(SITE_ALSO_SEEN)).toBeNull();
  });

  it("Your jobs asks the server to email the list, and says the one answer", async () => {
    fetchMock.mockResolvedValueOnce({ ok: true, status: 202, json: async () => ({ ok: true, message: YOUR_JOBS_SENT }) });
    render(<YourJobsLink token="owner-token" />);
    fireEvent.click(screen.getByRole("button", { name: "Your jobs ›" }));
    expect(await screen.findByText(YOUR_JOBS_SENT)).toBeVisible();
    expect(fetchMock).toHaveBeenCalledWith("/api/site-task-brief/owner-token/your-jobs", expect.objectContaining({ method: "POST" }));
  });
});

describe("Your jobs, for a site without an account", () => {
  const rows: PosterJobRow[] = [
    { id: "j1", sentence: "Stack cartons onto the pallet", taskFamily: "Pallet handling", place: "Columbus, Ohio", thumbnailUrl: null, status: { kind: "posted" } },
    { id: "j2", sentence: "", taskFamily: "Recurring work", place: null, thumbnailUrl: null, status: { kind: "not_posted" } },
    { id: "j3", sentence: "Load the lathe", taskFamily: "Machine tending", place: "Dayton, Ohio", thumbnailUrl: null, status: { kind: "responses", count: 2 } },
    { id: "j4", sentence: "Sweep the floor", taskFamily: "Cleaning", place: "Ohio", thumbnailUrl: null, status: { kind: "introductions", count: 1 } },
  ];
  // Stress test 2026-11-29 (J-24): "Needs a video" was a status the server no longer gives (a video is optional, owner
  // 2026-11-29: a job companies cannot see is "Not posted yet", `server/utils/posterJobsList.ts`). No status says a video
  // is needed, even for a stray one.
  it("never says a job needs a video", () => {
    for (const status of [{ kind: "posted" }, { kind: "not_posted" }, { kind: "responses", count: 2 }, { kind: "introductions", count: 1 },
      { kind: "needs_video" }] as const) expect(posterJobStatusLabel(status as never) ?? "").not.toMatch(/video/i);
  });

  it("lists each job with one status and Open, which goes to that job's own page", async () => {
    const assign = vi.fn();
    vi.stubGlobal("location", { ...window.location, assign });
    fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ jobs: rows }) })
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ url: "https://tryblueprint.io/capture-upload/owner-j3" }) });
    render(<YourJobs />);
    expect(await screen.findByRole("heading", { level: 1, name: "Your jobs" })).toBeVisible();
    expect(screen.getByRole("link", { name: "Post another job" })).toHaveAttribute("href", "/contact/site-operator");
    const list = screen.getByRole("list");
    const statuses = within(list).getAllByRole("listitem").map(entry => entry.querySelector(".your-jobs-status")!.textContent);
    expect(statuses).toEqual(["Posted", "Not posted yet", "2 responses", "Agreed to meet 1 company"]);
    expect(within(list).getByText("Job description not given yet")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Open: Load the lathe" }));
    await waitFor(() => expect(assign).toHaveBeenCalledWith("https://tryblueprint.io/capture-upload/owner-j3"));
    expect(fetchMock.mock.calls[1]).toEqual(["/api/your-jobs/yj1.fixture/open", expect.objectContaining({ method: "POST", body: JSON.stringify({ jobId: "j3" }) })]);
    vi.unstubAllGlobals();
  });

  it("says plainly when the link has ended", async () => {
    fetchMock.mockResolvedValueOnce({ ok: false, status: 404, json: async () => ({ error: "ended" }) });
    render(<YourJobs />);
    expect(await screen.findByText("This link has expired. Open any of your jobs and choose Your jobs for a new one.")).toBeVisible();
    expect(screen.queryByRole("link", { name: "Post another job" })).toBeNull();
  });
});

// A described job (owner, 2026-11-29): each card says "No video yet" or "Video", and "Has a video" keeps only the second.
describe("Find jobs: the video label and the Has a video filter", () => {
  const items = [card({ id: "v", headline: "Job with video", hasVideo: true }), card({ id: "n", headline: "Described job", described: true, hasVideo: false,
    simulationStage: "no_video" })];
  it("labels each card, and the filter keeps the jobs that have a video", async () => {
    fetchMock.mockResolvedValueOnce({ ok: true, json: async () => ({ access, items }) });
    render(<TaskBrowse />);
    const row = async (name: string) => (await screen.findByRole("heading", { name })).closest("li")!;
    expect(within(await row("Described job")).getAllByText("No video yet")).toHaveLength(1);
    expect(within(await row("Job with video")).getByText("Video")).toBeVisible();
    fireEvent.click(screen.getByRole("checkbox", { name: "Has a video" }));
    expect(screen.getAllByRole("listitem").map(entry => within(entry).getByRole("heading").textContent)).toEqual(["Job with video"]);
  });
});
