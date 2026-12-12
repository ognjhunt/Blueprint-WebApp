import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Overview from "@/pages/workspace/Overview";

/**
 * Measured layout shift (2026-12-12): a deployment company's cold load of `/app` on a phone (390x844, throttled). While
 * the account loaded, the home was its title and "Loading…", and the frame put the footer at the foot of the screen
 * (y=666); the company's home then pushed it below the screen, CLS 0.064. The home (the real frame here, not a stand-in)
 * now holds the screen's height from its first render and keeps it whatever the account brings.
 */
const auth = vi.hoisted(() => ({
  loading: false,
  currentUser: { uid: "u1", email: "team@example.test", emailVerified: true, getIdToken: async () => "test-token" },
  userData: { buyerType: "robot_team" as string },
  logout: async () => undefined,
}));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => auth, useOptionalAuth: () => auth }));

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const APPROVED = { status: "approved", signedIn: true, emailVerified: true, allowed: true, staff: false };
const account = (role: string, organization = "Elm Robotics") => ({ role, profile: { name: "", organization, email: "" }, tasks: [] });

let answerWorkspace: (response: Response) => void = () => undefined;
let answerTasks: (response: Response) => void = () => undefined;
const fetchMock = vi.fn((path: RequestInfo | URL) => {
  const url = String(path);
  if (url === "/api/workspace/") return new Promise<Response>(resolve => { answerWorkspace = resolve; });
  if (url === "/api/site-worlds/tasks") return new Promise<Response>(resolve => { answerTasks = resolve; });
  if (url === "/api/site-worlds/pilot-offer") return Promise.resolve(json(200, { offer: null, offers: [] }));
  return Promise.resolve(json(200, {}));
});

let client: QueryClient;
beforeEach(() => {
  auth.userData = { buyerType: "robot_team" };
  fetchMock.mockClear();
  vi.stubGlobal("fetch", fetchMock);
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
});
afterEach(() => { cleanup(); client.clear(); vi.unstubAllGlobals(); });

/** The page's own part of the frame, between the header and the footer (`Frame`'s width). */
const page = () => document.querySelector("#workspace-main > div");
const footer = () => document.querySelector("footer.ws-foot");

async function openHome() {
  render(<QueryClientProvider client={client}><Overview /></QueryClientProvider>);
  await waitFor(() => expect(fetchMock.mock.calls.some(([path]) => String(path) === "/api/workspace/")).toBe(true));
  const held = page();
  const title = screen.getByRole("heading", { level: 1, name: "Overview" });
  const note = screen.getByText("Your account");
  const loading = screen.getByRole("status");
  return {
    held, title, note, loading, footer: footer(),
    answer: (response: Response) => act(async () => { answerWorkspace(response); }),
  };
}

describe("the home (/app) while the account loads", () => {
  it("holds the screen's height from its first render, and keeps it when a company's home arrives as new elements", async () => {
    const home = await openHome();
    // While the account loads: the title and "Loading…" in a place that holds the screen, the footer below it.
    expect(home.held).toHaveClass("cw-width", "cw-workspace", "bare-site-held");
    expect(home.loading).toHaveTextContent("Loading…");
    expect(home.footer).not.toBeNull();
    expect(home.held?.compareDocumentPosition(home.footer!)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);

    await home.answer(json(200, account("robot_team")));
    expect(await screen.findByText("Your deployment team's home")).toBeVisible();
    expect(screen.getByRole("heading", { level: 1, name: "Elm Robotics" })).toBeVisible();
    // The same held place and the same footer; the loading state's title, line and note gave way to new elements.
    expect(page()).toBe(home.held);
    expect(home.held).toHaveClass("bare-site-held");
    expect(footer()).toBe(home.footer);
    expect(home.title).not.toBeInTheDocument();
    expect(home.note).not.toBeInTheDocument();
    expect(home.loading).not.toBeInTheDocument();

    // A company that may not see jobs yet gets a shorter home; the hold stays, so the footer does not come back up.
    await act(async () => { answerTasks(json(200, { items: [], access: { ...APPROVED, allowed: false, status: "pending" } })); });
    expect(await screen.findByRole("heading", { name: "Not approved yet" })).toBeVisible();
    expect(page()).toBe(home.held);
    expect(home.held).toHaveClass("bare-site-held");
    expect(footer()).toBe(home.footer);
  });

  it("keeps the hold on a site's page with no jobs, and draws its head as new elements", async () => {
    auth.userData = { buyerType: "site_operator" };
    const home = await openHome();
    expect(home.held).toHaveClass("bare-site-held");
    await home.answer(json(200, account("site_operator", "Office")));
    expect(await screen.findByRole("heading", { name: "No jobs yet" })).toBeVisible();
    expect(screen.getByRole("heading", { level: 1, name: "Your jobs" })).not.toBe(home.title);
    expect(home.title).not.toBeInTheDocument();
    expect(home.note).not.toBeInTheDocument();
    expect(page()).toBe(home.held);
    expect(home.held).toHaveClass("bare-site-held");
    expect(footer()).toBe(home.footer);
  });

  it("keeps the hold when the account cannot be read", async () => {
    const home = await openHome();
    await home.answer(json(403, { code: "account_invitation_required",
      error: "Only approved deployment companies can use this account. Write to hello@tryblueprint.io if you think this is wrong." }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Only approved deployment companies can use this account.");
    expect(screen.getByRole("button", { name: "Try again" })).toBeVisible();
    expect(home.loading).not.toBeInTheDocument();
    expect(page()).toBe(home.held);
    expect(home.held).toHaveClass("bare-site-held");
    expect(footer()).toBe(home.footer);
  });

  it("keeps the hold for an account that has no account type yet (account setup)", async () => {
    auth.userData = { buyerType: "" };
    const home = await openHome();
    await home.answer(json(403, { code: "workspace_setup_required", error: "Choose an account type to get started." }));
    await waitFor(() => expect(home.held).toHaveClass("cw-narrow", "bare-site-held"));
    expect(home.title).not.toBeInTheDocument();
    expect(page()).toBe(home.held);
    expect(footer()).toBe(home.footer);
  });
});
