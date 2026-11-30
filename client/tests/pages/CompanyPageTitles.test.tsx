import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { COMPANY_RESPONSE_STATEMENT, COMPANY_RESPONSE_STATEMENT_VERSION } from "@/lib/companyResponses";
import { PILOT_OFFER_STATEMENT, PILOT_OFFER_STATEMENT_VERSION } from "@/lib/pilotOffers";
import { HOME_SEO_DESCRIPTION } from "@/lib/publicCopy";
import type { CompanyJobPage } from "@/types/taskBrowse";

/**
 * Stress test 2026-11-29 (J-23; owner-approved): the company's job page and the deployment offer form carried the home
 * page's tab title ("Blueprint | Post a job for robots.") and its description, written for sites. Each says what it is.
 * The SEO component is read through its props here (the test setup renders no Helmet).
 */
const seo = vi.hoisted(() => ({ seen: [] as Array<{ title: string; description: string; noIndex?: boolean }> }));
vi.mock("@/components/SEO", () => ({ SEO: (props: { title: string; description: string; noIndex?: boolean }) => { seo.seen.push(props); return null; } }));
const auth = vi.hoisted(() => ({ loading: false, currentUser: { uid: "u1", email: "team@example.test" } as null | { uid: string; email: string } }));
vi.mock("@/contexts/AuthContext", () => ({ useOptionalAuth: () => auth, useAuth: () => auth }));
vi.mock("@/lib/firebaseAuthHeaders", () => ({ withFirebaseAuthHeaders: async (user: unknown, headers: Record<string, string> = {}) =>
  user ? { ...headers, Authorization: "Bearer test-token" } : headers }));
vi.mock("@/lib/csrf", () => ({ withCsrfHeader: async (headers: Record<string, string>) => ({ ...headers, "X-CSRF-Token": "local-test" }) }));
vi.mock("wouter", () => ({ useParams: () => ({ jobId: "job-1" }), Link: ({ href, children, className }: { href: string; children: unknown; className?: string }) =>
  <a href={href} className={className}>{children as never}</a> }));
vi.mock("@/components/blueprint/app/AppShell", () => ({ AppShell: ({ children }: { children: unknown }) => <main>{children as never}</main> }));

const { default: CompanyJob } = await import("@/pages/CompanyJob");
const { default: PilotOfferSettings } = await import("@/pages/PilotOfferSettings");

const item = (): CompanyJobPage => ({
  schemaVersion: "company_job_page.v1", id: "job-1", title: "Carton palletizing opportunity", taskFamily: "Pallet handling",
  headline: "Stack cartons on pallets", headlineFacts: [], fitSummary: [], simulationStatus: null, visitMustConfirm: [], aboutSite: [],
  publishedAtIso: "2026-11-12T10:00:00.000Z", sentence: "Stack cartons onto the pallet.", jobFacts: [], country: "United States",
  video: { state: "preparing" }, simulation: { state: "not_finished" }, simulationDownload: { state: "not_finished" }, myAnswer: null,
  packetFacts: null, responseStatement: { version: COMPANY_RESPONSE_STATEMENT_VERSION, text: COMPANY_RESPONSE_STATEMENT } });
const fetchMock = vi.fn();
beforeEach(() => { seo.seen.length = 0; fetchMock.mockReset(); vi.stubGlobal("fetch", fetchMock); });

describe("the tab title and description of a company's pages", () => {
  it("names the company's job page Job | Blueprint, with a description of its own, in every state", async () => {
    fetchMock.mockResolvedValue({ ok: true, status: 200, json: async () => ({ item: item() }) });
    render(<CompanyJob />);
    expect(await screen.findByRole("heading", { name: "Stack cartons on pallets" })).toBeInTheDocument();
    expect(seo.seen.length).toBeGreaterThan(0);
    for (const props of seo.seen) {
      expect(props.title).toBe("Job | Blueprint");
      expect(props.description).not.toBe(HOME_SEO_DESCRIPTION);
      expect(props.description).toMatch(/deployment compan/i);
      expect(props.description).not.toMatch(/pilot|\$\s?\d/i);
    }
  });

  it("names the offer form Your deployment offer | Blueprint, with a description of its own", async () => {
    fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ offer: null,
      statement: { version: PILOT_OFFER_STATEMENT_VERSION, text: PILOT_OFFER_STATEMENT } }) });
    render(<PilotOfferSettings />);
    expect(await screen.findByText("You have no deployment offer yet.")).toBeVisible();
    expect(seo.seen.length).toBeGreaterThan(0);
    for (const props of seo.seen) {
      expect(props.title).toBe("Your deployment offer | Blueprint");
      expect(props.description).not.toBe(HOME_SEO_DESCRIPTION);
      expect(props.description).toMatch(/offer/i);
      expect(props.description).not.toMatch(/pilot|\$\s?\d/i);
    }
  });
});
