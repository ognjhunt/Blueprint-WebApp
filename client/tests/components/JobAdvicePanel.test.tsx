import { afterEach, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { JobAdvicePanel, useJobReview } from "@/components/site/JobAdvicePanel";
import { homeJobCheck } from "@/lib/jobLink";
import type { JobAdvice } from "@/lib/jobAdvice";

vi.mock("@/lib/csrf", () => ({ withCsrfHeader: async (h: HeadersInit) => h }));
vi.mock("@/lib/appCheck", () => ({ withAppCheckHeader: async (h: HeadersInit) => h }));
afterEach(() => {
  window.history.replaceState(null, "", "/");
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const task = "Fold towels and separate stained ones.";
function Panel({ text = task, ready = true }) {
  const [advice, setAdvice] = useState<JobAdvice>();
  const { status, run } = useJobReview(ready, ready, text, text, text + " Prior draft.", text, setAdvice);
  return <JobAdvicePanel status={status} clarify={() => {}} run={run} advice={advice} kind="laundry_folding" onKind={() => {}} />;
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
  await advance(7000);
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
