import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { JobDatesEditor } from "@/components/site/JobDatesFields";
import { OwnerRecordingWithdrawal } from "@/components/site/OwnerRecordingWithdrawal";
import { JOB_DATES_NOT_SAVED } from "@/lib/jobDates";
import { messageOf } from "@/lib/messageOf";

vi.mock("@/lib/csrf", () => ({ withCsrfHeader: async (headers: Record<string, string>) => headers }));
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it("shows the written sentence, not the browser's, when the connection drops", async () => {
  vi.stubGlobal("fetch", vi.fn(async (_url: string, init?: RequestInit) => {
    if (init?.method === "POST") throw new TypeError("Failed to fetch");
    return new Response(JSON.stringify({ ok: true, withdrawal: null }));
  }));
  render(<><JobDatesEditor token="t" initial={null} /><OwnerRecordingWithdrawal token="t" open /></>);
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  fireEvent.click(await screen.findByRole("button", { name: "Yes, stop using my video" }));
  await vi.waitFor(() => expect(screen.getAllByRole("alert").map(alert => alert.textContent))
    .toEqual([JOB_DATES_NOT_SAVED, "We could not confirm your withdrawal. Try again shortly."]));
});

it("keeps a refusal's own words and drops the browser's", () => {
  expect(messageOf(new Error("The end date is before the start date."), "x")).toBe("The end date is before the start date.");
  for (const cause of [new TypeError("Load failed"), new SyntaxError("Unexpected token <"), new DOMException("The operation timed out.", "TimeoutError"), "no"]) {
    expect(messageOf(cause, "x")).toBe("x");
  }
});
