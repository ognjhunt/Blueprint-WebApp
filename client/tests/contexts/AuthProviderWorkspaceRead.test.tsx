/**
 * A deployment company's cold `/app` on a throttled phone (2026-12-12) waited on three reads in a row: the sign-in, the
 * account's record, then its workspace. The workspace read now starts once the sign-in answers a user, alongside the
 * record; the page is still drawn only once the record is in, and its own query picks up that read. The read goes into
 * the page's one query client (`@/lib/queryClient`), which the provider loads itself; the page is drawn with it.
 */
import { act, cleanup, render, waitFor } from "@testing-library/react";
import { QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const firebaseMock = vi.hoisted(() => ({
  listener: null as null | ((user: unknown) => Promise<void> | void),
  onAuthStateChanged: vi.fn(),
  getUserData: vi.fn(),
}));
const route = vi.hoisted(() => ({ path: "/app", search: "" }));
vi.mock("wouter", () => ({ useLocation: () => [route.path, vi.fn()], useSearch: () => route.search }));
vi.mock("@/lib/firebase", () => ({
  auth: {},
  browserLocalPersistence: {},
  firebasePersistence: vi.fn(async () => {}),
  onAuthStateChanged: firebaseMock.onAuthStateChanged,
  getUserData: firebaseMock.getUserData,
  logOut: vi.fn(async () => {}),
}));
vi.mock("@/lib/siteCaptureDraft", () => ({ clearSiteCaptureRecoveryForAccount: vi.fn(async () => true) }));

import { AuthProvider } from "@/contexts/AuthContext";
import ProtectedRoute from "@/components/ProtectedRoute";
import { useWorkspace } from "@/lib/workspace";
import { queryClient as client } from "@/lib/queryClient";

const fetchMock = vi.fn();

function signedIn(uid: string) {
  return {
    uid,
    emailVerified: true,
    getIdToken: vi.fn(async () => `own-token-${uid}`),
    getIdTokenResult: vi.fn(async () => ({ claims: {} })),
  };
}

/** The account's record, held until the test lets it in. */
function holdRecord() {
  let letIn!: (record: unknown) => void;
  firebaseMock.getUserData.mockImplementation(() => new Promise((resolve) => { letIn = resolve; }));
  return (uid: string) => letIn({ uid, email: `${uid}@example.com`, name: "Fixture" });
}

function workspaceCalls() {
  return fetchMock.mock.calls.filter(([url]) => url === "/api/workspace/");
}

function WorkspacePage() {
  const query = useWorkspace();
  return <p>{query.isLoading ? "loading" : `workspace of ${query.data?.profile.organization ?? "none"}`}</p>;
}

function at(path: string, search = "") {
  route.path = path;
  route.search = search;
  window.history.replaceState({}, "", `${path}${search ? `?${search}` : ""}`);
}

function draw(page: React.ReactNode = <ProtectedRoute><WorkspacePage /></ProtectedRoute>) {
  return render(
    <QueryClientProvider client={client}>
      <AuthProvider>{page}</AuthProvider>
    </QueryClientProvider>,
  );
}

async function listening() {
  await waitFor(() => expect(firebaseMock.listener).not.toBeNull());
}

async function answer(user: unknown) {
  await act(async () => {
    void firebaseMock.listener!(user);
    await new Promise((resolve) => setTimeout(resolve, 20));
  });
}

beforeEach(() => {
  firebaseMock.listener = null;
  firebaseMock.onAuthStateChanged.mockReset().mockImplementation((_auth: unknown, next: (user: unknown) => void) => {
    firebaseMock.listener = next;
    return () => {};
  });
  firebaseMock.getUserData.mockReset();
  fetchMock.mockReset().mockImplementation(async () =>
    new Response(JSON.stringify({ role: "robot_team", profile: { organization: "Fixture Robotics" }, tasks: [] })));
  vi.stubGlobal("fetch", fetchMock);
  vi.stubGlobal("indexedDB", { databases: vi.fn(async () => []) });
  window.localStorage.clear();
  // A signed-in browser holds its session, so `/settings` (a page that reads the sign-in) starts it at once, as `/app` does.
  window.localStorage.setItem("firebase:authUser:fixture-key:[DEFAULT]", JSON.stringify({ uid: "u1" }));
  at("/app");
});

afterEach(() => {
  cleanup();
  client.clear();
  vi.unstubAllGlobals();
  window.localStorage.clear();
  window.history.replaceState({}, "", "/");
});

describe("the workspace read on a signed-in page", () => {
  it("starts on /app while the account's record is still being read, with the user's own token, and draws nothing yet", async () => {
    const letRecordIn = holdRecord();
    const view = draw();
    await listening();

    await answer(signedIn("u1"));

    await waitFor(() => expect(workspaceCalls()).toHaveLength(1));
    expect(firebaseMock.getUserData).toHaveBeenCalledWith("u1");
    expect(workspaceCalls()[0][1]).toMatchObject({ method: "GET", headers: { Authorization: "Bearer own-token-u1" } });
    // The provider and ProtectedRoute still hold the page until the record is in.
    expect(view.container).toBeEmptyDOMElement();

    await act(async () => letRecordIn("u1"));

    await waitFor(() => expect(view.getByText("workspace of Fixture Robotics")).toBeInTheDocument());
    // The page's own query took up the read already made.
    expect(workspaceCalls()).toHaveLength(1);
  });

  it("starts on /settings, but not on its privacy page, which does not read the workspace", async () => {
    holdRecord();
    at("/settings");
    draw(<p>settings</p>);
    await listening();
    await answer(signedIn("u1"));
    await waitFor(() => expect(workspaceCalls()).toHaveLength(1));

    cleanup();
    fetchMock.mockClear();
    firebaseMock.listener = null;
    at("/settings", "privacy=1");
    draw(<p>privacy</p>);
    await listening();
    await answer(signedIn("u1"));
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("does not start on a signed-in page that does not read the workspace", async () => {
    holdRecord();
    at("/onboarding");
    draw(<p>onboarding</p>);
    await listening();

    await answer(signedIn("u1"));

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("does not start with no user", async () => {
    draw(<p>app</p>);
    await listening();

    await answer(null);

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("starts once per page load, for the first signed-in user only", async () => {
    firebaseMock.getUserData.mockImplementation(async (uid: string) => ({ uid, email: `${uid}@example.com` }));
    draw(<p>app</p>);
    await listening();

    await answer(signedIn("u1"));
    await answer(null);
    await answer(signedIn("u2"));

    expect(workspaceCalls()).toHaveLength(1);
    expect(workspaceCalls()[0][1]).toMatchObject({ headers: { Authorization: "Bearer own-token-u1" } });
  });

  it("leaves a failed read to the page, which asks again once drawn and reports it as before", async () => {
    fetchMock.mockImplementation(async () =>
      new Response(JSON.stringify({ error: "A site or robot-team account is required." }), { status: 403 }));
    const letRecordIn = holdRecord();
    const view = draw();
    await listening();

    await answer(signedIn("u1"));
    await waitFor(() => expect(workspaceCalls()).toHaveLength(1));

    await act(async () => letRecordIn("u1"));

    await waitFor(() => expect(view.getByText("workspace of none")).toBeInTheDocument());
    expect(workspaceCalls()).toHaveLength(2);
  });
});
