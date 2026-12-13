/**
 * "Send a new video" opens a link of its own that takes the new video (`/supplement`, mode "replacement"). On a job posted
 * from its description, that link's page drew its upload step, then, once the job's status was read, the job's own page
 * in its place: no file input, no way to send the video it was opened for (stress test 2026-12-03, found on WebKit as
 * an iPhone, then on Chromium at a person's pace). The status the link reads is the job's, which is a described job
 * with a video; the link itself has no new video yet.
 *
 * TEST DATA ONLY: the job and its answer are made up.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import SelfCaptureUpload from "@/pages/SelfCaptureUpload";
import { loadJobPageLaterSections } from "@/components/site/jobPageLaterSections";
import { readyAnswer, serverOutlookFor } from "../fixtures/siteAnswer";
import { projectSimulationProof } from "@/lib/simulationProof";

const TOKEN = "tok-video-update";
vi.mock("wouter", () => ({ useRoute: () => [true, { token: "tok-video-update" }], useLocation: () => ["/capture-upload/test", vi.fn()] }));

const SHARED = { state: "visible", sharedAtIso: "2026-12-02T10:00:00.000Z" };
const DESKTOP_UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/126.0 Safari/537.36";
beforeEach(() => { Object.defineProperty(window.navigator, "userAgent", { value: DESKTOP_UA, configurable: true }); });
afterEach(() => { vi.unstubAllGlobals(); window.history.replaceState(null, "", "/"); });

// The later sections' code first: these tests check what the page shows, not when its code downloads, which has its own test.
beforeAll(() => loadJobPageLaterSections());

const UPDATE_HINT = "Film or upload a complete new video. This updates the same job and keeps your original video.";

/**
 * The new-video link of a job posted from its description that has its first video, as the server answered it in the
 * stress run: the link's own status (a video update, nothing received on it), and the job's status (its first video
 * received and read, its described view saying so).
 */
function videoUpdateFetch() {
  const answer = { ...readyAnswer, sharing: SHARED, companies: { interested: false, entries: [] } };
  return vi.fn((input: RequestInfo | URL) => {
    const url = String(input);
    if (url.endsWith(`/api/self-capture/uploads/${TOKEN}/status`)) return Promise.resolve({ ok: true, json: async () => ({
      ok: true, isVideoUpdate: true, expiresAt: "2026-12-11T00:07:52.000Z", accepts: ["mov", "mp4"], captureReceived: false,
      uploadState: "not_received" }) });
    if (url === `/api/site-task-brief/${TOKEN}`) return Promise.resolve({ ok: true, json: async () => ({ ready: true, scope: "owner", brief: {
      summary: "Pick up the sealed carton from the end of the conveyor and place it on the cart.", captureMode: "self_capture",
      proposed: [], unresolved: [], confirmedAtIso: "2026-12-03T10:00:00Z" } }) });
    if (url === `/api/site-task-brief/${TOKEN}/status`) return Promise.resolve({ ok: true, json: async () => ({
      ok: true, scope: "owner", captureReceived: true, uploadState: "processing_ready", processingHold: null, answer,
      outlook: serverOutlookFor(answer as never, projectSimulationProof({ evaluation: [], pick: null })),
      status: { decision: "assessing", headline: "We are reading your recording.", operatorAction: null, outcome: null, missingViews: [], nextUpdateIso: null },
      companyStatus: { sharing: SHARED, descriptionOnly: false, taskFamily: "Palletizing", companies: answer.companies,
        described: { posted: true, listed: false, askers: 0, videoReceived: true },
        companiesRead: { sentence: { text: "Pick up the sealed carton from the end of the conveyor and place it on the cart." } } } }) });
    return Promise.resolve({ ok: true, json: async () => ({ ok: true, ready: false }) });
  });
}

describe("the new-video link of a job posted from its description", () => {
  it("keeps its upload step once the job's status is read: the file input and what the new video does, not the job's page", async () => {
    const fetchMock = videoUpdateFetch();
    vi.stubGlobal("fetch", fetchMock);
    const { container } = render(<SelfCaptureUpload />);
    await screen.findByText(UPDATE_HINT);
    // The job's status read has landed: where the job stands with companies is drawn from it.
    await waitFor(() => expect(fetchMock.mock.calls.map(call => String(call[0]))).toContain(`/api/site-task-brief/${TOKEN}/status`));
    await screen.findByRole("region", { name: "Applicants" });
    expect(screen.queryByTestId("described-job")).toBeNull();
    expect(screen.getByText(UPDATE_HINT)).toBeInTheDocument();
    expect(container.querySelectorAll('input[type="file"]')).toHaveLength(1);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Film or upload the job");
  });
});
