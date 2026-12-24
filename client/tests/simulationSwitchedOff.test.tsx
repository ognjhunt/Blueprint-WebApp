/**
 * Simulation is switched off (owner, 2026-12-24): no page for a site, a company or a visitor offers, mentions or shows
 * one. These run with the switch off, its default; the feature's own tests turn it on.
 */
import { cleanup, render, screen } from "@testing-library/react";
import { readyAnswer } from "./fixtures/siteAnswer";
import type { JobOutlook } from "@/lib/jobOutlook";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CompanyJobPage } from "@/types/taskBrowse";
import { COMPANY_RESPONSE_STATEMENT, COMPANY_RESPONSE_STATEMENT_VERSION } from "@/lib/companyResponses";

const auth = vi.hoisted(() => ({ loading: false, currentUser: { uid: "u1", email: "team@example.test" } as null | { uid: string; email: string } }));
vi.mock("@/contexts/AuthContext", () => ({ useOptionalAuth: () => auth }));
vi.mock("@/lib/firebaseAuthHeaders", () => ({ withFirebaseAuthHeaders: async (_user: unknown, headers: Record<string, string> = {}) => headers }));
// The public words about a posted job, as they read once posting is open.
vi.mock("@/lib/client-env", async (original) => ({ ...(await original<typeof import("@/lib/client-env")>()), POSTING_OPEN: true }));
vi.mock("@/lib/csrf", () => ({ withCsrfHeader: async (headers: Record<string, string>) => headers }));
vi.mock("wouter", () => ({ useParams: () => ({ jobId: "job-1" }) }));

const { default: CompanyJob } = await import("@/pages/CompanyJob");
const { TaskBrowse } = await import("@/components/site/TaskBrowse");
const { SiteAnswer, sureReason } = await import("@/components/site/SiteAnswer");
const { SiteAnswerDetail } = await import("@/components/site/SiteAnswerDetails");
const { RobotFit } = await import("@/components/site/RobotFit");
const { TaskThumbnail } = await import("@/components/site/TaskThumbnail");
const { default: Beta } = await import("@/pages/Beta");
const { captureGroundedPublicCopy } = await import("@/lib/captureGroundedLanguage");
const { siteAssessment } = await import("@/lib/evaluationPricing");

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

describe("the job library", () => {
  const card = (id: string, extra: Record<string, unknown>) => ({ id, title: "Carton palletizing opportunity", headline: id, taskFamily: "Palletizing",
    siteType: "", region: "Columbus, OH, United States", objects: "", cycleTarget: "", pilotTiming: "", pilotBudget: "", opportunity: "open",
    stage: "capture", evaluationAvailable: false, publishedAtIso: new Date().toISOString(), thumbnailUrl: null, hasVideo: true, ...extra });
  const access = { status: "approved", signedIn: true, emailVerified: true, allowed: true, staff: false };

  it("has no simulation filter or label, and an old address with that filter hides no job", async () => {
    window.history.replaceState(null, "", "/for-robot-teams?test=1");
    fetchMock.mockResolvedValue(json({ access, items: [card("Stack cartons", { simulationDownloadAvailable: true, simulationStage: "simulation_built" }),
      card("Pick bins", { simulationDownloadAvailable: false, simulationStage: "simulation_on_request" })] }));
    render(<TaskBrowse />);
    expect(await screen.findByRole("heading", { name: "Stack cartons" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Pick bins" })).toBeInTheDocument();
    expect(screen.getByText("2 jobs")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Clear filters" })).toBeNull();
    noSimulation();
  });
});

describe("the site's job page", () => {
  const shared = { ...readyAnswer, sharing: { state: "visible" as const, sharedAtIso: "2026-12-20T00:00:00.000Z" } };
  const draw = (outlook: JobOutlook | null, extra: Record<string, unknown> = {}) => render(<SiteAnswer token="t" answer={shared}
    outlook={outlook} successRule="The carton is on the cart" sceneViewUrl="https://viewer.example.test/scene"
    simulationContents={{ objectIncluded: false, successRuleIncluded: false }} {...extra} />);

  it("reads a job with its video as finished: no simulation, no waiting line, and the site's own rule kept", () => {
    draw({ phase: "video_ready", reason: null, sentence: null });
    expect(document.querySelector("#site-job-simulation")).toBeNull();
    expect(screen.getByText("You said done means: The carton is on the cart.")).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/preparing your job/i);
    noSimulation();
  });

  it("says the job is being prepared while it is, the site's step when it waits on one, and why when it ended", () => {
    for (const [outlook, line] of [
      [{ phase: "building", reason: null, sentence: null }, "We are preparing your job."],
      [null, "We are preparing your job."],
      [{ phase: "building", reason: "step_failed", sentence: "A step on our side failed. Nothing is needed from you." },
        "A step on our side failed. Nothing is needed from you."],
      [{ phase: "waiting_on_site", reason: "task_not_named", sentence: null }, "Tell us what the robot should do."],
      [{ phase: "no_test", reason: "window_expired", sentence: "The time for this job ran out." }, "The time for this job ran out."],
    ] as Array<[JobOutlook | null, string]>) {
      draw(outlook);
      expect(screen.getByText(line)).toBeInTheDocument();
      noSimulation();
      cleanup();
    }
  });

  it("measures no reach 'in the simulation' and shows no scene line in the details", () => {
    const pick = { ...(readyAnswer as Extract<typeof readyAnswer, { state: "ready" }>).pick!, sceneChecked: true,
      checks: [{ key: "reach" as const, outcome: "pass" as const, estimated: false, basis: "scene_measured" as const, text: "Reach is enough." }] };
    expect(sureReason(pick)).toBeNull();
    render(<SiteAnswerDetail answer={{ ...shared, pick }} screen="why" onBack={() => undefined}
      robotCheck={{ line: "In the scene rebuilt from your video, the UR10e does not fit.", pickChecked: true, doesNotFit: true }} />);
    expect(document.body.textContent).not.toMatch(/scene rebuilt/);
    noSimulation();
    cleanup();
    render(<RobotFit fit={{ route: "scene", status: "ran", counts: { fits: 1, fitsSpec: 0, doesntFit: 0, unknown: 0 },
      models: [{ name: "UR10e", manufacturer: "Universal Robots", verdict: "fits", failedChecks: [], openChecks: [] }] } as never} />);
    noSimulation();
  });
});

describe("the site's job page, as its owner link loads it", () => {
  it("offers no 3D view and asks nothing that only a simulation needed", async () => {
    Object.defineProperty(window.navigator, "userAgent", { configurable: true,
      value: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/126.0 Safari/537.36" });
    const { loadJobPageLaterSections } = await import("@/components/site/jobPageLaterSections");
    await loadJobPageLaterSections();
    vi.doMock("wouter", () => ({ useRoute: () => [true, { token: "tok" }], useLocation: () => ["/capture-upload/test", vi.fn()] }));
    vi.resetModules();
    const { default: SelfCaptureUpload } = await import("@/pages/SelfCaptureUpload");
    const later = await import("@/components/site/jobPageLaterSections");
    await later.loadJobPageLaterSections();
    const sharing = { state: "visible", sharedAtIso: "2026-12-20T00:00:00.000Z" };
    const companies = { interested: false, entries: [] };
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith("/api/self-capture/uploads/tok/status")) return json({ ok: true, state: "open", accepts: ["mov", "mp4"],
        captureReceived: true, uploadState: "processing_ready" });
      if (url === "/api/site-task-brief/tok/status") return json({ scope: "owner", captureReceived: true,
        answer: { ...readyAnswer, sharing, companies }, outlook: { phase: "video_ready", reason: null, sentence: null },
        sceneViewUrl: "https://viewer.example.test/scene", destinationAnswered: true,
        successThresholds: { proposalDigest: "d", state: "proposed", thresholds: [] },
        status: { decision: "awaiting_teams", headline: "Your job is posted for approved deployment companies. Nothing is needed from you.",
          operatorAction: null, outcome: null, missingViews: [], nextUpdateIso: null },
        companyStatus: { sharing, descriptionOnly: false, companies,
          companiesRead: { sentence: { text: "Stack cartons" }, successRule: { text: "The carton is on the cart" } } } });
      if (url === "/api/site-task-brief/tok") return json({ ready: true, scope: "owner", brief: { summary: "Stack cartons", captureMode: "self_capture",
        proposed: [], unresolved: [], confirmedAtIso: null, successCriteria: { unknown: false, successDefinition: "The carton is on the cart" } } });
      return json({ ok: true, ready: false });
    }));
    render(<SelfCaptureUpload />);
    await screen.findByTestId("video-job");
    await screen.findByText("“The carton is on the cart”");
    expect(document.querySelector('a[href*="viewer.example"]')).toBeNull();
    // Said once, where companies read it.
    expect(screen.queryByText("You said done means: The carton is on the cart.")).toBeNull();
    noSimulation();
    vi.doUnmock("wouter");
  });
});

describe("a job's picture", () => {
  it("never shows a render of a simulation: the drawing in its place, and a frame of the video as before", () => {
    const { unmount } = render(<TaskThumbnail src="/render.webp" source="simulation_render" title="Stack cartons" taskFamily="Palletizing" />);
    expect(document.querySelector("img")).toBeNull();
    expect(screen.getByText("Job illustration · not a site photo")).toBeInTheDocument();
    noSimulation();
    unmount();
    render(<TaskThumbnail src="/frame.webp" source="company_clip_frame" title="Stack cartons" taskFamily="Palletizing" />);
    expect(screen.getByRole("img", { name: "A frame of the site's video: Stack cartons" })).toHaveAttribute("src", "/frame.webp");
  });
});

describe("the public words about a posted job", () => {
  it("offer and name no simulation: the questions page, the summary and the price", () => {
    render(<Beta />);
    expect(screen.getByRole("region", { name: "Your job packet" })).toHaveTextContent("It does not certify performance or safety.");
    noSimulation();
    for (const words of [captureGroundedPublicCopy.productSummary, siteAssessment.summary, ...siteAssessment.covers])
      expect(words).not.toMatch(/simulat/i);
    expect(captureGroundedPublicCopy.productSummary).toContain("never certifies physical performance or safety");
  });
});
