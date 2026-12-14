import { render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Find jobs on `/contact/robot-team` is drawn while the sign-in is checked (stress test 2026-12-03, known gap: a signed-in
 * company saw two copies of the page). The list is read once the sign-in is known, with the account when there is one:
 * never first as a signed-out visitor and again signed in.
 */
const auth = vi.hoisted(() => ({ loading: true, sessionHeld: false, currentUser: null as null | { uid: string; email: string } }));
vi.mock("@/contexts/AuthContext", () => ({ useOptionalAuth: () => auth, useAuth: () => auth }));
vi.mock("@/lib/firebaseAuthHeaders", () => ({ withFirebaseAuthHeaders: async (user: unknown, headers: Record<string, string> = {}) =>
  user ? { ...headers, Authorization: "Bearer test-token" } : headers }));
vi.mock("@/lib/csrf", () => ({ withCsrfHeader: async (headers: Record<string, string>) => ({ ...headers, "X-CSRF-Token": "local-test" }) }));
vi.mock("wouter", () => ({ useLocation: () => ["/contact/robot-team", vi.fn()], Link: ({ href, children }: { href: string; children: unknown }) =>
  <a href={href}>{children as never}</a> }));

const { TaskBrowse } = await import("@/components/site/TaskBrowse");

const fetchMock = vi.fn();
const access = { status: "approved", signedIn: true, emailVerified: true, allowed: true, staff: false };
beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  window.history.replaceState(null, "", "/contact/robot-team");
  auth.loading = true;
  auth.sessionHeld = false;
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

  // The page draws the board's loading layout for a browser that holds a saved session (`Contact`, measured layout shift
  // 2026-12-12): the list's place shows its loading line there, not the application a visitor gets, and reads nothing yet.
  it("shows its loading line, not the application, while a saved session's sign-in is checked", async () => {
    auth.sessionHeld = true;
    const view = render(<TaskBrowse />);
    const loading = screen.getByRole("status");
    expect(loading).toHaveTextContent("Loading…");
    expect(screen.queryByRole("form", { name: "Deployment company access request" })).toBeNull();
    // The sign-in answers; the account is still being read: the same line.
    auth.currentUser = { uid: "company-1", email: "ops@north.example.test" };
    view.rerender(<TaskBrowse />);
    expect(screen.getByRole("status")).toBe(loading);
    await new Promise(resolve => setTimeout(resolve, 30));
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("gives a browser with no saved session the application while the sign-in is checked, as before", () => {
    render(<TaskBrowse />);
    expect(screen.getByRole("form", { name: "Deployment company access request" })).toBeInTheDocument();
    expect(screen.queryByText("Loading…")).toBeNull();
  });
});
