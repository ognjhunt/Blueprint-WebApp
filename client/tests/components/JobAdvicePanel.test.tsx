import { afterEach, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { JobAdvicePanel, useJobReview } from "@/components/site/JobAdvicePanel";
import { withCsrfHeader } from "@/lib/csrf";
import { withAppCheckHeader } from "@/lib/appCheck";
import { homeJobCheck } from "@/lib/jobLink";
import { ADVICE_VERSION, type JobAdvice } from "@/lib/jobAdvice";
import { removeJobCheckVideo, sendJobCheckVideo } from "@/lib/jobCheckVideoSend";

const metrics = vi.hoisted(() => ({ measure: vi.fn(), measurementHeaders: () => ({ "X-Fullshift-Visit": "test-context" }), measureResponse: vi.fn() }));
vi.mock("@/lib/visitMetrics", () => metrics);
vi.mock("@/lib/csrf", () => ({ withCsrfHeader: vi.fn(async (h: HeadersInit) => h) }));
vi.mock("@/lib/jobCheckVideoSend", () => ({ sendJobCheckVideo: vi.fn(), removeJobCheckVideo: vi.fn() }));
vi.mock("@/lib/appCheck", () => ({ withAppCheckHeader: vi.fn(async (h: HeadersInit) => h) }));
afterEach(() => {
  window.history.replaceState(null, "", "/");
  vi.clearAllMocks();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const task = "Fold towels and separate stained ones.";
function Panel({ text = task, ready = true, context = " Prior draft.", press = false }) {
  const [advice, setAdvice] = useState<JobAdvice>();
  const { status, run, exampleOnly, video, checkAgain, removeVideo } = useJobReview(ready, ready, text, text, text + context, text, setAdvice);
  if (exampleOnly) return null;
  return <>
    <JobAdvicePanel status={status} clarify={() => {}} run={run} advice={advice} kind="laundry_folding" onKind={() => {}} video={video} onRemoveVideo={removeVideo} checkAgain={checkAgain} />
    {/* The page's own "Check my job" press, for tests that edit the words after a first answer. */}
    {press && <button type="button" onClick={run}>Press check</button>}
    {/* What the page above this panel reacts to: it hides the result while "busy" and calls the check failed on "failed". */}
    {press && <output data-testid="check-status">{status}</output>}
  </>;
}
const advance = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

it("starts both protections together on submit, then sends one check with both headers", async () => {
  let release!: () => void;
  const pending = new Promise<void>(resolve => { release = resolve; });
  vi.mocked(withCsrfHeader).mockImplementationOnce(async headers => {
    await pending;
    return { ...headers, "X-CSRF-Token": "csrf" };
  });
  vi.mocked(withAppCheckHeader).mockResolvedValueOnce({ "X-Firebase-AppCheck": "token" });
  const request = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ capability: "fold towels", question: "Which sizes?" }) });
  vi.stubGlobal("fetch", request);
  window.history.replaceState(homeJobCheck(task), "", "/post");
  const view = render(<Panel ready={false} />);
  expect(withAppCheckHeader).not.toHaveBeenCalled();
  expect(withCsrfHeader).not.toHaveBeenCalled();
  view.rerender(<Panel />);
  await vi.waitFor(() => expect(withAppCheckHeader).toHaveBeenCalledOnce());
  expect(withCsrfHeader).toHaveBeenCalledOnce();
  expect(request).not.toHaveBeenCalled();
  await act(async () => release());
  expect(await screen.findByText("Which sizes?")).toBeVisible();
  expect(request).toHaveBeenCalledOnce();
  expect(request.mock.calls[0][1].headers).toMatchObject({
    "X-CSRF-Token": "csrf", "X-Firebase-AppCheck": "token", "Content-Type": "application/json",
  });
});

it("checks only the submitted description, shows progress, times out and retries", async () => {
  await import("@/lib/contactRedaction");
  vi.useFakeTimers();
  const request = vi.fn().mockImplementationOnce(() => new Promise(() => {}))
    .mockResolvedValueOnce({ ok: true, json: async () => ({ capability: "fold towels", question: "Which sizes?" }) });
  vi.stubGlobal("fetch", request);
  window.history.replaceState(homeJobCheck(task), "", "/post");
  render(<Panel />);
  expect(screen.getByRole("status")).toHaveTextContent("Checking your job");
  await advance(3999);
  expect(JSON.parse(request.mock.calls[0][1].body).task).toBe(task);
  expect(screen.queryByText(/Still checking/)).toBeNull();
  await advance(1);
  expect(screen.getByText(/Still checking/)).toBeVisible();
  await advance(13999);
  expect(screen.getByText(/Still checking/)).toBeVisible();
  await advance(1);
  expect(screen.queryByText(/Still checking/)).toBeNull();
  expect(request.mock.calls[0][1].signal.aborted).toBe(true);
  fireEvent.click(screen.getByRole("button", { name: "Try again" }));
  await advance(0);
  expect(screen.getByText("Which sizes?")).toBeVisible();
  await advance(11000);
  expect(screen.queryByText(/Still checking|Try again/)).toBeNull();
  expect(request).toHaveBeenCalledTimes(2);
  expect(request.mock.calls[1][1].headers["X-Fullshift-Visit"]).toBe("test-context");
  expect(request.mock.calls[1][1].body).not.toContain("test-context");
  expect(metrics.measure.mock.calls).toEqual([["check_clicked"], ["check_result"]]);
  expect(metrics.measureResponse).toHaveBeenCalledTimes(1);
});

it("cancels on edit and never replays a check on remount or sends private text", async () => {
  await import("@/lib/contactRedaction");
  const request = vi.fn(() => new Promise(() => {}));
  vi.stubGlobal("fetch", request);
  window.history.replaceState(homeJobCheck(task), "", "/post");
  const view = render(<Panel ready={false} />);
  expect(request).not.toHaveBeenCalled();
  view.rerender(<Panel />);
  await vi.waitFor(() => expect(request).toHaveBeenCalledTimes(1));
  view.rerender(<Panel text="Changed description" />);
  expect(vi.mocked(fetch).mock.calls[0][1]?.signal?.aborted).toBe(true);
  view.unmount();
  render(<Panel />);
  expect(screen.queryByRole("status")).toBeNull();
  const contact = "Fold towels for example@example.test";
  window.history.replaceState(homeJobCheck(contact), "", "/post");
  render(<Panel text={contact} />);
  expect(screen.getByText(/Basic estimate only/)).toBeVisible();
  expect(request).toHaveBeenCalledTimes(1);
});

it("keeps untouched short and fuller examples local until the visitor adds their own words", async () => {
  const { JOB_EXAMPLES, fullerTypedExample } = await import("@/lib/jobExamples");
  const starter = JOB_EXAMPLES[0].starter;
  const fuller = fullerTypedExample(starter);
  const request = vi.fn();
  vi.stubGlobal("fetch", request);
  window.history.replaceState(homeJobCheck(fuller), "", "/post");
  const view = render(<Panel text={fuller} context="" />);
  expect(screen.queryByRole("button")).toBeNull();
  expect(screen.queryByRole("status")).toBeNull();
  view.rerender(<Panel text={starter} context="" />);
  expect(screen.queryByRole("button")).toBeNull();
  view.rerender(<Panel text={fuller + " Daily."} context="" />);
  expect(screen.getByRole("button", { name: "Check my job" })).toBeVisible();
  expect(request).not.toHaveBeenCalled();
});

// A video chosen in the home box (owner, 2026-12-20): the answer comes from the words first, as it always has, and the
// video never holds it back or spoils it. Once the video is read the check runs once more, quietly, with it.
const VIDEO = "7b0d3f0e-5d0a-4c0e-9d57-0f6a2f1f8a11";
const clip = () => new File(["made-up bytes"], "clip.mp4", { type: "video/mp4" });
/** An answer from the check; `used` says the server used the video it was sent. */
const answered = (question: string, used: boolean | "unavailable" = false) => ({ ok: true,
  headers: new Headers(used ? { "X-Job-Check-Video": used === true ? "used" : used } : {}),
  json: async () => ({ capability: "fold towels", question }) });
const sentBody = (request: ReturnType<typeof vi.fn>, call: number) => JSON.parse(request.mock.calls[call][1].body);
type Sent = Awaited<ReturnType<typeof sendJobCheckVideo>>;
function heldVideo() {
  let finish!: (result: Sent) => void;
  vi.mocked(sendJobCheckVideo).mockReset().mockImplementation((_file, options) => {
    options.onProgress({ phase: "uploading", percent: 40 });
    return new Promise<Sent>(resolve => { finish = result => { if ("id" in result) options.onStored?.(result.id); resolve(result); }; });
  });
  vi.mocked(removeJobCheckVideo).mockReset().mockResolvedValue(undefined);
  return (result: Sent) => act(async () => { finish(result); });
}
const settle = () => act(async () => { await new Promise(resolve => setTimeout(resolve, 400)); });
async function pressedWithVideo(request: ReturnType<typeof vi.fn>, panel = <Panel press />) {
  await import("@/lib/contactRedaction");
  const finish = heldVideo();
  vi.stubGlobal("fetch", request);
  const file = clip();
  window.history.replaceState(homeJobCheck(task, file), "", "/post");
  const view = render(panel);
  return { finish, file, view };
}

it("answers from the words first, then quietly checks once more with the video and shows that answer", async () => {
  let second!: (value: unknown) => void;
  const request = vi.fn().mockResolvedValueOnce(answered("Which sizes?")).mockImplementationOnce(() => new Promise(resolve => { second = resolve; }));
  const { finish, file } = await pressedWithVideo(request);
  await vi.waitFor(() => expect(screen.getByText("Which sizes?")).toBeVisible());
  // The first request is exactly the one a press without a video makes.
  expect(sentBody(request, 0)).toEqual({ consent: ADVICE_VERSION, task });
  expect(request.mock.calls[0][1].headers["X-Job-Check-Source"]).toBe("home");
  expect(sendJobCheckVideo).toHaveBeenCalledTimes(1);
  expect(vi.mocked(sendJobCheckVideo).mock.calls[0][0]).toBe(file);
  expect(screen.getByText("Uploading your video… 40%")).toBeVisible();

  await finish({ id: VIDEO });
  await vi.waitFor(() => expect(request).toHaveBeenCalledTimes(2));
  expect(sentBody(request, 1)).toEqual({ consent: ADVICE_VERSION, task, video: VIDEO });
  expect(request.mock.calls[1][1].headers["X-Job-Check-Source"]).toBe("video");
  // While that second check is out the first answer stays where it is: no "Checking your job", nothing hidden, and the
  // page is never told a check is running.
  expect(screen.getByText("Which sizes?")).toBeVisible();
  expect(screen.queryByText(/Checking your job/)).toBeNull();
  expect(screen.getByTestId("check-status")).toHaveTextContent("done");
  await act(async () => { second(answered("How are they stacked?", true)); });
  await vi.waitFor(() => expect(screen.getByText("How are they stacked?")).toBeVisible());
  expect(screen.getByText("This result includes your video.")).toBeVisible();
  expect(screen.queryByText(/Uploading your video/)).toBeNull();
});

it.each([
  ["fails", () => Promise.resolve({ ok: false, status: 503, headers: new Headers() })],
  ["cannot be reached", () => Promise.reject(new Error("network"))],
])("keeps the first answer exactly as it was when the second check %s", async (_name, second) => {
  const request = vi.fn().mockResolvedValueOnce(answered("Which sizes?")).mockImplementationOnce(second);
  const { finish } = await pressedWithVideo(request);
  await vi.waitFor(() => expect(screen.getByText("Which sizes?")).toBeVisible());
  await finish({ id: VIDEO });
  await vi.waitFor(() => expect(request).toHaveBeenCalledTimes(2));
  await settle();
  // Still the answer from the words: not a failed check, no "Try again", nothing taken away.
  expect(screen.getByTestId("check-status")).toHaveTextContent("done");
  expect(screen.getByText("Which sizes?")).toBeVisible();
  expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
  expect(screen.queryByText(/saved in this tab|Checking your job/)).toBeNull();
  expect(screen.getByText("Your video was read. Your next check will include it.")).toBeVisible();
});

it("claims the video only for an answer the server made with it", async () => {
  // The video was read, but by the time of the check the server no longer had its reading: the answer is from the words.
  const request = vi.fn().mockResolvedValueOnce(answered("Which sizes?")).mockResolvedValueOnce(answered("A words-only answer", false))
    .mockResolvedValueOnce(answered("After that"));
  const { finish } = await pressedWithVideo(request);
  await vi.waitFor(() => expect(screen.getByText("Which sizes?")).toBeVisible());
  await finish({ id: VIDEO });
  await vi.waitFor(() => expect(screen.getByText("We couldn’t read your video. This result uses your description only.")).toBeVisible());
  expect(screen.queryByText("This result includes your video.")).toBeNull();
  expect(screen.getByText("Which sizes?")).toBeVisible();
  // It is not sent again.
  fireEvent.click(screen.getByRole("button", { name: "Press check" }));
  await vi.waitFor(() => expect(request).toHaveBeenCalledTimes(3));
  expect(sentBody(request, 2)).not.toHaveProperty("video");
});

it("keeps the answer from the words and says so when the video could not be read, or could not be sent at all", async () => {
  const request = vi.fn().mockResolvedValueOnce(answered("Which sizes?"));
  const { finish, view } = await pressedWithVideo(request);
  await vi.waitFor(() => expect(screen.getByText("Which sizes?")).toBeVisible());
  await finish({ problem: "unread" });
  expect(screen.getByText("We couldn’t read your video. This result uses your description only.")).toBeVisible();
  expect(screen.getByText("Which sizes?")).toBeVisible();
  expect(request).toHaveBeenCalledTimes(1);
  view.unmount();

  // The part of the page that sends videos could not be loaded: said the same way, and nothing is thrown.
  await import("@/lib/contactRedaction");
  vi.mocked(sendJobCheckVideo).mockReset().mockRejectedValue(new Error("chunk failed to load"));
  const again = vi.fn().mockResolvedValueOnce(answered("Which sizes?"));
  vi.stubGlobal("fetch", again);
  window.history.replaceState(homeJobCheck(task, clip()), "", "/post");
  render(<Panel />);
  await vi.waitFor(() => expect(screen.getByText("We couldn’t upload your video. This result uses your description only.")).toBeVisible());
  expect(screen.getByText("Which sizes?")).toBeVisible();
});

it("waits for an answer that is on its way, and checks again with what the person last pressed", async () => {
  let first!: (value: unknown) => void;
  const request = vi.fn().mockImplementationOnce(() => new Promise(resolve => { first = resolve; })).mockResolvedValueOnce(answered("How are they stacked?", true));
  const { finish, view } = await pressedWithVideo(request);
  await vi.waitFor(() => expect(request).toHaveBeenCalledTimes(1));
  // The video is read while the first check is still out: nothing more is sent until that one has answered.
  await finish({ id: VIDEO });
  await settle();
  expect(request).toHaveBeenCalledTimes(1);
  await act(async () => { first(answered("Which sizes?")); });
  await vi.waitFor(() => expect(request).toHaveBeenCalledTimes(2));
  expect(sentBody(request, 1)).toEqual({ consent: ADVICE_VERSION, task, video: VIDEO });
  view.unmount();

  // The person changed the words and pressed again while the video was being read: the quiet check uses those words.
  const changed = "Fold bath towels and stack them by size.";
  const again = vi.fn().mockResolvedValueOnce(answered("Which sizes?")).mockResolvedValueOnce(answered("Any stains?")).mockResolvedValueOnce(answered("With video", true));
  const second = await pressedWithVideo(again);
  await vi.waitFor(() => expect(screen.getByText("Which sizes?")).toBeVisible());
  second.view.rerender(<Panel press text={changed} />);
  fireEvent.click(screen.getByRole("button", { name: "Press check" }));
  await vi.waitFor(() => expect(again).toHaveBeenCalledTimes(2));
  expect(sentBody(again, 1)).toEqual({ consent: ADVICE_VERSION, task: changed + " Prior draft." });
  await second.finish({ id: VIDEO });
  await vi.waitFor(() => expect(again).toHaveBeenCalledTimes(3));
  expect(sentBody(again, 2)).toEqual({ consent: ADVICE_VERSION, task: changed + " Prior draft.", video: VIDEO });
  expect(again.mock.calls[2][1].headers["X-Job-Check-Source"]).toBe("video");
});

it("leaves changed words that were not pressed to their own press, and never checks twice with the same video", async () => {
  const request = vi.fn().mockResolvedValueOnce(answered("Which sizes?")).mockResolvedValueOnce(answered("What do the folds look like?", true));
  const { finish, view } = await pressedWithVideo(request);
  await vi.waitFor(() => expect(screen.getByText("Which sizes?")).toBeVisible());
  // Edited, not pressed: no check runs by itself.
  view.rerender(<Panel press text="Fold bath towels and stack them by size." />);
  await finish({ id: VIDEO });
  await settle();
  expect(request).toHaveBeenCalledTimes(1);
  expect(screen.getByText("Your video was read. Your next check will include it.")).toBeVisible();
  // Their press carries the video, and the server's answer says it was used.
  fireEvent.click(screen.getByRole("button", { name: "Press check" }));
  await vi.waitFor(() => expect(request).toHaveBeenCalledTimes(2));
  expect(sentBody(request, 1)).toMatchObject({ task: "Fold bath towels and stack them by size. Prior draft.", video: VIDEO });
  expect(request.mock.calls[1][1].headers["X-Job-Check-Source"]).toBe("post");
  await vi.waitFor(() => expect(screen.getByText("This result includes your video.")).toBeVisible());
  // No further check is made for the same video.
  await settle();
  expect(request).toHaveBeenCalledTimes(2);
});

// Second review, 2026-12-21.
it("keeps the video for the next check when the server could not get at it just now", async () => {
  const request = vi.fn().mockResolvedValueOnce(answered("Which sizes?")).mockResolvedValueOnce(answered("Words only", "unavailable"))
    .mockResolvedValueOnce(answered("With the video", true));
  const { finish } = await pressedWithVideo(request);
  await vi.waitFor(() => expect(screen.getByText("Which sizes?")).toBeVisible());
  await finish({ id: VIDEO });
  await vi.waitFor(() => expect(request).toHaveBeenCalledTimes(2));
  await settle();
  // Not "we couldn't read your video": it was read, the server just could not reach it for this check.
  expect(screen.getByText("Your video was read. Your next check will include it.")).toBeVisible();
  expect(screen.getByText("Which sizes?")).toBeVisible();
  expect(screen.getByRole("button", { name: "Remove video" })).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "Press check" }));
  await vi.waitFor(() => expect(request).toHaveBeenCalledTimes(3));
  expect(sentBody(request, 2)).toMatchObject({ video: VIDEO });
  await vi.waitFor(() => expect(screen.getByText("This result includes your video.")).toBeVisible());
});

it("makes no second check once checks are off for the page, or while the person is typing an answer", async () => {
  // Checks went off (the person moved on to a company) while the video was being read.
  const off = vi.fn().mockResolvedValueOnce(answered("Which sizes?"));
  const first = await pressedWithVideo(off);
  await vi.waitFor(() => expect(screen.getByText("Which sizes?")).toBeVisible());
  first.view.rerender(<Panel press ready={false} />);
  await first.finish({ id: VIDEO });
  await settle();
  expect(off).toHaveBeenCalledTimes(1);
  first.view.unmount();

  // The person is part-way through typing their answer to the question on the page: nothing is swapped under them.
  const typing = vi.fn().mockResolvedValueOnce(answered("Which sizes?"));
  const second = await pressedWithVideo(typing);
  await vi.waitFor(() => expect(screen.getByText("Which sizes?")).toBeVisible());
  fireEvent.click(screen.getByText("Which sizes?"));
  const field = screen.getByRole("textbox", { name: "Which sizes?" });
  field.focus();
  fireEvent.change(field, { target: { value: "Bath and ha" } });
  await second.finish({ id: VIDEO });
  await settle();
  expect(typing).toHaveBeenCalledTimes(1);
  expect(field).toHaveValue("Bath and ha");
  expect(screen.getByText("Your video was read. Your next check will include it.")).toBeVisible();
});

it("takes the video back on Remove video: it is deleted and no later check uses it", async () => {
  const request = vi.fn().mockResolvedValueOnce(answered("Which sizes?")).mockResolvedValueOnce(answered("How are they stacked?", true))
    .mockResolvedValueOnce(answered("Without it"));
  const { finish } = await pressedWithVideo(request);
  await vi.waitFor(() => expect(screen.getByText("Which sizes?")).toBeVisible());
  await finish({ id: VIDEO });
  await vi.waitFor(() => expect(screen.getByText("This result includes your video.")).toBeVisible());
  fireEvent.click(screen.getByRole("button", { name: "Remove video" }));
  expect(screen.getByText("Video removed. Your next check won’t use it.")).toBeVisible();
  expect(screen.queryByRole("button", { name: "Remove video" })).toBeNull();
  await vi.waitFor(() => expect(removeJobCheckVideo).toHaveBeenCalledWith(VIDEO));
  fireEvent.click(screen.getByRole("button", { name: "Press check" }));
  await vi.waitFor(() => expect(request).toHaveBeenCalledTimes(3));
  expect(sentBody(request, 2)).not.toHaveProperty("video");
});

it("can take the video back while it is still being sent or read", async () => {
  const request = vi.fn().mockResolvedValueOnce(answered("Which sizes?"));
  await pressedWithVideo(request);
  await vi.waitFor(() => expect(screen.getByText("Uploading your video… 40%")).toBeVisible());
  const { signal, onStored } = vi.mocked(sendJobCheckVideo).mock.calls[0][1];
  // The upload has answered with the video's id; the reading is still going.
  act(() => { onStored?.(VIDEO); });
  fireEvent.click(screen.getByRole("button", { name: "Remove video" }));
  expect(signal.aborted).toBe(true);
  expect(screen.getByText("Video removed. Your next check won’t use it.")).toBeVisible();
  await vi.waitFor(() => expect(removeJobCheckVideo).toHaveBeenCalledWith(VIDEO));
  await settle();
  expect(request).toHaveBeenCalledTimes(1);
});

it("sends no video for a check this page did not start, and stops everything when the page goes away", async () => {
  await import("@/lib/contactRedaction");
  vi.mocked(sendJobCheckVideo).mockReset();
  const request = vi.fn(() => new Promise(() => {}));
  vi.stubGlobal("fetch", request);
  // A reload: the words are in history, the press is not.
  homeJobCheck(task, clip());
  window.history.replaceState({ bpJob: task }, "", "/post");
  render(<Panel />).unmount();
  expect(sendJobCheckVideo).not.toHaveBeenCalled();
  expect(request).not.toHaveBeenCalled();

  heldVideo();
  window.history.replaceState(homeJobCheck(task, clip()), "", "/post");
  const view = render(<Panel />);
  await vi.waitFor(() => expect(sendJobCheckVideo).toHaveBeenCalledTimes(1));
  const { signal } = vi.mocked(sendJobCheckVideo).mock.calls[0][1];
  expect(signal.aborted).toBe(false);
  view.unmount();
  expect(signal.aborted).toBe(true);
});

// The line promises "your next check", so an answer with a video still to use has a button that makes one.
it("offers one press that checks the same words with a video the answer did not have, and keeps the answer until the new one is here", async () => {
  let third!: (value: unknown) => void;
  const request = vi.fn().mockResolvedValueOnce(answered("Which sizes?"))
    .mockRejectedValueOnce(new Error("offline"))
    .mockRejectedValueOnce(new Error("offline"))
    .mockImplementationOnce(() => new Promise(resolve => { third = resolve; }));
  const { finish } = await pressedWithVideo(request, <Panel />);
  await vi.waitFor(() => expect(screen.getByText("Which sizes?")).toBeVisible());
  expect(screen.queryByRole("button", { name: "Check with my video" })).toBeNull();
  await finish({ id: VIDEO });
  await settle();
  expect(request).toHaveBeenCalledTimes(2);
  const button = () => screen.getByRole("button", { name: "Check with my video" });

  // A press that fails leaves the first answer, says so, and can be pressed again.
  fireEvent.click(button());
  await vi.waitFor(() => expect(screen.getByText("Your video was read. Your next check will include it. We couldn’t finish the check.")).toBeVisible());
  expect(screen.getByText("Which sizes?")).toBeVisible();
  expect(button()).toBeEnabled();

  fireEvent.click(button());
  await vi.waitFor(() => expect(request).toHaveBeenCalledTimes(4));
  expect(sentBody(request, 3)).toEqual({ consent: ADVICE_VERSION, task, video: VIDEO });
  expect(screen.getByText("Which sizes?")).toBeVisible();
  expect(screen.getByRole("button", { name: "Checking your job…" })).toBeDisabled();
  await act(async () => { third(answered("With the video", true)); });
  await vi.waitFor(() => expect(screen.getByText("This result includes your video.")).toBeVisible());
  expect(screen.getByText("With the video")).toBeVisible();
  expect(screen.queryByRole("button", { name: "Check with my video" })).toBeNull();
});
