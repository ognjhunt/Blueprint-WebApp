/**
 * Simulation is switched off (owner, 2026-12-24): no page for a site, a company or a visitor offers, mentions or shows
 * one. These run with the switch off, its default; the feature's own tests turn it on.
 */
import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CompanyJobPage } from "@/types/taskBrowse";
import { COMPANY_RESPONSE_STATEMENT, COMPANY_RESPONSE_STATEMENT_VERSION } from "@/lib/companyResponses";

const auth = vi.hoisted(() => ({ loading: false, currentUser: { uid: "u1", email: "team@example.test" } as null | { uid: string; email: string } }));
vi.mock("@/contexts/AuthContext", () => ({ useOptionalAuth: () => auth }));
vi.mock("@/lib/firebaseAuthHeaders", () => ({ withFirebaseAuthHeaders: async (_user: unknown, headers: Record<string, string> = {}) => headers }));
vi.mock("@/lib/csrf", () => ({ withCsrfHeader: async (headers: Record<string, string>) => headers }));
vi.mock("wouter", () => ({ useParams: () => ({ jobId: "job-1" }) }));

const { default: CompanyJob } = await import("@/pages/CompanyJob");

const fetchMock = vi.fn();
const json = (value: unknown, status = 200) => ({ ok: status >= 200 && status < 300, status, json: async () => value });
beforeEach(() => {
  fetchMock.mockReset(); vi.stubGlobal("fetch", fetchMock);
  auth.currentUser = { uid: "u1", email: "team@example.test" };
  window.history.replaceState(null, "", "/");
});
const noSimulation = () => expect(document.body.textContent ?? "").not.toMatch(/simulat|3D view/i);

/** A job page as an older server would send it, with every simulation field filled: the page still shows none. */
const page = (overrides: Partial<CompanyJobPage> = {}): CompanyJobPage => ({
  schemaVersion: "company_job_page.v1", id: "job-1", title: "Carton palletizing opportunity", taskFamily: "Pallet handling",
  headline: "Stack cartons on pallets", headlineFacts: [], fitSummary: [], visitMustConfirm: [], aboutSite: [],
  publishedAtIso: "2026-12-20T10:00:00.000Z", sentence: "Stack the cartons onto the pallet.", jobFacts: [], country: "United States",
  video: { state: "preparing" }, myAnswer: null, packetFacts: null,
  responseStatement: { version: COMPANY_RESPONSE_STATEMENT_VERSION, text: COMPANY_RESPONSE_STATEMENT },
  simulationStatus: "A simulation of the site is built when a company asks for one.", simulationRequest: { state: "can_ask" },
  simulation: { state: "not_finished" }, simulationDownload: { state: "not_finished" }, ...overrides });

describe("the company's job page", () => {
  it("offers no simulation to ask for and says nothing of one", async () => {
    fetchMock.mockResolvedValueOnce(json({ item: page() }));
    render(<CompanyJob />);
    await screen.findByRole("heading", { level: 1, name: "Stack cartons on pallets" });
    expect(screen.queryByRole("button", { name: "Ask for a simulation" })).toBeNull();
    noSimulation();
  });

  it("shows no view or download of a stored simulation", async () => {
    fetchMock.mockResolvedValueOnce(json({ item: page({ simulationStatus: null, simulationRequest: undefined,
      simulation: { state: "ready", viewerUrl: "/viewer?content=x" },
      simulationDownload: { state: "ready", url: "/api/company-media/jobs/job-1/simulation.zip", objectIncluded: false,
        successRuleIncluded: false, fileName: "simulation.zip", sizeBytes: 1000 } }) }));
    render(<CompanyJob />);
    await screen.findByRole("heading", { level: 1, name: "Stack cartons on pallets" });
    expect(document.querySelector('a[href*="simulation"], a[href*="viewer"]')).toBeNull();
    noSimulation();
  });

  it("names no simulation to a signed-out visitor", async () => {
    auth.currentUser = null;
    const ref = `l-${"a".repeat(32)}`;
    fetchMock.mockResolvedValue(json({ jobs: [{ ref, kind: "Palletizing", country: "United States", postedOn: "2026-12-20", simulationReady: true }] }));
    vi.doMock("wouter", () => ({ useParams: () => ({ jobId: ref }) }));
    vi.resetModules();
    const { default: Gated } = await import("@/pages/CompanyJob");
    render(<Gated />);
    expect(await screen.findByText(/Posted December 20, 2026/)).toBeInTheDocument();
    expect(screen.getByRole("list", { name: "What an approved company sees" }).children).toHaveLength(2);
    noSimulation();
    vi.doUnmock("wouter");
  });
});
