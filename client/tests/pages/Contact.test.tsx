// @vitest-environment jsdom
/**
 * The two front doors, after the screens came down.
 *
 * The site page used to carry a six-question screen behind a disclosure and
 * three paragraphs before the first field; the robot page carried a six-question
 * application. Both are gone: the brief reads the description, the plan form
 * asks the two facts matching needs, and everything else belongs to the pilot
 * conversation. These pin the order of what remains: the form first, the
 * explanation closed, and each persona pointing at the other.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, screen, waitFor } from "@testing-library/react";
import Contact from "@/pages/Contact";

// Explicit unit store contract; native durability is covered by the separate browser lane.
const durability = vi.hoisted(() => ({ rows: new Map<string, any>() }));
vi.mock("@/lib/siteCaptureDurability", () => ({
  readDurableSiteCaptureRecovery: async (key: string) => durability.rows.get(key) ?? null,
  writeDurableSiteCaptureRecovery: async (key: string, value: any) => { durability.rows.set(key, { value: JSON.parse(JSON.stringify(value)), retired: false }); },
  retireDurableSiteCaptureRecovery: async (key: string) => { durability.rows.set(key, { value: null, retired: true }); },
  durableSiteCaptureRecoveryKeys: async () => [...durability.rows.keys()],
}));
let mockLocation = "/contact/site-operator";
vi.mock("wouter", () => ({ useLocation: () => [mockLocation, vi.fn()] }));
vi.mock("@/lib/csrf", () => ({
  withCsrfHeader: async (headers: Record<string, string>) => headers,
}));
// The account's sign-in as a marker header, so a signed-in list read needs no Firebase.
vi.mock("@/lib/firebaseAuthHeaders", () => ({ withFirebaseAuthHeaders: async (user: unknown, headers: Record<string, string> = {}) =>
  user ? { ...headers, Authorization: "Bearer test-token" } : headers }));

beforeEach(() => {
  durability.rows.clear(); localStorage.clear();
  vi.stubGlobal("navigator", { userAgent: navigator.userAgent, locks: {request: async (_key: string, action: () => unknown) => action()} });
  mockLocation = "/contact/site-operator";
  auth.currentUser = null;
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue({ ok: true, json: async () => ({ ok: true, items: [] }) }),
  );
});

afterEach(() => vi.unstubAllGlobals());

describe("the site page", () => {
  it("is the start form alone, with no explanations around it", async () => {
    render(<Contact />);
    const form = await screen.findByRole("form", { name: "Post a job" });
    expect(form).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1, name: "Post a job" })).toBeInTheDocument();
    expect(screen.queryByText("How this works")).toBeNull();
    expect(screen.queryByText(/Is your job a fit\?/)).toBeNull();
  });

  it("no longer carries the six-question screen", () => {
    render(<Contact />);
    expect(screen.queryByRole("form", { name: /screening questions/i })).toBeNull();
    expect(screen.queryByText(/Want the full read first/i)).toBeNull();
    expect(document.querySelector("#gate-sceneStability")).toBeNull();
  });

  it("leads nowhere but the job: no partner or contact links beside the form", async () => {
    render(<Contact />);
    expect(await screen.findByRole("link", { name: "Back" })).toHaveAttribute("href", "/");
    expect(screen.queryByRole("link", { name: /become a partner/i })).toBeNull();
  });
});

describe("the robot page", () => {
  const APPLY = "/jobs#partner-application";

  // Bench's Apply to see jobs (2026-12-11): the application itself beside the intro, and "‹ Find jobs" back to its place
  // on Find jobs.
  it("gives a visitor the application, and the way back to it on Find jobs, while access is loading", async () => {
    mockLocation = "/contact/robot-team";
    vi.stubGlobal("fetch", vi.fn(() => new Promise(() => undefined)));
    render(<Contact />);
    expect(screen.getByRole("link", { name: "Find jobs" })).toHaveAttribute("href", APPLY);
    expect(screen.getByRole("form", { name: "Deployment company application" })).toBeInTheDocument();
    expect(screen.queryByRole("form", { name: "Early access application" })).toBeNull();
  });

  it("still gives the application when the task lookup fails", async () => {
    mockLocation = "/contact/robot-team";
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("unavailable")));
    render(<Contact />);
    await act(async () => {});
    expect(screen.getByRole("form", { name: "Deployment company application" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Find jobs" })).toHaveAttribute("href", APPLY);
    expect(screen.queryByText("Loading…")).toBeNull();
  });

  it("shows a visitor outside early access the way to apply, and points back at sites", async () => {
    mockLocation = "/contact/robot-team";
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ items: [], access: { status: "none", signedIn: false, emailVerified: false, allowed: false, staff: false } }),
    }));
    render(<Contact />);
    expect(await screen.findByRole("form", { name: "Deployment company application" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Find jobs" })).toHaveAttribute("href", APPLY);
    expect(screen.getByRole("heading", { level: 1, name: "Apply to see jobs" })).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Find jobs" })).toBeNull();
    expect(screen.getByRole("link", { name: "Post a job" })).toHaveAttribute(
      "href",
      "/post",
    );
    expect(screen.queryByText(/who commits the deployment engineering/i)).toBeNull();
    // Sharing is the service (2026-11-12): a company sees the jobs sites send; no site chooses whether to share.
    expect(screen.getByText("Approved deployment companies can see jobs and respond."))
      .toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/choose to share|chooses to share/i);
    // Owner, 2026-12-01: "Nothing is charged today" is said where money is the subject (Questions), not on this form.
    expect(screen.queryByText(/Nothing is charged today\./)).toBeNull();
  });

  it("does not ask a company that already applied to apply again", async () => {
    mockLocation = "/contact/robot-team";
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ items: [], access: { status: "applied", signedIn: true, emailVerified: true, allowed: false, staff: false } }),
    }));
    render(<Contact />);
    expect(await screen.findByRole("heading", { name: "Your application is in review." })).toBeInTheDocument();
    // The page's own heading follows the list's answer one render later (TaskBrowse tells Contact in an effect),
    // so it is awaited, not read at once.
    expect(await screen.findByRole("heading", { level: 1, name: "Find jobs" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Apply to see jobs" })).toBeNull();
  });

  it("shows an approved team the job library", async () => {
    mockLocation = "/contact/robot-team";
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ items: [], access: { status: "approved", signedIn: true, emailVerified: true, allowed: true, staff: false } }),
    }));
    render(<Contact />);
    expect(await screen.findByRole("heading", { name: "No jobs yet." })).toBeInTheDocument();
    // "No jobs yet." renders one commit before the page's heading and fine print follow it (see above).
    expect(await screen.findByRole("heading", { level: 1, name: "Find jobs" })).toBeVisible();
    expect(screen.queryByRole("link", { name: "Apply" })).toBeNull();
    // An approved company is not asked to apply (journey audit, 2026-11-20), and the page says nothing of money.
    expect(screen.getByRole("heading", { level: 1, name: "Find jobs" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Apply to see jobs" })).toBeNull();
    expect(screen.queryByText(/Nothing is charged today\./)).toBeNull();
  });

  // Measured layout shift (2026-12-12): signed in, the jobs' "Loading…" sat in one full-width column with the footer close
  // under it; the board then arrived beside the company's own links and pushed the footer away.
  it("holds the screen and an approved company's columns while a signed-in account's jobs load, then lets go", async () => {
    mockLocation = "/contact/robot-team";
    auth.currentUser = { uid: "company-1", email: "ops@north.example.test" };
    let respond: (response: unknown) => void = () => undefined;
    const read = vi.fn(() => new Promise(resolve => { respond = resolve; }));
    vi.stubGlobal("fetch", read);
    render(<Contact />);
    expect(screen.getByRole("status")).toHaveTextContent("Loading…");
    const page = document.querySelector(".rt-board-page")!;
    const board = document.querySelector(".rt-board")!;
    expect(page).toHaveClass("cw", "bare-site-loading");
    expect(board).toHaveClass("rt-board-company");
    // Only the space: nothing of the company's own is drawn before its access is read.
    expect(document.querySelector(".rt-board-overview")).toBeNull();
    expect(screen.queryByRole("navigation", { name: "Your company" })).toBeNull();
    await waitFor(() => expect(read).toHaveBeenCalledTimes(1));
    await act(async () => { respond({ ok: true, json: async () => ({ items: [],
      access: { status: "approved", signedIn: true, emailVerified: true, allowed: true, staff: false } }) }); });
    expect(await screen.findByRole("heading", { name: "No jobs yet." })).toBeInTheDocument();
    await waitFor(() => expect(page).not.toHaveClass("bare-site-loading"));
    expect(board).toHaveClass("rt-board-company");
    expect(document.querySelector(".rt-board-overview")).toHaveAttribute("href", "/app");
    expect(screen.getByRole("navigation", { name: "Your company" })).toBeInTheDocument();
  });
});

const auth = vi.hoisted(() => ({ currentUser: null as null | { uid: string; email: string }, loading: false }));
vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => auth,
  useOptionalAuth: () => auth,
}));
