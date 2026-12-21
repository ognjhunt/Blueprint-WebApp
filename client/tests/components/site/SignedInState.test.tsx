import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const auth = vi.hoisted(() => ({ currentUser: null as null | { uid: string; email: string }, userData: null as null | Record<string, unknown> }));
vi.mock("@/contexts/AuthContext", () => ({ useOptionalAuth: () => auth }));
vi.mock("@/lib/firebaseAuthHeaders", () => ({ withFirebaseAuthHeaders: async () => ({}) }));

const { MinimalSiteLayout } = await import("@/components/site/MinimalSiteLayout");
const { TaskBrowse } = await import("@/components/site/TaskBrowse");

const fetchMock = vi.fn();
beforeEach(() => { auth.currentUser = null; auth.userData = { finishedOnboarding: true }; fetchMock.mockReset(); vi.stubGlobal("fetch", fetchMock); });

describe("signed-in state on public pages", () => {
  it("shows the account in place of Sign in", () => {
    const { rerender } = render(<MinimalSiteLayout>page</MinimalSiteLayout>);
    expect(screen.getAllByRole("link", { name: "Sign in" })[0]).toHaveAttribute("href", "/sign-in");
    // The header's one button (2026-12-06 redesign), signed out and in.
    expect(screen.getByRole("link", { name: "Check my job" })).toHaveAttribute("href", "/post");

    // Signed in, the header is the account's own as the signed-in pages draw it (Bench, 2026-12-11): a deployment
    // company's Overview, Find jobs and Settings, and no button for a site.
    auth.currentUser = { uid: "u1", email: "ops@example.test" };
    auth.userData = { buyerType: "robot_team", finishedOnboarding: true };
    rerender(<MinimalSiteLayout>page</MinimalSiteLayout>);
    expect(screen.queryByRole("link", { name: "Sign in" })).toBeNull();
    expect(screen.getByRole("link", { name: "Overview" })).toHaveAttribute("href", "/app");
    expect(screen.getByRole("link", { name: "Settings" })).toHaveAttribute("href", "/settings");
    expect(screen.queryByRole("link", { name: "Check my job" })).toBeNull();
    // The footer's Find jobs is the header's own link (2026-12-09): signed in, both go to the job list.
    expect(screen.getAllByRole("link", { name: "Find jobs" }).map(link => link.getAttribute("href")))
      .toEqual(["/contact/robot-team", "/contact/robot-team"]);

    // A site's home link is its jobs; any other account's, set up or not, is Overview. /app sends each on (d-069).
    auth.userData = { buyerType: "site_operator", finishedOnboarding: true };
    rerender(<MinimalSiteLayout>page</MinimalSiteLayout>);
    expect(screen.getByRole("link", { name: "Your jobs" })).toHaveAttribute("href", "/app");
    expect(screen.getByRole("link", { name: "Settings" })).toHaveAttribute("href", "/settings");
    auth.userData = { role: "capturer" };
    rerender(<MinimalSiteLayout>page</MinimalSiteLayout>);
    expect(screen.getByRole("link", { name: "Overview" })).toHaveAttribute("href", "/app");
    auth.userData = { finishedOnboarding: false };
    rerender(<MinimalSiteLayout>page</MinimalSiteLayout>);
    expect(screen.getByRole("link", { name: "Overview" })).toHaveAttribute("href", "/app");
    expect(screen.queryByRole("link", { name: /onboarding|workspace/i })).toBeNull();
  });

  // Decision 3 (launch copy, 2026-11-20): staff see exactly what an approved company sees, with no hint of their own.
  it("shows staff the library exactly as an approved company sees it", async () => {
    auth.currentUser = { uid: "u1", email: "ops@example.test" };
    fetchMock.mockResolvedValueOnce({ ok: true, json: async () => ({
      items: [], access: { status: "approved", signedIn: true, emailVerified: true, allowed: true, staff: true },
    }) });
    render(<TaskBrowse />);
    expect(await screen.findByRole("heading", { name: "No jobs yet." })).toBeInTheDocument();
    expect(screen.queryByRole("note")).toBeNull();
    expect(document.body.textContent).not.toMatch(/ops@example\.test|staff view|Signed in as/);
  });
});
