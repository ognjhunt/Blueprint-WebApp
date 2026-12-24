// @vitest-environment jsdom
/** An error that repeats is reported once a page, and a page reports a few at most: reports never use up the visitor's calls. */
import { beforeEach, expect, it, vi } from "vitest";
vi.mock("@/lib/csrf", () => ({ withCsrfHeader: vi.fn(async () => ({})) }));
beforeEach(() => { vi.resetModules(); vi.clearAllMocks(); vi.stubEnv("MODE", "production"); vi.stubGlobal("fetch", vi.fn(async () => new Response("{}"))); });

const sent = async () => { await new Promise(resolve => setTimeout(resolve, 0)); return vi.mocked(fetch).mock.calls.length; };
const dispatch = (message: string, error?: Error) => window.dispatchEvent(new ErrorEvent("error", { message, error, cancelable: true }));

it("sends one report for one error that repeats", async () => {
  await import("@/lib/errorTracking");
  const error = new Error("the same thing broke");
  for (let i = 0; i < 300; i++) dispatch(error.message, error);
  expect(await sent()).toBe(1);
});

it("stops after ten different reports on one page", async () => {
  const { errorTracking } = await import("@/lib/errorTracking");
  for (let i = 0; i < 50; i++) errorTracking.captureException(new Error(`failure ${i}`));
  expect(await sent()).toBeLessThanOrEqual(10);
  expect(await sent()).toBeGreaterThan(0);
});

it("does not report the browser's harmless ResizeObserver notices", async () => {
  await import("@/lib/errorTracking");
  dispatch("ResizeObserver loop completed with undelivered notifications.");
  dispatch("ResizeObserver loop limit exceeded");
  expect(await sent()).toBe(0);
});

it("sends the smoke test every time it is run", async () => {
  const { errorTracking } = await import("@/lib/errorTracking");
  errorTracking.runSmokeTest();
  errorTracking.runSmokeTest();
  expect(await sent()).toBe(2);
});
