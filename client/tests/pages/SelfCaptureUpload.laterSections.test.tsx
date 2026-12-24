/**
 * The site's job page downloads the sections a visit seldom shows only when it shows one (c47, 2026-12-13;
 * `jobPageLaterSections.ts`): on a phone's first visit they were ~27 kB of ~300 kB, downloaded with the page.
 *
 * - The page's first view imports none of their modules.
 * - A status that shows one draws it with the status, in the same frame: never a frame of the new status without it, and
 *   never the route's loading screen (the `Suspense` fallback around every page).
 * - Once the job has shown, the rest are fetched at idle, so a later press does not wait.
 */
import { Suspense } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import SelfCaptureUpload from "@/pages/SelfCaptureUpload";
import { setSimulationOnForTests } from "@/lib/simulationRequest";

// The simulation's own page parts: it is switched off by default (owner, 2026-12-24).
setSimulationOnForTests(true);

const TOKEN = "tok-later-sections";
vi.mock("wouter", () => ({ useRoute: () => [true, { token: "tok-later-sections" }], useLocation: () => ["/capture-upload/test", vi.fn()] }));

/** The modules each later section is in, and the modules only they import: each records when it is first imported. */
const imported = vi.hoisted(() => new Set<string>());
const LATER_MODULES = ["TaskBriefReview", "TaskClarification", "TaskTargetChoice", "TextAlertsRow", "LostLinkByPhone", "SiteVisit",
  "FinalTerms", "DeploymentRecord", "FinalTermsCompany", "ProofCode", "CompanyProfile",
  // c53: what the first visit to a freshly posted job does not draw (`jobPageLaterSections.ts`).
  "SuccessThresholds", "TaskDestinationChoice", "SiteAnswerDetails"];
vi.mock("@/components/site/TaskBriefReview", async (original) => { imported.add("TaskBriefReview"); return original(); });
vi.mock("@/components/site/TaskClarification", async (original) => { imported.add("TaskClarification"); return original(); });
vi.mock("@/components/site/TaskTargetChoice", async (original) => { imported.add("TaskTargetChoice"); return original(); });
vi.mock("@/components/site/TextAlertsRow", async (original) => { imported.add("TextAlertsRow"); return original(); });
vi.mock("@/components/site/LostLinkByPhone", async (original) => { imported.add("LostLinkByPhone"); return original(); });
vi.mock("@/components/site/SiteVisit", async (original) => { imported.add("SiteVisit"); return original(); });
vi.mock("@/components/site/FinalTerms", async (original) => { imported.add("FinalTerms"); return original(); });
vi.mock("@/components/site/DeploymentRecord", async (original) => { imported.add("DeploymentRecord"); return original(); });
vi.mock("@/components/site/FinalTermsCompany", async (original) => { imported.add("FinalTermsCompany"); return original(); });
vi.mock("@/components/site/ProofCode", async (original) => { imported.add("ProofCode"); return original(); });
vi.mock("@/components/site/CompanyProfile", async (original) => { imported.add("CompanyProfile"); return original(); });
vi.mock("@/components/site/SuccessThresholds", async (original) => { imported.add("SuccessThresholds"); return original(); });
vi.mock("@/components/site/TaskDestinationChoice", async (original) => { imported.add("TaskDestinationChoice"); return original(); });
vi.mock("@/components/site/SiteAnswerDetails", async (original) => { imported.add("SiteAnswerDetails"); return original(); });

/** The page's idle work, held here so each test decides when it runs. */
const idle = vi.hoisted(() => ({ tasks: [] as Array<() => void> }));
vi.mock("@/lib/idleTask", () => ({
  scheduleIdleTask: (task: () => void) => { idle.tasks.push(task); return () => undefined; },
  schedulePostLoadIdleTask: (task: () => void) => { idle.tasks.push(task); return () => undefined; },
}));

const DESKTOP_UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/126.0 Safari/537.36";
beforeEach(() => { Object.defineProperty(window.navigator, "userAgent", { value: DESKTOP_UA, configurable: true }); });
afterEach(() => { vi.unstubAllGlobals(); window.history.replaceState(null, "", "/"); });

const answer = (body: unknown) => Promise.resolve({ ok: true, json: async () => body });
const SHARED = { state: "visible", sharedAtIso: "2026-12-01T10:00:00.000Z" };
const applied = { kind: "answered", alias: "F", atIso: "2026-12-01T11:10:00.000Z", state: "interested", canIntroduce: true,
  applicant: { name: "Fir Robotics", website: "https://fir.example" }, reason: "We move cartons like these at two sites." };

/** A described job, posted, with one company's application: the first view after the emailed link. */
function describedJob() {
  return vi.fn((input: RequestInfo | URL) => {
    const url = String(input);
    if (url === `/api/self-capture/uploads/${TOKEN}/status`) return answer({ ok: true, state: "held", recordingConsentAvailable: true,
      accepts: ["mov", "mp4"], holdReason: "recording_consent_required", detail: "Confirm recording permission before adding footage.",
      blockers: [], openQuestions: [] });
    if (url === `/api/site-task-brief/${TOKEN}`) return answer({ ready: true, scope: "owner", brief: { summary: "Stack sealed cartons onto the pallet",
      captureMode: "self_capture", proposed: [], unresolved: [], confirmedAtIso: "2026-12-01T10:00:00Z", confirmedAtSubmission: true } });
    if (url === `/api/site-task-brief/${TOKEN}/status`) return answer({ ok: true, scope: "owner", captureReceived: false, answer: null,
      jobFacts: null, robotKinds: [],
      status: { decision: "record", headline: "A recording is the next step.", operatorAction: null, missingViews: [], nextUpdateIso: null },
      companyStatus: { descriptionOnly: true, taskFamily: "Palletizing", sharing: SHARED, described: { posted: true, listed: true, askers: 0 },
        companies: { interested: true, entries: [applied] } } });
    return answer({ ok: true, ready: false });
  });
}

/** The object the simulation asks the site to check: a later section of a job with a video. */
const TARGET_CHOICE = { questionDigest: `sha256:${"a".repeat(64)}`, semanticLabel: "carton", guessedCandidateId: "c1",
  candidates: [{ id: "c1", label: "the brown carton", referenceTimeMs: 4000 }, { id: "c2", label: "the pallet", referenceTimeMs: null }] };
const HEADLINE = "We have your recording.";

/** A job with its video saved, whose status asks the site to check the object. */
function videoJobAskingTheObject() {
  return vi.fn((input: RequestInfo | URL) => {
    const url = String(input);
    if (url === `/api/self-capture/uploads/${TOKEN}/status`) return answer({ ok: true, state: "open", accepts: ["mov", "mp4"],
      captureReceived: true, uploadState: "processing_ready" });
    if (url === `/api/site-task-brief/${TOKEN}`) return answer({ ready: true, scope: "owner", brief: { summary: "Move cartons onto the pallet.",
      captureMode: "self_capture", proposed: [], unresolved: [], confirmedAtIso: "2026-12-01T10:00:00Z" } });
    if (url === `/api/site-task-brief/${TOKEN}/status`) return answer({ ok: true, scope: "owner", captureReceived: true, answer: null,
      targetChoice: TARGET_CHOICE,
      status: { decision: "footage_received", headline: HEADLINE, operatorAction: "Nothing is needed from you.", outcome: null,
        missingViews: [], nextUpdateIso: null } });
    return answer({ ok: true, ready: false });
  });
}

describe("the site's job page downloads its seldom-shown sections only when it shows one (c47)", () => {
  it("imports none of them for its first view, the job and a company's application", async () => {
    // Importing the page (above) loaded its whole static graph.
    expect([...imported]).toEqual([]);
    vi.stubGlobal("fetch", describedJob());
    render(<SelfCaptureUpload />);
    const page = await screen.findByTestId("described-job");
    const applicants = await within(page).findByRole("region", { name: "Applicants" });
    expect(within(applicants).getByRole("heading", { name: "Fir Robotics" })).toBeVisible();
    expect(within(applicants).getByRole("button", { name: "Accept" })).toBeVisible();
    expect([...imported]).toEqual([]);
    // The rest waits for idle, after the job has shown.
    expect(idle.tasks.length).toBeGreaterThan(0);
  });

  it("draws a section its status shows in the status's own frame: never a frame without it, never the loading screen", async () => {
    expect(imported.has("TaskTargetChoice")).toBe(false);
    const frames: string[] = [];
    const observer = new MutationObserver(() => frames.push(document.body.textContent ?? ""));
    observer.observe(document.body, { childList: true, subtree: true, characterData: true });
    vi.stubGlobal("fetch", videoJobAskingTheObject());
    render(<Suspense fallback={<p>Loading the page…</p>}><SelfCaptureUpload /></Suspense>);
    const choice = await screen.findByRole("region", { name: "Object selection" });
    expect(within(choice).getByText(/The object we used: the brown carton\./)).toBeVisible();
    expect(screen.getByText(HEADLINE)).toBeVisible();
    observer.disconnect();
    expect(imported.has("TaskTargetChoice")).toBe(true);
    // Until the section's code was in, the page held the screen it had; then it drew the status and the section together.
    expect(frames.length).toBeGreaterThan(0);
    expect(frames.filter(frame => frame.includes(HEADLINE) && !frame.includes("The object we used: the brown carton"))).toEqual([]);
    expect(frames.filter(frame => frame.includes("Loading the page…"))).toEqual([]);
  });

  it("fetches the rest at idle once the job has shown", async () => {
    expect(idle.tasks.length).toBeGreaterThan(0);
    for (const task of idle.tasks.splice(0)) task();
    await waitFor(() => expect([...imported].sort()).toEqual([...LATER_MODULES].sort()));
  });
});
