import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The company's home (`/app`) after approval (owner-approved, 2026-11-30): how many live jobs fit its deployment offer, one
 * press to Find jobs filtered to them ("Fits my offer", the filter Find jobs already has); with no published offer,
 * "Publish your deployment offer to see the jobs that fit it" is the one primary action.
 */
const auth = vi.hoisted(() => ({ loading: false, currentUser: { uid: "u1", email: "team@example.test", emailVerified: true } }));
vi.mock("@/contexts/AuthContext", () => ({ useOptionalAuth: () => auth, useAuth: () => auth }));
vi.mock("@/lib/firebaseAuthHeaders", () => ({ withFirebaseAuthHeaders: async (user: unknown, headers: Record<string, string> = {}) =>
  user ? { ...headers, Authorization: "Bearer test-token" } : headers }));
const workspace = vi.hoisted(() => ({ role: "robot_team" }));
vi.mock("@/lib/workspace", async original => ({
  ...await original<typeof import("@/lib/workspace")>(),
  useWorkspace: () => ({ request: vi.fn(), refresh: vi.fn(),
    data: { role: workspace.role, profile: { name: "", organization: "", email: "" }, tasks: [] } }),
}));
vi.mock("@/components/workspace/WorkspaceUI", async original => ({
  ...await original<typeof import("@/components/workspace/WorkspaceUI")>(),
  Frame: ({ children, action }: { children: React.ReactNode; action?: React.ReactNode }) => <main><header>{action}</header>{children}</main>,
}));
vi.mock("wouter", () => ({ Link: ({ href, children, className }: { href: string; children: unknown; className?: string }) =>
  <a href={href} className={className}>{children as never}</a> }));

const { default: Overview } = await import("@/pages/workspace/Overview");

const APPROVED = { status: "approved", signedIn: true, emailVerified: true, allowed: true, staff: false };
const card = (id: string, fits: boolean) => ({ id, stage: "ready", title: "Job", taskFamily: "Palletizing", region: "", evaluationAvailable: false,
  publishedAtIso: "2026-11-29T10:00:00.000Z", thumbnailUrl: null, ...(fits ? { offerFit: "fits" } : {}) });
function serve(tasks: Record<string, unknown>, offer: Record<string, unknown> | null) {
  fetchMock.mockImplementation(async (url: string) => ({ ok: true, status: 200, json: async () => String(url).includes("/pilot-offer")
    ? { offer } : tasks }));
}
const fetchMock = vi.fn();
beforeEach(() => { fetchMock.mockReset(); vi.stubGlobal("fetch", fetchMock); workspace.role = "robot_team"; });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe("an approved company's home", () => {
  it("says how many live jobs fit its offer, linking to Find jobs filtered to them", async () => {
    serve({ items: [card("a", true), card("b", true), card("c", false), card("d", true)], access: APPROVED, offerPublished: true },
      { published: true });
    render(<Overview />);
    const link = await screen.findByRole("link", { name: "3 live jobs fit your deployment offer" });
    expect(link).toHaveAttribute("href", "/contact/robot-team?fits=1");
    expect(screen.queryByText("Publish your deployment offer to see the jobs that fit it")).toBeNull();
  });

  it("says so in the singular, and plainly when none fits yet", async () => {
    serve({ items: [card("a", true)], access: APPROVED, offerPublished: true }, { published: true });
    render(<Overview />);
    expect(await screen.findByRole("link", { name: "1 live job fits your deployment offer" })).toBeVisible();
    cleanup();
    serve({ items: [card("a", false)], access: APPROVED, offerPublished: true }, { published: true });
    render(<Overview />);
    expect(await screen.findByText("No live job fits your deployment offer yet.")).toBeVisible();
  });

  it("with no published offer, makes publishing it the one primary action", async () => {
    serve({ items: [card("a", false)], access: APPROVED }, null);
    const { container } = render(<Overview />);
    const publish = await screen.findByRole("link", { name: "Publish your deployment offer to see the jobs that fit it" });
    expect(publish).toHaveAttribute("href", "/settings/deployment-offer");
    const primaries = [...container.querySelectorAll(".ws-primary")];
    expect(primaries).toEqual([publish]);
    // Find jobs is still one press away, as a plain link.
    expect(within(container.querySelector("header")!).getByRole("link", { name: /Find jobs/ })).not.toHaveClass("ws-primary");
  });

  it("says nothing of fitting jobs to a company that is not approved, or to a site", async () => {
    serve({ items: [], access: { ...APPROVED, status: "applied", allowed: false } }, null);
    render(<Overview />);
    await new Promise(resolve => setTimeout(resolve, 20));
    expect(screen.queryByText(/fits? your deployment offer|Publish your deployment offer to see/)).toBeNull();
    cleanup();
    fetchMock.mockClear();
    workspace.role = "site_operator";
    serve({ items: [], access: APPROVED }, null);
    render(<Overview />);
    await new Promise(resolve => setTimeout(resolve, 20));
    expect(fetchMock).not.toHaveBeenCalledWith("/api/site-worlds/tasks", expect.anything());
  });
});
