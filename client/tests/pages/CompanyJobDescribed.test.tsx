import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CompanyJobPage } from "@/types/taskBrowse";
import { COMPANY_RESPONSE_STATEMENT, COMPANY_RESPONSE_STATEMENT_VERSION } from "@/lib/companyResponses";

/**
 * A described job on the company's page (owner, 2026-11-29; spec 12): where the video would be, a quiet panel with a
 * camera, "No video yet" and "Ask for a video"; one press, then the date. No simulation is offered on a job with no video.
 */
const auth = vi.hoisted(() => ({ loading: false, currentUser: { uid: "u1", email: "team@example.test" } as null | { uid: string; email: string } }));
vi.mock("@/contexts/AuthContext", () => ({ useOptionalAuth: () => auth, useAuth: () => auth }));
vi.mock("@/lib/firebaseAuthHeaders", () => ({ withFirebaseAuthHeaders: async (user: unknown, headers: Record<string, string> = {}) =>
  user ? { ...headers, Authorization: "Bearer test-token" } : headers }));
vi.mock("@/lib/csrf", () => ({ withCsrfHeader: async (headers: Record<string, string>) => ({ ...headers, "X-CSRF-Token": "local-test" }) }));
vi.mock("wouter", () => ({ useParams: () => ({ jobId: "job-1" }), Link: ({ href, children, className }: { href: string; children: unknown; className?: string }) =>
  <a href={href} className={className}>{children as never}</a> }));
vi.mock("@/components/blueprint/app/AppShell", () => ({ AppShell: ({ children }: { children: unknown }) => <main>{children as never}</main> }));

const { default: CompanyJob } = await import("@/pages/CompanyJob");

const item = (overrides: Partial<CompanyJobPage> = {}): CompanyJobPage => ({
  schemaVersion: "company_job_page.v1", id: "job-1", title: "Carton palletizing opportunity", taskFamily: "Pallet handling",
  headline: "Stack cartons on pallets", headlineFacts: [], fitSummary: [], simulationStatus: null, visitMustConfirm: [], aboutSite: [],
  publishedAtIso: "2026-11-29T10:00:00.000Z", sentence: "Stack cartons onto the pallet.", jobFacts: [], country: "Austin, Texas, United States",
  video: { state: "none" }, described: true, videoAsk: { askedAtIso: null }, simulation: { state: "not_finished" },
  simulationDownload: { state: "not_finished" }, myAnswer: null, packetFacts: null,
  responseStatement: { version: COMPANY_RESPONSE_STATEMENT_VERSION, text: COMPANY_RESPONSE_STATEMENT }, ...overrides });
const fetchMock = vi.fn();
beforeEach(() => { fetchMock.mockReset(); vi.stubGlobal("fetch", fetchMock); });

describe("a described job on the company's page", () => {
  it("shows No video yet with Ask for a video, one press, then the date, and offers no simulation", async () => {
    fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ item: item() }) })
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ ok: true, already: false, askedAtIso: "2026-11-29T12:00:00.000Z" }) })
      .mockResolvedValue({ ok: true, status: 200, json: async () => ({ item: item({ videoAsk: { askedAtIso: "2026-11-29T12:00:00.000Z" } }) }) });
    render(<CompanyJob />);
    const panel = await screen.findByTestId("no-video-yet");
    expect(panel).toHaveTextContent("No video yet");
    // Only the first company's ask emails the site; a later one only counts on the site's page (`videoAsks.ts`), so the
    // line promises no email (stress test 2026-11-29, lane J).
    expect(within(panel).getByText("We tell the site. You hear when it adds one.")).toBeVisible();
    expect(panel).not.toHaveTextContent(/We email the site/);
    expect(screen.queryByRole("button", { name: /Ask for a simulation/ })).toBeNull();
    expect(screen.queryByRole("region", { name: "Simulation of the site" })).toBeNull();
    fireEvent.click(within(panel).getByRole("button", { name: "Ask for a video" }));
    expect(await within(panel).findByText("You asked on November 29.")).toBeVisible();
    const [url, init] = fetchMock.mock.calls[1] as [string, RequestInit];
    expect(url).toBe("/api/site-worlds/jobs/job-1/video-ask");
    expect(init.method).toBe("POST");
    await waitFor(() => expect(within(panel).queryByRole("button", { name: "Ask for a video" })).toBeNull());
  });

  // Stress test lane D (2026-11-29; finding D-10): pressed on a page opened before the site's video arrived, the company is
  // told the video is in, and its page reads the job again (and then shows the video panel as it is now).
  it.each([["video_in", "The site added a video."], ["video_preparing", "The video is being prepared."]])(
    "says %s in the server's words and reads the job again", async (code, words) => {
      fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ item: item() }) })
        .mockResolvedValueOnce({ ok: false, status: 409, json: async () => ({ error: words, code }) })
        .mockResolvedValue({ ok: true, status: 200, json: async () => ({ item: item({ video: { state: "preparing" }, videoAsk: undefined }) }) });
      render(<CompanyJob />);
      const panel = await screen.findByTestId("no-video-yet");
      fireEvent.click(within(panel).getByRole("button", { name: "Ask for a video" }));
      await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(3));
      expect((fetchMock.mock.calls[2] as [string])[0]).toContain("/api/site-worlds/jobs/job-1");
      expect(await screen.findByText("The video is being prepared.")).toBeVisible();
      expect(screen.queryByTestId("no-video-yet")).toBeNull();
      expect(screen.queryByText("This job is not open for that any more.")).toBeNull();
    });

  // Owner, 2026-12-02: while the video is being prepared the page reads the job again on its own, so the video (or the line
  // saying it could not be prepared) appears without a reload; the copy that will not come is said for good, with what next.
  it("reads the job again while the video is being prepared, and says when it could not be prepared, with what the company can do", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ item: item({ video: { state: "preparing" }, videoAsk: undefined }) }) })
        .mockResolvedValue({ ok: true, status: 200, json: async () => ({ item: item({ video: { state: "not_prepared" }, videoAsk: undefined }) }) });
      render(<CompanyJob />);
      await vi.waitFor(() => expect(screen.getByText("The video is being prepared.")).toBeVisible());
      expect(fetchMock).toHaveBeenCalledTimes(1);
      await act(async () => { await vi.advanceTimersByTimeAsync(60_000); });
      await vi.waitFor(() => expect(screen.getByText("The site's video could not be prepared.")).toBeVisible());
      expect(fetchMock).toHaveBeenCalledTimes(2);
      expect(screen.getByText("You can still answer from the site's description.")).toBeVisible();
      expect(screen.queryByText("The video is being prepared.")).toBeNull();
      expect(screen.queryByTestId("no-video-yet")).toBeNull();
      // Settled: it is not read again for the video.
      await act(async () => { await vi.advanceTimersByTimeAsync(120_000); });
      expect(fetchMock).toHaveBeenCalledTimes(2);
    } finally { vi.useRealTimers(); }
  });

  // Stress test, 2026-11-29 (finding C-1): a job opened from Find jobs with "Has a video" on went back to the whole list.
  it("keeps Find jobs' filters, Has a video among them, on Back to jobs", async () => {
    const site = `s-${"a".repeat(32)}`;
    window.history.replaceState(null, "", `/jobs/job-1?from=${encodeURIComponent(`q=pallet&video=1&site=${site}`)}`);
    try {
      fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ item: item() }) });
      render(<CompanyJob />);
      await screen.findByTestId("no-video-yet");
      expect(screen.getByRole("link", { name: "Back to jobs" }))
        .toHaveAttribute("href", `/contact/robot-team?q=pallet&video=1&site=${site}#job-job-1`);
    } finally { window.history.replaceState(null, "", "/"); }
  });
});

// Owner, 2026-11-30: a site describes its job as fully as it likes (up to 5,000 characters). A long description is shown
// whole on the company's page under its heading, folded after about six lines with "Show the whole description", never cut
// silently: every word is in the page (a screen reader and find in page read all of it), and the press is a real button
// that says whether it is open and which text it opens.
describe("a long description on the company's page", () => {
  const LONG = Array.from({ length: 30 }, (_, index) =>
    `Line ${index + 1}: pick up each sealed carton from the end of the conveyor and stack it on the pallet, labels out.`).join("\n");

  it("is in the page whole, folded after about six lines, and opens and closes with one button", async () => {
    fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ item: item({ sentence: LONG }) }) });
    render(<CompanyJob />);
    const theJob = await screen.findByRole("region", { name: "The job" });
    expect(within(theJob).getByRole("heading", { level: 2, name: "The job, in the site's words" })).toBeVisible();
    const words = theJob.querySelector("blockquote")!;
    // Every word, in its order, nothing cut.
    expect(words.textContent).toBe(LONG);
    expect(words).toHaveClass("company-job-description-folded");
    const toggle = within(theJob).getByRole("button", { name: "Show the whole description" });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(toggle).toHaveAttribute("aria-controls", words.id);
    expect(words.id).toBeTruthy();
    fireEvent.click(toggle);
    expect(words).not.toHaveClass("company-job-description-folded");
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(toggle).toHaveTextContent("Show less");
    expect(words.textContent).toBe(LONG);
    fireEvent.click(toggle);
    expect(words).toHaveClass("company-job-description-folded");
    expect(toggle).toHaveAttribute("aria-expanded", "false");
  });

  it("shows a short description as it is, with no button", async () => {
    fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ item: item() }) });
    render(<CompanyJob />);
    const theJob = await screen.findByRole("region", { name: "The job" });
    expect(theJob.querySelector("blockquote")!.textContent).toBe("Stack cartons onto the pallet.");
    expect(within(theJob).queryByRole("button", { name: /Show the whole description|Show less/ })).toBeNull();
  });
});

// Owner, 2026-12-01: "a job without a video shows no picture" — the company's page shows the card's drawing, and the lines
// under its title say one date, one way, from the title's own edge.
describe("a described job's header on the company's page", () => {
  it("shows the same drawing as its Find jobs card, labelled as one, beside its title", async () => {
    fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ item: item() }) });
    const { container } = render(<CompanyJob />);
    await screen.findByTestId("no-video-yet");
    const head = container.querySelector(".company-job-head")!;
    expect(within(head as HTMLElement).getByRole("heading", { level: 1, name: "Stack cartons on pallets" })).toBeVisible();
    const drawing = within(head as HTMLElement).getByRole("img", { name: "Job illustration: palletizing" });
    // The card's own rule picks it (`jobIllustrationKind`): a pallet job's drawing, never a photo.
    expect(drawing).toHaveAttribute("data-kind", "palletizing");
    expect(head).toHaveTextContent("Job illustration · not a site photo");
    expect(head.querySelector("img")).toBeNull();
  });

  it("says the day once: \"Posted …\" in the Validated line, never \"Shared …\" beside it, and the date alone without that line", async () => {
    fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ item: item({
      validated: { emailVerified: true, answered: 0, video: false } }) }) });
    const { container, unmount } = render(<CompanyJob />);
    await screen.findByTestId("no-video-yet");
    const head = container.querySelector(".company-job-head") as HTMLElement;
    expect(head).not.toHaveTextContent(/Shared /);
    expect(within(head).getByRole("list", { name: "Validated" })).toHaveTextContent(/Posted (today|yesterday|\d+ (days|months) ago)/);
    expect(head.textContent!.match(/Posted/g)).toHaveLength(1);
    unmount();
    fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ item: item() }) });
    const second = render(<CompanyJob />);
    await screen.findByTestId("no-video-yet");
    const meta = second.container.querySelector(".company-job-head .opportunity-meta") as HTMLElement;
    expect(meta).toHaveTextContent("Posted Nov 29, 2026");
    expect(meta).not.toHaveTextContent(/Shared /);
  });
});
