import { afterEach, beforeEach, expect, it, vi } from "vitest";

/** Steps on a private outreach link (owner, 2026-12-28): at most one request a step, and none unless it may be recorded. */
const state = vi.hoisted(() => ({
  on: true, choices: { analytics: true, decided: true } as { analytics: boolean; decided: boolean; pending?: true },
  internal: false, automated: false, prerender: false,
}));
vi.mock("@/lib/linkActivityContract", () => ({ linkActivityOn: () => state.on }));
vi.mock("@/lib/measurementConsent", () => ({ CHOICES_CHANGED: "choices", currentChoices: () => state.choices }));
vi.mock("@/lib/staffQa", () => ({
  internalBrowser: () => state.internal, automatedBrowser: () => state.automated, prerendering: () => state.prerender,
}));
const csrf = vi.hoisted(() => vi.fn(async (options: { refresh?: boolean }) => options.refresh ? "fresh" : "stale"));
vi.mock("@/lib/csrf", () => ({ getCsrfToken: csrf }));

const token = "c".repeat(48);
const fetchMock = vi.fn(async () => new Response(null, { status: 204 }));
let hidden = false, stop: (() => void) | undefined;
let linkStep: typeof import("@/lib/linkActivity")["linkStep"];
let linkRecording: typeof import("@/lib/linkActivity")["linkRecording"];
let install: typeof import("@/lib/linkActivity")["installLinkActivity"];

const settle = () => vi.advanceTimersByTimeAsync(0);
const steps = () => fetchMock.mock.calls.map(call => JSON.parse(String((call as unknown as [string, RequestInit])[1].body)).step);
function visibility(next: boolean) { hidden = next; document.dispatchEvent(new Event("visibilitychange")); }

beforeEach(async () => {
  vi.useFakeTimers();
  vi.resetModules();
  Object.assign(state, { on: true, choices: { analytics: true, decided: true }, internal: false, automated: false, prerender: false });
  fetchMock.mockClear().mockImplementation(async () => new Response(null, { status: 204 }));
  csrf.mockClear();
  hidden = false;
  Object.defineProperty(document, "hidden", { configurable: true, get: () => hidden });
  vi.stubGlobal("fetch", fetchMock);
  window.__jobEmailLink = { token, until: Date.now() + 1_800_000 };
  ({ linkStep, linkRecording, installLinkActivity: install } = await import("@/lib/linkActivity"));
});
afterEach(() => {
  stop?.();
  stop = undefined;
  delete window.__jobEmailLink;
  Reflect.deleteProperty(document, "hidden");
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it("sends opened once, after the page has been visible for a second", async () => {
  hidden = true;
  stop = install();
  await vi.advanceTimersByTimeAsync(5000);
  expect(fetchMock).not.toHaveBeenCalled();
  visibility(false);
  await vi.advanceTimersByTimeAsync(999);
  visibility(true);
  await vi.advanceTimersByTimeAsync(5000);
  expect(fetchMock).not.toHaveBeenCalled();
  visibility(false);
  await vi.advanceTimersByTimeAsync(1000);
  expect(steps()).toEqual(["opened"]);
  visibility(true);
  visibility(false);
  await vi.advanceTimersByTimeAsync(5000);
  expect(fetchMock).toHaveBeenCalledOnce();
  expect(fetchMock).toHaveBeenCalledWith("/api/link-activity", {
    method: "POST", credentials: "same-origin", referrerPolicy: "no-referrer", keepalive: true,
    headers: { "Content-Type": "application/json", "X-CSRF-Token": "stale" },
    body: JSON.stringify({ link: token, step: "opened" }),
  });
});

it("sends each later step once, and a first later step stands for the open", async () => {
  stop = install();
  linkStep("typed");
  linkStep("typed");
  await vi.advanceTimersByTimeAsync(2000);
  linkStep("pressed");
  linkStep("opened");
  await settle();
  expect(steps()).toEqual(["typed", "pressed"]);
  expect(localStorage.length + sessionStorage.length).toBe(0);
});

it("asks for one fresh token when refused, and swallows every failure", async () => {
  fetchMock.mockImplementation(async () => new Response(null, { status: 403 }));
  stop = install();
  linkStep("pressed");
  await settle();
  expect(csrf.mock.calls.map(call => call[0].refresh)).toEqual([false, true]);
  expect(fetchMock).toHaveBeenCalledTimes(2);
  fetchMock.mockRejectedValue(new Error("offline"));
  linkStep("result");
  await settle();
  expect(fetchMock).toHaveBeenCalledTimes(3);
});

it.each([
  ["the policy is not in force", () => { state.on = false; }],
  ["website analytics is off", () => { state.choices = { analytics: false, decided: true }; }],
  ["a script drives it", () => { state.automated = true; }],
  ["the page is only prepared", () => { state.prerender = true; }],
  ["there is no link", () => { delete window.__jobEmailLink; }],
])("makes no request at all when %s", async (_why, arrange) => {
  arrange();
  stop = install();
  await vi.advanceTimersByTimeAsync(2000);
  linkStep("pressed");
  await settle();
  expect(fetchMock).not.toHaveBeenCalled();
  expect(csrf).not.toHaveBeenCalled();
  expect(linkRecording()).toBe(_why === "there is no link");
});

it("sends from a staff browser too: the server files it as ours", async () => {
  state.internal = true;
  stop = install();
  await vi.advanceTimersByTimeAsync(1000);
  expect(steps()).toEqual(["opened"]);
  expect(linkRecording()).toBe(true);
});

it.each([
  ["unanswered", { analytics: false, decided: false }],
  ["no", { analytics: false, decided: true }],
])("drops what happened while the choice was %s, and times the open again from a later yes", async (_name, before) => {
  state.choices = before;
  stop = install();
  linkStep("typed");
  linkStep("pressed");
  await vi.advanceTimersByTimeAsync(600_000);
  state.choices = { analytics: true, decided: true };
  window.dispatchEvent(new Event("choices"));
  await vi.advanceTimersByTimeAsync(999);
  expect(fetchMock).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(1);
  expect(steps()).toEqual(["opened"]);
});

it("holds steps while the choice is pending, and drops one made after a no", async () => {
  state.choices = { analytics: false, decided: true, pending: true };
  stop = install();
  linkStep("typed");
  await vi.advanceTimersByTimeAsync(2000);
  expect(fetchMock).not.toHaveBeenCalled();
  state.choices = { analytics: true, decided: true };
  window.dispatchEvent(new Event("choices"));
  await settle();
  expect(steps()).toEqual(["typed"]);
  state.choices = { analytics: false, decided: true };
  linkStep("pressed");
  state.choices = { analytics: true, decided: true };
  window.dispatchEvent(new Event("choices"));
  await settle();
  expect(steps()).toEqual(["typed"]);
});
