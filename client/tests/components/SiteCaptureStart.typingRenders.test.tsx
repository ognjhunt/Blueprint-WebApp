// @vitest-environment jsdom
import { Profiler } from "react";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { DRAFT_MIRROR_PAUSE_MS, SiteCaptureStart } from "@/components/site/SiteCaptureStart";
import { JOB_DESCRIPTION_COUNT_FROM, JOB_DESCRIPTION_MAX_LENGTH, jobDescriptionCount } from "@/lib/jobDescriptionLimit";
import { JOB_DETAILS_TITLE, composeJobDescription } from "@/lib/jobDetails";
import { jobKindFromWords } from "@/lib/jobDetailKinds";
import { JOB_EXAMPLES_TITLE } from "@/lib/jobExamples";
import { siteCaptureDraftKey } from "@/lib/siteCaptureDraft";

/**
 * A letter typed in the description redraws the form only when what the form shows changes: the box turning empty or
 * not, or the counter near the limit. Each letter used to redraw the whole form (the robot tiles, the address field, the
 * dates, the consent lines, the four details), most of a phone's time while a site types its job (profile, 2026-12-13:
 * React's own work about 0.8 s of 1.8 s of script for 313 letters at a phone's speed). The counter reads as before.
 */
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ currentUser: null, loading: false }) }));
vi.mock("@/lib/csrf", () => ({ withCsrfHeader: async (headers: Record<string, string>) => headers }));
// Each mirror write's description, in order; `fail` makes the mirror refuse every write.
const durability = vi.hoisted(() => ({ rows: new Map<string, { value: any; retired: boolean }>(), writes: [] as string[], fail: false }));
vi.mock("@/lib/siteCaptureDurability", () => ({
  readDurableSiteCaptureRecovery: async (key: string) => durability.rows.get(key) ?? null,
  writeDurableSiteCaptureRecovery: async (key: string, value: any) => {
    if (durability.fail) throw new Error("Fixture durability transaction failed");
    durability.writes.push(value.draft.task);
    durability.rows.set(key, { retired: false, value: JSON.parse(JSON.stringify(value)) });
  },
  retireDurableSiteCaptureRecovery: async (key: string) => { durability.rows.set(key, { value: null, retired: true }); },
  durableSiteCaptureRecoveryKeys: async () => [...durability.rows.keys()],
}));

beforeEach(() => {
  durability.rows.clear(); durability.writes.length = 0; durability.fail = false;
  window.localStorage.clear();
  window.sessionStorage.clear();
  vi.stubGlobal("navigator", { userAgent: navigator.userAgent, locks: { request: async (_key: string, action: () => unknown) => action() } });
  vi.stubGlobal("fetch", vi.fn(async () => ({ ok: false, status: 503, json: async () => ({}) })));
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

/** Every commit of the form's tree, as React's profiler reports it. */
const commits: string[] = [];
async function renderCounted() {
  commits.length = 0;
  let view!: ReturnType<typeof render>;
  await act(async () => {
    view = render(<Profiler id="post-form" onRender={(_id, phase) => { commits.push(phase); }}><SiteCaptureStart /></Profiler>);
  });
  await settle();
  return view;
}
/** The browser's turns after a change: the draft saved and its answer taken in. */
async function settle() {
  for (let i = 0; i < 5; i++) await act(async () => { await new Promise<void>(resolve => setImmediate(resolve)); });
}
/** A field as the site leaves it after a keystroke or a choice, and the turns after it. */
async function change(field: Element, value: string) {
  await act(async () => { fireEvent.change(field, { target: { value } }); });
  await settle();
}
/** The description box as the site leaves it after a keystroke. */
const type = (text: string) => change(document.querySelector("#start-task")!, text);
const counter = () => document.querySelector("#start-task-count")?.textContent ?? null;

it("draws nothing for a letter typed far from the limit, and draws the form when the box turns empty or not", async () => {
  await renderWithPausesHeld();
  expect(screen.getByRole("group", { name: JOB_EXAMPLES_TITLE })).toBeInTheDocument();
  const words = "Stack each carton onto the pallet";
  // The letters typed below keep the kind the words are read as, so its re-read (after 400 ms) changes nothing either.
  expect(jobKindFromWords(`${words}. One`)).toBe(jobKindFromWords(words));
  commits.length = 0;
  await type(words);
  // The box turned non-empty: the examples give way to the four details, in a redraw.
  expect(commits.length).toBeGreaterThan(0);
  expect(screen.queryByRole("group", { name: JOB_EXAMPLES_TITLE })).toBeNull();
  expect(screen.getByRole("group", { name: JOB_DETAILS_TITLE })).toBeInTheDocument();
  // The kind read from the words after the last key, in a redraw of its own.
  await pause(450);
  // React may run the form once more, after a redraw, before it sees that nothing it holds changed.
  await type(`${words}.`);
  commits.length = 0;
  // Keep keystrokes inside one typing burst, independent of runner load.
  for (const more of [" ", " O", " On", " One"]) {
    await type(`${words}.${more}`);
    expect(storedDraft().draft.task).toBe(`${words}.${more}`);
    await pause(40);
  }
  expect(commits).toEqual([]);
  expect(counter()).toBeNull();
  // The draft is still saved with each letter, with no redraw.
  await pause();
  expect(mirroredTask()).toBe(`${words}. One`);
  // Emptied, the box gives its examples back.
  await type("");
  expect(commits.length).toBeGreaterThan(0);
  expect(screen.getByRole("group", { name: JOB_EXAMPLES_TITLE })).toBeInTheDocument();
  expect(screen.queryByRole("group", { name: JOB_DETAILS_TITLE })).toBeNull();
});

it("shows the counter from 90% of the limit up to the limit, as before, and the limit's line over it", async () => {
  await renderCounted();
  const below = "x".repeat(JOB_DESCRIPTION_COUNT_FROM - 1);
  await type(below);
  expect(counter()).toBeNull();
  commits.length = 0;
  await type(`${below}x`);
  expect(commits.length).toBeGreaterThan(0);
  expect(counter()).toBe("9,000 of 10,000 characters");
  expect(document.querySelector("#start-task")!.getAttribute("aria-describedby")).toBe("start-task-count");
  await type(`  ${below}xx\n`);
  expect(counter()).toBe("9,001 of 10,000 characters");
  await type("x".repeat(JOB_DESCRIPTION_MAX_LENGTH));
  expect(counter()).toBe("10,000 of 10,000 characters");
  expect(document.querySelector("#start-task-error")).toBeNull();
  await type("x".repeat(JOB_DESCRIPTION_MAX_LENGTH + 1));
  expect(counter()).toBeNull();
  expect(document.querySelector("#start-task-error")).toHaveTextContent("Your description is 10,001 characters. Shorten it to 10,000 characters or fewer.");
  await type(below);
  expect(counter()).toBeNull();
  expect(document.querySelector("#start-task-error")).toBeNull();
  expect(document.querySelector("#start-task")).not.toHaveAttribute("aria-describedby");
});

it("counts the details and the kind that labels them with the words, as sent, and a restored draft the same", async () => {
  const view = await renderCounted();
  const words = "x".repeat(8980);
  await type(words);
  expect(counter()).toBeNull();
  const group = screen.getByRole("group", { name: JOB_DETAILS_TITLE });
  // 8980 + "." + "\n\n" + "Anything unusual: " + 10 characters + "." = 9012.
  await change(within(group).getByLabelText("Anything unusual"), "y".repeat(10));
  expect(counter()).toBe("9,012 of 10,000 characters");
  expect(counter()).toBe(jobDescriptionCount(composeJobDescription(words, { unusual: "y".repeat(10) }, null).length));
  // Another kind's questions label the same answer: the count is the description as it would be sent.
  fireEvent.click(within(group).getByRole("button", { name: "Change" }));
  await change(document.querySelector("#start-details-kind-select")!, "palletizing");
  expect(within(group).getByLabelText("The stacking pattern, and anything unusual")).toHaveValue("y".repeat(10));
  expect(counter()).toBe(jobDescriptionCount(composeJobDescription(words, { unusual: "y".repeat(10) }, "palletizing").length));
  expect(counter()).toBe("9,038 of 10,000 characters");
  // A letter typed in the box near the limit still updates the count with the details.
  await type(`${words}z`);
  expect(counter()).toBe("9,039 of 10,000 characters");
  // A reload puts the draft back with the same count.
  const key = siteCaptureDraftKey(null, "default");
  await waitFor(() => expect(durability.rows.get(key)?.value.draft.task).toBe(`${words}z`));
  await waitFor(() => expect(durability.rows.get(key)?.value.draft.kind).toBe("palletizing"));
  act(() => view.unmount());
  await renderCounted();
  await waitFor(() => expect(document.querySelector("#start-task")).toHaveValue(`${words}z`));
  expect(counter()).toBe("9,039 of 10,000 characters");
  // The answer cleared, the box's words alone are below the counter.
  await change(screen.getByLabelText("The stacking pattern, and anything unusual"), "");
  expect(counter()).toBeNull();
});

it("reads the saved draft once for each letter it saves", async () => {
  await renderCounted();
  const key = siteCaptureDraftKey(null, "default");
  const words = "Stack each carton onto the pallet";
  await type(words);
  // The kind read from the words after the last key, and the pause after that save, which brings the mirror up to date.
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 450 + DRAFT_MIRROR_PAUSE_MS)); });
  await settle();
  const getItem = vi.spyOn(Storage.prototype, "getItem"), setItem = vi.spyOn(Storage.prototype, "setItem");
  const of = (calls: unknown[][]) => calls.filter(call => call[0] === key).length;
  for (const more of [".", ". ", ". O", ". On", ". One"]) await type(`${words}${more}`);
  await waitFor(() => expect(durability.rows.get(key)?.value.draft.task).toBe(`${words}. One`));
  // Each letter saved the draft once, and read the saved copy once, to check it before writing over it; the pause after
  // the last read it once more, to bring the durable mirror up to date with it.
  expect(of(setItem.mock.calls)).toBe(5);
  expect(of(getItem.mock.calls)).toBe(5 + 1);
});

/**
 * The draft's durable mirror (IndexedDB) is written once the typing pauses, not with each letter: on a phone its
 * transaction was a large part of each letter's save (profile, 2026-12-13). This browser's copy is still written with
 * each letter, as before. Only timeouts are faked, so the form's pauses wait for the test and its turns (`settle`) run.
 */
async function pause(ms = DRAFT_MIRROR_PAUSE_MS) {
  await act(async () => { await vi.advanceTimersByTimeAsync(ms); });
  await settle();
}
async function renderWithPausesHeld() {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  await renderCounted();
  // What the form saved as it settled reaches the mirror after its own pause.
  await pause();
  durability.writes.length = 0;
}
const mirroredTask = () => durability.rows.get(siteCaptureDraftKey(null, "default"))?.value.draft.task;
const storedDraft = () => JSON.parse(localStorage.getItem(siteCaptureDraftKey(null, "default"))!);

it("saves each letter in this browser's copy, and the durable mirror once, after the typing pauses", async () => {
  await renderWithPausesHeld();
  const key = siteCaptureDraftKey(null, "default");
  const words = "Hello there";
  // Words read as no kind of job, so no re-read of the kind saves again after the last letter.
  expect(jobKindFromWords(words)).toBeNull();
  const setItem = vi.spyOn(Storage.prototype, "setItem");
  for (let length = 1; length <= words.length; length++) {
    await type(words.slice(0, length));
    expect(storedDraft().draft.task).toBe(words.slice(0, length));
    // A letter every 300 ms: never a pause.
    await pause(DRAFT_MIRROR_PAUSE_MS - 100);
  }
  expect(setItem.mock.calls.filter(call => call[0] === key)).toHaveLength(words.length);
  expect(durability.writes).toEqual([]);
  await pause(100);
  expect(durability.writes).toEqual([words]);
  expect(durability.rows.get(key)!.value).toEqual(storedDraft());
});

it("brings the durable mirror up to date at once when the page is left or hidden", async () => {
  await renderWithPausesHeld();
  await type("Hello");
  expect(mirroredTask()).toBe("");
  await act(async () => { window.dispatchEvent(new Event("pagehide")); });
  await settle();
  expect(mirroredTask()).toBe("Hello");
  await type("Hello there");
  Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" });
  try {
    await act(async () => { document.dispatchEvent(new Event("visibilitychange")); });
    await settle();
  } finally { delete (document as { visibilityState?: unknown }).visibilityState; }
  expect(mirroredTask()).toBe("Hello there");
  expect(durability.writes).toEqual(["Hello", "Hello there"]);
});

it("says this browser can't save its progress when the mirror fails after the pause, and writes both stores at the next letter", async () => {
  await renderWithPausesHeld();
  const cannotSave = () => screen.queryByText(/This browser can't save your progress/);
  await type("Hello");
  durability.fail = true;
  await pause();
  expect(cannotSave()).toBeInTheDocument();
  // This browser's copy goes back to the one the mirror holds, as a save that failed is rolled back.
  expect(storedDraft().draft.task).toBe("");
  expect(storedDraft()).toEqual(durability.rows.get(siteCaptureDraftKey(null, "default"))!.value);
  // The next letter writes both stores at once, as every letter did before, so it says so while it cannot.
  await type("Hello!");
  expect(cannotSave()).toBeInTheDocument();
  expect(storedDraft().draft.task).toBe("");
  durability.fail = false;
  await type("Hello!!");
  expect(mirroredTask()).toBe("Hello!!");
  expect(storedDraft().draft.task).toBe("Hello!!");
  expect(cannotSave()).toBeNull();
});
