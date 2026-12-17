import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MinimalSiteLayout } from "@/components/site/MinimalSiteLayout";

/**
 * The public pages' header and footer (`MinimalSiteLayout`), the one frame left once the Runway header and footer were
 * removed with the dark look (2026-12-11). These cases are the ones the Runway frame's test held, on the frame that
 * carries the same links (`navigation.ts`).
 */
const Frame = () => <MinimalSiteLayout>page</MinimalSiteLayout>;

const authStateMock = vi.hoisted(() => ({
  currentUser: null as null | { uid: string },
  userData: null as null | Record<string, any>,
  tokenClaims: null as null | Record<string, any>,
  loading: false,
  sessionHeld: false,
  logout: vi.fn(),
}));

vi.mock("wouter", () => ({
  useLocation: () => ["/", vi.fn()],
}));

vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => authStateMock,
  useOptionalAuth: () => authStateMock,
}));

describe("Header", () => {
  beforeEach(() => {
    authStateMock.currentUser = null;
    authStateMock.userData = null;
    authStateMock.tokenClaims = null;
    authStateMock.loading = false;
    authStateMock.sessionHeld = false;
    authStateMock.logout = vi.fn();
  });

  // "How it works" left the header on 2026-12-09: it only jumped down the home page. Owner, 2026-12-16: "Companies"
  // joins the header before Find jobs (the approved mockup's header), for everyone.
  it("has the public pages' links and Sign in, and nothing from the old frame", () => {
    render(<Frame />);

    const nav = within(screen.getByRole("navigation", { name: "Main navigation" }));
    expect(nav.getAllByRole("link").map((link) => link.textContent)).toEqual(["Robot companies", "For robot providers"]);
    expect(nav.getByRole("link", { name: "Robot companies" })).toHaveAttribute("href", "/companies");
    expect(nav.getByRole("link", { name: "For robot providers" })).toHaveAttribute("href", "/jobs");
    expect(within(screen.getByRole("navigation", { name: "Account" })).getByRole("link", { name: "Sign in" }))
      .toHaveAttribute("href", "/sign-in");
    expect(document.body.textContent).not.toMatch(/Sign up|Robot team|Site operator|Task Evaluation Run|pilot|Choose access path|Explore|Signed in as/);
  });

  // Signed in, the header is the account's own, as the signed-in pages draw it (Bench, 2026-12-11): the account's home
  // link to /app (a site's "Your jobs", a company's "Overview" with Find jobs), then Settings. Owner, 2026-12-16:
  // "Companies" comes first for everyone, signed in or not.
  it.each([
    { userData: { buyerType: "site_operator", finishedOnboarding: false }, main: [["Robot companies", "/companies"], ["Your jobs", "/app"]] },
    { userData: { buyerType: "site_operator", finishedOnboarding: true }, main: [["Robot companies", "/companies"], ["Your jobs", "/app"]] },
    { userData: { buyerType: "robot_team", finishedOnboarding: false }, main: [["Robot companies", "/companies"], ["Overview", "/app"], ["Find jobs", "/contact/robot-team"]] },
    { userData: { buyerType: "robot_team", finishedOnboarding: true }, main: [["Robot companies", "/companies"], ["Overview", "/app"], ["Find jobs", "/contact/robot-team"]] },
  ])("gives a signed-in account its own links and Settings ($userData.buyerType)", ({ userData, main }) => {
    authStateMock.currentUser = { uid: "account-uid" };
    authStateMock.userData = { ...userData, organizationName: "Brightleaf Ops" };

    render(<Frame />);

    expect(within(screen.getByRole("navigation", { name: "Account" })).getByRole("link", { name: "Settings" }))
      .toHaveAttribute("href", "/settings");
    expect(within(screen.getByRole("navigation", { name: "Main navigation" })).getAllByRole("link")
      .map(link => [link.textContent, link.getAttribute("href")])).toEqual(main);
    expect(screen.queryByRole("link", { name: /Sign in/i })).not.toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/onboarding|workspace|Brightleaf/i);
  });

  // Measured layout shift (2026-12-12) on /contact/robot-team after "Accept and see jobs", a page drawn while the sign-in
  // loads: the header drew a visitor's links, then "Overview · Settings" once the sign-in answered (the account's record
  // is read after it), then "Overview · Find jobs · Settings" once the record came, each at another width.
  it("draws no links while a saved session's sign-in and account are read, then the account's own as new elements", () => {
    authStateMock.loading = true;
    authStateMock.sessionHeld = true;
    const view = render(<Frame />);
    const header = within(screen.getByRole("banner"));
    const links = document.querySelector(".bare-site-links");
    // Nothing of the account before it is known, and not a visitor's links either.
    expect(links).toBeEmptyDOMElement();
    expect(header.getAllByRole("link").map(link => link.getAttribute("aria-label"))).toEqual(["Fullshift home"]);
    expect(header.queryByRole("button", { name: "Open menu" })).toBeNull();
    // The sign-in answers; the account's record is still being read.
    authStateMock.currentUser = { uid: "account-uid" };
    view.rerender(<Frame />);
    expect(document.querySelector(".bare-site-links")).toBe(links);
    expect(links).toBeEmptyDOMElement();
    // The record is read: a deployment company's links, drawn as new elements in the place that held none.
    authStateMock.userData = { buyerType: "robot_team", finishedOnboarding: true };
    authStateMock.loading = false;
    view.rerender(<Frame />);
    expect(links).not.toBeInTheDocument();
    expect(within(screen.getByRole("navigation", { name: "Main navigation" })).getAllByRole("link").map(link => link.textContent))
      .toEqual(["Robot companies", "Overview", "Find jobs"]);
    expect(within(screen.getByRole("navigation", { name: "Account" })).getByRole("link", { name: "Settings" })).toHaveAttribute("href", "/settings");
    expect(header.getByRole("button", { name: "Open menu" })).toBeInTheDocument();
  });

  it("draws a visitor's links from the first render in a browser with no saved session, while the sign-in is checked", () => {
    authStateMock.loading = true;
    render(<Frame />);
    expect(within(screen.getByRole("navigation", { name: "Main navigation" })).getByRole("link", { name: "For robot providers" })).toHaveAttribute("href", "/jobs");
    expect(within(screen.getByRole("navigation", { name: "Account" })).getByRole("link", { name: "Sign in" })).toHaveAttribute("href", "/sign-in");
    expect(within(screen.getByRole("banner")).getByRole("link", { name: "Post a job" })).toHaveAttribute("href", "/post");
  });
});

describe("Footer", () => {
  beforeEach(() => { authStateMock.currentUser = null; authStateMock.userData = null; authStateMock.loading = false; authStateMock.sessionHeld = false; });
  afterEach(() => vi.unstubAllGlobals());

  it("has the public pages' footer links and no Refunds link", () => {
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, json: async () => ({ companies: [], total: 0, nextPage: null }) })));
    render(<Frame />);

    const footer = within(screen.getByRole("navigation", { name: "Footer navigation" }));
    expect(footer.getAllByRole("link").map((link) => [link.textContent, link.getAttribute("href")])).toEqual([
      // Find jobs, so a deployment company on a phone, whose header has no room for it, can reach it (2026-12-09).
      ["For robot providers", "/jobs"],
      // Always there (owner, 2026-12-16): the list also shows the companies not on Fullshift yet, so it is never empty.
      // Site audit, 2026-12-17: the header's name for the page.
      ["Robot companies", "/companies"],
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
    // A deployment company's header has Find jobs (`signedInLinks`).
    authStateMock.userData = { buyerType: "robot_team" };
    render(<Frame />);

    const header = within(screen.getByRole("navigation", { name: "Main navigation" })).getByRole("link", { name: "Find jobs" });
    const footer = within(screen.getByRole("navigation", { name: "Footer navigation" })).getByRole("link", { name: "Find jobs" });
    expect(footer).toHaveAttribute("href", "/contact/robot-team");
    expect(footer.getAttribute("href")).toBe(header.getAttribute("href"));
  });
});

// Spec 10, as changed by the owner on 2026-12-16: the list of deployment companies is linked from the header
// ("Companies") and always from the footer, with no read to find out whether it lists anyone; the list also shows the
// companies not on Fullshift yet, so it is never empty.
describe("Links to the companies list", () => {
  beforeEach(() => { authStateMock.currentUser = null; authStateMock.userData = null; authStateMock.loading = false; authStateMock.sessionHeld = false; });
  afterEach(() => vi.unstubAllGlobals());

  it("is in the footer from the first render and asks the server nothing", () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    render(<Frame />);
    const footer = within(screen.getByRole("navigation", { name: "Footer navigation" }));
    expect(footer.getByRole("link", { name: "Robot companies" })).toHaveAttribute("href", "/companies");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("is left out of the footer of a layout that asks for that (a site's private job page)", () => {
    render(<MinimalSiteLayout companiesLink={false}>page</MinimalSiteLayout>);
    const footer = within(screen.getByRole("navigation", { name: "Footer navigation" }));
    expect(footer.queryByRole("link", { name: "Robot companies" })).toBeNull();
  });

  it.each(["/companies", "/companies/acme-robotics"])("marks Companies as the open page on %s", path => {
    render(<MinimalSiteLayout path={path}>page</MinimalSiteLayout>);
    const nav = within(screen.getByRole("navigation", { name: "Main navigation" }));
    expect(nav.getByRole("link", { name: "Robot companies" })).toHaveAttribute("aria-current", "page");
    expect(nav.getByRole("link", { name: "For robot providers" })).not.toHaveAttribute("aria-current");
  });

  it("does not mark Companies elsewhere", () => {
    render(<MinimalSiteLayout path="/jobs">page</MinimalSiteLayout>);
    expect(within(screen.getByRole("navigation", { name: "Main navigation" })).getByRole("link", { name: "Robot companies" }))
      .not.toHaveAttribute("aria-current");
  });

  it("is in the phone menu", () => {
    render(<Frame />);
    fireEvent.click(screen.getByRole("button", { name: "Open menu" }));
    const menu = within(screen.getByRole("dialog", { hidden: true }));
    expect(menu.getByRole("link", { name: "Robot companies", hidden: true })).toHaveAttribute("href", "/companies");
  });
});
