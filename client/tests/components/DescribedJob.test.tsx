import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { AddVideoCard, DescribedAgreement, DescribedJobStatus, EMAIL_MY_LINK, LINK_HELD_LINE, LINK_SENT_LINE, MAIL_LINE, POSTED_LINE, PostedState,
  QuickTaps, STATUS_NO_COMPANY_LINE, StartProgress, TAPS_MAX, linkTryAgain, quickTapQuestions, sanitizeDescribedView } from "@/components/site/DescribedJob";
import { SITE_START_CONSENT_DESCRIBED_V7 } from "@/lib/siteStartConsent";
import { DECISION_JOB_FACT_KEYS } from "@/lib/jobFacts";

vi.mock("@/lib/csrf", () => ({ withCsrfHeader: async (headers: Record<string, string>) => ({ ...headers, "x-csrf-token": "t" }) }));

/**
 * A job posted by describing it (owner, 2026-11-29; spec 12): the three-dot progress, the quick taps as one focused step,
 * the posted state, the status chip with the one press it may owe, and "Add a video". No word says a video is required.
 */
describe("a described job's own pieces", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("shows three steps, the current one marked", () => {
    render(<StartProgress step={1} />);
    const steps = screen.getByRole("list", { name: "Step 2 of 3" });
    expect(within(steps).getAllByRole("listitem").map(item => item.textContent)).toEqual(["Describe", "A few taps", "Live"]);
    expect(within(steps).getAllByRole("listitem")[1]).toHaveAttribute("aria-current", "step");
  });

  it("asks at most eight questions: the kind's own and the three decision questions, none already answered", () => {
    const questions = quickTapQuestions("Palletizing", null);
    expect(questions.length).toBeLessThanOrEqual(TAPS_MAX);
    for (const key of DECISION_JOB_FACT_KEYS) expect(questions).toContain(key);
    expect(quickTapQuestions("Palletizing", { funding: "approved", updatedAtIso: "2026-11-29T10:00:00.000Z" })).not.toContain("funding");
  });

  it("asks one question per screen with large choices, saves a tap and moves on, and Skip for now leaves at once", async () => {
    const posts: Array<Record<string, unknown>> = [];
    vi.stubGlobal("fetch", vi.fn(async (_url: string, init?: RequestInit) => {
      posts.push(JSON.parse(String(init?.body)));
      return new Response(JSON.stringify({ ok: true, jobFacts: { weight: "5_15kg", updatedAtIso: "2026-11-29T10:00:00.000Z" } }), { status: 200 });
    }));
    const onDone = vi.fn();
    render(<QuickTaps token="tok" taskFamily="Material handling" facts={null} onDone={onDone} />);
    const first = screen.getByRole("heading", { level: 1 }).textContent;
    expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "1");
    const chips = within(screen.getByRole("group")).getAllByRole("button");
    expect(chips.map(chip => chip.textContent)).toContain("Not sure");
    fireEvent.click(chips[0]);
    await waitFor(() => expect(screen.getByRole("heading", { level: 1 }).textContent).not.toBe(first));
    expect(posts).toHaveLength(1);
    expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "2");
    fireEvent.click(screen.getByRole("button", { name: "Skip for now" }));
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it("puts focus on the next question after a tap, so a keyboard or screen reader stays on the step (stress test, 2026-11-29)", async () => {
    vi.stubGlobal("fetch", vi.fn(async () =>
      new Response(JSON.stringify({ ok: true, jobFacts: { weight: "5_15kg", updatedAtIso: "2026-11-29T10:00:00.000Z" } }), { status: 200 })));
    render(<QuickTaps token="tok" taskFamily="Material handling" facts={null} onDone={() => undefined} />);
    const first = screen.getByRole("heading", { level: 1 }).textContent;
    const chip = within(screen.getByRole("group")).getAllByRole("button")[0];
    chip.focus();
    fireEvent.click(chip);
    await waitFor(() => expect(screen.getByRole("heading", { level: 1 }).textContent).not.toBe(first));
    expect(screen.getByRole("heading", { level: 1 })).toHaveFocus();
  });

  it("puts focus on the posted state's heading when it replaces the taps (stress test, 2026-11-29)", () => {
    render(<PostedState view={{ posted: true, listed: false, waiting: "proof", askers: 0 }} onContinue={() => undefined} />);
    expect(screen.getByRole("heading", { level: 1, name: "Your job is saved." })).toHaveFocus();
  });

  it("ends in one clear state with a tick when posted, or the mail line while the emailed link is unopened", () => {
    const onContinue = vi.fn();
    const { unmount } = render(<PostedState view={{ posted: true, listed: true, askers: 0 }} onContinue={onContinue} />);
    expect(screen.getByRole("heading", { name: "Your job is posted." })).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "See my job" }));
    expect(onContinue).toHaveBeenCalled();
    unmount();
    render(<PostedState view={{ posted: true, listed: false, waiting: "proof", askers: 0 }} onContinue={onContinue} />);
    expect(screen.getByRole("heading", { name: "Your job is saved." })).toBeVisible();
    expect(screen.getByText(MAIL_LINE)).toBeVisible();
  });

  // Stress test, 2026-11-29 (lane A): with no deployment company approved yet, the end of the taps said "Approved
  // companies can see it." while the status under it said no approved company can see jobs yet.
  it("says no approved company can see jobs yet at the end of the taps when none can", () => {
    render(<PostedState view={{ posted: true, listed: true, askers: 0 }} noCompanyCanSee onContinue={() => undefined} />);
    expect(screen.getByRole("heading", { name: "Your job is posted." })).toBeVisible();
    expect(screen.getByText(STATUS_NO_COMPANY_LINE)).toBeVisible();
    expect(screen.queryByText(POSTED_LINE)).toBeNull();
  });

  it("says where the job stands in one chip and one line", () => {
    const { rerender } = render(<DescribedJobStatus token="tok" view={{ posted: true, listed: true, askers: 0 }} onChanged={() => undefined} />);
    expect(screen.getByTestId("described-status")).toHaveTextContent("LiveApproved companies can see your job.");
    rerender(<DescribedJobStatus token="tok" view={{ posted: true, listed: false, waiting: "proof", askers: 0 }} onChanged={() => undefined} />);
    expect(screen.getByTestId("described-status")).toHaveTextContent(`Check your email${MAIL_LINE}`);
    rerender(<DescribedJobStatus token="tok" view={{ posted: true, listed: false, waiting: "words", askers: 0 }} sentence="Call 512-555-0199"
      onChanged={() => undefined} />);
    expect(screen.getByTestId("described-status")).toHaveTextContent("Reword your job");
    expect(screen.getByRole("textbox", { name: "The job in one sentence" })).toHaveValue("Call 512-555-0199");
    expect(document.body).not.toHaveTextContent(/video is required|required/i);
  });

  it("offers v7 to an older no-video job: the sentence beside the one button, and its version sent", async () => {
    const posts: Array<{ url: string; body: unknown }> = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
      posts.push({ url, body: JSON.parse(String(init?.body)) });
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    }));
    const onChanged = vi.fn();
    render(<DescribedAgreement token="tok" onChanged={onChanged} />);
    expect(screen.getByText(SITE_START_CONSENT_DESCRIBED_V7)).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Post my job" }));
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
    expect(posts).toEqual([{ url: "/api/site-task-brief/tok/description-consent", body: { statementVersion: "2026-11-29.v7" } }]);
  });

  it("shows the Add a video card with a camera, one line, and how many companies asked", () => {
    const onAdd = vi.fn();
    const { rerender } = render(<AddVideoCard askers={0} onAdd={onAdd} />);
    const card = screen.getByTestId("add-video-card");
    expect(card).toHaveTextContent("Add a videoShow companies the job. About 30 seconds on your phone.");
    expect(card).not.toHaveTextContent(/asked/);
    rerender(<AddVideoCard askers={2} onAdd={onAdd} />);
    expect(card).toHaveTextContent("2 companies asked to see it.");
    fireEvent.click(within(card).getByRole("button", { name: "Add a video" }));
    expect(onAdd).toHaveBeenCalled();
  });

  it("reads the server's view defensively", () => {
    expect(sanitizeDescribedView(null)).toBeNull();
    expect(sanitizeDescribedView({ posted: true, listed: false, waiting: "elsewhere", askers: -1 })).toEqual({ posted: true, listed: false, askers: 0,
      videoReceived: false });
  });

  it("a job whose link was not emailed says so plainly and offers Email me my link, which respects the daily limit (decision 7)", async () => {
    const view = sanitizeDescribedView({ posted: true, listed: false, waiting: "proof", askers: 0, linkEmailHeld: true })!;
    expect(view.linkEmailHeld).toBe(true);
    const answers = [new Response(JSON.stringify({ ok: false, code: "link_email_daily_limit", retryAfterSeconds: 7200 }), { status: 429 }),
      new Response(JSON.stringify({ ok: true }), { status: 202 })];
    const urls: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string) => { urls.push(url); return answers.shift()!; }));
    const onChanged = vi.fn();
    const { unmount } = render(<DescribedJobStatus token="tok" view={view} onChanged={onChanged} />);
    expect(screen.getByText(LINK_HELD_LINE)).toBeVisible();
    expect(screen.queryByText(MAIL_LINE)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: EMAIL_MY_LINK }));
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent(linkTryAgain(7200)));
    fireEvent.click(screen.getByRole("button", { name: EMAIL_MY_LINK }));
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent(LINK_SENT_LINE));
    expect(urls).toEqual(["/api/site-task-brief/tok/fresh-link", "/api/site-task-brief/tok/fresh-link"]);
    expect(onChanged).toHaveBeenCalled();
    unmount();
    // The end of the quick taps says the same, with the same button: never "Open the link we emailed you".
    render(<PostedState token="tok" view={view} onContinue={vi.fn()} />);
    expect(screen.getByText(LINK_HELD_LINE)).toBeVisible();
    expect(screen.queryByText(MAIL_LINE)).toBeNull();
    expect(screen.getByRole("button", { name: EMAIL_MY_LINK })).toBeVisible();
    expect(linkTryAgain(30)).toMatch(/Try again/);
  });
});
