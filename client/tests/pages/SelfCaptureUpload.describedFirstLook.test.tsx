/**
 * The first look on the page of a job posted from its description, with no video (launch walk F4, 2026-12-02: the page
 * showed no first look and said nothing about one, though "until responses exist the site sees the first look").
 *
 * - Before the job gives a number to check, the "First look" section says where it stands, in the public pages' own
 *   words (`FIRST_LOOK_WHEN_READY`), and names no robot.
 * - Once the site answers the weight question, the server's answer (`composeSiteAnswer`: the site's own number against
 *   published specifications and a cited track record, no model and no video) is shown as on a job with a video: one
 *   sentence, the rest behind "Why", closed. Nothing on it speaks of a video the job does not have.
 * - A job with a video keeps its own first look, unchanged.
 *
 * TEST DATA ONLY: the robot, its maker and its figures are made up; no source here is a real claim.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import SelfCaptureUpload from "@/pages/SelfCaptureUpload";
import { loadJobPageLaterSections } from "@/components/site/jobPageLaterSections";
import { FIRST_LOOK_WHEN_READY } from "@/lib/publicCopy";
import { FIRST_LOOK_SOURCE, LIMITS_JOB_PAGE, SITE_ANSWER_NOTE, SITE_ANSWER_SCHEMA, UNKNOWN_JOB_KIND, type SiteAnswer } from "@/lib/siteAnswer";
import { KIND_UNKNOWN_LINE } from "@/components/site/SiteAnswer";
import { readyAnswer, serverOutlookFor } from "../fixtures/siteAnswer";
import { projectSimulationProof } from "@/lib/simulationProof";

const TOKEN = "tok-described-first-look";
vi.mock("wouter", () => ({ useRoute: () => [true, { token: "tok-described-first-look" }], useLocation: () => ["/capture-upload/test", vi.fn()] }));

const SHARED = { state: "visible", sharedAtIso: "2026-12-02T10:00:00.000Z" };
const DESKTOP_UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/126.0 Safari/537.36";
beforeEach(() => { Object.defineProperty(window.navigator, "userAgent", { value: DESKTOP_UA, configurable: true }); });
afterEach(() => { vi.unstubAllGlobals(); window.history.replaceState(null, "", "/"); });

// The later sections' code first: these tests check what the page shows, not when its code downloads, which has its own test.
beforeAll(() => loadJobPageLaterSections());

/**
 * The server's answer for a described job whose site said the heaviest item weighs 5 to 15 kg, in the shape
 * `composeSiteAnswer` gives it with no video: the weight checked against each robot's published payload, the distance
 * unknown, so no robot clearly fits and the closest is named; the kind of job not read from any video.
 */
const describedAnswer: SiteAnswer = {
  schemaVersion: SITE_ANSWER_SCHEMA,
  state: "ready",
  headline: "No robot clearly fits. The closest is Example Robots Test Arm 18.",
  job: { sentence: "Stack sealed cartons onto the pallet", drafted: false, family: null, familyLabel: null },
  facts: [{ label: "Object weight", display: "5 to 15 kg", basis: "site_stated" }],
  pick: {
    modelId: "example_test_arm_18", name: "Test Arm 18", manufacturer: "Example Robots", formLabel: "One arm on a fixed stand",
    verdict: "possible", sceneChecked: false,
    checks: [
      { key: "reach", outcome: "unknown", estimated: false, basis: null, measure: "distance", need: null, has: "1.3 m",
        text: "Reach: we don't know yet how far apart your two spots are. This arm reaches 1.3 m." },
      { key: "payload", outcome: "pass", estimated: false, basis: "site_stated", need: "about 5–15.9 kg", has: "18 kg",
        text: "Payload: your object weighs 5 to 15 kg (you told us), plus about 0.9 kg for a standard gripper, so it must carry about 5–15.9 kg. This arm is rated for 18 kg." },
    ],
    specs: [{ label: "Reach", display: "1.3 m", sourceUrl: "https://specs.example.test/test-arm-18#reach" },
      { label: "Rated payload", display: "18 kg", sourceUrl: "https://specs.example.test/test-arm-18#payload" }],
    evidence: [],
  },
  runnerUp: null, alsoFit: [], ruledOut: [], ruledOutMore: 0, formNote: null, sceneNote: null, approach: null,
  unknowns: [UNKNOWN_JOB_KIND, "Whether there is floor space for the robot between the two spots.", "How far apart the two spots are."],
  confidence: { level: "low", reasons: ["Some of its checks could not be settled on the numbers we have.",
    "We found no documented use of this robot on this kind of job."], raiseIt: ["Tell us how far apart the two spots are."] },
  nextStep: { kind: "introduction", text: "Deployment companies we approve can answer about this job." },
  reason: null, note: SITE_ANSWER_NOTE, checked: { models: 33, makers: 21, specsRetrievedOn: "2026-11-02" },
  introductionRequestedAtIso: null, jobCardListed: true, sharing: SHARED as SiteAnswer["sharing"], basisDigest: `sha256:${"d".repeat(64)}`,
};

/** A described job (no video) as its owner link reads it, with the server's answer as given. */
function describedFetch(answer: SiteAnswer | null) {
  return vi.fn((input: RequestInfo | URL) => {
    const url = String(input);
    if (url.endsWith(`/api/self-capture/uploads/${TOKEN}/status`)) return Promise.resolve({ ok: true, json: async () => ({ ok: true,
      state: "held", recordingConsentAvailable: true, accepts: ["mov", "mp4"], holdReason: "recording_consent_required",
      detail: "Confirm recording permission before adding footage.", blockers: [], openQuestions: [] }) });
    if (url === `/api/site-task-brief/${TOKEN}`) return Promise.resolve({ ok: true, json: async () => ({ ready: true, scope: "owner",
      brief: { summary: "Stack sealed cartons onto the pallet", captureMode: "self_capture", proposed: [], unresolved: [], confirmedAtIso: "2026-12-02T10:00:00Z" } }) });
    if (url === `/api/site-task-brief/${TOKEN}/status`) return Promise.resolve({ ok: true, json: async () => ({ ok: true, scope: "owner",
      captureReceived: false, answer, jobFacts: null,
      status: { decision: "record", headline: "A recording is the next step.", operatorAction: null, missingViews: [], nextUpdateIso: null },
      companyStatus: { descriptionOnly: true, taskFamily: "Palletizing", sharing: SHARED, described: { posted: true, listed: true, askers: 0 },
        companiesRead: { sentence: { text: "Stack sealed cartons onto the pallet" } }, companies: { interested: false, entries: [] } } }) });
    return Promise.resolve({ ok: true, json: async () => ({ ok: true, ready: false }) });
  });
}

/** A job with a video and its first look, as its owner link reads it. */
function videoFetch() {
  const answer = { ...readyAnswer, sharing: SHARED, companies: { interested: false, entries: [] } };
  return vi.fn((input: RequestInfo | URL) => {
    const url = String(input);
    if (url.endsWith(`/api/self-capture/uploads/${TOKEN}/status`)) return Promise.resolve({ ok: true, json: async () => ({
      ok: true, state: "open", accepts: ["mov", "mp4"], captureReceived: true, uploadState: "processing_ready" }) });
    if (url === `/api/site-task-brief/${TOKEN}/status`) return Promise.resolve({ ok: true, json: async () => ({
      scope: "owner", captureReceived: true, answer, outlook: serverOutlookFor(answer as never, projectSimulationProof({ evaluation: [], pick: null })),
      status: { decision: "footage_received", headline: "We have your recording.", operatorAction: null, outcome: null, missingViews: [], nextUpdateIso: null },
      companyStatus: { sharing: SHARED, descriptionOnly: false, companies: answer.companies } }) });
    if (url === `/api/site-task-brief/${TOKEN}`) return Promise.resolve({ ok: true, json: async () => ({ ready: true, scope: "owner", brief: {
      summary: "Move cartons from the end of the conveyor onto the pallet.", captureMode: "self_capture", proposed: [], unresolved: [], confirmedAtIso: null } }) });
    return Promise.resolve({ ok: true, json: async () => ({ ok: true, ready: false }) });
  });
}

const folded = (element: HTMLElement) => {
  expect(element).not.toBeVisible();
  expect(element.closest("details.site-first-look-why")).not.toHaveAttribute("open");
};

describe("the first look on a job posted from its description, with no video", () => {
  it("says plainly where it stands before the job gives a number to check, between Applicants and Add a video", async () => {
    vi.stubGlobal("fetch", describedFetch(null));
    render(<SelfCaptureUpload />);
    const page = await screen.findByTestId("described-job");
    const firstLook = await within(page).findByRole("region", { name: "First look" });
    expect(within(firstLook).getByText(FIRST_LOOK_WHEN_READY)).toBeVisible();
    // No robot, no "Why", no promise beyond the sentence the public pages already say.
    expect(firstLook.textContent).toBe(`First look${FIRST_LOOK_WHEN_READY}`);
    expect(within(firstLook).queryByText("Why", { selector: "summary" })).toBeNull();
    // Where it sits: after where the job stands with companies, before the card that adds a video.
    const applicants = within(page).getByRole("region", { name: "Applicants" });
    const addVideo = within(page).getByTestId("add-video-card");
    expect(applicants.compareDocumentPosition(firstLook) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(firstLook.compareDocumentPosition(addVideo) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("shows the server's first look from the site's own answer: one sentence, the rest behind Why, nothing about a video", async () => {
    vi.stubGlobal("fetch", describedFetch(describedAnswer));
    render(<SelfCaptureUpload />);
    const page = await screen.findByTestId("described-job");
    const firstLook = await within(page).findByRole("region", { name: "First look" });
    expect(within(firstLook).getByText("On paper, the closest robot: Example Robots Test Arm 18. No robot clearly fits.")).toBeVisible();
    expect(within(firstLook).queryByText(FIRST_LOOK_WHEN_READY)).toBeNull();
    // What it rests on is folded under "Why", closed until the site opens it.
    folded(within(firstLook).getByText(FIRST_LOOK_SOURCE));
    folded(within(firstLook).getByText(KIND_UNKNOWN_LINE));
    fireEvent.click(within(firstLook).getByText("Why", { selector: "summary" }));
    expect(within(firstLook).getByText(FIRST_LOOK_SOURCE)).toBeVisible();
    // An unsettled check is a question, never a tick; the weight the site gave is the one settled.
    expect(within(within(firstLook).getByRole("list", { name: "What was checked" })).getAllByRole("listitem").map(item => item.textContent))
      .toEqual(["?Can't tell yet if it reaches far enough", "✓Strong enough"]);
    expect(firstLook).toHaveTextContent("How sure are we? Not sure yet");
    expect(within(firstLook).getByText("Some of its checks could not be settled on the numbers we have.")).toBeVisible();
    // Only what is true of a job with no video: the server's "from your video" line is said in its plain words.
    expect(within(firstLook).getByText(KIND_UNKNOWN_LINE)).toBeVisible();
    expect(firstLook.textContent).not.toMatch(/video|simulation|pilot/i);
    expect(within(firstLook).getByText(LIMITS_JOB_PAGE)).toBeVisible();
    // The same page has one first look.
    expect(within(page).getAllByRole("region", { name: "First look" })).toHaveLength(1);
  });

  it("says a video reading's wait as the same plain line: a described job has no video to read", async () => {
    vi.stubGlobal("fetch", describedFetch({ ...describedAnswer, state: "reading", headline: "We are reading your video. Your first look will appear here.",
      pick: null }));
    render(<SelfCaptureUpload />);
    const firstLook = await within(await screen.findByTestId("described-job")).findByRole("region", { name: "First look" });
    expect(within(firstLook).getByText(FIRST_LOOK_WHEN_READY)).toBeVisible();
    expect(firstLook.textContent).not.toMatch(/video/i);
  });

  it("leaves a job with a video as it was: its own first look, and no waiting line", async () => {
    vi.stubGlobal("fetch", videoFetch());
    render(<SelfCaptureUpload />);
    const firstLook = await screen.findByRole("region", { name: "First look" });
    expect(within(firstLook).getByText("On paper, the robot most likely to fit: Universal Robots UR10e.")).toBeVisible();
    expect(screen.queryByTestId("described-job")).toBeNull();
    expect(screen.queryByText(FIRST_LOOK_WHEN_READY)).toBeNull();
    expect(screen.getAllByRole("region", { name: "First look" })).toHaveLength(1);
  });
});

// The usual order: the first look comes first, then the video, filmed in the page's own recorder.
describe("a video filmed in the page's recorder", () => {
  it("is said to have arrived, with the focus on that line, as a chosen file is", async () => {
    Object.defineProperty(window.navigator, "userAgent", { configurable: true,
      value: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1" });
    const track = { getSettings: () => ({}), stop: vi.fn() };
    Object.defineProperty(window.navigator, "mediaDevices", { configurable: true,
      value: { getUserMedia: async () => ({ getVideoTracks: () => [track], getTracks: () => [track] }) } });
    Object.defineProperty(HTMLMediaElement.prototype, "play", { configurable: true, value: () => Promise.resolve() });
    // happy-dom refuses a stand-in stream; a browser takes the real one.
    Object.defineProperty(HTMLMediaElement.prototype, "srcObject", { configurable: true, writable: true, value: null });
    vi.stubGlobal("MediaRecorder", class {
      static isTypeSupported() { return true; }
      state = "inactive";
      ondataavailable: ((event: { data: Blob }) => void) | null = null;
      onstop: (() => void) | null = null;
      start() { this.state = "recording"; }
      stop() { this.ondataavailable?.({ data: new Blob(["frames"]) }); this.state = "inactive"; this.onstop?.(); }
    });
    const job = videoFetch();
    const json = (body: unknown) => Promise.resolve({ ok: true, status: 200, json: async () => body });
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url === "/api/csrf") return json({ csrfToken: "test" });
      if (url.includes("/parts/")) return json({ message: "Your video is saved. You can close this page." });
      if (url.endsWith(`/api/self-capture/uploads/${TOKEN}/status`)) return json({ ok: true, state: "open", accepts: ["mov", "mp4"] });
      const response = await job(input);
      if (url !== `/api/site-task-brief/${TOKEN}/status`) return response;
      return json({ ...(await response.json() as object), captureReceived: false });
    }));
    render(<SelfCaptureUpload />);
    fireEvent.click(await screen.findByRole("button", { name: "Open the camera" }));
    fireEvent.click(await screen.findByRole("button", { name: "Start recording" }));
    fireEvent.click(await screen.findByRole("button", { name: "Finish" }));

    const line = await screen.findByText("Video received.");
    await waitFor(() => expect(document.activeElement).toBe(line.closest(".job-video-received")));
  });
});
