/**
 * Task 16, fix round 1: on a described job's page the "We read" row (in the quick questions) and the site facts block both
 * show an answer read from the description. A tap in the site facts block reads the job again at once, so the row above it
 * never keeps the old answer until the next poll.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import SelfCaptureUpload from "@/pages/SelfCaptureUpload";

const TOKEN = "tok-site-facts";
vi.mock("wouter", () => ({ useRoute: () => [true, { token: "tok-site-facts" }], useLocation: () => ["/capture-upload/test", vi.fn()] }));
vi.mock("@/lib/csrf", () => ({ withCsrfHeader: async (headers: Record<string, string>) => ({ ...headers, "x-csrf-token": "t" }) }));

const SHARED = { state: "visible", sharedAtIso: "2026-11-29T10:00:00.000Z" };
const READ = { power: "higher_voltage", fromDescription: { power: "240 V at the cell" }, updatedAtIso: "2026-12-09T10:00:00.000Z" };
const TAPPED = { power: "wall_outlet", updatedAtIso: "2026-12-09T10:05:00.000Z" };

function describedFetch() {
  let facts: Record<string, unknown> = READ;
  return vi.fn((input: RequestInfo | URL) => {
    const url = String(input);
    if (url.endsWith(`/api/self-capture/uploads/${TOKEN}/status`)) return Promise.resolve({ ok: true, json: async () => ({ ok: true,
      state: "held", recordingConsentAvailable: true, accepts: ["mov", "mp4"], holdReason: "recording_consent_required",
      detail: "Confirm recording permission before adding footage.", blockers: [], openQuestions: [] }) });
    if (url === `/api/site-task-brief/${TOKEN}`) return Promise.resolve({ ok: true, json: async () => ({ ready: true, scope: "owner",
      brief: { summary: "Weld brackets at the cell. We have 240 V at the cell.", captureMode: "self_capture", proposed: [], unresolved: [],
        confirmedAtIso: "2026-11-29T10:00:00Z" } }) });
    if (url === `/api/site-task-brief/${TOKEN}/status`) return Promise.resolve({ ok: true, json: async () => ({ ok: true, scope: "owner",
      captureReceived: false, answer: null, jobFacts: facts,
      status: { decision: "record", headline: "A recording is the next step.", operatorAction: null, missingViews: [], nextUpdateIso: null },
      companyStatus: { descriptionOnly: true, taskFamily: "Other", sharing: SHARED, described: { posted: true, listed: true, askers: 0 } } }) });
    if (url === `/api/job-facts/${TOKEN}`) {
      facts = TAPPED;
      return Promise.resolve(new Response(JSON.stringify({ ok: true, jobFacts: TAPPED }), { status: 200 }));
    }
    return Promise.resolve({ ok: true, json: async () => ({ ok: true, ready: false }) });
  });
}

const DESKTOP_UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/126.0 Safari/537.36";
beforeEach(() => { Object.defineProperty(window.navigator, "userAgent", { value: DESKTOP_UA, configurable: true }); });
afterEach(() => { vi.unstubAllGlobals(); window.history.replaceState(null, "", "/"); });

describe("a tap in the site facts block", () => {
  it("reads the job again at once, so the We read row shows the new answer", async () => {
    const fetchMock = describedFetch();
    vi.stubGlobal("fetch", fetchMock);
    render(<SelfCaptureUpload />);
    const weRead = await screen.findByTestId("we-read");
    expect(within(weRead).getByText(/Higher-voltage power too/)).toBeVisible();
    const block = await screen.findByTestId("site-facts");
    const power = within(block).getByRole("group", { name: "What power is near the work?" });
    expect(within(power).getByText("Read from your description: \"240 V at the cell\"")).toBeVisible();
    const statusReads = () => fetchMock.mock.calls.filter(([url]) => String(url) === `/api/site-task-brief/${TOKEN}/status`).length;
    const before = statusReads();
    fireEvent.click(within(power).getByRole("button", { name: "Ordinary wall outlets" }));
    await waitFor(() => expect(statusReads()).toBeGreaterThan(before));
    await waitFor(() => expect(screen.queryByTestId("we-read")).toBeNull());
  });
});
