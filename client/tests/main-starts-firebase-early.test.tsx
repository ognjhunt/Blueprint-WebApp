/**
 * main.tsx asks the auth module to start Firebase at boot, before a prerendered page waits for its chunk, and on an
 * app-shell page too. Before, Firebase started only after React mounted: on a throttled phone, signed in,
 * `/contact/robot-team`'s chunks were in at 1.0 s and the Firebase chunks, already cached, were imported at 1.26 s.
 * Whether a page needs it is `startFirebaseEarly`'s own question (tests/contexts/StartFirebaseEarly.test.tsx).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const boot = vi.hoisted(() => ({
  startFirebaseEarly: vi.fn(),
  preloadMatchedRoute: vi.fn(),
  createRoot: vi.fn(),
  hydrateRoot: vi.fn(),
  render: vi.fn(),
}));

vi.mock("@/contexts/AuthContext", () => ({ startFirebaseEarly: boot.startFirebaseEarly }));
vi.mock("@/app/routes", () => ({
  preloadMatchedRoute: boot.preloadMatchedRoute,
  warmsCsrfWhenIdle: () => false,
  checksInvitationOnLoad: () => false,
}));
vi.mock("@/app/AppRoot", () => ({ AppRoot: () => null }));
vi.mock("react-dom/client", () => ({ createRoot: boot.createRoot, hydrateRoot: boot.hydrateRoot }));
vi.mock("@/utils/clientLogger", () => ({ installClientLogger: () => {} }));
vi.mock("@/lib/arrivalSource", () => ({ rememberArrivalSource: () => {}, carryArrivalTagsOnLinks: () => {} }));
vi.mock("@/lib/csrfWarmUp", () => ({ installCsrfWarmUp: () => {} }));

const presses = { clear: vi.fn(), fail: vi.fn(), replay: vi.fn() };

/** Boots main.tsx afresh on `path`, with `markup` already in #root. */
async function bootAt(path: string, markup: string, hydrate: boolean) {
  window.history.replaceState(null, "", path);
  document.body.innerHTML = `<div id="root"${hydrate ? " data-hydrate" : ""}>${markup}</div>`;
  vi.resetModules();
  await import("@/main");
}

beforeEach(() => {
  boot.startFirebaseEarly.mockClear();
  boot.preloadMatchedRoute.mockReset();
  boot.createRoot.mockReset().mockReturnValue({ render: boot.render });
  boot.hydrateRoot.mockReset();
  boot.render.mockReset();
  presses.fail.mockClear();
  window.__presses = presses;
});

afterEach(() => {
  delete window.__presses;
  document.body.innerHTML = "";
  window.history.replaceState(null, "", "/");
});

describe("main.tsx at boot", () => {
  it("starts Firebase before a prerendered page waits for its chunk", async () => {
    let chunkLoaded: () => void = () => {};
    boot.preloadMatchedRoute.mockReturnValue(new Promise<void>((resolve) => { chunkLoaded = resolve; }));

    await bootAt("/contact/robot-team", "<main>robot team</main>", true);

    expect(boot.startFirebaseEarly).toHaveBeenCalledTimes(1);
    expect(boot.startFirebaseEarly).toHaveBeenCalledWith("/contact/robot-team");
    expect(boot.preloadMatchedRoute).toHaveBeenCalledWith("/contact/robot-team");
    // React has not mounted: the page's chunk is still loading.
    expect(boot.hydrateRoot).not.toHaveBeenCalled();

    chunkLoaded();
    await vi.waitFor(() => expect(boot.hydrateRoot).toHaveBeenCalledTimes(1));
    expect(boot.startFirebaseEarly).toHaveBeenCalledTimes(1);
  });

  it("starts Firebase on an app-shell page, which mounts at once", async () => {
    boot.preloadMatchedRoute.mockReturnValue(new Promise<void>(() => {}));

    await bootAt("/app", "", false);

    expect(boot.startFirebaseEarly).toHaveBeenCalledTimes(1);
    expect(boot.startFirebaseEarly).toHaveBeenCalledWith("/app");
    expect(boot.createRoot).toHaveBeenCalledTimes(1);
  });

  it("leaves a prerendered page's words on screen when its own code cannot be loaded", async () => {
    const failed = Promise.reject(new TypeError("Failed to fetch dynamically imported module"));
    failed.catch(() => {});
    boot.preloadMatchedRoute.mockReturnValue(failed);

    await bootAt("/jobs", "<main>Every word of Find jobs</main>", true);
    await new Promise(resolve => setTimeout(resolve, 20));

    expect(boot.hydrateRoot).not.toHaveBeenCalled();
    expect(boot.createRoot).not.toHaveBeenCalled();
    expect(document.getElementById("root")!.textContent).toBe("Every word of Find jobs");
    // index.html's guard then says so on the next press, rather than holding it in silence.
    expect(presses.fail).toHaveBeenCalledTimes(1);
  });

  // On a slow link the page's chunk can be many seconds behind the entry script. Mounting without it draws the Suspense
  // "Loading" screen over the readable page and empties its fields.
  it("waits for a prerendered page's own code however long it takes, and only a few seconds for its stylesheet", async () => {
    vi.useFakeTimers();
    try {
      let chunkLoaded: () => void = () => {};
      boot.preloadMatchedRoute.mockReturnValue(new Promise<void>((resolve) => { chunkLoaded = resolve; }));
      await bootAt("/jobs", "<main>Find jobs</main>", true);
      await vi.advanceTimersByTimeAsync(60_000);
      expect(boot.hydrateRoot).not.toHaveBeenCalled();
      chunkLoaded();
      await vi.advanceTimersByTimeAsync(0);
      expect(boot.hydrateRoot).toHaveBeenCalledTimes(1);

      boot.hydrateRoot.mockClear();
      boot.preloadMatchedRoute.mockReturnValue(Promise.resolve());
      // A stylesheet that never loads holds the page's code back for 3 seconds only.
      // Not put in the document: the test's DOM would try to fetch it.
      const all = document.querySelectorAll.bind(document);
      vi.spyOn(document, "querySelectorAll").mockImplementation(((selector: string) =>
        selector.includes('href^="/assets/"') ? [document.createElement("link")] : all(selector)) as typeof all);
      await bootAt("/jobs", "<main>Find jobs</main>", true);
      await vi.advanceTimersByTimeAsync(2_900);
      expect(boot.hydrateRoot).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(200);
      expect(boot.hydrateRoot).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
      vi.restoreAllMocks();
    }
  });

  // Owner, 2026-12-29 ("Send them home"): the home page's box is the same check (`blankCheck.ts`).
  it("opens the home page for a visit to the check page with nothing to show, keeping the address's tags", async () => {
    let chunkLoaded: () => void = () => {};
    boot.preloadMatchedRoute.mockReturnValue(new Promise<void>((resolve) => { chunkLoaded = resolve; }));
    await bootAt("/post?utm_source=newsletter", "<main>Check your job</main>", true);
    expect(window.location.pathname + window.location.search).toBe("/?utm_source=newsletter");
    expect(boot.preloadMatchedRoute).toHaveBeenCalledWith("/");
    // The form built at the old address stays on screen until the home page's code is in, and takes no words meanwhile.
    const root = document.getElementById("root")!;
    expect(root.inert).toBe(true);
    chunkLoaded();
    await vi.waitFor(() => expect(boot.createRoot).toHaveBeenCalledTimes(1));
    expect(boot.hydrateRoot).not.toHaveBeenCalled();
    expect(root.inert).toBe(false);
  });

  it("opens the check page as it is for a job handed over from the home page", async () => {
    boot.preloadMatchedRoute.mockReturnValue(Promise.resolve());
    await bootAt("/post?job=Fold+towels", "<main>Check your job</main>", true);
    await vi.waitFor(() => expect(boot.hydrateRoot).toHaveBeenCalledTimes(1));
    expect(window.location.pathname).toBe("/post");
    expect(document.getElementById("root")!.inert).toBe(false);
  });

  it("draws an email link's page afresh instead of hydrating the form built at that address", async () => {
    document.documentElement.setAttribute("data-own-page", "");
    try {
      boot.preloadMatchedRoute.mockReturnValue(Promise.resolve());
      await bootAt("/post", "<main>Check your job</main>", true);
      await vi.waitFor(() => expect(boot.createRoot).toHaveBeenCalledTimes(1));
      expect(boot.hydrateRoot).not.toHaveBeenCalled();
    } finally {
      document.documentElement.removeAttribute("data-own-page");
    }
  });
});
