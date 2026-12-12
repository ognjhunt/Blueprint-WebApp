/**
 * main.tsx starts loading Firebase at boot, alongside the page's chunk, on a page whose AuthProvider starts the sign-in
 * at once. Before, Firebase started only from the provider's effect after React mounted, and a prerendered page mounts
 * only once its chunk is in: on a throttled phone, signed in, `/contact/robot-team`'s chunks were in at 1.0 s and the
 * Firebase chunks, already cached, were imported at 1.26 s. A visitor with no session on a page that only reads the
 * sign-in, and anyone on a marketing page, still never downloads it.
 */
import { cleanup, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const firebaseMock = vi.hoisted(() => ({
  /** Called each time the Firebase client module evaluates, which is what downloads and starts the SDK. */
  imported: vi.fn(),
  failNextImport: false,
  onAuthStateChanged: vi.fn(() => () => {}),
  firebasePersistence: vi.fn(async () => {}),
}));

const route = vi.hoisted(() => ({ path: "/" }));
vi.mock("wouter", () => ({ useLocation: () => [route.path, vi.fn()] }));
/** The Firebase client module, as the existing AuthProvider tests mock it; each evaluation counts as one load. */
const firebaseModule = vi.hoisted(() => () => {
  firebaseMock.imported();
  if (firebaseMock.failNextImport) {
    firebaseMock.failNextImport = false;
    throw new Error("The Firebase chunk did not load.");
  }
  return {
    auth: {},
    browserLocalPersistence: {},
    firebasePersistence: firebaseMock.firebasePersistence,
    onAuthStateChanged: firebaseMock.onAuthStateChanged,
    getUserData: async () => null,
  };
});
vi.mock("@/lib/firebase", firebaseModule);

const SESSION_KEY = "firebase:authUser:fixture-key:[DEFAULT]";

/** A fresh copy of the auth module, so each test starts with no Firebase load in flight. */
async function freshAuthModule() {
  vi.resetModules();
  // Mocked again so the next import evaluates it again: resetModules keeps a mocked module's first result.
  vi.doMock("@/lib/firebase", firebaseModule);
  return import("@/contexts/AuthContext");
}

/** Lets a started import finish. */
async function settle() {
  await new Promise((resolve) => setTimeout(resolve, 20));
}

beforeEach(() => {
  firebaseMock.imported.mockClear();
  firebaseMock.failNextImport = false;
  firebaseMock.onAuthStateChanged.mockClear();
  firebaseMock.firebasePersistence.mockClear();
  // After page load never comes: nothing here may load Firebase but the early start and the provider's own call.
  vi.stubGlobal("requestIdleCallback", () => 0);
  vi.stubGlobal("cancelIdleCallback", () => {});
  vi.stubGlobal("indexedDB", { databases: vi.fn(async () => []) });
  window.localStorage.clear();
  window.sessionStorage.clear();
  route.path = "/";
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.localStorage.clear();
  window.sessionStorage.clear();
});

describe("startFirebaseEarly", () => {
  it.each(["/app", "/app/jobs/job-1", "/admin", "/dashboard"])(
    "loads Firebase at boot on %s, a page that needs an account",
    async (path) => {
      const { startFirebaseEarly } = await freshAuthModule();
      startFirebaseEarly(path);
      await waitFor(() => expect(firebaseMock.imported).toHaveBeenCalledTimes(1));
    },
  );

  it.each(["/contact/robot-team", "/contact/site-operator", "/settings", "/jobs/job-1"])(
    "loads Firebase at boot on %s for a browser holding a session in local storage",
    async (path) => {
      window.localStorage.setItem(SESSION_KEY, JSON.stringify({ uid: "fixture" }));
      const { startFirebaseEarly } = await freshAuthModule();
      startFirebaseEarly(path);
      await waitFor(() => expect(firebaseMock.imported).toHaveBeenCalledTimes(1));
    },
  );

  it("loads Firebase at boot for a session kept in session storage", async () => {
    window.sessionStorage.setItem(SESSION_KEY, JSON.stringify({ uid: "fixture" }));
    const { startFirebaseEarly } = await freshAuthModule();
    startFirebaseEarly("/contact/robot-team");
    await waitFor(() => expect(firebaseMock.imported).toHaveBeenCalledTimes(1));
  });

  it.each(["/contact/robot-team", "/contact/site-operator", "/settings", "/jobs/job-1"])(
    "does not load Firebase on %s for a browser with no session",
    async (path) => {
      const { startFirebaseEarly } = await freshAuthModule();
      startFirebaseEarly(path);
      await settle();
      expect(firebaseMock.imported).not.toHaveBeenCalled();
    },
  );

  it.each(["/", "/pricing", "/robot-teams", "/login"])(
    "does not load Firebase on %s, a marketing page, even for a browser holding a session",
    async (path) => {
      const { startFirebaseEarly } = await freshAuthModule();
      startFirebaseEarly(path);
      await settle();
      expect(firebaseMock.imported).not.toHaveBeenCalled();

      window.localStorage.setItem(SESSION_KEY, JSON.stringify({ uid: "fixture" }));
      startFirebaseEarly(path);
      await settle();
      expect(firebaseMock.imported).not.toHaveBeenCalled();
    },
  );

  it("does nothing on the server", async () => {
    const { startFirebaseEarly } = await freshAuthModule();
    vi.stubGlobal("window", undefined);
    expect(() => startFirebaseEarly("/app")).not.toThrow();
    vi.unstubAllGlobals();
    await settle();
    expect(firebaseMock.imported).not.toHaveBeenCalled();
  });

  it("shares one load with a second call and with AuthProvider", async () => {
    window.localStorage.setItem(SESSION_KEY, JSON.stringify({ uid: "fixture" }));
    const { startFirebaseEarly, AuthProvider } = await freshAuthModule();
    startFirebaseEarly("/contact/robot-team");
    startFirebaseEarly("/contact/robot-team");
    // Started before React mounts: the provider has not rendered yet.
    await waitFor(() => expect(firebaseMock.imported).toHaveBeenCalledTimes(1));

    route.path = "/contact/robot-team";
    render(<AuthProvider><p>robot team</p></AuthProvider>);
    await waitFor(() => expect(firebaseMock.onAuthStateChanged).toHaveBeenCalledTimes(1));
    expect(firebaseMock.firebasePersistence).toHaveBeenCalledTimes(1);
    expect(firebaseMock.imported).toHaveBeenCalledTimes(1);
  });

  it("leaves a failed early load for the provider to report, not as an unhandled rejection", async () => {
    const unhandled = vi.fn();
    process.on("unhandledRejection", unhandled);
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      firebaseMock.failNextImport = true;
      const { startFirebaseEarly, AuthProvider } = await freshAuthModule();
      startFirebaseEarly("/app");
      await settle();
      expect(firebaseMock.imported).toHaveBeenCalledTimes(1);
      expect(unhandled).not.toHaveBeenCalled();

      // The provider's own call loads it again and starts listening, as it did before the early start.
      route.path = "/app";
      render(<AuthProvider><p>app</p></AuthProvider>);
      await waitFor(() => expect(firebaseMock.onAuthStateChanged).toHaveBeenCalledTimes(1));
      expect(firebaseMock.imported).toHaveBeenCalledTimes(2);
    } finally {
      process.off("unhandledRejection", unhandled);
      consoleError.mockRestore();
    }
  });
});
