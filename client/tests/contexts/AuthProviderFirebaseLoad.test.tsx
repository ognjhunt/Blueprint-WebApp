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
  /** The account's record (Firestore), read once the sign-in answers a user. */
  getUserData: vi.fn(async (_uid: string): Promise<unknown> => null),
  logOut: vi.fn(async () => {}),
}));

const route = vi.hoisted(() => ({ path: "/pricing" }));
vi.mock("wouter", () => ({ useLocation: () => [route.path, vi.fn()] }));
vi.mock("@/lib/firebase", () => ({
  auth: {},
  browserLocalPersistence: {},
  firebasePersistence: firebaseMock.firebasePersistence,
  onAuthStateChanged: firebaseMock.onAuthStateChanged,
  getUserData: firebaseMock.getUserData,
  logOut: firebaseMock.logOut,
}));
// A sign-out clears the leaving account's saved recovery details; that store is tested on its own.
vi.mock("@/lib/siteCaptureDraft", () => ({ clearSiteCaptureRecoveryForAccount: vi.fn(async () => true) }));

import { AuthProvider, useAuth } from "@/contexts/AuthContext";
import { markFirebaseClientLoaded, resetFirebaseClientLoadedForTests } from "@/lib/firebaseLoadSignal";

const databases = vi.fn(async () => [] as Array<{ name?: string }>);

beforeEach(() => {
  resetFirebaseClientLoadedForTests();
  firebaseMock.onAuthStateChanged.mockClear();
  firebaseMock.firebasePersistence.mockClear();
  firebaseMock.getUserData.mockClear();
  firebaseMock.logOut.mockClear();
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

// Firebase's own start (`getAuth`: IndexedDB first, then local storage) moves a saved user out of local storage into
// IndexedDB and deletes the local key; the provider's `setPersistence(browserLocalPersistence)` moves it back afterwards.
// Whether the page starts its sign-in at once was read from local storage on every render, so on a page that reads the
// sign-in it turned off in that window and on again: each time, the provider dropped its auth listener, added another and
// read the account's record again, and a page that waits for the sign-in (`/settings`) was drawn before the record came:
// signed out, or signed in without the record. Before this change: 3 listeners and 3 record reads when Firebase started
// after the page was drawn (the laptop's order), 2 and 2 when it started first (the phone's).
describe("AuthProvider starts a page's sign-in once while Firebase starts", () => {
  const SESSION_KEY = "firebase:authUser:fixture-key:[DEFAULT]";
  const ACCOUNT = { uid: "company-1", getIdTokenResult: async () => ({ claims: {} }) };
  type AuthModule = typeof import("@/contexts/AuthContext");

  /**
   * Firebase's sign-in as the provider meets it: every listener hears the user once Firebase knows it, and a listener added
   * after that hears it at once. The account's record answers every read once `record` is called. A sign-out removes the
   * saved session and is heard like a sign-in.
   */
  function firebaseAnswers() {
    const listeners = new Set<(user: unknown) => Promise<void> | void>();
    let known: { user: unknown } | null = null;
    firebaseMock.onAuthStateChanged.mockImplementation(((_auth: unknown, next: (user: unknown) => Promise<void>) => {
      listeners.add(next);
      if (known) { const { user } = known; void Promise.resolve().then(() => next(user)); }
      return () => { listeners.delete(next); };
    }) as never);
    let record: (data: unknown) => void = () => undefined;
    const recordRead = new Promise((resolve) => { record = resolve; });
    firebaseMock.getUserData.mockImplementation(() => recordRead);
    const answer = (user: unknown) => { known = { user }; return Promise.all([...listeners].map((listener) => listener(user))); };
    firebaseMock.logOut.mockImplementation(async () => {
      window.localStorage.removeItem(SESSION_KEY);
      await answer(null);
    });
    return { answer, record: () => record({ buyerType: "robot_team", finishedOnboarding: true }), listening: () => listeners.size };
  }

  /** The provider's code as a full load runs it: whether the browser holds a saved session is read as the code first runs. */
  async function loadProvider(sessionSaved: boolean) {
    vi.resetModules();
    if (sessionSaved) window.localStorage.setItem(SESSION_KEY, JSON.stringify({ uid: "fixture" }));
    const [auth, signal] = await Promise.all([import("@/contexts/AuthContext"), import("@/lib/firebaseLoadSignal")]);
    return { auth, firebaseLoads: signal.markFirebaseClientLoaded };
  }

  /** The page under the provider: what it draws on each render goes into `seen`. */
  function pageOf(auth: AuthModule, seen: string[]) {
    const context: { current: ReturnType<AuthModule["useAuth"]> | null } = { current: null };
    function Account() {
      context.current = auth.useAuth();
      const { loading, currentUser, userData } = context.current;
      const drawn = loading ? "loading" : !currentUser ? "signed out"
        : `signed in ${currentUser.uid}${userData ? "" : " without its record"}`;
      seen.push(drawn);
      return <p>{drawn}</p>;
    }
    return { page: () => <auth.AuthProvider><Account /></auth.AuthProvider>, context };
  }

  /** The sign-in answers the account, then its record comes. */
  async function accountArrives(firebase: ReturnType<typeof firebaseAnswers>) {
    let signedIn: Promise<unknown> = Promise.resolve();
    await act(async () => { signedIn = firebase.answer(ACCOUNT); });
    await act(async () => { firebase.record(); await signedIn; });
  }

  afterEach(() => {
    firebaseMock.onAuthStateChanged.mockImplementation(() => () => {});
    firebaseMock.getUserData.mockImplementation(async () => null);
    firebaseMock.logOut.mockImplementation(async () => {});
  });

  // The laptop's order: the page is drawn, then Firebase starts before the sign-in answers.
  it.each(["/contact/robot-team", "/settings"])(
    "on %s, in a browser holding a session, when Firebase starts after the page is drawn",
    async (path) => {
      route.path = path;
      const { auth, firebaseLoads } = await loadProvider(true);
      const firebase = firebaseAnswers();
      const seen: string[] = [];
      const { page } = pageOf(auth, seen);
      const view = render(page());
      await waitFor(() => expect(firebaseMock.onAuthStateChanged).toHaveBeenCalledTimes(1));
      act(() => {
        window.localStorage.removeItem(SESSION_KEY);
        firebaseLoads();
      });
      await accountArrives(firebase);
      // `setPersistence` moves the user back into local storage.
      window.localStorage.setItem(SESSION_KEY, JSON.stringify({ uid: "fixture" }));
      view.rerender(page());
      await settle();

      expect(view.getByText("signed in company-1")).toBeInTheDocument();
      expect(firebaseMock.onAuthStateChanged).toHaveBeenCalledTimes(1);
      expect(firebase.listening()).toBe(1);
      expect(firebaseMock.getUserData).toHaveBeenCalledTimes(1);
      expect(seen).not.toContain("signed out");
      expect(seen).not.toContain("signed in company-1 without its record");
    },
  );

  // The phone's order: Firebase, started at boot (`startFirebaseEarly`), is in before the page is drawn.
  it.each(["/contact/robot-team", "/settings"])(
    "on %s, in a browser holding a session, when Firebase started before the page is drawn",
    async (path) => {
      route.path = path;
      const { auth, firebaseLoads } = await loadProvider(true);
      const firebase = firebaseAnswers();
      window.localStorage.removeItem(SESSION_KEY);
      firebaseLoads();
      const seen: string[] = [];
      const { page } = pageOf(auth, seen);
      const view = render(page());
      await waitFor(() => expect(firebaseMock.onAuthStateChanged).toHaveBeenCalledTimes(1));
      await accountArrives(firebase);
      window.localStorage.setItem(SESSION_KEY, JSON.stringify({ uid: "fixture" }));
      view.rerender(page());
      await settle();

      expect(view.getByText("signed in company-1")).toBeInTheDocument();
      expect(firebaseMock.onAuthStateChanged).toHaveBeenCalledTimes(1);
      expect(firebase.listening()).toBe(1);
      expect(firebaseMock.getUserData).toHaveBeenCalledTimes(1);
      expect(seen).not.toContain("signed out");
      expect(seen).not.toContain("signed in company-1 without its record");
    },
  );

  // A sign-in on the page itself (the claim page's form) saves a session the page did not load with. The listener the page
  // started when it loaded Firebase hears it, the sign-out after it (which still clears the account) and a second sign-in;
  // before, the saved session made the provider add a second listener, which read the record again.
  it("keeps one listener through a sign-in and a sign-out on a page, in a browser that held no session when it loaded", async () => {
    route.path = "/claim/claim-token";
    const { auth, firebaseLoads } = await loadProvider(false);
    const firebase = firebaseAnswers();
    const seen: string[] = [];
    const { page, context } = pageOf(auth, seen);
    const view = render(page());
    await settle();
    expect(firebaseMock.onAuthStateChanged).not.toHaveBeenCalled();
    // The page loads Firebase for its own form.
    act(() => firebaseLoads());
    await waitFor(() => expect(firebaseMock.onAuthStateChanged).toHaveBeenCalledTimes(1));
    await act(async () => { await firebase.answer(null); });
    expect(view.getByText("signed out")).toBeInTheDocument();

    window.localStorage.setItem(SESSION_KEY, JSON.stringify({ uid: "fixture" }));
    await accountArrives(firebase);
    await settle();
    expect(view.getByText("signed in company-1")).toBeInTheDocument();
    expect(firebaseMock.onAuthStateChanged).toHaveBeenCalledTimes(1);
    expect(firebaseMock.getUserData).toHaveBeenCalledTimes(1);

    await act(async () => { await context.current?.logout(); });
    await settle();
    expect(view.getByText("signed out")).toBeInTheDocument();
    expect(context.current?.userData).toBeNull();
    expect(context.current?.tokenClaims).toBeNull();

    window.localStorage.setItem(SESSION_KEY, JSON.stringify({ uid: "fixture" }));
    await accountArrives(firebase);
    await settle();
    expect(view.getByText("signed in company-1")).toBeInTheDocument();
    expect(firebaseMock.onAuthStateChanged).toHaveBeenCalledTimes(1);
    expect(firebase.listening()).toBe(1);
    // One read for each sign-in.
    expect(firebaseMock.getUserData).toHaveBeenCalledTimes(2);
  });
});
