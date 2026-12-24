/**
 * The capture page, split by device.
 *
 * A desktop cannot film a workcell, so its page is the handoff: the code, the
 * copyable link, and the status of the phone — never a camera button that opens
 * a webcam at the operator's face. A phone gets the camera first. These tests
 * pin that split, because "a useless button on the laptop" and "no camera on
 * the phone" are the two ways it silently breaks.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import SelfCaptureUpload, { LAST_STATUS_HOLD_MS, SCENE_LINK_KEEP_MS, STATUS_POLL_TIMEOUT_MS, STATUS_READ_FAILED, STATUS_READ_RETRY, applicantsAsOf } from "@/pages/SelfCaptureUpload";
import { loadJobPageLaterSections } from "@/components/site/jobPageLaterSections";
import { RECORDING_RIGHTS_STATEMENT_V6, RECORDING_RIGHTS_STATEMENT_V8 } from "@/lib/recordingRightsStatement";
import { PRIVACY_URL, TERMS_URL } from "@/lib/legalAcceptance";

/**
 * The agreement line in a filming step: exactly the recorded sentence, with "Terms" and "Privacy Policy" linked as on the
 * start form (stress test 2026-11-30, STMT-2). Its text is read whole, since the links split it into several nodes.
 */
function expectAgreementLine(permission: HTMLElement, sentence: string) {
  const line = permission.querySelector<HTMLElement>("[data-consent-line]")!;
  expect(line).toBeVisible();
  expect(line.textContent).toBe(sentence);
  const links = within(line).getAllByRole("link");
  expect(links.map(link => [link.textContent, link.getAttribute("href"), link.getAttribute("target"), link.getAttribute("rel")]))
    .toEqual([["Terms", TERMS_URL, "_blank", "noreferrer"], ["Privacy Policy", PRIVACY_URL, "_blank", "noreferrer"]]);
}
import { READING_LINE } from "@/lib/jobOutlook";
import { processingFailure } from "../../../server/utils/taskPreparationOutcome";
import { allZeroEvaluation, cannotAssessAnswer, readingAnswer, readyAnswer, serverOutlookFor, winnerEvaluation } from "../fixtures/siteAnswer";
import { projectSimulationProof } from "@/lib/simulationProof";
import { setSimulationOnForTests } from "@/lib/simulationRequest";

const route = vi.hoisted(() => ({ token: "tok-e2e", navigate: vi.fn() }));
// The add-video statement's switch (`ADD_VIDEO_STATEMENT_V8`): the shipped position unless a test turns it on.
const addVideoSwitch = vi.hoisted(() => ({ on: undefined as boolean | undefined }));
vi.mock("@/lib/recordingRightsStatement", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/recordingRightsStatement")>();
  return { ...actual, addVideoRecordingStatement: (on?: boolean) => actual.addVideoRecordingStatement(on ?? addVideoSwitch.on ?? actual.ADD_VIDEO_STATEMENT_V8) };
});
vi.mock("wouter", () => ({ useRoute: () => [true, { token: route.token }], useLocation: () => ["/capture-upload/test", route.navigate] }));

/** The existing job's one click (owner decision 2026-11-07): the step that lets Fullshift run it. */
const CONFIRM_STEP = "Confirm your job description";
const TOKEN = "tok-e2e";
// The account step of "confirm and save", with a new address that has still to be verified.
vi.mock("@/lib/accountAuth", () => ({ watchAuth: async (listener: (user: null) => void) => { listener(null); return () => undefined; },
  currentAuthUser: async () => null, signInWithGoogleAccount: vi.fn(), signInPasswordAccount: vi.fn(), sendAccountVerification: async () => undefined,
  createPasswordAccount: async () => ({ email: "owner@example.test", emailVerified: false }) }));
vi.mock("@/lib/workspaceRequest", () => ({ WorkspaceRequestError: class extends Error {}, workspaceRequest: async () => ({ ok: true }) }));
const videoUpload = vi.hoisted(() => ({ send: vi.fn(), retry: vi.fn() }));
vi.mock("@/lib/selfCaptureVideo", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/selfCaptureVideo")>()),
  uploadSelfCaptureVideo: videoUpload.send,
  retrySelfCaptureProcessing: videoUpload.retry,
}));

function mockFetch() {
  return vi.fn().mockImplementation((input: RequestInfo | URL) => {
    const url = String(input);
    if (url.endsWith(`/api/self-capture/uploads/${TOKEN}/status`)) {
      return Promise.resolve({
        ok: true,
        json: async () => ({
          ok: true,
          state: "open",
          accepts: ["mov", "mp4"],
          expiresAt: "2099-01-01T00:00:00Z",
        }),
      });
    }
    if (url.startsWith("/api/site-task-brief/") && url.endsWith("/status")) {
      return Promise.resolve({ ok: false, json: async () => ({}) });
    }
    if (url.includes("/clarification?mode=assessment")) return Promise.resolve({ok:true,json:async()=>({revision:"a".repeat(64),needed:false,questions:[],assessmentState:"queued"})});
    if (url.includes("/items")) {
      return Promise.resolve({
        ok: true,
        json: async () => ({ items: [], allItemsCovered: false, requestedShots: [] }),
      });
    }
    return Promise.resolve({ ok: true, json: async () => ({ ok: true, ready: false, scope: "film" }) });
  });
}

const PHONE_UA =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1";

function setUserAgent(ua: string) {
  Object.defineProperty(window.navigator, "userAgent", { value: ua, configurable: true });
}

// The simulation's own page parts: it is switched off by default (owner, 2026-12-24). The tests that pin what a site
// sees by default turn it off again.
beforeEach(() => setSimulationOnForTests(true));
beforeEach(() => {
  route.token = TOKEN;
  route.navigate.mockReset();
  videoUpload.send.mockReset();
  videoUpload.retry.mockReset();
  vi.stubGlobal("fetch", mockFetch());
});

afterEach(() => {
  addVideoSwitch.on = undefined;
  vi.unstubAllGlobals();
  setUserAgent("");
  window.history.replaceState(null, "", "/");
});

// The later sections' code first: these tests check what the page shows, not when its code downloads, which has its own test.
beforeAll(() => loadJobPageLaterSections());

describe("video first owner return", () => {
  function ownerFetch(held: boolean, saved = false) {
    let granted = false;
    return vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url === "/api/csrf") return Promise.resolve({ ok: true, json: async () => ({ csrfToken: "synthetic-qa" }) });
      if (url.endsWith("/recording-consent")) {
        granted = true;
        return Promise.resolve({ ok: true, json: async () => ({ ok: true }) });
      }
      if (url.endsWith(`/api/self-capture/uploads/${TOKEN}/status`)) return Promise.resolve({ ok: true,
        json: async () => ({ ok: true, state: held && !granted ? "held" : "ready", recordingConsentAvailable: held && !granted,
          accepts: ["mov", "mp4"], ...(saved ? { captureReceived: true, uploadState: "processing_ready" } : {}), holdReason: "recording_consent_required", detail: "Confirm recording permission before adding footage.", blockers: [], openQuestions: [] }) });
      if (url === `/api/site-task-brief/${TOKEN}`) return Promise.resolve({ ok: true, json: async () => ({
        ready: true, scope: "owner", brief: { summary: "Pack cartons", captureMode: "self_capture", proposed: [], unresolved: [], confirmedAtIso: "2026-10-01T00:00:00Z" },
      }) });
      return mockFetch()(input);
    });
  }
  it.each(["confirm_brief", "add_views"])("keeps legacy %s hints optional for a received recording", async decision => {
    const fallback = ownerFetch(false, true);
    const read = vi.fn((input: RequestInfo | URL, init?: RequestInit) => String(input) === `/api/site-task-brief/${TOKEN}/status`
      ? Promise.resolve({ ok: true, json: async () => ({ captureReceived: true, status: {
        decision, headline: "Review your saved job brief.", operatorAction: "Please record another view before continuing.",
        missingViews: ["rear of shelf"], nextUpdateIso: null,
      } }) }) : fallback(input, init));
    vi.stubGlobal("fetch", read);
    render(<SelfCaptureUpload />);
    await screen.findByText("We're preparing your job. Nothing is needed from you.", { selector: "strong" });
    expect(screen.queryByText("Please record another view before continuing.")).not.toBeInTheDocument();
    expect(screen.queryByText("Review your saved job brief.")).not.toBeInTheDocument();
    expect(read.mock.calls.every(([, init]) => !init?.method || init.method === "GET")).toBe(true);
    expect(videoUpload.send).not.toHaveBeenCalled();
    expect(videoUpload.retry).not.toHaveBeenCalled();
  });
  it("keeps one current update when a processing stop becomes unavailable and resumes", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    let available = true, stopped = true;
    const outcome = processingFailure(), fallback = ownerFetch(false, true);
    const read = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url === `/api/site-task-brief/${TOKEN}`) return Promise.resolve({ ok: true, json: async () => ({
        ready: true, scope: "owner", brief: { summary: "Move a ball from floor to tabletop", captureMode: "self_capture",
          proposed: [], unresolved: [], confirmedAtIso: null },
      }) });
      if (url === `/api/site-task-brief/${TOKEN}/status`) return Promise.resolve({ ok: available,
        json: async () => available ? { captureReceived: true, status: stopped
          ? { decision: outcome.category, headline: outcome.title, outcome, operatorAction: null, missingViews: [] }
          : { decision: "confirm_brief", headline: "Review the saved brief.", operatorAction: null, missingViews: [] } }
          : { error: "Status unavailable" } });
      if (url === `/api/job-workflow/owner/${TOKEN}`) return Promise.resolve({ ok: true, json: async () => ({
        schemaVersion: "job_marketplace.v1", revision: "workflow-1", stage: "job_submitted", briefAgreed: false,
        optionsAssessed: false, reviewRequired: false, nextAction: "Review the saved brief.", actionOwner: "site",
        requirements: {}, review: null, proposals: [], selection: null, agreement: null, outcome: null,
      }) });
      return fallback(input, init);
    });
    vi.stubGlobal("fetch", read);
    const page = render(<SelfCaptureUpload />);
    try {
      await act(async () => { await vi.advanceTimersByTimeAsync(0); });
      // The job's unconfirmed brief shows its editor, downloaded on demand: the page draws once that code is in.
      // (`findByRole` never returns under this test's fake `setTimeout`: Testing Library ends it with one.)
      await vi.waitFor(() => expect(screen.getByRole("region", { name: "Where your job stands" })).toBeVisible());
      available = false;
      // A failed read after a good one keeps that status, said as of its time, for a bounded while.
      await act(async () => { await vi.advanceTimersByTimeAsync(6000); });
      expect(screen.getByRole("region", { name: "Where your job stands" })).toBeVisible();
      expect(screen.getByText(/^This is your job as of .+\. We could not check for anything newer just now and are trying again\.$/)).toBeVisible();
      expect(screen.queryByText("Checking where your job stands…")).not.toBeInTheDocument();
      // Past the hold, unknown is unknown again, and the page says the read failed, with a retry (stress test, 2026-11-24).
      await act(async () => { await vi.advanceTimersByTimeAsync(LAST_STATUS_HOLD_MS); });
      expect(screen.getByRole("alert")).toHaveTextContent(`${STATUS_READ_FAILED}${STATUS_READ_RETRY}`);
      expect(screen.queryByText("Checking where your job stands…")).not.toBeInTheDocument();
      expect(screen.queryByRole("region", { name: "Where your job stands" })).not.toBeInTheDocument();
      expect(screen.queryByText(/^This is your job as of /)).not.toBeInTheDocument();
      available = true; stopped = false;
      await act(async () => { await vi.advanceTimersByTimeAsync(6000); });
      expect(screen.getByText("We're preparing your job. Nothing is needed from you.", { selector: "strong" })).toBeVisible();
      expect(screen.getByLabelText("Your job description")).not.toHaveAttribute("open");
      expect(screen.queryByText("Review the saved brief.")).not.toBeInTheDocument();
      expect(read.mock.calls.every(([, init]) => !init?.method || init.method === "GET")).toBe(true);
    } finally { page.unmount(); vi.useRealTimers(); }
  });
  /** The job page with a scene link, whose status read answers as `mode` says: a good read, an HTTP status, or never. */
  function scenePage() {
    const state = { mode: "ok" as "ok" | "hang" | number, withdrawn: false };
    const fallback = ownerFetch(false, true);
    const recorded = { state: "uploads_stopped_cleanup_pending", deletionConfirmed: false,
      pipelineAcknowledged: false, legalHold: false, requestedAtIso: "2026-10-13T00:00:00.000Z",
      storageDeletion: { state: "pending", deletedObjectCount: 0, lateUploadCheckAtIso: null, completedAtIso: null } };
    const read = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url === `/api/site-task-brief/${TOKEN}/status`) {
        if (state.mode === "hang") return new Promise((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")));
        });
        if (state.mode !== "ok") return Promise.resolve({ ok: false, status: state.mode, json: async () => ({ error: "Status unavailable" }) });
        return Promise.resolve({ ok: true, status: 200, json: async () => ({ scope: "owner", captureReceived: true,
          sceneViewUrl: "https://viewer.example/world-1",
          status: { decision: "assessing", headline: "Preparing your task", operatorAction: null, missingViews: [] } }) });
      }
      if (url === `/api/self-capture/uploads/${TOKEN}/withdrawal` && init?.method === "POST") {
        state.withdrawn = true;
        return Promise.resolve({ ok: true, json: async () => ({ ok: true, created: true, withdrawal: recorded }) });
      }
      if (state.withdrawn && url === `/api/self-capture/uploads/${TOKEN}/withdrawal`) return Promise.resolve({ ok: true,
        json: async () => ({ ok: true, withdrawn: true, withdrawal: recorded }) });
      if (url === `/api/job-workflow/owner/${TOKEN}`) return Promise.resolve({ ok: true, json: async () => ({
        schemaVersion: "job_marketplace.v1", revision: "workflow-1", stage: "job_submitted", briefAgreed: true,
        optionsAssessed: false, reviewRequired: false, nextAction: "Fullshift is preparing your job.", actionOwner: "blueprint",
        requirements: {}, review: null, proposals: [], selection: null, agreement: null, outcome: null,
      }) });
      return fallback(input, init);
    });
    const statusReads = () => read.mock.calls.filter(([input]) => String(input) === `/api/site-task-brief/${TOKEN}/status`);
    return { state, read, statusReads };
  }
  const sceneLink = () => screen.queryByRole("link", { name: "View the simulation of your site" });
  const UNKNOWN = "Checking where your job stands…";
  const AS_OF = /^This is your job as of .+\. We could not check for anything newer just now and are trying again\.$/;
  const flush = (ms = 0) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });

  it("keeps the simulation link through failed reads on our side until its ticket nears its end", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const harness = scenePage();
    vi.stubGlobal("fetch", harness.read);
    const page = render(<SelfCaptureUpload />);
    try {
      await flush();
      expect(sceneLink()).toBeVisible();
      expect(harness.statusReads().every(([, init]) => init?.signal instanceof AbortSignal)).toBe(true);
      harness.state.mode = 503;
      await flush(6000);
      // A 503 after a good read holds that status, said as of its time.
      expect(screen.getByText(AS_OF)).toBeVisible();
      expect(sceneLink()).toBeVisible();
      // Past the hold the status is unknown, said as a failed read, and the link, which changes no status, is still there.
      await flush(LAST_STATUS_HOLD_MS);
      expect(screen.getByText(STATUS_READ_FAILED)).toBeVisible();
      expect(screen.queryByText(UNKNOWN)).not.toBeInTheDocument();
      expect(sceneLink()).toBeVisible();
      // Not past its view ticket.
      await flush(SCENE_LINK_KEEP_MS);
      expect(sceneLink()).not.toBeInTheDocument();
    } finally { page.unmount(); vi.useRealTimers(); }
  });

  // Stress test, 2026-11-24: a failing status read left "Checking where your job stands…" and dropped the applicants.
  it("says a failing status read with a retry, keeps the last applicants it read, and drops them once a read is refused", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const harness = scenePage();
    const companies = { interested: true, entries: [{ kind: "answered", alias: "Company A", atIso: "2026-11-20T10:00:00.000Z",
      state: "interested", canIntroduce: true, applicant: { name: "Northwind Robotics", website: null } }] };
    const read = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const answered = await harness.read(input, init) as { ok: boolean; status: number; json: () => Promise<Record<string, unknown>> };
      if (String(input) !== `/api/site-task-brief/${TOKEN}/status` || !answered.ok) return answered;
      const body = await answered.json();
      return { ...answered, json: async () => ({ ...body, companyStatus: { sharing: { state: "visible", sharedAtIso: "2026-11-19T10:00:00.000Z" }, companies } }) };
    });
    vi.stubGlobal("fetch", read);
    const page = render(<SelfCaptureUpload />);
    const reads = () => read.mock.calls.filter(([input]) => String(input) === `/api/site-task-brief/${TOKEN}/status`).length;
    try {
      await flush();
      expect(screen.getByRole("heading", { name: "Northwind Robotics" })).toBeVisible();
      harness.state.mode = 503;
      await flush(6000);
      await flush(LAST_STATUS_HOLD_MS);
      expect(screen.getByRole("alert")).toHaveTextContent(STATUS_READ_FAILED);
      expect(screen.getByText(new RegExp(`^${applicantsAsOf(".+").replace(":", "")}:$`))).toBeVisible();
      expect(screen.getByRole("heading", { name: "Northwind Robotics" })).toBeVisible();
      // "Try again" reads at once; a good read ends the failure.
      harness.state.mode = "ok";
      const before = reads();
      fireEvent.click(screen.getByRole("button", { name: STATUS_READ_RETRY }));
      await flush();
      expect(reads()).toBe(before + 1);
      expect(screen.queryByText(STATUS_READ_FAILED)).not.toBeInTheDocument();
      expect(screen.getByRole("heading", { name: "Northwind Robotics" })).toBeVisible();
      // A refused read keeps nothing of the job.
      harness.state.mode = 404;
      await flush(6000);
      expect(screen.queryByRole("heading", { name: "Northwind Robotics" })).not.toBeInTheDocument();
      expect(screen.queryByText(STATUS_READ_FAILED)).not.toBeInTheDocument();
      expect(screen.getAllByText(UNKNOWN)).toHaveLength(1);
    } finally { page.unmount(); vi.useRealTimers(); }
  });

  it("aborts a status read that hangs, holds the last status and schedules the next read", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const harness = scenePage();
    vi.stubGlobal("fetch", harness.read);
    const page = render(<SelfCaptureUpload />);
    try {
      await flush();
      expect(sceneLink()).toBeVisible();
      harness.state.mode = "hang";
      await flush(6000);
      const hung = harness.statusReads().at(-1)![1]!.signal!;
      expect(hung.aborted).toBe(false);
      await flush(STATUS_POLL_TIMEOUT_MS);
      expect(hung.aborted).toBe(true);
      expect(screen.getByText(AS_OF)).toBeVisible();
      const before = harness.statusReads().length;
      harness.state.mode = "ok";
      await flush(6000);
      expect(harness.statusReads().length).toBe(before + 1);
      expect(screen.queryByText(AS_OF)).not.toBeInTheDocument();
    } finally { page.unmount(); vi.useRealTimers(); }
  });

  it.each([404, 403, 410])("makes the status unknown at once, with no link, when a read after a good one is refused (%s)", async code => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const harness = scenePage();
    vi.stubGlobal("fetch", harness.read);
    const page = render(<SelfCaptureUpload />);
    try {
      await flush();
      expect(sceneLink()).toBeVisible();
      harness.state.mode = code;
      await flush(6000);
      expect(screen.getAllByText(UNKNOWN)).toHaveLength(1);
      expect(screen.queryByText(AS_OF)).not.toBeInTheDocument();
      expect(sceneLink()).not.toBeInTheDocument();
    } finally { page.unmount(); vi.useRealTimers(); }
  });

  it("closes the link and the hold at once when the site withdraws during the hold", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const harness = scenePage();
    vi.stubGlobal("fetch", harness.read);
    // On the job settings screen, which lists the simulation link with every optional control.
    window.history.replaceState(null, "", "/capture-upload/test#settings");
    const page = render(<SelfCaptureUpload />);
    try {
      await flush();
      harness.state.mode = 503;
      await flush(6000);
      expect(sceneLink()).toBeVisible();
      fireEvent.click(screen.getByText("Stop using my video"));
      fireEvent.click(screen.getByRole("button", { name: "Yes, stop using my video" }));
      await flush();
      expect(screen.getByText("Video withdrawn.")).toBeInTheDocument();
      expect(sceneLink()).not.toBeInTheDocument();
      window.history.replaceState(null, "", "/capture-upload/test");
      window.dispatchEvent(new PopStateEvent("popstate"));
      await flush();
      expect(sceneLink()).not.toBeInTheDocument();
      expect(screen.queryByText(AS_OF)).not.toBeInTheDocument();
      // Later failed reads bring neither back.
      await flush(6000);
      expect(sceneLink()).not.toBeInTheDocument();
      expect(screen.queryByText(AS_OF)).not.toBeInTheDocument();
    } finally { page.unmount(); vi.useRealTimers(); }
  });
  it.each([null, "2026-10-01T00:00:00Z"])("keeps a Fullshift processing stop consistent with brief confirmation %s", async confirmedAtIso => {
    const fallback = ownerFetch(false, true);
    const outcome = processingFailure();
    const fetcher = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url === `/api/site-task-brief/${TOKEN}`) return Promise.resolve({ ok: true, json: async () => ({
        ready: true, scope: "owner", brief: { summary: "Move a ball from floor to tabletop", captureMode: "self_capture", proposed: [], unresolved: [], confirmedAtIso },
      }) });
      if (url === `/api/site-task-brief/${TOKEN}/status`) return Promise.resolve({ ok: true, json: async () => ({
        scope: "owner", captureReceived: true, status: { decision: outcome.category, headline: outcome.title,
          operatorAction: null, missingViews: [], nextUpdateIso: null, outcome },
      }) });
      if (url === `/api/job-workflow/owner/${TOKEN}`) return Promise.resolve({ ok: true, json: async () => ({
        schemaVersion: "job_marketplace.v1", revision: "workflow-1", stage: "job_submitted", briefAgreed: false,
        optionsAssessed: false, reviewRequired: false, nextAction: "Review the saved brief.", actionOwner: "site",
        requirements: {}, review: null, proposals: [], selection: null, agreement: null, outcome: null,
      }) });
      return fallback(input, init);
    });
    vi.stubGlobal("fetch", fetcher);
    render(<SelfCaptureUpload />);
    expect(await screen.findByRole("region", { name: "Where your job stands" })).toHaveTextContent(outcome.reason);
    expect(screen.getByText(outcome.nextStep)).toBeVisible();
    expect(screen.getAllByText(outcome.nextStep)).toHaveLength(1);
    // A confirmed brief is read-only while Fullshift's step is open; an
    // unconfirmed one keeps its confirmation, since only the site can give it.
    if (confirmedAtIso) {
      expect(screen.getByText("Your job description")).toBeVisible();
      expect(screen.queryByLabelText("Your job description")).not.toBeInTheDocument();
    } else {
      expect(screen.queryByText("Your job description", { selector: "summary" })).not.toBeInTheDocument();
      expect(screen.getByLabelText("Your job description")).toBeInTheDocument();
      expect(screen.getByText(CONFIRM_STEP)).toBeVisible();
      expect(screen.getByRole("button", { name: "This is right — confirm it" })).toBeInTheDocument();
    }
    if (confirmedAtIso) expect(screen.queryByRole("button", { name: /confirm it/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Confirm your job brief" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Start processing again/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Change my job description" })).not.toBeInTheDocument();
    expect(screen.queryByText("Review the saved brief.")).not.toBeInTheDocument();
    expect(screen.queryByText(/checking whether it covers|If another recording is needed/)).not.toBeInTheDocument();
    expect(fetcher.mock.calls.every(([, init]) => !init?.method || init.method === "GET")).toBe(true);
    expect(videoUpload.send).not.toHaveBeenCalled();
    expect(videoUpload.retry).not.toHaveBeenCalled();
  });

  it("keeps account saving inside optional post-video job details", async () => {
    const fetcher = ownerFetch(false, true);
    vi.stubGlobal("fetch", vi.fn((input: RequestInfo | URL) => String(input) === `/api/site-task-brief/${TOKEN}`
      ? Promise.resolve({ ok: true, json: async () => ({ ready: true, scope: "owner", account: { claimed: false, email: "owner@example.test", claimToken: "synthetic-claim-token" },
        brief: { summary: "Pack cartons", captureMode: "self_capture", proposed: [], unresolved: [], confirmedAtIso: null } }) })
      : fetcher(input)));
    render(<SelfCaptureUpload />);
    await screen.findByLabelText("Your job description");
    expect(screen.queryByLabelText("Choose a password")).not.toBeInTheDocument();
    fireEvent.click(screen.getByText(CONFIRM_STEP));
    fireEvent.click(screen.getByLabelText("Save to my account"));
    expect(screen.getByLabelText("Choose a password")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "This is right — confirm and save" })).toBeInTheDocument();
    expect(videoUpload.send).not.toHaveBeenCalled();
  });
  it("keeps the account step's result on the page after confirm and save", async () => {
    const fetcher = ownerFetch(false, true);
    vi.stubGlobal("fetch", vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url === `/api/site-task-brief/${TOKEN}`) return Promise.resolve({ ok: true, json: async () => ({ ready: true, scope: "owner",
        account: { claimed: false, email: "owner@example.test", claimToken: "synthetic-claim-token" },
        brief: { summary: "Pack cartons", captureMode: "self_capture", proposed: [], unresolved: [], confirmedAtIso: null } }) });
      if (url.endsWith("/confirm")) return Promise.resolve({ ok: true, json: async () => ({ disposition: "advance", stage: "x", nextAction: "Next.", stillNeeded: [], beforeRecording: [] }) });
      return fetcher(input, init);
    }));
    render(<SelfCaptureUpload />);
    await screen.findByLabelText("Your job description");
    fireEvent.click(screen.getByText(CONFIRM_STEP));
    fireEvent.click(screen.getByLabelText("Save to my account"));
    fireEvent.change(screen.getByLabelText("Choose a password"), { target: { value: "a-long-password-1" } });
    fireEvent.click(screen.getByLabelText(/I accept the/));
    fireEvent.click(screen.getByRole("button", { name: "This is right — confirm and save" }));
    expect(await screen.findByText("Check your inbox.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "I’ve verified my email" })).toBeInTheDocument();
  });

  it("preserves saved pilot plans on return, through an interrupted correction and retry", async () => {
    let attempts = 0;
    let savedPilotIntent = { pilotConsideration: "subject_to_review", deploymentPath: "multiple_sites" };
    const fetcher = ownerFetch(false, true);
    const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url === `/api/site-task-brief/${TOKEN}`) return Promise.resolve({ ok: true, json: async () => ({
        ready: true, scope: "owner", brief: { summary: "Pack cartons", captureMode: "self_capture", proposed: [], unresolved: [],
          confirmedAtIso: "2026-10-01T00:00:00Z", successCriteria: { unknown: true },
          pilotIntent: savedPilotIntent },
      }) });
      if (url.endsWith("/confirm")) {
        attempts++;
        if (attempts === 2) savedPilotIntent = JSON.parse(init!.body as string).pilotIntent;
        return attempts === 1 ? Promise.reject(new Error("interrupted save")) : Promise.resolve({ ok: true,
          json: async () => ({ disposition: "needs_conversation", stage: "description_received", nextAction: "Review the open questions", stillNeeded: [], beforeRecording: [] }) });
      }
      return fetcher(input, init);
    });
    vi.stubGlobal("fetch", fetchMock);
    const first = render(<SelfCaptureUpload />);
    fireEvent.click(await screen.findByRole("button", { name: "Change my job description" }));
    fireEvent.click(screen.getByText("Your recorded deployment preferences"));
    expect(screen.getByRole("combobox", { name: /would you consider a deployment/ })).toHaveValue("subject_to_review");
    expect(screen.getByRole("combobox", { name: /what could happen next/ })).toHaveValue("multiple_sites");
    fireEvent.change(screen.getByRole("combobox", { name: /would you consider a deployment/ }), { target: { value: "evaluation_only" } });
    fireEvent.change(screen.getByRole("textbox", { name: /Your name/ }), { target: { value: "Synthetic Operator" } });
    fireEvent.click(screen.getByRole("button", { name: "This is right — confirm it" }));
    expect(await screen.findByText(/could not reach Fullshift/)).toHaveAttribute("role", "alert");
    expect(screen.getByRole("combobox", { name: /would you consider a deployment/ })).toHaveValue("evaluation_only");
    fireEvent.click(screen.getByRole("button", { name: "This is right — confirm it" }));
    await screen.findByRole("button", { name: "Change my job description" });
    const posts = fetchMock.mock.calls.filter(call => String(call[0]).endsWith("/confirm"));
    expect(posts).toHaveLength(2);
    expect(JSON.parse(posts[1][1]!.body as string).pilotIntent).toEqual({ pilotConsideration: "evaluation_only", deploymentPath: "multiple_sites" });
    first.unmount();
    render(<SelfCaptureUpload />);
    fireEvent.click(await screen.findByRole("button", { name: "Change my job description" }));
    fireEvent.click(screen.getByText("Your recorded deployment preferences"));
    expect(screen.getByRole("combobox", { name: /would you consider a deployment/ })).toHaveValue("evaluation_only");
    expect(screen.getByRole("combobox", { name: /what could happen next/ })).toHaveValue("multiple_sites");
    expect(videoUpload.send).not.toHaveBeenCalled();
  });

  it("clears the old brief and assessment when Back/Forward opens another private link", async () => {
    const fetcher = ownerFetch(false);
    vi.stubGlobal("fetch", vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith(`/api/site-task-brief/${TOKEN}/status`)) return Promise.resolve({ ok: true, json: async () => ({
        status: { decision: "description_received", headline: "Previous private assessment", operatorAction: "Previous owner action" },
      }) });
      if (url.includes("second-token")) return Promise.resolve({ ok: false, json: async () => ({ error: "This link was withdrawn." }) });
      return fetcher(input, init);
    }));
    const { rerender } = render(<SelfCaptureUpload />);
    await screen.findByRole("button", { name: "Upload a video file" });
    await screen.findByText("Previous private assessment");
    route.token = "second-token";
    rerender(<SelfCaptureUpload />);
    expect(screen.queryByText("Previous private assessment")).toBeNull();
    expect(screen.queryByText("Previous owner action")).toBeNull();
    expect(screen.queryByText("Your job description is confirmed.")).toBeNull();
    await screen.findByText("This link was withdrawn.");
    expect(screen.queryByRole("button", { name: /Choose or record|Upload a video|Confirm recording permission/ })).toBeNull();
    route.token = TOKEN;
    rerender(<SelfCaptureUpload />);
    await screen.findByRole("button", { name: "Upload a video file" });
    expect(screen.queryByText("This link was withdrawn.")).toBeNull();
  });
  it.each(["", PHONE_UA])("opens video capture immediately when recording is allowed (%s)", async ua => {
    setUserAgent(ua);
    vi.stubGlobal("fetch", ownerFetch(false));
    render(<SelfCaptureUpload />);
    expect(await screen.findByRole("button", { name: ua ? "Choose or record a video" : "Upload a video file" })).toBeVisible();
    expect(screen.queryByRole("heading", { name: "Your job summary" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Add footage when you are ready (optional)" })).not.toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Confirm your job brief" })).not.toBeInTheDocument();
    expect(videoUpload.send).not.toHaveBeenCalled();
  });
  // Stress test, 2026-11-29: the job page had a header and no main landmark, so a screen reader could not jump to the job.
  it("holds the job page in one main landmark, under its header", async () => {
    // A no-video job waits for its status before any filming step (lane H): a video-first job's status, read.
    const owner = ownerFetch(true);
    vi.stubGlobal("fetch", vi.fn((input: RequestInfo | URL, init?: RequestInit) => String(input) === `/api/site-task-brief/${TOKEN}/status`
      ? Promise.resolve({ ok: true, json: async () => ({ scope: "owner", captureReceived: false, status: { decision: "confirm_brief",
        headline: "Check your job brief.", operatorAction: null, missingViews: [], nextUpdateIso: null } }) })
      : owner(input, init)));
    render(<SelfCaptureUpload />);
    const permission = await screen.findByRole("region", { name: "Confirm recording permission" });
    const main = screen.getByRole("main");
    expect(main).toContainElement(permission);
    expect(main).not.toContainElement(screen.getByRole("link", { name: "Fullshift home" }));
  });

  it("foregrounds required recording permission and keeps its grant explicit", async () => {
    // The job's status is read (a no-video job waits for it before any filming step: stress test lane H, 2026-11-29), and
    // it is a video-first job: no described view.
    const owner = ownerFetch(true);
    const fetcher = vi.fn((input: RequestInfo | URL, init?: RequestInit) => String(input) === `/api/site-task-brief/${TOKEN}/status`
      ? Promise.resolve({ ok: true, json: async () => ({ scope: "owner", captureReceived: false, status: { decision: "confirm_brief",
        headline: "Check your job brief.", operatorAction: null, missingViews: [], nextUpdateIso: null } }) })
      : owner(input, init));
    vi.stubGlobal("fetch", fetcher);
    render(<SelfCaptureUpload />);
    const permission = await screen.findByRole("region", { name: "Confirm recording permission" });
    expect(permission.closest("details")).toBeNull();
    // A video is optional (owner, 2026-11-29): the filming step says what to film, never that a video is required.
    expect(permission).toHaveTextContent("One full round of the job, about 30 seconds on your phone.");
    expect(permission).not.toHaveTextContent(/required/i);
    expect(screen.queryByRole("heading", { name: "Your job summary" })).not.toBeInTheDocument();
    // Said before the grant: people in the work area are told, and sound is not analysed.
    expect(screen.getByText(/Tell people nearby that the video goes to Fullshift and to deployment companies we approve\. Avoid conversations: we remove the sound\./)).toBeInTheDocument();
    // Recording statement v6, word for word, directly above the one button that agrees to it (2026-11-12): pressing it is the act.
    const button = screen.getByRole("button", { name: "Agree and continue" });
    expect(fetcher.mock.calls.filter(call => call[1]?.method === "POST")).toHaveLength(0);
    // The line is exactly the sentence its version records.
    // Nothing to withdraw yet: no recording permission given and no video, so "Stop using my video" is not offered.
    expect(screen.queryByText("Stop using my video")).toBeNull();
    expect(screen.queryByText("Withdraw recording permission")).toBeNull();
    expectAgreementLine(permission, RECORDING_RIGHTS_STATEMENT_V8);
    expect(within(permission).queryByRole("checkbox")).toBeNull();
    expect(permission).not.toHaveTextContent(/robot teams/i);
    button.focus();
    fireEvent.click(button);
    // While it saves the button keeps the keyboard (stress test H-22): aria-disabled, never disabled.
    expect(screen.getByRole("button", { name: "Saving permission…" })).not.toBeDisabled();
    expect(screen.getByRole("button", { name: "Saving permission…" })).toHaveAttribute("aria-disabled", "true");
    expect(screen.getByRole("button", { name: "Saving permission…" })).toHaveFocus();
    await screen.findByRole("button", { name: "Upload a video file" });
    // The filming step that replaces it then takes focus.
    await waitFor(() => expect(document.activeElement).toHaveAttribute("id", "job-film-step"));
    const posts = fetcher.mock.calls.filter(call => call[1]?.method === "POST");
    expect(posts).toHaveLength(1);
    expect(posts[0][0]).toContain("/recording-consent");
    expect(JSON.parse(posts[0][1]!.body as string)).toEqual({ granted: true, statementVersion: "2026-11-30.v8" });
    expect(videoUpload.send).not.toHaveBeenCalled();
    expect(videoUpload.retry).not.toHaveBeenCalled();
  });
  it("keeps owner corrections optional when a saved job has a coverage gap", async () => {
    const fetcher = ownerFetch(false);
    vi.stubGlobal("fetch", vi.fn((input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith(`/api/site-task-brief/${TOKEN}/status`)) return Promise.resolve({ ok: true,
        json: async () => ({ captureReceived: true, status: { decision: "footage_received", headline: "We're preparing your job. Nothing is needed from you.", operatorAction: null, missingViews: ["pallet"] } }) });
      return fetcher(input);
    }));
    render(<SelfCaptureUpload />);
    expect(await screen.findByText("Video received.")).toBeVisible();
    expect(screen.getByText("Send a new video", { selector: "summary" }).closest("details")).not.toHaveAttribute("open");
    expect(screen.getByRole("button", { name: "Send a new video" })).not.toBeVisible();
    fireEvent.click(screen.getByText("Send a new video", { selector: "summary" }));
    expect(screen.getByRole("button", { name: "Send a new video" })).toBeEnabled();
    expect(screen.queryByRole("button", { name: "Upload a video file" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Upload a new recording" })).not.toBeInTheDocument();
    expect(screen.getByText(/your job and first video stay saved/i)).toBeInTheDocument();
    // Plain words: the site sent a video, never a "walkthrough" (journey audit, 2026-11-20).
    expect(screen.getByText("Send a new video", { selector: "summary" }).closest("details")).not.toHaveTextContent(/walkthrough/i);
    expect(videoUpload.send).not.toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: "Add footage when you are ready (optional)" })).not.toBeInTheDocument();
  });
  it.each([{ missingViews: [] }, { missingViews: ["pallet"] }])("opens one primary same-job update with missing views $missingViews without sending another upload", async ({ missingViews }) => {
    const fallback = ownerFetch(false, true);
    const fetcher = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input).endsWith(`/api/site-task-brief/${TOKEN}/status`)) return Promise.resolve({ ok: true,
        json: async () => ({ captureReceived: true, status: { decision: missingViews.length ? "add_views" : "footage_received",
          headline: "Your video is saved.", operatorAction: null, missingViews } }) });
      if (String(input).endsWith("/supplement")) return Promise.resolve({ ok: true,
        json: async () => ({ ok: true, url: "/capture-upload/signed-same-job-update" }) });
      return fallback(input);
    });
    vi.stubGlobal("fetch", fetcher);
    render(<SelfCaptureUpload />);
    await screen.findByText("Video received.");
    expect(screen.queryByRole("button", { name: "Upload a replacement walkthrough" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByText("Send a new video", { selector: "summary" }));
    fireEvent.click(screen.getByRole("button", { name: "Send a new video" }));
    await waitFor(() => expect(route.navigate).toHaveBeenCalledWith("/capture-upload/signed-same-job-update"));
    const call = fetcher.mock.calls.find(([input]) => String(input).endsWith("/supplement"))!;
    expect(JSON.parse(String(call[1]?.body))).toMatchObject({ mode: "replacement", requestId: expect.any(String) });
    expect(videoUpload.send).not.toHaveBeenCalled();
  });
  it("keeps what to tell people in view and puts how to film one tap away", async () => {
    setUserAgent("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1");
    vi.stubGlobal("fetch", ownerFetch(false));
    render(<SelfCaptureUpload />);
    expect(await screen.findByText(/^Tell people nearby that the video goes to Fullshift/)).toBeVisible();
    const howTo = screen.getByText("How to film ›").closest("details")!;
    expect(howTo).not.toHaveAttribute("open");
    // How to film leads with the half circle around where the job happens.
    expect(screen.getByText(/^Walk slowly in a half circle around where the job happens, keeping it in view\. Move slowly\. Film every surface near the job/))
      .not.toBeVisible();
  });
  it("offers filming on a legacy description listing, says no video is required, and still lets the owner withdraw it", async () => {
    const fallback = ownerFetch(true);
    let withdrawn = false;
    const json = (body: unknown) => Promise.resolve({ ok: true, json: async () => body });
    const fetcher = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith("/withdrawal")) {
        if (init?.method === "POST") withdrawn = true;
        return json({ withdrawn, withdrawal: withdrawn ? { descriptionOnly: true, requestedAtIso: null } : null });
      }
      if (url === `/api/site-task-brief/${TOKEN}/status`) return json({
        scope: "owner", captureReceived: false, answer: null,
        status: { decision: "record", headline: "A recording is the next step.", operatorAction: "Film the work area.", missingViews: [], nextUpdateIso: null },
        companyStatus: { descriptionOnly: true, sharing: { state: "not_shared", sharedAtIso: null } },
      });
      return fallback(input, init);
    });
    vi.stubGlobal("fetch", fetcher);
    render(<SelfCaptureUpload />);
    expect(await screen.findByText("One full round of the job, about 30 seconds on your phone.")).toBeVisible();
    expect(screen.queryByText(/video is required/i)).toBeNull();
    expect(screen.queryByRole("button", { name: "Introduce us" })).not.toBeInTheDocument();
    fireEvent.click(await screen.findByText("Withdraw my job"));
    fireEvent.click(screen.getByRole("button", { name: "Yes, withdraw job" }));
    expect(await screen.findByText("Job withdrawn.")).toBeVisible();
    expect(screen.queryByRole("button", { name: "Introduce us" })).not.toBeInTheDocument();
    expect(fetcher.mock.calls.some(([url]) => String(url).endsWith("/recording-consent"))).toBe(false);
  });

  // Stress test 2026-11-29 (H-18, G-10; owner-approved): a job withdrawn before it ever had a video, reopened, said
  // "Permission to use your video was withdrawn", asked for recording permission and offered "Save to my account".
  it("says a job withdrawn before it had a video was withdrawn, with no recording permission and no account to save to", async () => {
    const json = (body: unknown) => Promise.resolve({ ok: true, json: async () => body });
    const fetcher = vi.fn((input: RequestInfo | URL) => {
      const url = String(input);
      if (url === "/api/csrf") return json({ csrfToken: "synthetic-qa" });
      if (url.endsWith(`/api/self-capture/uploads/${TOKEN}/status`)) return json({ ok: true, state: "held", recordingConsentAvailable: false,
        accepts: ["mov", "mp4"], holdReason: "recording_consent_required",
        detail: "The site owner must confirm the current recording permission before uploading.", blockers: [], openQuestions: [] });
      if (url === `/api/site-task-brief/${TOKEN}/status`) return json({ ok: true, scope: "owner", captureReceived: false, answer: null,
        claimUrl: "https://tryblueprint.io/claim/claim-token", companyStatus: null,
        status: { decision: "received", headline: "Your job was withdrawn. Companies can no longer see your job.", operatorAction: null,
          missingViews: [], nextUpdateIso: null, withdrawnWithoutVideo: true } });
      if (url.endsWith("/withdrawal")) return json({ ok: true, withdrawn: true, withdrawal: { descriptionOnly: true, requestedAtIso: null } });
      return mockFetch()(input);
    });
    vi.stubGlobal("fetch", fetcher);
    render(<SelfCaptureUpload />);
    expect(await screen.findByText("Your job was withdrawn. Companies can no longer see your job.")).toBeVisible();
    expect(screen.queryByText(/recording permission/i)).toBeNull();
    expect(screen.queryByText("Save to my account")).toBeNull();
    expect(screen.queryByText("Keep this link to return to your job.")).toBeNull();
    expect(screen.queryByRole("button", { name: /Your jobs/ })).toBeNull();
    expect(screen.queryByText(/video/i)).toBeNull();
  });

  it("lets the owner link withdraw recording permission after an explicit confirmation", async () => {
    const fetcher = ownerFetch(false);
    // Once withdrawn, a read of the withdrawal returns it, as the server does.
    const recorded = { state: "uploads_stopped_cleanup_pending", deletionConfirmed: false,
      pipelineAcknowledged: false, legalHold: false, requestedAtIso: "2026-10-13T00:00:00.000Z",
      storageDeletion: { state: "pending", deletedObjectCount: 0, lateUploadCheckAtIso: null, completedAtIso: null } };
    let posted = false;
    const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input) === `/api/self-capture/uploads/${TOKEN}/withdrawal` && init?.method === "POST") {
        posted = true;
        return Promise.resolve({ ok: true, json: async () => ({ ok: true, created: true, withdrawal: recorded }) });
      }
      if (posted && String(input) === `/api/self-capture/uploads/${TOKEN}/withdrawal`) return Promise.resolve({ ok: true,
        json: async () => ({ ok: true, withdrawn: true, withdrawal: recorded }) });
      return fetcher(input, init);
    });
    vi.stubGlobal("fetch", fetchMock);
    window.history.replaceState(null, "", "/capture-upload/test");
    render(<SelfCaptureUpload />);
    // The way to stop is on the Job settings screen, one tap from the page.
    fireEvent.click(await screen.findByRole("button", { name: "Job settings ›" }));
    fireEvent.click(await screen.findByText("Stop using my video"));
    expect(fetchMock.mock.calls.some(call => String(call[0]).endsWith("/withdrawal") && call[1]?.method === "POST")).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: "Yes, stop using my video" }));
    expect(await screen.findByText("Video withdrawn.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "‹ Back" }));
    // The page then shows only what is true now (round 5): the withdrawal's own words and the one way to reach us;
    // no "video saved" card, no workspace, nothing that no longer acts.
    expect(await screen.findByText("Video withdrawn.")).toBeVisible();
    expect(screen.getByText(/We keep a copy of the video and any results already made/)).toBeVisible();
    expect(screen.getByRole("link", { name: "Contact Fullshift about this job ›" })).toHaveAttribute("href", "mailto:hello@tryblueprint.io");
    expect(screen.queryByText(/Your video is saved|Video received|Planning details|Job settings ›/)).toBeNull();
    // A withdrawn recording takes no footage on this link again, so "keep this link to upload" is not said.
    expect(screen.queryByText(/Keep this link/)).toBeNull();
    expect(videoUpload.send).not.toHaveBeenCalled();
  });
});

describe("withdrawal is owner-only on the page", () => {
  it("does not offer withdrawal on a filming link", async () => {
    render(<SelfCaptureUpload />);
    await screen.findByRole("button", { name: /Upload a video file|Choose or record a video/ });
    expect(screen.queryByText("Withdraw recording permission")).not.toBeInTheDocument();
  });
});

describe("retained video processing recovery", () => {
  function retainedFetch(data: Record<string, unknown>) {
    return vi.fn((input: RequestInfo | URL) => String(input).endsWith(`/api/self-capture/uploads/${TOKEN}/status`)
      ? Promise.resolve({ ok: true, json: async () => ({ ok: true, state: "ready", accepts: ["mov", "mp4"], ...data }) })
      : mockFetch()(input));
  }

  it.each(["", PHONE_UA])("restores a saved upload with automatic recovery and optional details (%s)", async (ua) => {
    setUserAgent(ua);
    vi.stubGlobal("fetch", retainedFetch({ captureReceived: true, uploadState: "processing_pending", processingRetryAvailable: true }));
    const first = render(<SelfCaptureUpload />);
    expect(await screen.findByText(/We'll continue from your saved video/)).toBeVisible();
    expect(screen.getByRole("button", { name: "Start processing again" })).not.toBeVisible();
    expect(screen.getByLabelText("Processing status")).not.toHaveAttribute("open");
    fireEvent.click(screen.getByText("Processing status"));
    expect(screen.getByText(/You do not need to upload or record it again/)).toBeVisible();
    expect(screen.queryByRole("button", { name: /Open the camera|Upload a video file|Choose or record/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("img", { name: /phone|device/i })).not.toBeInTheDocument();
    first.unmount(); render(<SelfCaptureUpload />);
    await screen.findByText(/We'll continue from your saved video/);
    expect(screen.getByRole("button", { name: "Start processing again" })).not.toBeVisible();
    expect(videoUpload.retry).not.toHaveBeenCalled();
    expect(videoUpload.send).not.toHaveBeenCalled();
  });

  it("keeps a manual retry inside optional details and guards repeated clicks", async () => {
    vi.stubGlobal("fetch", retainedFetch({ captureReceived: true, uploadState: "processing_pending", processingRetryAvailable: true }));
    let complete!: (result: { status: "done" }) => void;
    videoUpload.retry.mockImplementation(() => new Promise(resolve => { complete = resolve; }));
    render(<SelfCaptureUpload />);
    await screen.findByText(/We'll continue from your saved video/);
    fireEvent.click(screen.getByText("Processing status"));
    const button = screen.getByRole("button", { name: "Start processing again" });
    expect(videoUpload.retry).not.toHaveBeenCalled();
    fireEvent.click(button); fireEvent.click(button);
    expect(videoUpload.retry).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: "Starting…" })).toBeDisabled();
    complete({ status: "done" });
    await waitFor(() => expect(screen.queryByRole("button", { name: /Start processing again|Starting…/ })).not.toBeInTheDocument());
    expect(screen.getByText("Video received.")).toBeInTheDocument();
    expect(videoUpload.send).not.toHaveBeenCalled();
  });

  it("shows a current authorization hold ahead of a retained pending receipt", async () => {
    vi.stubGlobal("fetch", retainedFetch({ state: "held", detail: "Current consent must be confirmed before processing.", captureReceived: true, uploadState: "processing_pending", processingRetryAvailable: true }));
    render(<SelfCaptureUpload />);
    await screen.findByText(/Current consent must be confirmed/);
    expect(screen.queryByRole("button", { name: "Start processing again" })).not.toBeInTheDocument();
    expect(screen.queryByRole("img", { name: /phone/ })).not.toBeInTheDocument();
  });

  it("keeps an existing-file route out of the camera even before any upload", async () => {
    setUserAgent(PHONE_UA);
    window.history.replaceState(null, "", "/capture-upload/tok-e2e?video=existing");
    render(<SelfCaptureUpload />);
    await screen.findByRole("button", { name: "Upload a video file" });
    expect(document.querySelector('input[type="file"]')).not.toHaveAttribute("capture");
    expect(screen.queryByRole("button", { name: "Open the camera" })).not.toBeInTheDocument();
    expect(screen.queryByText("Ask someone else to film")).not.toBeInTheDocument();
    expect(screen.getByText("Video on another device?").closest("details")).not.toHaveAttribute("open");
  });

  it("lets a phone pick a video it already has, not only open the camera", async () => {
    setUserAgent(PHONE_UA);
    render(<SelfCaptureUpload />);
    await screen.findByRole("button", { name: "Choose or record a video" });
    expect(document.querySelector('input[type="file"]')).not.toHaveAttribute("capture");
  });

  it.each([
    [false, "not_received", "Your job is saved."],
    [true, "processing_pending", "Your video is saved."],
  ])("does not imply footage checking before confirmed processing (%s)", async (captureReceived, uploadState, headline) => {
    window.history.replaceState(null, "", "/capture-upload/tok-e2e?video=existing");
    const read = retainedFetch({ captureReceived, uploadState, processingRetryAvailable: false });
    vi.stubGlobal("fetch", vi.fn((input: RequestInfo | URL) => String(input).startsWith("/api/site-task-brief/") && String(input).endsWith("/status")
      ? Promise.resolve({ ok: true, json: async () => ({ captureReceived, status: {
        decision: captureReceived ? "confirm_brief" : "footage_received", headline: "We are checking your footage.", operatorAction: null, missingViews: [], nextUpdateIso: null,
      } }) }) : read(input)));
    render(<SelfCaptureUpload />);
    await screen.findByText(headline, { selector: "strong" });
    expect(screen.queryByText("We are checking your footage.")).not.toBeInTheDocument();
  });

  it("keeps the selected file for a metadata retry and guards repeated upload events", async () => {
    let complete!: (result: { status: "failed"; message: string }) => void;
    videoUpload.send.mockImplementationOnce(() => new Promise(resolve => { complete = resolve; }))
      .mockResolvedValueOnce({ status: "processing_pending", message: "Saved; processing pending.", processingRetryAvailable: false });
    render(<SelfCaptureUpload />);
    await screen.findByRole("button", { name: "Upload a video file" });
    const file = new File(["video"], "original.mov", { type: "video/quicktime" });
    const input = document.querySelector('input[type="file"]')!;
    fireEvent.change(input, { target: { files: [file] } });
    fireEvent.change(input, { target: { files: [file] } });
    expect(videoUpload.send).toHaveBeenCalledTimes(1);
    complete({ status: "failed", message: "This browser could not read the video. Keep the original." });
    fireEvent.click(await screen.findByRole("button", { name: "Try the selected video again" }));
    await screen.findByText(/We'll continue from your saved video/);
    fireEvent.click(screen.getByText("Processing status"));
    expect(screen.getByText(/Saved; processing pending/)).toBeVisible();
    expect(videoUpload.send.mock.calls[1][1]).toBe(file);
    expect(window.location.search).toBe("?video=existing");
    expect(screen.queryByText(/Nothing was saved/)).not.toBeInTheDocument();
  });

  it("does not offer a file the route refused outright again (stress test lane D, 2026-11-29)", async () => {
    const refusal = "This file does not look like a video. Upload the .mov or .mp4 straight from your phone's camera.";
    videoUpload.send.mockResolvedValueOnce({ status: "failed", message: refusal, final: true });
    render(<SelfCaptureUpload />);
    await screen.findByRole("button", { name: "Upload a video file" });
    fireEvent.change(document.querySelector('input[type="file"]')!, { target: { files: [new File(["text"], "notes.mp4")] } });
    expect(await screen.findByText(refusal)).toBeVisible();
    expect(screen.queryByRole("button", { name: "Try the selected video again" })).not.toBeInTheDocument();
    // Another file can still be chosen.
    expect(screen.getByRole("button", { name: "Upload a video file" })).toBeEnabled();
  });

  // Finding F7-5: the link was fine when the page opened, and a newer video took the job while this one was being sent.
  it.each(["owner", "film"])("ends the page's upload when a newer video replaced this link's while it was sent (%s link)", async (scope) => {
    const message = "A newer video already replaced this one.";
    videoUpload.send.mockResolvedValueOnce({ status: "failed", message, final: true, replaced: true });
    vi.stubGlobal("fetch", vi.fn((input: RequestInfo | URL) => String(input) === `/api/site-task-brief/${TOKEN}`
      ? Promise.resolve({ ok: true, json: async () => ({ ok: true, ready: false, scope }) }) : mockFetch()(input)));
    render(<SelfCaptureUpload />);
    await screen.findByRole("button", { name: "Upload a video file" });
    fireEvent.change(document.querySelector('input[type="file"]')!, { target: { files: [new File(["video"], "job.mov")] } });
    expect(await screen.findByText(message)).toBeVisible();
    expect(screen.queryByRole("button", { name: /Upload a video file|Open the camera|Try the selected video again/ })).toBeNull();
    // Only the job's owner can send another from here.
    if (scope === "owner") expect(await screen.findByRole("button", { name: "Send a new video" })).toBeVisible();
    else expect(screen.queryByRole("button", { name: "Send a new video" })).toBeNull();
  });

  // Finding F7-9: a refused file left a phone in the existing-file mode, with no camera until the address was edited.
  it("gives a phone its camera back after a file is refused outright, also after a retry", async () => {
    setUserAgent(PHONE_UA);
    videoUpload.send.mockResolvedValueOnce({ status: "failed", message: "This browser could not read the video." })
      .mockResolvedValueOnce({ status: "failed", message: "This file does not look like a video.", final: true });
    vi.stubGlobal("MediaRecorder", class { static isTypeSupported() { return true; } });
    render(<SelfCaptureUpload />);
    await screen.findByRole("button", { name: "Open the camera" });
    fireEvent.change(document.querySelector('input[type="file"]')!, { target: { files: [new File(["text"], "notes.mp4")] } });
    fireEvent.click(await screen.findByRole("button", { name: "Try the selected video again" }));
    expect(await screen.findByText("This file does not look like a video.")).toBeVisible();
    expect(await screen.findByRole("button", { name: "Open the camera" })).toBeVisible();
    expect(window.location.search).not.toContain("video=existing");
  });

  // Owner, 2026-12-02: frame extraction reads 1,000,000,000 bytes inline, and the site took up to 2 GiB, so a larger video
  // read "Got it. Your video is saved." and its job was later ended. The file's size is checked in the browser the moment
  // it is chosen: said plainly, nothing sent, the page not moved to an upload, and the same file not offered again.
  it("refuses a video over 1 GB in the browser the moment it is chosen, before any upload", async () => {
    const { MAX_CAPTURE_VIDEO_BYTES } = await import("@/lib/captureVideoLimit");
    expect(MAX_CAPTURE_VIDEO_BYTES).toBe(1_000_000_000);
    render(<SelfCaptureUpload />);
    await screen.findByRole("button", { name: "Upload a video file" });
    const big = new File(["x"], "long-4k.mov", { type: "video/quicktime" });
    Object.defineProperty(big, "size", { value: MAX_CAPTURE_VIDEO_BYTES + 1 });
    fireEvent.change(document.querySelector('input[type="file"]')!, { target: { files: [big] } });
    expect(await screen.findByText("This video is over 1 GB. Trim it or record at 1080p, then add it again.")).toBeVisible();
    expect(videoUpload.send).not.toHaveBeenCalled();
    expect(window.location.search).not.toContain("video=existing");
    expect(screen.queryByRole("button", { name: "Try the selected video again" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Upload a video file" })).toBeEnabled();
    // A file at the limit goes.
    videoUpload.send.mockResolvedValueOnce({ status: "done" });
    const atLimit = new File(["x"], "short.mov", { type: "video/quicktime" });
    Object.defineProperty(atLimit, "size", { value: MAX_CAPTURE_VIDEO_BYTES });
    fireEvent.change(document.querySelector('input[type="file"]')!, { target: { files: [atLimit] } });
    await waitFor(() => expect(videoUpload.send).toHaveBeenCalledTimes(1));
    expect(videoUpload.send.mock.calls[0][1]).toBe(atLimit);
  });

  // Stress test 2026-11-29 (H-22): a button disabled while it saves dropped the keyboard to the page's body, and so did
  // the result that replaced it. The upload button keeps focus while it uploads; "Video received." then takes it.
  it("keeps focus on the upload button while it uploads, then puts it on Video received.", async () => {
    let complete!: (result: { status: "done" }) => void;
    videoUpload.send.mockImplementation(() => new Promise(resolve => { complete = resolve; }));
    render(<SelfCaptureUpload />);
    const button = await screen.findByRole("button", { name: "Upload a video file" });
    button.focus();
    fireEvent.change(document.querySelector('input[type="file"]')!, { target: { files: [new File(["video"], "job.mov")] } });
    const busy = await screen.findByRole("button", { name: "Uploading…" });
    expect(busy).not.toBeDisabled();
    expect(busy).toHaveAttribute("aria-disabled", "true");
    expect(busy).toHaveFocus();
    fireEvent.click(busy);
    expect(videoUpload.send).toHaveBeenCalledTimes(1);
    complete({ status: "done" });
    await screen.findByText("Video received.");
    await waitFor(() => expect(document.activeElement).toHaveClass("job-video-received"));
    expect(document.activeElement).toHaveTextContent(/^Video received\./);
  });

  it("does not apply an interrupted page's late upload result after navigating back", async () => {
    let complete!: (result: { status: "done" }) => void;
    videoUpload.send.mockImplementation(() => new Promise(resolve => { complete = resolve; }));
    const first = render(<SelfCaptureUpload />);
    await screen.findByRole("button", { name: "Upload a video file" });
    fireEvent.change(document.querySelector('input[type="file"]')!, { target: { files: [new File(["video"], "original.mov")] } });
    first.unmount(); render(<SelfCaptureUpload />);
    await screen.findByRole("button", { name: "Upload a video file" });
    complete({ status: "done" });
    await waitFor(() => expect(screen.queryByText("Video received.")).not.toBeInTheDocument());
    expect(screen.getByRole("heading", { name: "Upload your video" })).toBeInTheDocument();
  });
});

// The per-job site assessment has ended (2026-11-11): no retry is ever offered, and "Processing details" appears only
// for an older job that already has a finished assessment (rewritten from the retry tests).
describe("the ended site assessment", () => {
  function advisoryFetch(state: string) {
    return vi.fn((input: RequestInfo | URL) => {
      const url = String(input);
      if (url === "/api/csrf") return Promise.resolve({ ok: true, json: async () => ({ csrfToken: "synthetic-qa" }) });
      if (url === `/api/self-capture/uploads/${TOKEN}/status`) return Promise.resolve({ ok: true, json: async () => ({ ok: true, state: "open", accepts: ["mov", "mp4"], captureReceived: true, uploadState: "processing_ready" }) });
      if (url === `/api/site-task-brief/${TOKEN}`) return Promise.resolve({ ok: true, json: async () => ({ ready: true, scope: "owner", brief: { summary: "Pack cartons", captureMode: "self_capture", proposed: [], unresolved: [], confirmedAtIso: null } }) });
      if (url === `/api/site-task-brief/${TOKEN}/status`) return Promise.resolve({ ok: true, json: async () => ({ scope: "owner", captureReceived: true,
        status: { decision: "confirm_brief", headline: "Review your job brief.", operatorAction: null, missingViews: [] },
        siteAdvisory: { schemaVersion: "site_customer_advisory.v1", state, correlationId: "bp-advisory-aaaaaaaaaaaaaaaa", sections: [], unknowns: [], nextAction: null },
        // Still sent by an older server: never read.
        assessment_retry_available: true, assessment_job_id: "job-1", assessment_run_id: "run-1",
      }) });
      return mockFetch()(input);
    });
  }
  it.each(["needs_review", "queued", "running", "unavailable"])("shows no processing details and no retry for an assessment that is %s", async state => {
    const read = advisoryFetch(state); vi.stubGlobal("fetch", read);
    render(<SelfCaptureUpload />);
    await screen.findByRole("heading", { name: "Your job", exact: true });
    await waitFor(() => expect(read.mock.calls.some(call => String(call[0]).endsWith("/status"))).toBe(true));
    expect(screen.queryByText("Earlier video notes")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Try assessment again" })).not.toBeInTheDocument();
    expect(read.mock.calls.some(call => String(call[0]).endsWith("/advisory-retry"))).toBe(false);
  });
  it("keeps an older job's finished assessment as processing details, with no retry", async () => {
    vi.stubGlobal("fetch", advisoryFetch("ready"));
    render(<SelfCaptureUpload />);
    fireEvent.click(await screen.findByText("Earlier video notes"));
    expect(screen.getByText("These notes are from an earlier check of your video and job details.")).toBeVisible();
    expect(screen.queryByRole("button", { name: "Try assessment again" })).not.toBeInTheDocument();
  });
});

describe("SelfCaptureUpload by device", () => {
  it("shows a phone handoff and no camera on a desktop", async () => {
    setUserAgent(
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/126.0 Safari/537.36",
    );
    render(<SelfCaptureUpload />);

    expect(
      await screen.findByRole("heading", { name: "Point your phone at this." }),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Copy the link" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Upload a video file" })).toBeInTheDocument();
    expect(fetch).toHaveBeenCalledWith(`/api/self-capture/uploads/${TOKEN}/status`);
    expect(fetch).not.toHaveBeenCalledWith(`/api/self-capture/uploads/${TOKEN}`);
    // The one thing a desktop must never offer: a webcam pointed at the operator.
    expect(screen.queryByRole("button", { name: "Open the camera" })).not.toBeInTheDocument();
  });

  it("shows the camera first on a phone", async () => {
    setUserAgent(PHONE_UA);
    // The recorder offers itself only where an mp4-capable MediaRecorder
    // exists; a phone browser has one, happy-dom does not.
    vi.stubGlobal("MediaRecorder", class {
      static isTypeSupported() {
        return true;
      }
    });
    render(<SelfCaptureUpload />);

    expect(await screen.findByRole("button", { name: "Open the camera" })).toBeInTheDocument();
    expect(
      screen.queryByRole("heading", { name: "Point your phone at this." }),
    ).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Copy the link" })).not.toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Choose or record a video" }),
    ).toBeInTheDocument();
  });
});

describe("SelfCaptureUpload after the phone has uploaded", () => {
  const DESKTOP_UA =
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/126.0 Safari/537.36";

  it("shows the saved layout with the brief confirmation on a laptop, instead of the QR code", async () => {
    setUserAgent(DESKTOP_UA);
    const fetchMock = vi.fn().mockImplementation((input: RequestInfo | URL) => {
      const url = String(input);
      if (url.startsWith("/api/site-task-brief/") && url.endsWith("/status")) {
        return Promise.resolve({ ok: true, json: async () => ({ ok: true, captureReceived: true, status: {
          decision: "confirm_brief", headline: "We drafted your task brief.", operatorAction: "Review and confirm the brief.", missingViews: [], nextUpdateIso: null,
        } }) });
      }
      if (url.includes("/items")) {
        return Promise.resolve({ ok: true, json: async () => ({ items: [{itemId:"dishes",label:"Dishes",basis:"suggested",imageCount:0,coverageStatus:"needs_images",imagesStillWanted:2,assetStatus:"pending"}], allItemsCovered: false, requestedShots: [] }) });
      }
      if (url.includes("/clarification?mode=assessment")) {
        return Promise.resolve({ ok: true, json: async () => ({ revision:"a".repeat(64),needed:true,questions:["What throughput is required?"],assessmentState:"ready" }) });
      }
      if (url.endsWith(`/api/site-task-brief/${TOKEN}`)) {
        return Promise.resolve({ ok: true, json: async () => ({ ready: true, scope: "owner", brief: {
          summary: "Cartons onto a pallet", captureMode: "self_capture", proposed: [], unresolved: [], confirmedAtIso: null,
        } }) });
      }
      if (url.endsWith(`/api/self-capture/uploads/${TOKEN}/status`)) {
        return Promise.resolve({ ok: true, json: async () => ({ ok: true, state: "open", accepts: ["mov", "mp4"], expiresAt: "2099-01-01T00:00:00Z" }) });
      }
      return Promise.resolve({ ok: true, json: async () => ({ ok: true, ready: false, scope: "film" }) });
    });
    vi.stubGlobal("fetch", fetchMock);
    render(<SelfCaptureUpload />);

    // Reviewing the inferred brief is optional after the video is saved.
    const brief = await screen.findByLabelText("Your job description");
    expect(brief).not.toHaveAttribute("open");
    expect(screen.queryByRole("heading", { name: "Point your phone at this." })).not.toBeInTheDocument();
    // The site sends its video and nothing else: no follow-up questions, item photos or measurements.
    expect(screen.queryByText("What throughput is required?")).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", {name:"What would a good result look like?"})).not.toBeInTheDocument();
    expect(screen.queryByText("Add photos of the job items")).not.toBeInTheDocument();
    expect(screen.queryByText(/Add measurements/)).not.toBeInTheDocument();
    expect(fetchMock.mock.calls.map(([input]) => String(input)).filter((url) => /\/(clarification|items|measurements|follow-up)\b/.test(url))).toEqual([]);
    expect(screen.getByRole("button", { name: "Send a new video" })).not.toBeVisible();
  });

  it("shows a held video's status on a return visit, and asks nothing", async () => {
    setUserAgent(DESKTOP_UA);
    vi.stubGlobal("fetch", vi.fn().mockImplementation((input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("/clarification?mode=assessment")) return Promise.resolve({ ok: true, json: async () => ({ revision:"a".repeat(64),needed:true,questions:["How much payload must the robot handle?"],assessmentState:"ready" }) });
      if (url.endsWith(`/api/site-task-brief/${TOKEN}`)) return Promise.resolve({ ok: true, json: async () => ({ ready: true, scope: "owner", brief: {
        summary: "Cartons onto a pallet", captureMode: "self_capture", proposed: [], unresolved: [], confirmedAtIso: null,
      } }) });
      if (url.endsWith(`/api/self-capture/uploads/${TOKEN}/status`)) return Promise.resolve({ ok: true, json: async () => ({
        ok: true, state: "held", captureReceived: true, detail: "Review is still in progress.", accepts: ["mov", "mp4"],
      }) });
      if (url.startsWith("/api/site-task-brief/") && url.endsWith("/status")) return Promise.resolve({ ok: false, json: async () => ({}) });
      if (url.includes("/items")) return Promise.resolve({ ok: true, json: async () => ({ items: [], allItemsCovered: false, requestedShots: [] }) });
      return Promise.resolve({ ok: true, json: async () => ({ ok: true, ready: false, scope: "film" }) });
    }));
    render(<SelfCaptureUpload />);

    expect(await screen.findByText(/Review is still in progress/)).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Point your phone at this." })).not.toBeInTheDocument();
    expect(screen.queryByText("How much payload must the robot handle?")).not.toBeInTheDocument();
  });
});

describe("SelfCaptureUpload once robot teams have run", () => {
  const DESKTOP_UA =
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/126.0 Safari/537.36";

  function mockFetchWithStatus(status: Record<string, unknown>, claimUrl: string | null, sceneViewUrl: string | null = null) {
    return vi.fn().mockImplementation((input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith(`/api/self-capture/uploads/${TOKEN}/status`)) {
        return Promise.resolve({
          ok: true,
          json: async () => ({ ok: true, state: "open", accepts: ["mov", "mp4"], expiresAt: "2099-01-01T00:00:00Z" }),
        });
      }
      if (url.startsWith("/api/site-task-brief/") && url.endsWith("/status")) {
        return Promise.resolve({ ok: true, json: async () => ({ ok: true, status, claimUrl, sceneViewUrl }) });
      }
      if (url.includes("/items")) {
        return Promise.resolve({ ok: true, json: async () => ({ items: [], allItemsCovered: false, requestedShots: [] }) });
      }
      return Promise.resolve({ ok: true, json: async () => ({ ok: true, ready: false, scope: "film" }) });
    });
  }

  const results = {
    decision: "results",
    headline: "Results are in from 2 screening runs. Best so far: 41 of 50 episodes.",
    operatorAction: "Review the results.",
    missingViews: [],
    nextUpdateIso: null,
  };

  it("keeps account saving optional when the private job already shows results", async () => {
    setUserAgent(DESKTOP_UA);
    vi.stubGlobal("fetch", mockFetchWithStatus(results, "http://localhost/claim/tok-claim"));
    render(<SelfCaptureUpload />);

    expect(await screen.findAllByText(/41 of 50 episodes/)).not.toHaveLength(0);
    const optional = screen.getByText("Save to my account", { selector: "summary" });
    expect(optional.closest("details")).not.toHaveAttribute("open");
    expect(screen.getByRole("link", { name: "Save to my account" })).not.toBeVisible();
    expect(screen.queryByText(/claim your site to see the results/i)).not.toBeInTheDocument();
    fireEvent.click(optional);
    const link = screen.getByRole("link", { name: "Save to my account" });
    expect(link).toHaveAttribute("href", "http://localhost/claim/tok-claim");
  });

  it("does not require an account while Fullshift prepares a saved recording", async () => {
    setUserAgent(DESKTOP_UA);
    const waiting = { decision: "footage_received", headline: "We have your recording and are checking whether it covers the work area.", operatorAction: null, missingViews: [], nextUpdateIso: null };
    vi.stubGlobal("fetch", mockFetchWithStatus(waiting, "http://localhost/claim/tok-claim"));
    render(<SelfCaptureUpload />);

    const optional = await screen.findByText("Save to my account", { selector: "summary" });
    expect(optional.closest("details")).not.toHaveAttribute("open");
    expect(screen.queryByText(/Create and verify your site account before Fullshift builds the scene/)).not.toBeInTheDocument();
    fireEvent.click(optional);
    const link = screen.getByRole("link", { name: "Save to my account" });
    expect(link).toHaveAttribute("href", "http://localhost/claim/tok-claim");
    expect(link).toBeVisible();
  });

  it("offers no claim link when the server offered none", async () => {
    setUserAgent(DESKTOP_UA);
    vi.stubGlobal("fetch", mockFetchWithStatus(results, null));
    render(<SelfCaptureUpload />);

    expect(await screen.findAllByText(/41 of 50 episodes/)).not.toHaveLength(0);
    expect(screen.queryByRole("link", { name: /claim your site/i })).not.toBeInTheDocument();
    expect(screen.queryByText("Save to my account", { selector: "summary" })).not.toBeInTheDocument();
  });

  it("shows the owner-only persisted scene viewer returned by status", async () => {
    setUserAgent(DESKTOP_UA);
    vi.stubGlobal("fetch", mockFetchWithStatus(results, null, "https://viewer.example/world-1"));
    render(<SelfCaptureUpload />);

    const link = await screen.findByRole("link", { name: /view the simulation of your site/i });
    expect(link).toHaveAttribute("href", "https://viewer.example/world-1");
  });

  it("opens the scene directly while account saving stays optional", async () => {
    setUserAgent(DESKTOP_UA);
    vi.stubGlobal("fetch", mockFetchWithStatus({ ...results, decision: "assessing",
      headline: "Preparing your task", operatorAction: null }, "/claim/scene-owner", "https://viewer.example/world-1"));
    render(<SelfCaptureUpload />);
    expect(await screen.findByRole("link", { name: "View the simulation of your site" })).toBeVisible();
    const optional = screen.getByText("Save to my account", { selector: "summary" });
    expect(optional.closest("details")).not.toHaveAttribute("open");
    expect(screen.getByRole("link", { name: "Save to my account" })).not.toBeVisible();
    fireEvent.click(optional);
    expect(screen.getByRole("link", { name: "Save to my account" })).toHaveAttribute("href", "/claim/scene-owner");
    expect(screen.queryByText(/41 of 50 episodes/)).not.toBeInTheDocument();
  });
});

describe("SelfCaptureUpload for a site that asked for a visit", () => {
  it("shows the ordinary film-it-yourself page, with no visit wording or switch (visits retired 2026-11-11)", async () => {
    setUserAgent(
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/126.0 Safari/537.36",
    );
    vi.stubGlobal("fetch", vi.fn().mockImplementation((input: RequestInfo | URL) => {
      const url = String(input);
      if (url === `/api/site-task-brief/${TOKEN}`) return Promise.resolve({ ok: true, json: async () => ({ ready: false, scope: "owner" }) });
      if (url.endsWith(`/api/self-capture/uploads/${TOKEN}/status`)) {
        // Even if a status still offered the old switch, the page has no visit to offer.
        return Promise.resolve({ ok: true, json: async () => ({ ok: true, state: "ready", holdReason: null,
          accepts: ["mov", "mp4"], expiresAt: "2099-01-01T00:00:00Z", selfCaptureSwitchAvailable: true }) });
      }
      return mockFetch()(input);
    }));
    render(<SelfCaptureUpload />);

    expect(await screen.findByRole("heading", { name: "Point your phone at this." })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "I'll film it myself instead" })).not.toBeInTheDocument();
    expect(screen.queryByText(/Visits|Austin metro|someone to come/i)).not.toBeInTheDocument();
  });

  it("does not offer the switch unless the server does", async () => {
    vi.stubGlobal("fetch", vi.fn().mockImplementation((input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith(`/api/self-capture/uploads/${TOKEN}/status`)) {
        return Promise.resolve({ ok: true, json: async () => ({
          ok: true, state: "held", holdReason: "not_qualified", detail: "Something is in the way.",
          blockers: [], openQuestions: [], selfCaptureSwitchAvailable: false,
        }) });
      }
      return mockFetch()(input);
    }));
    render(<SelfCaptureUpload />);
    expect(await screen.findByText("Something is in the way.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "I'll film it myself instead" })).not.toBeInTheDocument();
  });
});

/**
 * Audit N1: robot teams can evaluate only a confirmed job (`teamJobAccess`), so
 * once footage is in, confirming the brief is a visible, required step on the
 * owner page, never a collapsed "optional" correction.
 */
describe("SelfCaptureUpload keeps an existing job's confirmation one click away during automatic evaluation", () => {
  const DESKTOP_UA =
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/126.0 Safari/537.36";

  function ownerFetch(options: { captureReceived: boolean; confirmedAtIso: string | null }) {
    return vi.fn().mockImplementation((input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith(`/api/self-capture/uploads/${TOKEN}/status`)) {
        return Promise.resolve({ ok: true, json: async () => ({ ok: true, state: "open", accepts: ["mov", "mp4"],
          expiresAt: "2099-01-01T00:00:00Z", ...(options.captureReceived ? { captureReceived: true, uploadState: "processing_ready" } : {}) }) });
      }
      if (url.endsWith(`/api/site-task-brief/${TOKEN}/status`)) {
        return Promise.resolve({ ok: true, json: async () => ({ ok: true, scope: "owner", captureReceived: options.captureReceived,
          status: options.confirmedAtIso
            ? { decision: "footage_received", headline: "We have your recording.", operatorAction: null, missingViews: [], nextUpdateIso: null }
            : { decision: "confirm_brief", headline: "We have your recording. Next, confirm your job brief: we can evaluate your job only after you confirm it.",
              operatorAction: "Open your job brief, check the summary and answers, correct anything that is wrong, and confirm it.", missingViews: [], nextUpdateIso: null } }) });
      }
      if (url.endsWith(`/api/site-task-brief/${TOKEN}`)) {
        return Promise.resolve({ ok: true, json: async () => ({ ready: true, scope: "owner", brief: {
          summary: "Cartons onto a pallet", captureMode: "self_capture", proposed: [], unresolved: [], confirmedAtIso: options.confirmedAtIso,
        } }) });
      }
      if (url.includes("/clarification?mode=assessment")) {
        return Promise.resolve({ ok: true, json: async () => ({ revision: "a".repeat(64), needed: false, questions: [], assessmentState: "queued" }) });
      }
      if (url.includes("/items")) return Promise.resolve({ ok: true, json: async () => ({ items: [], allItemsCovered: false, requestedShots: [] }) });
      return Promise.resolve({ ok: true, json: async () => ({ ok: true, ready: false, scope: "film" }) });
    });
  }

  it("keeps draft review collapsed while automatic evaluation continues", async () => {
    setUserAgent(DESKTOP_UA);
    vi.stubGlobal("fetch", ownerFetch({ captureReceived: true, confirmedAtIso: null }));
    render(<SelfCaptureUpload />);

    const step = await screen.findByLabelText("Your job description");
    expect(step).not.toHaveAttribute("open");
    // The existing job's one click is the step that lets Fullshift run it, never worded as optional (2026-11-07).
    // The form inside says preparation goes on meanwhile; the step says it once, not twice (read-through, 2026-11-20).
    expect(step).toHaveTextContent(/Check the job and answers, fix anything we got wrong, and confirm\./);
    expect(step).not.toHaveTextContent(/from your video meanwhile/);
    expect(step.querySelector("summary")).toHaveTextContent(CONFIRM_STEP);
    expect(step.querySelector("summary")).not.toHaveTextContent(/optional/i);
    expect(screen.getByRole("button", { name: "This is right — confirm it" })).not.toBeVisible();
    fireEvent.click(screen.getByText(CONFIRM_STEP));
    expect(screen.getByRole("button", { name: "This is right — confirm it" })).toBeVisible();
    // The draft remains directly editable without claiming evaluation waits for it.
    expect(screen.queryByText("Correct job details (optional)")).not.toBeInTheDocument();
    expect(screen.queryByText(/no confirmation is required|without confirming/i)).not.toBeInTheDocument();
  });

  it("offers an existing job's one click before anything is filmed", async () => {
    setUserAgent(DESKTOP_UA);
    vi.stubGlobal("fetch", ownerFetch({ captureReceived: false, confirmedAtIso: null }));
    render(<SelfCaptureUpload />);
    await screen.findByRole("button", { name: "Upload a video file" });
    const step = await screen.findByLabelText("Your job description");
    expect(step.querySelector("summary")).toHaveTextContent(CONFIRM_STEP);
    fireEvent.click(screen.getByText(CONFIRM_STEP));
    expect(screen.getByRole("button", { name: "This is right — confirm it" })).toBeVisible();
  });

  // Owner, 2026-11-28 (Part F): a draft saved without its video sees its quick questions. Stress test 2026-11-29 (J-24):
  // its offers asked for a video first ("Add your video to ask") only on a `needsVideo` flag the server no longer sends
  // (a video is optional, owner 2026-11-29); a stray flag asks for no video.
  it("shows a draft without its video its quick questions, and never asks for a video before asking a company", async () => {
    setUserAgent(DESKTOP_UA);
    const base = ownerFetch({ captureReceived: false, confirmedAtIso: null });
    const pilotOffers = { introductionStatementVersion: "introduction-request-2026-11-24", needsVideo: true, offers: [{ offerRef: `p-${"a".repeat(32)}`,
      company: { name: "North Robotics", website: "https://north.example" }, unknown: [],
      offer: { kinds: ["palletizing"], limits: { maxKg: 25, maxSide: null, minHours: null, states: "all_us" },
        terms: { weeks: 6, sitePays: { kind: "nothing" }, siteProvides: [], earliestStart: "within_month", afterPilot: "undecided" } } }] };
    vi.stubGlobal("fetch", vi.fn().mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
      const response = await base(input, init);
      if (!String(input).endsWith(`/api/site-task-brief/${TOKEN}/status`)) return response;
      const body = await response.json();
      return { ok: true, json: async () => ({ ...body, companyStatus: { sharing: { state: "preparing", sharedAtIso: "2026-11-28T10:00:00.000Z",
        videoReceived: false }, descriptionOnly: false, taskFamily: "Palletizing", pilotOffers } }) };
    }));
    render(<SelfCaptureUpload />);
    expect(within(await screen.findByTestId("job-facts")).getByText("How heavy is the heaviest loaded item?")).toBeVisible();
    // The film or upload step the page already has is there, as an option.
    expect(screen.getByRole("button", { name: "Upload a video file" })).toBeVisible();
    expect(screen.queryByRole("button", { name: "Add your video to ask" })).toBeNull();
    expect(screen.queryByText("Companies need to see the job before you ask.")).toBeNull();
  });

  it("says a brief confirmed at submission was confirmed then, and never shows the submitter's job identity as a name", async () => {
    setUserAgent(DESKTOP_UA);
    const base = ownerFetch({ captureReceived: true, confirmedAtIso: "2026-11-07T14:00:00.000Z" });
    vi.stubGlobal("fetch", vi.fn((input: RequestInfo | URL) => String(input).endsWith(`/api/site-task-brief/${TOKEN}`)
      ? Promise.resolve({ ok: true, json: async () => ({ ready: true, scope: "owner", brief: {
        summary: "Cartons onto a pallet", captureMode: "self_capture", proposed: [], unresolved: [],
        confirmedAtIso: "2026-11-07T14:00:00.000Z", confirmedBy: "site-job-0123456789abcdef0123456789abcdef01234567",
        confirmedAtSubmission: true } }) })
      : base(input)));
    render(<SelfCaptureUpload />);
    expect(await screen.findByText(/You confirmed this job when you sent it\./)).toBeInTheDocument();
    expect(screen.queryByText(CONFIRM_STEP)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Change my job description" }));
    expect(screen.getByText("If you change the job or what counts as done, confirm it again.")).toBeVisible();
    expect(screen.getByLabelText(/Your name/)).toHaveValue("");
    expect(screen.getByLabelText(/^Describe the job/)).toHaveValue("Cartons onto a pallet");
  });

  it("keeps a confirmed brief to one line with an edit link", async () => {
    setUserAgent(DESKTOP_UA);
    vi.stubGlobal("fetch", ownerFetch({ captureReceived: true, confirmedAtIso: "2026-10-18T00:00:00Z" }));
    render(<SelfCaptureUpload />);

    expect(await screen.findByText(/Your job description is confirmed\./)).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Confirm your job brief" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Change my job description" })).toBeInTheDocument();
  });

  it("keeps video ahead of brief confirmation before footage is received", async () => {
    setUserAgent(DESKTOP_UA);
    vi.stubGlobal("fetch", ownerFetch({ captureReceived: false, confirmedAtIso: null }));
    render(<SelfCaptureUpload />);

    await screen.findByRole("button", { name: "Upload a video file" });
    expect(screen.queryByRole("heading", { name: "Your job summary" })).not.toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Confirm your job brief" })).not.toBeInTheDocument();
    expect(screen.queryByText("Review and confirm your job brief")).not.toBeInTheDocument();
  });
});

describe("SelfCaptureUpload for footage sent with no description", () => {
  it("collects the video without asking for a manual description or showing the placeholder", async () => {
    vi.stubGlobal("fetch", vi.fn().mockImplementation((input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith(`/api/site-task-brief/${TOKEN}`)) return Promise.resolve({ ok: true, json: async () => ({ ready: true, scope: "owner",
        brief: { summary: "Your site task", captureMode: "self_capture", proposed: [], unresolved: [], confirmedAtIso: null } }) });
      return mockFetch()(input);
    }));
    render(<SelfCaptureUpload />);
    await screen.findByRole("button", { name: "Upload a video file" });
    expect(screen.queryByText(/Describe the job, so we know/)).not.toBeInTheDocument();
    expect(screen.queryByText("Your site task")).not.toBeInTheDocument();
  });
});

describe("SelfCaptureUpload shows the current update without a generic waiting checklist", () => {
  function withStatus(decision: string) {
    vi.stubGlobal("fetch", vi.fn().mockImplementation((input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith(`/api/site-task-brief/${TOKEN}/status`)) return Promise.resolve({ ok: true, json: async () => ({ ok: true,
        status: { decision, headline: `Status for ${decision}.`, operatorAction: null, missingViews: [], nextUpdateIso: null } }) });
      return mockFetch()(input);
    }));
  }
  it.each([
    ["assessing", "We confirm the checks needed for your job and explain the next step. Timing depends on the evidence and compatible systems available."],
    ["awaiting_teams", "We are checking compatible options and delivery support. Your job page shows who needs to act next; we email you when there is an update."],
    ["received", "We usually reply within an hour."],
  ])("shows the current %s update without another timeline", async (decision, line) => {
    setUserAgent("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/126.0 Safari/537.36");
    withStatus(decision);
    render(<SelfCaptureUpload />);
    expect(await screen.findByText(`Status for ${decision}.`)).toBeInTheDocument();
    expect(screen.queryByText(line)).not.toBeInTheDocument();
  });
  it("shows no wait for a step that is the site's own", async () => {
    setUserAgent("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/126.0 Safari/537.36");
    withStatus("confirm_brief");
    render(<SelfCaptureUpload />);
    await screen.findByText("Status for confirm_brief.");
    expect(screen.queryByText(/We reply within|Building the simulation usually|Evaluations start once/)).not.toBeInTheDocument();
  });
});

describe("SelfCaptureUpload once evaluations settle without a pass", () => {
  it.each(["no_team_passed", "no_qualified_evaluation"])("keeps settled results independent of optional account saving (%s)", async (decision) => {
    setUserAgent("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/126.0 Safari/537.36");
    vi.stubGlobal("fetch", vi.fn().mockImplementation((input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith(`/api/site-task-brief/${TOKEN}/status`)) return Promise.resolve({ ok: true, json: async () => ({ ok: true,
        status: { decision, headline: "Evaluations on your job have finished.", operatorAction: null, missingViews: [], nextUpdateIso: null },
        claimUrl: "/claim/settled" }) });
      return mockFetch()(input);
    }));
    render(<SelfCaptureUpload />);
    const optional = await screen.findByText("Save to my account", { selector: "summary" });
    expect(optional.closest("details")).not.toHaveAttribute("open");
    expect(screen.getByRole("link", { name: "Save to my account" })).not.toBeVisible();
    fireEvent.click(optional);
    expect(screen.getByRole("link", { name: "Save to my account" })).toHaveAttribute("href", "/claim/settled");
    expect(screen.queryByText(/before Fullshift builds the scene/)).not.toBeInTheDocument();
  });
});

/**
 * Owner decision 2026-10-18: footage waits for a saved job. Until the job is
 * saved to an account, its link is a status page whose next step is the account.
 */
describe("SelfCaptureUpload before the job is saved to an account", () => {
  const ACCOUNT_HOLD = "Save this job to your account before you send its video.";
  function heldForAccount(scope: "owner" | "film") {
    vi.stubGlobal("fetch", vi.fn().mockImplementation((input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith(`/api/self-capture/uploads/${TOKEN}/status`)) return Promise.resolve({ ok: true, json: async () => ({
        ok: true, state: "held", holdReason: "site_account_required", detail: ACCOUNT_HOLD, blockers: [], openQuestions: [] }) });
      if (url.endsWith(`/api/site-task-brief/${TOKEN}/status`)) return Promise.resolve({ ok: true, json: async () => ({ ok: true,
        status: { decision: "confirm_brief", headline: "Confirm your job brief.", operatorAction: null, missingViews: [], nextUpdateIso: null },
        claimUrl: scope === "owner" ? "/claim/owner-claim" : null }) });
      if (url.endsWith(`/api/site-task-brief/${TOKEN}`)) return Promise.resolve({ ok: true, json: async () => ({ ok: true, ready: false, scope }) });
      return mockFetch()(input);
    }));
  }

  it("offers the owner the account as the way to send the video", async () => {
    heldForAccount("owner");
    render(<SelfCaptureUpload />);
    expect(await screen.findByText(ACCOUNT_HOLD)).toBeInTheDocument();
    const create = await screen.findByRole("link", { name: "Create an account for this job" });
    expect(create).toHaveAttribute("href", "/claim/owner-claim");
    expect(screen.getByRole("link", { name: "Sign in to save this job" })).toHaveAttribute("href", "/claim/owner-claim?mode=signin");
    // One account step on the page, not a second generic claim link.
    expect(screen.queryByRole("link", { name: /Claim your site/ })).not.toBeInTheDocument();
  });

  it("tells someone filming for the owner that the owner saves it first", async () => {
    heldForAccount("film");
    render(<SelfCaptureUpload />);
    expect(await screen.findByText(/The job's owner needs to save it to their Fullshift account before the video can be sent/)).toBeInTheDocument();
    expect(screen.queryByText(ACCOUNT_HOLD)).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Create an account for this job" })).not.toBeInTheDocument();
  });
});

/**
 * Owner decision 2026-10-18: a job whose video arrived before its account says
 * so, and its link never invites a second video that could not be used.
 */
describe("SelfCaptureUpload for a video that arrived before the job's account", () => {
  const ARRIVED = "Your video arrived before this job was saved to an account, so we can't use it. To go ahead, start a new job.";
  function heldForArrival(claimUrl: string | null) {
    vi.stubGlobal("fetch", vi.fn().mockImplementation((input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith(`/api/self-capture/uploads/${TOKEN}/status`)) return Promise.resolve({ ok: true, json: async () => ({
        ok: true, state: "held", holdReason: "footage_before_account", detail: ARRIVED, blockers: [], openQuestions: [] }) });
      if (url.endsWith(`/api/site-task-brief/${TOKEN}/status`)) return Promise.resolve({ ok: true, json: async () => ({ ok: true,
        status: { decision: "footage_before_account", headline: ARRIVED, operatorAction: claimUrl ? "Save this job to your account." : null,
          missingViews: [], nextUpdateIso: null }, claimUrl }) });
      if (url.endsWith(`/api/site-task-brief/${TOKEN}`)) return Promise.resolve({ ok: true, json: async () => ({ ok: true, ready: false, scope: "owner" }) });
      return mockFetch()(input);
    }));
  }

  // Saving the job to an account afterwards is refused for that video for good, so no account step is offered.
  it("offers an unsaved job no account step, since one cannot help, and no uploader", async () => {
    heldForArrival("/claim/owner-claim");
    render(<SelfCaptureUpload />);
    expect((await screen.findAllByText(ARRIVED)).length).toBeGreaterThan(0);
    expect(screen.queryByRole("link", { name: "Create an account for this job" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Sign in to save this job" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Claim your site/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Upload|Record/ })).not.toBeInTheDocument();
  });

  it("tells a saved job the same, with nothing to do", async () => {
    heldForArrival(null);
    render(<SelfCaptureUpload />);
    expect((await screen.findAllByText(ARRIVED)).length).toBeGreaterThan(0);
    expect(screen.queryByRole("link", { name: "Create an account for this job" })).not.toBeInTheDocument();
  });
});

describe("the site sends its video and nothing else", () => {
  it("asks the person filming for no measurements, item photos or follow-up answers", async () => {
    setUserAgent(PHONE_UA);
    const fetchMock = mockFetch();
    vi.stubGlobal("fetch", fetchMock);
    render(<SelfCaptureUpload />);
    expect(await screen.findByRole("button", { name: "Choose or record a video" })).toBeInTheDocument();
    expect(screen.queryByText(/Add measurements/)).not.toBeInTheDocument();
    expect(screen.queryByText("Add photos of the job items")).not.toBeInTheDocument();
    expect(screen.queryByText(/printer paper/)).not.toBeInTheDocument();
    expect(fetchMock.mock.calls.map(([input]) => String(input)).filter((url) => /\/(clarification|items|measurements|follow-up)\b/.test(url))).toEqual([]);
  });
});

// The readiness report and its printable brief were removed (2026-11-12). The owner's saved job with no answer yet,
// where the folded report used to appear once Fullshift shared it, says where the job stands, and asks for no report.
describe("the owner's saved job before any answer", () => {
  function fetchFor(scope: "owner" | "film") {
    const fallback = mockFetch();
    return vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url === `/api/site-task-brief/${TOKEN}`) return Promise.resolve({ ok: true, json: async () => ({ ok: true, ready: false, scope }) });
      // Footage has arrived: the owner's page leaves description-first for the saved layout.
      if (url === `/api/site-task-brief/${TOKEN}/status`) return Promise.resolve({ ok: true, json: async () => ({ ok: true,
        status: { decision: "processing", headline: "Your video arrived.", operatorAction: null, missingViews: [],
          nextUpdateIso: null }, captureReceived: true, claimUrl: null, sceneViewUrl: null }) });
      return fallback(input, init);
    });
  }

  it.each(["owner", "film"] as const)("says where the job stands on a %s link and reads no readiness report", async (scope) => {
    setUserAgent(PHONE_UA);
    const fetchMock = fetchFor(scope);
    vi.stubGlobal("fetch", fetchMock);
    render(<SelfCaptureUpload />);
    expect((await screen.findAllByText("Your video arrived.")).length).toBeGreaterThan(0);
    expect(fetchMock.mock.calls.some(([input]) => String(input).endsWith("/readiness"))).toBe(false);
    expect(screen.queryByText(/readiness report/i)).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Print or save the brief" })).not.toBeInTheDocument();
  });
});

describe("the site's answer leads its job page", () => {
  const DESKTOP_UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/126.0 Safari/537.36";
  const robotFit = { route: "full", status: "completed", reason: null, counts: { fits: 1, fitsSpec: 0, doesntFit: 0, unknown: 0 },
    models: [{ name: "UR10e", manufacturer: "Universal Robots", verdict: "fits", openChecks: [] }], modelsTruncated: false };
  const jobWorkflow = (managedEvidence: unknown[]) => ({ schemaVersion: "job_marketplace.v1", revision: "workflow-1", stage: "brief_agreed",
    requirements: { purchaseReadiness: "unsure", jobFrequency: null, requiredOutput: null, installationBudget: null, ongoingBudget: null,
      currentProcessCost: null, targetStartDate: null },
    briefAgreed: true, optionsAssessed: false, reviewRequired: false, nextAction: "Fullshift is preparing your job.", actionOwner: "blueprint",
    review: null, managedEvidence });
  function answerFetch({ answer, scope = "owner", decision = "footage_received", confirmedAtIso = null, workflow = null,
    headline = "We have your recording.", operatorAction = null, outcome = null, outlook = undefined }: {
    answer: unknown; scope?: "owner" | "film"; decision?: string; confirmedAtIso?: string | null; workflow?: unknown;
    headline?: string; operatorAction?: string | null; outcome?: unknown; outlook?: unknown;
  }) {
    return vi.fn().mockImplementation((input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith(`/api/self-capture/uploads/${TOKEN}/status`)) return Promise.resolve({ ok: true, json: async () => ({
        ok: true, state: "open", accepts: ["mov", "mp4"], captureReceived: true, uploadState: "processing_ready" }) });
      if (url === `/api/site-task-brief/${TOKEN}/status`) return Promise.resolve({ ok: true, json: async () => ({
        // The outlook the server sends for this answer and its results, unless the test sets one.
        scope, captureReceived: true, answer, robotFit, outlook: outlook !== undefined ? outlook : answer && scope === "owner"
          ? serverOutlookFor(answer as never, projectSimulationProof({ evaluation: ((workflow as { managedEvidence?: unknown[] } | null)?.managedEvidence ?? []) as never, pick: null }))
          : null,
        status: { decision, headline, operatorAction, outcome, missingViews: [], nextUpdateIso: null } }) });
      if (url === `/api/site-task-brief/${TOKEN}`) return Promise.resolve({ ok: true, json: async () => ({ ready: true, scope, brief: {
        summary: "Move cartons from the end of the conveyor onto the pallet.", captureMode: "self_capture", proposed: [], unresolved: [], confirmedAtIso } }) });
      if (url.startsWith("/api/job-workflow/owner/")) return Promise.resolve(workflow
        ? { ok: true, json: async () => workflow } : { ok: false, json: async () => ({}) });
      return Promise.resolve({ ok: true, json: async () => ({ ok: true, ready: false }) });
    });
  }

  // Stress test 2026-11-29 (A-20): the site's own sentence on a job with a video keeps its punctuation as typed too.
  it("shows the site's own sentence on a job with a video as typed", async () => {
    setUserAgent(DESKTOP_UA);
    vi.stubGlobal("fetch", answerFetch({ answer: { ...readyAnswer, job: { ...readyAnswer.job, sentence: "Can a robot move the cartons?", drafted: false } } }));
    render(<SelfCaptureUpload />);
    expect(await screen.findByText("“Can a robot move the cartons?”")).toBeVisible();
  });

  // Stress test 2026-11-29 (H-25; owner-approved): a job with a video showed the site's sentence under its title and again
  // under "What companies read". It shows it once, as companies read it, as a described job's page does.
  it("shows the sentence once on a job with a video, as companies read it", async () => {
    setUserAgent(DESKTOP_UA);
    const sentence = "Lift engine blocks from the cart onto the test stand.";
    const base = answerFetch({ answer: { ...readyAnswer, job: { ...readyAnswer.job, sentence, drafted: false } } });
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const response = await base(input, init);
      if (String(input) !== `/api/site-task-brief/${TOKEN}/status`) return response;
      const body = await response.json();
      return { ok: true, json: async () => ({ ...body, companyStatus: { descriptionOnly: false,
        sharing: { state: "visible", sharedAtIso: "2026-11-29T10:00:00Z" }, companiesRead: { sentence: { text: sentence } } } }) };
    }));
    render(<SelfCaptureUpload />);
    const read = await screen.findByRole("region", { name: "What companies read" });
    expect(within(read).getByText(`“${sentence}”`)).toBeVisible();
    expect(screen.getAllByText(`“${sentence}”`)).toHaveLength(1);
  });

  it("says the job is being prepared while its preparation status says so, with the first look and nothing to share", async () => {
    setSimulationOnForTests(false);
    setUserAgent(DESKTOP_UA);
    vi.stubGlobal("fetch", answerFetch({ answer: readyAnswer, decision: "assessing", headline: "We are preparing your job. Keep your original recording.",
      outlook: { phase: "building", reason: null, sentence: null } }));
    render(<SelfCaptureUpload />);
    const job = await screen.findByRole("region", { name: "Your job" });
    expect(await within(job).findByText("We are preparing your job.")).toBeVisible();
    expect(within(job).getByText("Your job is not shared with any company yet.")).toBeVisible();
    expect(within(job).queryByRole("button", { name: "Share my job" })).toBeNull();
    // The first look shows while the job is being prepared; it does not wait for a trial.
    expect(within(job).getByText("On paper, the robot most likely to fit: Universal Robots UR10e.")).toBeVisible();
    fireEvent.click(within(job).getByRole("button", { name: "See details ›" }));
    expect(await screen.findByRole("button", { name: "First look: why this robot" })).toBeVisible();
  });

  it.each([true, false])("keeps the last good outlook when a later read says it was late (earlier outlook: %s)", async earlier => {
    setSimulationOnForTests(false);
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    setUserAgent(DESKTOP_UA);
    const ended = { phase: "no_test", reason: "window_expired", sentence: null };
    let reads = 0;
    const base = answerFetch({ answer: readyAnswer, outlook: earlier ? ended : null });
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const response = await base(input, init);
      if (String(input) !== `/api/site-task-brief/${TOKEN}/status` || reads++ === 0) return response;
      const body = await response.json();
      return { ok: true, status: 200, json: async () => ({ ...body, outlook: null, outlookLate: true }) };
    }));
    const page = render(<SelfCaptureUpload />);
    const building = () => screen.queryByText("We are preparing your job.");
    try {
      await act(async () => { await vi.advanceTimersByTimeAsync(0); });
      expect(screen.getByRole("region", { name: "Your job" })).toBeVisible();
      const first = Boolean(building());
      await act(async () => { await vi.advanceTimersByTimeAsync(6000); });
      expect(reads).toBeGreaterThan(1);
      // A late outlook changes nothing on screen: the ended job stays ended; with none before, the plain working screen.
      expect(Boolean(building())).toBe(first);
      expect(first).toBe(!earlier);
    } finally { page.unmount(); vi.useRealTimers(); }
  });

  it("keeps a late outlook's predecessor only within the hold, then the plain working screen, until a good outlook", async () => {
    setSimulationOnForTests(false);
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    setUserAgent(DESKTOP_UA);
    const ended = { phase: "no_test", reason: "window_expired", sentence: null };
    let late = false;
    const base = answerFetch({ answer: readyAnswer, outlook: ended });
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const response = await base(input, init);
      if (String(input) !== `/api/site-task-brief/${TOKEN}/status` || !late) return response;
      const body = await response.json();
      return { ok: true, status: 200, json: async () => ({ ...body, outlook: null, outlookLate: true }) };
    }));
    const page = render(<SelfCaptureUpload />);
    const building = () => screen.queryByText("We are preparing your job.");
    try {
      await act(async () => { await vi.advanceTimersByTimeAsync(0); });
      expect(screen.getByRole("region", { name: "Your job" })).toBeVisible();
      expect(building()).toBeNull();
      // Late on every read from now on: within the hold the ended job stays ended.
      late = true;
      await act(async () => { await vi.advanceTimersByTimeAsync(6000); });
      expect(building()).toBeNull();
      // Past the hold it can no longer vouch for that phase: the plain working screen.
      await act(async () => { await vi.advanceTimersByTimeAsync(LAST_STATUS_HOLD_MS); });
      expect(building()).toBeVisible();
      await act(async () => { await vi.advanceTimersByTimeAsync(6000); });
      expect(building()).toBeVisible();
      // A good outlook shows normally again.
      late = false;
      await act(async () => { await vi.advanceTimersByTimeAsync(6000); });
      expect(building()).toBeNull();
    } finally { page.unmount(); vi.useRealTimers(); }
  });

  it("shows the answer under the title instead of the separate robot fit, with no status card repeating a wait", async () => {
    setUserAgent(DESKTOP_UA);
    vi.stubGlobal("fetch", answerFetch({ answer: readyAnswer }));
    render(<SelfCaptureUpload />);
    const answer = await screen.findByRole("region", { name: "Your job" });
    const title = screen.getByRole("heading", { level: 1, name: "Your job" });
    expect(title.compareDocumentPosition(answer) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // Nothing is asked of the site, so the card does not speak as if the job were waiting.
    expect(screen.queryByText("We have your recording.")).toBeNull();
    expect(screen.getByText("On paper, the robot most likely to fit: Universal Robots UR10e.")).toBeVisible();
    // The applicants come first under the title.
    expect(within(answer).getAllByRole("heading", { level: 2 })[0]).toHaveTextContent("Applicants");
    // The drafted job, in grey under the title, said as what we read.
    expect(screen.getByText("We read your job as: “Move cartons from the end of the conveyor onto the pallet.”")).toBeVisible();
    expect(screen.queryByRole("region", { name: "Robot fit" })).toBeNull();
    // A settled answer is the update; no "will update" line under it.
    expect(screen.queryByText("Fullshift will update this job as the work progresses.")).toBeNull();
    // The brief no longer gates the answer: correcting it is a job setting.
    expect(screen.queryByText(CONFIRM_STEP)).toBeNull();
  });

  it("says where things stand once, in the answer's own headline, while the video is read and once it is settled", async () => {
    setUserAgent(DESKTOP_UA);
    vi.stubGlobal("fetch", answerFetch({ answer: readingAnswer }));
    const { unmount } = render(<SelfCaptureUpload />);
    expect(await screen.findByText("We're watching your video.")).toBeVisible();
    // "We're watching your video." is the update: no status card or update line repeats it.
    expect(screen.queryByText("Fullshift will update this job as the work progresses.")).toBeNull();
    expect(screen.queryByText("We have your recording.")).toBeNull();
    expect(screen.queryByText("Video received.")).toBeNull();
    unmount();
    vi.stubGlobal("fetch", answerFetch({ answer: cannotAssessAnswer }));
    render(<SelfCaptureUpload />);
    // The server's reason, in plain words: the video did not show the job clearly enough to size it. Under "Why", closed
    // (owner, 2026-11-28).
    expect(await screen.findByText("Your video didn't show the job clearly enough for us to measure it.")).not.toBeVisible();
    expect(screen.queryByText("Fullshift will update this job as the work progresses.")).toBeNull();
  });

  it.each([
    ["a new video is needed", { decision: "insufficient_evidence", headline: "We need a new video of the job.",
      outcome: { category: "insufficient_evidence", basis: "missing_evidence", title: "We need a new video of the job.",
        reason: "The video ends before the carton is put down.", scope: "The saved video.", nextStep: "Film the whole carry once more.",
        actionOwner: "site", evidence: [] } }],
    // Main's ask for a smaller video in the same job (`largeVideoRecaptureOutcome`): never hidden by an answer.
    ["the video was too large to process", { decision: "insufficient_evidence", headline: "We need a new video to build the simulation of your site",
      outcome: { category: "insufficient_evidence", basis: "missing_evidence", title: "We need a new video to build the simulation of your site",
        reason: "Your video is too large for us to process.",
        scope: "This is for the simulation of your site only. It is not a finding about any robot or about your site, and your answer stays on your job page.",
        nextStep: "Please film a shorter clip, or record at 1080p. Then send us the new video.",
        actionOwner: "site", evidence: [{ label: "Video size check", digest: `sha256:${"b".repeat(64)}` }] } }],
    ["the site has a step of its own", { decision: "save_account", headline: "Save this job to an account to continue." }],
    ["Fullshift names a step for the site", { decision: "processing_failure", headline: "Upload a longer video.", operatorAction: "Upload a longer video of the pallet." }],
    ["recording permission was withdrawn", { headline: "Your video is saved. Recording consent was withdrawn, so we can no longer review the video or show the scene preview." }],
    ["the job has ended", { decision: "ended", headline: "This job's work window has ended." }],
  ] as const)("keeps the status card under a settled answer when %s", async (_, card) => {
    setUserAgent(DESKTOP_UA);
    vi.stubGlobal("fetch", answerFetch({ answer: readyAnswer, ...card }));
    render(<SelfCaptureUpload />);
    const answer = await screen.findByRole("region", { name: "Your job" });
    const headline = await screen.findByText(card.headline, { selector: "strong" });
    expect(headline).toBeVisible();
    // The site's own step comes first; there is no share button (sharing is the service, 2026-11-12).
    expect(headline.compareDocumentPosition(answer) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Share my job" })).toBeNull();
  });

  it("puts every optional control on its own Job settings screen, and every detail on its own details screen, each with a way back", async () => {
    setUserAgent(DESKTOP_UA);
    window.history.replaceState(null, "", "/capture-upload/test");
    vi.stubGlobal("fetch", answerFetch({ answer: readyAnswer }));
    const { container } = render(<SelfCaptureUpload />);
    await screen.findByRole("region", { name: "Your job" });
    // The job page: no filled button (no share step), two quiet links, one h1.
    expect([...container.querySelectorAll(".bare-button, .ms-button")].map(button => button.textContent)).toEqual([]);
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(screen.queryByText("Video received.")).toBeNull();
    // The way to stop sits on the job page itself, closed: one tap opens the question, a second confirms (ledger AL43).
    expect(screen.getByText("Stop using my video", { selector: "summary" }).closest("details")).not.toHaveAttribute("open");
    fireEvent.click(screen.getByRole("button", { name: "Job settings ›" }));
    expect(window.location.hash).toBe("#settings");
    expect(await screen.findByRole("heading", { level: 1, name: "Job settings" })).toBeVisible();
    const settings = screen.getByRole("list", { name: "Job settings" });
    expect(within(settings).getAllByRole("listitem").map(item => item.querySelector("summary, a, button")?.textContent)).toEqual([
      "Send a new video", "Change my job description", "Contact Fullshift about this job"]);
    expect(screen.queryByRole("region", { name: "Your job" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "‹ Back" }));
    await screen.findByRole("region", { name: "Your job" });
    // Details is a short menu; each row opens its own screen, and focus follows the screens both ways.
    const seeDetails = screen.getByRole("button", { name: "See details ›" });
    fireEvent.click(seeDetails);
    const menuTitle = await screen.findByRole("heading", { level: 1, name: "Details" });
    await waitFor(() => expect(document.activeElement).toBe(menuTitle));
    fireEvent.click(screen.getByRole("button", { name: "First look: why this robot" }));
    expect(window.location.hash).toBe("#details/why");
    const whyTitle = await screen.findByRole("heading", { level: 1, name: "First look: why this robot" });
    await waitFor(() => expect(document.activeElement).toBe(whyTitle));
    fireEvent.click(screen.getByRole("button", { name: "‹ Back" }));
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("button", { name: "First look: why this robot" })));
    fireEvent.click(screen.getByRole("button", { name: "‹ Back" }));
    expect(await screen.findByRole("region", { name: "Your job" })).toBeVisible();
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("button", { name: "See details ›" })));
    window.history.replaceState(null, "", "/capture-upload/test");
  });

  // Sharing is the service (2026-11-12): the page says what the server decided (`answer.sharing`), with no share button.
  it("says the job is shared, or shared but not visible right now, as the server decided, and offers no button either way", async () => {
    setUserAgent(DESKTOP_UA);
    for (const [sharing, line] of [
      // A listed job's section opens with the tracker; "Posted for approved deployment companies" went with the counts
      // (owner, 2026-12-01), so with no response yet it says only "No responses yet."
      [{ state: "visible", sharedAtIso: "2026-11-10T09:00:00.000Z" }, "No responses yet."],
      [{ state: "not_visible", sharedAtIso: "2026-11-10T09:00:00.000Z" }, "Your job is not visible to companies right now."],
    ] as const) {
      vi.stubGlobal("fetch", answerFetch({ answer: { ...readyAnswer, jobCardListed: true, sharing } }));
      const { unmount } = render(<SelfCaptureUpload />);
      expect(await screen.findByText(line)).toBeVisible();
      expect(screen.queryByText("Posted for approved deployment companies")).toBeNull();
      expect(screen.queryByRole("button", { name: "Share my job" })).toBeNull();
      unmount();
    }
  });

  it("puts company activity before the optional quick questions", async () => {
    setUserAgent(DESKTOP_UA);
    const drafted = { ...readyAnswer, job: { ...readyAnswer.job, sentence: "Stack cartons onto the pallet", drafted: true },
      sharing: { state: "visible", sharedAtIso: "2026-11-12T10:00:00.000Z" } };
    vi.stubGlobal("fetch", answerFetch({ answer: drafted }));
    render(<SelfCaptureUpload />);
    const facts = await screen.findByTestId("job-facts");
    const companies = screen.getByRole("region", { name: "Applicants" });
    // Bench's chapters (2026-12-11): Applicants in the Companies chapter, the quick questions in the job packet after it.
    expect(companies.compareDocumentPosition(facts) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  // Owner, 2026-11-28 (pilot offers, spec addendum A7): the quick questions do not wait for the first look. A saved video is
  // enough, and the kind's weight question comes first.
  it("asks the quick questions as soon as the video is saved, while the first look is still being read", async () => {
    setUserAgent(DESKTOP_UA);
    const reading = { ...readingAnswer, sharing: { state: "visible", sharedAtIso: "2026-11-12T10:00:00.000Z" } };
    vi.stubGlobal("fetch", answerFetch({ answer: reading, outlook: { phase: "reading", reason: null, sentence: null } }));
    render(<SelfCaptureUpload />);
    const facts = await screen.findByTestId("job-facts");
    expect(within(facts).getByText(/^How heavy is the heaviest/)).toBeVisible();
    expect(within(screen.getByRole("region", { name: "Your job" })).getByText(READING_LINE)).toBeVisible();
  });

  it("shows the pilot offers that fit above Applicants, with the introduction sentence under the button", async () => {
    setUserAgent(DESKTOP_UA);
    const shared = { ...readyAnswer, sharing: { state: "visible", sharedAtIso: "2026-11-12T10:00:00.000Z" } };
    const base = answerFetch({ answer: shared });
    const pilotOffers = { introductionStatementVersion: "introduction-request-2026-11-24", offers: [{ offerRef: `p-${"a".repeat(32)}`,
      company: { name: "North Robotics", website: "https://north.example" }, unknown: [],
      offer: { kinds: ["palletizing"], limits: { maxKg: 25, maxSide: null, minHours: null, states: "all_us" },
        terms: { weeks: 6, sitePays: { kind: "nothing" }, siteProvides: [], earliestStart: "within_month", afterPilot: "undecided" } } }] };
    vi.stubGlobal("fetch", vi.fn().mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
      const response = await base(input, init);
      if (String(input) !== `/api/site-task-brief/${TOKEN}/status`) return response;
      const body = await response.json();
      return { ok: true, json: async () => ({ ...body, companyStatus: { sharing: shared.sharing, descriptionOnly: false, pilotOffers } }) };
    }));
    render(<SelfCaptureUpload />);
    const pilot = await screen.findByRole("region", { name: "Deployment offers that fit your job" });
    expect(within(pilot).getByText("North Robotics")).toBeVisible();
    expect(within(within(pilot).getByRole("group", { name: "North Robotics's terms" })).getByText("6 weeks")).toBeVisible();
    expect(within(pilot).getByText("We give North Robotics your email address and the place you gave us, and give you theirs.")).toBeVisible();
    expect(pilot.compareDocumentPosition(screen.getByRole("region", { name: "Applicants" })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("asks no quick questions on an older job, whose page asks for the current statement first", async () => {
    setUserAgent(DESKTOP_UA);
    const older = { ...readyAnswer, sharing: { state: "not_shared", sharedAtIso: null, olderStatement: true } };
    vi.stubGlobal("fetch", answerFetch({ answer: older }));
    render(<SelfCaptureUpload />);
    await screen.findByRole("button", { name: "Agree and send my job" });
    expect(screen.queryByTestId("job-facts")).toBeNull();
  });

  it("puts the quick questions below the page's action when one waits on the site", async () => {
    setUserAgent(DESKTOP_UA);
    const shared = { ...readyAnswer, sharing: { state: "visible", sharedAtIso: "2026-11-12T10:00:00.000Z" } };
    vi.stubGlobal("fetch", answerFetch({ answer: shared, decision: "save_account", headline: "Save this job to an account to continue." }));
    render(<SelfCaptureUpload />);
    const step = await screen.findByText("Save this job to an account to continue.", { selector: "strong" });
    const facts = await screen.findByTestId("job-facts");
    expect(step.compareDocumentPosition(facts) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByRole("region", { name: "Your job" }).compareDocumentPosition(facts) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("offers an older job's finished processing details from Job settings under an answer, with no retry", async () => {
    setUserAgent(DESKTOP_UA);
    window.history.replaceState(null, "", "/capture-upload/test");
    const base = answerFetch({ answer: readyAnswer });
    vi.stubGlobal("fetch", vi.fn().mockImplementation((input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input) === `/api/site-task-brief/${TOKEN}/status`) return Promise.resolve({ ok: true, json: async () => ({
        scope: "owner", captureReceived: true, answer: readyAnswer, siteAdvisory: { schemaVersion: "site_customer_advisory.v1", state: "ready",
          correlationId: "ref-1", sections: [], unknowns: [], nextAction: "" },
        status: { decision: "footage_received", headline: "We have your recording.", operatorAction: null, outcome: null, missingViews: [], nextUpdateIso: null } }) });
      return base(input, init);
    }));
    render(<SelfCaptureUpload />);
    fireEvent.click(await screen.findByRole("button", { name: "Job settings ›" }));
    fireEvent.click(await screen.findByText("Earlier video notes"));
    expect(screen.getByText("These notes are from an earlier check of your video and job details.")).toBeVisible();
    expect(screen.queryByRole("button", { name: "Try assessment again" })).toBeNull();
    window.history.replaceState(null, "", "/capture-upload/test");
  });

  it("offers the one thing a site can do about an answer that cannot be checked, next to the reason", async () => {
    setUserAgent(DESKTOP_UA);
    window.history.replaceState(null, "", "/capture-upload/test");
    // The video could not be sized: a new video, through the page's own update.
    const unsized = answerFetch({ answer: cannotAssessAnswer });
    vi.stubGlobal("fetch", unsized);
    const { unmount } = render(<SelfCaptureUpload />);
    expect(await screen.findByText("Your video didn't show the job clearly enough for us to measure it.")).not.toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Send a new video" }));
    await waitFor(() => expect(unsized.mock.calls.some(([input]) => String(input).endsWith(`/api/self-capture/uploads/${TOKEN}/supplement`))).toBe(true));
    unmount();
    // Another kind of job: the job description, on the Job settings screen, opened.
    const other = { ...cannotAssessAnswer, reason: "From your video, the job looks like more than picking an object up and putting it down (folding), which we can't check robots against yet. If that is not right, edit the job description to say what the robot should do, and we will read the video again." };
    vi.stubGlobal("fetch", answerFetch({ answer: other }));
    render(<SelfCaptureUpload />);
    fireEvent.click(await screen.findByRole("button", { name: "Change my job description" }));
    expect(await screen.findByRole("heading", { level: 1, name: "Job settings" })).toBeVisible();
    expect(document.getElementById("job-brief-editor")).toHaveAttribute("open");
    window.history.replaceState(null, "", "/capture-upload/test");
  });

  it("stops offering footage, edits and sharing once a withdrawal is read back, and keeps saying what withdrawal does", async () => {
    setUserAgent(DESKTOP_UA);
    const base = answerFetch({ answer: null, headline: "Your video is saved. Recording consent was withdrawn, so we can no longer review the video or show the scene preview." });
    vi.stubGlobal("fetch", vi.fn().mockImplementation((input: RequestInfo | URL) => String(input).endsWith(`/api/self-capture/uploads/${TOKEN}/withdrawal`)
      ? Promise.resolve({ ok: true, json: async () => ({ ok: true, withdrawn: true, withdrawal: { state: "withdrawn", requestedAtIso: "2026-11-11T16:00:00Z",
        pipelineAcknowledged: true, deletionConfirmed: false, legalHold: false,
        storageDeletion: { state: "pending", deletedObjectCount: 0, lateUploadCheckAtIso: null, completedAtIso: null } } }) })
      : base(input)));
    render(<SelfCaptureUpload />);
    expect(await screen.findByText("Video withdrawn.")).toBeVisible();
    await waitFor(() => expect(screen.queryByText("Send a new video")).toBeNull());
    expect(screen.queryByText("Manage opportunity sharing (optional)")).toBeNull();
    expect(screen.queryByRole("button", { name: "Change my job description" })).toBeNull();
    expect(screen.getByText(/We keep a copy of the video and any results already made/)).toBeVisible();
    expect(screen.queryByText(/Your video is saved|Video received\.|Planning details/)).toBeNull();
  });

  // The early trial was dropped (2026-11-14): even with a trial run on record, the page never reads one, and the scene's
  // line about the pick still comes from the robot fit alone.
  it("shows no early trial on the job page, and never reads the trial's runs", async () => {
    setUserAgent(DESKTOP_UA);
    const fetchMock = answerFetch({ answer: readyAnswer, workflow: jobWorkflow([winnerEvaluation]) });
    vi.stubGlobal("fetch", fetchMock);
    render(<SelfCaptureUpload />);
    expect(await screen.findByText("On paper, the robot most likely to fit: Universal Robots UR10e.")).toBeVisible();
    expect(screen.queryByRole("region", { name: "Early trial of openly available robot software" })).toBeNull();
    // The details screens are the first look's; the scene's line about the pick is on the first look's.
    fireEvent.click(screen.getByRole("button", { name: "See details ›" }));
    expect(screen.queryByRole("button", { name: "Our early trial" })).toBeNull();
    fireEvent.click(await screen.findByRole("button", { name: "First look: why this robot" }));
    expect(await screen.findByText(/In the scene rebuilt from your video, the Universal Robots UR10e reaches/)).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "‹ Back" }));
    fireEvent.click(await screen.findByRole("button", { name: "‹ Back" }));
    window.history.replaceState(null, "", "/capture-upload/test");
    expect(document.body.textContent).not.toMatch(/early trial|openly available/i);
    const reads = fetchMock.mock.calls.filter(([input]) => String(input).startsWith("/api/job-workflow/owner/"));
    expect(reads).toHaveLength(0);
  });

  it("shows no early trial for an older job with no answer", async () => {
    setUserAgent(DESKTOP_UA);
    vi.stubGlobal("fetch", answerFetch({ answer: null, workflow: jobWorkflow([allZeroEvaluation]) }));
    render(<SelfCaptureUpload />);
    expect(await screen.findByText("We have your recording.", { selector: "strong" })).toBeVisible();
    expect(screen.queryByRole("region", { name: "Early trial of openly available robot software" })).toBeNull();
    expect(document.body.textContent).not.toMatch(/early trial|openly available/i);
  });

  it("says nothing more will update on an ended job", async () => {
    setUserAgent(DESKTOP_UA);
    vi.stubGlobal("fetch", answerFetch({ answer: null, decision: "ended" }));
    render(<SelfCaptureUpload />);
    expect(await screen.findByText("We have your recording.", { selector: "strong" })).toBeVisible();
    expect(screen.queryByText("Fullshift will update this job as the work progresses.")).toBeNull();
  });

  it("keeps the separate robot fit and the confirmation step when there is no answer, and never shows a malformed one", async () => {
    setUserAgent(DESKTOP_UA);
    vi.stubGlobal("fetch", answerFetch({ answer: { ...readyAnswer, schemaVersion: "site_answer.v0" } }));
    render(<SelfCaptureUpload />);
    expect(await screen.findByRole("region", { name: "Robot fit" })).toBeVisible();
    expect(screen.queryByRole("region", { name: "Your job" })).toBeNull();
    expect(screen.getByText(CONFIRM_STEP)).toBeInTheDocument();
    // The filler "will update" line is gone (ledger AL31).
    expect(screen.queryByText("Fullshift will update this job as the work progresses.")).toBeNull();
  });

  it("never shows the answer on a film-only link", async () => {
    setUserAgent(DESKTOP_UA);
    vi.stubGlobal("fetch", answerFetch({ answer: readyAnswer, scope: "film" }));
    render(<SelfCaptureUpload />);
    expect(await screen.findByText("We have your recording.", { selector: "strong" })).toBeVisible();
    expect(screen.queryByText(readyAnswer.headline)).toBeNull();
    expect(screen.queryByText(/On paper, the robot most likely to fit/)).toBeNull();
  });
});

/**
 * A described job (owner, 2026-11-29; spec 12): posted with no video. Its page leads with the status, then the offers,
 * the quick questions and one "Add a video" card; pressing it opens today's filming step with its own agreement (v6).
 * Nothing on it says a video is required. Straight after posting (`?step=taps`) the quick questions come first, alone.
 */
describe("a described job's page", () => {
  function describedFetch(view: Record<string, unknown>, posts: Array<{ url: string; body: unknown }> = [],
    sharing: Record<string, unknown> = { state: "visible", sharedAtIso: "2026-11-29T10:00:00Z" }) {
    return vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (init?.method === "POST") {
        posts.push({ url, body: init.body ? JSON.parse(String(init.body)) : null });
        return Promise.resolve({ ok: true, json: async () => ({ ok: true, jobFacts: { funding: "approved", updatedAtIso: "2026-11-29T10:00:00.000Z" } }) });
      }
      if (url === "/api/csrf") return Promise.resolve({ ok: true, json: async () => ({ csrfToken: "synthetic-qa" }) });
      if (url.endsWith(`/api/self-capture/uploads/${TOKEN}/status`)) return Promise.resolve({ ok: true, json: async () => ({ ok: true,
        state: "held", recordingConsentAvailable: true, accepts: ["mov", "mp4"], holdReason: "recording_consent_required",
        detail: "Confirm recording permission before adding footage.", blockers: [], openQuestions: [] }) });
      if (url === `/api/site-task-brief/${TOKEN}`) return Promise.resolve({ ok: true, json: async () => ({ ready: true, scope: "owner",
        brief: { summary: "Stack cartons onto the pallet", captureMode: "self_capture", proposed: [], unresolved: [], confirmedAtIso: "2026-11-29T10:00:00Z" } }) });
      if (url === `/api/site-task-brief/${TOKEN}/status`) return Promise.resolve({ ok: true, json: async () => ({ ok: true, scope: "owner",
        captureReceived: false, answer: null, jobFacts: null,
        status: { decision: "record", headline: "A recording is the next step.", operatorAction: null, missingViews: [], nextUpdateIso: null },
        companyStatus: { descriptionOnly: true, taskFamily: "Palletizing", sharing, described: view } }) });
      return mockFetch()(input);
    });
  }

  it("leads with the status, then the quick questions and the Add a video card, and says no video is required", async () => {
    vi.stubGlobal("fetch", describedFetch({ posted: true, listed: true, askers: 2 }));
    render(<SelfCaptureUpload />);
    const page = await screen.findByTestId("described-job");
    expect(within(page).getByTestId("described-status")).toHaveTextContent("Live");
    expect(within(page).getByTestId("job-facts")).toBeInTheDocument();
    const card = within(page).getByTestId("add-video-card");
    expect(card).toHaveTextContent("2 companies asked to see it.");
    // Top to bottom: the status first, the card last of the three.
    expect(within(page).getByTestId("described-status").compareDocumentPosition(card) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(within(page).getByTestId("job-facts").compareDocumentPosition(card) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(document.body).not.toHaveTextContent(/video is required|required to post/i);
    expect(screen.queryByRole("region", { name: "Confirm recording permission" })).toBeNull();
    // "Add a video" opens today's filming step, with its own agreement (v8) beside its own button.
    fireEvent.click(within(card).getByRole("button", { name: "Add a video" }));
    const permission = await screen.findByRole("region", { name: "Confirm recording permission" });
    expectAgreementLine(permission, RECORDING_RIGHTS_STATEMENT_V8);
    expect(within(permission).getByRole("button", { name: "Agree and continue" })).toBeVisible();
    expect(window.location.search).toContain("step=video");
  });

  // Owner, 2026-11-30 (finding D-6): "Add a video" shows recording statement v8, word for word above "Agree and continue",
  // and the press records v8. With the switch off (a rollback) it shows and records v6.
  it("with the add-video statement switched off, shows v6 above its button and records v6", async () => {
    addVideoSwitch.on = false;
    const posts: Array<{ url: string; body: unknown }> = [];
    vi.stubGlobal("fetch", describedFetch({ posted: true, listed: true, askers: 0 }, posts));
    render(<SelfCaptureUpload />);
    const card = await screen.findByTestId("add-video-card");
    fireEvent.click(within(card).getByRole("button", { name: "Add a video" }));
    const permission = await screen.findByRole("region", { name: "Confirm recording permission" });
    expectAgreementLine(permission, RECORDING_RIGHTS_STATEMENT_V6);
    expect(permission).not.toHaveTextContent(RECORDING_RIGHTS_STATEMENT_V8);
    expect(permission).not.toHaveTextContent(/By continuing/);
    fireEvent.click(within(permission).getByRole("button", { name: "Agree and continue" }));
    await waitFor(() => expect(posts.filter(post => post.url.endsWith("/recording-consent"))).toHaveLength(1));
    expect(posts.find(post => post.url.endsWith("/recording-consent"))!.body).toEqual({ granted: true, statementVersion: "2026-11-23.v6" });
  });

  // Stress test 2026-11-29 (A-20): the page replaced the sentence's last punctuation with a full stop ("…?" read "….").
  it("shows the site's sentence with its punctuation as typed", async () => {
    const fetcher = describedFetch({ posted: true, listed: true, askers: 0 });
    vi.stubGlobal("fetch", vi.fn((input: RequestInfo | URL, init?: RequestInit) => String(input) === `/api/site-task-brief/${TOKEN}`
      ? Promise.resolve({ ok: true, json: async () => ({ ready: true, scope: "owner", brief: { summary: "Can a robot stack the cartons?!",
        captureMode: "self_capture", proposed: [], unresolved: [], confirmedAtIso: "2026-11-29T10:00:00Z" } }) })
      : fetcher(input, init)));
    render(<SelfCaptureUpload />);
    const page = await screen.findByTestId("described-job");
    expect(await within(page).findByText("“Can a robot stack the cartons?!”")).toBeVisible();
    expect(page).not.toHaveTextContent("cartons.");
  });

  // Owner, 2026-12-02 ("post and done"): an unproven guest's job is posted as it is saved; nothing sends it to its inbox.
  it("opens straight after posting on the quick questions alone, and ends in the posted state", async () => {
    window.history.replaceState(null, "", `/capture-upload/${TOKEN}?step=taps`);
    const posts: Array<{ url: string; body: unknown }> = [];
    vi.stubGlobal("fetch", describedFetch({ posted: true, listed: true, unproven: true, askers: 0, sentTo: "site@example.test" }, posts));
    render(<SelfCaptureUpload />);
    expect(await screen.findByRole("progressbar")).toBeVisible();
    expect(screen.queryByTestId("add-video-card")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Skip for now" }));
    expect(await screen.findByRole("heading", { name: "Your job is posted." })).toBeVisible();
    expect(screen.queryByText(/Open the link we emailed you|in front of companies/)).toBeNull();
    expect(screen.getByText("We email site@example.test when a company applies.")).toBeVisible();
    expect(screen.getByRole("button", { name: "Wrong address? Change it" })).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "See my job" }));
    expect(await screen.findByTestId("described-job")).toBeVisible();
    expect(window.location.search).not.toContain("step=");
  });

  // Stress test, 2026-11-29 (lane A): a job posted at once (a verified account) before any deployment company was approved
  // ended its taps on "Approved companies can see it.", and the status under it said no approved company can see jobs yet.
  it("ends the taps on the truth when no approved company can see jobs yet", async () => {
    window.history.replaceState(null, "", `/capture-upload/${TOKEN}?step=taps`);
    vi.stubGlobal("fetch", describedFetch({ posted: true, listed: true, askers: 0 }, [],
      { state: "visible", sharedAtIso: "2026-11-29T10:00:00Z", noCompanyCanSee: true }));
    render(<SelfCaptureUpload />);
    expect(await screen.findByRole("progressbar")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Skip for now" }));
    expect(await screen.findByRole("heading", { name: "Your job is posted." })).toBeVisible();
    // The owner-approved words of H-23 (this branch): the job goes to companies once one is approved.
    expect(screen.getByText("Your job goes to companies as soon as one is approved.")).toBeVisible();
    expect(screen.queryByText("Approved companies can see it. Offers that fit show on your page.")).toBeNull();
  });

  // Measured layout shift (2026-12-12): straight after posting, on a phone, "Your job" and "Checking your link…" sat in a
  // short screen with the footer under it, and the quick questions that replaced it pushed the footer away (0.041). A
  // held checking screen alone brought the footer back up under a first question shorter than the screen, a dead link or
  // a failed read. Now the checking screen holds a screen's height (`bare-site-loading`) and is its own element until the
  // job's first status read ends, and whatever replaces it keeps the hold (`bare-site-held`): the footer starts below
  // the screen and stays there. Every load of the page starts this way, however the link was opened.
  describe("straight after posting, while the link is checked", () => {
    const LINK = `/api/self-capture/uploads/${TOKEN}/status`;
    const STATUS = `/api/site-task-brief/${TOKEN}/status`;
    /** `describedFetch` for a link of the given scope, its link check and status read held until the test answers them. */
    function heldReads(scope: "owner" | "film" = "owner") {
      const answered = describedFetch({ posted: true, listed: true, unproven: true, askers: 0 });
      const waiting = new Map<string, Array<(response: unknown) => void>>();
      const read = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url === `/api/site-task-brief/${TOKEN}`) return Promise.resolve({ ok: true, json: async () => ({ ready: true, scope,
          brief: { summary: "Stack cartons onto the pallet", captureMode: "self_capture", proposed: [], unresolved: [], confirmedAtIso: "2026-11-29T10:00:00Z" } }) });
        if (url !== LINK && url !== STATUS) return answered(input, init);
        return new Promise(resolve => { waiting.set(url, [...(waiting.get(url) ?? []), resolve]); });
      });
      /** Answers every read of `url` still waiting: as `describedFetch` would, or with `response`. */
      const answer = async (url: string, response?: unknown) => {
        await waitFor(() => expect(waiting.has(url)).toBe(true));
        const pending = waiting.get(url)!;
        waiting.delete(url);
        await act(async () => { for (const resolve of pending) resolve(response ?? await answered(url)); });
      };
      return { read, answer };
    }
    /** The screen while the page checks: it holds a screen's height as a loading state does. */
    const loading = () => document.querySelector<HTMLElement>(".bare-screen.bare-site-loading");
    const failed = (status: number) => ({ ok: false, status, json: async () => ({ error: "Not available" }) });

    it("holds the checking screen as its own element through both checks, then draws the questions as a new one that keeps the hold", async () => {
      window.history.replaceState(null, "", `/capture-upload/${TOKEN}?step=taps`);
      const reads = heldReads();
      vi.stubGlobal("fetch", reads.read);
      render(<SelfCaptureUpload />);
      const place = (await screen.findByText("Checking your link…")).closest(".bare-screen")!;
      expect([...place.classList]).toEqual(["bare-screen", "jp-screen", "bare-site-loading"]);
      expect(within(place).getByRole("heading", { level: 1, name: "Your job" })).toBeVisible();
      // Held for its recording agreement, its status not read yet: the same screen says where the job stands.
      await reads.answer(LINK);
      const waiting = await screen.findByText("Checking where your job stands…");
      expect(screen.queryByText("Checking your link…")).toBeNull();
      expect(waiting.closest(".bare-screen")).toBe(place);
      expect([...place.classList]).toEqual(["bare-screen", "jp-screen", "bare-site-loading"]);
      await reads.answer(STATUS);
      const progress = await screen.findByRole("progressbar");
      // The questions are a new element, in the same narrow column, still a screen tall: the checking screen is gone rather
      // than grown, and the footer stays below the screen even where the first question is shorter than it.
      const questions = progress.closest(".bare-screen")!;
      expect([...questions.classList]).toEqual(["bare-screen", "bare-site-held"]);
      expect(questions).not.toBe(place);
      expect(place.isConnected).toBe(false);
      expect(loading()).toBeNull();
      // Their end keeps it too: the same screen, still held.
      fireEvent.click(screen.getByRole("button", { name: "Skip for now" }));
      const posted = await screen.findByRole("heading", { name: "Your job is posted." });
      expect(posted.closest(".bare-screen")).toBe(questions);
      expect([...questions.classList]).toEqual(["bare-screen", "bare-site-held"]);
    });

    it("draws the questions as a new held element in the checking screen's place when the status is read before the link check ends", async () => {
      window.history.replaceState(null, "", `/capture-upload/${TOKEN}?step=taps`);
      const reads = heldReads();
      vi.stubGlobal("fetch", reads.read);
      render(<SelfCaptureUpload />);
      const place = (await screen.findByText("Checking your link…")).closest(".bare-screen")!;
      expect([...place.classList]).toEqual(["bare-screen", "jp-screen", "bare-site-loading"]);
      await reads.answer(STATUS);
      const progress = await screen.findByRole("progressbar");
      const questions = progress.closest(".bare-screen")!;
      expect(questions).not.toBe(place);
      expect(place.isConnected).toBe(false);
      expect([...questions.classList]).toEqual(["bare-screen", "bare-site-held"]);
      await reads.answer(LINK);
      expect(screen.getByRole("progressbar").closest(".bare-screen")).toBe(questions);
      expect([...questions.classList]).toEqual(["bare-screen", "bare-site-held"]);
      expect(loading()).toBeNull();
    });

    it("keeps the hold, in a new element, when the link no longer works, and says so as before", async () => {
      window.history.replaceState(null, "", `/capture-upload/${TOKEN}?step=taps`);
      const reads = heldReads();
      vi.stubGlobal("fetch", reads.read);
      render(<SelfCaptureUpload />);
      const place = (await screen.findByText("Checking your link…")).closest(".bare-screen")!;
      expect([...place.classList]).toEqual(["bare-screen", "jp-screen", "bare-site-loading"]);
      await reads.answer(LINK, { ok: false, status: 404, json: async () => ({ error: "This job link is not valid or has expired." }) });
      const heading = await screen.findByRole("heading", { level: 1, name: "This link doesn't work anymore" });
      const page = heading.closest(".bare-screen")!;
      expect(page).not.toBe(place);
      expect([...page.classList]).toEqual(["bare-screen", "bare-site-held"]);
      expect(loading()).toBeNull();
      expect(screen.getByText("This job link is not valid or has expired.")).toBeVisible();
      expect(screen.getByRole("button", { name: "Email me a new link" })).toBeVisible();
    });

    it.each([503, 404])("keeps the hold, in a new element, when the first status read fails (%i), and draws the wait as before", async status => {
      window.history.replaceState(null, "", `/capture-upload/${TOKEN}?step=taps`);
      const reads = heldReads();
      vi.stubGlobal("fetch", reads.read);
      render(<SelfCaptureUpload />);
      await reads.answer(LINK);
      const place = (await screen.findByText("Checking where your job stands…")).closest(".bare-screen")!;
      expect([...place.classList]).toEqual(["bare-screen", "jp-screen", "bare-site-loading"]);
      await reads.answer(STATUS, failed(status));
      if (status === 503) expect(await screen.findByRole("alert")).toHaveTextContent(STATUS_READ_FAILED);
      else expect(await screen.findByText("Checking where your job stands…")).toBeVisible();
      const page = screen.getByRole("heading", { level: 1, name: "Your job" }).closest(".bare-screen")!;
      expect(page).not.toBe(place);
      expect([...page.classList]).toEqual(status === 404 ? ["bare-screen", "jp-screen", "bare-site-held"] : ["bare-screen", "bare-site-held"]);
      expect(loading()).toBeNull();
      expect(screen.queryByRole("progressbar")).toBeNull();
    });

    it.each([["the site's own link opened another way", "owner", ["bare-screen", "jp-screen", "bare-site-held"]],
      ["a colleague's filming link", "film", ["bare-screen", "bare-site-held"]]] as const)(
      "holds the checking screen of %s too, and the page that replaces it keeps the hold", async (_name, scope, classes) => {
        const reads = heldReads(scope);
        vi.stubGlobal("fetch", reads.read);
        render(<SelfCaptureUpload />);
        const place = (await screen.findByText("Checking your link…")).closest(".bare-screen")!;
        // The page is drawn as the owner's until the job's own read says whose link this is.
        await waitFor(() => expect([...place.classList]).toEqual(scope === "owner"
          ? ["bare-screen", "jp-screen", "bare-site-loading"] : ["bare-screen", "bare-site-loading"]));
        await reads.answer(LINK);
        await reads.answer(STATUS);
        expect(screen.queryByText("Checking your link…")).toBeNull();
        if (scope === "owner") await screen.findByTestId("described-job");
        const page = document.querySelector(".bare-screen")!;
        expect(page).not.toBe(place);
        expect(place.isConnected).toBe(false);
        expect([...page.classList]).toEqual(classes);
        expect(loading()).toBeNull();
      });
  });
});

/**
 * Stress test 2026-11-29 (lane J): a site outside the United States saves its job, and its link cannot take a video
 * (`CAPTURE_REGION_UNAPPROVED_DETAIL`). Its page said "You can add a video from your job page any time." right beside
 * "We can only take videos from sites in the United States for now, so this link can't take a video yet."
 */
describe("SelfCaptureUpload for a site outside the United States", () => {
  const OUTSIDE = "We can only take videos from sites in the United States for now, so this link can't take a video yet.";
  const NOT_LISTED = "Deployment companies can't see your job: for now we list only jobs from sites in the United States.";
  it("does not tell it that it can add a video any time", async () => {
    vi.stubGlobal("fetch", vi.fn().mockImplementation((input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith(`/api/self-capture/uploads/${TOKEN}/status`)) return Promise.resolve({ ok: true, json: async () => ({
        ok: true, state: "held", holdReason: "capture_region_unapproved", detail: OUTSIDE, blockers: [], openQuestions: [] }) });
      if (url.endsWith(`/api/site-task-brief/${TOKEN}/status`)) return Promise.resolve({ ok: true, json: async () => ({ ok: true,
        scope: "owner", status: { decision: "record", headline: "Your job is saved.",
          operatorAction: "You can add a video from your job page any time.", missingViews: [], nextUpdateIso: null } }) });
      if (url.endsWith(`/api/site-task-brief/${TOKEN}`)) return Promise.resolve({ ok: true, json: async () => ({ ok: true, ready: false, scope: "owner" }) });
      return mockFetch()(input);
    }));
    render(<SelfCaptureUpload />);
    expect(await screen.findByText(NOT_LISTED)).toBeInTheDocument();
    expect(await screen.findByText("Your job is saved.")).toBeInTheDocument();
    expect(screen.queryByText("You can add a video from your job page any time.")).not.toBeInTheDocument();
  });

  // J-10: its job is saved and never listed, yet the page named only the video. It now says once that deployment
  // companies can't see the job, and why, and nothing of a video.
  it("says once that deployment companies can't see the job, and why, and nothing of a video", async () => {
    vi.stubGlobal("fetch", vi.fn().mockImplementation((input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith(`/api/self-capture/uploads/${TOKEN}/status`)) return Promise.resolve({ ok: true, json: async () => ({
        ok: true, state: "held", holdReason: "capture_region_unapproved", detail: OUTSIDE, blockers: [], openQuestions: [] }) });
      if (url.endsWith(`/api/site-task-brief/${TOKEN}/status`)) return Promise.resolve({ ok: true, json: async () => ({ ok: true,
        scope: "owner", status: { decision: "record", headline: "Your job is saved.",
          operatorAction: "You can add a video from your job page any time.", missingViews: [], nextUpdateIso: null } }) });
      if (url.endsWith(`/api/site-task-brief/${TOKEN}`)) return Promise.resolve({ ok: true, json: async () => ({ ok: true, ready: false, scope: "owner" }) });
      return mockFetch()(input);
    }));
    render(<SelfCaptureUpload />);
    expect(await screen.findAllByText(NOT_LISTED)).toHaveLength(1);
    await screen.findByText("Your job is saved.");
    expect(document.body.textContent).not.toMatch(/video/i);
  });
});

// A measured load read the job's status three times in 80 ms (2026-12-12): filling in the saved video and the confirmed
// brief from the page's own first reads started the status reading again. The site's own press still does.
describe("SelfCaptureUpload reads the job's status once when it opens", () => {
  const STATUS_URL = `/api/site-task-brief/${TOKEN}/status`;
  function jobFetch(options: { captureReceived: boolean; confirmedAtIso: string | null }) {
    return vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url === "/api/csrf") return Promise.resolve({ ok: true, json: async () => ({ csrfToken: "synthetic-qa" }) });
      if (url.endsWith("/confirm") && init?.method === "POST") return Promise.resolve({ ok: true,
        json: async () => ({ disposition: "needs_conversation", stage: "description_received", nextAction: "Review the open questions", stillNeeded: [], beforeRecording: [] }) });
      if (url.endsWith(`/api/self-capture/uploads/${TOKEN}/status`)) return Promise.resolve({ ok: true, json: async () => ({
        ok: true, state: "open", accepts: ["mov", "mp4"], expiresAt: "2099-01-01T00:00:00Z",
        ...(options.captureReceived ? { captureReceived: true, uploadState: "processing_ready" } : {}) }) });
      if (url === STATUS_URL) return Promise.resolve({ ok: true, json: async () => ({ ok: true, scope: "owner",
        captureReceived: options.captureReceived, status: { decision: "footage_received", headline: "We have your recording.",
          operatorAction: null, missingViews: [], nextUpdateIso: null } }) });
      if (url === `/api/site-task-brief/${TOKEN}`) return Promise.resolve({ ok: true, json: async () => ({ ready: true, scope: "owner",
        brief: { summary: "Cartons onto a pallet", captureMode: "self_capture", proposed: [], unresolved: [], confirmedAtIso: options.confirmedAtIso } }) });
      return mockFetch()(input);
    });
  }
  const reads = (fetcher: ReturnType<typeof vi.fn>, url: string) => fetcher.mock.calls.filter(([input]) => String(input) === url).length;
  /** Lets every answered read land and any read it would start begin. */
  const settle = () => act(() => new Promise(resolve => setTimeout(resolve, 50)));

  it("reads the status once for a job whose brief is confirmed and whose video was received", async () => {
    const fetcher = jobFetch({ captureReceived: true, confirmedAtIso: "2026-10-01T00:00:00Z" });
    vi.stubGlobal("fetch", fetcher);
    render(<SelfCaptureUpload />);
    await waitFor(() => expect(reads(fetcher, `/api/self-capture/uploads/${TOKEN}/status`)).toBe(1));
    await waitFor(() => expect(reads(fetcher, `/api/site-task-brief/${TOKEN}`)).toBe(1));
    await settle();
    await settle();
    expect(reads(fetcher, STATUS_URL)).toBe(1);
  });

  it("reads the status again when the site's upload finishes on the page", async () => {
    const fetcher = jobFetch({ captureReceived: false, confirmedAtIso: "2026-10-01T00:00:00Z" });
    vi.stubGlobal("fetch", fetcher);
    let complete!: (result: { status: "done" }) => void;
    videoUpload.send.mockImplementation(() => new Promise(resolve => { complete = resolve; }));
    render(<SelfCaptureUpload />);
    await screen.findByRole("button", { name: "Upload a video file" });
    await settle();
    expect(reads(fetcher, STATUS_URL)).toBe(1);
    fireEvent.change(document.querySelector('input[type="file"]')!, { target: { files: [new File(["video"], "job.mov")] } });
    await waitFor(() => expect(reads(fetcher, STATUS_URL)).toBe(2));
    await act(async () => { complete({ status: "done" }); });
    await waitFor(() => expect(reads(fetcher, STATUS_URL)).toBe(3));
  });

  it("reads the status again when the site confirms its brief on the page", async () => {
    const fetcher = jobFetch({ captureReceived: true, confirmedAtIso: null });
    vi.stubGlobal("fetch", fetcher);
    render(<SelfCaptureUpload />);
    await screen.findByLabelText("Your job description");
    await settle();
    expect(reads(fetcher, STATUS_URL)).toBe(1);
    fireEvent.click(screen.getByText(CONFIRM_STEP));
    fireEvent.click(screen.getByRole("button", { name: "This is right — confirm it" }));
    await waitFor(() => expect(reads(fetcher, STATUS_URL)).toBe(2));
  });
});
