import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CompanyJobPage, TaskBrowseCard } from "@/types/taskBrowse";
import { COMPANY_RESPONSE_STATEMENT, COMPANY_RESPONSE_STATEMENT_VERSION } from "@/lib/companyResponses";
import { SUMMARY_LINE_LABEL, SUMMARY_LINE_REMOVE, SUMMARY_LINE_REMOVED, SUMMARY_LINE_SITE_LABEL, jobSummaryPlainText } from "@/lib/jobSummaryLine";

/**
 * The job's summary line on the pages (owner, 2026-11-29): four chips under a quiet label, beside the site's own words
 * and never in their place; on the site's page with "Wrong? Remove it". Nothing shown without a summary.
 */
const auth = vi.hoisted(() => ({ loading: false, currentUser: { uid: "u1", email: "team@example.test" } as null | { uid: string; email: string } }));
vi.mock("@/contexts/AuthContext", () => ({ useOptionalAuth: () => auth }));
vi.mock("@/lib/firebaseAuthHeaders", () => ({ withFirebaseAuthHeaders: async (_user: unknown, headers: Record<string, string> = {}) => headers }));
vi.mock("@/lib/csrf", () => ({ withCsrfHeader: async (headers: Record<string, string>) => ({ ...headers, "X-CSRF-Token": "local-test" }) }));
vi.mock("wouter", () => ({ useParams: () => ({ jobId: "job-1" }) }));

const { default: CompanyJob } = await import("@/pages/CompanyJob");
const { TaskBrowse } = await import("@/components/site/TaskBrowse");
const { CompaniesReadYourWords } = await import("@/components/site/SiteAnswer");

const FULL = { action: "Stack", item: "sealed cartons", from: "conveyor", to: "pallet" };
const BARE = { action: "Mop", item: "the hard floors", from: null, to: null };
const SENTENCE = "Stack sealed cartons from the conveyor onto the pallet.";
const KEY = "a".repeat(64);

const page = (overrides: Partial<CompanyJobPage> = {}): CompanyJobPage => ({
  schemaVersion: "company_job_page.v1", id: "job-1", title: "Carton palletizing opportunity", taskFamily: "Pallet handling",
  headline: "Stack cartons on pallets", headlineFacts: [], fitSummary: [], simulationStatus: null, visitMustConfirm: [], aboutSite: [],
  publishedAtIso: "2026-11-29T10:00:00.000Z", sentence: SENTENCE, jobFacts: [], country: "United States", video: { state: "none" },
  described: true, simulation: { state: "not_finished" }, simulationDownload: { state: "not_finished" }, myAnswer: null, packetFacts: null,
  thumbnailUrl: null, thumbnailSource: null,
  responseStatement: { version: COMPANY_RESPONSE_STATEMENT_VERSION, text: COMPANY_RESPONSE_STATEMENT }, ...overrides });
const card = (overrides: Partial<TaskBrowseCard> = {}): TaskBrowseCard => ({
  id: "job-1", title: "Carton palletizing opportunity", taskFamily: "Pallet handling", siteType: "", region: "", objects: "Cartons",
  cycleTarget: "", pilotTiming: "", pilotBudget: "", opportunity: "open", stage: "capture", evaluationAvailable: false,
  publishedAtIso: "2026-11-11T10:00:00.000Z", thumbnailUrl: null, ...overrides });
const access = { status: "approved", signedIn: true, emailVerified: true, allowed: true, staff: false };
const fetchMock = vi.fn();
beforeEach(() => { cleanup(); fetchMock.mockReset(); vi.stubGlobal("fetch", fetchMock); });

const chipsOf = (group: HTMLElement) => [...group.querySelectorAll(".summary-line-chip")].map(chip => chip.textContent);

describe("the summary line on a company's job page", () => {
  it("shows four chips with icons under a quiet label, above the site's own words, which still show", async () => {
    fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ item: page({ summaryLine: FULL }) }) });
    render(<CompanyJob />);
    const group = await screen.findByRole("group", { name: SUMMARY_LINE_LABEL });
    expect(chipsOf(group)).toEqual(["Stack", "sealed cartons", "conveyor", "pallet"]);
    expect(group.querySelectorAll(".summary-line-chip svg")).toHaveLength(4);
    expect(group.querySelector(".summary-line-arrow")).not.toBeNull();
    // One plain sentence for a screen reader; the chips themselves are not read twice.
    expect(within(group).getByText(jobSummaryPlainText(FULL))).toHaveClass("sr-only");
    expect(jobSummaryPlainText(FULL)).toBe("Stack sealed cartons, from conveyor, to pallet.");
    expect(screen.getByText(SENTENCE)).toBeInTheDocument();
    const heading = screen.getByRole("heading", { name: "The job, in the site's words" });
    expect(group.compareDocumentPosition(heading) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("a job with neither place shows two chips and no arrow", async () => {
    fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ item: page({ summaryLine: BARE, sentence: "Mop the hard floors every night." }) }) });
    render(<CompanyJob />);
    const group = await screen.findByRole("group", { name: SUMMARY_LINE_LABEL });
    expect(chipsOf(group)).toEqual(["Mop", "the hard floors"]);
    expect(group.querySelector(".summary-line-arrow")).toBeNull();
    expect(jobSummaryPlainText(BARE)).toBe("Mop the hard floors.");
  });

  it("shows nothing without a summary, or without the site's words beside it", async () => {
    fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ item: page() }) });
    render(<CompanyJob />);
    expect(await screen.findByText(SENTENCE)).toBeInTheDocument();
    expect(screen.queryByRole("group", { name: SUMMARY_LINE_LABEL })).toBeNull();
    cleanup();
    fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ item: page({ summaryLine: FULL, sentence: "" }) }) });
    render(<CompanyJob />);
    expect(await screen.findByRole("heading", { name: "Stack cartons on pallets" })).toBeInTheDocument();
    expect(screen.queryByRole("group", { name: SUMMARY_LINE_LABEL })).toBeNull();
  });
});

describe("the summary line on Find jobs", () => {
  it("puts the chips on a card that has one, beside its sentence, and nothing on one that has none", async () => {
    fetchMock.mockResolvedValueOnce({ ok: true, json: async () => ({ access, items: [
      card({ id: "a", headline: "Job A", sentence: SENTENCE, summaryLine: FULL }),
      card({ id: "b", headline: "Job B", sentence: "Move totes between racks." }),
    ] }) });
    render(<TaskBrowse />);
    const row = async (name: string) => (await screen.findByRole("heading", { name })).closest("li")!;
    const a = await row("Job A");
    expect(within(a).getByText(SENTENCE)).toBeVisible();
    expect(chipsOf(within(a).getByRole("group", { name: SUMMARY_LINE_LABEL }))).toEqual(["Stack", "sealed cartons", "conveyor", "pallet"]);
    expect(within(await row("Job B")).queryByRole("group", { name: SUMMARY_LINE_LABEL })).toBeNull();
    expect(screen.getAllByRole("listitem")).toHaveLength(2);
  });
});

describe("the summary line on the site's own page", () => {
  it("shows it under What companies read with one press that removes it", async () => {
    fetchMock.mockResolvedValueOnce({ ok: true, json: async () => ({ ok: true }) });
    const onChanged = vi.fn();
    render(<CompaniesReadYourWords view={{ sentence: { text: SENTENCE }, summary: { ...FULL, key: KEY } }} token="owner-token" onChanged={onChanged} />);
    const read = screen.getByRole("region", { name: "What companies read" });
    expect(within(read).getByText(`“${SENTENCE}”`)).toBeVisible();
    const group = within(read).getByRole("group", { name: SUMMARY_LINE_SITE_LABEL });
    expect(chipsOf(group)).toEqual(["Stack", "sealed cartons", "conveyor", "pallet"]);
    fireEvent.click(within(group).getByRole("button", { name: SUMMARY_LINE_REMOVE }));
    expect(await within(read).findByText(SUMMARY_LINE_REMOVED)).toBeVisible();
    expect(fetchMock).toHaveBeenCalledWith("/api/site-task-brief/owner-token/summary-line/remove", expect.objectContaining({ method: "POST",
      body: JSON.stringify({ key: KEY }) }));
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
    expect(within(read).queryByRole("group", { name: SUMMARY_LINE_SITE_LABEL })).toBeNull();
  });

  // Stress test lane F (2026-11-29), in the browser: the press refreshes the page's view, which then holds no summary,
  // so the confirmation went with the chips and the site saw nothing say its press worked.
  it("keeps the confirmation after the page's view is refreshed without the summary, until the sentence changes", async () => {
    fetchMock.mockResolvedValueOnce({ ok: true, json: async () => ({ ok: true }) });
    const onChanged = vi.fn();
    const { rerender } = render(<CompaniesReadYourWords view={{ sentence: { text: SENTENCE }, summary: { ...FULL, key: KEY } }}
      token="owner-token" onChanged={onChanged} />);
    fireEvent.click(screen.getByRole("button", { name: SUMMARY_LINE_REMOVE }));
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
    rerender(<CompaniesReadYourWords view={{ sentence: { text: SENTENCE } }} token="owner-token" onChanged={onChanged} />);
    const read = screen.getByRole("region", { name: "What companies read" });
    expect(within(read).getByRole("status")).toHaveTextContent(SUMMARY_LINE_REMOVED);
    expect(within(read).queryByRole("group", { name: SUMMARY_LINE_SITE_LABEL })).toBeNull();
    // A changed sentence is a new text: no note about the old one.
    rerender(<CompaniesReadYourWords view={{ sentence: { text: "Mop the floors." } }} token="owner-token" onChanged={onChanged} />);
    expect(screen.queryByText(SUMMARY_LINE_REMOVED)).toBeNull();
  });

  it("shows no summary beside words companies do not read yet, nor a malformed one", () => {
    render(<CompaniesReadYourWords view={{ sentence: { pending: true }, summary: { ...FULL, key: KEY } }} token="t" />);
    expect(screen.queryByRole("group", { name: SUMMARY_LINE_SITE_LABEL })).toBeNull();
    cleanup();
    render(<CompaniesReadYourWords view={{ sentence: { text: SENTENCE }, summary: { ...FULL, key: "nope" } }} token="t" />);
    expect(screen.queryByRole("group", { name: SUMMARY_LINE_SITE_LABEL })).toBeNull();
    expect(screen.getByText(`“${SENTENCE}”`)).toBeVisible();
  });
});
