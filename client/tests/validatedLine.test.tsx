/**
 * The "Validated" line (owner-approved, 2026-11-30): one short line on every Find jobs card and the company's job page of
 * what makes the job real, in plain words, from facts a company already reads. Never "verified site": only the poster's
 * email is checked, and the line says so.
 */
import { render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CompanyJobPage } from "@/types/taskBrowse";
import { COMPANY_RESPONSE_STATEMENT, COMPANY_RESPONSE_STATEMENT_VERSION } from "@/lib/companyResponses";
import { answersShownIn, postedAgoInWords, validatedLineParts } from "@/lib/jobValidated";

const auth = vi.hoisted(() => ({ loading: false, currentUser: { uid: "u1", email: "team@example.test" } }));
vi.mock("@/contexts/AuthContext", () => ({ useOptionalAuth: () => auth, useAuth: () => auth }));
vi.mock("@/lib/firebaseAuthHeaders", () => ({ withFirebaseAuthHeaders: async (_user: unknown, headers: Record<string, string> = {}) =>
  ({ ...headers, Authorization: "Bearer test-token" }) }));
vi.mock("@/lib/csrf", () => ({ withCsrfHeader: async (headers: Record<string, string>) => ({ ...headers, "X-CSRF-Token": "local-test" }) }));
vi.mock("wouter", () => ({ useParams: () => ({ jobId: "job-1" }), Link: ({ href, children }: { href: string; children: unknown }) =>
  <a href={href}>{children as never}</a> }));

const { TaskBrowse } = await import("@/components/site/TaskBrowse");
const { default: CompanyJob } = await import("@/pages/CompanyJob");

const NOW = Date.parse("2026-11-30T12:00:00.000Z");
const VALIDATED = { emailVerified: true, approved: true, decider: "decide", wanted: "3_months", answered: 5, video: false } as const;
const fetchMock = vi.fn();
beforeEach(() => { fetchMock.mockReset(); vi.stubGlobal("fetch", fetchMock); vi.useFakeTimers({ toFake: ["Date"], now: NOW }); });

describe("the line's words", () => {
  it("names only what was checked as checked, then the site's own answers, then the job's own facts", () => {
    expect(validatedLineParts(VALIDATED, "2026-11-28T09:00:00.000Z", NOW)).toEqual(["Poster's email verified", "Approved to go ahead",
      "Poster decides", "Wanted within three months", "5 questions answered", "Posted 2 days ago"]);
    expect(validatedLineParts({ answered: 1, video: true, decider: "recommend", wanted: "asap" }, "2026-11-30T01:00:00.000Z", NOW))
      .toEqual(["Poster recommends", "Wanted as soon as possible", "Video", "1 question answered", "Posted today"]);
    expect(validatedLineParts({ answered: 0, video: false }, "", NOW)).toEqual([]);
    // A described job whose poster is not proven yet (owner, 2026-12-02): said as such, never as verified.
    expect(validatedLineParts({ emailVerified: false, answered: 0, video: false }, "", NOW)).toEqual(["Poster's email not verified yet"]);
    for (const part of validatedLineParts(VALIDATED, "2026-11-28T09:00:00.000Z", NOW)) expect(part).not.toMatch(/verified site|site verified/i);
  });

  it("says how long ago it was posted", () => {
    expect(postedAgoInWords("2026-11-29T11:00:00.000Z", NOW)).toBe("Posted yesterday");
    expect(postedAgoInWords("2026-11-20T12:00:00.000Z", NOW)).toBe("Posted 10 days ago");
    expect(postedAgoInWords("2026-10-01T12:00:00.000Z", NOW)).toBe("Posted 2 months ago");
    expect(postedAgoInWords("not a date", NOW)).toBeNull();
  });
});

describe("the line on a Find jobs card and on the job page", () => {
  it("is one line on the card, under the title", async () => {
    fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ items: [{ id: "job-1", stage: "ready",
      title: "Carton palletizing opportunity", taskFamily: "Pallet handling", region: "Austin, Texas, United States", evaluationAvailable: false,
      publishedAtIso: "2026-11-28T09:00:00.000Z", thumbnailUrl: null, headline: "Stack cartons on pallets", sentence: "Stack the cartons.",
      validated: VALIDATED }], access: { status: "approved", signedIn: true, emailVerified: true, allowed: true, staff: false } }) });
    render(<TaskBrowse />);
    const line = await screen.findByRole("list", { name: "Validated" });
    expect(line.closest("li#job-job-1")).not.toBeNull();
    expect(within(line).getAllByRole("listitem").map(item => item.textContent)).toEqual(["Poster's email verified", "Approved to go ahead",
      "Poster decides", "Wanted within three months", "5 questions answered", "Posted 2 days ago"]);
  });

  it("shows no line on a card without the facts", async () => {
    fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ items: [{ id: "job-1", stage: "ready",
      title: "Carton palletizing opportunity", taskFamily: "Pallet handling", region: "", evaluationAvailable: false,
      publishedAtIso: "2026-11-28T09:00:00.000Z", thumbnailUrl: null, headline: "Stack cartons on pallets", sentence: "Stack the cartons." }],
      access: { status: "approved", signedIn: true, emailVerified: true, allowed: true, staff: false } }) });
    render(<TaskBrowse />);
    await screen.findByText("Stack the cartons.");
    expect(screen.queryByRole("list", { name: "Validated" })).toBeNull();
  });

  it("is on the company's job page, under the title", async () => {
    const page: CompanyJobPage = { schemaVersion: "company_job_page.v1", id: "job-1", title: "Carton palletizing opportunity",
      taskFamily: "Pallet handling", headline: "Stack cartons on pallets", headlineFacts: [], fitSummary: [], simulationStatus: null,
      visitMustConfirm: [], aboutSite: [], publishedAtIso: "2026-11-28T09:00:00.000Z", sentence: "Stack cartons onto the pallet.", jobFacts: [],
      country: "Austin, Texas, United States", video: { state: "none" }, described: true, videoAsk: { askedAtIso: null },
      simulation: { state: "not_finished" }, simulationDownload: { state: "not_finished" }, myAnswer: null, packetFacts: null,
      responseStatement: { version: COMPANY_RESPONSE_STATEMENT_VERSION, text: COMPANY_RESPONSE_STATEMENT }, validated: VALIDATED };
    fetchMock.mockResolvedValue({ ok: true, status: 200, json: async () => ({ item: page }) });
    render(<CompanyJob />);
    const line = await screen.findByRole("list", { name: "Validated" });
    expect(line).toHaveTextContent("Poster's email verified");
    expect(line).toHaveTextContent("Posted 2 days ago");
  });
});

describe("answers a view already shows in its facts", () => {
  it("leaves out the answers named, keeps the rest, and finds them by catalog key", () => {
    expect([...answersShownIn(["timing", "funding", "weight", null, undefined])].sort()).toEqual(["approved", "wanted"]);
    expect(validatedLineParts(VALIDATED, "2026-11-28T09:00:00.000Z", NOW, answersShownIn(["funding", "deciderRole", "timing"])))
      .toEqual(["Poster's email verified", "5 questions answered", "Posted 2 days ago"]);
    expect(validatedLineParts(VALIDATED, "2026-11-28T09:00:00.000Z", NOW, answersShownIn(["deciderRole"])))
      .toEqual(["Poster's email verified", "Approved to go ahead", "Wanted within three months", "5 questions answered", "Posted 2 days ago"]);
    expect(validatedLineParts({ ...VALIDATED, video: true }, "2026-11-28T09:00:00.000Z", NOW, answersShownIn(["funding", "deciderRole", "timing"])))
      .toContain("Video");
  });

  it("leaves them out on a card that shows them in its key facts, and keeps them where the card does not", async () => {
    const item = (keyFacts: unknown) => ({ id: "job-1", stage: "ready", title: "Carton palletizing opportunity", taskFamily: "Pallet handling",
      region: "Austin, Texas, United States", evaluationAvailable: false, publishedAtIso: "2026-11-28T09:00:00.000Z", thumbnailUrl: null,
      headline: "Stack cartons on pallets", sentence: "Stack the cartons.", validated: VALIDATED, keyFacts });
    const access = { status: "approved", signedIn: true, emailVerified: true, allowed: true, staff: false };
    fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ items: [item([
      { label: "When", value: "Within three months", kind: "business", key: "timing" }, { label: "Approval", value: "Yes, approved", kind: "business", key: "funding" },
      { label: "Who you're talking to", value: "I decide", kind: "business", key: "deciderRole" }])], access }) });
    const { unmount } = render(<TaskBrowse />);
    const line = await screen.findByRole("list", { name: "Validated" });
    expect(within(line).getAllByRole("listitem").map(entry => entry.textContent)).toEqual(["Poster's email verified", "5 questions answered", "Posted 2 days ago"]);
    expect(screen.getByText("Within three months")).toBeInTheDocument();
    unmount();
    // A fact whose value was too long for the card is not on it, so the line keeps that answer.
    fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ items: [item([
      { label: "When", value: "Within three months", kind: "business", key: "timing" }])], access }) });
    render(<TaskBrowse />);
    const kept = await screen.findByRole("list", { name: "Validated" });
    expect(within(kept).getAllByRole("listitem").map(entry => entry.textContent)).toEqual(["Poster's email verified", "Approved to go ahead", "Poster decides",
      "5 questions answered", "Posted 2 days ago"]);
  });

  it("leaves them out of the job page's line when its At a glance rows show them", async () => {
    const page = { schemaVersion: "company_job_page.v1", id: "job-1", title: "Carton palletizing opportunity", taskFamily: "Pallet handling",
      headline: "Stack cartons on pallets", headlineFacts: [], simulationStatus: null, visitMustConfirm: [], aboutSite: [],
      fitSummary: [{ key: "timing", label: "When", value: "Within three months", state: "stated" }, { key: "funding", label: "Approval", value: "Yes, approved", state: "stated" },
        { key: "deciderRole", label: "Who you're talking to", value: null, state: "unsure" }],
      publishedAtIso: "2026-11-28T09:00:00.000Z", sentence: "Stack cartons onto the pallet.", jobFacts: [],
      country: "Austin, Texas, United States", video: { state: "none" }, described: true, videoAsk: { askedAtIso: null },
      simulation: { state: "not_finished" }, simulationDownload: { state: "not_finished" }, myAnswer: null, packetFacts: null,
      responseStatement: { version: COMPANY_RESPONSE_STATEMENT_VERSION, text: COMPANY_RESPONSE_STATEMENT }, validated: VALIDATED } as CompanyJobPage;
    fetchMock.mockResolvedValue({ ok: true, status: 200, json: async () => ({ item: page }) });
    render(<CompanyJob />);
    const line = await screen.findByRole("list", { name: "Validated" });
    // The glance shows "When" and "Approval" as answers and "Not sure" for who decides, so the line keeps only the poster's part.
    expect(within(line).getAllByRole("listitem").map(entry => entry.textContent)).toEqual(["Poster's email verified", "Poster decides",
      "5 questions answered", "Posted 2 days ago"]);
  });
});
