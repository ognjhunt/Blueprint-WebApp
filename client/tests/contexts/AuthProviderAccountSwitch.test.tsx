/**
 * The account record and claims always belong to the signed-in user, and a sign-in that is slow to answer is not read as
 * signed out. The actual AuthProvider and ProtectedRoute; Firebase is a mock whose reads are answered by hand.
 */
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const fixture = vi.hoisted(() => ({
  listener: null as null | ((user: unknown) => Promise<void>), context: null as any, path: "/admin/jobs",
  navigate: vi.fn(), seen: [] as Array<{ user: string | null; record: string | null; claims: string | null }>,
  reads: new Map<string, Array<{ resolve: (data: unknown) => void; reject: (error: unknown) => void }>>(),
}));
vi.mock("wouter", () => ({ useLocation: () => [fixture.path, fixture.navigate], useSearch: () => "" }));
vi.mock("@/lib/operatorQaAuth", () => ({ resolveOperatorQaAuth: () => ({ enabled: false }) }));
vi.mock("@/lib/siteCaptureDraft", () => ({ clearSiteCaptureRecoveryForAccount: vi.fn(async () => true) }));
vi.mock("@/lib/workspace", () => ({ prefetchWorkspace: vi.fn(async () => {}) }));
vi.mock("@/lib/firebase", () => ({
  auth: {}, browserLocalPersistence: {}, firebasePersistence: vi.fn(async () => {}), logOut: vi.fn(async () => {}),
  onAuthStateChanged: vi.fn((_auth: unknown, next: (user: unknown) => Promise<void>) => { fixture.listener = next; return () => {}; }),
  getUserData: vi.fn((uid: string) => new Promise((resolve, reject) => {
    fixture.reads.set(uid, [...(fixture.reads.get(uid) ?? []), { resolve, reject }]);
  })),
}));

import { AuthProvider, useAuth } from "@/contexts/AuthContext";
import ProtectedRoute, { ACCOUNT_RECORD_WAIT_MS } from "@/components/ProtectedRoute";

const record = (uid: string) => ({ uid, role: "admin", buyerType: "site_operator" });
const user = (uid: string) => ({ uid, getIdTokenResult: async () => ({ claims: { admin: true, owner: uid } }) });

function Probe() {
  const context = useAuth();
  fixture.context = context;
  fixture.seen.push({ user: context.currentUser?.uid ?? null, record: (context.userData as { uid?: string } | null)?.uid ?? null,
    claims: (context.tokenClaims as { owner?: string } | null)?.owner ?? null });
  return null;
}
const settle = () => act(async () => { await vi.advanceTimersByTimeAsync(20); });
const emit = async (uid: string | null) => { await act(async () => { void fixture.listener!(uid ? user(uid) : null); }); await settle(); };
const answer = async (uid: string) => { await act(async () => { fixture.reads.get(uid)!.shift()!.resolve(record(uid)); }); await settle(); };
const fail = async (uid: string) => { await act(async () => { fixture.reads.get(uid)!.shift()!.reject(new Error("offline")); }); await settle(); };
const state = () => fixture.seen.at(-1)!;

async function open(path = "/admin/jobs") {
  fixture.path = path;
  window.history.replaceState({}, "", path);
  render(<AuthProvider><Probe /><ProtectedRoute><p>Private page of {""}<Who /></p></ProtectedRoute></AuthProvider>);
  await settle();
}
function Who() { return <span>{useAuth().currentUser?.uid}</span>; }

beforeEach(() => {
  vi.useFakeTimers();
  fixture.listener = null; fixture.context = null; fixture.seen = []; fixture.reads.clear(); fixture.navigate.mockReset();
  window.localStorage.clear(); window.sessionStorage.clear();
  window.localStorage.setItem("firebase:authUser:key:[DEFAULT]", "{}");
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals(); window.history.replaceState({}, "", "/"); });

const neverAnotherAccounts = () => {
  for (const seen of fixture.seen) {
    if (seen.record) expect(seen.record).toBe(seen.user);
    if (seen.claims) expect(seen.claims).toBe(seen.user);
  }
};

describe("the record and claims belong to the signed-in account", () => {
  const openAsA = async () => { await open(); await emit("a"); await answer("a"); expect(screen.getByText(/Private page of/)).toHaveTextContent("a"); };

  it("drops the first account's record when another signs in and its own cannot be read", async () => {
    await openAsA();
    await emit("b");
    expect(state()).toEqual({ user: "b", record: null, claims: null });
    await fail("b");
    expect(state()).toEqual({ user: "b", record: null, claims: null });
    expect(screen.queryByText(/Private page of/)).toBeNull();
    neverAnotherAccounts();
  });

  it("ignores a read that lands after that account signed out", async () => {
    await open();
    await emit("a");
    await emit(null);
    await answer("a");
    expect(state()).toEqual({ user: null, record: null, claims: null });
    neverAnotherAccounts();
  });

  it("ignores a read that lands after another account's", async () => {
    await open();
    await emit("a");
    await emit("b");
    await answer("b");
    await answer("a");
    expect(state()).toEqual({ user: "b", record: "b", claims: "b" });
    neverAnotherAccounts();
  });

  it("keeps the page while the same account is announced again", async () => {
    await openAsA();
    const page = screen.getByText(/Private page of/);
    await emit("a");
    expect(screen.getByText(/Private page of/)).toBe(page);
    await fail("a");
    expect(state()).toEqual({ user: "a", record: "a", claims: "a" });
  });

  it("draws the page afresh for another account, keeping nothing of the one before", async () => {
    await openAsA();
    const page = screen.getByText(/Private page of/);
    await emit("b");
    await answer("b");
    expect(screen.getByText(/Private page of/)).not.toBe(page);
    neverAnotherAccounts();
  });
});

describe("a sign-in that is slow to answer", () => {
  it("is waited for on the page asked for, however long, and drawn when it comes", async () => {
    await open("/app");
    await act(async () => { await vi.advanceTimersByTimeAsync(9_000); });
    expect(fixture.navigate).not.toHaveBeenCalled();
    await act(async () => { await vi.advanceTimersByTimeAsync(ACCOUNT_RECORD_WAIT_MS); });
    expect(screen.getByRole("alert")).toHaveTextContent("We could not load your account.");
    expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute("href", "/sign-in");
    expect(fixture.navigate).not.toHaveBeenCalled();
    await emit("a");
    await answer("a");
    expect(screen.getByText(/Private page of/)).toHaveTextContent("a");
    expect(screen.queryByRole("alert")).toBeNull();
    expect(fixture.navigate).not.toHaveBeenCalled();
  });

  it("leads to sign-in, in this page's place, once it answers nobody", async () => {
    await open("/app");
    await act(async () => { await vi.advanceTimersByTimeAsync(9_000); });
    await emit(null);
    expect(fixture.navigate).toHaveBeenCalledWith("/sign-in", { replace: true });
    expect(window.sessionStorage.getItem("redirectAfterAuth")).toBe("/app");
  });

  it("does not wait on a browser that holds no session", async () => {
    window.localStorage.clear();
    vi.stubGlobal("indexedDB", { databases: vi.fn(async () => []) });
    vi.stubGlobal("requestIdleCallback", (task: () => void) => setTimeout(task, 0));
    vi.stubGlobal("cancelIdleCallback", (id: number) => clearTimeout(id));
    await open("/settings");
    await settle();
    expect(fixture.navigate).toHaveBeenCalledWith("/sign-in", { replace: true });
  });
});
