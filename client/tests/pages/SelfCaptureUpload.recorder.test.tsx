// @vitest-environment jsdom
/**
 * The page around the in-page recorder, which is stood in for. TEST DATA ONLY.
 * - What the server said of a film recorded in the page stays on the page (finding F7-7): a saved film that is held shows
 *   the server's reason, as a held file upload does, never "Nothing is needed from you now".
 * - A job posted from its description has its own page, but a status that arrives late never takes the camera away from
 *   someone filming (finding F7-4), and the filming page is not shown first while that status is on its way.
 */
import { useState } from "react";
import { afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import SelfCaptureUpload from "@/pages/SelfCaptureUpload";
import { loadJobPageLaterSections } from "@/components/site/jobPageLaterSections";

vi.mock("wouter", () => ({ useRoute: () => [true, { token: "tok-rec" }], useLocation: () => ["/capture-upload/test", vi.fn()] }));
vi.mock("@/components/site/CaptureRecorder", () => ({ CaptureRecorder: (props: { onCameraOpen?: () => void;
  onSaved?: (result: unknown) => void }) => {
  const [open, setOpen] = useState(false);
  return open ? <button type="button" onClick={() => props.onSaved?.({ status: "held", message: "Held until permission is confirmed." })}>Finish</button>
    : <button type="button" onClick={() => { setOpen(true); props.onCameraOpen?.(); }}>Open the camera</button>;
} }));

const PHONE_UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148";
beforeAll(() => loadJobPageLaterSections());
beforeEach(() => { Object.defineProperty(window.navigator, "userAgent", { value: PHONE_UA, configurable: true }); });
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); window.history.replaceState(null, "", "/"); });

const SHARING = { state: "visible", sharedAtIso: "2026-12-02T10:00:00.000Z" };
/** A job posted from its description, with no video yet. */
const describedStatus = { ok: true, scope: "owner", captureReceived: false, uploadState: "not_received", processingHold: null,
  status: { decision: "record", headline: "Add a video.", operatorAction: null, outcome: null, missingViews: [], nextUpdateIso: null }, companyStatus: { sharing: SHARING, descriptionOnly: true,
  taskFamily: "Palletizing", companies: { interested: false, entries: [] },
  described: { posted: true, listed: true, askers: 0, videoReceived: false } } };

/** The link and the brief answer at once; `statusRead` answers the job's status as each test says. */
function stub(statusRead: () => Promise<unknown>) {
  vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url === "/api/site-task-brief/tok-rec/status") return statusRead();
    return { ok: true, json: async () => url.endsWith("/api/self-capture/uploads/tok-rec/status")
      ? { ok: true, state: "ready", captureReceived: false, uploadState: "not_received", accepts: ["mov", "mp4"], expiresAt: "2027-01-01T00:00:00.000Z" }
      : url === "/api/site-task-brief/tok-rec" ? { ready: true, scope: "owner", brief: { summary: "Stack cartons onto the pallet",
        captureMode: "self_capture", proposed: [], unresolved: [], confirmedAtIso: "2026-12-03T10:00:00Z" } }
      : { ok: true, ready: false } };
  }));
}

it("shows the reason a recorded film is held", async () => {
  stub(async () => ({ ok: true, json: async () => ({ ok: true, scope: "owner", captureReceived: false }) }));
  render(<SelfCaptureUpload />);
  fireEvent.click(await screen.findByRole("button", { name: "Open the camera" }, { timeout: 10_000 }));
  fireEvent.click(await screen.findByRole("button", { name: "Finish" }));
  expect(await screen.findByText("Held until permission is confirmed.")).toBeVisible();
});

it("offers no filming step while the job's first status read is on its way, then the job's own page", async () => {
  let answer!: () => void;
  stub(() => new Promise(resolve => { answer = () => resolve({ ok: true, json: async () => describedStatus }); }));
  render(<SelfCaptureUpload />);
  await screen.findByText("Checking where your job stands…", {}, { timeout: 10_000 });
  expect(screen.queryByRole("button", { name: "Open the camera" })).toBeNull();
  await act(async () => answer());
  expect(await screen.findByTestId("described-job", {}, { timeout: 8000 })).toBeVisible();
});

it("keeps the camera when the status arrives after filming started", async () => {
  let reads = 0;
  stub(async () => {
    reads += 1;
    return reads === 1 ? { ok: false, status: 503, json: async () => ({}) } : { ok: true, json: async () => describedStatus };
  });
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  render(<SelfCaptureUpload />);
  await act(async () => { await vi.advanceTimersByTimeAsync(100); });
  fireEvent.click(screen.getByRole("button", { name: "Open the camera" }));
  await act(async () => { await vi.advanceTimersByTimeAsync(60_000); });
  expect(reads).toBeGreaterThan(1);
  expect(screen.queryByTestId("described-job")).toBeNull();
  expect(screen.getByRole("button", { name: "Finish" })).toBeVisible();
  expect(window.location.search).toBe("?step=video");
});

// Finding F7-5: an older "Send a new video" link whose job has since taken another video.
it("says a newer video replaced an old link, and offers to send a new one right there", async () => {
  const sentence = "A newer video already replaced this one. Open your job and choose Send a new video.";
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    if (url === "/api/self-capture/uploads/tok-rec/status") return { ok: false, status: 409,
      json: async () => ({ code: "capture_update_superseded", error: sentence }) };
    if (url === "/api/csrf") return { ok: true, json: async () => ({ csrfToken: "t" }) };
    if (url.endsWith("/supplement") && init?.method === "POST") return { ok: true,
      json: async () => ({ ok: true, url: "/capture-upload/tok-new" }) };
    return { ok: true, json: async () => url === "/api/site-task-brief/tok-rec"
      ? { ready: true, scope: "owner", brief: { summary: "Stack cartons", captureMode: "self_capture", proposed: [], unresolved: [],
        confirmedAtIso: "2026-12-03T10:00:00Z" } } : { ok: true, ready: false } };
  });
  vi.stubGlobal("fetch", fetchMock);
  render(<SelfCaptureUpload />);
  expect(await screen.findByText(sentence, {}, { timeout: 10_000 })).toBeVisible();
  expect(screen.queryByRole("button", { name: "Email me a new link" })).toBeNull();
  // The way to withdraw the recording stays on every link the owner holds.
  expect(await screen.findByText("Stop using my video")).toBeVisible();
  fireEvent.click(await screen.findByRole("button", { name: "Send a new video" }));
  await vi.waitFor(() => expect(fetchMock.mock.calls.map(call => String(call[0]))).toContain("/api/self-capture/uploads/tok-rec/supplement"));
});
