import { fireEvent, render, screen, act, cleanup } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Overview from "@/pages/workspace/Overview";

const { request } = vi.hoisted(() => ({ request: vi.fn() }));
const OWNED_TASKS = [
  { id: "owned-task", title: "Open drawer", siteName: "Office", location: "Austin", archived: false,
    recordingPermissionWithdrawn: false, createdAt: null },
  { id: "closed-task", title: "Old job", siteName: "Office", location: "", archived: true,
    recordingPermissionWithdrawn: false, createdAt: null },
];
const account = vi.hoisted(() => ({ role: "site_operator", tasks: [] as unknown[], emailVerified: true }));
vi.mock("@/lib/workspace", async (original) => ({
  ...await original<typeof import("@/lib/workspace")>(),
  useWorkspace: () => ({
    request, refresh: vi.fn(),
    data: { role: account.role, profile: { name: "", organization: "", email: "" }, tasks: account.tasks },
  }),
}));
vi.mock("@/lib/firebaseAuthHeaders", () => ({ withFirebaseAuthHeaders: async () => ({}) }));
vi.mock("@/contexts/AuthContext", () => ({
  useOptionalAuth: () => ({ currentUser: { uid: "u1", emailVerified: account.emailVerified } }),
}));
vi.mock("@/components/workspace/WorkspaceUI", async (original) => ({
  ...await original<typeof import("@/components/workspace/WorkspaceUI")>(),
  Frame: ({ children, action, heading }: { children: React.ReactNode; action?: React.ReactNode; heading?: React.ReactNode }) =>
    <main>{heading ?? <header>{action}</header>}{children}</main>,
}));

beforeEach(() => {
  account.role = "site_operator";
  account.tasks = OWNED_TASKS;
  account.emailVerified = true;
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  request.mockReset();
});

describe("the pictures and words of the rows", () => {
  const row = (extra: Record<string, unknown>) => ({ id: "j", title: "Move totes", siteName: "Office", location: "Austin", archived: false,
    recordingPermissionWithdrawn: false, createdAt: "2026-12-03T15:00:00Z", ...extra });
  it("shows the job's own video frame when the server gave one, with a short alt", () => {
    account.tasks = [row({ thumbnailUrl: "/api/site-worlds/tasks/j/thumbnail?owner=x", thumbnailSource: "company_clip_frame" })];
    render(<Overview />);
    const frame = screen.getByRole("img", { name: "Frame from your video" });
    expect(frame).toHaveAttribute("src", "/api/site-worlds/tasks/j/thumbnail?owner=x");
  });
  // Simulation is switched off (owner, 2026-12-24): a render of one is never a row's picture.
  it("draws the job's kind in place of a render of a simulation", () => {
    account.tasks = [row({ title: "Unload the truck at dock 2", thumbnailUrl: "/render.png", thumbnailSource: "simulation_render" })];
    const { container } = render(<Overview />);
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
    expect(container.querySelector(".ws-task-pic svg")).toHaveAttribute("data-kind", "unloading");
    expect(container.innerHTML).not.toMatch(/simulation of your site/i);
  });
  it("falls back to the drawing of the job's kind, decorative, when there is no frame or it fails to load", () => {
    account.tasks = [row({ title: "Unload the truck at dock 2" }), row({ id: "k", thumbnailUrl: "/x.png" })];
    const { container } = render(<Overview />);
    fireEvent.error(screen.getByRole("img", { name: "Frame from your video" }));
    const drawings = container.querySelectorAll(".ws-task-pic svg");
    expect(drawings).toHaveLength(2);
    expect(drawings[0]).toHaveAttribute("aria-hidden", "true");
    expect(drawings[0]).toHaveAttribute("data-kind", "unloading");
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
  });
  it("shows the place once, the whole title in a title attribute, and 'Untitled job, posted <date>' for no words", () => {
    const long = "Pick cartons off the line ".repeat(12).trim();
    account.tasks = [row({ siteName: "Austin, TX", location: "Austin, TX", title: long }), row({ id: "k", title: "Task statement pending" })];
    render(<Overview />);
    expect(screen.getByText("Austin, TX")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: long })).toHaveAttribute("title", long);
    expect(screen.getByRole("heading", { name: "Untitled job, posted Dec 3, 2026" })).toBeInTheDocument();
    expect(screen.queryByText(/pending/i)).not.toBeInTheDocument();
  });
  it("keeps the 'Video withdrawn' tag", () => {
    account.tasks = [row({ recordingPermissionWithdrawn: true })];
    render(<Overview />);
    expect(screen.getByText("Video withdrawn")).toBeInTheDocument();
  });
});

describe("the account's one list of jobs", () => {
  it("lists each open job with the one way to its job page", () => {
    render(<Overview />);
    expect(screen.getByRole("heading", { name: "Open drawer" })).toBeInTheDocument();
    expect(screen.queryByText("Old job")).not.toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Open your job page" })).toHaveLength(1);
    expect(screen.queryByRole("link", { name: /review results|view task/i })).not.toBeInTheDocument();
  });

  it("recovers the button from a timeout and opens the page on retry", async () => {
    let reject!: (error: Error) => void;
    request.mockImplementationOnce(() => new Promise((_, fail) => { reject = fail; }))
      .mockResolvedValueOnce({ url: "/capture-upload/fresh-link" });
    const navigate = vi.spyOn(window.location, "assign").mockImplementation(() => {});
    render(<Overview />);
    fireEvent.click(screen.getByRole("button", { name: "Open your job page" }));
    expect(screen.getByRole("button", { name: "Opening…" })).toBeDisabled();
    expect(request).toHaveBeenCalledWith("/tasks/owned-task/task-link", "POST", {}, { timeoutMs: 15000 });
    await act(async () => reject(new Error("The request took too long. Please try again.")));
    expect(screen.getByRole("alert")).toHaveTextContent("The request took too long");
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Open your job page" })));
    expect(navigate).toHaveBeenCalledWith("/capture-upload/fresh-link");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Opening…" })).not.toBeInTheDocument();
  });

  it("says a dropped connection in the site's words, not the browser's", async () => {
    request.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    render(<Overview />);
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Open your job page" })));
    expect(screen.getByRole("alert")).toHaveTextContent("The job page could not be opened. Please try again.");
    expect(document.body).not.toHaveTextContent("Failed to fetch");
  });

  it("shows a retryable error when the server returns no link", async () => {
    request.mockResolvedValue({});
    const navigate = vi.spyOn(window.location, "assign").mockImplementation(() => {});
    render(<Overview />);
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Open your job page" })));
    expect(screen.getByRole("alert")).toHaveTextContent("link was missing");
    expect(navigate).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Open your job page" })).toBeEnabled();
  });
});

describe("what the account page says when there is no job to list", () => {
  it("asks a site whose email is not verified to verify, since its jobs list only after that", () => {
    account.tasks = [];
    account.emailVerified = false;
    render(<Overview />);
    expect(screen.getByRole("heading", { name: "Verify your email to see your jobs" })).toBeInTheDocument();
    expect(screen.getByText("Open the verification link we email you, then sign in again.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Send verification email" })).toBeEnabled();
    expect(screen.queryByRole("heading", { name: "No jobs yet" })).toBeNull();
  });

  it("offers a verified site with no jobs the one way to start", () => {
    account.tasks = [];
    render(<Overview />);
    expect(screen.getByRole("heading", { name: "No jobs yet" })).toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: "Check my job" })[0]).toHaveAttribute("href", "/post");
    expect(screen.queryByRole("link", { name: /^Post / })).toBeNull();
    expect(screen.queryByText(/Show us a job/)).toBeNull();
    // Stress test 2026-11-29 (C-9): it said "Send us a video of the job you want a robot to do." A job is posted from its
    // description (owner, 2026-11-29; as detailed as the site likes, 2026-11-30): a description, the place and an email; a
    // video is optional.
    // Owner, 2026-12-01: the start form's own fields are not restated here.
    expect(screen.getByText("Jobs saved to your account open from here.")).toBeInTheDocument();
    expect(screen.queryByText(/video/i)).toBeNull();
  });

  it("points a deployment company to Find jobs", async () => {
    account.role = "robot_team";
    account.tasks = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string) => String(url).includes("/pilot-offer")
      ? { ok: false, status: 403, json: async () => ({ error: "Only an approved deployment company can publish a deployment offer." }) }
      : { ok: true, status: 200, json: async () => ({ items: [], access: { status: "applied", allowed: false } }) }));
    render(<Overview />);
    // Its home (owner, 2026-12-01: `CompanyHome`) leads with its own header, Find jobs in it.
    await screen.findByRole("heading", { name: "Not approved yet" });
    // C2-4 (owner-approved, 2026-11-30): no "Jobs from sites" block beside the page's own Find jobs press.
    expect(screen.queryByRole("heading", { name: "Jobs from sites" })).toBeNull();
    // Bench (2026-12-11): the page's own Find jobs press, and the same place in the company's links on the left; no third.
    const findJobs = screen.getAllByRole("link", { name: "Find jobs" });
    expect(findJobs).toHaveLength(2);
    for (const link of findJobs) expect(link).toHaveAttribute("href", "/contact/robot-team");
    expect(screen.queryByText(/opportunit/i)).toBeNull();
    vi.unstubAllGlobals();
  });
});
