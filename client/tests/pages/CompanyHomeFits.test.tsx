import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The company's home (`/app`) after approval. Owner-approved, 2026-11-30: how many live jobs fit its deployment offer, one
 * press to Find jobs filtered to them; with no published offer, publishing it is the one primary action. Friction audit
 * C2-4 and C2-5 (owner-approved, 2026-11-30): the publish button no longer runs off a phone ("Publish your offer", its
 * reason on a line under it, no second "Publish one" while it shows, no "Jobs from sites" block without a press); the
 * count is of the jobs the company has not answered or been introduced on; and rows say what waits on the company, each
 * opening Find jobs filtered to the jobs it counts. Every count is the server's (`home`, from Find jobs' own cards).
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
vi.mock("wouter", () => ({ Link: ({ href, children, ...rest }: { href: string; children: unknown } & Record<string, unknown>) =>
  <a href={href} {...rest}>{children as never}</a> }));

const { default: Overview } = await import("@/pages/workspace/Overview");

const APPROVED = { status: "approved", signedIn: true, emailVerified: true, allowed: true, staff: false };
const ZERO = { waiting: 0, firstWaitingJobId: null, newFits: 0, introduced: 0, fitsUnanswered: 0, fits: 0 };
const card = (id: string, fits: boolean, standing?: string) => ({ id, stage: "ready", title: "Job", taskFamily: "Palletizing", region: "",
  evaluationAvailable: false, publishedAtIso: "2026-11-29T10:00:00.000Z", thumbnailUrl: null, ...(fits ? { offerFit: "fits" } : {}),
  ...(standing ? { standing } : {}) });
function serve(tasks: Record<string, unknown>, offer: Record<string, unknown> | null) {
  fetchMock.mockImplementation(async (url: string) => ({ ok: true, status: 200, json: async () => String(url).includes("/pilot-offer")
    ? { offer } : tasks }));
}
const fetchMock = vi.fn();
beforeEach(() => { fetchMock.mockReset(); vi.stubGlobal("fetch", fetchMock); workspace.role = "robot_team"; });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe("an approved company's home", () => {
  it("counts only the jobs that fit and that it has not answered, linking to Find jobs filtered to exactly those", async () => {
    // Four fit: one new, one a site asked about, two introduced; the server's counts are what the page says.
    serve({ items: [card("a", true, "new"), card("b", true, "waiting"), card("c", true, "introduced"), card("d", true, "introduced"),
      card("e", false)], access: APPROVED, offerPublished: true,
    home: { ...ZERO, waiting: 1, firstWaitingJobId: "b", newFits: 1, introduced: 2, fitsUnanswered: 2, fits: 4 } }, { published: true });
    render(<Overview />);
    const link = await screen.findByRole("link", { name: "2 live jobs fit your deployment offer" });
    expect(link).toHaveAttribute("href", "/contact/robot-team?fits=1&standing=unanswered");
    expect(screen.queryByText(/4 live jobs/)).toBeNull();
    expect(screen.queryByText(/^Publish your/)).toBeNull();
  });

  it("says what waits on the company, each row opening Find jobs filtered to it, and Confirm opening the first job's response", async () => {
    serve({ items: [], access: APPROVED, offerPublished: true,
      home: { ...ZERO, waiting: 2, firstWaitingJobId: "job-9", newFits: 3, introduced: 1, fitsUnanswered: 5, fits: 6 } }, { published: true });
    render(<Overview />);
    const rows = await screen.findByRole("list", { name: "What waits on you" });
    const items = within(rows).getAllByRole("listitem");
    expect(items.map(item => item.textContent)).toEqual(["Waiting for you: 2 sites asked for your offerConfirm",
      "New jobs that fit, not answered: 3", "Agreed to meet: 1"]);
    expect(within(items[0]).getByRole("link", { name: "Waiting for you: 2 sites asked for your offer" }))
      .toHaveAttribute("href", "/contact/robot-team?standing=waiting");
    expect(within(items[0]).getByRole("link", { name: /^Confirm/ })).toHaveAttribute("href", "/jobs/job-9#your-response");
    expect(within(items[1]).getByRole("link")).toHaveAttribute("href", "/contact/robot-team?standing=new");
    expect(within(items[2]).getByRole("link")).toHaveAttribute("href", "/contact/robot-team?standing=introduced");
  });

  it("shows only the rows above zero, in the singular for one", async () => {
    serve({ items: [], access: APPROVED, offerPublished: true,
      home: { ...ZERO, waiting: 1, firstWaitingJobId: "job-1", fitsUnanswered: 1, fits: 1 } }, { published: true });
    render(<Overview />);
    const rows = await screen.findByRole("list", { name: "What waits on you" });
    expect(within(rows).getAllByRole("listitem").map(item => item.textContent)).toEqual(["Waiting for you: 1 site asked for your offerConfirm"]);
    expect(screen.getByRole("link", { name: "1 live job fits your deployment offer" })).toBeVisible();
    cleanup();
    serve({ items: [], access: APPROVED, offerPublished: true, home: ZERO }, { published: true });
    render(<Overview />);
    expect(await screen.findByText("No live job fits your deployment offer yet.")).toBeVisible();
    expect(screen.queryByRole("list", { name: "What waits on you" })).toBeNull();
  });

  it("says plainly when every job that fits has been answered", async () => {
    serve({ items: [], access: APPROVED, offerPublished: true, home: { ...ZERO, introduced: 2, fits: 2 } }, { published: true });
    render(<Overview />);
    expect(await screen.findByText("No new job fits your deployment offer.")).toBeVisible();
    expect(screen.queryByText("No live job fits your deployment offer yet.")).toBeNull();
    expect(screen.getByRole("link", { name: "Agreed to meet: 2" })).toHaveAttribute("href", "/contact/robot-team?standing=introduced");
  });

  it("with no published offer, makes a short Publish your offer the one primary action, its reason under it, and offers it once", async () => {
    serve({ items: [card("a", false)], access: APPROVED, home: ZERO }, null);
    const { container } = render(<Overview />);
    const publish = await screen.findByRole("link", { name: "Publish your offer" });
    expect(publish).toHaveAttribute("href", "/settings/deployment-offer");
    expect(publish).toHaveAttribute("aria-describedby", "publish-offer-why");
    expect(container.querySelector("#publish-offer-why")).toHaveTextContent("Once it is published, you see the jobs that fit it.");
    const primaries = [...container.querySelectorAll(".ws-primary")];
    expect(primaries).toEqual([publish]);
    // Find jobs is still one press away, as a plain link; no second "Publish one", no block without a press.
    expect(within(container.querySelector("header")!).getByRole("link", { name: /Find jobs/ })).not.toHaveClass("ws-primary");
    await screen.findByRole("heading", { name: "Your deployment offer" });
    expect(screen.queryByRole("link", { name: /^Publish one/ })).toBeNull();
    expect(screen.queryByRole("heading", { name: "Jobs from sites" })).toBeNull();
  });

  it("still says what waits on a company whose offer is not published", async () => {
    serve({ items: [], access: APPROVED, home: { ...ZERO, introduced: 1 } }, null);
    render(<Overview />);
    expect(await screen.findByRole("link", { name: "Agreed to meet: 1" })).toBeVisible();
    expect(screen.getByRole("link", { name: "Publish your offer" })).toBeVisible();
  });

  it("says nothing of fitting jobs to a company that is not approved, or to a site", async () => {
    serve({ items: [], access: { ...APPROVED, status: "applied", allowed: false } }, null);
    render(<Overview />);
    await new Promise(resolve => setTimeout(resolve, 20));
    expect(screen.queryByText(/fits? your deployment offer|Publish your offer|Waiting for you/)).toBeNull();
    cleanup();
    fetchMock.mockClear();
    workspace.role = "site_operator";
    serve({ items: [], access: APPROVED }, null);
    render(<Overview />);
    await new Promise(resolve => setTimeout(resolve, 20));
    expect(fetchMock).not.toHaveBeenCalledWith("/api/site-worlds/tasks", expect.anything());
  });
});
