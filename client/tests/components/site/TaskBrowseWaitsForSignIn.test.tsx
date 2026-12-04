import { render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Find jobs on `/contact/robot-team` is drawn while the sign-in is checked (stress test 2026-12-03, known gap: a signed-in
 * company saw two copies of the page). The list is read once the sign-in is known, with the account when there is one:
 * never first as a signed-out visitor and again signed in.
 */
const auth = vi.hoisted(() => ({ loading: true, accountPending: false, currentUser: null as null | { uid: string; email: string } }));
vi.mock("@/contexts/AuthContext", () => ({ useOptionalAuth: () => auth, useAuth: () => auth }));
vi.mock("@/lib/firebaseAuthHeaders", () => ({ withFirebaseAuthHeaders: async (user: unknown, headers: Record<string, string> = {}) =>
  user ? { ...headers, Authorization: "Bearer test-token" } : headers }));
vi.mock("@/lib/csrf", () => ({ withCsrfHeader: async (headers: Record<string, string>) => ({ ...headers, "X-CSRF-Token": "local-test" }) }));
vi.mock("wouter", () => ({ useLocation: () => ["/contact/robot-team", vi.fn()], Link: ({ href, children }: { href: string; children: unknown }) =>
  <a href={href}>{children as never}</a> }));

const { TaskBrowse } = await import("@/components/site/TaskBrowse");
const { default: Contact } = await import("@/pages/Contact");

const fetchMock = vi.fn();
const access = { status: "approved", signedIn: true, emailVerified: true, allowed: true, staff: false };
beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  window.history.replaceState(null, "", "/contact/robot-team");
  auth.loading = true;
  auth.accountPending = false;
  auth.currentUser = null;
});

describe("Find jobs while the sign-in is checked", () => {
  it("reads nothing until the sign-in is known, then reads once with the account", async () => {
    fetchMock.mockResolvedValue({ ok: true, status: 200, json: async () => ({ access, items: [] }) });
    const view = render(<TaskBrowse />);
    await new Promise(resolve => setTimeout(resolve, 30));
    expect(fetchMock).not.toHaveBeenCalled();
    auth.loading = false;
    auth.currentUser = { uid: "company-1", email: "ops@north.example.test" };
    view.rerender(<TaskBrowse />);
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    const [url, init] = fetchMock.mock.calls[0] as [string, { headers: Record<string, string> }];
    expect(url).toBe("/api/site-worlds/tasks");
    expect(init.headers.Authorization).toBe("Bearer test-token");
    await screen.findByLabelText(/jobs/i);
  });

  // Stress test 2026-12-04, S-57 (lane N-moves on a throttled phone): a signed-in company opening its jobs saw the way to
  // apply ("Email my invitation link") for as long as Firebase took to read its saved sign-in, then the jobs in its place.
  it("while a saved sign-in is read, holds the loading state, not the way to apply", async () => {
    auth.accountPending = true;
    const view = render(<TaskBrowse />);
    expect(screen.getByRole("status")).toHaveTextContent("Loading…");
    expect(screen.queryByRole("button", { name: "Email my invitation link" })).toBeNull();
    fetchMock.mockResolvedValue({ ok: true, status: 200, json: async () => ({ access, items: [] }) });
    auth.loading = false;
    auth.accountPending = false;
    auth.currentUser = { uid: "company-1", email: "ops@north.example.test" };
    view.rerender(<TaskBrowse />);
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole("button", { name: "Email my invitation link" })).toBeNull();
  });

  // S-57 on a throttled phone again (run throttled-33ab276, after d061e6f): the page around the list still drew a visitor's
  // "‹ Back" and "Start a job" while the saved sign-in was read, and took them away when it was: "‹ Back" went from the top
  // of the screen under a person about to press it.
  it("while a saved sign-in is read, the page around the list draws a company's library, not a visitor's way back", async () => {
    auth.accountPending = true;
    const view = render(<Contact />);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Find jobs");
    expect(screen.queryByRole("link", { name: "‹ Back" })).toBeNull();
    expect(screen.queryByRole("link", { name: "Start a job" })).toBeNull();
    fetchMock.mockResolvedValue({ ok: true, status: 200, json: async () => ({ access, items: [] }) });
    auth.loading = false;
    auth.accountPending = false;
    auth.currentUser = { uid: "company-1", email: "ops@north.example.test" };
    view.rerender(<Contact />);
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole("link", { name: "‹ Back" })).toBeNull();
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Find jobs");
  });

  it("with no saved sign-in, the page around the list draws a visitor's way back and the way to start a job", () => {
    render(<Contact />);
    expect(screen.getByRole("link", { name: "‹ Back" })).toHaveAttribute("href", "/jobs");
    expect(screen.getByRole("link", { name: "Start a job" })).toHaveAttribute("href", "/contact/site-operator");
  });

  it("with no saved sign-in, shows the way to apply while the sign-in is checked", () => {
    render(<TaskBrowse />);
    expect(screen.getByRole("button", { name: "Email my invitation link" })).toBeInTheDocument();
  });

  it("reads once, signed out, when the sign-in finds no account", async () => {
    fetchMock.mockResolvedValue({ ok: true, status: 200, json: async () => ({ access: null, items: [] }) });
    const view = render(<TaskBrowse />);
    await new Promise(resolve => setTimeout(resolve, 30));
    expect(fetchMock).not.toHaveBeenCalled();
    auth.loading = false;
    view.rerender(<TaskBrowse />);
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    const [, init] = fetchMock.mock.calls[0] as [string, { headers: Record<string, string> }];
    expect(init.headers.Authorization).toBeUndefined();
  });
});
