import { StrictMode } from "react";
import { JOB_CARD_ONLY_LINE } from "@/lib/olderJobCard";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { PRIVACY_VERSION, TERMS_VERSION } from "@/lib/legalAcceptance";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CompanyJobPage } from "@/types/taskBrowse";
import { COMPANY_RESPONSE_STATEMENT, COMPANY_RESPONSE_STATEMENT_VERSION, estimateInWords } from "@/lib/companyResponses";
import { CompanySignInLinkFailure } from "@/lib/companySignInLink";
import { setSimulationOnForTests } from "@/lib/simulationRequest";

/**
 * The company's page for one job (package E, E3 and E5): the site's sentence, its answers, the country, the video
 * (or "The video is being prepared."), the simulation link, and the answer form with the recorded line. No first look
 * and no tested answer (owner, 2026-11-25: the page is cut to whether the company applies).
 */
const auth = vi.hoisted(() => ({ loading: false, currentUser: { uid: "u1", email: "team@example.test" } as null | { uid: string; email: string } }));
vi.mock("@/contexts/AuthContext", () => ({ useOptionalAuth: () => auth }));
// The account's sign-in as a marker header, so a test can see which requests carry it.
vi.mock("@/lib/firebaseAuthHeaders", () => ({ withFirebaseAuthHeaders: async (user: unknown, headers: Record<string, string> = {}) =>
  user ? { ...headers, Authorization: "Bearer test-token" } : headers }));
vi.mock("@/lib/csrf", () => ({ withCsrfHeader: async (headers: Record<string, string>) => ({ ...headers, "X-CSRF-Token": "local-test" }) }));
vi.mock("wouter", () => ({ useParams: () => ({ jobId: "job-1" }) }));
const linkSignIn = vi.hoisted(() => vi.fn());
vi.mock("@/lib/companySignInLink", async (actual) => ({ ...(await actual<typeof import("@/lib/companySignInLink")>()),
  signInWithCompanyLink: linkSignIn }));

const { default: CompanyJob, SITE_ANSWERS_HINT, typedEstimate, ESTIMATE_INVALID, DECLINED_COMPANY_LINE, SAVED_FILE_URL_REVOKE_DELAY_MS } = await import("@/pages/CompanyJob");
const { JOB_SUMMARY_DOWNLOAD_LABEL, JOB_SUMMARY_UNAVAILABLE } = await import("@/lib/companyJobPage");

const item = (overrides: Partial<CompanyJobPage> = {}): CompanyJobPage => ({
  schemaVersion: "company_job_page.v1", id: "job-1", title: "Carton palletizing opportunity", taskFamily: "Pallet handling",
  headline: "Stack cartons on pallets", headlineFacts: ["Two shifts"],
  fitSummary: [{ key: "object", label: "Object", value: "cartons", state: "from_video" },
    { key: "weight", label: "Weight", value: "5 to 15 kg (11 to 33 lb)", state: "stated" },
    { key: "perHour", label: "Times an hour", value: null, state: "not_stated", estimateBelow: true },
    { key: "hours", label: "Hours a day", value: "Two shifts", state: "stated" },
    { key: "timing", label: "When", value: null, state: "unsure" }],
  simulationStatus: null,
  visitMustConfirm: ["How pallets arrive, where they are staged and how full ones leave."],
  aboutSite: ["You get the site's name and contact details when you both agree to meet."],
  publishedAtIso: "2026-11-12T10:00:00.000Z", sentence: "Stack 12 kg cartons onto the pallet. Call [removed]",
  jobFacts: ["Weight: 5 to 15 kg (11 to 33 lb)"], country: "United States",
  video: { state: "ready", url: "/api/company-media/jobs/job-1/video.mp4?x=1", width: 1280, height: 720, durationSeconds: 4 },
  simulation: { state: "ready", viewerUrl: "/splat-viewer/index.html?content=x" }, simulationDownload: { state: "not_finished" }, myAnswer: null,
  packetFacts: { object: ["Starts: about 54 cm above the floor."], measured: ["Registration residual: 8 cm."],
    estimated: ["Weight: about 3.1 kg (0.34 to 28 kg). An estimate, not weighed."] },
  responseStatement: { version: COMPANY_RESPONSE_STATEMENT_VERSION, text: COMPANY_RESPONSE_STATEMENT }, ...overrides });
/** The response section's first line: what the company did, its card's tag first (C-13), or the introduction (C-2). */
async function responseLine() {
  const respond = await screen.findByRole("region", { name: "Your response" });
  const line = respond.querySelector(".company-response-status");
  expect(line, "the response section's status line").not.toBeNull();
  expect(line!.querySelector(".company-response-tag")).not.toBeNull();
  return line as HTMLElement;
}
const fetchMock = vi.fn();
// The company's own offer, read once when Apply is chosen (owner, 2026-11-30; C-12): none here, answered apart from the job's
// own calls so each test reads those in order (`CompanyApplyFromOffer.test.tsx` covers a published one).
const NO_OFFER = { ok: true, status: 200, json: async () => ({ offer: null }) };
beforeEach(() => { fetchMock.mockReset(); vi.stubGlobal("fetch", (url: string, init?: RequestInit) =>
  url === "/api/site-worlds/pilot-offer" ? Promise.resolve(NO_OFFER) : fetchMock(url, init));
  auth.currentUser = { uid: "u1", email: "team@example.test" }; });

// Most of these read the page's simulation parts, switched off by default (owner, 2026-12-24); the signed-out visitor's
// page below is pinned as it reads by default.
beforeEach(() => setSimulationOnForTests(true));

describe("the company's page for one job", () => {
  it("shows the packet's parts and sends an answer with the recorded line", async () => {
    fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ item: item() }) });
    render(<CompanyJob />);
    // The title is built from the job's facts, not the category.
    expect(await screen.findByRole("heading", { name: "Stack cartons on pallets" })).toBeInTheDocument();
    expect(screen.getByText("Two shifts", { selector: ".opportunity-meta span" })).toBeInTheDocument();
    const account = within(screen.getByRole("navigation", { name: "Account" }));
    expect(account.queryByRole("link", { name: "Sign in" })).toBeNull();
    expect(account.getByRole("link", { name: "Settings" })).toHaveAttribute("href", "/settings");
    expect(fetchMock.mock.calls[0][0]).toBe("/api/site-worlds/jobs/job-1");
    expect(screen.getByText("Stack 12 kg cartons onto the pallet. Call [removed]")).toBeInTheDocument();
    // At a glance: each question as a field, the skipped ones said, never dropped.
    const glance = within(screen.getByLabelText("The site's answers"));
    expect(glance.getByText("Weight").nextElementSibling).toHaveTextContent("5 to 15 kg (11 to 33 lb)");
    expect(glance.getByText("Times an hour").nextElementSibling).toHaveTextContent("Not stated · Fullshift's estimate is below");
    expect(glance.getByText("When").nextElementSibling).toHaveTextContent("Not sure");
    expect(glance.getByText("Object").nextElementSibling).toHaveTextContent("cartons (from the video)");
    expect(screen.getByText(/United States/)).toBeInTheDocument();
    const video = screen.getByLabelText("The site's video, without sound") as HTMLVideoElement;
    expect(video.getAttribute("src")).toBe("/api/company-media/jobs/job-1/video.mp4?x=1");
    expect(video.getAttribute("controlsList")).toContain("nodownload");
    // The simulation is opened from the top, beside the download, so a company sees it without downloading anything, in
    // the same tab (its viewer has the way back to this job); once, not again below the form (owner, 2026-11-25).
    const top = screen.getByRole("link", { name: "View the simulation" });
    expect(top).toHaveAttribute("href", "/splat-viewer/index.html?content=x");
    expect(top).not.toHaveAttribute("target");
    expect(top.closest(".company-job-actions")).not.toBeNull();
    expect(screen.getAllByRole("link", { name: /View the simulation/ })).toHaveLength(1);
    // What the video shows of the object and how sure each figure is, beside the site's own unchecked answers.
    expect(screen.getByText(SITE_ANSWERS_HINT)).toBeInTheDocument();
    expect(within(screen.getByRole("list", { name: "The object and where it goes" })).getByText("Starts: about 54 cm above the floor.")).toBeInTheDocument();
    expect(within(screen.getByRole("list", { name: "Measured" })).getByText("Registration residual: 8 cm.")).toBeInTheDocument();
    expect(within(screen.getByRole("list", { name: "Estimated" })).getByText(/An estimate, not weighed/)).toBeInTheDocument();
    // What a first visit must still confirm for this kind of job, and the site's identity rule.
    expect(within(screen.getByRole("list", { name: "What a visit must confirm" }))
      .getByText("How pallets arrive, where they are staged and how full ones leave.")).toBeInTheDocument();
    expect(within(screen.getByRole("list", { name: "About the site" })).getByText(/when you both agree to meet/)).toBeInTheDocument();
    expect(screen.queryByText(/does not show/)).toBeNull();
    // The page ends with the form: nothing of the job sits after it (owner, 2026-11-25: what sat below it was missed).
    const respond = screen.getByRole("region", { name: "Your response" });
    for (const part of ["The video", "The object and how sure we are", "A visit must confirm"])
      expect(screen.getByRole("region", { name: part }).compareDocumentPosition(respond) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(respond.nextElementSibling).toBeNull();
    expect(screen.queryByRole("link", { name: /download/i })).toBeNull();

    const form = screen.getByRole("form", { name: "Your response" });
    expect(within(form).getByText(COMPANY_RESPONSE_STATEMENT)).toBeInTheDocument();
    // Apply, Not a fit and Need more details: no tested answer (owner, 2026-11-25).
    expect(within(form).getAllByRole("radio").map(radio => radio.getAttribute("value"))).toEqual(["interested", "declined", "needs_something"]);
    // Nothing is chosen for the company: a first answer starts empty and the browser asks for one.
    for (const radio of within(form).getAllByRole("radio")) { expect(radio).not.toBeChecked(); expect(radio).toBeRequired(); }
    fetchMock.mockResolvedValueOnce({ ok: true, json: async () => ({ ok: true, nextAction: "Your answer is saved." }) });
    fireEvent.click(within(form).getByLabelText("Need more details"));
    fireEvent.change(within(form).getByRole("textbox", { name: "What details would help you decide?" }), { target: { value: "A second gripper." } });
    fireEvent.submit(form);
    await waitFor(() => expect(within(form).getByRole("status")).toHaveTextContent("Your answer is saved."));
    const [path, init] = fetchMock.mock.calls[1] as [string, RequestInit];
    expect(path).toBe("/api/site-worlds/tasks/job-1/interest");
    expect(JSON.parse(String(init.body))).toEqual({ state: "needs_something", inputs: "A second gripper.",
      statementVersion: COMPANY_RESPONSE_STATEMENT_VERSION });
  });

  // Finding H-15 (owner, 2026-11-29): a company's note typed and not sent was lost on a reload. It is kept for the tab
  // (sessionStorage) until it is sent, and a sent note leaves no draft.
  it("keeps an unsent note across a reload of the tab, and drops the draft once the note is sent", async () => {
    window.sessionStorage.clear();
    fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ item: item() }) });
    const first = render(<CompanyJob />);
    let form = await screen.findByRole("form", { name: "Your response" });
    fireEvent.click(within(form).getByLabelText("Apply"));
    fireEvent.change(within(form).getByRole("textbox", { name: "How would you handle this job?" }), { target: { value: "We stack cartons daily." } });
    first.unmount();
    fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ item: item() }) });
    render(<CompanyJob />);
    form = await screen.findByRole("form", { name: "Your response" });
    expect(within(form).getByRole("textbox", { name: "Note to the site" })).toHaveValue("We stack cartons daily.");
    fetchMock.mockResolvedValueOnce({ ok: true, json: async () => ({ ok: true, nextAction: "Your answer is saved." }) });
    fireEvent.click(within(form).getByLabelText("Apply"));
    fireEvent.submit(form);
    await waitFor(() => expect(within(form).getByRole("status")).toHaveTextContent("Your answer is saved."));
    expect(Object.keys(window.sessionStorage).filter(key => key.includes("job-1"))).toEqual([]);
  });

  // A draft belongs to the account that typed it: the next company to sign in in this tab starts from its own record.
  it("shows a company's unsent note to that company only", async () => {
    window.sessionStorage.clear();
    const page = async () => {
      fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ item: item() }) });
      const view = render(<CompanyJob />);
      const form = await screen.findByRole("form", { name: "Your response" });
      fireEvent.click(within(form).getByLabelText("Apply"));
      return { view, note: within(form).getByRole("textbox", { name: "How would you handle this job?" }) };
    };
    const first = auth.currentUser!;
    const typed = await page();
    fireEvent.change(typed.note, { target: { value: "Our private words." } });
    typed.view.unmount();
    auth.currentUser = { ...first, uid: "another-company" };
    const other = await page();
    expect(other.note).toHaveValue("");
    other.view.unmount();
    auth.currentUser = first;
    expect((await page()).note).toHaveValue("Our private words.");
  });

  // A review of PR #1437: a rule the site gave that is not shown yet is never said as "the site has not said".
  it("says the site's rule for done can't be shown yet, and that a reply held at a limit can't be shown", async () => {
    fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ item: item({ successRulePending: true,
      clarification: { question: "How tall is the pallet?", answer: null, limitReached: true } }) }) });
    render(<CompanyJob />);
    expect(await screen.findByText("What counts as done can't be shown right now.")).toBeInTheDocument();
    expect(screen.queryByText(/has not said what counts as done/)).toBeNull();
    expect(screen.getByText("The site replied, but its reply can't be shown: we reached a limit on checking words for names and contact details."))
      .toBeInTheDocument();
    expect(screen.queryByText(/You can read it here once/)).toBeNull();
  });

  it("tells the company when the site is asked to reply to its question, and when that date has passed", async () => {
    fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ item: item({
      pendingQuestion: { askedAtIso: "2998-12-31T10:00:00.000Z", replyByIso: "2999-01-03T10:00:00.000Z", reminded: false } }) }) });
    const { unmount } = render(<CompanyJob />);
    expect(await screen.findByText("You asked on December 31, 2998. The site is asked to reply by January 3, 2999.")).toBeInTheDocument();
    unmount();
    fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ item: item({
      pendingQuestion: { askedAtIso: "2026-11-12T10:00:00.000Z", replyByIso: "2026-11-15T10:00:00.000Z", reminded: true } }) }) });
    render(<CompanyJob />);
    expect(await screen.findByText("The site has not replied yet. Its reply date was November 15, 2026, and we reminded it.")).toBeInTheDocument();
  });

  it("sends an application at a glance, with an optional estimate in the unit of how the company charges", async () => {
    fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ item: item() }) });
    render(<CompanyJob />);
    const form = await screen.findByRole("form", { name: "Your response" });
    fireEvent.click(within(form).getByLabelText("Apply"));
    fireEvent.change(within(form).getByRole("textbox", { name: "How would you handle this job?" }), { target: { value: "Two picking arms on the line." } });
    const glance = within(form).getByRole("group", { name: "Your application at a glance" });
    fireEvent.change(within(glance).getByLabelText("How you charge"), { target: { value: "subscription" } });
    expect(within(glance).getByText("Estimate, in US dollars a month")).toBeVisible();
    fireEvent.change(within(glance).getByLabelText("From"), { target: { value: "12,000" } });
    fireEvent.change(within(glance).getByLabelText("To"), { target: { value: "$18000" } });
    fireEvent.change(within(glance).getByLabelText("Similar jobs you have done"), { target: { value: "6_20" } });
    fireEvent.change(within(glance).getByLabelText("What a visit must confirm"), { target: { value: "Conveyor height." } });
    fetchMock.mockResolvedValueOnce({ ok: true, json: async () => ({ ok: true, nextAction: "Saved." }) });
    fireEvent.submit(form);
    await waitFor(() => expect(within(form).getByRole("status")).toHaveTextContent("Saved."));
    expect(JSON.parse(String((fetchMock.mock.calls[1] as [string, RequestInit])[1].body)).details).toEqual({
      chargeModel: "subscription", estimate: { lowUsd: 12000, highUsd: 18000 }, similarJobs: "6_20", visitMustConfirm: "Conveyor height." });
  });

  // Stress test round 2, 2026-11-24: the estimate's ends named no unit to a screen reader, the visit field had no hint,
  // and a refused field was neither marked nor focused.
  it("names each estimate end's unit and the visit field's hint, and marks, focuses and scrolls to a refused field", async () => {
    const scrolled = vi.fn();
    Element.prototype.scrollIntoView = scrolled;
    fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ item: item() }) });
    render(<CompanyJob />);
    const form = await screen.findByRole("form", { name: "Your response" });
    fireEvent.click(within(form).getByLabelText("Apply"));
    fireEvent.change(within(form).getByRole("textbox", { name: "How would you handle this job?" }), { target: { value: "Two picking arms on the line." } });
    const glance = within(form).getByRole("group", { name: "Your application at a glance" });
    fireEvent.change(within(glance).getByLabelText("How you charge"), { target: { value: "per_hour" } });
    const from = within(glance).getByLabelText("From"), to = within(glance).getByLabelText("To");
    const visit = within(glance).getByLabelText("What a visit must confirm");
    expect(from).toHaveAccessibleDescription(/^Estimate, in US dollars an hour Estimate before a site visit\. Not a quote\./);
    expect(to).toHaveAccessibleDescription(/^Estimate, in US dollars an hour/);
    expect(visit).toHaveAccessibleDescription(/^What you would need to see at the site before you commit/);
    // A comma decimal: refused, the From field marked, focused and scrolled to.
    fireEvent.change(from, { target: { value: "0,35" } });
    fireEvent.submit(form);
    await waitFor(() => expect(from).toHaveAttribute("aria-invalid", "true"));
    expect(document.activeElement).toBe(from);
    expect(scrolled).toHaveBeenCalled();
    expect(from).toHaveAccessibleDescription(/Enter the estimate in US dollars/);
    expect(to).not.toHaveAttribute("aria-invalid");
    // Only "To" fails on its own: it is the one marked. Typing in it clears the mark.
    fireEvent.change(from, { target: { value: "45" } });
    fireEvent.change(to, { target: { value: "20000" } });
    fireEvent.submit(form);
    await waitFor(() => expect(to).toHaveAttribute("aria-invalid", "true"));
    expect(from).not.toHaveAttribute("aria-invalid");
    expect(document.activeElement).toBe(to);
    fireEvent.change(to, { target: { value: "60" } });
    expect(to).not.toHaveAttribute("aria-invalid");
    // A refusal from the server names its field: the visit note.
    fireEvent.change(visit, { target: { value: "Floor load" } });
    fetchMock.mockResolvedValueOnce({ ok: false, status: 400, json: async () => ({ error: "Keep what a visit must confirm short.",
      field: "visitMustConfirm" }) });
    fireEvent.submit(form);
    await waitFor(() => expect(visit).toHaveAttribute("aria-invalid", "true"));
    expect(document.activeElement).toBe(visit);
  });

  // Review of #1426: an estimate hidden by changing how the company charges never blocks the application.
  it("leaves out an estimate hidden by changing how the company charges, and still applies", async () => {
    fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ item: item() }) });
    render(<CompanyJob />);
    const form = await screen.findByRole("form", { name: "Your response" });
    fireEvent.click(within(form).getByLabelText("Apply"));
    fireEvent.change(within(form).getByRole("textbox", { name: "How would you handle this job?" }), { target: { value: "Two picking arms on the line." } });
    const glance = within(form).getByRole("group", { name: "Your application at a glance" });
    fireEvent.change(within(glance).getByLabelText("How you charge"), { target: { value: "per_hour" } });
    fireEvent.change(within(glance).getByLabelText("From"), { target: { value: "40" } });
    fireEvent.change(within(glance).getByLabelText("To"), { target: { value: "30" } });
    fireEvent.change(within(glance).getByLabelText("How you charge"), { target: { value: "undecided" } });
    expect(within(glance).queryByLabelText("From")).toBeNull();
    fetchMock.mockResolvedValueOnce({ ok: true, json: async () => ({ ok: true, nextAction: "Saved." }) });
    fireEvent.submit(form);
    await waitFor(() => expect(within(form).getByRole("status")).toHaveTextContent("Saved."));
    expect(JSON.parse(String((fetchMock.mock.calls[1] as [string, RequestInit])[1].body)).details).toEqual({ chargeModel: "undecided" });
  });

  // Stress test, 2026-11-24: an estimate under a dollar, or written with cents, could not be entered.
  it("reads an estimate in dollars and cents, low to high, and refuses one it cannot read", () => {
    expect(typedEstimate("per_hour", "", "")).toBeNull();
    expect(typedEstimate("per_hour", "30", "")).toEqual({ lowUsd: 30, highUsd: 30 });
    expect(typedEstimate("purchase", "$120,000", "150000")).toEqual({ lowUsd: 120000, highUsd: 150000 });
    expect(typedEstimate("per_hour", "12.5", "20")).toEqual({ lowUsd: 12.5, highUsd: 20 });
    expect(typedEstimate("per_hour", "$45.00", "$60.00")).toEqual({ lowUsd: 45, highUsd: 60 });
    expect(typedEstimate("per_task", "0.35", ".50")).toEqual({ lowUsd: 0.35, highUsd: 0.5 });
    expect(typedEstimate("purchase", "１２００", "")).toEqual({ lowUsd: 1200, highUsd: 1200 });
    expect(typedEstimate("purchase", "150000", "120000")).toBe("invalid");
    // More than two decimals, a comma that does not group thousands, a range in one box, a shorthand: never guessed.
    for (const [low, high] of [["0.355", ""], ["0,35", ""], ["1,2", ""], ["45-60", ""], ["12k", "18k"], ["0", ""], ["0.001", ""], ["100,000,001", ""]])
      expect(typedEstimate("per_task", low, high), `${low}..${high}`).toBe("invalid");
    expect(typedEstimate("undecided", "10", "20")).toBe("invalid");
    expect(typedEstimate(undefined, "10", "20")).toBe("invalid");
    expect(ESTIMATE_INVALID).not.toMatch(/whole dollars/);
  });

  it("says an estimate with cents as dollars and cents, at both ends, in the unit of how the company charges", () => {
    expect(estimateInWords("per_task", { lowUsd: 0.35, highUsd: 0.5 })).toBe("$0.35 to $0.50 per task or item");
    expect(estimateInWords("per_hour", { lowUsd: 45.5, highUsd: 60 })).toBe("$45.50 to $60.00 an hour");
    expect(estimateInWords("subscription", { lowUsd: 12000, highUsd: 18000 })).toBe("$12,000 to $18,000 a month");
    expect(estimateInWords("per_hour", { lowUsd: 15, highUsd: 15 })).toBe("$15 an hour");
    expect(estimateInWords("per_task", { lowUsd: 0.001, highUsd: 1 })).toBeNull();
  });

  it("names the answer just saved, never the one it replaced", async () => {
    fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ item: item({ myAnswer: { state: "needs_something",
      inputs: "A second gripper.", updatedAtIso: "2026-11-12T10:00:00.000Z", statementVersion: COMPANY_RESPONSE_STATEMENT_VERSION } }) }) });
    render(<CompanyJob />);
    // C-13 (owner-approved, 2026-11-30): the response section says what the company did in its card's tag.
    expect(await responseLine()).toHaveTextContent(/^Asked a question on November 12, 2026\.$/);
    const form = screen.getByRole("form", { name: "Your response" });
    fetchMock.mockResolvedValueOnce({ ok: true, json: async () => ({ ok: true, nextAction: "Saved." }) });
    fireEvent.click(within(form).getByLabelText("Apply"));
    fireEvent.change(within(form).getByRole("textbox", { name: "How would you handle this job?" }), { target: { value: "Two picking arms on the line." } });
    fireEvent.submit(form);
    await waitFor(() => expect(within(form).getByRole("status")).toHaveTextContent("Saved."));
    expect(await responseLine()).toHaveTextContent(/^Applied on /);
    expect(screen.queryByText(/Asked a question on/)).toBeNull();
  });

  // C2-10 (owner-approved, 2026-11-30): an application the site has not decided on fourteen days after it said "Applied" for
  // ever. The page now says there is no answer from the site yet, with no promise; not before, and not once introduced.
  it("says there is no answer from the site yet fourteen days after Apply, and not before", async () => {
    const daysAgo = (days: number) => new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();
    const applied = (updatedAtIso: string) => ({ state: "interested", inputs: "We do this every day.", updatedAtIso,
      statementVersion: COMPANY_RESPONSE_STATEMENT_VERSION });
    fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ item: item({ myAnswer: applied(daysAgo(15)) }) }) });
    const { unmount } = render(<CompanyJob />);
    expect(await responseLine()).toHaveTextContent(/^Applied on /);
    const respond = screen.getByRole("region", { name: "Your response" });
    expect(within(respond).getByText("No answer from the site yet.")).toBeVisible();
    unmount();
    fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ item: item({ myAnswer: applied(daysAgo(13)) }) }) });
    render(<CompanyJob />);
    expect(await responseLine()).toHaveTextContent(/^Applied on /);
    expect(screen.queryByText("No answer from the site yet.")).toBeNull();
  });

  it("keeps the answer on record when a new one is refused", async () => {
    fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ item: item({ myAnswer: { state: "needs_something",
      inputs: "A second gripper.", updatedAtIso: "2026-11-12T10:00:00.000Z", statementVersion: COMPANY_RESPONSE_STATEMENT_VERSION } }) }) });
    render(<CompanyJob />);
    const form = await screen.findByRole("form", { name: "Your response" });
    fetchMock.mockResolvedValueOnce({ ok: false, json: async () => ({ error: "Your answer was not saved." }) });
    fireEvent.click(within(form).getByLabelText("Apply"));
    fireEvent.submit(form);
    await waitFor(() => expect(within(form).getByRole("status")).toHaveTextContent("Your answer was not saved."));
    expect(await responseLine()).toHaveTextContent(/^Asked a question on November 12, 2026\.$/);
  });

  // Owner, 2026-11-25 ("update the answer line too"): an application under the 2026-11-23.2 line already shares the
  // company's name, website and estimate, so it is not asked to send again; one under the 2026-11-23 line still is.
  it("asks no company to send again whose application already shares its name and estimate", async () => {
    fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ item: item({
      myAnswer: { state: "interested", inputs: "We do this every day.", updatedAtIso: "2026-11-24T10:00:00.000Z",
        statementVersion: "company-response-2026-11-23.2" } }) }) });
    const { unmount } = render(<CompanyJob />);
    expect(await responseLine()).toHaveTextContent(/^Applied on November 24, 2026\.$/);
    expect(screen.queryByText(/Send it again below/)).toBeNull();
    unmount();
    fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ item: item({
      myAnswer: { state: "interested", inputs: "We do this every day.", updatedAtIso: "2026-11-23T10:00:00.000Z",
        statementVersion: "company-response-2026-11-23" } }) }) });
    render(<CompanyJob />);
    expect(await screen.findByText(/Send it again below so the site sees your company's name, website and any estimate with it\./))
      .toBeInTheDocument();
  });

  // Owner, 2026-11-25: the form offers no tested answer, and one given before reads as it was given.
  it("names a tested answer given before, leaves the form unchosen, and asks an older one to apply again", async () => {
    fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ item: item({
      simulationDownload: { state: "ready", url: "/api/company-media/jobs/job-1/simulation.zip?x=1" },
      myAnswer: { state: "tested_can_do", inputs: "Ran our palletizer on the scene.", updatedAtIso: "2026-11-12T10:00:00.000Z",
        statementVersion: "company-response-2026-11-12" } }) }) });
    const { unmount } = render(<CompanyJob />);
    expect(await screen.findByText("You answered “Tested it: can do” on November 12, 2026. Apply below so the site sees your company's name, "
      + "website and any estimate with it.")).toBeInTheDocument();
    expect(await responseLine()).toHaveTextContent(/^Applied on November 12, 2026\.$/);
    let form = screen.getByRole("form", { name: "Your response" });
    expect(within(form).getAllByRole("radio").map(radio => radio.getAttribute("value"))).toEqual(["interested", "declined", "needs_something"]);
    for (const radio of within(form).getAllByRole("radio")) expect(radio).not.toBeChecked();
    // The company's own words stay in the box, to send again with a new answer.
    expect(within(form).getByRole("textbox", { name: "Note to the site" })).toHaveValue("Ran our palletizer on the scene.");
    unmount();
    fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ item: item({
      myAnswer: { state: "tested_cannot_yet", inputs: "The gripper missed.", updatedAtIso: "2026-11-13T10:00:00.000Z",
        statementVersion: COMPANY_RESPONSE_STATEMENT_VERSION } }) }) });
    render(<CompanyJob />);
    expect(await screen.findByText("You answered “Tested it: cannot yet” on November 13, 2026.")).toBeInTheDocument();
    expect(await responseLine()).toHaveTextContent(/^Not a fit on November 13, 2026\.$/);
    form = screen.getByRole("form", { name: "Your response" });
    for (const radio of within(form).getAllByRole("radio")) expect(radio).not.toBeChecked();
    // Applying is the change that makes it one the site can accept.
    fetchMock.mockResolvedValueOnce({ ok: true, json: async () => ({ ok: true, nextAction: "Saved." }) });
    fireEvent.click(within(form).getByLabelText("Apply"));
    fireEvent.change(within(form).getByRole("textbox", { name: "How would you handle this job?" }), { target: { value: "Two picking arms on the line." } });
    fireEvent.submit(form);
    await waitFor(() => expect(within(form).getByRole("status")).toHaveTextContent("Saved."));
    // The third request: the two page loads, then the answer.
    expect(JSON.parse(String((fetchMock.mock.calls[2] as [string, RequestInit])[1].body))).toMatchObject({ state: "interested" });
    expect(await responseLine()).toHaveTextContent(/^Applied on /);
    expect(screen.queryByText(/You answered “Tested it/)).toBeNull();
  });

  // Owner, 2026-11-25: rows chosen for this job by its brief, each saying where its value comes from.
  it("marks a brief's estimate as estimated from the video and its quote as the site's words", async () => {
    fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ item: item({ fitSummary: [
      { key: "object", label: "Object", value: "bedside lamp", state: "from_video" },
      { key: "brief:lamp_size_weight", label: "Lamp size and weight", value: "About 45 cm on its longest side, about 1 to 3 kg",
        state: "from_video", source: "video_estimate" },
      { key: "brief:table_to_shelf", label: "From table to shelf", value: "from the round bedside table to the glass shelf",
        state: "stated", source: "site_sentence" },
      { key: "brief:how_often_moved", label: "How often it is moved", value: null, state: "not_stated", source: "site" }] }) }) });
    render(<CompanyJob />);
    const glance = within(await screen.findByLabelText("The site's answers"));
    expect(glance.getByText("Object").nextElementSibling).toHaveTextContent(/^bedside lamp \(from the video\)$/);
    expect(glance.getByText("Lamp size and weight").nextElementSibling)
      .toHaveTextContent(/^About 45 cm on its longest side, about 1 to 3 kg \(estimated from the video\)$/);
    expect(glance.getByText("From table to shelf").nextElementSibling)
      .toHaveTextContent(/^from the round bedside table to the glass shelf \(the site's words\)$/);
    // A question the site skipped is named on the one skipped line, in the brief's own words.
    expect(glance.getByText(/How often it is moved/).closest("p")).toHaveTextContent("Not stated yet: How often it is moved");
  });

  it("says the video is being prepared and the simulation is not finished until each exists", async () => {
    fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ item: item({ video: { state: "preparing" },
      simulation: { state: "not_finished" } }) }) });
    render(<CompanyJob />);
    expect(await screen.findByText("The video is being prepared.")).toBeInTheDocument();
    expect(screen.getByText("The simulation of the site is not finished yet.")).toBeInTheDocument();
  });

  it("says where the simulation stands under its buttons, and shows no object box or success-rule box with nothing in it", async () => {
    fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ item: item({ simulation: { state: "not_finished" },
      simulationStatus: "The simulation is being built from the site's video.", packetFacts: null }) }) });
    render(<CompanyJob />);
    expect(within(await screen.findByRole("region", { name: "Simulation of the site" })).getByRole("status"))
      .toHaveTextContent("The simulation is being built from the site's video.");
    // Owner, 2026-11-25: "is all of this truly needed?" A box that only says it has nothing yet is left out.
    expect(screen.queryByRole("region", { name: "The object and how sure we are" })).toBeNull();
    // No success rule from the site: no box at all, and no line saying the site has not said.
    const job = screen.getByRole("region", { name: "The job" });
    expect(within(job).getByText("Stack 12 kg cartons onto the pallet. Call [removed]")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "What counts as done" })).toBeNull();
    expect(document.querySelector(".company-job-success")).toBeNull();
    expect(screen.queryByText(/has not said what counts as done/)).toBeNull();
  });

  it("shows what counts as done when the site said it", async () => {
    fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ item: item({
      successRule: "Every carton is on the pallet, label out." }) }) });
    render(<CompanyJob />);
    const heading = await screen.findByRole("heading", { name: "What counts as done" });
    expect(heading.nextElementSibling).toHaveTextContent("Every carton is on the pallet, label out.");
    expect(screen.queryByText("What counts as done can't be shown right now.")).toBeNull();
  });

  it("names the questions the site skipped on one line, not a row each", async () => {
    fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ item: item({ fitSummary: [
      { key: "object", label: "Object", value: "bedside lamp", state: "from_video" },
      { key: "pickupHandoff", label: "Pickup", value: null, state: "not_stated" },
      { key: "perHour", label: "Times an hour", value: null, state: "not_stated", estimateBelow: true },
      { key: "hours", label: "Hours a day", value: null, state: "not_stated" },
      { key: "timing", label: "When", value: null, state: "unsure" }] }) }) });
    render(<CompanyJob />);
    const glance = within(await screen.findByLabelText("The site's answers"));
    expect(glance.getAllByRole("term").map(term => term.textContent)).toEqual(["Object", "Times an hour", "When"]);
    expect(glance.getByText(/Pickup · Hours a day/).closest("p")).toHaveTextContent("Not stated yet: Pickup · Hours a day");
  });

  // Owner brief, 2026-12-06: beside the site's recording answers, that an answer is not a permission.
  it("says beside the site's recording answers that they are an answer to a question, not a permission", async () => {
    const { SITE_PERMISSION_HINT } = await import("@/lib/companyJobPage");
    fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ item: item({ fitSummary: [
      { key: "recording", label: "Recording at the work area", value: "Yes, with faces and screens kept out", state: "stated" },
      { key: "training", label: "Using recordings to improve its robot", value: null, state: "unsure" },
      { key: "siteKind", label: "Kind of place", value: "Laundry", state: "stated" }] }) }) });
    render(<CompanyJob />);
    const glance = within(await screen.findByLabelText("The site's answers"));
    expect(glance.getByText("Recording at the work area").nextElementSibling).toHaveTextContent("Yes, with faces and screens kept out · Not a permission");
    expect(glance.getByText("Kind of place").nextElementSibling).toHaveTextContent(/^Laundry$/);
    expect(screen.getByText(SITE_PERMISSION_HINT)).toBeInTheDocument();
  });

  it("leaves the skipped line and the unchecked-answers note out when there is nothing to say", async () => {
    fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ item: item({ fitSummary: [
      { key: "object", label: "Object", value: "bedside lamp", state: "from_video" }] }) }) });
    render(<CompanyJob />);
    const glance = within(await screen.findByLabelText("The site's answers"));
    expect(glance.queryByText(/Not stated yet/)).toBeNull();
    expect(screen.queryByText(SITE_ANSWERS_HINT)).toBeNull();
  });

  it("signs a visitor back into this job and fetches nothing while signed out", async () => {
    setSimulationOnForTests(false);
    auth.currentUser = null;
    render(<CompanyJob />);
    // A tap on a public live job (owner, 2026-11-23): what the job holds, the one step to see it, and the way back here.
    // An approved company whose session ended reads the emailed link first; the application follows (C-3, 2026-11-30).
    expect(await screen.findByRole("heading", { level: 1, name: "Sign in to see this job" })).toBeInTheDocument();
    const main = within(screen.getByRole("main"));
    const signInHref = "/sign-in?next=%2Fjobs%2Fjob-1";
    // The four-field application is right here, pointed back at this job (no extra page to find).
    expect(main.getByRole("form", { name: "Deployment company access request" })).toBeInTheDocument();
    const sees = main.getByRole("list", { name: "What an approved company sees" });
    // A video is optional (owner, 2026-11-29): the gate promises one only when the job has it (stress test, finding C-4).
    expect(within(sees).getAllByRole("listitem").map(line => line.textContent)).toEqual(["The site's description of the job, and its video without sound when it has one",
      "Its answers about weight, size, rate and hours"]);
    // The first look is the site's own (owner, 2026-11-25): the gate promises none.
    expect(screen.getByRole("main")).not.toHaveTextContent(/first look/i);
    // Owner, 2026-12-01: no line on how the approval email brings the company back; the form still carries this job.
    expect(screen.getByRole("main")).not.toHaveTextContent(/brings you back to this job|The site shared this job/);
    expect(main.getByRole("link", { name: "Sign in" })).toHaveAttribute("href", signInHref);
    expect(within(screen.getByRole("navigation", { name: "Account" })).getByRole("link", { name: "Sign in" })).toHaveAttribute("href", signInHref);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("waits, and asks nobody to sign in, while a session this browser holds has not answered", async () => {
    auth.currentUser = null;
    Object.assign(auth, { authPending: true, sessionHeld: true });
    try {
      render(<CompanyJob />);
      expect(screen.getByRole("status")).toHaveTextContent("Loading…");
      expect(screen.queryByRole("heading", { name: "Sign in to see this job" })).toBeNull();
    } finally { Object.assign(auth, { authPending: false, sessionHeld: false }); }
  });

  it("sends the application from a job's gated page with that job to return to", async () => {
    auth.currentUser = null;
    render(<CompanyJob />);
    const form = await screen.findByRole("form", { name: "Deployment company access request" });
    await waitFor(() => expect(within(form).getByLabelText("Your name")).toBeEnabled());
    fireEvent.change(within(form).getByLabelText("Your name"), { target: { value: "Ada Lovelace" } });
    fireEvent.change(within(form).getByLabelText("Work email"), { target: { value: "ada@arm.example" } });
    fireEvent.change(within(form).getByLabelText("Company"), { target: { value: "Arm Co" } });
    fireEvent.change(within(form).getByLabelText("Company website"), { target: { value: "https://arm.example" } });
    fetchMock.mockResolvedValueOnce({ ok: true, json: async () => ({ status: "applied", notificationStatus: "queued" }) });
    fireEvent.submit(form);
    await screen.findByText("Your request is saved.");
    const [path, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(path).toBe("/api/robot-team-access/apply");
    expect(JSON.parse(String(init.body))).toMatchObject({ returnToJob: "/jobs/job-1", email: "ada@arm.example" });
  });

  it("says the job is not available when the server refuses it", async () => {
    fetchMock.mockResolvedValueOnce({ ok: false, status: 404, json: async () => ({}) });
    render(<CompanyJob />);
    expect(await screen.findByRole("heading", { name: "This job is not available" })).toBeInTheDocument();
  });

  // Measured layout shift (2026-12-12): "Loading…" sat in the narrow column, then the job at the page's width pushed the
  // footer out of view. While it loads the page now has the job page's width (`company-job-loading`, main's frame for it)
  // and holds the screen's height.
  it("holds the job page's width and the screen's height while the job loads, then draws the job in its place", async () => {
    let respond: (response: unknown) => void = () => undefined;
    fetchMock.mockReturnValueOnce(new Promise(resolve => { respond = resolve; }));
    render(<CompanyJob />);
    const loading = screen.getByRole("status");
    expect(loading).toHaveTextContent("Loading…");
    const held = loading.closest(".bare-screen")!;
    expect([...held.classList]).toEqual(["bare-screen", "company-job", "company-job-loading", "bare-site-loading"]);
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    await act(async () => { respond({ ok: true, status: 200, json: async () => ({ item: item() }) }); });
    const job = await screen.findByRole("region", { name: "Job" });
    expect([...job.classList]).toEqual(["bare-screen", "company-job", "company-job-ready", "cw-job"]);
    // Its own element: the job takes the held place's place, and nothing holds the screen any more.
    expect(job).not.toBe(held);
    expect(document.querySelector(".bare-site-loading")).toBeNull();
  });

  it("puts a narrower notice in the held place's place when the job is refused", async () => {
    let respond: (response: unknown) => void = () => undefined;
    fetchMock.mockReturnValueOnce(new Promise(resolve => { respond = resolve; }));
    render(<CompanyJob />);
    const held = screen.getByRole("status").closest(".bare-screen")!;
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    await act(async () => { respond({ ok: false, status: 404, json: async () => ({}) }); });
    const notice = (await screen.findByRole("heading", { name: "This job is not available" })).closest(".bare-screen")!;
    expect([...notice.classList]).toEqual(["bare-screen", "company-job"]);
    expect(notice).not.toBe(held);
    expect(document.querySelector(".bare-site-loading")).toBeNull();
  });

  // Stress test, 2026-11-24: a declined company read only "It may no longer be shared, or your account may not be approved".
  it("tells a declined company it is not approved to see jobs, and where to write", async () => {
    fetchMock.mockResolvedValueOnce({ ok: false, status: 404, json: async () => ({ access: { status: "declined", signedIn: true,
      emailVerified: true, allowed: false, staff: false } }) });
    render(<CompanyJob />);
    expect(await screen.findByRole("heading", { name: "This job is not available" })).toBeInTheDocument();
    expect(screen.getByText(DECLINED_COMPANY_LINE, { exact: false })).toBeVisible();
    expect(screen.getByRole("link", { name: "hello@tryblueprint.io" })).toHaveAttribute("href", "mailto:hello@tryblueprint.io");
    expect(screen.queryByText(/may no longer be shared/)).toBeNull();
  });

  // The page knows the account's access, so it says which case a refusal is.
  it("tells an approved company the job is no longer available, and links back to the jobs", async () => {
    fetchMock.mockResolvedValueOnce({ ok: false, status: 404, json: async () => ({ access: { status: "approved", signedIn: true,
      emailVerified: true, allowed: true, staff: false } }) });
    render(<CompanyJob />);
    expect(await screen.findByRole("heading", { name: "This job is no longer available" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Back to jobs" })).toHaveAttribute("href", "/contact/robot-team");
    expect(screen.queryByText(/may not be approved/)).toBeNull();
  });

  // Stress test, 2026-11-29: "Back to jobs" dropped the "Has a video" filter Find jobs had sent along.
  it("keeps every Find jobs filter on Back to jobs, the video filter too", async () => {
    window.history.replaceState({}, "", `/jobs/job-1?from=${encodeURIComponent("q=crate&video=1&fits=1")}`);
    try {
      fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ item: item() }) });
      render(<CompanyJob />);
      const back = new URL((await screen.findByRole("link", { name: "Back to jobs" })).getAttribute("href")!, "https://blueprint.invalid");
      expect(back.pathname).toBe("/contact/robot-team");
      expect(Object.fromEntries(back.searchParams)).toEqual({ q: "crate", fits: "1", video: "1" });
      expect(back.hash).toBe("#job-job-1");
    } finally { window.history.replaceState({}, "", "/"); }
  });

  it("tells an account that never applied that only approved companies see jobs, and how to apply", async () => {
    fetchMock.mockResolvedValueOnce({ ok: false, status: 404, json: async () => ({ access: { status: "none", signedIn: true,
      emailVerified: true, allowed: false, staff: false } }) });
    render(<CompanyJob />);
    expect(await screen.findByRole("heading", { name: "This job is not available" })).toBeInTheDocument();
    expect(screen.getByText(/Only approved deployment companies can see jobs\./)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Request access" })).toHaveAttribute("href", "/jobs?next=%2Fjobs%2Fjob-1#partner-application");
  });

  // Owner, 2026-11-25: the first look stays on the site's own pages. A payload of before still carrying one shows none.
  it("shows no first look on the company's page, even from a payload that still carries one", async () => {
    const before = { ...item(), firstLook: { headline: "Most likely to fit: Universal Robots UR20" },
      firstLookRows: [{ verdict: "conditional", text: "Fits if the item weighs under 11.6 kg.", robot: "Universal Robots UR10e" }],
      firstLookMore: "And 27 more.", firstLookStatus: "The video is being read. Our first look follows." };
    fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ item: before }) });
    render(<CompanyJob />);
    const page = await screen.findByRole("region", { name: "Job" });
    expect(screen.queryByRole("region", { name: "First look" })).toBeNull();
    expect(screen.queryByRole("list", { name: "Robots on paper" })).toBeNull();
    expect(page).not.toHaveTextContent(/first look|Universal Robots|Fits if the item|And 27 more|Most likely to fit/i);
  });

  // Owner, 2026-12-02: a package that stopped short (at the job's cap it ships what it has, flagged) says what it is missing.
  it("says plainly what a package is missing: the job's object, the rule for what counts as done", async () => {
    fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ item: item({ simulation: { state: "not_finished" },
      simulationDownload: { state: "ready", url: "/api/company-media/jobs/job-1/simulation.zip?x=1", sizeBytes: 170_400_000,
        fileName: "simulation-1a2b3c4d.zip", objectIncluded: false, successRuleIncluded: false } }) }) });
    render(<CompanyJob />);
    await screen.findByRole("link", { name: "Download the simulation (170 MB)" });
    const section = screen.getByRole("region", { name: "Simulation of the site" });
    expect(within(section).getByText("This simulation is the site's room. Nothing in it is set up as a separate object a robot can move.")).toBeVisible();
    expect(within(section).getByText("This simulation has no rule for what counts as done.")).toBeVisible();
  });

  it("offers only Apply, Not a fit and Need more details, even once the job has a simulation package", async () => {
    fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ item: item({ simulation: { state: "not_finished" },
      simulationDownload: { state: "ready", url: "/api/company-media/jobs/job-1/simulation.zip?x=1", sizeBytes: 170_400_000,
        fileName: "simulation-1a2b3c4d.zip" } }) }) });
    render(<CompanyJob />);
    // Sized, and saved under the package's version (owner, 2026-11-25).
    const download = await screen.findByRole("link", { name: "Download the simulation (170 MB)" });
    expect(download).toHaveAttribute("href", "/api/company-media/jobs/job-1/simulation.zip?x=1");
    expect(download).toHaveAttribute("download", "simulation-1a2b3c4d.zip");
    expect(download.closest(".company-job-actions")).not.toBeNull();
    // No viewer, no view button.
    expect(screen.queryByRole("link", { name: "View the simulation" })).toBeNull();
    expect(screen.getByText("A 3D simulation of the site, to test in your own tools. Open scene.usda first; the README inside explains each file.")).toBeInTheDocument();
    expect(screen.queryByText(/Gaussian splat/)).toBeNull();
    expect(screen.queryByText("The simulation of the site is not finished yet.")).toBeNull();
    expect(screen.queryByText("This simulation has no rule for what counts as done.")).toBeNull();
    expect(screen.queryByRole("link", { name: "Report simulation result" })).toBeNull();
    expect(screen.getAllByRole("form")).toHaveLength(1);
    const form = screen.getByRole("form", { name: "Your response" });
    // The early trial was dropped on 2026-11-14, and the tested answers with it (owner, 2026-11-25).
    expect(within(form).getAllByRole("radio").map(radio => radio.getAttribute("value"))).toEqual(["interested", "declined", "needs_something"]);
    expect(within(form).getAllByRole("radio").map(radio => radio.closest("label")?.textContent?.trim()))
      .toEqual(["Apply", "Not a fit", "Need more details"]);
    // Only the recorded line under the form still names "Tested it: can do": it is what earlier answers agreed to.
    expect(within(form).getByRole("group", { name: "Will you apply for this job?" })).not.toHaveTextContent(/Tested/);
    expect(form).not.toHaveTextContent(/What did you test/);
    const note = within(form).getByRole("textbox");
    expect(note).not.toBeRequired();
    fireEvent.click(within(form).getByLabelText("Need more details"));
    expect(within(form).getByRole("textbox", { name: "What details would help you decide?" })).toBeRequired();
    // Not a fit takes no details; Apply's "Add details" keeps the question. "What you have checked" is gone.
    fireEvent.click(within(form).getByLabelText("Not a fit"));
    expect(within(form).queryByText("Add details")).toBeNull();
    fireEvent.click(within(form).getByLabelText("Apply"));
    fireEvent.click(within(form).getByText("Add details"));
    expect(within(form).getByLabelText("Question for the site")).toBeInTheDocument();
    expect(within(form).getByLabelText("Earliest start")).toBeInTheDocument();
    expect(within(form).queryByLabelText("What you have checked")).toBeNull();
  });

  // Design 2026-12-14, "A proposed approach": Apply asks how the company would handle the job, required, a few words
  // enough; Need more details and Not a fit keep their own label and rules.
  it("asks how the company would handle the job when Apply is chosen, required, and keeps the other answers' boxes", async () => {
    window.sessionStorage.clear();
    fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ item: item() }) });
    render(<CompanyJob />);
    const form = await screen.findByRole("form", { name: "Your response" });
    fireEvent.click(within(form).getByLabelText("Apply"));
    const approach = within(form).getByRole("textbox", { name: "How would you handle this job?" });
    expect(approach).toBeRequired();
    expect(approach).toHaveAttribute("minLength", "4");
    expect(approach).toHaveAttribute("maxLength", "2000");
    expect(approach).toHaveAccessibleDescription(/^A few words are enough\. Say what you would use and what you would need to check\. The site reads these words/);
    // An empty answer does not pass the browser's check: Send sends nothing.
    expect((approach as HTMLTextAreaElement).checkValidity()).toBe(false);
    const calls = fetchMock.mock.calls.length;
    fireEvent.click(within(form).getByRole("button", { name: "Send" }));
    await act(async () => { await Promise.resolve(); });
    expect(fetchMock.mock.calls.slice(calls).map(([url]) => String(url))).not.toContain("/api/site-worlds/tasks/job-1/interest");
    fireEvent.change(approach, { target: { value: "Arm picker" } });
    expect((approach as HTMLTextAreaElement).checkValidity()).toBe(true);
    // The server's refusal is shown as a Need more details refusal is: the box marked, focused, the message beside it.
    fireEvent.change(approach, { target: { value: "  ok " } });
    fetchMock.mockResolvedValueOnce({ ok: false, status: 400, json: async () => ({ error: "Say in a few words how you would handle this job.",
      field: "inputs" }) });
    fireEvent.submit(form);
    await waitFor(() => expect(approach).toHaveAttribute("aria-invalid", "true"));
    expect(document.activeElement).toBe(approach);
    expect(approach).toHaveAccessibleDescription(/Say in a few words how you would handle this job\.$/);
    // The other answers keep today's label and rules; the words typed stay in the box.
    fireEvent.click(within(form).getByLabelText("Need more details"));
    expect(within(form).getByRole("textbox", { name: "What details would help you decide?" })).toBeRequired();
    expect(within(form).queryByText(/Say what you would use/)).toBeNull();
    fireEvent.click(within(form).getByLabelText("Not a fit"));
    const note = within(form).getByRole("textbox", { name: "Note to the site" });
    expect(note).not.toBeRequired();
    expect(note).toHaveValue("  ok ");
    // Everything else on an application stays optional.
    fireEvent.click(within(form).getByLabelText("Apply"));
    fireEvent.change(within(form).getByRole("textbox", { name: "How would you handle this job?" }), { target: { value: "Two picking arms on the line." } });
    const glance = within(form).getByRole("group", { name: "Your application at a glance" });
    for (const field of within(glance).getAllByRole("combobox")) expect(field).not.toBeRequired();
    expect(within(glance).getByLabelText("What a visit must confirm")).not.toBeRequired();
  });

  // Stress test 2026-11-29 (H-22): Send was disabled while it saved, so the keyboard fell to the page's body.
  it("keeps focus on Send while it saves", async () => {
    fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ item: item() }) });
    render(<CompanyJob />);
    const form = await screen.findByRole("form", { name: "Your response" });
    let answer!: (value: unknown) => void;
    fetchMock.mockImplementationOnce(() => new Promise(resolve => { answer = resolve; }));
    fireEvent.click(within(form).getByLabelText("Apply"));
    fireEvent.change(within(form).getByRole("textbox", { name: "How would you handle this job?" }), { target: { value: "Two picking arms on the line." } });
    const send = within(form).getByRole("button", { name: "Send" });
    send.focus();
    fireEvent.submit(form);
    const busy = await within(form).findByRole("button", { name: "Saving…" });
    expect(busy).not.toBeDisabled();
    expect(busy).toHaveAttribute("aria-disabled", "true");
    expect(busy).toHaveFocus();
    fireEvent.submit(form);
    answer({ ok: true, json: async () => ({ ok: true, nextAction: "Saved." }) });
    await waitFor(() => expect(within(form).getByRole("status")).toHaveTextContent("Saved."));
    expect(within(form).getByRole("button", { name: "Send" })).toHaveFocus();
    expect(fetchMock.mock.calls.filter(([url]) => String(url).endsWith("/interest"))).toHaveLength(1);
  });

  it("clears the last saved message once another answer is chosen", async () => {
    fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ item: item({
      simulationDownload: { state: "ready", url: "/api/company-media/jobs/job-1/simulation.zip?x=1" } }) }) });
    render(<CompanyJob />);
    const form = await screen.findByRole("form", { name: "Your response" });
    fetchMock.mockResolvedValueOnce({ ok: true, json: async () => ({ ok: true, nextAction: "Saved. If the site asks to meet you, we email you both each other's name and contact details." }) });
    fireEvent.click(within(form).getByLabelText("Apply"));
    fireEvent.change(within(form).getByRole("textbox", { name: "How would you handle this job?" }), { target: { value: "Two picking arms on the line." } });
    fireEvent.submit(form);
    await waitFor(() => expect(within(form).getByRole("status")).toHaveTextContent("If the site asks to meet you"));
    fireEvent.click(within(form).getByLabelText("Not a fit"));
    expect(within(form).queryByRole("status")).toBeNull();
  });

  it("asks a company that has not accepted the current Terms to agree, shows nothing of the job, then loads it", async () => {
    fetchMock.mockResolvedValueOnce({ ok: false, status: 403, json: async () => ({ code: "terms_acceptance_required",
      error: "Before you see jobs, read and agree to our Terms and Privacy Policy." }) });
    render(<CompanyJob />);
    expect(await screen.findByText("Before you see jobs, read and agree to our Terms and Privacy Policy.")).toBeInTheDocument();
    const prompt = screen.getByRole("region", { name: "Terms and Privacy Policy" });
    expect(within(prompt).getByRole("link", { name: "Terms" })).toHaveAttribute("href", "/terms");
    expect(within(prompt).getByRole("link", { name: "Privacy Policy" })).toHaveAttribute("href", "/privacy");
    expect(screen.queryByRole("heading", { name: "Palletize cartons" })).toBeNull();
    fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ ok: true }) });
    fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ item: item() }) });
    fireEvent.click(screen.getByRole("button", { name: "I agree to the Terms and Privacy Policy" }));
    // The title is built from the job's facts, not the category.
    expect(await screen.findByRole("heading", { name: "Stack cartons on pallets" })).toBeInTheDocument();
    expect(screen.getByText("Two shifts", { selector: ".opportunity-meta span" })).toBeInTheDocument();
    const [path, init] = fetchMock.mock.calls[1] as [string, RequestInit];
    expect(path).toBe("/api/robot-team-access/accept-terms");
    expect(JSON.parse(String(init.body))).toEqual({ acceptedTerms: true, termsVersion: TERMS_VERSION, privacyVersion: PRIVACY_VERSION });
  });

  // Stress test 2026-11-29 (H-20; owner-approved words): the Terms prompt and the load error had no heading at all.
  it("gives the Terms prompt and the load error each one h1", async () => {
    fetchMock.mockResolvedValueOnce({ ok: false, status: 403, json: async () => ({ code: "terms_acceptance_required",
      error: "Before you see jobs, read and agree to our Terms and Privacy Policy." }) });
    const terms = render(<CompanyJob />);
    expect(await screen.findByRole("heading", { level: 1, name: "Agree to the Terms to see this job" })).toBeInTheDocument();
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    terms.unmount();
    fetchMock.mockResolvedValueOnce({ ok: false, status: 500, json: async () => ({}) });
    render(<CompanyJob />);
    expect(await screen.findByRole("heading", { level: 1, name: "This job could not be loaded" })).toBeInTheDocument();
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
  });
});

// Owner, 2026-11-23: a new-job email's link signs a signed-out company in on the way to the job.
describe("the job summary download (owner, 2026-11-25)", () => {
  const pdf = () => new Blob(["%PDF-1.4 fixture"], { type: "application/pdf" });
  function saving() {
    const createObjectURL = vi.fn(() => "blob:summary");
    const revokeObjectURL = vi.fn();
    vi.stubGlobal("URL", Object.assign(URL, { createObjectURL, revokeObjectURL }));
    const clicked = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);
    return { createObjectURL, revokeObjectURL, clicked };
  }

  it("sits in the top row and saves the PDF, fetched with the account's sign-in, as job-summary-<short job ref>.pdf", async () => {
    const { createObjectURL, revokeObjectURL, clicked } = saving();
    try {
      fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ item: item({ id: "capture-6f0c2a1e-3b7d" }) }) });
      render(<CompanyJob />);
      const button = await screen.findByRole("button", { name: JOB_SUMMARY_DOWNLOAD_LABEL });
      expect(button.closest(".company-job-actions")).not.toBeNull();
      fetchMock.mockResolvedValueOnce({ ok: true, status: 200, blob: async () => pdf() });
      vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
      // The save runs to its end inside act: fetched, saved, and the button free again.
      await act(async () => { fireEvent.click(button); });
      await vi.waitFor(() => expect(clicked).toHaveBeenCalledTimes(1));
      const [path, init] = fetchMock.mock.calls.at(-1) as [string, RequestInit];
      expect(path).toBe("/api/site-worlds/jobs/capture-6f0c2a1e-3b7d/summary.pdf");
      expect(init.headers).toMatchObject({ Authorization: "Bearer test-token" });
      expect(createObjectURL).toHaveBeenCalledTimes(1);
      const anchor = clicked.mock.contexts[0] as HTMLAnchorElement;
      expect(anchor.download).toBe("job-summary-6f0c2a1e.pdf");
      expect(anchor.href).toBe("blob:summary");
      // The save gets time to start before its address is let go.
      expect(revokeObjectURL).not.toHaveBeenCalled();
      vi.advanceTimersByTime(SAVED_FILE_URL_REVOKE_DELAY_MS);
      expect(revokeObjectURL).toHaveBeenCalledWith("blob:summary");
      await vi.waitFor(() => expect(button).toBeEnabled());
      expect(screen.queryByRole("alert")).toBeNull();
    } finally {
      vi.useRealTimers();
      clicked.mockRestore();
    }
  });

  it("says so when the summary cannot be made, and reloads the page when the job is refused, which then says why", async () => {
    fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ item: item() }) });
    render(<CompanyJob />);
    fetchMock.mockResolvedValueOnce({ ok: false, status: 503, json: async () => ({ error: "The job summary could not be made just now. Try again." }) });
    fireEvent.click(await screen.findByRole("button", { name: JOB_SUMMARY_DOWNLOAD_LABEL }));
    expect(await screen.findByRole("alert")).toHaveTextContent(JOB_SUMMARY_UNAVAILABLE);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    // The site withdrew: the summary is refused as the page is, and the page, loaded again, says the job is gone.
    fetchMock.mockResolvedValueOnce({ ok: false, status: 404, json: async () => ({ error: "This job is not available." }) });
    fetchMock.mockResolvedValueOnce({ ok: false, status: 404, json: async () => ({ access: { status: "approved", signedIn: true,
      emailVerified: true, allowed: true, staff: false } }) });
    fireEvent.click(screen.getByRole("button", { name: JOB_SUMMARY_DOWNLOAD_LABEL }));
    expect(await screen.findByRole("heading", { name: "This job is no longer available" })).toBeInTheDocument();
    expect(fetchMock.mock.calls.map(([path]) => path)).toEqual(["/api/site-worlds/jobs/job-1", "/api/site-worlds/jobs/job-1/summary.pdf",
      "/api/site-worlds/jobs/job-1/summary.pdf", "/api/site-worlds/jobs/job-1"]);
  });
});

/** An emailed sign-in link as the server shapes it (`createAccountSignInToken`): its payload, readable, and a signature. */
function emailedLink(expMs: number) {
  const payload = { email: "team@example.test", sourceId: "a".repeat(64), revision: "2026-11-02T00:00:00.000Z", job: "job-1",
    kind: "account_sign_in", jti: "b".repeat(32), exp: Math.floor(expMs / 1000) };
  return `${btoa(JSON.stringify(payload)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "")}.signature-fixture`;
}

// Owner, 2026-12-02: an older job listed as its card only says plainly that it is a job card without a video, where the video
// would be, and offers no "Ask for a video" (`olderJobCard.ts`).
describe("an older job listed as its card only", () => {
  it("says it is a job card without a video and offers no video ask", async () => {
    fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ item: item({ described: true, card: true,
      video: { state: "none" } }) }) });
    render(<CompanyJob />);
    expect(await screen.findByTestId("job-card-only")).toHaveTextContent(JOB_CARD_ONLY_LINE);
    expect(screen.queryByRole("button", { name: "Ask for a video" })).toBeNull();
    expect(screen.queryByTestId("no-video-yet")).toBeNull();
  });
});

// C-2 (owner-approved, 2026-11-30): once introduced, the page says so at the top of the company's response, in the
// introduction email's words, and shows what it sent instead of the Apply form. The site's details go by email only.
describe("what the company did, in its response section", () => {
  it("says it asked for a video, in its card's words, when that is the latest thing it did", async () => {
    fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ item: item({ described: true, video: { state: "none" },
      videoAsk: { askedAtIso: "2026-11-29T10:00:00.000Z" },
      myAnswer: { state: "interested", inputs: "", updatedAtIso: "2026-11-28T10:00:00.000Z", statementVersion: COMPANY_RESPONSE_STATEMENT_VERSION } }) }) });
    render(<CompanyJob />);
    expect(await responseLine()).toHaveTextContent(/^Asked for a video on November 29, 2026\.$/);
    expect((await responseLine()).querySelector(".company-response-tag")).toHaveTextContent("Asked for a video");
  });

  it("says nothing of its own before it has done anything", async () => {
    fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ item: item() }) });
    render(<CompanyJob />);
    const respond = await screen.findByRole("region", { name: "Your response" });
    expect(respond.querySelector(".company-response-status")).toBeNull();
  });
});

describe("a job the company was introduced on", () => {
  const applied = { state: "interested" as const, inputs: "One mobile arm on a cart.", updatedAtIso: "2026-11-29T09:00:00.000Z",
    statementVersion: COMPANY_RESPONSE_STATEMENT_VERSION, details: { chargeModel: "per_hour" as const, estimate: { lowUsd: 45, highUsd: 60 },
      similarJobs: "1_5" as const, startWindow: "within_month" as const, visitMustConfirm: "Floor space at the conveyor end." } };

  it("says when it was introduced and that its email went, and shows what it sent instead of the form", async () => {
    fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ item: item({ myAnswer: applied,
      introduction: { requestedAtIso: "2026-11-30T15:00:00.000Z", emailedAtIso: "2026-11-30T15:01:00.000Z", path: "accepted" } }) }) });
    render(<CompanyJob />);
    const respond = await screen.findByRole("region", { name: "Your response" });
    expect(await responseLine()).toHaveTextContent(/^Agreed to meet on November 30, 2026\. We emailed you the site's contact details\.$/);
    expect(within(respond).getByText("Look for the email “A site accepted your application”.")).toBeInTheDocument();
    // The line comes first in the response.
    expect(respond.querySelector("h2")!.nextElementSibling).toBe(await responseLine());
    // No form to send again: what it sent, read-only.
    expect(within(respond).queryByRole("form")).toBeNull();
    expect(within(respond).queryByRole("radio")).toBeNull();
    expect(within(respond).queryByRole("button", { name: "Send" })).toBeNull();
    const sent = within(within(respond).getByRole("region", { name: "What you sent" }));
    const value = (term: string) => sent.getByText(term).nextElementSibling;
    expect(value("Your answer")).toHaveTextContent("Apply");
    expect(value("How you would handle this job")).toHaveTextContent("One mobile arm on a cart.");
    expect(value("How you charge")).toHaveTextContent("Per hour of work");
    expect(value("Estimate before a site visit. Not a quote.")).toHaveTextContent(estimateInWords("per_hour", { lowUsd: 45, highUsd: 60 })!);
    expect(value("Similar jobs you have done")).toHaveTextContent("1 to 5");
    expect(value("Earliest start")).toHaveTextContent("Within a month");
    expect(value("What a visit must confirm")).toHaveTextContent("Floor space at the conveyor end.");
    // The way into the response no longer offers to apply.
    expect(screen.queryByRole("link", { name: "Apply or respond" })).toBeNull();
    expect(screen.getByRole("link", { name: "Your response" })).toHaveAttribute("href", "#your-response");
  });

  // Introduced once the company's email has gone (H2), as the site's page counts it: until then the company can still
  // change its answer, which cancels the introduction before any detail is sent, so the form stays.
  it("says the email is on its way before it has gone, keeps the form until then, and names an offer introduction's email", async () => {
    fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ item: item({ myAnswer: applied,
      introduction: { requestedAtIso: "2026-11-30T15:00:00.000Z", emailedAtIso: null, path: "asked" } }) }) });
    render(<CompanyJob />);
    const respond = await screen.findByRole("region", { name: "Your response" });
    expect(within(respond).getByText("You and the site agreed to meet. We are emailing you the site's contact details."))
      .toHaveAttribute("role", "status");
    // Its own latest action stands until then, as on its card.
    expect(await responseLine()).toHaveTextContent(/^Applied on November 29, 2026\.$/);
    expect(within(respond).queryByText(/Agreed to meet on/)).toBeNull();
    expect(within(respond).getByText("Look for the email “You agreed to meet a site that asked for your offer”.")).toBeInTheDocument();
    expect(within(respond).getByRole("form", { name: "Your response" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Apply or respond" })).toBeInTheDocument();
  });
});

describe("a signed-out visitor on a job's page (C-3, owner-approved 2026-11-30)", () => {
  beforeEach(() => { window.history.replaceState(null, "", "/jobs/job-1"); });

  it("leads with the emailed sign-in link to this job; the application for a new company follows it", async () => {
    auth.currentUser = null;
    render(<CompanyJob />);
    expect(await screen.findByRole("heading", { level: 1, name: "Sign in to see this job" })).toBeInTheDocument();
    const ask = screen.getByRole("form", { name: "Email me a sign-in link" });
    const apply = screen.getByRole("heading", { name: "New deployment company? Request access" });
    expect(ask.compareDocumentPosition(apply) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByRole("form", { name: "Deployment company access request" })).toBeInTheDocument();
    const message = "If that address belongs to an approved deployment company, we have emailed it a sign-in link. It works once, for 15 minutes.";
    fetchMock.mockResolvedValueOnce({ ok: true, status: 202, json: async () => ({ ok: true, message }) });
    fireEvent.click(within(ask).getByRole("button", { name: "Email me a sign-in link" }));
    expect(within(ask).getByText("Enter your email.")).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
    fireEvent.change(within(ask).getByLabelText("Email"), { target: { value: "team@example.test" } });
    fireEvent.click(within(ask).getByRole("button", { name: "Email me a sign-in link" }));
    expect(await within(ask).findByRole("status")).toHaveTextContent(message);
    const [path, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(path).toBe("/api/robot-team-access/sign-in-link");
    expect(JSON.parse(String(init.body))).toEqual({ email: "team@example.test", next: "/jobs/job-1" });
  });

  it("says a dropped connection under the sign-in box in the site's words, not the browser's", async () => {
    auth.currentUser = null;
    render(<CompanyJob />);
    const ask = await screen.findByRole("form", { name: "Email me a sign-in link" });
    fetchMock.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    fireEvent.change(within(ask).getByLabelText("Email"), { target: { value: "team@example.test" } });
    fireEvent.click(within(ask).getByRole("button", { name: "Email me a sign-in link" }));
    expect(await within(ask).findByRole("alert")).toHaveTextContent("The link could not be sent. Try again.");
    expect(document.body).not.toHaveTextContent("Failed to fetch");
  });
});

describe("opening a job from its email", () => {
  beforeEach(() => { linkSignIn.mockReset(); window.history.replaceState(null, "", "/jobs/job-1?link=emailed-token&from=q%3Dx"); });

  // Outreach gap 1 (2026-11-27): a mail scanner loads the page and runs its scripts but presses nothing.
  it("takes the link out of the address bar and spends nothing on load, even under StrictMode's second pass", async () => {
    auth.currentUser = null;
    render(<StrictMode><CompanyJob /></StrictMode>);
    expect(await screen.findByRole("heading", { name: "Sign in to see this job" })).toBeInTheDocument();
    expect(window.location.search).toBe("?from=q%3Dx");
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 50)); });
    expect(linkSignIn).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("signs a signed-out company in with the link on the press of Sign in", async () => {
    auth.currentUser = null;
    linkSignIn.mockReturnValue(new Promise(() => undefined));
    render(<CompanyJob />);
    fireEvent.click(await screen.findByRole("button", { name: "Sign in" }));
    await waitFor(() => expect(linkSignIn).toHaveBeenCalledWith("emailed-token"));
    expect(linkSignIn).toHaveBeenCalledTimes(1);
    expect(window.location.search).toBe("?from=q%3Dx");
    expect(screen.queryByText("Sign in to see this job")).toBeNull();
    expect(screen.getByRole("status").textContent).toBe("Loading…");
  });

  it("leaves the link unspent for a company that is already signed in, and opens the job", async () => {
    fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ item: item() }) });
    render(<CompanyJob />);
    await waitFor(() => expect(fetchMock.mock.calls[0][0]).toBe("/api/site-worlds/jobs/job-1"));
    expect(linkSignIn).not.toHaveBeenCalled();
    expect(window.location.search).toBe("?from=q%3Dx");
  });

  // C-3, X-21 (owner-approved, 2026-11-30): an approved company that opened a used or expired emailed link was met with
  // "Apply to see this job" and the new-company form. One press now emails a new link to the address the old one was made
  // for, which the page never shows, and the new link opens this job.
  it("says the link has been used and emails a new one to its own address in one press, back to this job", async () => {
    auth.currentUser = null;
    const token = emailedLink(Date.now() + 3 * 24 * 3600_000);
    window.history.replaceState(null, "", `/jobs/job-1?link=${encodeURIComponent(token)}`);
    // The server said the link itself has ended (sign_in_link_invalid).
    linkSignIn.mockRejectedValue(new CompanySignInLinkFailure("This sign-in link no longer works.", true));
    const answer = "If the address this link was sent to still belongs to an approved deployment company, we have emailed it a new sign-in link. It works once, for 15 minutes.";
    fetchMock.mockResolvedValueOnce({ ok: true, status: 202, json: async () => ({ ok: true, message: answer }) });
    render(<CompanyJob />);
    fireEvent.click(await screen.findByRole("button", { name: "Sign in" }));
    expect(await screen.findByRole("heading", { level: 1, name: "This link has been used." })).toBeInTheDocument();
    const main = within(screen.getByRole("main"));
    // Never the application form for a company that is approved; a new company's way in stays, as a link.
    expect(main.queryByRole("form", { name: "Deployment company access request" })).toBeNull();
    expect(main.queryByText("Apply to see this job")).toBeNull();
    expect(main.getByRole("link", { name: "Request access" })).toHaveAttribute("href", "/jobs?next=%2Fjobs%2Fjob-1#partner-application");
    expect(main.getByRole("link", { name: "Sign in" })).toHaveAttribute("href", "/sign-in?next=%2Fjobs%2Fjob-1");
    // One press, no field: the address is the link's own, and the page never shows it.
    expect(main.queryByRole("textbox")).toBeNull();
    expect(screen.getByRole("main")).not.toHaveTextContent("team@example.test");
    fireEvent.click(main.getByRole("button", { name: "Email me a new sign-in link" }));
    expect(await main.findByText(answer)).toBeInTheDocument();
    const [path, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(path).toBe("/api/robot-team-access/sign-in-link");
    expect(JSON.parse(String(init.body))).toEqual({ link: token, next: "/jobs/job-1" });
    expect(linkSignIn).toHaveBeenCalledTimes(1);
  });

  it("says an expired link has expired, and asks for the email when the link cannot be read", async () => {
    auth.currentUser = null;
    linkSignIn.mockRejectedValue(new CompanySignInLinkFailure("This sign-in link no longer works.", true));
    window.history.replaceState(null, "", `/jobs/job-1?link=${encodeURIComponent(emailedLink(Date.now() - 3600_000))}`);
    const expired = render(<CompanyJob />);
    fireEvent.click(await screen.findByRole("button", { name: "Sign in" }));
    expect(await screen.findByRole("heading", { level: 1, name: "This link has expired." })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Email me a new sign-in link" })).toBeInTheDocument();
    expired.unmount();
    // "emailed-token" is no link of ours: one email field, the same answer for any address.
    window.history.replaceState(null, "", "/jobs/job-1?link=emailed-token");
    render(<CompanyJob />);
    fireEvent.click(await screen.findByRole("button", { name: "Sign in" }));
    expect(await screen.findByRole("heading", { level: 1, name: "This link no longer works." })).toBeInTheDocument();
    const ask = within(screen.getByRole("form", { name: "Email me a new sign-in link" }));
    fetchMock.mockResolvedValueOnce({ ok: true, status: 202, json: async () => ({ ok: true, message: "If that address belongs to an approved deployment company, we have emailed it a sign-in link. It works once, for 15 minutes." }) });
    fireEvent.change(ask.getByLabelText("Email"), { target: { value: "team@example.test" } });
    fireEvent.click(ask.getByRole("button", { name: "Email me a new sign-in link" }));
    expect(await ask.findByRole("status")).toHaveTextContent("If that address belongs to an approved deployment company");
    expect(JSON.parse(String((fetchMock.mock.calls[0] as [string, RequestInit])[1].body))).toEqual({ email: "team@example.test", next: "/jobs/job-1" });
  });

  // Review of #1484: a link that expired more than 30 days ago is past what the server renews (it sends nothing for it),
  // so the page asks for the email, as for a link it cannot read, instead of a press that never sends.
  it("asks for the email when the link expired too long ago to be renewed", async () => {
    auth.currentUser = null;
    linkSignIn.mockRejectedValue(new CompanySignInLinkFailure("This sign-in link no longer works.", true));
    window.history.replaceState(null, "", `/jobs/job-1?link=${encodeURIComponent(emailedLink(Date.now() - 31 * 24 * 3600_000))}`);
    render(<CompanyJob />);
    fireEvent.click(await screen.findByRole("button", { name: "Sign in" }));
    expect(await screen.findByRole("heading", { level: 1, name: "This link has expired." })).toBeInTheDocument();
    const ask = within(screen.getByRole("form", { name: "Email me a new sign-in link" }));
    expect(ask.getByLabelText("Email")).toBeInTheDocument();
    expect(screen.getByRole("main")).toHaveTextContent("Enter your company's email");
  });

  // Review, 2026-11-27: a failure for the moment keeps the link; only the server's sign_in_link_invalid ends it.
  it("keeps the link after a 503 or a lost connection and offers the press again", async () => {
    auth.currentUser = null;
    linkSignIn.mockRejectedValueOnce(new CompanySignInLinkFailure("Sign-in is temporarily unavailable. Try again shortly.", false))
      .mockRejectedValueOnce(new TypeError("Failed to fetch"))
      .mockReturnValueOnce(new Promise(() => undefined));
    render(<CompanyJob />);
    fireEvent.click(await screen.findByRole("button", { name: "Sign in" }));
    expect(await screen.findByRole("heading", { name: "Sign in to see this job" })).toBeInTheDocument();
    expect(screen.getByRole("status").textContent).toBe("Sign-in is temporarily unavailable. Try again shortly.");
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
    await waitFor(() => expect(linkSignIn).toHaveBeenCalledTimes(2));
    expect(await screen.findByRole("heading", { name: "Sign in to see this job" })).toBeInTheDocument();
    expect(screen.getByRole("status").textContent).toBe("Sign-in is temporarily unavailable. Try again shortly.");
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
    await waitFor(() => expect(linkSignIn).toHaveBeenCalledTimes(3));
    expect(linkSignIn.mock.calls.every(([link]) => link === "emailed-token")).toBe(true);
    expect(screen.queryByRole("heading", { level: 1, name: "This link has been used." })).toBeNull();
  });
});

describe("the site's labelled answers on the company's page", () => {
  it("folds only the site's words and shows its answers whole as a list after them", async () => {
    fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ item: item({
      sentence: "Move a capsule into a container.\n\nWhat the robot handles: Glass vials.\n\nAnything unusual: Wet floor." }) }) });
    render(<CompanyJob />);
    const job = await screen.findByRole("region", { name: "The job" });
    expect(job.querySelector(".company-job-description")).toHaveTextContent(/^Move a capsule into a container\.$/);
    const list = job.querySelector("dl.job-description-details") as HTMLElement;
    expect(within(list).getByText("What the robot handles").nextElementSibling).toHaveTextContent(/^Glass vials$/);
    expect(within(list).getByText("Anything unusual").nextElementSibling).toHaveTextContent(/^Wet floor$/);
  });
});
