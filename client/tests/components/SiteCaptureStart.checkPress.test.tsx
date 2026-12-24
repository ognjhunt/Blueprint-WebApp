/**
 * On /post, one press sends one check of the words in the box: an answer to the check's question with no digit in it, and
 * a press made before the typing pause.
 */
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { SiteCaptureStart } from "@/components/site/SiteCaptureStart";

vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ currentUser: null, loading: false }) }));
vi.mock("@/lib/csrf", () => ({ withCsrfHeader: async (h: Record<string, string>) => h }));
vi.mock("@/lib/appCheck", () => ({ withAppCheckHeader: async (h: Record<string, string>) => h }));
vi.mock("@/lib/siteCaptureDurability", () => ({
  readDurableSiteCaptureRecovery: async () => null,
  writeDurableSiteCaptureRecovery: async () => {},
  retireDurableSiteCaptureRecovery: async () => {},
  durableSiteCaptureRecoveryKeys: async () => [],
}));

const fetchMock = vi.fn();
const sent = () => fetchMock.mock.calls.filter(call => String(call[0]) === "/api/job-check")
  .map(call => ({ task: JSON.parse(call[1].body).task as string, source: call[1].headers["X-Job-Check-Source"] as string }));
const box = () => document.querySelector<HTMLTextAreaElement>("#start-task")!;
const settle = (ms = 700) => act(async () => { await new Promise(resolve => setTimeout(resolve, ms)); });
const type = async (words: string) => { await act(async () => { fireEvent.change(box(), { target: { value: words } }); }); };
const press = async (name: string) => { await act(async () => { fireEvent.click(screen.getByRole("button", { name })); }); };
const unclear = { verdict: "unclear", question: "What work piles up?", uncertain: true, related: false,
  facts: { steps: [], constraints: [], exceptions: [], quantities: [], bottlenecks: [], future: [], secondary: [], retained: null } };

beforeEach(async () => {
  await import("@/lib/contactRedaction");
  window.localStorage.clear(); window.sessionStorage.clear();
  vi.stubGlobal("navigator", { userAgent: navigator.userAgent, locks: { request: async (_key: string, action: () => unknown) => action() } });
  vi.stubGlobal("fetch", fetchMock);
  fetchMock.mockReset().mockImplementation(async (url: string) => url === "/api/job-check"
    ? { ok: true, status: 200, headers: new Headers(), json: async () => unclear }
    : { ok: true, status: 200, json: async () => ({ features: [], rows: [], listings: [] }) });
  window.history.replaceState(null, "", "/post");
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); window.history.replaceState(null, "", "/"); });

async function open() {
  render(<SiteCaptureStart />);
  await settle();
}

it("sends one new check for an answer with no digit in it", async () => {
  await open();
  await type("I need help in the back room.");
  await settle();
  await press("Check my job");
  await settle();
  expect(sent()).toHaveLength(1);
  await act(async () => { fireEvent.change(screen.getByRole("textbox", { name: "What work piles up?" }), { target: { value: "Folding towels in the back." } }); });
  await press("Update answer");
  await settle();
  expect(sent()).toHaveLength(2);
  expect(sent()[1]).toEqual({ task: expect.stringContaining("What work piles up? Folding towels in the back."), source: "clarification" });
  expect(box().value.match(/Folding towels/g)).toHaveLength(1);
});

const FULL = "We fold clean towels by hand.";
it("sends exactly one check of all the words for a press before the typing pause", async () => {
  await open();
  await type("W");
  await type(FULL);
  await press("Check my job");
  await settle();
  expect(sent()).toEqual([{ task: FULL, source: "post" }]);
  expect(document.body.textContent).not.toContain("Basic estimate only");
});

it("never sends the words as they were before the person typed on", async () => {
  await open();
  await type("We fold clean towels");
  await settle();
  await type(FULL);
  await press("Check my job");
  await settle();
  expect(sent()).toEqual([{ task: FULL, source: "post" }]);
});

it("still checks the words when a category is picked before the typing pause", async () => {
  await open();
  await type("We fold");
  await settle();
  await type("We fold clean towels by hand.");
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: /Change the kind of job/ })); });
  await act(async () => { fireEvent.change(screen.getByRole("combobox", { name: "We read this as" }), { target: { value: "other" } }); });
  await settle();
  await press("Check my job");
  await settle();
  expect(sent().map(check => check.task)).toEqual(["We fold clean towels by hand."]);
});

// The words change the kind of job as they are read, and the answer takes longer than the typing pause.
it.each([
  ["typed", async () => { await type("W"); await type("We put cartons on pallets by hand."); }],
  ["paused, then typed on", async () => { await type("We put cartons"); await settle(); await type("We put cartons on pallets by hand."); }],
  ["pasted", () => type("We put cartons on pallets by hand.")],
])("sends one check and shows its answer when it is slow: %s", async (_name, write) => {
  await open();
  fetchMock.mockImplementation(async (url: string) => {
    if (url === "/api/job-check") { await new Promise(resolve => setTimeout(resolve, 900)); return { ok: true, status: 200, headers: new Headers(), json: async () => unclear }; }
    return { ok: true, status: 200, json: async () => ({ features: [], rows: [], listings: [] }) };
  });
  await write();
  await press("Check my job");
  await settle(1500);
  expect(sent()).toEqual([{ task: "We put cartons on pallets by hand.", source: "post" }]);
  expect(screen.getByRole("textbox", { name: "What work piles up?" })).toBeTruthy();
  // Typing on afterwards starts no check of its own.
  await type("We put cartons on pallets by hand all day.");
  await settle();
  expect(sent()).toHaveLength(1);
});

it.each([
  ["a ZIP code, which only the detector reads", "We pack boxes all day. Our dock is in Dallas, TX 75201. Then we stack them.", "Our dock is in Dallas, TX 75201."],
  ["an email, which the quick screen reads", "We pack boxes all day. Write to owner@example.test for times.", "Write to owner@example.test for times."],
])("quotes the sentence it would not send: %s", async (_name, words, refused) => {
  await open();
  await type(words);
  await settle();
  await press("Check my job");
  await settle();
  expect(sent()).toEqual([]);
  expect(screen.getByText(/Basic estimate only/).textContent).toContain(`“${refused}”`);
  expect(screen.getByText(/Basic estimate only/).textContent).not.toContain("We pack boxes all day.");
});

// The box is in the built page and takes typing before the page's script runs. The words stayed on screen but the form went
// on as if the box were empty: a press then asked for the job that was already in it.
it("checks the words typed before the page's script ran", async () => {
  const container = document.body.appendChild(document.createElement("div"));
  container.innerHTML = renderToString(<SiteCaptureStart />);
  const typed = box();
  typed.value = FULL;
  const mismatch = vi.fn();
  let root: ReturnType<typeof hydrateRoot> | undefined;
  await act(async () => { root = hydrateRoot(container, <SiteCaptureStart />, { onRecoverableError: mismatch }); });
  await settle();
  try {
    expect(mismatch).not.toHaveBeenCalled();
    expect(box()).toBe(typed);
    expect(typed.value).toBe(FULL);
    await press("Check my job");
    await settle();
    expect(sent()).toEqual([{ task: FULL, source: "post" }]);
    expect(document.body.textContent).not.toContain("Describe your job first");
  } finally {
    act(() => root?.unmount());
    container.remove();
  }
});
