/**
 * Three downloads and a token read stood between "Check my job" and the check leaving. The page now starts fetching what
 * the press needs when the home box is first focused, and sends the check with the token it already holds.
 */
import { afterEach, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { JobAdvicePanel, useJobReview } from "@/components/site/JobAdvicePanel";
import { HeroJobBox } from "@/components/site/HeroJobBox";
import type { JobAdvice } from "@/lib/jobAdvice";

const loaded = vi.hoisted(() => ({ post: false, redaction: false }));
vi.mock("@/pages/PostJob", () => { loaded.post = true; return { default: () => null }; });
vi.mock("@/lib/contactRedaction", async (original) => { loaded.redaction = true; return original(); });
vi.mock("@/lib/visitMetrics", () => ({ measure: vi.fn(), measurementHeaders: () => ({}), measureResponse: vi.fn() }));
vi.mock("@/lib/appCheck", () => ({ withAppCheckHeader: async (h: HeadersInit) => h }));
afterEach(() => vi.unstubAllGlobals());

it("starts fetching the form and the screen when the home box is first focused, not before", async () => {
  render(<HeroJobBox />);
  expect(loaded).toEqual({ post: false, redaction: false });
  fireEvent.focus(screen.getByRole("textbox"));
  await vi.waitFor(() => expect(loaded).toEqual({ post: true, redaction: true }));
});

function Panel() {
  const [advice, setAdvice] = useState<JobAdvice>();
  const text = "Fold towels and separate stained ones.";
  const { status, run } = useJobReview(true, true, text, text, text, text, setAdvice, text);
  return <JobAdvicePanel status={status} clarify={() => {}} run={run} advice={advice} kind={null} onKind={() => {}} />;
}
const json = (status: number, body: object) => ({ ok: status < 300, status, json: async () => body });

it("sends the check with the token already read, and reads a new one only when the server refuses it", async () => {
  let token = 0;
  const calls: string[] = [];
  const refusals = [403];
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    calls.push(url === "/api/csrf" ? url : `${url} ${(init!.headers as Record<string, string>)["X-CSRF-Token"]}`);
    if (url === "/api/csrf") return json(200, { csrfToken: `token-${++token}` });
    return refusals.length ? json(refusals.pop()!, {}) : json(200, { capability: "fold towels", question: "Which sizes?" });
  }));
  const { getCsrfToken } = await import("@/lib/csrf");
  await getCsrfToken();
  calls.length = 0;
  render(<Panel />);
  fireEvent.click(screen.getByRole("button", { name: "Check my job" }));
  expect(await screen.findByText("Which sizes?")).toBeVisible();
  expect(calls).toEqual(["/api/job-check token-1", "/api/csrf", "/api/job-check token-2"]);
});

it("asks no second time when the second send is refused too", async () => {
  const calls: string[] = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    calls.push(url);
    return url === "/api/csrf" ? json(200, { csrfToken: "t" }) : json(403, {});
  }));
  render(<Panel />);
  fireEvent.click(screen.getByRole("button", { name: "Check my job" }));
  expect(await screen.findByRole("button", { name: "Try again" })).toBeVisible();
  expect(calls.filter(url => url === "/api/job-check")).toHaveLength(2);
});
