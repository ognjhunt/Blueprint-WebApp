import { fireEvent, render, screen } from "@testing-library/react";
import { readFileSync } from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

const auth = vi.hoisted(() => ({ currentUser: null as null | { uid: string; email: string }, userData: null as null | Record<string, unknown>,
  accountPending: false }));
vi.mock("@/contexts/AuthContext", () => ({ useOptionalAuth: () => auth }));
vi.mock("@/lib/firebaseAuthHeaders", () => ({ withFirebaseAuthHeaders: async () => ({}) }));
vi.mock("@/lib/csrf", () => ({ withCsrfHeader: async (headers: Record<string, string>) => ({ ...headers, "X-CSRF-Token": "local-test" }) }));

const { MinimalSiteLayout } = await import("@/components/site/MinimalSiteLayout");
const { TaskBrowse } = await import("@/components/site/TaskBrowse");
const { default: Partners } = await import("@/pages/Partners");

const fetchMock = vi.fn();
beforeEach(() => { auth.currentUser = null; auth.userData = { finishedOnboarding: true }; auth.accountPending = false; fetchMock.mockReset(); vi.stubGlobal("fetch", fetchMock); });

describe("signed-in state on public pages", () => {
  it("shows the account in place of Sign in", () => {
    const { rerender } = render(<MinimalSiteLayout>page</MinimalSiteLayout>);
    expect(screen.getAllByRole("link", { name: "Sign in" })[0]).toHaveAttribute("href", "/sign-in");

    auth.currentUser = { uid: "u1", email: "ops@example.test" };
    rerender(<MinimalSiteLayout>page</MinimalSiteLayout>);
    expect(screen.queryByRole("link", { name: "Sign in" })).toBeNull();
    expect(screen.getAllByRole("link", { name: "Your account" })[0]).toHaveAttribute("href", "/app");

    // Launch copy (2026-11-20, d-069): one link for every account, whatever its role or set-up; /app sends it on.
    auth.userData = { role: "capturer" };
    rerender(<MinimalSiteLayout>page</MinimalSiteLayout>);
    expect(screen.getAllByRole("link", { name: "Your account" })[0]).toHaveAttribute("href", "/app");
    auth.userData = { finishedOnboarding: false };
    rerender(<MinimalSiteLayout>page</MinimalSiteLayout>);
    expect(screen.getAllByRole("link", { name: "Your account" })[0]).toHaveAttribute("href", "/app");
    expect(screen.queryByRole("link", { name: /onboarding|workspace/i })).toBeNull();
  });

  // Stress test 2026-12-04 (S-54, lane N-moves): a signed-in company opening Find jobs saw "Sign in" in the header and the
  // page until its saved sign-in was read, then "Your account" and "See jobs" in their place, and the header's other
  // links moved 43 px. While a saved sign-in is read, neither link is drawn; the header keeps the account's room.
  it("while a saved sign-in is read, draws neither Sign in nor the account, and keeps the account's room", () => {
    auth.accountPending = true;
    const { rerender, container } = render(<MinimalSiteLayout>page</MinimalSiteLayout>);
    expect(screen.queryByRole("link", { name: "Sign in" })).toBeNull();
    expect(screen.queryByRole("link", { name: "Your account" })).toBeNull();
    const room = container.querySelector(".bare-site-account [aria-hidden='true']");
    expect(room).toHaveTextContent("Your account");
    expect(room).toHaveClass("bare-site-head-link");
    auth.accountPending = false;
    auth.currentUser = { uid: "u1", email: "ops@example.test" };
    rerender(<MinimalSiteLayout>page</MinimalSiteLayout>);
    expect(screen.getByRole("link", { name: "Your account" })).toHaveAttribute("href", "/app");
    expect(container.querySelector(".bare-site-account [aria-hidden='true']")).toBeNull();
  });

  it("on Find jobs, while a saved sign-in is read, offers neither Sign in nor See jobs beside \"Already approved?\"", () => {
    fetchMock.mockResolvedValue({ ok: true, status: 200, json: async () => ({ jobs: [] }) });
    auth.accountPending = true;
    const { rerender } = render(<Partners />);
    const line = screen.getByText(/Already approved\?/);
    expect(line.querySelector("a")).toBeNull();
    auth.accountPending = false;
    auth.currentUser = { uid: "u1", email: "ops@example.test" };
    rerender(<Partners />);
    expect(screen.getByText(/Already approved\?/).querySelector("a")).toHaveTextContent("See jobs");
  });

  // Stress test 2026-12-04 (lane N-moves on a throttled phone, run throttled-bab1cba): the room kept for "See jobs" was a
  // plain hidden span, a line about 20 px shorter than the link's 44 px tap row, so "See a sample job" and the live jobs
  // moved down when the link came. The kept room is drawn as the link is.
  it("on Find jobs, keeps the room of See jobs at the link's own size while a saved sign-in is read", () => {
    fetchMock.mockResolvedValue({ ok: true, status: 200, json: async () => ({ jobs: [] }) });
    auth.accountPending = true;
    render(<Partners />);
    const room = screen.getByText(/Already approved\?/).querySelector("[aria-hidden='true']");
    expect(room).toHaveTextContent("See jobs");
    const css = readFileSync(path.resolve(__dirname, "../../../src/components/bare/bare-public.css"), "utf8");
    const linkRule = /(^|\n)([^{}\n]*\.bare-company-access a\b[^{}]*)\{([^}]*)\}/.exec(css);
    expect(linkRule?.[3]).toMatch(/min-height:\s*44px/);
    expect(linkRule?.[2]).toContain(`.bare-company-access .${room!.classList[0]}`);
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
