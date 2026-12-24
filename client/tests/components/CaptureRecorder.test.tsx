// @vitest-environment jsdom
/**
 * The recorded video's dimensions come from the camera track at record start.
 *
 * By the time the recording is completed the stream has been stopped, and on
 * iOS the preview element then reports 0x0. Sending that had the server refuse
 * every in-browser recording with "could not read this video's dimensions".
 */
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { CaptureRecorder } from "@/components/site/CaptureRecorder";
import { FILM_AROUND_THE_JOB } from "@/lib/footageNotice";

const csrf = vi.hoisted(() => ({ fail: false }));
vi.mock("@/lib/csrf", () => ({ withCsrfHeader: async (headers: Record<string, string>) => {
  if (csrf.fail) throw new TypeError("Failed to fetch");
  return headers;
} }));

const fetchMock = vi.fn();
let recorders: FakeRecorder[] = [];
let trackSettings: MediaTrackSettings = {};
let tracks: FakeTrack[] = [];
type FakeTrack = { getSettings: () => MediaTrackSettings; stop: ReturnType<typeof vi.fn>; onended: (() => void) | null };
const camera = () => {
  const track: FakeTrack = { getSettings: () => trackSettings, stop: vi.fn(), onended: null };
  tracks.push(track);
  return { getVideoTracks: () => [track], getTracks: () => [track] };
};

class FakeRecorder {
  static isTypeSupported() { return true; }
  state = "inactive";
  ondataavailable: ((event: { data: Blob }) => void) | null = null;
  onstop: (() => void) | null = null;
  constructor() { recorders.push(this); }
  chunk(text: string) { this.ondataavailable?.({ data: new Blob([text]) }); }
  start() { this.state = "recording"; }
  stop() {
    this.ondataavailable?.({ data: new Blob(["frames"]) });
    this.state = "inactive";
    this.onstop?.();
  }
}

beforeEach(() => {
  trackSettings = { width: 1920, height: 1080, frameRate: 30 };
  fetchMock.mockReset();
  recorders = [];
  csrf.fail = false;
  fetchMock.mockImplementation(async (url: string) => {
    if (String(url).includes("/parts/complete")) return { ok: true, json: async () => ({ message: "Saved." }) };
    return { ok: true, json: async () => ({}) };
  });
  vi.stubGlobal("fetch", fetchMock);
  vi.stubGlobal("MediaRecorder", FakeRecorder);
  tracks = [];
  Object.defineProperty(window.navigator, "mediaDevices", {
    configurable: true,
    value: { getUserMedia: async () => camera() },
  });
  Object.defineProperty(HTMLMediaElement.prototype, "play", { configurable: true, value: () => Promise.resolve() });
});

afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

const flush = async (ms = 0) => { await act(async () => { await vi.advanceTimersByTimeAsync(ms); }); };
const press = async (name: string) => { fireEvent.click(screen.getByRole("button", { name })); await flush(); };
const chunk = async (text: string, ms = 0) => { await act(async () => { recorders.at(-1)!.chunk(text); }); await flush(ms); };
async function startRecording(onSaved?: () => void, onReplaced?: (message: string) => void) {
  vi.useFakeTimers();
  const view = render(<CaptureRecorder token="tok" checklist={[]} onSaved={onSaved} onReplaced={onReplaced} />);
  await flush();
  await press("Open the camera");
  await press("Start recording");
  return view;
}
const reply = (status: number, body: object = {}, headers: Record<string, string> = {}) =>
  ({ ok: status < 300, status, headers: new Headers(headers), json: async () => body });
const offline = async (url: string): Promise<never> => { throw new TypeError(`offline ${url}`); };
const sent = (method: string) => fetchMock.mock.calls.filter((call) => (call[1]?.method ?? "GET") === method);
const completions = () => sent("POST").map((call) => JSON.parse(call[1].body));

it("reports the camera track's dimensions even though the stopped preview reports none", async () => {
  render(<CaptureRecorder token="tok" checklist={[{ id: "a", label: "The conveyor" }]} />);
  fireEvent.click(await screen.findByRole("button", { name: "Open the camera" }));
  fireEvent.click(await screen.findByRole("button", { name: "Start recording" }));
  await screen.findByText(/Show: The conveyor/);
  fireEvent.click(screen.getByRole("button", { name: "Finish" }));
  await screen.findByText("Saved.", { selector: "h2" });

  const complete = fetchMock.mock.calls.find((call) => String(call[0]).includes("/parts/complete"))!;
  const { metadata } = JSON.parse(complete[1].body);
  expect(document.querySelector("video")!.videoWidth).toBe(0);
  expect(metadata).toMatchObject({ widthPx: 1920, heightPx: 1080, fps: 30 });
  expect(screen.queryByRole("alert")).toBeNull();
});

it("leaves out what the camera does not report instead of defaulting it", async () => {
  trackSettings = {};
  render(<CaptureRecorder token="tok" checklist={[{ id: "a", label: "The conveyor" }]} />);
  fireEvent.click(await screen.findByRole("button", { name: "Open the camera" }));
  fireEvent.click(await screen.findByRole("button", { name: "Start recording" }));
  await screen.findByText(/Show: The conveyor/);
  fireEvent.click(screen.getByRole("button", { name: "Finish" }));
  await screen.findByText("Saved.", { selector: "h2" });

  const complete = fetchMock.mock.calls.find((call) => String(call[0]).includes("/parts/complete"))!;
  const { metadata } = JSON.parse(complete[1].body);
  expect(metadata).not.toHaveProperty("fps");
  expect(metadata).not.toHaveProperty("widthPx");
  expect(metadata.recordedAtEpochMs).toBeLessThanOrEqual(Date.now());
});

it("says how to film the job before recording starts: slowly, in a half circle around where the job happens", async () => {
  render(<CaptureRecorder token="tok" checklist={[]} />);
  fireEvent.click(await screen.findByRole("button", { name: "Open the camera" }));
  await screen.findByRole("button", { name: "Start recording" });
  expect(FILM_AROUND_THE_JOB).toBe("Walk slowly in a half circle around where the job happens, keeping it in view.");
  expect(screen.getByText(/^Walk slowly in a half circle around where the job happens, keeping it in view\. Film the work, not the worker\./))
    .toBeVisible();
});


const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const recordingOf = (url: unknown) => new URL(String(url), "http://x").searchParams.get("recording");

it("names each recording, so a second take never meets the first one's pieces", async () => {
  const first = await startRecording();
  await chunk("take one");
  first.unmount();
  await startRecording();
  await chunk("take two");
  await press("Finish");

  const [one, two] = sent("PUT").map((call) => recordingOf(call[0]));
  expect(one).toMatch(UUID);
  expect(two).toMatch(UUID);
  expect(two).not.toBe(one);
  expect(String(sent("PUT")[1]![0])).toContain("/parts/0?extension=mp4&recording=");
  expect(completions()).toHaveLength(1);
  expect(completions()[0]).toMatchObject({ recordingId: two, parts: 2, sizeBytes: "take two".length + "frames".length });
});

it("keeps a recording's name when it resumes, and skips the pieces already stored for it", async () => {
  await startRecording();
  fetchMock.mockImplementation(offline);
  await chunk("one");
  await press("Finish");
  await flush(20_000);
  fetchMock.mockClear();
  fetchMock.mockImplementation(async (url: string) =>
    url.includes("/parts?") ? reply(200, { stored: [0] }) : reply(200, { message: "Saved." }));
  await press("Resume upload");

  const id = recordingOf(sent("GET")[0]![0]);
  expect(id).toMatch(UUID);
  expect(sent("PUT").map((call) => String(call[0]))).toEqual([`/api/self-capture/uploads/tok/parts/1?extension=mp4&recording=${id}`]);
  expect(completions()[0]).toMatchObject({ recordingId: id, parts: 2 });
});

it("keeps the recording and its Finish button on screen through a lost connection", async () => {
  await startRecording();
  fetchMock.mockImplementation(offline);
  await chunk("one", 10_000);

  expect(screen.getByRole("button", { name: "Finish" })).toBeVisible();
  expect(screen.queryByRole("button", { name: "Resume upload" })).toBeNull();
  expect(screen.getByText("Your connection dropped. Keep filming; we send the rest when it is back.")).toBeVisible();
  expect(recorders[0]!.state).toBe("recording");

  fetchMock.mockImplementation(async () => reply(200));
  await chunk("two");
  expect(screen.queryByText(/connection dropped/)).toBeNull();
  expect(recorders[0]!.state).toBe("recording");
});

it("offers Resume only after Finish when the connection is still gone, and Resume then completes", async () => {
  await startRecording();
  fetchMock.mockImplementation(offline);
  await chunk("one", 10_000);
  await press("Finish");
  await flush(20_000);
  expect(recorders[0]!.state).toBe("inactive");
  expect(completions()).toHaveLength(0);

  fetchMock.mockReset();
  fetchMock.mockImplementation(async (url: string) =>
    url.includes("/parts/complete") ? reply(201, { message: "Saved." }) : reply(200));
  await press("Resume upload");
  expect(screen.getByRole("heading", { name: "Saved." })).toBeVisible();
  expect(completions()[0]).toMatchObject({ parts: 2 });
});

it("offers Resume when the last step cannot read its token, and Resume then finishes once", async () => {
  await startRecording();
  fetchMock.mockImplementation(async (url: string) =>
    url.includes("/parts/complete") ? reply(201, { message: "Saved." }) : reply(200));
  csrf.fail = true;
  await press("Finish");
  expect(screen.getByRole("alert")).toHaveTextContent("We could not finish your upload. What we have is saved — press resume to retry.");
  expect(completions()).toHaveLength(0);

  csrf.fail = false;
  await press("Resume upload");
  expect(completions()).toHaveLength(1);
  expect(screen.getByRole("heading", { name: "Saved." })).toBeVisible();
});

it("finishes once however often Finish is pressed, with the last seconds included", async () => {
  await startRecording();
  await chunk("one");
  // As a browser does it: stop() changes the state at once and hands the last piece over later.
  const recorder = recorders[0]!;
  recorder.stop = () => {
    if (recorder.state === "inactive") throw new Error("InvalidStateError");
    recorder.state = "inactive";
    setTimeout(() => { recorder.chunk("last-seconds"); recorder.onstop?.(); }, 200);
  };
  await press("Finish");
  await flush(100);
  const again = screen.queryByRole("button", { name: "Finish" });
  if (again) fireEvent.click(again);
  await flush(1_000);

  expect(completions()).toHaveLength(1);
  expect(completions()[0]).toMatchObject({ parts: 2, sizeBytes: "one".length + "last-seconds".length });
  expect(sent("PUT")).toHaveLength(2);
});

it.each([
  [409, "Recording permission was withdrawn."],
  [404, "This job link is not valid or has expired."],
  [413, "This part of your video is too large to upload. Reload the page and try again."],
])("shows a %i refusal on the last piece, sends it once and offers no Resume", async (status, sentence) => {
  await startRecording();
  fetchMock.mockImplementation(async () => reply(status, { error: sentence }));
  await press("Finish");
  await flush(20_000);

  expect(screen.getByRole("alert")).toHaveTextContent(sentence);
  expect(screen.queryByRole("button", { name: "Resume upload" })).toBeNull();
  expect(sent("PUT")).toHaveLength(1);
  expect(completions()).toHaveLength(0);
});

it.each([401, 500, 503, 408])("tries a %i again and offers Resume, keeping the film", async (status) => {
  await startRecording();
  fetchMock.mockImplementation(async () => reply(status, { error: "Not just now." }));
  await press("Finish");
  await flush(20_000);

  expect(sent("PUT").length).toBeGreaterThan(1);
  expect(screen.getByRole("button", { name: "Resume upload" })).toBeVisible();
  expect(completions()).toHaveLength(0);
});

it.each([404, 415, 422])("offers no Resume that cannot work after the finish is refused with %i", async (status) => {
  await startRecording();
  fetchMock.mockImplementation(async (url: string) =>
    url.includes("/parts/complete") ? reply(status, { error: "Refused for good." }) : reply(200));
  await press("Finish");

  expect(screen.getByRole("alert")).toHaveTextContent("Refused for good.");
  expect(screen.queryByRole("button", { name: "Resume upload" })).toBeNull();
});

const STOPPED = "The camera stopped. Press Finish to send what you filmed, or film again.";

it("says so when the phone ends the camera, and Finish sends what was filmed", async () => {
  await startRecording();
  await chunk("one");
  // A call or another app takes the camera: the recorder stops on its own.
  await act(async () => { recorders[0]!.stop(); });
  await flush();
  expect(screen.queryByText(/^Recording\./)).toBeNull();
  expect(screen.getByRole("alert")).toHaveTextContent(STOPPED);
  expect(tracks[0]!.stop).toHaveBeenCalled();
  expect(completions()).toHaveLength(0);

  await press("Finish");
  expect(completions()[0]).toMatchObject({ parts: 2 });
  expect(screen.getByRole("heading", { name: "Saved." })).toBeVisible();
});

it("can film again after the camera stops, as a new recording", async () => {
  await startRecording();
  await chunk("one");
  await act(async () => { recorders[0]!.stop(); });
  await flush();
  await press("Open the camera");
  await press("Start recording");
  await chunk("two");
  await press("Finish");

  expect(completions()).toHaveLength(1);
  expect(completions()[0]).toMatchObject({ parts: 2, sizeBytes: "two".length + "frames".length });
});

it("says the camera stopped when it goes before recording starts", async () => {
  vi.useFakeTimers();
  render(<CaptureRecorder token="tok" checklist={[]} />);
  await flush();
  await press("Open the camera");
  await act(async () => { tracks[0]!.onended?.(); });
  expect(screen.queryByRole("button", { name: "Start recording" })).toBeNull();
  expect(screen.getByRole("alert")).toHaveTextContent("The camera stopped.");
});

it("stops the recorder when the camera track ends first", async () => {
  await startRecording();
  await act(async () => { tracks[0]!.onended?.(); });
  await flush();
  expect(recorders[0]!.state).toBe("inactive");
  expect(screen.getByRole("alert")).toHaveTextContent(STOPPED);
});

it("shows no camera notice after an ordinary Finish", async () => {
  await startRecording();
  await press("Finish");
  expect(screen.queryByText(/camera stopped/)).toBeNull();
});

it("sends nothing more from a take once another is started", async () => {
  await startRecording();
  fetchMock.mockImplementation(offline);
  await chunk("old");
  await act(async () => { recorders[0]!.stop(); });
  await flush();
  fetchMock.mockReset();
  fetchMock.mockImplementation(async () => reply(200));
  await press("Open the camera");
  await press("Start recording");
  await flush(20_000);

  expect(sent("PUT")).toHaveLength(0);
  expect(screen.queryByText(/connection dropped/)).toBeNull();
});

it.each(["NotAllowedError", "NotReadableError"])("offers the camera again after %s, and a press then reaches the recorder", async (name) => {
  const granted = window.navigator.mediaDevices.getUserMedia;
  window.navigator.mediaDevices.getUserMedia = async () => { throw Object.assign(new Error("no"), { name }); };
  vi.useFakeTimers();
  render(<CaptureRecorder token="tok" checklist={[]} />);
  await flush();
  await press("Open the camera");
  expect(screen.getByRole("alert")).toBeVisible();

  window.navigator.mediaDevices.getUserMedia = granted;
  await press("Open the camera");
  expect(screen.getByRole("button", { name: "Start recording" })).toBeVisible();
  expect(screen.queryByRole("alert")).toBeNull();
});

it.each([415, 422])("offers to film again after the finish is refused with %i", async (status) => {
  await startRecording();
  fetchMock.mockImplementation(async (url: string) =>
    url.includes("/parts/complete") ? reply(status, { error: "We could not read that video." }) : reply(200));
  await press("Finish");
  await press("Open the camera");
  expect(screen.getByRole("button", { name: "Start recording" })).toBeVisible();
});

const LIMITED = "Too many tries in a short time. Please wait a few minutes and try again.";

it("waits as long as a request limit asks, then goes on, without calling it a lost connection", async () => {
  await startRecording();
  fetchMock.mockResolvedValueOnce(reply(429, { error: LIMITED }, { "Retry-After": "120" }));
  await chunk("one", 119_000);
  expect(sent("PUT")).toHaveLength(1);
  expect(screen.queryByText(/connection dropped/)).toBeNull();
  expect(screen.getByRole("button", { name: "Finish" })).toBeVisible();

  await flush(1_000);
  expect(sent("PUT")).toHaveLength(2);
  expect(screen.queryByRole("alert")).toBeNull();
});

it("waits out a request limit at the finish too", async () => {
  await startRecording();
  let limited = true;
  fetchMock.mockImplementation(async (url: string) => {
    if (!url.includes("/parts/complete")) return reply(200);
    if (!limited) return reply(201, { message: "Saved." });
    limited = false;
    return reply(429, { error: LIMITED }, { "Retry-After": "60" });
  });
  await press("Finish");
  expect(screen.queryByRole("alert")).toBeNull();
  await flush(60_000);
  expect(completions()).toHaveLength(2);
  expect(screen.getByRole("heading", { name: "Saved." })).toBeVisible();
});

it("says a day's limit in the server's words and keeps the film to send later", async () => {
  await startRecording();
  const limit = "We have reached today's upload limit. Keep the original file and try again tomorrow, or email hello@tryblueprint.io.";
  fetchMock.mockImplementation(async () => reply(429, { error: limit }, { "Retry-After": "40000" }));
  await chunk("one");
  expect(screen.getByText(limit)).toBeVisible();
  expect(screen.getByRole("button", { name: "Finish" })).toBeVisible();
  expect(sent("PUT")).toHaveLength(1);
  await press("Finish");
  expect(screen.getByRole("button", { name: "Resume upload" })).toBeVisible();
  expect(screen.getByRole("alert")).toHaveTextContent(limit);
});

it("stops filming, the camera and the sending at a refusal, and keeps the reason on screen", async () => {
  const release = vi.fn(async () => undefined);
  Object.defineProperty(window.navigator, "wakeLock", { configurable: true, value: { request: async () => ({ release }) } });
  try {
    await startRecording();
    fetchMock.mockImplementation(async () => reply(409, { error: "Recording permission was withdrawn." }));
    await chunk("one");
    await chunk("two");
    await flush(20_000);

    expect(recorders[0]!.state).toBe("inactive");
    expect(tracks[0]!.stop).toHaveBeenCalled();
    expect(release).toHaveBeenCalled();
    expect(sent("PUT")).toHaveLength(1);
    expect(screen.getByRole("alert")).toHaveTextContent("Recording permission was withdrawn.");
    expect(screen.queryByRole("button")).toBeNull();
  } finally {
    delete (window.navigator as { wakeLock?: unknown }).wakeLock;
  }
});

it("releases a camera that is granted after the page has left the recorder", async () => {
  let grant!: (stream: ReturnType<typeof camera>) => void;
  window.navigator.mediaDevices.getUserMedia = () => new Promise((resolve) => { grant = resolve as never; });
  vi.useFakeTimers();
  const view = render(<CaptureRecorder token="tok" checklist={[]} />);
  await flush();
  await press("Open the camera");
  view.unmount();
  grant(camera());
  await flush();
  expect(tracks[0]!.stop).toHaveBeenCalled();
});

it("releases a wake lock that is granted after the page has left the recorder", async () => {
  let grant!: (lock: { release: () => Promise<void> }) => void;
  const release = vi.fn(async () => undefined);
  Object.defineProperty(window.navigator, "wakeLock", { configurable: true,
    value: { request: () => new Promise((resolve) => { grant = resolve; }) } });
  try {
    vi.useFakeTimers();
    const view = render(<CaptureRecorder token="tok" checklist={[]} />);
    await flush();
    await press("Open the camera");
    view.unmount();
    grant({ release });
    await flush();
    expect(release).toHaveBeenCalled();
    expect(tracks[0]!.stop).toHaveBeenCalled();
  } finally {
    delete (window.navigator as { wakeLock?: unknown }).wakeLock;
  }
});

it("sends nothing more of a recording that was left while filming", async () => {
  const view = await startRecording();
  view.unmount();
  // The browser stops the recorder once its tracks end, and hands over a last piece.
  await act(async () => { recorders[0]!.stop(); });
  await flush(20_000);
  expect(tracks[0]!.stop).toHaveBeenCalled();
  expect(sent("PUT")).toHaveLength(0);
});

it("still finishes an upload that was under way when the page left the recorder", async () => {
  const view = await startRecording();
  fetchMock.mockImplementation(async (url: string) =>
    url.includes("/parts/complete") ? reply(201, { message: "Saved." }) : reply(200));
  const recorder = recorders[0]!;
  recorder.stop = () => {
    recorder.state = "inactive";
    setTimeout(() => { recorder.chunk("last"); recorder.onstop?.(); }, 200);
  };
  await press("Finish");
  view.unmount();
  await flush(1_000);
  expect(completions()).toHaveLength(1);
});

it("goes back to Resume when a resume also finds no connection", async () => {
  await startRecording();
  fetchMock.mockImplementation(offline);
  await chunk("one");
  await press("Finish");
  await flush(20_000);
  await press("Resume upload");
  await flush(20_000);
  expect(screen.getByRole("button", { name: "Resume upload" })).toBeVisible();
});

it("offers the camera again, not a Finish, when it stopped before anything was filmed", async () => {
  await startRecording();
  const recorder = recorders[0]!;
  await act(async () => { recorder.state = "inactive"; recorder.onstop?.(); });
  expect(screen.queryByRole("button", { name: "Finish" })).toBeNull();
  expect(screen.getByRole("alert")).toHaveTextContent("The camera stopped.");
  expect(screen.getByRole("button", { name: "Open the camera" })).toBeVisible();
});

// A lost last answer (finding F7-2): the film is saved, and only the server can say so.
const SAVED_ALREADY = "Your original video is saved. To send a complete new video, choose Send a new video on your job page.";
const already = () => reply(409, { captureReceived: true, uploadState: "processing_ready", code: "capture_already_saved",
  error: SAVED_ALREADY, message: SAVED_ALREADY, detail: SAVED_ALREADY });
const statusReads = () => sent("GET").filter((call) => String(call[0]) === "/api/self-capture/uploads/tok/status");
const noResumeAndSaved = () => {
  expect(screen.getByRole("heading", { name: "Saved." })).toBeVisible();
  expect(screen.queryByRole("button", { name: "Resume upload" })).toBeNull();
  expect(screen.queryByRole("alert")).toBeNull();
};

it("reads the status once after a lost last answer, and says saved when the film arrived", async () => {
  const onSaved = vi.fn();
  await startRecording(onSaved);
  fetchMock.mockImplementation(async (url: string) => {
    if (url.includes("/parts/complete")) throw new TypeError("connection lost");
    if (url.endsWith("/status")) return reply(200, { captureReceived: true, uploadState: "processing_ready" });
    return reply(200);
  });
  await press("Finish");
  noResumeAndSaved();
  expect(statusReads()).toHaveLength(1);
  expect(onSaved).toHaveBeenCalledWith({ status: "done" });
});

it("stops waiting for a last answer that never comes", async () => {
  await startRecording();
  fetchMock.mockImplementation(async (url: string, init?: RequestInit) => {
    if (url.includes("/parts/complete")) return new Promise((_, reject) =>
      init?.signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError"))));
    if (url.endsWith("/status")) return reply(200, { captureReceived: false });
    return reply(200);
  });
  await press("Finish");
  await flush(10 * 60_000);
  expect(screen.getByRole("button", { name: "Resume upload" })).toBeVisible();
});

it("takes the already-saved answer to a resume as this film arriving", async () => {
  const onSaved = vi.fn();
  await startRecording(onSaved);
  let asked = 0;
  fetchMock.mockImplementation(async (url: string) => {
    if (url.includes("/parts/complete")) { asked += 1; if (asked === 1) throw new TypeError("connection lost"); return already(); }
    if (url.endsWith("/status")) throw new TypeError("still offline");
    return reply(200);
  });
  await press("Finish");
  await press("Resume upload");
  noResumeAndSaved();
  expect(onSaved).toHaveBeenCalledTimes(1);
});

it("never says received when another video got there first, and offers no Resume", async () => {
  const onSaved = vi.fn();
  await startRecording(onSaved);
  fetchMock.mockImplementation(async (url: string) => url.includes("/parts/complete") ? already() : reply(200));
  await press("Finish");
  expect(screen.getByRole("alert")).toHaveTextContent(SAVED_ALREADY);
  expect(screen.queryByRole("button", { name: "Resume upload" })).toBeNull();
  expect(onSaved).not.toHaveBeenCalled();
});

it("passes on what the server said of a saved film it is holding or has not started (findings F7-2, F7-7)", async () => {
  const onSaved = vi.fn();
  await startRecording(onSaved);
  fetchMock.mockImplementation(async (url: string) => url.includes("/parts/complete")
    ? reply(409, { captureReceived: true, state: "held", detail: "Held until permission is confirmed." }) : reply(200));
  await press("Finish");
  expect(onSaved).toHaveBeenCalledWith({ status: "held", message: "Held until permission is confirmed." });
  expect(screen.getByText("Held until permission is confirmed.")).toBeVisible();
  expect(screen.queryByRole("button", { name: "Resume upload" })).toBeNull();
});

// Finding F7-8: the whole recording over the size limit is refused for good.
it("offers to film again, not a Resume, when the whole video is over the size limit", async () => {
  await startRecording();
  fetchMock.mockImplementation(async (url: string) =>
    url.includes("/parts/complete") ? reply(413, { error: "That video is too large.", code: "video_too_large" }) : reply(200));
  await press("Finish");
  expect(screen.getByRole("alert")).toHaveTextContent("That video is too large.");
  expect(screen.queryByRole("button", { name: "Resume upload" })).toBeNull();
  expect(screen.getByRole("button", { name: "Open the camera" })).toBeVisible();
});

// Finding F7-5: an older new-video link, replaced by a newer video. The page then offers a new one.
const replacedSentence = "A newer video already replaced this one. Open your job and choose Send a new video.";
it.each([["the finish", "/parts/complete"], ["a piece", "/parts/"]])(
  "offers no Resume once a newer video has replaced this link's, and tells the page (%s)", async (_name, path) => {
    const onReplaced = vi.fn();
    await startRecording(undefined, onReplaced);
    fetchMock.mockImplementation(async (url: string) =>
      url.includes(path) ? reply(409, { code: "capture_update_superseded", error: replacedSentence }) : reply(200));
    if (path === "/parts/") await chunk("one"); else await press("Finish");
    expect(screen.getByRole("alert")).toHaveTextContent(replacedSentence);
    expect(screen.queryByRole("button", { name: "Resume upload" })).toBeNull();
    expect(onReplaced).toHaveBeenCalledExactlyOnceWith(replacedSentence);
  });

// Finding F7-6: a phone call ends the camera, and it cannot be opened again straight away. The pieces already sent stay
// finishable.
const stopByPhone = async () => {
  await act(async () => { recorders.at(-1)!.stop(); });
  await flush();
};
const finishes = async () => {
  await press("Finish");
  expect(screen.getByRole("heading", { name: "Saved." })).toBeVisible();
  expect(completions()).toHaveLength(1);
};

it("keeps Finish when the camera cannot be opened again", async () => {
  await startRecording();
  await chunk("one");
  await stopByPhone();
  Object.defineProperty(window.navigator, "mediaDevices", { configurable: true,
    value: { getUserMedia: async () => { throw new DOMException("busy", "NotReadableError"); } } });
  await press("Open the camera");
  expect(screen.getByText(/We could not open the camera/)).toBeVisible();
  await finishes();
});

it("keeps Finish when the reopened camera ends before recording starts, and offers it beside Start recording", async () => {
  await startRecording();
  await chunk("one");
  await stopByPhone();
  await press("Open the camera");
  expect(screen.getByRole("button", { name: "Start recording" })).toBeVisible();
  expect(screen.getByRole("button", { name: "Finish" })).toBeVisible();
  await act(async () => { tracks.at(-1)!.onended!(); });
  await finishes();
});

it("offers no Finish for a take the server has refused", async () => {
  await startRecording();
  await chunk("one");
  fetchMock.mockImplementation(async (url: string) =>
    url.includes("/parts/complete") ? reply(413, { error: "That video is too large." }) : reply(200));
  await press("Finish");
  Object.defineProperty(window.navigator, "mediaDevices", { configurable: true,
    value: { getUserMedia: async () => { throw new DOMException("busy", "NotReadableError"); } } });
  await press("Open the camera");
  expect(screen.queryByRole("button", { name: "Finish" })).toBeNull();
});
