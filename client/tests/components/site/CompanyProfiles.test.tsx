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
import { PILOT_OFFERS_NOT_CHECKED, ROBOT_RUN_MODES, robotRunLine, sanitizeSitePilotOffers, type SitePilotOffer,
  type SitePilotOffers } from "@/lib/pilotOffers";
import { footerLinks, primaryNavLinks } from "@/components/site/navigation";
import { COMPANIES_APPLY_LINK, COMPANIES_EMPTY } from "@/lib/companyProfiles";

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
    expect(dialog).toHaveTextContent("Approved by Blueprint");
    expect(dialog).toHaveTextContent("Work email on this website's domain");
    expect(within(dialog).getByRole("list", { name: "Jobs it takes" })).toHaveTextContent("PalletizingPick and placeUnloading+1");
    expect(dialog).toHaveTextContent("Texas and Oklahoma");
    expect(within(dialog).getByRole("list", { name: "Robots it uses" })).toHaveTextContent("Fixed robot armArm on a mobile base");
    expect(within(dialog).getByRole("group", { name: "North Robotics's terms" })).toHaveTextContent("$5,000 to $8,000");
    expect(dialog).toHaveTextContent("Company's figure, not a quote");
    expect(dialog).toHaveTextContent("The company's own claim. Blueprint has not checked it.");
    // On Blueprint: each line only at one or more.
    expect(dialog).toHaveTextContent("Agreed to meet sites on 3 jobs");
    expect(dialog).toHaveTextContent("1 deployment agreed");
    expect(dialog).not.toHaveTextContent(/\d+ site visits?/);
    // Stress test 2026-11-29 (H-27): the next step inside the dialog is a group, not a complementary landmark (axe
    // landmark-complementary-is-top-level); the public page keeps its aside.
    expect(within(dialog).queryByRole("complementary")).toBeNull();
    expect(within(dialog).getByRole("group", { name: "Next step" })).toBeInTheDocument();
    // Stress test 2026-11-29 (J-20; owner-approved words): the introductions are Blueprint's own records, not sites' marks.
    expect(dialog).toHaveTextContent("Agreed to meet: from Blueprint's records. Site visits and deployments: as sites marked them.");
    expect(dialog).not.toHaveTextContent("Counted by Blueprint from what sites marked.");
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
    expect(dialog).toHaveTextContent("Approved by Blueprint");
    expect(dialog).not.toHaveTextContent("Work email");
    expect(within(dialog).getByRole("group", { name: "North Robotics's terms" })).toBeVisible();
    for (const heading of ["What they do", "Their own work", "On Blueprint"]) expect(within(dialog).queryByRole("heading", { name: heading })).toBeNull();
    expect(within(dialog).getByRole("button", { name: "Ask to meet" })).toBeVisible();
  });

  // Stress test 2026-11-29, lane E: the page covers the section's own line, so a company's figure read there must say
  // itself that Blueprint does not check it (AGENTS.md: "not a quote, and Blueprint does not check or guarantee it").
  it("says under the company's terms that the offer is its own and Blueprint does not check it", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => json({ profile: PROFILE })));
    render(<PilotOffers token="tok" pilot={pilot([offer()])} />);
    act(() => { openCompanyProfile(REF); });
    const dialog = await screen.findByRole("dialog");
    await within(dialog).findByRole("heading", { name: "Their own work" });
    expect(dialog).toHaveTextContent("Company's figure, not a quote");
    // The one sentence the site's offer cards carry (AGENTS.md: not a quote; Blueprint does not check or guarantee it).
    expect(dialog).toHaveTextContent(PILOT_OFFERS_NOT_CHECKED);
    expect(PILOT_OFFERS_NOT_CHECKED).toBe("Each offer is the company's own, made before a site visit. Blueprint does not check or guarantee it.");
  });

  it("says how the robot does the job, when the company said, in one line under the words that the offer is its own", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => json({ profile: { ...PROFILE, robots: { kinds: ["cobot", "humanoid", "arm"], models: [] } } })));
    const line = "How the robot works: On its own, with a person helping remotely when it gets stuck.";
    const { container } = render(<PilotOffers token="tok" pilot={pilot([offer({ robotRun: "remote_help" })])} />);
    // On the card, with its terms; the section's note that each offer is the company's own sits under the list.
    const cardItem = within(screen.getByRole("list", { name: "Deployment offers" })).getAllByRole("listitem")[0];
    expect(cardItem).toHaveTextContent(line);
    const note = screen.getByText(PILOT_OFFERS_NOT_CHECKED);
    expect(cardItem.compareDocumentPosition(note) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(container.textContent!.match(/How the robot works/g)).toHaveLength(1);
    // On the company's page over the job: right under the not-checked words.
    act(() => { openCompanyProfile(REF); });
    const dialog = await screen.findByRole("dialog");
    await within(dialog).findByRole("heading", { name: "Their own work" });
    const notChecked = within(dialog).getByText(PILOT_OFFERS_NOT_CHECKED);
    expect(notChecked.nextElementSibling).toHaveTextContent(line);
    // Its robots in the shown order (an option for the owner, 2026-12-06), whatever order they came in.
    expect(within(dialog).getByRole("list", { name: "Robots it uses" })).toHaveTextContent("Fixed robot armHumanoidCollaborative arm (cobot)");
  });

  it("says nothing of how the robot works for an offer that has not said, or one whose answer is not one of the three", () => {
    vi.stubGlobal("fetch", vi.fn(async () => json({ profile: PROFILE })));
    const { container } = render(<PilotOffers token="tok" pilot={pilot([offer()])} />);
    expect(container).not.toHaveTextContent("How the robot works");
    const read = sanitizeSitePilotOffers({ ...pilot([offer({ robotRun: "on_its_own" }), { ...offer({ offerRef: `p-${"c".repeat(32)}` }),
      robotRun: "teleop" } as never, { ...offer({ offerRef: `p-${"d".repeat(32)}` }), robotRun: null } as never]) })!;
    expect(read.offers.map(row => row.robotRun)).toEqual(["on_its_own", undefined, undefined]);
    expect(read.offers.map(row => "robotRun" in row)).toEqual([true, false, false]);
    expect(Object.values(ROBOT_RUN_MODES).map(robotRunLine)).toEqual(["How the robot works: On its own.",
      "How the robot works: On its own, with a person helping remotely when it gets stuck.", "How the robot works: A person operates it remotely."]);
  });

  it("shows a robot-hour figure with its minimum and set-up on the card and in the drawer, under the note that it is the company's own", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => json({ profile: PROFILE })));
    const terms = { ...offer().offer.terms, sitePays: { kind: "per_robot_hour" as const, low: 14, high: 18, minMonthHours: 80, setUp: 10_000 } };
    const words = "Cost to you$14 to $18 per robot-hourMinimum 80 hours a monthOne-time set-up: $10,000Company's figure, not a quote";
    render(<PilotOffers token="tok" pilot={pilot([offer({ offer: { ...offer().offer, terms } })])} />);
    expect(screen.getByRole("group", { name: "North Robotics's terms" })).toHaveTextContent(words);
    expect(screen.getByText(PILOT_OFFERS_NOT_CHECKED)).toBeVisible();
    act(() => { openCompanyProfile(REF); });
    const dialog = await screen.findByRole("dialog");
    await within(dialog).findByRole("heading", { name: "Their own work" });
    expect(within(dialog).getByRole("group", { name: "North Robotics's terms" })).toHaveTextContent(words);
    expect(dialog).toHaveTextContent(PILOT_OFFERS_NOT_CHECKED);
  });

  it("reads a per-item figure in cents from the server's payload, and never shows an offer whose figure is malformed", () => {
    vi.stubGlobal("fetch", vi.fn(async () => json({ profile: PROFILE })));
    const terms = (sitePays: unknown) => ({ ...offer().offer, terms: { ...offer().offer.terms, sitePays } });
    const read = sanitizeSitePilotOffers(pilot([offer({ offer: terms({ kind: "per_item", low: 0.05, high: 0.12 }) as never }),
      offer({ offerRef: `p-${"c".repeat(32)}`, offer: terms({ kind: "per_item", low: 0.05, high: 0.12, minMonthHours: 80 }) as never })]))!;
    expect(read.offers).toHaveLength(1);
    render(<PilotOffers token="tok" pilot={read} />);
    expect(screen.getByRole("group", { name: "North Robotics's terms" })).toHaveTextContent("Cost to you$0.05 to $0.12 per item");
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
    expect(screen.getByRole("link", { name: "All deployment companies" })).toHaveAttribute("href", "/companies");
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
    const grid = await screen.findByRole("list", { name: "Deployment companies" });
    const [north, cedar] = within(grid).getAllByRole("link");
    expect(north).toHaveAttribute("href", `/companies/c-${"1".repeat(20)}`);
    expect(north).toHaveTextContent("PalletizingPick and placeUnloading+2");
    expect(north).toHaveTextContent("Every US state");
    expect(north).toHaveTextContent("Agreed to meet sites on 4 Blueprint jobs");
    expect(cedar).toHaveTextContent("Ohio, Michigan +2");
    expect(cedar).not.toHaveTextContent("Agreed to meet");
    expect(screen.getByRole("status")).toHaveTextContent("2 companies");
    fireEvent.click(within(screen.getByRole("group", { name: "Kind of job" })).getByRole("button", { name: "Palletizing" }));
    await waitFor(() => expect(fetchMock).toHaveBeenLastCalledWith("/api/public/companies?kind=palletizing"));
    expect(within(screen.getByRole("group", { name: "Kind of job" })).getByRole("button", { name: "Palletizing" }))
      .toHaveAttribute("aria-pressed", "true");
    fireEvent.click(within(screen.getByRole("group", { name: "Robot" })).getByRole("button", { name: "Humanoid" }));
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
    expect(screen.getByRole("link", { name: COMPANIES_APPLY_LINK })).toHaveAttribute("href", "/jobs#partner-application");
    // With none listed: no filters and no "0 companies" (2026-12-06 redesign).
    expect(screen.queryByRole("group", { name: "Kind of job" })).toBeNull();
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
  // The 2026-12-06 redesign keeps the home page to its necessary parts: the list is linked from the footer only.
  it("one link in the footer, none in the header or the home page's body", () => {
    render(<Home />);
    expect(screen.queryByRole("link", { name: "Browse deployment companies" })).toBeNull();
    expect(footerLinks).toContainEqual({ href: "/companies", label: "Deployment companies" });
    for (const signedIn of [true, false]) expect(primaryNavLinks(signedIn).map(nav => nav.href)).not.toContain("/companies");
  });
});
