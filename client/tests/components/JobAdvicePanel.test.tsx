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
