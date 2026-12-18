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
function Panel({ text = task, ready = true, context = " Prior draft." }) {
  const [advice, setAdvice] = useState<JobAdvice>();
  const { status, run, exampleOnly } = useJobReview(ready, ready, text, text, text + context, text, setAdvice);
  if (exampleOnly) return null;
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
