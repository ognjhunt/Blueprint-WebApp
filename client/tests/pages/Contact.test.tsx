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
import PostJob from "@/pages/PostJob";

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
  auth.loading = false;
  auth.sessionHeld = false;
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue({ ok: true, json: async () => ({ ok: true, items: [] }) }),
  );
});

afterEach(() => vi.unstubAllGlobals());

describe("the site page", () => {
  it("is the start form alone, with no explanations around it", async () => {
    render(<PostJob />);
    // Posting is off (owner, 2026-12-21): the form is the check, named for it.
    const form = await screen.findByRole("form", { name: "Check your job" });
    expect(form).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1, name: "Check your job" })).toBeInTheDocument();
    expect(form).not.toHaveTextContent(/\bpost/i);
    expect(screen.queryByText("How this works")).toBeNull();
    expect(screen.queryByText(/Is your job a fit\?/)).toBeNull();
  });

  it("no longer carries the six-question screen", () => {
    render(<PostJob />);
    expect(screen.queryByRole("form", { name: /screening questions/i })).toBeNull();
    expect(screen.queryByText(/Want the full read first/i)).toBeNull();
    expect(document.querySelector("#gate-sceneStability")).toBeNull();
  });

  it("leads nowhere but the job: no partner or contact links beside the form", async () => {
    render(<PostJob />);
    expect(await screen.findByRole("link", { name: "Back" })).toHaveAttribute("href", "/");
    expect(screen.queryByRole("link", { name: /become a partner/i })).toBeNull();
  });
});

describe("the robot page", () => {
  const APPLY = "/jobs#partner-application";

  // Bench's access page (2026-12-11, "Request access" since 2026-12-17): the application itself beside the intro, and "‹ Find jobs" back to its place
  // on Find jobs.
  it("gives a visitor the application, and the way back to it on Find jobs, while access is loading", async () => {
    mockLocation = "/contact/robot-team";
    vi.stubGlobal("fetch", vi.fn(() => new Promise(() => undefined)));
    render(<Contact />);
    expect(screen.getByRole("link", { name: "Find jobs" })).toHaveAttribute("href", APPLY);
    expect(screen.getByRole("form", { name: "Deployment company access request" })).toBeInTheDocument();
    expect(screen.queryByRole("form", { name: "Early access application" })).toBeNull();
  });

  it("still gives the application when the task lookup fails", async () => {
    mockLocation = "/contact/robot-team";
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("unavailable")));
    render(<Contact />);
    await act(async () => {});
    expect(screen.getByRole("form", { name: "Deployment company access request" })).toBeInTheDocument();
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
    expect(await screen.findByRole("form", { name: "Deployment company access request" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Find jobs" })).toHaveAttribute("href", APPLY);
    expect(screen.getByRole("heading", { level: 1, name: "Request access" })).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Find jobs" })).toBeNull();
    expect(screen.getByRole("link", { name: "Check my job" })).toHaveAttribute(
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
    expect(await screen.findByRole("heading", { name: "Your request is in review." })).toBeInTheDocument();
    // The page's own heading follows the list's answer one render later (TaskBrowse tells Contact in an effect),
    // so it is awaited, not read at once.
    expect(await screen.findByRole("heading", { level: 1, name: "Find jobs" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Request access" })).toBeNull();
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
    expect(screen.queryByRole("link", { name: /Request access|Get access/ })).toBeNull();
    // An approved company is not asked to apply (journey audit, 2026-11-20), and the page says nothing of money.
    expect(screen.getByRole("heading", { level: 1, name: "Find jobs" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Request access" })).toBeNull();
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
    // Only the space (main's hidden stand-in holds the Overview button's row): nothing of the company's own is drawn before its access is read.
    expect(document.querySelector("a.rt-board-overview")).toBeNull();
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

  // Measured layout shift (2026-12-12) on a full load after "Accept and see jobs": the page was drawn while the sign-in
  // was checked (`AuthProvider`), as a visitor's (the way back above the title, one narrow column), then moved into the
  // board's columns when the sign-in answered: 0.1457 on a laptop, 0.097 on a phone.
  describe("while the sign-in is checked", () => {
    const APPLICATION = "Deployment company access request";
    beforeEach(() => {
      mockLocation = "/contact/robot-team";
      auth.loading = true;
    });

    it("draws the board's loading layout from the first render in a browser that holds a session, and nothing of the account", () => {
      auth.sessionHeld = true;
      const read = vi.fn(() => new Promise(() => undefined));
      vi.stubGlobal("fetch", read);
      render(<Contact />);
      expect(document.querySelector(".rt-board-page")).toHaveClass("cw", "bare-site-loading");
      expect(document.querySelector(".rt-board")).toHaveClass("rt-board-company");
      expect(screen.getByRole("heading", { level: 1, name: "Find jobs" })).toBeInTheDocument();
      expect(screen.getByRole("status")).toHaveTextContent("Loading…");
      // Only the layout: not the visitor's application and way back, and none of the company's own links.
      expect(screen.queryByRole("form", { name: APPLICATION })).toBeNull();
      expect(document.querySelector(".b-back")).toBeNull();
      expect(document.querySelector("a.rt-board-overview")).toBeNull();
      expect(screen.queryByRole("navigation", { name: "Your company" })).toBeNull();
      expect(read).not.toHaveBeenCalled();
    });

    it("keeps a visitor's first render as it was in a browser with no session", () => {
      vi.stubGlobal("fetch", vi.fn(() => new Promise(() => undefined)));
      render(<Contact />);
      expect(screen.getByRole("form", { name: APPLICATION })).toBeInTheDocument();
      expect(screen.getByRole("link", { name: "Find jobs" })).toHaveAttribute("href", APPLY);
      expect(screen.getByRole("heading", { level: 1, name: "Request access" })).toBeInTheDocument();
      expect(document.querySelector(".rt-board-page")).toBeNull();
    });

    // The prerendered page is a visitor's, and React adopts it as it is (`sessionHeld` is false there); the browser's
    // own answer follows straight after.
    it("draws the board as new elements when the prerendered visitor's page finds a saved session", () => {
      vi.stubGlobal("fetch", vi.fn(() => new Promise(() => undefined)));
      const view = render(<Contact />);
      const visitorTitle = screen.getByRole("heading", { level: 1, name: "Request access" });
      auth.sessionHeld = true;
      view.rerender(<Contact />);
      expect(screen.getByRole("heading", { level: 1, name: "Find jobs" })).toBeInTheDocument();
      expect(visitorTitle).not.toBeInTheDocument();
      expect(document.querySelector(".rt-board-page")).toHaveClass("bare-site-loading");
    });

    it("keeps the board's elements through the sign-in and the jobs for an approved company", async () => {
      auth.sessionHeld = true;
      let respond: (response: unknown) => void = () => undefined;
      const read = vi.fn(() => new Promise(resolve => { respond = resolve; }));
      vi.stubGlobal("fetch", read);
      const view = render(<Contact />);
      const title = screen.getByRole("heading", { level: 1, name: "Find jobs" });
      const board = document.querySelector(".rt-board");
      auth.currentUser = { uid: "company-1", email: "ops@north.example.test" };
      view.rerender(<Contact />);
      auth.loading = false;
      view.rerender(<Contact />);
      await waitFor(() => expect(read).toHaveBeenCalledTimes(1));
      await act(async () => { respond({ ok: true, json: async () => ({ items: [],
        access: { status: "approved", signedIn: true, emailVerified: true, allowed: true, staff: false } }) }); });
      expect(await screen.findByRole("heading", { name: "No jobs yet." })).toBeInTheDocument();
      expect(await screen.findByRole("navigation", { name: "Your company" })).toBeInTheDocument();
      expect(screen.getByRole("heading", { level: 1, name: "Find jobs" })).toBe(title);
      expect(document.querySelector(".rt-board")).toBe(board);
    });

    // A saved session that answers no account (it lapsed): `sessionHeld` stays what the browser held when the page loaded
    // (`AuthContext`), and the visitor's page comes as new elements, not the board's moved into it.
    it("draws the visitor's page as new elements when a saved session answers no account", () => {
      auth.sessionHeld = true;
      vi.stubGlobal("fetch", vi.fn(() => new Promise(() => undefined)));
      const view = render(<Contact />);
      const boardTitle = screen.getByRole("heading", { level: 1, name: "Find jobs" });
      auth.loading = false;
      view.rerender(<Contact />);
      expect(screen.getByRole("heading", { level: 1, name: "Request access" })).not.toBe(boardTitle);
      expect(boardTitle).not.toBeInTheDocument();
      expect(screen.getByRole("form", { name: APPLICATION })).toBeInTheDocument();
      expect(document.querySelector(".rt-board-page")).toBeNull();
    });

    // Not approved (a site's account, or a company still in review): the board's loading layout first, then the
    // application once the account's access is read, in the same elements. That is one move, where before there were two.
    it("gives a signed-in account that may not see jobs the application once its access is read", async () => {
      auth.sessionHeld = true;
      vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, json: async () => ({ items: [],
        access: { status: "none", signedIn: true, emailVerified: true, allowed: false, staff: false } }) }));
      const view = render(<Contact />);
      const title = screen.getByRole("heading", { level: 1, name: "Find jobs" });
      auth.currentUser = { uid: "site-1", email: "ops@site.example.test" };
      auth.loading = false;
      view.rerender(<Contact />);
      expect(await screen.findByRole("heading", { level: 1, name: "Request access" })).toBe(title);
      expect(screen.getByRole("form", { name: APPLICATION })).toBeInTheDocument();
      expect(document.querySelector(".rt-board-page")).toBeNull();
    });
  });
});

const auth = vi.hoisted(() => ({ currentUser: null as null | { uid: string; email: string }, loading: false, sessionHeld: false }));
vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => auth,
  useOptionalAuth: () => auth,
}));
