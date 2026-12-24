/**
 * How often a signed-in page reads the workspace again. The read checks the sign-in, reads and decrypts every job the
 * account owns and signs new picture addresses, and nothing on it moves by the second: every ten minutes while the tab is
 * in view (picture addresses last fifteen), and on coming back to the tab.
 */
import { act, cleanup, render } from "@testing-library/react";
import { focusManager, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const user = { uid: "uid-1", getIdToken: async () => "token" };
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ currentUser: user, loading: false }) }));
const requests = vi.hoisted(() => ({ count: 0, failing: false }));
vi.mock("@/lib/workspaceRequest", () => ({ WorkspaceRequestError: class extends Error { status = 500; },
  workspaceNeedsSetup: () => false, workspaceRequest: async () => { requests.count += 1; if (requests.failing) throw new Error("down"); return { profile: {} }; } }));

import { useWorkspace } from "@/lib/workspace";

function Page() {
  useWorkspace();
  return null;
}
const pass = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
const MINUTE = 60_000;

beforeEach(() => {
  vi.useFakeTimers();
  requests.count = 0;
  requests.failing = false;
  focusManager.setFocused(true);
});
afterEach(() => {
  cleanup();
  focusManager.setFocused(undefined);
  vi.useRealTimers();
});

describe("the workspace read", () => {
  it("is made once and then every ten minutes, not every thirty seconds", async () => {
    render(<QueryClientProvider client={new QueryClient()}><Page /></QueryClientProvider>);
    await pass(0);
    expect(requests.count).toBe(1);
    await pass(60 * MINUTE);
    expect(requests.count).toBe(7);
  });

  it("is asked for again within a minute after a failure, so a page that could not load does not wait ten", async () => {
    requests.failing = true;
    render(<QueryClientProvider client={new QueryClient()}><Page /></QueryClientProvider>);
    await pass(5_000);
    const failed = requests.count;
    requests.failing = false;
    await pass(MINUTE);
    expect(requests.count).toBe(failed + 1);
    await pass(9 * MINUTE);
    expect(requests.count).toBe(failed + 1);
  });

  it("is made again on coming back to the tab, unless it was read in the last minute", async () => {
    render(<QueryClientProvider client={new QueryClient()}><Page /></QueryClientProvider>);
    await pass(0);
    const leaveAndReturn = async (away: number) => {
      await act(async () => { focusManager.setFocused(false); });
      await pass(away);
      await act(async () => { focusManager.setFocused(true); });
      await pass(0);
    };
    await leaveAndReturn(30_000);
    expect(requests.count).toBe(1);
    await leaveAndReturn(2 * MINUTE);
    expect(requests.count).toBe(2);
  });
});
