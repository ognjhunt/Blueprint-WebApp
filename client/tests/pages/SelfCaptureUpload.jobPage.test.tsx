/**
 * The site's own job page, redesigned (owner, 2026-12-01: "we don't need to tell them everything — seems like some of the
 * info should be internal only/private"; "Where are visuals??"; "Overall UI of these screens can be improved/standardized").
 *
 * - Fullshift's counts never reach the page: how many companies the job was sent to, how many opened it, how many answered,
 *   and "Posted for approved deployment companies". Every response stays: who will take the job, who will not, and why.
 * - The job's picture sits in its header card beside "Your job": the same `TaskThumbnail` companies see, which for a job
 *   with no video or simulation picture is the line drawing of its kind, labelled as an illustration, never a site photo.
 * - Where the job stands is said in that header card, once; the posting flow's three-step line is not on the job page.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import SelfCaptureUpload, { STATUS_READ_FAILED, STATUS_READ_RETRY } from "@/pages/SelfCaptureUpload";
import { loadJobPageLaterSections } from "@/components/site/jobPageLaterSections";
import { readyAnswer, serverOutlookFor } from "../fixtures/siteAnswer";
import { projectSimulationProof } from "@/lib/simulationProof";

const TOKEN = "tok-job-page";
vi.mock("wouter", () => ({ useRoute: () => [true, { token: "tok-job-page" }], useLocation: () => ["/capture-upload/test", vi.fn()] }));

const SHARED = { state: "visible", sharedAtIso: "2026-11-29T10:00:00.000Z" };
/** Fullshift's own counts, as the server's read may still carry them: none may show. */
const COUNTED = { sent: { count: 7, firstAtIso: "2026-11-29T10:00:00.000Z" }, views: 5 };
const declined = { kind: "answered", alias: "O", atIso: "2026-11-29T10:50:00.000Z", state: "declined", reason: "Not in Texas this year.",
  applicant: { name: "Oak Robotics", website: "https://oak.example" } };
const applied = { kind: "answered", alias: "F", atIso: "2026-11-29T11:10:00.000Z", state: "interested", canIntroduce: true,
  applicant: { name: "Fir Robotics", website: "https://fir.example" }, reason: "We move cartons like these at two sites." };
const handSend = { kind: "sent", alias: "Company C", atIso: "2026-11-29T10:20:00.000Z" };
const INTERNAL = /Viewed by|\b\d+ responses?\b|Sent to|7 approved|approved compan(y|ies); waiting|Posted for approved deployment companies/;

const DESKTOP_UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/126.0 Safari/537.36";
beforeEach(() => { Object.defineProperty(window.navigator, "userAgent", { value: DESKTOP_UA, configurable: true }); });
afterEach(() => { vi.unstubAllGlobals(); window.history.replaceState(null, "", "/"); });

// The later sections' code first: these tests check what the page shows, not when its code downloads, which has its own test.
beforeAll(() => loadJobPageLaterSections());

/** A described job (no video) as its owner link reads it. */
function describedFetch(companyStatus: Record<string, unknown>, extra: Record<string, unknown> = {}) {
  return vi.fn((input: RequestInfo | URL) => {
    const url = String(input);
    if (url.endsWith(`/api/self-capture/uploads/${TOKEN}/status`)) return Promise.resolve({ ok: true, json: async () => ({ ok: true,
      state: "held", recordingConsentAvailable: true, accepts: ["mov", "mp4"], holdReason: "recording_consent_required",
      detail: "Confirm recording permission before adding footage.", blockers: [], openQuestions: [] }) });
    if (url === `/api/site-task-brief/${TOKEN}`) return Promise.resolve({ ok: true, json: async () => ({ ready: true, scope: "owner",
      brief: { summary: "Stack sealed cartons onto the pallet", captureMode: "self_capture", proposed: [], unresolved: [], confirmedAtIso: "2026-11-29T10:00:00Z" } }) });
    if (url === `/api/site-task-brief/${TOKEN}/status`) return Promise.resolve({ ok: true, json: async () => ({ ok: true, scope: "owner",
      captureReceived: false, answer: null, jobFacts: null,
      status: { decision: "record", headline: "A recording is the next step.", operatorAction: null, missingViews: [], nextUpdateIso: null },
      companyStatus: { descriptionOnly: true, taskFamily: "Palletizing", sharing: SHARED, described: { posted: true, listed: true, askers: 0 },
        companiesRead: { sentence: { text: "Stack sealed cartons onto the pallet" } }, ...companyStatus }, ...extra }) });
    return Promise.resolve({ ok: true, json: async () => ({ ok: true, ready: false }) });
  });
}

/** A job with a video and its first look, as its owner link reads it. */
function answerFetch(companies: unknown) {
  const answer = { ...readyAnswer, sharing: SHARED, companies };
  return vi.fn((input: RequestInfo | URL) => {
    const url = String(input);
    if (url.endsWith(`/api/self-capture/uploads/${TOKEN}/status`)) return Promise.resolve({ ok: true, json: async () => ({
      ok: true, state: "open", accepts: ["mov", "mp4"], captureReceived: true, uploadState: "processing_ready" }) });
    if (url === `/api/site-task-brief/${TOKEN}/status`) return Promise.resolve({ ok: true, json: async () => ({
      scope: "owner", captureReceived: true, answer, outlook: serverOutlookFor(answer as never, projectSimulationProof({ evaluation: [], pick: null })),
      status: { decision: "footage_received", headline: "We have your recording.", operatorAction: null, outcome: null, missingViews: [], nextUpdateIso: null },
      companyStatus: { sharing: SHARED, descriptionOnly: false, companies } }) });
    if (url === `/api/site-task-brief/${TOKEN}`) return Promise.resolve({ ok: true, json: async () => ({ ready: true, scope: "owner", brief: {
      summary: "Move cartons from the end of the conveyor onto the pallet.", captureMode: "self_capture", proposed: [], unresolved: [], confirmedAtIso: null } }) });
    return Promise.resolve({ ok: true, json: async () => ({ ok: true, ready: false }) });
  });
}

describe("the site's job page keeps Fullshift's counts to itself (owner, 2026-12-01)", () => {
  it("a described job with no response yet: the tracker and one short line, no count", async () => {
    vi.stubGlobal("fetch", describedFetch({ companies: { interested: false, entries: [], ...COUNTED } }));
    render(<SelfCaptureUpload />);
    const page = await screen.findByTestId("described-job");
    const applicants = await within(page).findByRole("region", { name: "Applicants" });
    // The steps in the page's "Job progress" column (Bench, 2026-12-11); the line under them stays under Applicants.
    expect(within(page).getByRole("complementary", { name: "Job progress" }).querySelector("ol")).toBe(within(page).getByRole("list", { name: "Where your job stands" }));
    expect(within(page).getByRole("list", { name: "Where your job stands" })).toBeVisible();
    expect(within(applicants).getByText("No responses yet.")).toBeVisible();
    expect(page.textContent).not.toMatch(INTERNAL);
  });

  it("a described job with responses: every response and its reason, and still no count", async () => {
    vi.stubGlobal("fetch", describedFetch({ companies: { interested: true, entries: [handSend, declined, applied], ...COUNTED } }));
    render(<SelfCaptureUpload />);
    const page = await screen.findByTestId("described-job");
    const applicants = await within(page).findByRole("region", { name: "Applicants" });
    // Who will take the job, who will not, and why.
    expect(within(applicants).getByRole("heading", { name: "Fir Robotics" })).toBeVisible();
    expect(within(applicants).getByRole("heading", { name: "Oak Robotics" })).toBeVisible();
    expect(within(applicants).getByText("In their words: “Not in Texas this year.”")).toBeVisible();
    expect(within(applicants).getByText("In their words: “We move cartons like these at two sites.”")).toBeVisible();
    expect(within(applicants).getByRole("button", { name: "Accept" })).toBeVisible();
    expect(page.textContent).not.toMatch(INTERNAL);
    expect(within(applicants).queryByText("No responses yet.")).toBeNull();
  });

  it("a job with a video: no count either", async () => {
    vi.stubGlobal("fetch", answerFetch({ interested: true, entries: [handSend, declined], ...COUNTED }));
    render(<SelfCaptureUpload />);
    const applicants = await screen.findByRole("region", { name: "Applicants" });
    expect(within(applicants).getByRole("heading", { name: "Oak Robotics" })).toBeVisible();
    expect(document.body.textContent).not.toMatch(INTERNAL);
  });
});

// The posting form asks no robot question (first-yes design, 3 and 11): a new job takes any robot, and Job settings has
// "Kind of robot" for every described job, whether or not anything was ever chosen.
describe("Job settings' Kind of robot", () => {
  it("is there for a described job posted with no robot choice", async () => {
    window.history.replaceState(null, "", "/capture-upload/test#settings");
    // The status route reads a job with no choice as an empty list: any kind of robot.
    vi.stubGlobal("fetch", describedFetch({ companies: { interested: false, entries: [] } }, { robotKinds: [] }));
    render(<SelfCaptureUpload />);
    const settings = await screen.findByRole("list", { name: "Job settings" });
    expect(within(settings).getByText("Kind of robot", { selector: "summary" })).toBeInTheDocument();
  });
});

describe("the site's job page shows the job's picture", () => {
  it("draws the job's kind beside Your job when there is no video, labelled as an illustration, never a site photo", async () => {
    vi.stubGlobal("fetch", describedFetch({ companies: { interested: false, entries: [] } }));
    render(<SelfCaptureUpload />);
    const page = await screen.findByTestId("described-job");
    const header = await within(page).findByTestId("job-header");
    expect(within(header).getByRole("heading", { level: 1, name: "Your job" })).toBeVisible();
    const drawing = within(header).getByRole("img", { name: "Job illustration: palletizing" });
    expect(drawing.tagName.toLowerCase()).toBe("svg");
    expect(drawing).toHaveAttribute("data-kind", "palletizing");
    expect(within(header).getByText("Job illustration · not a site photo")).toBeVisible();
    // No photo of any kind: nothing is fetched or made up for it.
    expect(header.querySelector("img")).toBeNull();
    // It comes before everything else on the page, and the job's status is in the same card.
    expect(page.firstElementChild).toBe(header);
    expect(within(header).getByTestId("described-status")).toHaveTextContent("Live");
  });

  it("draws the kind the job's brief chose, the one companies' cards show, and today's rule for anything not in the list", async () => {
    vi.stubGlobal("fetch", describedFetch({ companies: { interested: false, entries: [] } }, { jobDrawing: "depalletizing" }));
    const { unmount } = render(<SelfCaptureUpload />);
    let header = await within(await screen.findByTestId("described-job")).findByTestId("job-header");
    expect(within(header).getByRole("img", { name: "Job illustration: depalletizing" })).toHaveAttribute("data-kind", "depalletizing");
    unmount();
    vi.stubGlobal("fetch", describedFetch({ companies: { interested: false, entries: [] } }, { jobDrawing: "a photo of the site" }));
    render(<SelfCaptureUpload />);
    header = await within(await screen.findByTestId("described-job")).findByTestId("job-header");
    expect(within(header).getByRole("img", { name: "Job illustration: palletizing" })).toHaveAttribute("data-kind", "palletizing");
  });

  it("drops the posting flow's three steps from the job page, and says Live once", async () => {
    vi.stubGlobal("fetch", describedFetch({ companies: { interested: false, entries: [] } }));
    render(<SelfCaptureUpload />);
    const page = await screen.findByTestId("described-job");
    await within(page).findByTestId("job-header");
    expect(within(page).queryByRole("list", { name: /^Step \d of 3$/ })).toBeNull();
    expect(within(page).getAllByText("Live")).toHaveLength(1);
    expect(within(page).queryByText("Approved companies can see your job.")).toBeNull();
  });
});

// Measured layout shift (2026-12-12): reloaded after a company applied, the page drew the plain saved-job layout in the narrow
// column, then swapped it for the first look's page at full width when the status arrived, and the footer was pushed away.
// Measured again later (2026-12-12): the reload's first screen, "Checking your link…", still drew the footer in view
// (phone y=666, laptop y=795), and the page that followed pushed it off the screen (0.089 on a phone, 0.030 on a laptop,
// after a company applied and after both sides pressed). Every screen of the page now holds a screen's height from the
// first: `bare-site-loading` while it checks, `bare-site-held` after.
describe("the site's job page holds its place until the job's first status read ends", () => {
  const STATUS = `/api/site-task-brief/${TOKEN}/status`;
  /** `answerFetch`, its status reads held until the test answers them. */
  function heldStatus() {
    const answered = answerFetch({ interested: true, entries: [declined] });
    const waiting: Array<(response: unknown) => void> = [];
    const read = vi.fn((input: RequestInfo | URL) => String(input) === STATUS
      ? new Promise(resolve => { waiting.push(resolve); }) : answered(input));
    // Every read still waiting gets the answer; a read the page has already left behind is ignored by it.
    const answer = async (response: () => Promise<unknown>) => {
      const pending = waiting.splice(0);
      for (const resolve of pending) resolve(await response());
    };
    return { read, answer, answered };
  }
  const heldScreen = () => document.querySelector<HTMLElement>(".bare-screen.bare-site-loading");

  it("shows only the heading and where the job stands, at the first look's width, until the status answers; then its page", async () => {
    const harness = heldStatus();
    vi.stubGlobal("fetch", harness.read);
    render(<SelfCaptureUpload />);
    await screen.findByText("Checking where your job stands…");
    const held = heldScreen()!;
    expect(held).not.toBeNull();
    expect(held).toHaveClass("site-job-status", "jp-screen");
    expect([...held.children].map(child => child.textContent)).toEqual(["Your job", "Checking where your job stands…"]);
    expect(within(held).getByRole("heading", { level: 1, name: "Your job" })).toBeVisible();
    // Not the plain layout the first look's page would replace.
    expect(screen.queryByRole("region", { name: "More for this job" })).toBeNull();
    expect(screen.queryByTestId("video-job")).toBeNull();

    await act(async () => { await harness.answer(() => harness.answered(STATUS) as Promise<unknown>); });
    const page = await screen.findByTestId("video-job");
    expect(within(page).getByRole("heading", { name: "Oak Robotics" })).toBeVisible();
    // The held place is gone with the wait, and the page is its own element at the same width.
    expect(heldScreen()).toBeNull();
    const shown = page.closest(".bare-screen")!;
    expect([...shown.classList]).toEqual(["bare-screen", "site-job-status", "jp-screen", "bare-site-held"]);
    expect(shown).not.toBe(held);
    expect(screen.queryByText("Checking where your job stands…")).toBeNull();
  });

  /** `fetch` for a job page whose link check and status reads wait until the test answers them, as `answered` would. */
  function heldReads(answered: ReturnType<typeof vi.fn>) {
    const LINK = `/api/self-capture/uploads/${TOKEN}/status`;
    const waiting = new Map<string, Array<(response: unknown) => void>>();
    const read = vi.fn((input: RequestInfo | URL) => {
      const url = String(input);
      if (url !== LINK && url !== STATUS) return answered(input);
      return new Promise(resolve => { waiting.set(url, [...(waiting.get(url) ?? []), resolve]); });
    });
    const answer = async (which: "link" | "status") => {
      const url = which === "link" ? LINK : STATUS;
      const pending = waiting.get(url) ?? [];
      waiting.delete(url);
      await act(async () => { for (const resolve of pending) resolve(await answered(url)); });
    };
    return { read, answer };
  }
  const screens = () => [...document.querySelectorAll<HTMLElement>(".bare-screen")];

  it("holds a reload's first screen, while the link is checked, and draws each screen after it as a new one that keeps the hold", async () => {
    const reads = heldReads(answerFetch({ interested: true, entries: [applied] }));
    vi.stubGlobal("fetch", reads.read);
    render(<SelfCaptureUpload />);
    // The first screen of every load, before the link's check answers: a screen tall, so the footer starts below it.
    const checking = (await screen.findByText("Checking your link…")).closest(".bare-screen")!;
    expect(screens()).toEqual([checking]);
    expect([...checking.classList]).toEqual(["bare-screen", "jp-screen", "bare-site-loading"]);
    expect([...checking.children].map(child => child.textContent)).toEqual(["Your job", "Checking your link…"]);
    // The link answers with the saved video: the saved job's wait, at the first look's width, as a new element.
    await reads.answer("link");
    const wait = (await screen.findByText("Checking where your job stands…")).closest(".bare-screen")!;
    expect(wait).not.toBe(checking);
    expect(checking.isConnected).toBe(false);
    expect([...wait.classList]).toEqual(["bare-screen", "site-job-status", "jp-screen", "bare-site-loading"]);
    // The status answers: the job's page, with the company that applied, as a new element that keeps the hold.
    await reads.answer("status");
    const page = await screen.findByTestId("video-job");
    expect(within(page).getByRole("heading", { name: "Fir Robotics" })).toBeVisible();
    const shown = page.closest(".bare-screen")!;
    expect(shown).not.toBe(wait);
    expect(wait.isConnected).toBe(false);
    expect(screens()).toEqual([shown]);
    expect([...shown.classList]).toEqual(["bare-screen", "site-job-status", "jp-screen", "bare-site-held"]);
  });

  it("draws the job's page as a new held element in the first screen's place when the status answers before the link", async () => {
    const reads = heldReads(answerFetch({ interested: true, entries: [applied] }));
    vi.stubGlobal("fetch", reads.read);
    render(<SelfCaptureUpload />);
    const checking = (await screen.findByText("Checking your link…")).closest(".bare-screen")!;
    expect([...checking.classList]).toEqual(["bare-screen", "jp-screen", "bare-site-loading"]);
    await reads.answer("status");
    const page = await screen.findByTestId("video-job");
    const shown = page.closest(".bare-screen")!;
    expect(shown).not.toBe(checking);
    expect(checking.isConnected).toBe(false);
    expect([...shown.classList]).toEqual(["bare-screen", "site-job-status", "jp-screen", "bare-site-held"]);
    // The link's answer changes nothing on screen: the same element, the same classes.
    await reads.answer("link");
    expect(screen.getByTestId("video-job").closest(".bare-screen")).toBe(shown);
    expect([...shown.classList]).toEqual(["bare-screen", "site-job-status", "jp-screen", "bare-site-held"]);
  });

  it("holds a described job's reload through both checks in one screen, then draws its page as a new one that keeps the hold", async () => {
    const reads = heldReads(describedFetch({ companies: { interested: true, entries: [applied] } }));
    vi.stubGlobal("fetch", reads.read);
    render(<SelfCaptureUpload />);
    const checking = (await screen.findByText("Checking your link…")).closest(".bare-screen")!;
    expect([...checking.classList]).toEqual(["bare-screen", "jp-screen", "bare-site-loading"]);
    // Held for its recording agreement, its status not read yet: the same screen says where the job stands.
    await reads.answer("link");
    expect((await screen.findByText("Checking where your job stands…")).closest(".bare-screen")).toBe(checking);
    expect([...checking.classList]).toEqual(["bare-screen", "jp-screen", "bare-site-loading"]);
    await reads.answer("status");
    const page = await screen.findByTestId("described-job");
    expect(within(page).getByRole("heading", { name: "Fir Robotics" })).toBeVisible();
    const shown = page.closest(".bare-screen")!;
    expect(shown).not.toBe(checking);
    expect(checking.isConnected).toBe(false);
    expect(screens()).toEqual([shown]);
    expect([...shown.classList]).toEqual(["bare-screen", "jp-screen", "bare-site-held"]);
  });

  it.each([503, 404])("draws the page as before once a first status read fails (%i), still a screen tall", async status => {
    const harness = heldStatus();
    vi.stubGlobal("fetch", harness.read);
    render(<SelfCaptureUpload />);
    await screen.findByText("Checking where your job stands…");
    const held = heldScreen();
    expect(held).not.toBeNull();
    await act(async () => { await harness.answer(async () => ({ ok: false, status, json: async () => ({ error: "Status unavailable" }) })); });
    expect(await screen.findByRole("region", { name: "More for this job" })).toBeInTheDocument();
    expect(heldScreen()).toBeNull();
    // A new element, in the narrow column as before, that keeps the screen's height: the plain page is shorter than a
    // screen, and letting go would bring the footer up into view.
    expect(document.querySelector(".bare-screen")).not.toBe(held);
    expect([...document.querySelector(".bare-screen")!.classList]).toEqual(status === 404 ? ["bare-screen", "site-job-status", "jp-screen", "bare-site-held"] : ["bare-screen", "site-job-status", "bare-site-held"]);
    if (status === 503) expect(screen.getByRole("alert")).toHaveTextContent(STATUS_READ_FAILED);
    else expect(screen.getByText("Checking where your job stands…")).toBeVisible();
    expect(screen.queryByTestId("video-job")).toBeNull();
  });
});

describe("a held description, reworded in place", () => {
  const OLD = "Move totes to the shelf. Call Sam on 512-555-0147.", NEW = "Move totes to the shelf.";
  /** The job as the server holds it; `briefAfter` answers the brief's read late, as a slow connection does. */
  function held(briefAfter: Promise<void> = Promise.resolve()) {
    let summary = OLD;
    const reads = describedFetch({});
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url === "/api/csrf") return { ok: true, json: async () => ({ csrfToken: "x" }) };
      if (url.endsWith("/confirm")) { summary = JSON.parse(String(init!.body)).summary; return { ok: true, status: 200, json: async () => ({ ok: true }) }; }
      if (url === `/api/site-task-brief/${TOKEN}`) {
        await briefAfter;
        return { ok: true, json: async () => ({ ready: true, scope: "owner", brief: { summary, captureMode: "self_capture",
          proposed: [], unresolved: [], confirmedAtIso: "2026-11-29T10:00:00Z" } }) };
      }
      if (url === `/api/site-task-brief/${TOKEN}/status`) {
        const words = summary === OLD;
        return reads(input).then(async response => ({ ok: true, json: async () => ({ ...await response.json(), companyStatus: {
          descriptionOnly: true, taskFamily: "Palletizing", sharing: SHARED, companies: { interested: false, entries: [] },
          described: words ? { posted: true, listed: false, waiting: "words", askers: 0 } : { posted: true, listed: true, askers: 0 } } }) }));
      }
      return reads(input);
    }));
    render(<SelfCaptureUpload />);
  }
  const box = () => screen.getByRole("textbox", { name: "Describe the job" }) as HTMLTextAreaElement;

  it("fills the box when the words arrive after the status, and keeps what was typed first", async () => {
    let arrive!: () => void;
    held(new Promise<void>(resolve => { arrive = resolve; }));
    await screen.findByRole("textbox", { name: "Describe the job" });
    expect(box().value).toBe("");
    await act(async () => arrive());
    await waitFor(() => expect(box().value).toBe(OLD));
  });

  it("does not overwrite words typed before the old ones arrived", async () => {
    let arrive!: () => void;
    held(new Promise<void>(resolve => { arrive = resolve; }));
    await screen.findByRole("textbox", { name: "Describe the job" });
    fireEvent.change(box(), { target: { value: NEW } });
    await act(async () => arrive());
    await screen.findByText(`“${OLD}”`);
    expect(box().value).toBe(NEW);
  });

  it("puts the new words in the heading and in Change my job description", async () => {
    held();
    await screen.findByText(`“${OLD}”`);
    fireEvent.change(box(), { target: { value: NEW } });
    fireEvent.click(screen.getByRole("button", { name: "Save and post" }));
    await waitFor(() => expect(screen.getByTestId("job-header").textContent).toContain(`“${NEW}”`), { timeout: 3000 });
    await act(async () => { fireEvent.click(await screen.findByRole("button", { name: /Job settings/ })); });
    await act(async () => { fireEvent.click(screen.getByText("Change my job description")); });
    await waitFor(() => expect(box().value).toBe(NEW));
  });
});

describe("a link check that fails on our side", () => {
  /** The link's own read answers `first` once, then as ever. */
  function linkFails(first: () => Promise<unknown>) {
    const reads = describedFetch({ companies: { interested: false, entries: [] } });
    let failed = false;
    const fetch = vi.fn((input: RequestInfo | URL) => {
      if (!failed && String(input).endsWith(`/api/self-capture/uploads/${TOKEN}/status`)) { failed = true; return first() as Promise<any>; }
      return reads(input);
    });
    vi.stubGlobal("fetch", fetch);
    return fetch;
  }
  const down = () => Promise.resolve({ ok: false, status: 503, json: async () => ({ ok: false, error: "We could not check this upload right now." }) });

  it.each([["a 503", down], ["no connection", () => Promise.reject(new TypeError("Failed to fetch"))]] as const)(
    "reads it again after %s, without a reload", async (_name, fail) => {
      const fetch = linkFails(fail);
      render(<SelfCaptureUpload />);
      expect(await screen.findByRole("button", { name: /Job settings/ }, { timeout: 4000 })).toBeInTheDocument();
      expect(fetch.mock.calls.filter(([url]) => String(url).endsWith(`/uploads/${TOKEN}/status`))).toHaveLength(2);
      expect(screen.queryByText("This link doesn't work anymore")).toBeNull();
    });

  it("says the link could not be checked, not that it is dead, and offers to try again", async () => {
    vi.stubGlobal("fetch", vi.fn((input: RequestInfo | URL) => String(input).includes("/uploads/") ? down()
      : Promise.resolve({ ok: false, status: 503, json: async () => ({}) })));
    render(<SelfCaptureUpload />);
    expect(await screen.findByRole("button", { name: STATUS_READ_RETRY })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Your job");
    expect(screen.queryByText("This link doesn't work anymore")).toBeNull();
    expect(screen.queryByRole("button", { name: "Email me a new link" })).toBeNull();
  });
});
