/**
 * Spec 10: a deployment company's page for a site whose job fits (over the job page, from the card's name), the public
 * page, the list of companies and the home page's link. Every API is mocked.
 */
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PilotOffers } from "@/components/site/PilotOffers";
import CompanyPublicPage from "@/pages/CompanyPublicPage";
import Companies from "@/pages/Companies";
import Home from "@/pages/Home";
import { openCompanyProfile } from "@/lib/companyProfileOpener";
import { COMPANY_OWN_FIGURE, PILOT_OFFERS_NOT_CHECKED, sanitizeSitePilotOffers, type PilotOfferTerms, type SitePilotOffer,
  type SitePilotOffers } from "@/lib/pilotOffers";
import { footerLinks, headerLinks, primaryNavLinks } from "@/components/site/navigation";
import { COMPANIES_APPLY_LEAD, COMPANIES_APPLY_LINK, COMPANIES_EMPTY } from "@/lib/companyProfiles";

vi.mock("@/lib/csrf", () => ({ withCsrfHeader: async (headers: Record<string, string>) => ({ ...headers, "x-csrf-token": "t" }) }));

const REF = `p-${"b".repeat(32)}`;
const SLUG = `c-${"1".repeat(20)}`;
const offer = (overrides: Partial<SitePilotOffer> = {}): SitePilotOffer => ({
  offerRef: REF, company: { name: "North Robotics", website: "https://north.example" }, unknown: [],
  offer: { kinds: ["palletizing"], limits: { maxKg: 25, maxSide: null, minHours: null, states: ["TX"] },
    terms: { weeks: 6, sitePays: { kind: "once", low: 5000, high: 8000 }, siteProvides: ["floor_space"], earliestStart: "within_month",
      afterPilot: "per_task" } }, ...overrides });
const pilot = (offers: SitePilotOffer[]): SitePilotOffers => ({ offers, introductionStatementVersion: "introduction-request-2026-11-24" });
const PROFILE = { name: "North Robotics", website: "https://north.example", domainChecked: true, listed: true,
  kinds: ["palletizing", "pick_and_place", "unloading", "transport"], states: ["TX", "OK"],
  robots: { kinds: ["arm", "mobile_arm"], models: ["UR10e"] },
  pastWork: [{ kind: "palletizing", robot: "arm", year: 2025, line: "Palletized cartons at a beverage plant.", url: "https://north.example/w" }],
  onBlueprint: { introductions: 3, visits: 0, deployments: 1 } };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

afterEach(() => { vi.unstubAllGlobals(); document.body.style.overflow = ""; });

describe("the company's page for a site whose job fits", () => {
  it("opens from the card's name, shows the company, its terms as the card does, and the card's own button and sentence", async () => {
    const fetchMock = vi.fn(async (url: string) => url.includes("/offer-profiles/") ? json({ profile: PROFILE })
      : json({ ok: true, requestedAtIso: "2026-11-28T10:00:00.000Z" }));
    vi.stubGlobal("fetch", fetchMock);
    render(<PilotOffers token="tok" pilot={pilot([offer()])} />);
    fireEvent.click(screen.getByRole("button", { name: "North Robotics" }));
    const dialog = await screen.findByRole("dialog", { name: "North Robotics" });
    expect(fetchMock.mock.calls[0][0]).toBe(`/api/site-task-brief/tok/offer-profiles/${REF}`);
    await within(dialog).findByRole("heading", { name: "Their own work" });
    expect(dialog).toHaveTextContent("Approved by Fullshift");
    expect(dialog).toHaveTextContent("Work email on this website's domain");
    expect(within(dialog).getByRole("list", { name: "Jobs it takes" })).toHaveTextContent("PalletizingPick and placeUnloading+1");
    expect(dialog).toHaveTextContent("Texas and Oklahoma");
    expect(within(dialog).getByRole("list", { name: "Robots it uses" })).toHaveTextContent("Fixed robot armArm on a mobile base");
    expect(within(dialog).getByRole("group", { name: "North Robotics's terms" })).toHaveTextContent("$5,000 to $8,000");
    expect(dialog).toHaveTextContent("Company's figure, not a quote");
    expect(dialog).toHaveTextContent("The company's own claim. Fullshift has not checked it.");
    // Spec 2026-12-09: with no record from the server, the track record shows the three numbers "On Fullshift" counted.
    expect(within(dialog).getByRole("region", { name: "Track record on Fullshift" }))
      .toHaveTextContent("3Meetings agreed0Site visits1Deployments agreed");
    // Stress test 2026-11-29 (H-27): the next step inside the dialog is a group, not a complementary landmark (axe
    // landmark-complementary-is-top-level); the public page keeps its aside.
    expect(within(dialog).queryByRole("complementary")).toBeNull();
    expect(within(dialog).getByRole("group", { name: "Next step" })).toBeInTheDocument();
    // Stress test 2026-11-29 (J-20; owner-approved words): the introductions are Fullshift's own records, not sites' marks.
    expect(dialog).toHaveTextContent("Agreed to meet: from Fullshift's records. Site visits and deployments: as sites marked them.");
    expect(dialog).not.toHaveTextContent("Counted by Fullshift from what sites marked.");
    expect(dialog.textContent).not.toMatch(/pilot|verified|certified/i);
    for (const icon of dialog.querySelectorAll("svg")) expect(icon).toHaveAttribute("aria-hidden", "true");
    const press = within(dialog).getByRole("button", { name: "Ask to meet" });
    expect(press).toHaveAccessibleDescription("We give North Robotics your email address and the place you gave us, and give you theirs.");
    fireEvent.click(press);
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith("/api/site-task-brief/tok/pilot-requests", expect.objectContaining({ method: "POST" })));
    expect(JSON.parse(String((fetchMock.mock.calls[1][1] as RequestInit).body))).toEqual({ offerRef: REF,
      statementVersion: "introduction-request-2026-11-24" });
    expect(await within(dialog).findByRole("status")).toHaveTextContent("Asked to meet on Nov 28, 2026. Waiting for the company.");
    // One press back to the job.
    fireEvent.click(within(dialog).getByRole("button", { name: "Back to your job" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("for a company on the first statement: header and terms only", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => json({ profile: { name: "North Robotics", website: "https://north.example",
      domainChecked: false, listed: false } })));
    render(<PilotOffers token="tok" pilot={pilot([offer()])} />);
    act(() => { openCompanyProfile(REF); });
    const dialog = await screen.findByRole("dialog");
    await waitFor(() => expect(within(dialog).queryByRole("status")).toBeNull());
    expect(dialog).toHaveTextContent("Approved by Fullshift");
    expect(dialog).not.toHaveTextContent("Work email");
    expect(within(dialog).getByRole("group", { name: "North Robotics's terms" })).toBeVisible();
    for (const heading of ["What they do", "Their own work", "On Fullshift"]) expect(within(dialog).queryByRole("heading", { name: heading })).toBeNull();
    expect(within(dialog).getByRole("button", { name: "Ask to meet" })).toBeVisible();
  });

  // Stress test 2026-11-29, lane E: the page covers the section's own line, so a company's figure read there must say
  // itself that Fullshift does not check it ("not a quote, and Fullshift does not check or guarantee it").
  it("says under the company's terms that the offer is its own and Fullshift does not check it", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => json({ profile: PROFILE })));
    render(<PilotOffers token="tok" pilot={pilot([offer()])} />);
    act(() => { openCompanyProfile(REF); });
    const dialog = await screen.findByRole("dialog");
    await within(dialog).findByRole("heading", { name: "Their own work" });
    expect(dialog).toHaveTextContent("Company's figure, not a quote");
    // The one sentence the site's offer cards carry (not a quote; Fullshift does not check or guarantee it).
    expect(dialog).toHaveTextContent(PILOT_OFFERS_NOT_CHECKED);
    expect(PILOT_OFFERS_NOT_CHECKED).toBe("Each offer is the company's own, made before a site visit. Fullshift does not check or guarantee it.");
  });

  // The offer's robots (an option for the owner, 2026-12-06: "just copy the ui/ux of how robowork does it"): each with its
  // name and kind, its rates on one line, its minimum and how it works, then the note that the figures are the company's own.
  const FLEET_TERMS: PilotOfferTerms = { ...offer().offer.terms, sitePays: { kind: "by_robot" }, fleet: [
    { name: "Digit", maker: "Agility Robotics", kind: "humanoid", rates: { day: 120, week: 700, month: 2_500 }, minDays: 5, runs: ["operator"] },
    { name: "Tote runner", kind: "mobile_arm", rates: { hour: 18.5 }, runs: ["on_its_own", "remote_help"] }] };
  const DIGIT = "DigitAgility Robotics · Humanoid$120 a day · $700 a week · $2,500 a monthMinimum 5 daysWith an operator on site";
  const TOTE = "Tote runnerArm on a mobile base$18.50 an hourOn its ownRemote help when stuck";

  it("shows the offer's robots, their rates, minimum and how each works on the card and in the drawer, the note once under them", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => json({ profile: PROFILE })));
    render(<PilotOffers token="tok" pilot={pilot([offer({ offer: { ...offer().offer, terms: FLEET_TERMS } })])} />);
    const group = screen.getByRole("group", { name: "North Robotics's terms" });
    expect(group).toHaveTextContent("Cost to youRates per robot");
    const robots = within(group).getByRole("list", { name: "Robots" });
    expect(robots).toHaveTextContent(DIGIT + TOTE);
    expect(within(group).getAllByText(COMPANY_OWN_FIGURE)).toHaveLength(1);
    expect(screen.getByText(PILOT_OFFERS_NOT_CHECKED)).toBeVisible();
    act(() => { openCompanyProfile(REF); });
    const dialog = await screen.findByRole("dialog");
    await within(dialog).findByRole("heading", { name: "Their own work" });
    expect(within(within(dialog).getByRole("group", { name: "North Robotics's terms" })).getByRole("list", { name: "Robots" }))
      .toHaveTextContent(DIGIT + TOTE);
    expect(dialog).toHaveTextContent(PILOT_OFFERS_NOT_CHECKED);
  });

  // Spec 2026-12-09, "Company profile": the offer card carries one line of the company's own statements, and none from a
  // server that sends none.
  it("shows the company's own statements in one line on the offer card", () => {
    vi.stubGlobal("fetch", vi.fn(async () => json({ profile: PROFILE })));
    const { unmount } = render(<PilotOffers token="tok" pilot={sanitizeSitePilotOffers(pilot([offer({ standsBehind: { riskAssessment: "own_staff" } })]))!} />);
    expect(screen.getByRole("list", { name: "Deployment offers" })).toHaveTextContent(
      "Stated: risk assessment · Not stated: insurance, if a robot stops, remote operation, camera footage");
    unmount();
    render(<PilotOffers token="tok" pilot={sanitizeSitePilotOffers(pilot([offer()]))!} />);
    expect(screen.getByRole("list", { name: "Deployment offers" })).not.toHaveTextContent("Not stated:");
  });

  it("shows an offer saved before exactly as before: no robots list, its figure and its note", () => {
    vi.stubGlobal("fetch", vi.fn(async () => json({ profile: PROFILE })));
    render(<PilotOffers token="tok" pilot={pilot([offer()])} />);
    const group = screen.getByRole("group", { name: "North Robotics's terms" });
    expect(within(group).queryByRole("list", { name: "Robots" })).toBeNull();
    expect(group).toHaveTextContent("Cost to you$5,000 to $8,000 in total" + COMPANY_OWN_FIGURE);
  });

  it("reads the robots and a per-item figure in cents from the server's payload, and never shows an offer whose figure or robots are malformed", () => {
    vi.stubGlobal("fetch", vi.fn(async () => json({ profile: PROFILE })));
    const terms = (sitePays: unknown, fleet?: unknown) => ({ ...offer().offer, terms: { ...offer().offer.terms, sitePays, ...(fleet ? { fleet } : {}) } });
    const read = sanitizeSitePilotOffers(pilot([offer({ offer: terms({ kind: "per_item", low: 0.05, high: 0.12, setUp: 10_000 }) as never }),
      offer({ offerRef: `p-${"c".repeat(32)}`, offer: terms({ kind: "per_item", low: 0.12, high: 0.05 }) as never }),
      offer({ offerRef: `p-${"d".repeat(32)}`, offer: terms({ kind: "by_robot" }, [{ kind: "arm" }]) as never }),
      offer({ offerRef: `p-${"e".repeat(32)}`, offer: terms({ kind: "once", low: 5000, high: 8000 }, [{ kind: "arm", rates: { day: 100 } }]) as never }),
      offer({ offerRef: `p-${"f".repeat(32)}`, offer: terms({ kind: "by_robot" }, FLEET_TERMS.fleet) as never })]))!;
    expect(read.offers.map(row => row.offerRef)).toEqual([REF, `p-${"f".repeat(32)}`]);
    render(<PilotOffers token="tok" pilot={read} />);
    expect(screen.getAllByRole("group", { name: "North Robotics's terms" })[0]).toHaveTextContent("Cost to you$0.05 to $0.12 per itemOne-time set-up: $10,000");
  });

  it("opens from elsewhere on the page only for an offer it shows, and closes with Escape", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => json({ profile: PROFILE })));
    render(<PilotOffers token="tok" pilot={pilot([offer()])} />);
    act(() => { openCompanyProfile(`p-${"0".repeat(32)}`); });
    expect(screen.queryByRole("dialog")).toBeNull();
    act(() => { openCompanyProfile(REF); });
    expect(await screen.findByRole("dialog")).toBeVisible();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

describe("the public company page", () => {
  it("shows the company without terms or a request button; its one button is Post a job", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => json({ profile: PROFILE })));
    const { container } = render(<CompanyPublicPage params={{ slug: SLUG }} />);
    expect(await screen.findByRole("heading", { level: 1, name: "North Robotics" })).toBeVisible();
    expect(screen.getByRole("link", { name: "Post a job" })).toHaveAttribute("href", "/post");
    expect(screen.queryByRole("button", { name: /Request|Accept/ })).toBeNull();
    expect(container.textContent).not.toMatch(/\$|First stage|Cost to you|Earliest start|pilot/i);
    // How the robot does the job is for a site whose job fits, never the public page.
    expect(container.textContent).not.toMatch(/How the robot works|remotely/);
    expect(screen.getByRole("link", { name: "On their website" })).toHaveAttribute("href", "https://north.example/w");
    expect(screen.getByRole("link", { name: "All robot companies" })).toHaveAttribute("href", "/companies");
    // On its own page the next step is an aside, at the top level (H-27 changes only the dialog).
    expect(screen.getByRole("complementary", { name: "Next step" })).toBeInTheDocument();
  });

  it("says not found for any address the server does not list", async () => {
    const fetchMock = vi.fn(async () => json({ error: "This company page does not exist." }, 404));
    vi.stubGlobal("fetch", fetchMock);
    render(<CompanyPublicPage params={{ slug: SLUG }} />);
    expect(await screen.findByRole("heading", { name: "This company page does not exist." })).toBeVisible();
    render(<CompanyPublicPage params={{ slug: "a".repeat(64) }} />);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

const card = (index: number, name: string, extra: Record<string, unknown> = {}) => ({ slug: `c-${String(index).repeat(20)}`, name,
  kinds: ["palletizing"], robots: ["arm"], states: "all_us", ...extra });

describe("the list of companies", () => {
  it("shows a card per company with three facts and one link, and filters with chips", async () => {
    const fetchMock = vi.fn(async (_url: string) => json({ companies: [
      card(1, "North Robotics", { kinds: ["palletizing", "pick_and_place", "unloading", "transport", "cleaning"], introductions: 4 }),
      card(2, "Cedar Cell Works", { states: ["OH", "MI", "IN", "PA"], robots: [] }),
    ], total: 2, nextPage: null }));
    vi.stubGlobal("fetch", fetchMock);
    window.history.replaceState(null, "", "/companies");
    render(<Companies />);
    const grid = await screen.findByRole("list", { name: "Robot companies" });
    const [north, cedar] = within(grid).getAllByRole("link");
    expect(north).toHaveAttribute("href", `/companies/c-${"1".repeat(20)}`);
    expect(north).toHaveTextContent("PalletizingPick and placeUnloading+2");
    expect(north).toHaveTextContent("Every US state");
    expect(north).toHaveTextContent("Agreed to meet sites on 4 Fullshift jobs");
    expect(cedar).toHaveTextContent("Ohio, Michigan +2");
    expect(cedar).not.toHaveTextContent("Agreed to meet");
    // Site audit, 2026-12-17: one line keeps the companies on Fullshift apart from those read from their own websites.
    expect(screen.getByRole("status")).toHaveTextContent(/^2 companies on Fullshift · \. \d+ not on Fullshift yet$/);
    expect(within(screen.getByRole("status")).getByRole("link", { name: /not on Fullshift yet$/ })).toHaveAttribute("href", "#cd-not-joined-title");
    // The page is named as the header's link names it.
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Robot companies");
    // Kind of job, then State, then the robot behind "More filters", closed.
    const filters = document.querySelector(".cd-filters")!;
    expect([...filters.querySelectorAll(".cd-filter-label, summary")].map(label => label.textContent))
      .toEqual(["Kind of job", "State", "More filters", "Robot"]);
    const more = filters.querySelector("details")!;
    expect(more.open).toBe(false);
    fireEvent.click(within(screen.getByRole("group", { name: "Kind of job" })).getByRole("button", { name: "Palletizing" }));
    await waitFor(() => expect(fetchMock).toHaveBeenLastCalledWith("/api/public/companies?kind=palletizing"));
    expect(within(screen.getByRole("group", { name: "Kind of job" })).getByRole("button", { name: "Palletizing" }))
      .toHaveAttribute("aria-pressed", "true");
    fireEvent.click(screen.getByText("More filters"));
    await waitFor(() => expect(more.open).toBe(true));
    fireEvent.click(within(screen.getByRole("group", { name: "Robot" })).getByRole("button", { name: "Humanoid" }));
    expect(more.querySelector("summary")).toHaveTextContent("More filters · 1, 1 filter on");
    await waitFor(() => expect(fetchMock).toHaveBeenLastCalledWith("/api/public/companies?kind=palletizing&robot=humanoid"));
    fireEvent.change(screen.getByRole("combobox", { name: "State" }), { target: { value: "TX" } });
    await waitFor(() => expect(fetchMock).toHaveBeenLastCalledWith("/api/public/companies?kind=palletizing&robot=humanoid&state=TX"));
  });

  it("with no company: one line and the Post a job button; and pages with Show more", async () => {
    // The filters live in the page's address: start from a clean one.
    window.history.replaceState(null, "", "/companies");
    vi.stubGlobal("fetch", vi.fn(async () => json({ companies: [], total: 0, nextPage: null })));
    const view = render(<Companies />);
    expect(await screen.findByText(COMPANIES_EMPTY)).toBeVisible();
    expect(screen.getByRole("link", { name: "Post a job" })).toHaveAttribute("href", "/post");
    const apply = screen.getByRole("link", { name: COMPANIES_APPLY_LINK });
    expect(apply).toHaveAttribute("href", "/jobs#partner-application");
    // Owner, 2026-12-16: the link says who it is for, on its own line, apart from the site's "Post a job".
    expect(apply.parentElement).toHaveTextContent(`${COMPANIES_APPLY_LEAD} ${COMPANIES_APPLY_LINK}`);
    expect(COMPANIES_APPLY_LEAD).toBe("Deploy robots?");
    expect(apply.parentElement?.tagName).toBe("P");
    expect(apply.parentElement).not.toContainElement(screen.getByRole("link", { name: "Post a job" }));
    // With none listed: no "0 companies" (2026-12-06 redesign). Owner, 2026-12-16: the filters stay, since they also
    // choose the companies not on Fullshift yet, listed below.
    expect(screen.getByRole("group", { name: "Kind of job" })).toBeInTheDocument();
    expect(screen.queryByText("0 companies")).toBeNull();
    view.unmount();
    const fetchMock = vi.fn(async (url: string) => url.includes("page=1") ? json({ companies: [card(3, "Later Co")], total: 2, nextPage: null })
      : json({ companies: [card(1, "First Co")], total: 2, nextPage: 1 }));
    vi.stubGlobal("fetch", fetchMock);
    render(<Companies />);
    fireEvent.click(await screen.findByRole("button", { name: "Show more" }));
    expect(await screen.findByRole("link", { name: /Later Co/ })).toBeVisible();
    expect(screen.queryByRole("button", { name: "Show more" })).toBeNull();
  });
});

describe("links to the list", () => {
  // The 2026-12-06 redesign keeps the home page's body to its necessary parts. Owner, 2026-12-16: the list is linked from
  // the header ("Companies") and always from the footer, since it is never empty now (it also shows the companies not on
  // Fullshift yet); a layout can still leave the footer link out (a site's private job page).
  it("one link in the footer and one in the header, none in the home page's body", () => {
    render(<Home />);
    expect(screen.queryByRole("link", { name: "Browse deployment companies" })).toBeNull();
    for (const signedIn of [true, false]) {
      expect(footerLinks(signedIn)).toContainEqual({ href: "/companies", label: "Robot companies" });
      expect(headerLinks(signedIn, "/sign-in", false).main[0]).toEqual({ href: "/companies", label: "Robot companies" });
    }
    expect(footerLinks(false, false).map(link => link.href)).not.toContain("/companies");
    // Find jobs keeps its own place; the list is not one of the account's own links.
    for (const signedIn of [true, false]) expect(primaryNavLinks(signedIn).map(nav => nav.href)).not.toContain("/companies");
  });
});
