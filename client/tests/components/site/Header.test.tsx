import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Header } from "@/components/site/Header";
import { Footer } from "@/components/site/Footer";

const authStateMock = vi.hoisted(() => ({
  currentUser: null as null | { uid: string },
  userData: null as null | Record<string, any>,
  tokenClaims: null as null | Record<string, any>,
  logout: vi.fn(),
}));

vi.mock("wouter", () => ({
  useLocation: () => ["/", vi.fn()],
}));

vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => authStateMock,
  useOptionalAuth: () => authStateMock,
}));

// Launch copy (2026-11-20): the Runway header and footer carry the public pages' links, in the same words.
describe("Header", () => {
  beforeEach(() => {
    authStateMock.currentUser = null;
    authStateMock.userData = null;
    authStateMock.tokenClaims = null;
    authStateMock.logout = vi.fn();
  });

  // "How it works" left the header on 2026-12-09: it only jumped down the home page.
  it("has the public pages' one link and Sign in, and nothing from the old frame", () => {
    render(<Header />);

    const nav = within(screen.getByRole("navigation", { name: "Main navigation" }));
    expect(nav.getAllByRole("link").map((link) => link.textContent)).toEqual(["Find jobs"]);
    expect(nav.getByRole("link", { name: "Find jobs" })).toHaveAttribute("href", "/jobs");
    expect(within(screen.getByRole("navigation", { name: "Account" })).getByRole("link", { name: "Sign in" }))
      .toHaveAttribute("href", "/sign-in");
    expect(document.body.textContent).not.toMatch(/Sign up|Robot team|Site operator|Task Evaluation Run|pilot|Choose access path|Explore|Signed in as/);
  });

  it("shows the same links in the phone menu", () => {
    render(<Header />);

    fireEvent.click(screen.getByRole("button", { name: /Toggle navigation/i }));
    expect(within(screen.getByRole("navigation", { name: "Menu" })).getAllByRole("link").map((link) => link.textContent))
      .toEqual(["Find jobs", "Sign in"]);
  });

  it.each([
    { buyerType: "site_operator", finishedOnboarding: false },
    { buyerType: "site_operator", finishedOnboarding: true },
    { buyerType: "robot_team", finishedOnboarding: false },
    { buyerType: "robot_team", finishedOnboarding: true },
  ])("gives every signed-in account one link, Your account, to /app (%o)", (userData) => {
    authStateMock.currentUser = { uid: "account-uid" };
    authStateMock.userData = { ...userData, organizationName: "Brightleaf Ops" };

    render(<Header />);

    expect(within(screen.getByRole("navigation", { name: "Account" })).getByRole("link", { name: "Your account" }))
      .toHaveAttribute("href", "/app");
    expect(within(screen.getByRole("navigation", { name: "Main navigation" })).getByRole("link", { name: "Find jobs" }))
      .toHaveAttribute("href", "/contact/robot-team");
    expect(screen.queryByRole("link", { name: /Sign in/i })).not.toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/onboarding|workspace|Brightleaf/i);
  });
});

describe("Footer", () => {
  beforeEach(() => { authStateMock.currentUser = null; });
  afterEach(() => vi.unstubAllGlobals());

  it("has the public pages' footer links and no Refunds link", () => {
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, json: async () => ({ companies: [], total: 0, nextPage: null }) })));
    render(<Footer />);

    const footer = within(screen.getByRole("navigation", { name: "Footer navigation" }));
    expect(footer.getAllByRole("link").map((link) => [link.textContent, link.getAttribute("href")])).toEqual([
      // Find jobs, so a deployment company on a phone, whose header has no room for it, can reach it (2026-12-09).
      ["Find jobs", "/jobs"],
      ["Questions", "/questions"],
      ["About", "/questions#who-we-are"],
      ["Privacy", "/privacy"],
      ["Terms", "/terms"],
    ]);
    expect(footer.getByRole("button", { name: "Cookie settings" })).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/Refunds|Evidence|Product/);
  });

  // The footer's Find jobs is the header's own link: signed in, it goes to the job list, as the header's does.
  it("takes a signed-in account's Find jobs where the header's goes", () => {
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, json: async () => ({ companies: [], total: 0, nextPage: null }) })));
    authStateMock.currentUser = { uid: "account-uid" };
    render(<><Header /><Footer /></>);

    const header = within(screen.getByRole("navigation", { name: "Main navigation" })).getByRole("link", { name: "Find jobs" });
    const footer = within(screen.getByRole("navigation", { name: "Footer navigation" })).getByRole("link", { name: "Find jobs" });
    expect(footer).toHaveAttribute("href", "/contact/robot-team");
    expect(footer.getAttribute("href")).toBe(header.getAttribute("href"));
  });
});

// Spec 10: the list of deployment companies is linked from the footer (not the header), and only while it lists one
// (2026-12-09): the footer asks the list's own read once a page, when it comes near the screen.
describe("Footer link to the companies list", () => {
  // The footer is in view at once.
  beforeEach(() => vi.stubGlobal("IntersectionObserver", class {
    constructor(private readonly callback: (entries: Array<{ isIntersecting: boolean }>) => void) {}
    observe() { this.callback([{ isIntersecting: true }]); }
    disconnect() {}
  }));
  afterEach(() => vi.unstubAllGlobals());

  it("appears once the list has a company", async () => {
    vi.resetModules();
    const fetchMock = vi.fn(async () => ({ ok: true, json: async () => ({ companies: [{}], total: 1, nextPage: null }) }));
    vi.stubGlobal("fetch", fetchMock);
    const { Footer: FreshFooter } = await import("@/components/site/Footer");
    render(<FreshFooter />);
    const footer = within(screen.getByRole("navigation", { name: "Footer navigation" }));
    expect(await footer.findByRole("link", { name: "Deployment companies" })).toHaveAttribute("href", "/companies");
    expect(fetchMock).toHaveBeenCalledWith("/api/public/companies");
  });

  it("asks nothing while the footer is not near the screen", async () => {
    vi.resetModules();
    vi.stubGlobal("IntersectionObserver", class { observe() {} disconnect() {} });
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const { Footer: FreshFooter } = await import("@/components/site/Footer");
    render(<FreshFooter />);
    await Promise.resolve();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(screen.queryByRole("link", { name: "Deployment companies" })).toBeNull();
  });

  it("stays away while the list is empty or cannot be read", async () => {
    for (const answer of [{ ok: true, json: async () => ({ companies: [], total: 0, nextPage: null }) }, { ok: false, json: async () => ({}) }]) {
      vi.resetModules();
      const fetchMock = vi.fn(async () => answer);
      vi.stubGlobal("fetch", fetchMock);
      const { Footer: FreshFooter } = await import("@/components/site/Footer");
      const { unmount } = render(<FreshFooter />);
      await vi.waitFor(() => expect(fetchMock).toHaveBeenCalled());
      await Promise.resolve();
      expect(screen.queryByRole("link", { name: "Deployment companies" })).toBeNull();
      unmount();
    }
  });
});
