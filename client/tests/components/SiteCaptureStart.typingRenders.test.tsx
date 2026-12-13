// @vitest-environment jsdom
import { Profiler } from "react";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { SiteCaptureStart } from "@/components/site/SiteCaptureStart";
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
const durability = vi.hoisted(() => ({ rows: new Map<string, { value: any; retired: boolean }>() }));
vi.mock("@/lib/siteCaptureDurability", () => ({
  readDurableSiteCaptureRecovery: async (key: string) => durability.rows.get(key) ?? null,
  writeDurableSiteCaptureRecovery: async (key: string, value: unknown) => {
    durability.rows.set(key, { retired: false, value: JSON.parse(JSON.stringify(value)) });
  },
  retireDurableSiteCaptureRecovery: async (key: string) => { durability.rows.set(key, { value: null, retired: true }); },
  durableSiteCaptureRecoveryKeys: async () => [...durability.rows.keys()],
}));

beforeEach(() => {
  durability.rows.clear();
  window.localStorage.clear();
  window.sessionStorage.clear();
  vi.stubGlobal("navigator", { userAgent: navigator.userAgent, locks: { request: async (_key: string, action: () => unknown) => action() } });
  vi.stubGlobal("fetch", vi.fn(async () => ({ ok: false, status: 503, json: async () => ({}) })));
});
afterEach(() => {
  cleanup();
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
  await renderCounted();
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
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 450)); });
  await settle();
  // React may run the form once more, after a redraw, before it sees that nothing it holds changed.
  await type(`${words}.`);
  commits.length = 0;
  for (const more of [" ", " O", " On", " One"]) await type(`${words}.${more}`);
  expect(commits).toEqual([]);
  expect(counter()).toBeNull();
  // The draft is still saved with each letter, with no redraw.
  await waitFor(() => expect(durability.rows.get(siteCaptureDraftKey(null, "default"))?.value.draft.task).toBe(`${words}. One`));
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
  expect(counter()).toBe("4,500 of 5,000 characters");
  expect(document.querySelector("#start-task")!.getAttribute("aria-describedby")).toBe("start-task-count");
  await type(`  ${below}xx\n`);
  expect(counter()).toBe("4,501 of 5,000 characters");
  await type("x".repeat(JOB_DESCRIPTION_MAX_LENGTH));
  expect(counter()).toBe("5,000 of 5,000 characters");
  expect(document.querySelector("#start-task-error")).toBeNull();
  await type("x".repeat(JOB_DESCRIPTION_MAX_LENGTH + 1));
  expect(counter()).toBeNull();
  expect(document.querySelector("#start-task-error")).toHaveTextContent("Your description is 5,001 characters. Shorten it to 5,000 characters or fewer.");
  await type(below);
  expect(counter()).toBeNull();
  expect(document.querySelector("#start-task-error")).toBeNull();
  expect(document.querySelector("#start-task")).not.toHaveAttribute("aria-describedby");
});

it("counts the details and the kind that labels them with the words, as sent, and a restored draft the same", async () => {
  const view = await renderCounted();
  const words = "x".repeat(4480);
  await type(words);
  expect(counter()).toBeNull();
  const group = screen.getByRole("group", { name: JOB_DETAILS_TITLE });
  // 4480 + "." + "\n\n" + "Anything unusual: " + 10 characters + "." = 4512.
  await change(within(group).getByLabelText("Anything unusual"), "y".repeat(10));
  expect(counter()).toBe("4,512 of 5,000 characters");
  expect(counter()).toBe(jobDescriptionCount(composeJobDescription(words, { unusual: "y".repeat(10) }, null).length));
  // Another kind's questions label the same answer: the count is the description as it would be sent.
  fireEvent.click(within(group).getByRole("button", { name: "Change" }));
  await change(document.querySelector("#start-details-kind-select")!, "palletizing");
  expect(within(group).getByLabelText("The stacking pattern, and anything unusual")).toHaveValue("y".repeat(10));
  expect(counter()).toBe(jobDescriptionCount(composeJobDescription(words, { unusual: "y".repeat(10) }, "palletizing").length));
  expect(counter()).toBe("4,538 of 5,000 characters");
  // A letter typed in the box near the limit still updates the count with the details.
  await type(`${words}z`);
  expect(counter()).toBe("4,539 of 5,000 characters");
  // A reload puts the draft back with the same count.
  const key = siteCaptureDraftKey(null, "default");
  await waitFor(() => expect(durability.rows.get(key)?.value.draft.task).toBe(`${words}z`));
  await waitFor(() => expect(durability.rows.get(key)?.value.draft.kind).toBe("palletizing"));
  act(() => view.unmount());
  await renderCounted();
  await waitFor(() => expect(document.querySelector("#start-task")).toHaveValue(`${words}z`));
  expect(counter()).toBe("4,539 of 5,000 characters");
  // The answer cleared, the box's words alone are below the counter.
  await change(screen.getByLabelText("The stacking pattern, and anything unusual"), "");
  expect(counter()).toBeNull();
});

it("reads the saved draft once for each letter it saves", async () => {
  await renderCounted();
  const key = siteCaptureDraftKey(null, "default");
  const words = "Stack each carton onto the pallet";
  await type(words);
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 450)); });
  await settle();
  const getItem = vi.spyOn(Storage.prototype, "getItem"), setItem = vi.spyOn(Storage.prototype, "setItem");
  const of = (calls: unknown[][]) => calls.filter(call => call[0] === key).length;
  for (const more of [".", ". ", ". O", ". On", ". One"]) await type(`${words}${more}`);
  await waitFor(() => expect(durability.rows.get(key)?.value.draft.task).toBe(`${words}. One`));
  // Each letter saved the draft once, and read the saved copy once, to check it before writing over it.
  expect(of(setItem.mock.calls)).toBe(5);
  expect(of(getItem.mock.calls)).toBe(5);
});
