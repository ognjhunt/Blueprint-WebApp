import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CompanyJobPage } from "@/types/taskBrowse";
import { COMPANY_RESPONSE_STATEMENT, COMPANY_RESPONSE_STATEMENT_VERSION } from "@/lib/companyResponses";
import { setSimulationOnForTests } from "@/lib/simulationRequest";

// The simulation's own page parts: it is switched off by default (owner, 2026-12-24).
setSimulationOnForTests(true);

/**
 * A simulation built with SpAItial Proxima-1 (`website_company_simulation.v2`, owner, 2026-12-16) on the company's job page:
 * "View the simulation" opens the 3D view on the page (a GLB, drawn by `SimulationViewer`, loaded only then), and the lines
 * under the buttons say what the package holds and nothing about scene.usda. A version 1 package keeps its splat viewer
 * link and its text.
 */
const auth = vi.hoisted(() => ({ loading: false, currentUser: { uid: "u1", email: "team@example.test" } as null | { uid: string; email: string } }));
vi.mock("@/contexts/AuthContext", () => ({ useOptionalAuth: () => auth }));
vi.mock("@/lib/firebaseAuthHeaders", () => ({ withFirebaseAuthHeaders: async (user: unknown, headers: Record<string, string> = {}) =>
  user ? { ...headers, Authorization: "Bearer test-token" } : headers }));
vi.mock("@/lib/csrf", () => ({ withCsrfHeader: async (headers: Record<string, string>) => ({ ...headers, "X-CSRF-Token": "local-test" }) }));
vi.mock("wouter", () => ({ useParams: () => ({ jobId: "job-1" }) }));
// three.js is not drawn here: the lazy component is replaced by a marker that names the address it was given.
const loaded = vi.hoisted(() => ({ count: 0 }));
vi.mock("@/components/site/SimulationViewer", () => { loaded.count += 1;
  return { default: ({ url }: { url: string }) => <div data-testid="viewer" data-url={url} /> }; });

const { default: CompanyJob } = await import("@/pages/CompanyJob");
const { SIMULATION_DOWNLOAD_HINT, SIMULATION_DOWNLOAD_HINT_V2, SIMULATION_WITHOUT_OBJECT } = await import("@/lib/companyJobPage");

const GLB = "/api/company-media/jobs/job-1/scene.glb?capture=walkthrough-job-1&viewer=v&expires=4102444800&signature=s";
const base = (overrides: Partial<CompanyJobPage> = {}): CompanyJobPage => ({
  schemaVersion: "company_job_page.v1", id: "job-1", title: "Carton palletizing opportunity", taskFamily: "Pallet handling",
  headline: "Stack cartons on pallets", headlineFacts: [], fitSummary: [], simulationStatus: null, visitMustConfirm: [],
  aboutSite: [], publishedAtIso: "2026-11-12T10:00:00.000Z", sentence: "Stack cartons onto the pallet.", jobFacts: [],
  country: "United States", video: { state: "preparing" }, simulation: { state: "not_finished" },
  simulationDownload: { state: "not_finished" }, myAnswer: null, packetFacts: null,
  responseStatement: { version: COMPANY_RESPONSE_STATEMENT_VERSION, text: COMPANY_RESPONSE_STATEMENT }, ...overrides } as CompanyJobPage);
const v2 = (flags: string[] = ["job_object_not_identified"]) => base({ simulation: { state: "ready", glbUrl: GLB },
  simulationDownload: { state: "ready", url: "/api/company-media/jobs/job-1/simulation.zip?x=1", sizeBytes: 150_000_000,
    fileName: "simulation-1a2b3c4d.zip", version2: { flags } } });
const fetchMock = vi.fn();
const open = async (page: CompanyJobPage) => {
  fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ item: page }) });
  render(<CompanyJob />);
  await screen.findByRole("heading", { name: "Stack cartons on pallets" });
};
beforeEach(() => { fetchMock.mockReset(); vi.stubGlobal("fetch", (url: string, init?: RequestInit) => fetchMock(url, init));
  auth.currentUser = { uid: "u1", email: "team@example.test" }; });

describe("a job whose simulation is a version 2 package", () => {
  it("opens the 3D view on the page when 'View the simulation' is pressed, with the ticketed address, and not before", async () => {
    await open(v2());
    expect(screen.queryByRole("link", { name: "View the simulation" })).toBeNull();
    expect(screen.queryByTestId("viewer")).toBeNull();
    const button = screen.getByRole("button", { name: "View the simulation" });
    expect(button).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(button);
    expect(await screen.findByTestId("viewer")).toHaveAttribute("data-url", GLB);
    expect(button).toHaveAttribute("aria-expanded", "true");
    fireEvent.click(button);
    expect(screen.queryByTestId("viewer")).toBeNull();
  });

  it("says what the package holds, with no scene.usda and no 'room only'", async () => {
    await open(v2());
    expect(screen.getByText(SIMULATION_DOWNLOAD_HINT_V2)).toBeInTheDocument();
    for (const word of ["MuJoCo (mujoco/)", "Isaac Sim (isaac_sim/)", "URDF (urdf/)", "GLB (glb/)", "success_rule.json", "objects.json"])
      expect(SIMULATION_DOWNLOAD_HINT_V2).toContain(word);
    expect(document.body.textContent).not.toContain("scene.usda");
    expect(screen.queryByText(SIMULATION_WITHOUT_OBJECT)).toBeNull();
    expect(screen.getByText("Every object the site filmed is a separate body in it.")).toBeInTheDocument();
    expect(screen.getByText("The job's object is among them, but not marked.")).toBeInTheDocument();
  });

  it("says that the job's object is not marked only when the flag says so, and says what a flag says", async () => {
    await open(v2(["intrinsics_estimated", "isaac_sim_dropped_for_size", "viewer_too_large"]));
    expect(screen.queryByText("The job's object is among them, but not marked.")).toBeNull();
    expect(screen.getByText("The camera settings behind it were estimated; the video did not carry them.")).toBeInTheDocument();
    expect(screen.getByText("The Isaac Sim files (isaac_sim/) are not in this package: it was over the size limit.")).toBeInTheDocument();
    expect(screen.getByText("The 3D view is not available: its file was over the size limit.")).toBeInTheDocument();
  });
});

describe("a job whose simulation is a version 1 package", () => {
  it("keeps the splat viewer link and its text", async () => {
    await open(base({ simulation: { state: "ready", viewerUrl: "/splat-viewer/index.html?content=x" },
      simulationDownload: { state: "ready", url: "/api/company-media/jobs/job-1/simulation.zip?x=1", sizeBytes: 150_000_000, fileName: "simulation-1a2b3c4d.zip" } }));
    expect(screen.getByRole("link", { name: "View the simulation" })).toHaveAttribute("href", "/splat-viewer/index.html?content=x");
    expect(screen.queryByRole("button", { name: "View the simulation" })).toBeNull();
    expect(screen.getByText(SIMULATION_DOWNLOAD_HINT)).toBeInTheDocument();
    expect(SIMULATION_DOWNLOAD_HINT).toContain("Open scene.usda first");
    await waitFor(() => expect(loaded.count).toBeLessThanOrEqual(1));
  });
});
