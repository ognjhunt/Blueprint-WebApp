import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HeroJobBox } from "@/components/site/HeroJobBox";
import {
  JOB_CHECK_VIDEO_ACCEPT, JOB_CHECK_VIDEO_MAX_BYTES, JOB_CHECK_VIDEO_STATEMENT, VIDEO_TOO_LARGE, VIDEO_TOO_LONG, VIDEO_WRONG_TYPE,
} from "@/lib/jobCheckVideo";
import { takeHomeCheck, takeHomeVideo } from "@/lib/jobLink";
import { videoSeconds } from "@/lib/videoSeconds";

const metrics = vi.hoisted(() => ({ measure: vi.fn() }));
vi.mock("@/lib/visitMetrics", () => metrics);
vi.mock("@/lib/videoSeconds", () => ({ videoSeconds: vi.fn() }));

const box = () => screen.getByRole("textbox", { name: "What does your team do by hand, and what makes it tricky?" });
const picker = () => screen.getByLabelText("Choose a video") as HTMLInputElement;
function clip(name = "packing line.mp4", size = 24_500_000) {
  const file = new File(["made-up bytes"], name, { type: "video/mp4" });
  Object.defineProperty(file, "size", { value: size });
  return file;
}
const choose = (file: File) => act(async () => { fireEvent.change(picker(), { target: { files: [file] } }); });

beforeEach(() => { metrics.measure.mockClear(); vi.mocked(videoSeconds).mockReset().mockResolvedValue(31); });
afterEach(() => {
  window.history.replaceState(null, "", "/");
  vi.unstubAllGlobals();
  vi.useRealTimers();
});
/** The server's answer to "can a video be taken right now?", asked once the page is idle. */
function availability(answer: unknown, ok = true) {
  const request = vi.fn(async () => ({ ok, json: async () => answer }));
  vi.stubGlobal("fetch", request);
  return request;
}
const idle = () => act(async () => { await vi.advanceTimersByTimeAsync(2000); });

it("counts typed words once and keeps examples, filenames and text out of the events", async () => {
  render(<HeroJobBox />);
  fireEvent.click(document.querySelector<HTMLButtonElement>(".hero-starter")!);
  expect(metrics.measure).not.toHaveBeenCalled();
  fireEvent.change(box(), { target: { value: "Stack boxes." } });
  fireEvent.change(box(), { target: { value: "Stack the boxes." } });
  await choose(clip("private.mp4"));
  fireEvent.click(screen.getByRole("button", { name: "Check my job" }));
  expect(metrics.measure.mock.calls).toEqual([["example_edited"], ["job_typing"], ["video_selected"], ["check_clicked"]]);
});

it("restoring text keeps the selected video and does not submit or measure another edit", async () => {
  const task = "We pack jars in cartons, 250 a day.";
  const file = clip();
  render(<HeroJobBox />);
  fireEvent.change(box(), { target: { value: task } });
  await choose(file);
  fireEvent.click(screen.getByRole("button", { name: "Fold towels" }));
  fireEvent.click(screen.getByRole("button", { name: "Restore my text" }));
  expect(box()).toHaveFocus();
  expect(box()).toHaveValue(task);
  expect(window.location.pathname).toBe("/");
  expect(window.history.state?.bpJob).toBeUndefined();
  expect(metrics.measure.mock.calls).toEqual([["job_typing"], ["video_selected"]]);
  fireEvent.click(screen.getByRole("button", { name: "Check my job" }));
  expect(takeHomeCheck()).toBe(task);
  expect(takeHomeVideo()).toBe(file);
});

// A video on the home page's box (owner, 2026-12-20). Optional: the box works exactly as before without one.
describe("the home box's Add video", () => {
  // Owner, 2026-12-21: "can we not put the add video button in the bottom left of the actual text box container (like how
  // tab to fill is bottom right)". It was in the button row, where it looked bad and made the row wrap on a tablet.
  it("sits inside the text box, opens the file picker, and submits nothing itself", () => {
    render(<HeroJobBox />);
    const field = box().parentElement!;
    const add = within(field).getByRole("button", { name: "Add video" });
    expect(add).toHaveAttribute("type", "button");
    expect(add).toHaveClass("hero-box-video");
    // Right after the box in the order things are read and tabbed: the box, its video, then the examples.
    const order = [...document.querySelectorAll(".hero-box textarea, .hero-box button, .hero-box a")];
    expect(order.indexOf(add)).toBe(order.indexOf(box()) + 1);
    expect(order[order.indexOf(add) + 1]).toHaveClass("hero-starter");
    // The button row is the two it always was.
    const row = screen.getByRole("button", { name: "Check my job" }).parentElement!;
    expect([...row.querySelectorAll("button, a")].map(control => control.textContent)).toEqual(["Check my job", "I deploy robots"]);
    // The picker offers the two kinds a phone records, and is not itself a tab stop or a camera request.
    expect(picker()).toHaveAttribute("accept", JOB_CHECK_VIDEO_ACCEPT);
    expect(picker()).toHaveAttribute("tabindex", "-1");
    expect(picker()).not.toHaveAttribute("capture");
    const opened = vi.spyOn(picker(), "click").mockImplementation(() => undefined);
    fireEvent.click(add);
    expect(opened).toHaveBeenCalledTimes(1);
    // Nothing about a video is said until one is chosen.
    expect(screen.queryByText(JOB_CHECK_VIDEO_STATEMENT, { exact: false })).toBeNull();
  });

  it("names the chosen video and says what adding it confirms, and takes it back on Remove video", async () => {
    render(<HeroJobBox />);
    await choose(clip());
    const note = screen.getByText(/^Video added: packing line\.mp4\./);
    expect(note).toHaveTextContent(`Video added: packing line.mp4. ${JOB_CHECK_VIDEO_STATEMENT}`);
    const remove = screen.getByRole("button", { name: "Remove video" });
    expect(remove).toHaveAttribute("aria-describedby", note.id);
    expect(screen.queryByRole("button", { name: "Add video" })).toBeNull();
    fireEvent.click(remove);
    expect(screen.queryByText(/Video added/)).toBeNull();
    expect(screen.getByRole("button", { name: "Add video" })).toBeVisible();
  });

  it("says what to do about a file it cannot take, in place of the note", async () => {
    render(<HeroJobBox />);
    await choose(clip("clip.mp4", JOB_CHECK_VIDEO_MAX_BYTES + 1));
    expect(screen.getByRole("alert")).toHaveTextContent(VIDEO_TOO_LARGE);
    expect(screen.queryByText(/Video added/)).toBeNull();
    await choose(clip("notes.pdf"));
    expect(screen.getByRole("alert")).toHaveTextContent(VIDEO_WRONG_TYPE);
    // A good file clears the message.
    await choose(clip());
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByText(/Video added: packing line\.mp4/)).toBeVisible();
    // Longer than two minutes, as the browser reads it: said before anything is sent.
    vi.mocked(videoSeconds).mockResolvedValue(120.4);
    await choose(clip("long.mov"));
    expect(screen.getByRole("alert")).toHaveTextContent(VIDEO_TOO_LONG);
    expect(screen.queryByText(/Video added/)).toBeNull();
    expect(screen.getByRole("button", { name: "Add video" })).toBeVisible();
  });

  it("keeps a video this browser cannot open: the server measures it", async () => {
    vi.mocked(videoSeconds).mockResolvedValue(null);
    render(<HeroJobBox />);
    await choose(clip("phone.mov"));
    expect(screen.getByText(/Video added: phone\.mov/)).toBeVisible();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("hands the video to the next page with the press, in the page and never in history", async () => {
    render(<HeroJobBox />);
    const file = clip();
    await choose(file);
    fireEvent.change(box(), { target: { value: "Two people pack jars into cartons." } });
    fireEvent.click(screen.getByRole("button", { name: "Check my job" }));
    expect(window.location.pathname).toBe("/post");
    expect(Object.keys(window.history.state).sort()).toEqual(["bpJob", "bpReview", "bpVideo"]);
    expect(takeHomeCheck()).toBe("Two people pack jars into cartons.");
    expect(takeHomeVideo()).toBe(file);
  });

  it("still asks for words when only a video was added, and hands no video over without one", async () => {
    const view = render(<HeroJobBox />);
    await choose(clip());
    fireEvent.click(screen.getByRole("button", { name: "Check my job" }));
    expect(window.location.pathname).toBe("/");
    expect(screen.getByRole("alert")).toBeVisible();
    expect(screen.getByText(/Video added/)).toBeVisible();
    view.unmount();

    render(<HeroJobBox />);
    fireEvent.change(box(), { target: { value: "Two people pack jars into cartons." } });
    fireEvent.click(screen.getByRole("button", { name: "Check my job" }));
    expect(takeHomeCheck()).toBe("Two people pack jars into cartons.");
    expect(takeHomeVideo()).toBeUndefined();
  });

  it("takes the button away when the server says no video can be read right now, and drops a chosen one", async () => {
    vi.useFakeTimers();
    const request = availability({ available: false });
    render(<HeroJobBox />);
    // It is offered from the first draw: asking waits until the page is idle, and nothing moves for a visitor who can use it.
    expect(screen.getByRole("button", { name: "Add video" })).toBeVisible();
    expect(request).not.toHaveBeenCalled();
    await choose(clip());
    expect(screen.getByText(/Video added/)).toBeVisible();
    await idle();
    expect(request).toHaveBeenCalledTimes(1);
    expect(request.mock.calls[0][0]).toBe("/api/public/job-check-video");
    expect(screen.queryByRole("button", { name: /Add video|Remove video/ })).toBeNull();
    expect(screen.queryByText(/Video added/)).toBeNull();
    expect(screen.queryByLabelText("Choose a video")).toBeNull();
    // The rest of the row is as it was.
    expect(screen.getByRole("button", { name: "Check my job" })).toBeVisible();
    expect(screen.getByRole("link", { name: "I deploy robots" })).toBeVisible();
  });

  it.each([
    ["says yes", { available: true }, true],
    ["answers something else", { items: [] }, true],
    ["fails", null, false],
  ])("keeps the button when the server %s", async (_name, answer, ok) => {
    vi.useFakeTimers();
    availability(answer, ok);
    render(<HeroJobBox />);
    await idle();
    expect(screen.getByRole("button", { name: "Add video" })).toBeVisible();
  });
});
