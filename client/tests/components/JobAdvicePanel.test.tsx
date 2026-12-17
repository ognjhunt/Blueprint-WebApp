import { afterEach, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { JobAdvicePanel } from "@/components/site/JobAdvicePanel";

vi.mock("@/lib/csrf", () => ({ withCsrfHeader: async (h: HeadersInit) => h }));
vi.mock("@/lib/appCheck", () => ({ withAppCheckHeader: async (h: HeadersInit) => h }));
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const task = "Fold towels and separate stained ones.";
const panel = <JobAdvicePanel task={task} description={task} kind="laundry_folding" onKind={() => {}} />;
const advance = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

it("shows progress immediately, reassures only on a slow check and clears the message on timeout and retry", async () => {
  await import("@/lib/contactRedaction");
  vi.useFakeTimers();
  const request = vi.fn().mockImplementationOnce(() => new Promise(() => {}))
    .mockResolvedValueOnce({ ok: true, json: async () => ({ test: "Test the robot folding towels.", question: "Which sizes?" }) });
  vi.stubGlobal("fetch", request);
  render(panel);
  fireEvent.click(screen.getByRole("button", { name: "Check these steps with AI" }));
  const checking = screen.getByRole("button", { name: "Checking the steps…" });
  expect(checking).toBeDisabled();
  expect(checking).toHaveAttribute("aria-busy", "true");
  await advance(3999);
  expect(screen.queryByText(/Still checking/)).toBeNull();
  await advance(1);
  expect(screen.getByText(/Still checking/)).toBeVisible();
  await advance(7000);
  expect(screen.queryByText(/Still checking/)).toBeNull();
  expect(request.mock.calls[0][1].signal.aborted).toBe(true);
  fireEvent.click(screen.getByRole("button", { name: "Try AI again" }));
  await advance(0);
  expect(screen.getByText("Which sizes?")).toBeVisible();
  await advance(11000);
  expect(screen.queryByText(/Still checking|Try AI again/)).toBeNull();
  expect(request).toHaveBeenCalledTimes(2);
});

// 2026-12-17: the home page hands over an example with what its site wants to improve. Untouched, it is still an example
// and no AI check is offered for it; with one word of the visitor's own it is their description.
it("offers no AI check for an untouched example, short or fuller, and offers it once the visitor adds a word", async () => {
  const { JOB_EXAMPLES, fullerTypedExample } = await import("@/lib/jobExamples");
  const check = () => screen.queryByRole("button", { name: "Check these steps with AI" });
  const starter = JOB_EXAMPLES[0].starter;
  const fuller = fullerTypedExample(starter);
  const { rerender } = render(<JobAdvicePanel task={starter} description={starter} kind="packing_kitting" onKind={() => {}} />);
  expect(check()).toBeNull();
  rerender(<JobAdvicePanel task={fuller} description={fuller} kind="packing_kitting" onKind={() => {}} />);
  expect(check()).toBeNull();
  rerender(<JobAdvicePanel task={`${fuller} Daily.`} description={`${fuller} Daily.`} kind="packing_kitting" onKind={() => {}} />);
  expect(check()).not.toBeNull();
});
