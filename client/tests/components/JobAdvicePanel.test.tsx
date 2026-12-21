import { afterEach, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { JobAdvicePanel, useJobReview } from "@/components/site/JobAdvicePanel";
import { homeJobCheck } from "@/lib/jobLink";
import { ADVICE_VERSION, type JobAdvice } from "@/lib/jobAdvice";
import { sendJobCheckVideo } from "@/lib/jobCheckVideoSend";

vi.mock("@/lib/csrf", () => ({ withCsrfHeader: async (h: HeadersInit) => h }));
vi.mock("@/lib/jobCheckVideoSend", () => ({ sendJobCheckVideo: vi.fn() }));
vi.mock("@/lib/appCheck", () => ({ withAppCheckHeader: async (h: HeadersInit) => h }));
afterEach(() => {
  window.history.replaceState(null, "", "/");
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const task = "Fold towels and separate stained ones.";
function Panel({ text = task, ready = true, context = " Prior draft.", press = false }) {
  const [advice, setAdvice] = useState<JobAdvice>();
  const { status, run, exampleOnly, video } = useJobReview(ready, ready, text, text, text + context, text, setAdvice);
  if (exampleOnly) return null;
  return <>
    <JobAdvicePanel status={status} clarify={() => {}} run={run} advice={advice} kind="laundry_folding" onKind={() => {}} video={video} />
    {/* The page's own "Check my job" press, for tests that edit the words after a first answer. */}
    {press && <button type="button" onClick={run}>Press check</button>}
  </>;
}
const advance = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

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
  await advance(8999);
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
// video never holds it back. Once the video is read the check runs once more with it.
const VIDEO = "7b0d3f0e-5d0a-4c0e-9d57-0f6a2f1f8a11";
const clip = () => new File(["made-up bytes"], "clip.mp4", { type: "video/mp4" });
const answered = (question: string) => ({ ok: true, json: async () => ({ capability: "fold towels", question }) });
type Sent = Awaited<ReturnType<typeof sendJobCheckVideo>>;
function heldVideo() {
  let finish!: (result: Sent) => void;
  vi.mocked(sendJobCheckVideo).mockReset().mockImplementation((_file, options) => {
    options.onProgress({ phase: "uploading", percent: 40 });
    return new Promise<Sent>(resolve => { finish = resolve; });
  });
  return (result: Sent) => act(async () => { finish(result); });
}

it("answers from the words first, then checks once more with the video when it has been read", async () => {
  await import("@/lib/contactRedaction");
  const finish = heldVideo();
  const request = vi.fn().mockResolvedValueOnce(answered("Which sizes?")).mockResolvedValueOnce(answered("How are they stacked?"));
  vi.stubGlobal("fetch", request);
  const file = clip();
  window.history.replaceState(homeJobCheck(task, file), "", "/post");
  render(<Panel />);
  await vi.waitFor(() => expect(screen.getByText("Which sizes?")).toBeVisible());
  // The first request is exactly the one a press without a video makes.
  expect(JSON.parse(request.mock.calls[0][1].body)).toEqual({ consent: ADVICE_VERSION, task });
  expect(request.mock.calls[0][1].headers["X-Job-Check-Source"]).toBe("home");
  // The video goes up beside it, once, and the page says how far it is.
  expect(sendJobCheckVideo).toHaveBeenCalledTimes(1);
  expect(vi.mocked(sendJobCheckVideo).mock.calls[0][0]).toBe(file);
  expect(screen.getByText("Uploading your video… 40%")).toBeVisible();
  expect(request).toHaveBeenCalledTimes(1);

  await finish({ id: VIDEO });
  await vi.waitFor(() => expect(screen.getByText("How are they stacked?")).toBeVisible());
  expect(request).toHaveBeenCalledTimes(2);
  expect(JSON.parse(request.mock.calls[1][1].body)).toEqual({ consent: ADVICE_VERSION, task, video: VIDEO });
  expect(request.mock.calls[1][1].headers["X-Job-Check-Source"]).toBe("video");
  expect(screen.getByText("This result includes your video.")).toBeVisible();
  expect(screen.queryByText(/Uploading your video/)).toBeNull();
});

it("keeps the answer from the words and says so when the video could not be read", async () => {
  await import("@/lib/contactRedaction");
  const finish = heldVideo();
  const request = vi.fn().mockResolvedValueOnce(answered("Which sizes?"));
  vi.stubGlobal("fetch", request);
  window.history.replaceState(homeJobCheck(task, clip()), "", "/post");
  render(<Panel />);
  await vi.waitFor(() => expect(screen.getByText("Which sizes?")).toBeVisible());
  await finish({ problem: "unread" });
  expect(screen.getByText("We couldn’t read your video. This result uses your description only.")).toBeVisible();
  expect(screen.getByText("Which sizes?")).toBeVisible();
  // No second check, and a later one carries no video.
  expect(request).toHaveBeenCalledTimes(1);
});

it("waits for the first answer before checking with the video, and leaves a changed description to its own press", async () => {
  await import("@/lib/contactRedaction");
  const finish = heldVideo();
  let first!: (value: unknown) => void;
  const request = vi.fn().mockImplementationOnce(() => new Promise(resolve => { first = resolve; })).mockResolvedValueOnce(answered("How are they stacked?"));
  vi.stubGlobal("fetch", request);
  window.history.replaceState(homeJobCheck(task, clip()), "", "/post");
  const view = render(<Panel />);
  await vi.waitFor(() => expect(request).toHaveBeenCalledTimes(1));
  // The video is read while the first check is still out: nothing is sent until that one has answered.
  await finish({ id: VIDEO });
  expect(request).toHaveBeenCalledTimes(1);
  await act(async () => { first(answered("Which sizes?")); });
  await vi.waitFor(() => expect(request).toHaveBeenCalledTimes(2));
  expect(JSON.parse(request.mock.calls[1][1].body).video).toBe(VIDEO);
  view.unmount();

  // The person changed the words while the video was being read: no check runs by itself. Their next press carries it.
  const again = heldVideo();
  const edited = vi.fn().mockResolvedValueOnce(answered("Which sizes?")).mockResolvedValueOnce(answered("What do the folds look like?"));
  vi.stubGlobal("fetch", edited);
  window.history.replaceState(homeJobCheck(task, clip()), "", "/post");
  const second = render(<Panel press />);
  await vi.waitFor(() => expect(edited).toHaveBeenCalledTimes(1));
  await vi.waitFor(() => expect(screen.getByText("Which sizes?")).toBeVisible());
  second.rerender(<Panel press text="Fold bath towels and stack them by size." />);
  await again({ id: VIDEO });
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 400)); });
  expect(edited).toHaveBeenCalledTimes(1);
  expect(screen.getByText("Your video was read. Your next check will include it.")).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "Press check" }));
  await vi.waitFor(() => expect(edited).toHaveBeenCalledTimes(2));
  expect(JSON.parse(edited.mock.calls[1][1].body)).toMatchObject({ task: "Fold bath towels and stack them by size. Prior draft.", video: VIDEO });
  expect(edited.mock.calls[1][1].headers["X-Job-Check-Source"]).toBe("post");
  await vi.waitFor(() => expect(screen.getByText("This result includes your video.")).toBeVisible());
});

it("sends no video for a check this page did not start, and stops a send when the page goes away", async () => {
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
