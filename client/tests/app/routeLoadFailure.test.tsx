/**
 * A page's code is a file named by its content: a deploy replaces it under an open tab, and a phone can lose its
 * connection half way. The visitor is never left with a blank page, and the page is reloaded for them at most once.
 */
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const pages = vi.hoisted(() => ({ broken: false }));
vi.mock("@/pages/PostJob", () => { throw new TypeError("Failed to fetch dynamically imported module: /assets/PostJob-abc.js"); });
vi.mock("@/pages/Terms", () => ({ default: () => { if (pages.broken) throw new Error("a mistake in the page"); return <p>Terms page</p>; } }));
vi.mock("@/pages/Privacy", () => ({ default: () => <p>Privacy page</p> }));
vi.mock("@/lib/firebase", () => ({ auth: {}, browserLocalPersistence: {}, firebasePersistence: async () => {},
  onAuthStateChanged: () => () => {}, getUserData: async () => null }));

const reload = vi.fn();
const SAID = /Something went wrong\. Reload the page to try again\./;
async function open(path: string) {
  window.history.replaceState(null, "", path);
  vi.resetModules();
  const { AppRoot } = await import("@/app/AppRoot");
  const { preloadMatchedRoute } = await import("@/app/routes");
  await preloadMatchedRoute(path)?.catch(() => {});
  const view = render(<AppRoot />);
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 100)); });
  return view;
}

beforeEach(() => {
  pages.broken = false;
  window.sessionStorage.clear();
  reload.mockReset();
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(window.location, "reload").mockImplementation(reload);
  vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 200 })));
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); window.history.replaceState(null, "", "/"); });

it("says what to do, and reloads once however often the file keeps failing", async () => {
  await open("/post");
  expect(screen.getByText(SAID)).toBeVisible();
  expect(screen.getByRole("button", { name: "Reload" })).toBeVisible();
  expect(reload).toHaveBeenCalledTimes(1);
  cleanup();
  await open("/post");
  expect(screen.getByText(SAID)).toBeVisible();
  expect(reload).toHaveBeenCalledTimes(1);
});

it("never reloads by itself where the tab cannot remember that it did", async () => {
  vi.spyOn(window, "sessionStorage", "get").mockImplementation(() => { throw new Error("blocked"); });
  await open("/post");
  expect(screen.getByText(SAID)).toBeVisible();
  expect(reload).not.toHaveBeenCalled();
});

it("does not reload for a mistake in a page, and the next page is drawn", async () => {
  pages.broken = true;
  await open("/terms");
  expect(screen.getByText(SAID)).toBeVisible();
  expect(reload).not.toHaveBeenCalled();
  await act(async () => { window.history.pushState(null, "", "/privacy"); });
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 100)); });
  expect(screen.getByText("Privacy page")).toBeVisible();
});
