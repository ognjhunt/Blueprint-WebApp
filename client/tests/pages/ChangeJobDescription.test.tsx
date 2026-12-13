/**
 * Owner, 2026-11-30 (friction audit S-4): "Change my job description" on a job posted from its description opens the one
 * box the described job's page uses to reword its sentence, saved with "Save", and never asks "Your name". The other
 * questions stay on the job page's quick questions.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import SelfCaptureUpload from "@/pages/SelfCaptureUpload";
import { loadJobPageLaterSections } from "@/components/site/jobPageLaterSections";

const TOKEN = "tok-change-job";
vi.mock("wouter", () => ({ useRoute: () => [true, { token: "tok-change-job" }], useLocation: () => ["/capture-upload/test", vi.fn()] }));
vi.mock("@/lib/csrf", () => ({ withCsrfHeader: async (headers: Record<string, string>) => ({ ...headers, "x-csrf-token": "t" }) }));

const posts: Array<{ url: string; body: any }> = [];
function describedFetch() {
  return vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    if (init?.method === "POST") {
      posts.push({ url, body: init.body ? JSON.parse(String(init.body)) : null });
      return Promise.resolve({ ok: true, json: async () => ({ ok: true }) });
    }
    if (url.endsWith(`/api/self-capture/uploads/${TOKEN}/status`)) return Promise.resolve({ ok: true, json: async () => ({ ok: true,
      state: "held", recordingConsentAvailable: true, accepts: ["mov", "mp4"], holdReason: "recording_consent_required",
      detail: "Confirm recording permission before adding footage.", blockers: [], openQuestions: [] }) });
    if (url === `/api/site-task-brief/${TOKEN}`) return Promise.resolve({ ok: true, json: async () => ({ ready: true, scope: "owner",
      brief: { summary: "Stack cartons onto the pallet", captureMode: "self_capture", proposed: [], unresolved: [],
        confirmedAtIso: "2026-11-29T10:00:00Z", confirmedBy: "site-job-0123", confirmedAtSubmission: true } }) });
    if (url === `/api/site-task-brief/${TOKEN}/status`) return Promise.resolve({ ok: true, json: async () => ({ ok: true, scope: "owner",
      captureReceived: false, answer: null, jobFacts: null,
      status: { decision: "record", headline: "A recording is the next step.", operatorAction: null, missingViews: [], nextUpdateIso: null },
      companyStatus: { descriptionOnly: true, taskFamily: "Palletizing", sharing: { state: "visible", sharedAtIso: "2026-11-29T10:00:00Z" },
        described: { posted: true, listed: true, askers: 0 } } }) });
    return Promise.resolve({ ok: true, json: async () => ({ ok: true, ready: false }) });
  });
}

beforeEach(() => { posts.length = 0; });
afterEach(() => { vi.unstubAllGlobals(); window.history.replaceState(null, "", "/"); });

// The later sections' code first: these tests check what the page shows, not when its code downloads, which has its own test.
beforeAll(() => loadJobPageLaterSections());

describe("Change my job description on a job posted from its description", () => {
  it("is the one description box, saved with Save, asking no name and none of the older editor's questions", async () => {
    vi.stubGlobal("fetch", describedFetch());
    render(<SelfCaptureUpload />);
    await screen.findByTestId("described-job");
    fireEvent.click(screen.getByRole("button", { name: /^Job settings/ }));
    const settings = await screen.findByRole("list", { name: "Job settings" });
    const editor = within(settings).getByText("Change my job description", { selector: "summary" }).closest("details")!;
    fireEvent.click(within(editor).getByText("Change my job description", { selector: "summary" }));
    const box = within(editor).getByRole("textbox", { name: "Describe the job" });
    expect(box).toHaveValue("Stack cartons onto the pallet");
    expect(within(editor).queryByLabelText(/Your name/)).toBeNull();
    expect(within(editor).queryByText(/minimum success rate|cycle time|Save to my account/i)).toBeNull();
    expect(within(editor).getAllByRole("textbox")).toHaveLength(1);
    fireEvent.change(box, { target: { value: "Stack the sealed cartons onto the pallet" } });
    fireEvent.click(within(editor).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(posts).toHaveLength(1));
    expect(posts[0]).toEqual({ url: `/api/site-task-brief/${TOKEN}/confirm`,
      body: { confirmedBy: "site", summary: "Stack the sealed cartons onto the pallet" } });
    expect(await within(editor).findByText("Saved.")).toBeVisible();
  });
});
