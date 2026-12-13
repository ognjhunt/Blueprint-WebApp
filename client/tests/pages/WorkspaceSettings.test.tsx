import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import Settings from "@/pages/workspace/Settings";
vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({
    currentUser: {
      uid: "capturer",
      email: "capture@example.com",
      getIdToken: async () => "test-token",
    },
    userData: { role: "capturer", name: "Capture Owner" },
    loading: false,
    logout: vi.fn(),
  }),
}));
afterEach(() => vi.unstubAllGlobals());
describe("unconfigured account settings", () => {
  it("offers a robot team no robots-and-policies tab: running its own software is not offered (2026-11-12)", async () => {
    window.history.replaceState({}, "", "/settings?tab=robots");
    const fetch = vi.fn(async () => new Response(JSON.stringify({role:"robot_team",
      profile:{name:"Robot Owner",organization:"Robot Team",email:"team@example.test"},tasks:[]}),
      {status:200,headers:{"Content-Type":"application/json"}}));
    vi.stubGlobal("fetch", fetch);
    const client = new QueryClient({defaultOptions:{queries:{retry:false}}});
    const view = render(<QueryClientProvider client={client}><Settings /></QueryClientProvider>);
    expect(await screen.findByRole("heading",{name:"Account"})).toBeInTheDocument();
    expect(screen.queryByRole("tab",{name:"Robots & policies"})).toBeNull();
    expect(screen.queryByRole("button",{name:"+ Add setup"})).toBeNull();
    expect(screen.queryByText(/Policy token|Saved setups/)).toBeNull();
    expect(fetch.mock.calls.some(([path])=>/\/(setups|checkpoints)\b/.test(String(path)))).toBe(false);
    view.unmount(); client.clear(); window.history.replaceState({},"","/");
  });
  it("shows editable setup and keeps capture access instead of a dead-end retry", async () => {
    const fetch = vi.fn(
      async (path: RequestInfo | URL) =>
        new Response(
          JSON.stringify(
            String(path).endsWith("/setup")
              ? {
                  workspaceType: null,
                  profile: {
                    name: "Capture Owner",
                    organization: "Company",
                    email: "capture@example.com",
                  },
                  termsRequired: true,
                  access: { capture: true, operations: false },
                }
              : {
                  code: "workspace_setup_required",
                  error: "Choose a workspace type to get started.",
                },
          ),
          {
            status: String(path).endsWith("/setup") ? 200 : 403,
            headers: { "Content-Type": "application/json" },
          },
        ),
    );
    vi.stubGlobal("fetch", fetch);
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    render(
      <QueryClientProvider client={client}>
        <Settings />
      </QueryClientProvider>,
    );
    expect(
      await screen.findByRole("heading", { name: "Set up your account" }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Your name")).toHaveValue("Capture Owner");
    expect(screen.getByLabelText("Business name")).toHaveValue("Company");
    expect(screen.getByLabelText("Account type")).toHaveValue("");
    expect(screen.getByText("Are you a site or a deployment company?")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Account type"), { target: { value: "robot_team" } });
    expect(screen.getByLabelText("Company")).toHaveValue("Company");
    expect(screen.getByText("For deployment companies we have approved.")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Account type"), { target: { value: "site_operator" } });
    expect(screen.getByRole("heading", { name: "Start with your site and job" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Post a job/ })).toHaveAttribute("href", "/post");
    expect(screen.queryByLabelText("Business name")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(screen.getByLabelText("Account type")).toHaveValue("");
    // The capture account is retired (2026-11-11), so nothing links to it.
    expect(screen.queryByRole("link", { name: /Open capture account/ })).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Try again" }),
    ).not.toBeInTheDocument();
    expect(screen.queryByText(/Robot-team|workspace|embodiments|test my robots/i)).not.toBeInTheDocument();
    expect(
      fetch.mock.calls.filter(([path]) => path === "/api/workspace/"),
    ).toHaveLength(1);
    client.clear();
  });
});

describe("account settings while the account loads", () => {
  // Measured layout shift (2026-12-12): the footer sat under "Loading…" and was pushed away when the form arrived.
  it("holds the screen's height under Loading…, and lets go once the account is in", async () => {
    const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json" } });
    let respond: (response: Response) => void = () => undefined;
    const fetch = vi.fn((path: RequestInfo | URL) => String(path) === "/api/workspace/"
      ? new Promise<Response>(resolve => { respond = resolve; }) : Promise.resolve(json({})));
    vi.stubGlobal("fetch", fetch);
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const view = render(<QueryClientProvider client={client}><Settings /></QueryClientProvider>);
    expect(await screen.findByText("Loading…")).toHaveClass("ws-loading", "bare-site-loading");
    await waitFor(() => expect(fetch.mock.calls.some(([path]) => String(path) === "/api/workspace/")).toBe(true));
    await act(async () => { respond(json({ role: "robot_team",
      profile: { name: "Robot Owner", organization: "Robot Team", email: "team@example.test" }, tasks: [] })); });
    expect(await screen.findByRole("heading", { name: "Account" })).toBeInTheDocument();
    expect(document.querySelector(".bare-site-loading")).toBeNull();
    // The home's hold kept after loading (`Frame`'s `held`) is the home's own; the settings form holds nothing once in.
    expect(document.querySelector(".bare-site-held")).toBeNull();
    view.unmount(); client.clear();
  });
});
