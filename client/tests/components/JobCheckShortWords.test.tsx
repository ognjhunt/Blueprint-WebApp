/**
 * One short work word ("Packing") was refused with the sentence about contact details, and nothing was sent. Length is not a
 * privacy rule: a word of three letters or more is checked, and anything shorter is asked for more words.
 */
import { afterEach, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { JobAdvicePanel, useJobReview } from "@/components/site/JobAdvicePanel";
import { HeroJobBox } from "@/components/site/HeroJobBox";
import { jobFromHandoff } from "@/lib/jobLink";
import { containsContactDetails } from "@/lib/contactRedaction";
import { enoughToCheck, type JobAdvice } from "@/lib/jobAdvice";
import { JOB_CHECK_NEEDS_WORDS } from "@/lib/publicCopy";

vi.mock("@/lib/visitMetrics", () => ({ measure: vi.fn(), measurementHeaders: () => ({}), measureResponse: vi.fn() }));
vi.mock("@/lib/csrf", () => ({ withCsrfHeader: async (h: HeadersInit) => h, getCsrfToken: async () => "t", warmCsrfToken: () => {} }));
vi.mock("@/lib/appCheck", () => ({ withAppCheckHeader: async (h: HeadersInit) => h }));
afterEach(() => { window.history.replaceState(null, "", "/"); vi.unstubAllGlobals(); });

function Panel({ text }: { text: string }) {
  const [advice, setAdvice] = useState<JobAdvice>();
  const { status, run } = useJobReview(true, true, text, text, text, text, setAdvice, text);
  return <JobAdvicePanel status={status} run={run} advice={advice} kind={null} onKind={() => {}} />;
}

it.each(["Packing", "Welding", "Sewing", "Laundry", "Folding"])("checks the one word %s", async word => {
  const request = vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ capability: "do it", question: "Which step?" }) }));
  vi.stubGlobal("fetch", request);
  render(<Panel text={word} />);
  fireEvent.click(screen.getByRole("button", { name: "Check my job" }));
  expect(await screen.findByText(/whether a robot can do it/)).toBeVisible();
  expect(request).toHaveBeenCalledTimes(1);
  expect(screen.queryByText(/contact details/)).toBeNull();
});

it.each(["ab", "12345", "折叠毛巾"])("asks for more words, not for contact details to be removed: %s", async words => {
  expect(enoughToCheck(words)).toBe(false);
  expect(containsContactDetails(words)).toBe(false);
  const request = vi.fn();
  vi.stubGlobal("fetch", request);
  render(<Panel text={words} />);
  fireEvent.click(screen.getByRole("button", { name: "Check my job" }));
  expect(await screen.findByText(JOB_CHECK_NEEDS_WORDS)).toBeVisible();
  expect(screen.queryByText(/contact details/)).toBeNull();
  expect(request).not.toHaveBeenCalled();
});

it("keeps a number to reach someone at under the contact sentence, however few its letters", async () => {
  const request = vi.fn();
  vi.stubGlobal("fetch", request);
  render(<Panel text="555-222-9111" />);
  fireEvent.click(screen.getByRole("button", { name: "Check my job" }));
  expect(await screen.findByText(/contact details/)).toBeVisible();
  expect(request).not.toHaveBeenCalled();
});

it("stays on the home page for too few letters, says so under the box, and goes once there are enough", () => {
  render(<HeroJobBox />);
  const box = screen.getByRole("textbox");
  const press = screen.getByRole("button", { name: "Check my job" });
  fireEvent.change(box, { target: { value: "ab" } });
  fireEvent.click(press);
  expect(window.location.pathname).toBe("/");
  expect(jobFromHandoff()).toBeNull();
  expect(box).toHaveFocus();
  expect(screen.getByRole("alert")).toHaveTextContent(JOB_CHECK_NEEDS_WORDS);
  expect(box).toHaveAttribute("aria-invalid", "true");
  fireEvent.change(box, { target: { value: "Packing" } });
  expect(screen.queryByRole("alert")).toBeNull();
  fireEvent.click(press);
  expect(jobFromHandoff()).toBe("Packing");
});
