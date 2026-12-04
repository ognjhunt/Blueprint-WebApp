/**
 * A first-time visitor on a marketing page never downloads Firebase, and a
 * page that loads it on its own still gets a live auth listener.
 */
import { act, cleanup, render, waitFor } from "@testing-library/react";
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

// Stress test 2026-12-04 (S-54): a page shows "Sign in" or the account by `currentUser`, which is null until Firebase has
// read a saved sign-in; `accountPending` says that a saved one is being read, so a page draws neither in that moment.
describe("AuthProvider's account while a saved sign-in is read", () => {
  function Account() {
    const { accountPending, currentUser } = useAuth();
    return <p data-testid="account">{accountPending ? "pending" : currentUser ? "signed in" : "signed out"}</p>;
  }

  it("is pending from the first draw while a saved sign-in is read, and not once Firebase answers", async () => {
    window.localStorage.setItem("firebase:authUser:fixture-key:[DEFAULT]", JSON.stringify({ uid: "fixture" }));
    let answer: (user: unknown) => void = () => undefined;
    firebaseMock.onAuthStateChanged.mockImplementation(((_auth: unknown, next: (user: unknown) => void) => {
      answer = next;
      return () => {};
    }) as never);
    const { getByTestId } = render(<AuthProvider><Account /></AuthProvider>);
    expect(getByTestId("account")).toHaveTextContent("pending");
    await waitFor(() => expect(firebaseMock.onAuthStateChanged).toHaveBeenCalledTimes(1));
    expect(getByTestId("account")).toHaveTextContent("pending");
    await act(async () => { answer({ uid: "fixture", getIdTokenResult: async () => ({ claims: {} }) }); });
    await waitFor(() => expect(getByTestId("account")).toHaveTextContent("signed in"));
    firebaseMock.onAuthStateChanged.mockReset().mockImplementation(() => () => {});
  });

  it("is never pending in a browser with no saved sign-in", async () => {
    const { getByTestId } = render(<AuthProvider><Account /></AuthProvider>);
    expect(getByTestId("account")).toHaveTextContent("signed out");
    await settle();
    expect(getByTestId("account")).toHaveTextContent("signed out");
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
