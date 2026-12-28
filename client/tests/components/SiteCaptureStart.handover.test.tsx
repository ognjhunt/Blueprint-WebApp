/**
 * What the home page hands to /post (the words, the press on "Check my job", an attached video) is used up only when
 * its words are really checked, or are in the box for the person to go on with. It is the whole page while posting is off
 * (`POSTING_OPEN`), so every case runs both ways.
 */
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SiteCaptureStart } from "@/components/site/SiteCaptureStart";
import { newSiteCaptureRecovery, siteCaptureDraftKey } from "@/lib/siteCaptureDraft";
import { homeJobCheck } from "@/lib/jobLink";
import { JOB_EXAMPLES, MORE_TYPED_STARTERS, fullerTypedExample, parcelStarter, shelfStarter } from "@/lib/jobExamples";
import { JOB_DETAIL_FIELDS } from "@/lib/jobDetails";

const sent = vi.hoisted(() => ({ videos: [] as string[] }));
const posting = vi.hoisted(() => ({ open: true }));
vi.mock("@/lib/client-env", async (original) => ({ ...(await original<typeof import("@/lib/client-env")>()),
  get POSTING_OPEN() { return posting.open; } }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ currentUser: null, loading: false }) }));
vi.mock("@/lib/csrf", () => ({ withCsrfHeader: async (h: Record<string, string>) => h }));
vi.mock("@/lib/appCheck", () => ({ withAppCheckHeader: async (h: Record<string, string>) => h }));
vi.mock("@/lib/jobCheckVideoSend", () => ({
  sendJobCheckVideo: async (file: File) => { sent.videos.push(file.name); return new Promise(() => {}); },
  removeJobCheckVideo: async () => {},
}));
const durability = vi.hoisted(() => ({ rows: new Map<string, { value: any; retired: boolean }>() }));
vi.mock("@/lib/siteCaptureDurability", () => ({
  readDurableSiteCaptureRecovery: async (key: string) => { const row = durability.rows.get(key); return row ? JSON.parse(JSON.stringify(row)) : null; },
  writeDurableSiteCaptureRecovery: async (key: string, value: any) => { durability.rows.set(key, { retired: false, value: JSON.parse(JSON.stringify(value)) }); },
  retireDurableSiteCaptureRecovery: async (key: string) => { durability.rows.set(key, { value: null, retired: true }); },
  durableSiteCaptureRecoveryKeys: async () => [...durability.rows.keys()],
}));

const fetchMock = vi.fn();
const key = siteCaptureDraftKey(null, "default");
const NEW = "Fold hotel towels into stacks of ten.";
const OLD = "Move totes to the cart";
const checks = () => fetchMock.mock.calls.filter(call => String(call[0]) === "/api/job-check").map(call => JSON.parse(call[1].body).task as string);
const clip = () => new File(["made-up bytes"], "clip.mp4", { type: "video/mp4" });
const box = () => document.querySelector<HTMLTextAreaElement>("#start-task")!;
const text = () => document.body.textContent!.replace(/\s+/g, " ");
const settle = () => act(async () => { await new Promise(resolve => setTimeout(resolve, 300)); });
const press = async (name: RegExp | string) => { await act(async () => { fireEvent.click(screen.getByRole("button", { name })); }); await settle(); };
async function open() {
  const view = render(<SiteCaptureStart />);
  await settle();
  return view;
}
const handOver = (words: string, video?: File) => window.history.replaceState(homeJobCheck(words, video), "", "/post");
/** The page reloaded before the press: history kept what it can, and the page's memory of the press is gone. */
const reloaded = (words: string, video = true) =>
  window.history.replaceState({ bpJob: words, bpReview: "from-before-the-reload", ...(video ? { bpVideo: true } : {}) }, "", "/post");

function seed(draft: Record<string, unknown>, pending?: "saved" | "unacknowledged") {
  const fresh = newSiteCaptureRecovery();
  const full = { ...fresh.draft, location: "Austin, TX", region: "us" as const, ...draft };
  const body = JSON.stringify({ requestId: fresh.requestId, retryToken: fresh.retryToken, buyerType: "site_operator",
    taskStatement: full.task, siteLocation: full.location, captureRegion: "us" });
  const saved = { ...fresh, draft: full, ...(pending ? { pending: { body, endpoint: "/api/inbound-request" as const, acknowledged: pending === "saved" } } : {}) };
  window.localStorage.setItem(key, JSON.stringify(saved));
  durability.rows.set(key, { retired: false, value: JSON.parse(JSON.stringify(saved)) });
  return window.localStorage.getItem(key)!;
}

beforeEach(async () => {
  await import("@/lib/contactRedaction");
  durability.rows.clear(); window.localStorage.clear(); window.sessionStorage.clear(); sent.videos.length = 0;
  vi.stubGlobal("navigator", { userAgent: navigator.userAgent, locks: { request: async (_key: string, action: () => unknown) => action() } });
  vi.stubGlobal("fetch", fetchMock);
  fetchMock.mockReset().mockImplementation(async (url: string) => url === "/api/job-check"
    ? { ok: true, status: 200, headers: new Headers(), json: async () => ({ capability: "fold towels", question: "Which sizes?" }) }
    : { ok: true, status: 200, json: async () => ({ features: [], rows: [], listings: [] }) });
  window.history.replaceState(null, "", "/post");
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); window.history.replaceState(null, "", "/"); });

describe.each([["on", true], ["off", false]] as const)("with posting %s", (_name, open_) => {
beforeEach(() => { posting.open = open_; });

it("keeps a second job beside a posted one, and starts it with one press that checks it and sends its video once", async () => {
  const stored = seed({ task: OLD }, "saved");
  handOver(NEW, clip());
  const view = await open();
  expect(screen.getByRole("button", { name: "Return to saved job" })).toBeVisible();
  expect(screen.getByText("Your new job is kept. It starts with “Start a new job”.")).toBeVisible();
  expect(window.localStorage.getItem(key)).toBe(stored);
  expect(checks()).toEqual([]);
  expect(sent.videos).toEqual([]);
  await press(/Start a new job/);
  expect(box()).toHaveValue(NEW);
  await waitFor(() => expect(checks()).toEqual([NEW]));
  await waitFor(() => expect(sent.videos).toEqual(["clip.mp4"]));
  // A reload brings the new job back, and starts nothing.
  view.unmount();
  await open();
  expect(box()).toHaveValue(NEW);
  expect(checks()).toEqual([NEW]);
  expect(sent.videos).toEqual(["clip.mp4"]);
});

it("leaves today's saved screen as it is for the same words", async () => {
  seed({ task: OLD }, "saved");
  handOver(OLD);
  await open();
  expect(screen.getByRole("button", { name: "Return to saved job" })).toBeVisible();
  expect(screen.queryByText(/new job is kept/)).toBeNull();
  expect(text()).not.toMatch(/video/i);
  await press(/Start a new job/);
  expect(box()).toHaveValue("");
});

it("after a reload keeps the words, says the video was not kept, and starts nothing by itself", async () => {
  const stored = seed({ task: OLD }, "saved");
  reloaded(NEW);
  await open();
  expect(screen.getByText("Your new job is kept. It starts with “Start a new job”.")).toBeVisible();
  expect(screen.getByText("Your video was not kept. To use it, add it on the home page again.")).toBeVisible();
  expect(window.localStorage.getItem(key)).toBe(stored);
  await press(/Start a new job/);
  expect(box()).toHaveValue(NEW);
  expect(screen.getByRole("button", { name: "Check my job" })).toBeEnabled();
  expect(checks()).toEqual([]);
});

it("asks for an unacknowledged job to be recovered before the new one", async () => {
  const stored = seed({ task: OLD }, "unacknowledged");
  handOver(NEW);
  await open();
  expect(screen.getByRole("button", { name: "Recover saved job" })).toBeVisible();
  expect(screen.getByText("Your new job is kept. Recover the saved job first.")).toBeVisible();
  expect(screen.queryByRole("button", { name: /Start a new job/ })).toBeNull();
  expect(window.localStorage.getItem(key)).toBe(stored);
  expect(checks()).toEqual([]);
});

it("leaves the form empty after Start a new job, a reload included", async () => {
  seed({ task: OLD }, "saved");
  window.history.replaceState({ bpJob: OLD, bpExploring: true }, "", "/post");
  const view = await open();
  await press(/Start a new job/);
  expect(box()).toHaveValue("");
  view.unmount();
  await open();
  expect(box()).toHaveValue("");
});

it("says where a video on an untouched example stands, and sends it with the first check that runs", async () => {
  const words = fullerTypedExample(JOB_EXAMPLES[0].starter);
  handOver(words, clip());
  await open();
  expect(screen.getByText("Your video is not sent yet. It goes with your next check.")).toBeVisible();
  expect(screen.getByRole("button", { name: "Remove video" })).toBeVisible();
  expect(checks()).toEqual([]);
  expect(sent.videos).toEqual([]);
  await act(async () => { fireEvent.change(box(), { target: { value: `${words} We run two shifts.` } }); });
  await settle();
  expect(checks()).toEqual([]);
  expect(sent.videos).toEqual([]);
  await press("Check my job");
  expect(checks()).toEqual([`${words} We run two shifts.`.replace(/\n/g, " ")]);
  await waitFor(() => expect(sent.videos).toEqual(["clip.mp4"]));
});

it("sends nothing for an untouched example without a video", async () => {
  handOver(fullerTypedExample(JOB_EXAMPLES[0].starter));
  await open();
  expect(checks()).toEqual([]);
  expect(text()).not.toMatch(/your video/i);
});

it("previews a Tab-only example and holds its video until a real edit and check", async () => {
  const words = fullerTypedExample(MORE_TYPED_STARTERS["machine-tending"]);
  const state = homeJobCheck(words, clip(), "machine-tending");
  expect(Object.keys(state).sort()).toEqual(["bpJob", "bpReview", "bpVideo"]);
  window.history.replaceState(state, "", "/post");
  await open();
  expect(document.querySelector(".dj-result-nav .dj-example-label")).toHaveTextContent("Example");
  expect(screen.getByRole("heading", { name: "Load and unload a CNC machine" })).toBeVisible();
  expect(document.querySelector(".dj-job-visual img")).toBeNull();
  expect(checks()).toEqual([]);
  expect(sent.videos).toEqual([]);
  await press("Edit job");
  const edited = words + " Our parts weigh 2 pounds.";
  fireEvent.change(box(), { target: { value: edited } });
  await settle();
  expect(checks()).toEqual([]);
  expect(sent.videos).toEqual([]);
  await press("Check my job");
  expect(checks()).toEqual([edited]);
  await waitFor(() => expect(sent.videos).toEqual(["clip.mp4"]));
});

it("checks independently entered words even if they match a rotating starter", async () => {
  const words = fullerTypedExample(MORE_TYPED_STARTERS["machine-tending"]);
  handOver(words);
  await open();
  expect(checks()).toEqual([words]);
  expect(document.querySelector(".dj-result-nav .dj-example-label")).toBeNull();
});

it.each([
  [shelfStarter, "pick_and_place", "Pick boxes from shelves"],
  [parcelStarter, "sorting", "Feed parcels onto a sorter"],
] as const)("keeps the %s example on its physical step until the visitor edits it", async (starter, kind, heading) => {
  const words = fullerTypedExample(starter.starter);
  handOver(words);
  await open();
  expect(screen.getByRole("heading", { level: 1, name: heading })).toBeVisible();
  await waitFor(() => expect(fetchMock.mock.calls.map(([url]) => url)).toContain("/api/public/job-offers?kind=" + kind));
  expect(checks()).toEqual([]);
  await press("Edit job");
  const ownWords = words + " We do 300 per shift.";
  fireEvent.change(box(), { target: { value: ownWords } });
  await settle();
  expect(screen.queryByRole("heading", { name: heading })).toBeNull();
  expect(checks()).toEqual([]);
  await press("Check my job");
  expect(checks()).toEqual([ownWords]);
});

it("checks the home words alone when the draft also holds answers, and sends the video", async () => {
  seed({ task: NEW, details: { [JOB_DETAIL_FIELDS[0].key]: "About 200 a day" } });
  handOver(NEW, clip());
  await open();
  await waitFor(() => expect(checks()).toEqual([NEW]));
  await waitFor(() => expect(sent.videos).toEqual(["clip.mp4"]));
});

it("puts the home words in the box when only the address was typed before the page was ready", async () => {
  if (!posting.open) return; // No address is asked for while there is only the check.
  handOver(NEW);
  render(<SiteCaptureStart />);
  const address = document.querySelector<HTMLInputElement>("#start-location")!;
  fireEvent.change(address, { target: { value: "12 Main" } });
  await settle();
  expect(box()).toHaveValue(NEW);
  expect(document.querySelector("#start-location")).toHaveValue("12 Main");
  await waitFor(() => expect(checks()).toEqual([NEW]));
});

it("takes nothing of the saved job's video into an empty new job", async () => {
  seed({ task: OLD }, "saved");
  handOver(OLD, clip());
  await open();
  expect(screen.getByText("Your new video was not sent. You can add it on your job page.")).toBeVisible();
  await press(/Start a new job/);
  expect(box()).toHaveValue("");
  expect(text()).not.toMatch(/your video/i);
  expect(sent.videos).toEqual([]);
});

it("offers no way to post the new job started from a saved one while posting is off", async () => {
  if (posting.open) return;
  seed({ task: OLD }, "saved");
  handOver(NEW);
  await open();
  await press(/Start a new job/);
  await waitFor(() => expect(checks()).toEqual([NEW]));
  expect(document.querySelector("#post-details")).toBeNull();
  expect(screen.queryByRole("button", { name: /Post/ })).toBeNull();
});
});
