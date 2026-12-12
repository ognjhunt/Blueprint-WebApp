/**
 * A first-time visitor on a marketing page never downloads Firebase, and a
 * page that loads it on its own still gets a live auth listener.
 */
import { act, cleanup, render, waitFor } from "@testing-library/react";
import { hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const firebaseMock = vi.hoisted(() => ({
  onAuthStateChanged: vi.fn(() => () => {}),
  firebasePersistence: vi.fn(async () => {}),
}));

const route = vi.hoisted(() => ({ path: "/pricing" }));
vi.mock("wouter", () => ({ useLocation: () => [route.path, vi.fn()] }));
vi.mock("@/lib/firebase", () => ({
  auth: {},
  browserLocalPersistence: {},
  firebasePersistence: firebaseMock.firebasePersistence,
  onAuthStateChanged: firebaseMock.onAuthStateChanged,
  getUserData: vi.fn(async () => null),
}));

import { AuthProvider, useAuth } from "@/contexts/AuthContext";
import { markFirebaseClientLoaded, resetFirebaseClientLoadedForTests } from "@/lib/firebaseLoadSignal";

const databases = vi.fn(async () => [] as Array<{ name?: string }>);

beforeEach(() => {
  resetFirebaseClientLoadedForTests();
  firebaseMock.onAuthStateChanged.mockClear();
  firebaseMock.firebasePersistence.mockClear();
  databases.mockReset().mockResolvedValue([]);
  vi.stubGlobal("indexedDB", { databases });
  vi.stubGlobal("requestIdleCallback", (task: () => void) => setTimeout(task, 0));
  vi.stubGlobal("cancelIdleCallback", (id: number) => clearTimeout(id));
  window.localStorage.clear();
  route.path = "/pricing";
});

afterEach(() => {
  // Unmount while the idle-callback stubs still exist.
  cleanup();
  vi.unstubAllGlobals();
});

async function settle() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 20));
  });
}

describe("AuthProvider on a public page", () => {
  it("does not load Firebase for a browser with no session", async () => {
    render(<AuthProvider><p>page</p></AuthProvider>);
    await settle();

    expect(databases).toHaveBeenCalled();
    expect(firebaseMock.onAuthStateChanged).not.toHaveBeenCalled();
    expect(firebaseMock.firebasePersistence).not.toHaveBeenCalled();
  });

  it("starts listening as soon as another page loads the client", async () => {
    render(<AuthProvider><p>page</p></AuthProvider>);
    await settle();

    act(() => markFirebaseClientLoaded());

    await waitFor(() => expect(firebaseMock.onAuthStateChanged).toHaveBeenCalledTimes(1));
    expect(firebaseMock.firebasePersistence).toHaveBeenCalledTimes(1);
  });

  it("loads Firebase after page load when the browser holds a session", async () => {
    databases.mockResolvedValue([{ name: "firebaseLocalStorageDb" }]);
    render(<AuthProvider><p>page</p></AuthProvider>);

    await waitFor(() => expect(firebaseMock.onAuthStateChanged).toHaveBeenCalledTimes(1));
  });
});

// Walk finding F1 (2026-12-02): the start form is prerendered and typed in at once. A browser holding a session checks
// it before anything else draws, which drew nothing over the prerendered form and then a second page under it; the start
// form reads `loading` itself, so it is drawn while the check runs. Other pages that wait for it still wait.
describe("AuthProvider while a held session is checked", () => {
  beforeEach(() => {
    window.localStorage.setItem("firebase:authUser:fixture-key:[DEFAULT]", JSON.stringify({ uid: "fixture" }));
  });

  it("draws the start form while the sign-in is checked", async () => {
    route.path = "/contact/site-operator";
    const view = render(<AuthProvider><p>start form</p></AuthProvider>);
    expect(view.getByText("start form")).toBeInTheDocument();
    await waitFor(() => expect(firebaseMock.onAuthStateChanged).toHaveBeenCalledTimes(1));
    expect(view.getByText("start form")).toBeInTheDocument();
  });

  it("still holds another signed-in page until the sign-in is checked", async () => {
    route.path = "/settings";
    const view = render(<AuthProvider><p>settings</p></AuthProvider>);
    await waitFor(() => expect(firebaseMock.onAuthStateChanged).toHaveBeenCalledTimes(1));
    expect(view.queryByText("settings")).toBeNull();
  });
});

// Stress test 2026-12-03 (known gaps). A session Firebase keeps in IndexedDB was found only after page load: the start form
// had taken up the signed-out copy by then and discarded what was typed. And /contact/robot-team, the other prerendered
// page that waited for a sign-in, drew a second copy of itself under the first for a signed-in company.
describe("AuthProvider on a page drawn while the sign-in loads", () => {
  /** Firebase's IndexedDB store holding these keys (`indexedDBLocalPersistence`). */
  function firebaseStore(keys: string[]) {
    const open = vi.fn(() => {
      const request: Record<string, any> = {};
      setTimeout(() => {
        request.result = {
          objectStoreNames: { contains: (name: string) => name === "firebaseLocalStorage" },
          transaction: () => ({ objectStore: () => ({ getAllKeys: () => {
            const read: Record<string, any> = {};
            setTimeout(() => { read.result = keys; read.onsuccess?.(); }, 0);
            return read;
          } }) }),
          close: () => {},
        };
        request.onsuccess?.();
      }, 0);
      return request;
    });
    databases.mockResolvedValue([{ name: "firebaseLocalStorageDb" }]);
    vi.stubGlobal("indexedDB", { databases, open });
    return open;
  }
  function Loading() {
    const { loading, currentUser } = useAuth();
    return <p>{loading ? "loading" : currentUser ? `signed in ${currentUser.uid}` : "signed out"}</p>;
  }

  beforeEach(() => {
    // After page load never comes: the start form must not wait for it to learn its account.
    vi.stubGlobal("requestIdleCallback", () => 0);
    route.path = "/contact/site-operator";
  });

  it("holds loading on the start form until a session kept in IndexedDB answers", async () => {
    firebaseStore(["firebase:authUser:fixture-key:[DEFAULT]"]);
    let answer: ((user: unknown) => void) | undefined;
    firebaseMock.onAuthStateChanged.mockImplementation(((_auth: unknown, next: (user: unknown) => void) => {
      answer = next;
      return () => {};
    }) as never);
    const view = render(<AuthProvider><Loading /></AuthProvider>);
    expect(view.getByText("loading")).toBeInTheDocument();
    await waitFor(() => expect(firebaseMock.onAuthStateChanged).toHaveBeenCalledTimes(1));
    await settle();
    expect(view.getByText("loading")).toBeInTheDocument();
    await act(async () => { await answer?.({ uid: "held", getIdTokenResult: async () => ({ claims: {} }) }); });
    await waitFor(() => expect(view.getByText("signed in held")).toBeInTheDocument());
  });

  it("ends loading at once, without Firebase, for a browser whose store holds no user", async () => {
    const open = firebaseStore([]);
    const view = render(<AuthProvider><Loading /></AuthProvider>);
    await waitFor(() => expect(view.getByText("signed out")).toBeInTheDocument());
    expect(open).toHaveBeenCalledTimes(1);
    expect(firebaseMock.onAuthStateChanged).not.toHaveBeenCalled();
  });

  it("ends loading at once for a browser with no Firebase database", async () => {
    const view = render(<AuthProvider><Loading /></AuthProvider>);
    await waitFor(() => expect(view.getByText("signed out")).toBeInTheDocument());
    expect(firebaseMock.onAuthStateChanged).not.toHaveBeenCalled();
  });

  it("draws /contact/robot-team while a held session is checked", async () => {
    window.localStorage.setItem("firebase:authUser:fixture-key:[DEFAULT]", JSON.stringify({ uid: "fixture" }));
    route.path = "/contact/robot-team";
    const view = render(<AuthProvider><p>robot team</p></AuthProvider>);
    expect(view.getByText("robot team")).toBeInTheDocument();
    await waitFor(() => expect(firebaseMock.onAuthStateChanged).toHaveBeenCalledTimes(1));
    expect(view.getByText("robot team")).toBeInTheDocument();
  });
});

// Measured layout shift (2026-12-12) on /contact/robot-team after "Accept and see jobs": the page and its header were first
// drawn as a visitor's while the sign-in was checked. A page drawn while the sign-in loads may choose its signed-in layout
// from `sessionHeld`; the prerendered page it adopts is a visitor's, so that render must still match it.
describe("AuthProvider says whether this browser holds a saved session", () => {
  const SESSION_KEY = "firebase:authUser:fixture-key:[DEFAULT]";
  function Held({ seen }: { seen: boolean[] }) {
    const { sessionHeld, loading, currentUser } = useAuth();
    seen.push(sessionHeld);
    return <p>{sessionHeld ? "session held" : "no session"} {loading ? "loading" : "known"} {currentUser ? "signed in" : "no account"}</p>;
  }
  beforeEach(() => {
    route.path = "/contact/robot-team";
  });

  it("from the first render in a browser that holds one, before the sign-in answers", () => {
    window.localStorage.setItem(SESSION_KEY, JSON.stringify({ uid: "fixture" }));
    const seen: boolean[] = [];
    const view = render(<AuthProvider><Held seen={seen} /></AuthProvider>);
    expect(seen[0]).toBe(true);
    expect(view.getByText("session held loading no account")).toBeInTheDocument();
  });

  it("never in a browser that holds none", async () => {
    const seen: boolean[] = [];
    render(<AuthProvider><Held seen={seen} /></AuthProvider>);
    await settle();
    expect(seen.length).toBeGreaterThan(0);
    expect(seen.every(held => held === false)).toBe(true);
  });

  // Firebase's start (`getAuth`: IndexedDB first, then local storage) moves a user it finds in local storage into
  // IndexedDB and deletes the local key; the provider's `setPersistence` moves it back only afterwards. On a throttled
  // phone that window covered the page's adoption and the sign-in's answer (measured 2026-12-12, `/contact/robot-team`).
  it("in a browser that held one when the page loaded, while Firebase's start has moved it out of local storage", async () => {
    vi.resetModules();
    window.localStorage.setItem(SESSION_KEY, JSON.stringify({ uid: "fixture" }));
    const loaded = await import("@/contexts/AuthContext");
    window.localStorage.removeItem(SESSION_KEY);
    const seen: boolean[] = [];
    function HeldAtLoad() {
      const { sessionHeld } = loaded.useAuth();
      seen.push(sessionHeld);
      return <p>{sessionHeld ? "session held" : "no session"}</p>;
    }
    const view = render(<loaded.AuthProvider><HeldAtLoad /></loaded.AuthProvider>);
    await settle();
    view.rerender(<loaded.AuthProvider><HeldAtLoad /></loaded.AuthProvider>);
    expect(seen.length).toBeGreaterThan(1);
    expect(seen.every(held => held === true)).toBe(true);
    expect(view.getByText("session held")).toBeInTheDocument();
  });

  it("once a sign-in on the page saves one, in a browser that held none when it loaded", async () => {
    const seen: boolean[] = [];
    const view = render(<AuthProvider><Held seen={seen} /></AuthProvider>);
    await settle();
    expect(seen.at(-1)).toBe(false);
    window.localStorage.setItem(SESSION_KEY, JSON.stringify({ uid: "fixture" }));
    view.rerender(<AuthProvider><Held seen={seen} /></AuthProvider>);
    expect(seen.at(-1)).toBe(true);
  });

  it("not while React adopts the prerendered page, which is a visitor's, and straight after it", async () => {
    window.localStorage.setItem(SESSION_KEY, JSON.stringify({ uid: "fixture" }));
    const markup = renderToString(<AuthProvider><Held seen={[]} /></AuthProvider>);
    expect(markup).toContain("no session");
    const container = document.createElement("div");
    container.innerHTML = markup;
    document.body.appendChild(container);
    const seen: boolean[] = [];
    const mismatch = vi.fn();
    let root: ReturnType<typeof hydrateRoot> | undefined;
    await act(async () => {
      root = hydrateRoot(container, <AuthProvider><Held seen={seen} /></AuthProvider>, { onRecoverableError: mismatch });
    });
    expect(seen[0]).toBe(false);
    expect(mismatch).not.toHaveBeenCalled();
    expect(container).toHaveTextContent("session held");
    act(() => root?.unmount());
    container.remove();
  });
});
