import { render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CompanyJobPage } from "@/types/taskBrowse";
import { COMPANY_RESPONSE_STATEMENT, COMPANY_RESPONSE_STATEMENT_VERSION } from "@/lib/companyResponses";

/**
 * Owner, 2026-11-30 (X-8): every email to a company about a job links to `#your-response` on its job page, which lands on
 * the company's response with its heading focused: the response form, or Confirm when the site asked for the company's
 * offer and waits on it.
 */
const auth = vi.hoisted(() => ({ loading: false, currentUser: { uid: "u1", email: "team@example.test" } as null | { uid: string; email: string } }));
vi.mock("@/contexts/AuthContext", () => ({ useOptionalAuth: () => auth, useAuth: () => auth }));
vi.mock("@/lib/firebaseAuthHeaders", () => ({ withFirebaseAuthHeaders: async (user: unknown, headers: Record<string, string> = {}) =>
  user ? { ...headers, Authorization: "Bearer test-token" } : headers }));
vi.mock("@/lib/csrf", () => ({ withCsrfHeader: async (headers: Record<string, string>) => ({ ...headers, "X-CSRF-Token": "local-test" }) }));
vi.mock("wouter", () => ({ useParams: () => ({ jobId: "job-1" }), Link: ({ href, children }: { href: string; children: unknown }) =>
  <a href={href}>{children as never}</a> }));

const { default: CompanyJob } = await import("@/pages/CompanyJob");

const TERMS = { weeks: 6, sitePays: { kind: "nothing" as const }, siteProvides: [], earliestStart: "within_month" as const,
  afterPilot: "undecided" as const };
const item = (overrides: Partial<CompanyJobPage> = {}): CompanyJobPage => ({
  schemaVersion: "company_job_page.v1", id: "job-1", title: "Carton palletizing opportunity", taskFamily: "Pallet handling",
  headline: "Stack cartons on pallets", headlineFacts: [], fitSummary: [], simulationStatus: null, visitMustConfirm: [], aboutSite: [],
  publishedAtIso: "2026-11-12T10:00:00.000Z", sentence: "Stack cartons onto the pallet.", jobFacts: [], country: "United States",
  video: { state: "preparing" }, simulation: { state: "not_finished" }, simulationDownload: { state: "not_finished" }, myAnswer: null,
  packetFacts: null, responseStatement: { version: COMPANY_RESPONSE_STATEMENT_VERSION, text: COMPANY_RESPONSE_STATEMENT }, ...overrides });
const fetchMock = vi.fn();
const scrolled: Element[] = [];
beforeEach(() => {
  fetchMock.mockReset(); vi.stubGlobal("fetch", fetchMock);
  scrolled.length = 0;
  Element.prototype.scrollIntoView = vi.fn(function (this: Element) { scrolled.push(this); }) as never;
});
afterEach(() => { vi.unstubAllGlobals(); window.history.replaceState(null, "", "/"); });

describe("a company's emailed link lands on its response", () => {
  it("opens the response form for #your-response, its heading focused", async () => {
    window.history.replaceState(null, "", "/jobs/job-1#your-response");
    fetchMock.mockResolvedValue({ ok: true, status: 200, json: async () => ({ item: item() }) });
    render(<CompanyJob />);
    const section = await screen.findByRole("region", { name: "Your response" });
    expect(section).toHaveAttribute("id", "your-response");
    await waitFor(() => expect(within(section).getByRole("heading", { name: "Your response" })).toHaveFocus());
    expect(scrolled).toEqual([section]);
    // The page's own button goes to the same place.
    expect(screen.getByRole("link", { name: /Apply or respond/ })).toHaveAttribute("href", "#your-response");
  });

  it("opens Confirm instead when the site asked for the company's offer and waits on it", async () => {
    window.history.replaceState(null, "", "/jobs/job-1#your-response");
    fetchMock.mockResolvedValue({ ok: true, status: 200, json: async () => ({ item: item({ pilotRequest: { state: "requested",
      requestedAtIso: "2026-11-27T10:00:00.000Z", terms: TERMS } }) }) });
    render(<CompanyJob />);
    const banner = await screen.findByRole("region", { name: "Your deployment offer" });
    await waitFor(() => expect(within(banner).getByRole("heading", { name: "The site asked for your deployment offer." })).toHaveFocus());
    expect(scrolled).toEqual([banner]);
  });

  it("moves nothing without the fragment", async () => {
    window.history.replaceState(null, "", "/jobs/job-1");
    fetchMock.mockResolvedValue({ ok: true, status: 200, json: async () => ({ item: item() }) });
    render(<CompanyJob />);
    await screen.findByRole("region", { name: "Your response" });
    expect(scrolled).toEqual([]);
  });
});
