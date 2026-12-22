/**
 * /companies, as the owner approved it on 2026-12-16: the "For your job" bar, the kind filter starting on the described
 * job's kind, a company's rate only for a described job of the filter's kind, and the companies not on Fullshift yet.
 * Every API is mocked; the job offers read (`/api/public/job-offers`) returns rows here as fixtures, though no statement
 * in force lets the server return any yet.
 */
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Companies from "@/pages/Companies";
import { DESCRIBED_JOB_KEY, type DescribedJob } from "@/lib/describedJob";
import type { JobOfferRow } from "@/lib/jobOffers";
import type { PilotOfferTerms } from "@/lib/pilotOffers";
import { COMPANIES_NOT_JOINED, notJoinedForKind } from "@/data/companiesNotJoined";
import { PILOT_OFFER_JOB_TYPES } from "@/lib/pilotOffers";
import { claimKeyOf } from "@/lib/claimListing";
import { ROBOT_KINDS_SHOWN, ROBOT_KIND_LABELS } from "@/lib/robotKinds";

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const slug = (n: number) => `c-${String(n).repeat(20)}`;
const card = (n: number, name: string) => ({ slug: slug(n), name, kinds: ["packing_kitting"], robots: ["arm"], states: "all_us" });
const row = (n: number, name: string, terms: Partial<PilotOfferTerms>, past = 0): JobOfferRow => ({
  slug: slug(n), name, robots: ["arm"], pastWorkOfKind: past,
  offer: { kinds: ["packing_kitting"], limits: { maxKg: null, maxSide: null, minHours: null, states: "all_us" },
    terms: { sitePays: { kind: "after_review" }, siteProvides: [], afterPilot: "undecided", ...terms } as PilotOfferTerms },
});
// A job stored with the kit's first example untouched (1 person, 40 hours a week, 25 an hour, 40 orders an hour). Since
// "BLS pay, empty pace" (owner, 2026-12-16) its untouched numbers read as packing's example: 17 an hour and no pace.
const JOB: DescribedJob = { kind: "packing_kitting", numbers: { people: 1, weekHours: 40, payAnHour: 25, perHour: 40 },
  touched: { people: false, weekHours: false, payAnHour: false, perHour: false }, atIso: "2026-12-16T10:00:00.000Z" };
/** The same job with the pay (25) and the pace (40) typed by the person: the kit's worked example for the cards' figures. */
const TYPED: DescribedJob = { ...JOB, touched: { people: false, weekHours: false, payAnHour: true, perHour: true } };
const ROWS = [
  row(1, "Company A", { sitePays: { kind: "by_robot" }, fleet: [{ kind: "arm", rates: { hour: 18 } }], itemsPerHour: 45 }, 2),
  row(2, "Company B", { sitePays: { kind: "per_item", low: 0.46, high: 0.46, setUp: 1500 } }),
  row(3, "Company C", { sitePays: { kind: "by_robot" }, fleet: [{ kind: "humanoid_wheeled", rates: { month: 2900 } }], itemsPerHour: 30 }),
  row(4, "Company D", {}),
];
const LISTED = { companies: [card(1, "Company A"), card(2, "Company B"), card(3, "Company C"), card(4, "Company D"), card(5, "Company E")],
  total: 5, nextPage: null };

function serve(list: unknown = LISTED, offers: JobOfferRow[] = ROWS) {
  const fetchMock = vi.fn(async (url: string) => url.startsWith("/api/public/job-offers") ? json({ companies: offers }) : json(list));
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}
const cardOf = (name: string) => screen.getAllByRole("link").find(link => link.textContent?.includes(name) && link.closest(".cd-grid"))!;

beforeEach(() => { window.history.replaceState(null, "", "/companies"); localStorage.clear(); });
afterEach(() => { vi.unstubAllGlobals(); localStorage.clear(); });

describe("the For your job bar", () => {
  it("with no job described: one quiet line and a link to describe it", async () => {
    serve();
    render(<Companies />);
    await screen.findByRole("list", { name: "Robot companies" });
    expect(screen.getByText(/Describe your job to see each company's rate and what it would save you\./)).toBeVisible();
    expect(screen.getByRole("link", { name: "Describe your job" })).toHaveAttribute("href", "/post");
    // In the same bar as a described job's numbers (the planner's review, 2026-12-16).
    expect(screen.getByRole("link", { name: "Describe your job" }).closest(".cd-job")).not.toBeNull();
    expect(screen.queryByRole("group", { name: "For your job" })).toBeNull();
  });

  it("with a job described: its numbers, Example numbers while untouched, Change and today's figure", async () => {
    localStorage.setItem(DESCRIBED_JOB_KEY, JSON.stringify(JOB));
    serve();
    render(<Companies />);
    const bar = await screen.findByRole("group", { name: "For your job" });
    // No pace typed: the pace is left out of the line.
    expect(bar).toHaveTextContent("1 person · 40 hours a week · $17 an hour");
    expect(bar).not.toHaveTextContent(/orders an hour|times an hour/);
    expect(bar).toHaveTextContent("Example numbers");
    expect(bar).toHaveTextContent("Today: $2,947 a month");
    expect(within(bar).getByRole("link", { name: "Change" })).toHaveAttribute("href", "/post");
    expect(screen.getByText("Companies don’t see the pay you enter here.")).toBeVisible();
  });

  it("keeps Example numbers while hours or pay is still the example's, as the post page does", async () => {
    localStorage.setItem(DESCRIBED_JOB_KEY, JSON.stringify({ ...JOB, touched: { ...JOB.touched, people: true, perHour: true },
      numbers: { ...JOB.numbers, people: 2, perHour: 200 } }));
    serve();
    render(<Companies />);
    const bar = await screen.findByRole("group", { name: "For your job" });
    expect(bar).toHaveTextContent("2 people");
    expect(bar).toHaveTextContent("Example numbers");
  });

  it("drops Example numbers once people, hours and pay are all the person's", async () => {
    localStorage.setItem(DESCRIBED_JOB_KEY, JSON.stringify({ ...JOB, touched: { people: true, weekHours: true, payAnHour: true, perHour: false },
      numbers: { ...JOB.numbers, people: 2, payAnHour: 17 } }));
    serve();
    render(<Companies />);
    const bar = await screen.findByRole("group", { name: "For your job" });
    expect(bar).toHaveTextContent("2 people");
    expect(bar).not.toHaveTextContent("Example numbers");
    expect(bar).toHaveTextContent("Today: $5,893 a month");
  });

  it("shows numbers the post page read from the job's words as the person's own (owner, 2026-12-16)", async () => {
    // As the post page stores them: people, hours and pace marked changed, the pay still the kind's example.
    localStorage.setItem(DESCRIBED_JOB_KEY, JSON.stringify({ ...JOB, numbers: { people: 2, weekHours: 80, payAnHour: 25, perHour: 200 },
      touched: { people: true, weekHours: true, payAnHour: false, perHour: true } }));
    serve();
    render(<Companies />);
    const bar = await screen.findByRole("group", { name: "For your job" });
    expect(bar).toHaveTextContent("2 people · 80 hours a week · $17 an hour · 200 orders an hour");
    // The pay is still the example's, so the tag stays.
    expect(bar).toHaveTextContent("Example numbers");
  });

  it("says the pace and the person's pay once typed", async () => {
    localStorage.setItem(DESCRIBED_JOB_KEY, JSON.stringify(TYPED));
    serve();
    render(<Companies />);
    const bar = await screen.findByRole("group", { name: "For your job" });
    expect(bar).toHaveTextContent("1 person · 40 hours a week · $25 an hour · 40 orders an hour");
    expect(bar).toHaveTextContent("Today: $4,333 a month");
  });
});

describe("rates on the cards", () => {
  it("start the kind filter on the described job's kind and show each listed company's own rate for it", async () => {
    localStorage.setItem(DESCRIBED_JOB_KEY, JSON.stringify(TYPED));
    const fetchMock = serve();
    render(<Companies />);
    expect(within(screen.getByRole("group", { name: "Kind of job" })).getByRole("button", { name: "Packing and kitting" }))
      .toHaveAttribute("aria-pressed", "true");
    await waitFor(() => expect(cardOf("Company A")).toHaveTextContent("Saves $1,213 a month for your job"));
    expect(fetchMock).toHaveBeenCalledWith("/api/public/companies?kind=packing_kitting");
    expect(fetchMock.mock.calls.filter(([url]) => String(url).startsWith("/api/public/job-offers"))).toEqual([["/api/public/job-offers?kind=packing_kitting"]]);
    // The pace on its own line, with the job's noun, so it never reads as a second rate.
    expect(within(cardOf("Company A")).getByText("$18 an hour")).toBeVisible();
    expect(within(cardOf("Company A")).getByText("Does up to 45 orders an hour")).toBeVisible();
    expect(cardOf("Company A")).toHaveTextContent("2 past deployments of this kind");
    // The customer's confirmation was dropped for now (owner, 2026-12-16): never said.
    expect(cardOf("Company A")).not.toHaveTextContent(/confirmed/);
    expect(cardOf("Company B")).toHaveTextContent("$0.46 per item · One-time set-up: $1,500");
    expect(cardOf("Company B")).toHaveTextContent("$3,189 a month if it can keep up");
    expect(cardOf("Company B")).not.toHaveTextContent("Saves");
    const costs = within(cardOf("Company C")).getByText("Costs $1,467 more a month for your job");
    expect(costs).toHaveClass("cd-rate-costs");
    expect(cardOf("Company D")).toHaveTextContent("No rate yet");
    expect(cardOf("Company D")).not.toHaveTextContent("Determined after reviewing the job");
    // A listed company with no offer of this kind shows no rate at all.
    expect(cardOf("Company E")).not.toHaveTextContent(/an hour|a month|No rate yet/);
    expect(screen.getByText("Rates are each company's own terms, not a quote. Fullshift does not check them.")).toBeVisible();
  });

  it("are gone once the filter is on another kind, and back on the job's kind", async () => {
    localStorage.setItem(DESCRIBED_JOB_KEY, JSON.stringify(TYPED));
    serve();
    render(<Companies />);
    await waitFor(() => expect(cardOf("Company A")).toHaveTextContent("Saves"));
    fireEvent.click(within(screen.getByRole("group", { name: "Kind of job" })).getByRole("button", { name: "Sorting" }));
    await waitFor(() => expect(cardOf("Company A")).not.toHaveTextContent("Saves"));
    expect(screen.queryByText(/Rates are each company's own terms/)).toBeNull();
    fireEvent.click(within(screen.getByRole("group", { name: "Kind of job" })).getByRole("button", { name: "Any" }));
    await waitFor(() => expect(cardOf("Company A")).not.toHaveTextContent("$18"));
  });

  it("never show without a described job, and the offers are never asked for", async () => {
    window.history.replaceState(null, "", "/companies?kind=packing_kitting");
    const fetchMock = serve();
    render(<Companies />);
    await screen.findByRole("list", { name: "Robot companies" });
    await Promise.resolve();
    expect(fetchMock.mock.calls.some(([url]) => String(url).startsWith("/api/public/job-offers"))).toBe(false);
    expect(cardOf("Company A")).not.toHaveTextContent(/\$|a month|No rate yet/);
  });
});

describe("Not on Fullshift yet", () => {
  it("lists every company from the checked list with Any, each with its links and the source line", async () => {
    serve();
    render(<Companies />);
    const section = screen.getByRole("region", { name: "Not on Fullshift yet" });
    expect(section).toHaveTextContent("say on their own websites that they do jobs like these");
    const rows = within(within(section).getByRole("list", { name: "Not on Fullshift yet" })).getAllByRole("listitem");
    expect(rows).toHaveLength(COMPANIES_NOT_JOINED.length);
    const first = COMPANIES_NOT_JOINED[0];
    const website = within(rows[0]).getByRole("link", { name: /Its website/ });
    expect(website).toHaveAttribute("href", first.website);
    expect(website).toHaveAttribute("target", "_blank");
    expect(website).toHaveAttribute("rel", "noopener noreferrer");
    // Each row's link carries its own listing's key (owner, 2026-12-16); the form looks it up in our list.
    // Each claim link also names its company for a screen reader (2026-12-17), as "Its website" does.
    rows.forEach((item, index) => expect(within(item).getByRole("link",
      { name: `Is this your company? Request access (${COMPANIES_NOT_JOINED[index].name})` }))
      .toHaveAttribute("href", `/jobs?claim=${claimKeyOf(COMPANIES_NOT_JOINED[index].name)}#partner-application`));
    expect(section).toHaveTextContent("From each company's own website, read 2026-12-06. No estimate is shown where a company publishes no rate.");
    expect(within(section).queryByRole("button", { name: /Ask to meet/ })).toBeNull();
    // No published rate and no monthly figure without a described job (owner, 2026-12-16): the terms in words only.
    expect(section).not.toHaveTextContent(/\$\d/);
    expect(section).toHaveTextContent("By the robot-hour, or by the pick.");
    expect(section).not.toHaveTextContent("for your job");
    await screen.findByRole("list", { name: "Robot companies" });
  });

  it("follows the kind filter and the robot filter, and says so in its intro", async () => {
    const fetchMock = serve();
    const serveCalls = () => fetchMock.mock.calls.map(([url]) => String(url));
    render(<Companies />);
    fireEvent.click(within(screen.getByRole("group", { name: "Kind of job" })).getByRole("button", { name: "Packing and kitting" }));
    const section = screen.getByRole("region", { name: "Not on Fullshift yet" });
    expect(section).toHaveTextContent("say on their own websites that they take this kind of job");
    const names = () => within(section).queryAllByRole("heading", { level: 3 }).map(heading => heading.textContent);
    expect(names()).toEqual(notJoinedForKind("packing_kitting").map(company => company.name));
    fireEvent.click(screen.getByText("More filters"));
    fireEvent.click(within(screen.getByRole("group", { name: "Robot" })).getByRole("button", { name: "Humanoid" }));
    expect(names()).toEqual(notJoinedForKind("packing_kitting")
      .filter(company => !company.robotKind || company.robotKind === "humanoid").map(company => company.name));
    await waitFor(() => expect(serveCalls()).toContain("/api/public/companies?kind=packing_kitting&robot=humanoid"));
  });

  it("shows a published rate only for a described job of a kind the company takes", async () => {
    const tutor = COMPANIES_NOT_JOINED.find(company => company.rate)!;
    const other = (["packing_kitting", "sorting", "pick_and_place", "palletizing", "laundry_folding", "food_portioning"] as const)
      .find(kind => !tutor.kinds.includes(kind as never))!;
    localStorage.setItem(DESCRIBED_JOB_KEY, JSON.stringify({ ...JOB, kind: other }));
    serve();
    const view = render(<Companies />);
    fireEvent.click(within(screen.getByRole("group", { name: "Kind of job" })).getByRole("button", { name: "Any" }));
    const section = () => screen.getByRole("region", { name: "Not on Fullshift yet" });
    await waitFor(() => expect(section()).toHaveTextContent(tutor.name));
    expect(section()).not.toHaveTextContent(/\$\d/);
    view.unmount();
    localStorage.setItem(DESCRIBED_JOB_KEY, JSON.stringify({ ...JOB, kind: tutor.kinds[0] }));
    render(<Companies />);
    fireEvent.click(within(screen.getByRole("group", { name: "Kind of job" })).getByRole("button", { name: "Any" }));
    expect(await screen.findByText("$14 to $18 an hour · at least 80 hours a month · $10,000 set-up once")).toBeVisible();
    expect(screen.getByText("About $2,427 to $3,120 a month for your job")).toBeVisible();
    await screen.findByRole("list", { name: "Robot companies" });
  });

  it("shows each company's own line for the kind the list is filtered to", async () => {
    const many = COMPANIES_NOT_JOINED.find(company => company.kinds.length > 1)!;
    const kind = many.kinds[1];
    window.history.replaceState(null, "", `/companies?kind=${kind}`);
    serve();
    render(<Companies />);
    const section = screen.getByRole("region", { name: "Not on Fullshift yet" });
    await waitFor(() => expect(section).toHaveTextContent(many.saysByKind[kind]!));
    if (many.saysByKind[kind] !== many.says) expect(section).not.toHaveTextContent(many.says);
    await screen.findByRole("list", { name: "Robot companies" });
  });

  it("still shows when no listed company matches, and the page never reads 0 companies", async () => {
    serve({ companies: [], total: 0, nextPage: null });
    render(<Companies />);
    expect(await screen.findByText("No approved company is listed for this yet")).toBeVisible();
    expect(screen.getByRole("link", { name: "Check my job" })).toHaveAttribute("href", "/post");
    expect(screen.queryByText(/\b0 companies/)).toBeNull();
    // One live line (2026-12-17): the empty sentence, then the companies not on Fullshift yet, linked to their section.
    expect(screen.getAllByRole("status")).toHaveLength(1);
    expect(screen.getByRole("status")).toHaveTextContent(
      `No approved company is listed for this yet · . ${COMPANIES_NOT_JOINED.length} not on Fullshift yet`);
    expect(screen.getByRole("region", { name: "Not on Fullshift yet" })).toBeVisible();
  });

  it("with a state picked and companies listed, says the state was not checked; the list stays as it is", async () => {
    window.history.replaceState(null, "", "/companies?kind=packing_kitting&state=TX");
    serve();
    render(<Companies />);
    const section = screen.getByRole("region", { name: "Not on Fullshift yet" });
    await waitFor(() => expect(section.querySelector(".cd-not-joined-intro")).toHaveTextContent(
      "These companies say on their own websites that they take this kind of job. They have not joined Fullshift, so you "
      + "cannot ask to meet them here. We have not checked whether they work in Texas."));
    expect(within(section).queryAllByRole("heading", { level: 3 }).map(heading => heading.textContent))
      .toEqual(notJoinedForKind("packing_kitting").map(company => company.name));
    await screen.findByRole("list", { name: "Robot companies" });
  });

  it("with no state picked, the intro is the two sentences alone", async () => {
    window.history.replaceState(null, "", "/companies?kind=packing_kitting");
    serve();
    render(<Companies />);
    await screen.findByRole("list", { name: "Robot companies" });
    const intro = screen.getByRole("region", { name: "Not on Fullshift yet" }).querySelector(".cd-not-joined-intro");
    expect(intro).toHaveTextContent(/^These companies say on their own websites that they take this kind of job\. They have not joined Fullshift, so you cannot ask to meet them here\.$/);
  });

  it("with a state picked and no company listed, no state sentence", async () => {
    const empty = PILOT_OFFER_JOB_TYPES.flatMap(kind => ROBOT_KINDS_SHOWN.map(robot => ({ kind, robot })))
      .find(({ kind, robot }) => notJoinedForKind(kind).every(company => company.robotKind && company.robotKind !== robot));
    expect(empty).toBeDefined();
    window.history.replaceState(null, "", `/companies?kind=${empty!.kind}&robot=${empty!.robot}&state=TX`);
    serve();
    render(<Companies />);
    const section = screen.getByRole("region", { name: "Not on Fullshift yet" });
    await waitFor(() => expect(section).toHaveTextContent("None of the companies we checked says it takes this kind of job."));
    expect(section).not.toHaveTextContent("We have not checked whether they work in");
    // No research shown, so no words about it (2026-12-17): the heading and the "none" line alone.
    expect(section.querySelector(".cd-not-joined-intro")).toBeNull();
    expect(section).not.toHaveTextContent("From each company's own website");
    expect(section).toHaveTextContent(/^Not on Fullshift yetNone of the companies we checked says it takes this kind of job\.$/);
    await screen.findByRole("list", { name: "Robot companies" });
    // The line under the filters leaves the second part out rather than say "0 not on Fullshift yet".
    expect(screen.getByRole("status")).toHaveTextContent(/^5 companies on Fullshift$/);
    // A robot set from the address opens "More filters" and says one filter is on (2026-12-17).
    const more = document.querySelector<HTMLDetailsElement>(".cd-more-filters")!;
    expect(more.open).toBe(true);
    expect(more.querySelector("summary")).toHaveTextContent("More filters · 1, 1 filter on");
    expect(within(screen.getByRole("group", { name: "Robot" })).getByRole("button", { pressed: true }))
      .toHaveTextContent(ROBOT_KIND_LABELS[empty!.robot]);
  });

  it("names DC as the District of Columbia, and follows the state picked on the page", async () => {
    window.history.replaceState(null, "", "/companies?state=DC");
    serve();
    render(<Companies />);
    const section = screen.getByRole("region", { name: "Not on Fullshift yet" });
    await waitFor(() => expect(section).toHaveTextContent("We have not checked whether they work in the District of Columbia."));
    fireEvent.change(screen.getByRole("combobox"), { target: { value: "MD" } });
    expect(section).toHaveTextContent("We have not checked whether they work in Maryland.");
    fireEvent.change(screen.getByRole("combobox"), { target: { value: "" } });
    expect(section).not.toHaveTextContent("We have not checked whether they work in");
    await screen.findByRole("list", { name: "Robot companies" });
  });

  it("Clear filters also clears the robot under More filters, and its summary says so", async () => {
    window.history.replaceState(null, "", "/companies?robot=humanoid");
    const fetchMock = serve({ companies: [], total: 0, nextPage: null });
    render(<Companies />);
    const summary = () => document.querySelector(".cd-more-filters summary")!;
    await waitFor(() => expect(summary()).toHaveTextContent("More filters · 1"));
    fireEvent.click(await screen.findByRole("button", { name: "Clear filters" }));
    await waitFor(() => expect(fetchMock.mock.calls.at(-1)?.[0]).toBe("/api/public/companies?"));
    expect(summary()).toHaveTextContent(/^More filters$/);
    expect(within(screen.getByRole("group", { name: "Robot" })).getByRole("button", { name: "Any" })).toHaveAttribute("aria-pressed", "true");
  });

  it("draws before the list's read answers", () => {
    vi.stubGlobal("fetch", vi.fn(() => new Promise(() => {})));
    render(<Companies />);
    expect(screen.getByRole("region", { name: "Not on Fullshift yet" })).toBeVisible();
  });
});

describe("the list under a changed filter", () => {
  const page = (name: string, n: number, nextPage: number | null) => ({ companies: [card(n, name)], total: 2, nextPage });
  const pick = (name: string) => fireEvent.click(within(screen.getByRole("group", { name: "Kind of job" })).getByRole("button", { name }));

  it("adds no late page of another filter", async () => {
    let late!: (response: Response) => void;
    vi.stubGlobal("fetch", vi.fn((url: string) => url.includes("page=2") ? new Promise<Response>(resolve => { late = resolve; })
      : Promise.resolve(json(url.includes("kind=palletizing") ? page("Palletizer Co", 2, null) : page("Company A", 1, 2)))));
    render(<Companies />);
    fireEvent.click(await screen.findByRole("button", { name: "Show more" }));
    pick("Palletizing");
    await screen.findByText("Palletizer Co");
    await act(async () => late(json(page("Company B", 3, null))));
    expect(screen.queryByText("Company B")).toBeNull();
  });

  it("shows no card of another filter when the filter's own read fails", async () => {
    vi.stubGlobal("fetch", vi.fn(async (url: string) => url.includes("kind=palletizing") ? json({}, 500) : json(page("Company A", 1, 2))));
    render(<Companies />);
    await screen.findByText("Company A");
    pick("Palletizing");
    expect(await screen.findByRole("alert")).toHaveTextContent("The list could not be loaded.");
    expect(screen.queryByText("Company A")).toBeNull();
    expect(screen.queryByRole("button", { name: "Show more" })).toBeNull();
  });
});
