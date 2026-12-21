/**
 * "Know if the visit is worth it" (owner, 2026-11-30): company-facing pages say the job packet tells a deployment company
 * whether a site visit is worth making, and the visit confirms; none says a company can decide without a visit. The
 * site-facing words are unchanged.
 */
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CompanyJobPage } from "@/types/taskBrowse";
import { COMPANY_RESPONSE_STATEMENT, COMPANY_RESPONSE_STATEMENT_VERSION } from "@/lib/companyResponses";
import { VISIT_WORTH_IT_LINE } from "@/lib/publicCopy";

const auth = vi.hoisted(() => ({ loading: false, currentUser: { uid: "u1", email: "team@example.test" } }));
vi.mock("@/contexts/AuthContext", () => ({ useOptionalAuth: () => auth, useAuth: () => auth }));
vi.mock("@/lib/firebaseAuthHeaders", () => ({ withFirebaseAuthHeaders: async (_user: unknown, headers: Record<string, string> = {}) =>
  ({ ...headers, Authorization: "Bearer test-token" }) }));
vi.mock("@/lib/csrf", () => ({ withCsrfHeader: async (headers: Record<string, string>) => ({ ...headers, "X-CSRF-Token": "local-test" }) }));
vi.mock("wouter", () => ({ useParams: () => ({ jobId: "job-1" }), Link: ({ href, children }: { href: string; children: unknown }) =>
  <a href={href}>{children as never}</a> }));

const { default: Partners } = await import("@/pages/Partners");
const { default: CompanyJob } = await import("@/pages/CompanyJob");

const fetchMock = vi.fn();
beforeEach(() => { fetchMock.mockReset(); vi.stubGlobal("fetch", fetchMock); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe("know from the job packet whether a site visit is worth it", () => {
  it("is the line's own words", () => {
    expect(VISIT_WORTH_IT_LINE).toBe("Review the job before deciding whether to visit.");
  });

  it("is said on Find jobs, and no company page says a company decides without a visit", () => {
    fetchMock.mockResolvedValue({ ok: true, status: 200, json: async () => ({ jobs: [] }) });
    render(<Partners />);
    expect(screen.getByText("See what businesses need before you make a site visit.")).toBeVisible();
    expect(screen.getByRole("heading", { name: "What a visit needs to confirm" })).toBeVisible();
    expect(document.body.textContent).not.toMatch(/without (?:a )?visit/i);
  });

  it("is said on the company's job page, over what a visit must confirm", async () => {
    const page: CompanyJobPage = { schemaVersion: "company_job_page.v1", id: "job-1", title: "Carton palletizing opportunity",
      taskFamily: "Pallet handling", headline: "Stack cartons on pallets", headlineFacts: [], fitSummary: [], simulationStatus: null,
      visitMustConfirm: ["Floor space around the cell and the ceiling height."], aboutSite: [], publishedAtIso: "2026-11-28T09:00:00.000Z",
      sentence: "Stack cartons onto the pallet.", jobFacts: [], country: "United States", video: { state: "none" }, described: true,
      videoAsk: { askedAtIso: null }, simulation: { state: "not_finished" }, simulationDownload: { state: "not_finished" }, myAnswer: null,
      packetFacts: null, responseStatement: { version: COMPANY_RESPONSE_STATEMENT_VERSION, text: COMPANY_RESPONSE_STATEMENT } };
    fetchMock.mockResolvedValue({ ok: true, status: 200, json: async () => ({ item: page }) });
    render(<CompanyJob />);
    const section = await screen.findByRole("region", { name: "A visit must confirm" });
    expect(within(section).getByText(VISIT_WORTH_IT_LINE)).toBeVisible();
    expect(document.body.textContent).not.toMatch(/without (?:a )?visit/i);
  });
});
