import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PILOT_OFFER_STATEMENT_3_VERSION, PILOT_OFFER_STATEMENT_VERSIONS } from "@/lib/pilotOffers";

/**
 * The company's home (`/app`), rebuilt as the home of a deployment team (owner, 2026-12-01: "very bland - need more
 * visuals/icons, sections where needed/makes sense - needs to be a typical 'home page' for your deployment team"), drawn
 * as Bench's company screen (2026-12-11): its name with Find jobs, its links and its public page on the left, what waits
 * on its press, the new jobs that fit, its responses and meetings in two folds that open Find jobs filtered to them, its
 * offers and what it did lately, each with an empty state that says what to do next. Only the company's own data: Find
 * jobs' own cards and counts and its own offers. With no published offer, publishing it stays the one primary action
 * (C2-4, owner-approved 2026-11-30).
 */
const auth = vi.hoisted(() => ({ loading: false, currentUser: { uid: "u1", email: "team@example.test", emailVerified: true } }));
vi.mock("@/contexts/AuthContext", () => ({ useOptionalAuth: () => auth, useAuth: () => auth }));
vi.mock("@/lib/firebaseAuthHeaders", () => ({ withFirebaseAuthHeaders: async (user: unknown, headers: Record<string, string> = {}) =>
  user ? { ...headers, Authorization: "Bearer test-token" } : headers }));
const workspace = vi.hoisted(() => ({ role: "robot_team" }));
vi.mock("@/lib/workspace", async original => ({
  ...await original<typeof import("@/lib/workspace")>(),
  useWorkspace: () => ({ request: vi.fn(), refresh: vi.fn(),
    data: { role: workspace.role, profile: { name: "", organization: "Elm Robotics", email: "" }, tasks: [] } }),
}));
// The page's frame as the app draws it: the company's own header in place of the title row.
vi.mock("@/components/workspace/WorkspaceUI", async original => ({
  ...await original<typeof import("@/components/workspace/WorkspaceUI")>(),
  Frame: ({ children, action, heading }: { children: React.ReactNode; action?: React.ReactNode; heading?: React.ReactNode }) =>
    <main>{heading ?? <header>{action}</header>}{children}</main>,
}));
vi.mock("wouter", () => ({ Link: ({ href, children, ...rest }: { href: string; children: unknown } & Record<string, unknown>) =>
  <a href={href} {...rest}>{children as never}</a> }));

const { default: Overview } = await import("@/pages/workspace/Overview");
const { recentActivity, whenWords, companyPageChecklist, bookingNudgeShown } = await import("@/components/workspace/CompanyHome");
const { standingMatches } = await import("@/lib/companyHome");

const APPROVED = { status: "approved", signedIn: true, emailVerified: true, allowed: true, staff: false };
const ZERO = { waiting: 0, firstWaitingJobId: null, newFits: 0, introduced: 0, fitsUnanswered: 0, fits: 0 };
const SLUG = `c-${"a".repeat(20)}`;
type Card = Record<string, unknown>;
const card = (id: string, extra: Card = {}): Card => ({ id, stage: "ready", title: `Job ${id}`, headline: `Job ${id}`,
  taskFamily: "Palletizing", region: "Columbus, OH, United States", evaluationAvailable: false,
  publishedAtIso: "2026-11-29T10:00:00.000Z", thumbnailUrl: null, ...extra });
const line = (index: number, extra: Card = {}) => ({ index, published: true, lists: true, kinds: ["palletizing"], robotKinds: [],
  updatedAtIso: "2026-11-28T10:00:00.000Z", publishedAtIso: "2026-11-28T10:00:00.000Z", ...extra });
const OFFER_1 = { offerIndex: 1, kinds: ["palletizing"], limits: { maxKg: null, maxSide: null, minHours: null, states: "all_us" },
  terms: { weeks: 4, sitePays: { kind: "nothing" }, siteProvides: [], earliestStart: "within_month", afterPilot: "undecided" },
  published: true, revision: "r", statementVersion: PILOT_OFFER_STATEMENT_3_VERSION, updatedAtIso: "2026-11-28T10:00:00.000Z",
  robots: { kinds: [], models: [] }, robotKinds: [], pastWork: [], bookingUrl: null, publicSlug: SLUG };

function serve(tasks: Record<string, unknown>, offers: Record<string, unknown> | null) {
  fetchMock.mockImplementation(async (url: string) => {
    if (String(url).includes("/pilot-offer")) return offers === null ? { ok: false, status: 403, json: async () => ({ error: "no" }) }
      : { ok: true, status: 200, json: async () => offers };
    return { ok: true, status: 200, json: async () => tasks };
  });
}
const company = (extra: Record<string, unknown> = {}) => ({ offer: OFFER_1, offers: [line(1)],
  company: { name: "Elm Robotics", website: "https://elm-robotics.example.test" }, ...extra });
const fetchMock = vi.fn();
beforeEach(() => { fetchMock.mockReset(); vi.stubGlobal("fetch", fetchMock); workspace.role = "robot_team"; });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
// A heading may carry Bench's count after its words (2026-12-11: "New jobs that fit 4"), read with it.
const section = async (name: string) => (await screen.findByRole("heading", { level: 2,
  name: (accessible: string) => accessible === name || new RegExp(`^${name} \\d+$`).test(accessible) })).closest("section")!;
// The public page sits in the left column under its own smaller heading (Bench, 2026-12-11).
const pageSection = async () => (await screen.findByRole("heading", { name: "Public company page", level: 3 })).closest("section")!;
// Bench's folds (2026-12-11): a summary row that opens the rest.
const fold = (container: HTMLElement, id: string) => container.querySelector<HTMLElement>(`details#${id}`)!;

describe("the header", () => {
  it("shows the company's name, Find jobs as the primary press, and its public page once it is listed", async () => {
    serve({ items: [], access: APPROVED, offerPublished: true, home: ZERO }, company());
    const { container } = render(<Overview />);
    expect(await screen.findByRole("heading", { name: "Elm Robotics", level: 1 })).toBeVisible();
    // Bench (2026-12-11): the name alone in the title row; the mark and website are on the offer form and the public page.
    expect(container.querySelector(".ch-hero .company-mark")).toBeNull();
    const find = within(container.querySelector<HTMLElement>(".ch-hero")!).getByRole("link", { name: "Find jobs" });
    expect(find).toHaveAttribute("href", "/contact/robot-team");
    expect(find).toHaveClass("cw-btn");
    expect(find).not.toHaveClass("cw-btn-alt");
    expect(within(await pageSection()).getByRole("link", { name: /^See it/ })).toHaveAttribute("href", `/companies/${SLUG}`);
    expect(fetchMock).toHaveBeenCalledWith("/api/site-worlds/pilot-offer", expect.objectContaining({
      headers: expect.objectContaining({ Authorization: "Bearer test-token" }) }));
  });

  it("links to the public page a second offer lists, and to none while only an offer that lists nobody is published", async () => {
    const first = { ...OFFER_1, statementVersion: PILOT_OFFER_STATEMENT_VERSIONS[0] };
    const quiet = { ...line(1), lists: undefined };
    serve({ items: [], access: APPROVED, offerPublished: true, home: ZERO }, company({ offer: first, offers: [quiet, line(2)] }));
    render(<Overview />);
    expect(within(await pageSection()).getByRole("link", { name: /^See it/ })).toHaveAttribute("href", `/companies/${SLUG}`);
    cleanup();
    serve({ items: [], access: APPROVED, offerPublished: true, home: ZERO }, company({ offer: first, offers: [quiet, { ...line(2), published: false }] }));
    render(<Overview />);
    await screen.findByRole("heading", { name: "Elm Robotics", level: 1 });
    expect(await pageSection()).toHaveTextContent("Not listed yet.");
    expect(screen.queryByRole("link", { name: /^See it/ })).toBeNull();
  });

  it("names no public page for a company that is not listed, and falls back to its account's name", async () => {
    serve({ items: [], access: APPROVED, home: ZERO }, { offer: null, offers: [] });
    render(<Overview />);
    expect(await screen.findByRole("heading", { name: "Elm Robotics", level: 1 })).toBeVisible();
    expect(screen.queryByRole("link", { name: /^See it/ })).toBeNull();
  });
});

describe("the counts", () => {
  it("count the responses and the meetings in two folds, each opening Find jobs filtered to exactly those jobs", async () => {
    // Bench (2026-12-11): no row of count tiles; the two counts that had no section of their own are Bench's folds.
    serve({ items: [card("a", { standing: "new", offerFit: "fits" }), card("b", { tag: "applied" }), card("c", { tag: "asked_question" }),
      card("d", { tag: "sent" }), card("e", { tag: "not_a_fit" }), card("f", { standing: "introduced", tag: "introduced", headline: "Scrub floors" })],
    access: APPROVED, offerPublished: true, home: { ...ZERO, newFits: 1, introduced: 1, fits: 4 } }, company());
    const { container } = render(<Overview />);
    await section("New jobs that fit");
    expect(screen.queryByRole("list", { name: "Your jobs at a glance" })).toBeNull();
    // Applied, sent its offer, asked a question; a Not a fit is not a response that waits.
    const responded = fold(container, "ch-responded");
    expect(responded.querySelector("summary")).toHaveTextContent("Responses sent · 3");
    expect(within(responded).getByRole("link", { name: "Open them in Find jobs" })).toHaveAttribute("href", "/contact/robot-team?standing=responded");
    const met = fold(container, "ch-met");
    expect(met.querySelector("summary")).toHaveTextContent("Agreed to meet · 1");
    expect(within(met).getByRole("link", { name: "Scrub floors" })).toHaveAttribute("href", "/jobs/f");
    expect(within(met).getByRole("link", { name: "Open them in Find jobs" })).toHaveAttribute("href", "/contact/robot-team?standing=introduced");
  });

  it("say so in the fold when there is nothing to count", async () => {
    serve({ items: [], access: APPROVED, offerPublished: true, home: ZERO }, company());
    const { container } = render(<Overview />);
    await section("New jobs that fit");
    expect(fold(container, "ch-responded")).toHaveTextContent("Responses sent · 0No responses sent yet.");
    expect(fold(container, "ch-met")).toHaveTextContent("Agreed to meet · 0No meetings yet.");
  });

  it("filter Find jobs by the company's responses the way the count counts them", () => {
    expect(standingMatches({ tag: "applied" }, "responded")).toBe(true);
    expect(standingMatches({ tag: "sent" }, "responded")).toBe(true);
    expect(standingMatches({ tag: "asked_question" }, "responded")).toBe(true);
    for (const tag of ["not_a_fit", "asked_video", "introduced", "fits", "asked", undefined]) expect(standingMatches({ tag }, "responded")).toBe(false);
    expect(standingMatches({ standing: "waiting" }, "unanswered")).toBe(true);
  });
});

describe("waiting on you", () => {
  it("lists the jobs whose site asked for the offer, newest request first, each with Review request at the job's response", async () => {
    serve({ items: [card("old", { standing: "waiting", tag: "asked", tagAtIso: "2026-11-20T10:00:00.000Z", headline: "Stack cartons" }),
      card("new", { standing: "waiting", tag: "asked", tagAtIso: "2026-11-30T10:00:00.000Z", headline: "Scrub floors", region: "Phoenix, AZ, United States" }),
      card("other", { standing: "new" })], access: APPROVED, offerPublished: true, home: { ...ZERO, waiting: 2 } }, company());
    render(<Overview />);
    const waiting = await section("Waiting on you");
    expect(within(waiting).getByRole("heading", { level: 2 })).toHaveTextContent("Waiting on you 2");
    const rows = within(waiting).getAllByRole("listitem");
    expect(rows).toHaveLength(2);
    // Bench's decision row (2026-12-11): the title, the line under it, and the one press, to the job's response.
    expect(within(rows[0]).getByRole("heading", { level: 3 })).toHaveTextContent("Scrub floors");
    expect(rows[0]).toHaveTextContent("A site asked for your offer");
    expect(rows[0]).toHaveTextContent("Phoenix, AZ");
    expect(rows[0]).not.toHaveTextContent("United States");
    expect(within(rows[0]).getAllByRole("link")).toHaveLength(1);
    expect(within(rows[0]).getByRole("link", { name: "Review request on Scrub floors" })).toHaveAttribute("href", "/jobs/new#your-response");
    expect(within(rows[1]).getByRole("link", { name: "Review request on Stack cartons" })).toHaveAttribute("href", "/jobs/old#your-response");
    // The count leads to Find jobs filtered to them (Bench's quiet link under the rows, 2026-12-12).
    expect(within(waiting).getByRole("link", { name: "See all 2 requests waiting on you in Find jobs" }))
      .toHaveAttribute("href", "/contact/robot-team?standing=waiting");
  });

  it("says what shows there when nothing waits", async () => {
    serve({ items: [], access: APPROVED, offerPublished: true, home: ZERO }, company());
    render(<Overview />);
    // Owner, 2026-12-01: the empty state says where things stand, not how they get there.
    expect(await section("Waiting on you")).toHaveTextContent("Nothing waits on you.");
    expect(await section("Waiting on you")).not.toHaveTextContent(/shows here/);
  });
});

describe("new jobs that fit", () => {
  it("shows the three newest with their place and day, and a link with their count opens them in Find jobs", async () => {
    const items = ["2026-11-25", "2026-11-28", "2026-11-26", "2026-11-27"].map((day, at) =>
      card(`n${at}`, { standing: "new", offerFit: "fits", publishedAtIso: `${day}T10:00:00.000Z`, headline: `New job ${at}` }));
    serve({ items, access: APPROVED, offerPublished: true, home: { ...ZERO, newFits: 4, fits: 4 } }, company());
    render(<Overview />);
    const fresh = await section("New jobs that fit");
    const cards = within(fresh).getAllByRole("listitem");
    expect(cards.map(item => within(item).getByRole("heading", { level: 3 }).textContent)).toEqual(["New job 1", "New job 3", "New job 2"]);
    // Bench's decision row (2026-12-11): the title and its line, and Review job; the job's picture is on Find jobs.
    expect(within(cards[0]).getByRole("link", { name: "Review job on New job 1" })).toHaveAttribute("href", "/jobs/n1");
    expect(within(fresh).getByRole("heading", { level: 2 })).toHaveTextContent("New jobs that fit 4");
    expect(cards[0]).toHaveTextContent("Columbus, OH");
    expect(cards[0]).toHaveTextContent(/Posted (Nov 28|\d+ days ago|yesterday|today)/);
    // The home's count leads to Find jobs filtered to new, unanswered jobs (Bench's quiet link under the rows, 2026-12-12).
    const all = within(fresh).getByRole("link", { name: "See all 4 new jobs that fit in Find jobs" });
    expect(all).toHaveAttribute("href", "/contact/robot-team?standing=new");
    expect(all).toHaveTextContent(/^See all 4 new jobs that fit in Find jobs$/);
    expect(all.querySelector(".sr-only")).toHaveTextContent("new jobs that fit");
    cleanup();
    // One new job still gets the link, with its count.
    serve({ items: items.slice(0, 1), access: APPROVED, offerPublished: true, home: { ...ZERO, newFits: 1, fits: 1 } }, company());
    render(<Overview />);
    expect(within(await section("New jobs that fit")).getByRole("link", { name: "See 1 new job that fits in Find jobs" }))
      .toHaveAttribute("href", "/contact/robot-team?standing=new");
  });

  it("says what to do when nothing new fits, and asks for an offer when there is none", async () => {
    serve({ items: [], access: APPROVED, offerPublished: true, home: ZERO }, company());
    render(<Overview />);
    const empty = await section("New jobs that fit");
    expect(empty).toHaveTextContent("No live job fits your deployment offer yet.");
    expect(within(empty).getByRole("link", { name: "Find jobs" })).toHaveAttribute("href", "/contact/robot-team");
    cleanup();
    serve({ items: [], access: APPROVED, offerPublished: true, home: { ...ZERO, introduced: 2, fits: 2 } }, company());
    render(<Overview />);
    expect(await section("New jobs that fit")).toHaveTextContent("No new job fits your deployment offer.");
    cleanup();
    // Neither an offer nor job preferences (the "first yes" design, 2026-12-14): the line points to job preferences.
    serve({ items: [], access: APPROVED, home: ZERO }, { offer: null, offers: [] });
    render(<Overview />);
    const none = await section("New jobs that fit");
    expect(none).toHaveTextContent("Tell us which jobs you want, and the new ones that match show here.");
    expect(within(none).getByRole("link", { name: "Set job preferences" })).toHaveAttribute("href", "/settings#job-preferences");
  });

  // The "first yes" design, section 4 (2026-12-14): with no published offer, the list works from the company's job
  // preferences (the server marks the jobs that match as new, `preferenceStanding`); with both, a job fits either.
  it("lists the new jobs that match the company's job preferences when it has no published offer", async () => {
    const items = [card("p1", { standing: "new", headline: "Matching job" }), card("p2", { headline: "Other job" })];
    serve({ items, access: APPROVED, jobPreferencesSaved: true, home: { ...ZERO, newFits: 1 } }, { offer: null, offers: [] });
    render(<Overview />);
    const fresh = await section("New jobs that fit");
    expect(within(fresh).getAllByRole("listitem").map(item => within(item).getByRole("heading", { level: 3 }).textContent)).toEqual(["Matching job"]);
    expect(within(fresh).getByRole("heading", { level: 2 })).toHaveTextContent("New jobs that fit 1");
    expect(within(fresh).getByRole("link", { name: "See 1 new job that fits in Find jobs" })).toHaveAttribute("href", "/contact/robot-team?standing=new");
    expect(within(fresh).queryByRole("link", { name: "Set job preferences" })).toBeNull();
    cleanup();
    serve({ items: [], access: APPROVED, jobPreferencesSaved: true, home: ZERO }, { offer: null, offers: [] });
    render(<Overview />);
    expect(await section("New jobs that fit")).toHaveTextContent("No new job matches your job preferences yet.");
  });
});

describe("your offers", () => {
  it("shows each offer with its kind's icon, its robots by name, where it stands and Edit, and Add another offer under three", async () => {
    serve({ items: [], access: APPROVED, offerPublished: true, home: ZERO }, company({ offers: [
      line(1, { robotKinds: ["arm", "humanoid_wheeled"] }), line(2, { kinds: ["cleaning"], published: false, robotKinds: [] })] }));
    render(<Overview />);
    const offers = await section("Your deployment offers");
    const [first, second] = within(offers).getAllByRole("listitem");
    // Bench (2026-12-11): each offer a row named by its kind of job, with Bench's icon for it; its robots in words.
    expect(within(first).getByRole("heading", { level: 3 })).toHaveTextContent("Palletizing");
    expect(first.querySelector("svg.bench-task")).toHaveClass("bench-task-stack-cases");
    expect(first).toHaveTextContent("Fixed robot arm, Humanoid on wheels · Published");
    expect(within(first).getByRole("link", { name: "Edit offer 1" })).toHaveAttribute("href", "/settings/deployment-offer");
    expect(within(second).getByRole("heading", { level: 3 })).toHaveTextContent("Cleaning");
    expect(second.querySelector("svg.bench-task")).toHaveClass("bench-task-move-totes");
    expect(second).toHaveTextContent("No robots said yet · Paused");
    expect(within(second).getByRole("link", { name: "Edit offer 2" })).toHaveAttribute("href", "/settings/deployment-offer?offer=2");
    expect(within(offers).getByRole("link", { name: "Add another offer" })).toHaveAttribute("href", "/settings/deployment-offer?offer=3");
    expect(offers).toHaveTextContent("One per kind of job, up to three.");
  });

  it("offers no fourth, and with none says so with the way to publish one", async () => {
    serve({ items: [], access: APPROVED, offerPublished: true, home: ZERO }, company({ offers: [line(1), line(2), line(3)] }));
    render(<Overview />);
    const offers = await section("Your deployment offers");
    expect(within(offers).queryByRole("link", { name: "Add another offer" })).toBeNull();
    cleanup();
    serve({ items: [], access: APPROVED, offerPublished: true, home: ZERO }, { offer: null, offers: [] });
    render(<Overview />);
    const none = await section("Your deployment offers");
    expect(none).toHaveTextContent("You have no deployment offer yet.");
    expect(within(none).getByRole("link", { name: "Publish your offer" })).toHaveAttribute("href", "/settings/deployment-offer");
  });
});

describe("recent activity", () => {
  it("lists the company's own steps, newest first: its answers, the sites it agreed to meet and its offers", async () => {
    serve({ items: [card("a", { tag: "applied", tagAtIso: "2026-11-29T09:00:00.000Z", headline: "Stack cartons" }),
      card("b", { tag: "introduced", tagAtIso: "2026-11-30T09:00:00.000Z", headline: "Scrub floors" }),
      card("c", { tag: "fits" }), card("d", { tag: "asked_question" })], access: APPROVED, offerPublished: true, home: ZERO },
    company({ offers: [line(1, { publishedAtIso: "2026-11-27T09:00:00.000Z", updatedAtIso: "2026-11-28T09:00:00.000Z" })] }));
    const { container } = render(<Overview />);
    // Bench (2026-12-11): a fold at the foot of the page.
    await section("Your deployment offers");
    const activity = fold(container, "ch-activity");
    expect(activity.querySelector("summary")).toHaveTextContent("Recent activity");
    const entries = within(activity).getAllByRole("listitem");
    expect(entries.map(entry => entry.querySelector(".ch-timeline-text")!.firstChild!.textContent)).toEqual([
      "You agreed to meet the site", "You applied", "You edited offer 1", "You published offer 1"]);
    expect(within(entries[0]).getByRole("link", { name: "Scrub floors" })).toHaveAttribute("href", "/jobs/b");
    expect(within(entries[2]).getByRole("link", { name: "Offer 1 · Palletizing" })).toHaveAttribute("href", "/settings/deployment-offer");
    expect(entries[0].querySelector("time")).toHaveAttribute("dateTime", "2026-11-30T09:00:00.000Z");
  });

  it("says what will show there before anything has happened", async () => {
    serve({ items: [], access: APPROVED, home: ZERO }, { offer: null, offers: [] });
    const { container } = render(<Overview />);
    await section("Your deployment offers");
    expect(fold(container, "ch-activity")).toHaveTextContent("Nothing yet.");
    expect(fold(container, "ch-activity")).not.toHaveTextContent(/show here/);
  });

  it("reads a paused offer and one saved but never published in plain words, and says when", () => {
    const entries = recentActivity([], [line(1, { published: false, publishedAtIso: "2026-11-20T00:00:00.000Z", updatedAtIso: "2026-11-21T00:00:00.000Z" }) as never,
      line(2, { published: false, publishedAtIso: undefined, updatedAtIso: "2026-11-22T00:00:00.000Z" }) as never]);
    expect(entries.map(entry => entry.text)).toEqual(["You saved offer 2", "You paused offer 1", "You published offer 1"]);
    const now = new Date("2026-12-01T12:00:00.000Z");
    expect(whenWords("2026-12-01T08:00:00.000Z", now)).toBe("today");
    expect(whenWords("2026-11-30T23:00:00.000Z", now)).toBe("yesterday");
    expect(whenWords("2026-11-28T10:00:00.000Z", now)).toBe("3 days ago");
    expect(whenWords("2026-11-12T10:00:00.000Z", now)).toBe("Nov 12");
    expect(whenWords("2025-11-12T10:00:00.000Z", now)).toBe("Nov 12, 2025");
    expect(whenWords("not a date", now)).toBeNull();
  });
});

describe("the public company page", () => {
  it("checks what a visitor sees and links each missing part into the offer form", async () => {
    serve({ items: [], access: APPROVED, offerPublished: true, home: ZERO }, company());
    render(<Overview />);
    const page = await pageSection();
    expect(page).toHaveTextContent("Listed · ");
    // Owner, 2026-12-01: who sees it, not a list of what the checklist below already names.
    // Owner, 2026-12-16: the terms also reach anyone who describes a job the company takes, under the current statement.
    expect(page).toHaveTextContent("Anyone can see it. Your terms are not on it. Sites whose job fits see them, and once you publish under the current statement, so does anyone who describes a job you take.");
    expect(within(page).getByRole("link", { name: /^See it/ })).toHaveAttribute("href", `/companies/${SLUG}`);
    expect(within(page).getByRole("link", { name: "Add robots" })).toHaveAttribute("href", "/settings/deployment-offer#offer-robots");
    // Past deployments have their own page (owner, 2026-12-16).
    expect(within(page).getByRole("link", { name: "Add past deployments" })).toHaveAttribute("href", "/settings/past-deployments");
    // The callout carries the booking press while it shows, so the row keeps its line and drops the link.
    expect(within(page).queryByRole("link", { name: "Add a booking link" })).toBeNull();
    expect(page).toHaveTextContent("Booking link: missing");
    expect(page).toHaveTextContent("Your calendar page. Sites get it once you both agree to meet.");
    expect(page).toHaveTextContent("Website icon: missing");
  });

  it("shows the booking link press once, in the callout, never in the checklist row as well", async () => {
    serve({ items: [], access: APPROVED, offerPublished: true, home: ZERO }, company());
    render(<Overview />);
    await pageSection();
    expect(screen.getAllByRole("link", { name: "Add a booking link" })).toHaveLength(1);
  });

  it("nudges to the company's statements while any of the five is not stated, and not once all are", async () => {
    serve({ items: [], access: APPROVED, offerPublished: true, home: ZERO }, company({ standsBehind: { riskAssessment: "own_staff" } }));
    render(<Overview />);
    const nudge = (await screen.findByText("Sites see 'Not stated' for insurance, safety, repairs and cameras until you fill them in.")).closest("section")!;
    expect(within(nudge).getByRole("link")).toHaveAttribute("href", "/settings/deployment-offer#company-statements");
    cleanup();
    serve({ items: [], access: APPROVED, offerPublished: true, home: ZERO }, company({ standsBehind: { insurance: { validTo: "2099-01" },
      riskAssessment: "own_staff", ifItStops: { answer: "within_2_hours" }, remoteOperation: "none", footage: "not_kept" } }));
    render(<Overview />);
    await pageSection();
    expect(screen.queryByText(/Sites see 'Not stated'/)).toBeNull();
    cleanup();
    // A read that did not say: no nudge.
    serve({ items: [], access: APPROVED, offerPublished: true, home: ZERO }, null);
    render(<Overview />);
    await pageSection();
    expect(screen.queryByText(/Sites see 'Not stated'/)).toBeNull();
  });

  it("keeps the row's press while the callout is not shown (no published offer)", () => {
    const base = { state: "ready" as const, company: null, markSrc: null, hasMark: false };
    const unpublished = { ...base, offer: OFFER_1 as any, lines: [{ ...line(1), published: false }] as any };
    expect(bookingNudgeShown(unpublished)).toBe(false);
    expect(companyPageChecklist(unpublished).find(item => item.key === "booking")).toMatchObject({ href: "/settings/deployment-offer#booking-link", press: "Add a booking link" });
    const published = { ...unpublished, lines: [line(1)] as any };
    expect(bookingNudgeShown(published)).toBe(true);
    const row = companyPageChecklist(published).find(item => item.key === "booking")!;
    expect(row.line).toBe("Your calendar page. Sites get it once you both agree to meet.");
    expect(row.href).toBeUndefined(); expect(row.press).toBeUndefined();
  });

  it("ticks what is there: the icon, the robots of every offer, past work and the booking link", async () => {
    serve({ items: [], access: APPROVED, offerPublished: true, home: ZERO }, company({ mark: { digest: "a".repeat(64) },
      offers: [line(1, { robotKinds: ["arm"] }), line(2, { kinds: ["cleaning"], robotKinds: ["cleaning"] })],
      offer: { ...OFFER_1, bookingUrl: "https://elm-robotics.example.test/book",
        pastWork: [{ kind: "palletizing", robot: "arm", year: 2025, line: "Palletized cartons.", url: null }] } }));
    render(<Overview />);
    const page = await pageSection();
    for (const done of ["Website icon: done", "Robots: done", "Past deployments: done", "Booking link: done"]) expect(page).toHaveTextContent(done);
    expect(page).toHaveTextContent("Fixed robot arm, Cleaning robot");
    expect(page).toHaveTextContent("1 added.");
    expect(within(page).queryByRole("link", { name: /^Add/ })).toBeNull();
  });

  it("says the page is not listed until an offer is published", async () => {
    serve({ items: [], access: APPROVED, home: ZERO }, { offer: null, offers: [] });
    render(<Overview />);
    expect(await pageSection()).toHaveTextContent("Not listed yet. Publish an offer and anyone can see your company page.");
  });
});

describe("the booking link nudge", () => {
  const NUDGE = "Add a booking link so a site you meet can book a call in one click.";
  it("shows one line with a published offer and no booking link, linking to the field", async () => {
    serve({ items: [], access: APPROVED, offerPublished: true, home: ZERO }, company());
    const { container } = render(<Overview />);
    await screen.findByRole("heading", { name: "Elm Robotics", level: 1 });
    const nudge = container.querySelector<HTMLElement>(".ch-booking-nudge")!;
    expect(nudge).toHaveTextContent(NUDGE);
    expect(within(nudge).getByRole("link", { name: "Add a booking link" })).toHaveAttribute("href", "/settings/deployment-offer#booking-link");
  });

  it("is not shown once the offer has a booking link", async () => {
    serve({ items: [], access: APPROVED, offerPublished: true, home: ZERO }, company({
      offer: { ...OFFER_1, bookingUrl: "https://elm-robotics.example.test/book" } }));
    const { container } = render(<Overview />);
    await screen.findByRole("heading", { name: "Elm Robotics", level: 1 });
    expect(container.querySelector(".ch-booking-nudge")).toBeNull();
  });

  it("is not shown with no published offer, where Publish your offer is the one ask", async () => {
    serve({ items: [], access: APPROVED, home: ZERO }, { offer: null, offers: [] });
    const { container } = render(<Overview />);
    await screen.findByRole("heading", { name: "Elm Robotics", level: 1 });
    expect(container.querySelector(".ch-booking-nudge")).toBeNull();
  });
});

describe("with no published offer", () => {
  it("makes Publish your offer the one primary press, its reason under it, and Find jobs a plain press", async () => {
    serve({ items: [card("a")], access: APPROVED, home: ZERO }, { offer: null, offers: [] });
    const { container } = render(<Overview />);
    const publish = await screen.findByRole("link", { name: "Publish your offer" });
    // Its own optional action (2026-12-14), not the first thing a new company is told to do.
    expect(screen.getByRole("heading", { name: "Publish a deployment offer", level: 2 })).toBeInTheDocument();
    expect(screen.queryByText("Publish your first deployment offer")).toBeNull();
    expect(publish).toHaveAttribute("href", "/settings/deployment-offer");
    expect(publish).toHaveAttribute("aria-describedby", "publish-offer-why");
    expect(container.querySelector("#publish-offer-why")).toHaveTextContent("Once it is published, you see the jobs that fit it.");
    await screen.findByRole("heading", { name: "Elm Robotics", level: 1 });
    // Bench (2026-12-11): the one filled press is Publish; Find jobs in the title row is the outlined press.
    expect([...container.querySelectorAll(".cw-btn:not(.cw-btn-alt)")]).toEqual([publish]);
    expect(within(container.querySelector<HTMLElement>(".ch-hero")!).getByRole("link", { name: "Find jobs" })).toHaveClass("cw-btn-alt");
    // The offers section's empty state has no second press while the call-out shows.
    expect(within(await section("Your deployment offers")).queryByRole("link")).toBeNull();
  });
});

describe("who sees it", () => {
  it("tells a company that is not approved what shows here once it is, and nothing of any job", async () => {
    serve({ items: [], access: { ...APPROVED, status: "applied", allowed: false } }, null);
    render(<Overview />);
    expect(await screen.findByRole("heading", { name: "Not approved yet" })).toBeVisible();
    // Owner, 2026-12-01: where to look, and nothing of how approval works.
    const callout = screen.getByRole("heading", { name: "Not approved yet" }).parentElement!;
    expect(callout).toHaveTextContent("Find jobs says where your company stands.");
    expect(callout).not.toHaveTextContent(/Once Fullshift approves/);
    expect(screen.queryByRole("list", { name: "Your jobs at a glance" })).toBeNull();
    expect(screen.queryByText(/fits? your deployment offer|Publish your offer|Waiting on you/)).toBeNull();
  });

  // A read that failed is not a decision about the company.
  it.each([
    ["the job list answers 503", () => Promise.resolve({ ok: false, status: 503, json: async () => ({ error: "x" }) })],
    ["the connection is lost", () => Promise.reject(new TypeError("Failed to fetch"))],
  ])("says jobs could not be loaded, with a retry, when %s", async (_label, fail) => {
    let down = true;
    fetchMock.mockImplementation(async (url: string) => String(url).includes("/pilot-offer")
      ? { ok: true, status: 200, json: async () => company() }
      : down ? fail() : { ok: true, status: 200, json: async () => ({ items: [], access: APPROVED, offerPublished: true, home: ZERO }) });
    render(<Overview />);
    expect(await screen.findByRole("alert")).toHaveTextContent("Jobs could not be loaded.");
    expect(screen.queryByText("Not approved yet")).toBeNull();
    down = false;
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await section("Waiting on you")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("says the Terms need accepting, and links to Find jobs, when they wait for the company's press", async () => {
    fetchMock.mockImplementation(async () => ({ ok: false, status: 403,
      json: async () => ({ code: "terms_acceptance_required", error: "x" }) }));
    render(<Overview />);
    expect(await screen.findByRole("heading", { name: "Before you see jobs, read and agree to our Terms and Privacy Policy." })).toBeVisible();
    const callout = screen.getByRole("heading", { name: /^Before you see jobs/ }).parentElement!;
    expect(within(callout).getByRole("link", { name: "Find jobs" })).toHaveAttribute("href", "/contact/robot-team");
    expect(screen.queryByText("Not approved yet")).toBeNull();
  });

  it("does not say there is no offer when the offers could not be read", async () => {
    fetchMock.mockImplementation(async (url: string) => String(url).includes("/pilot-offer")
      ? { ok: false, status: 503, json: async () => ({ error: "x" }) }
      : { ok: true, status: 200, json: async () => ({ items: [], access: APPROVED, offerPublished: true, home: ZERO }) });
    render(<Overview />);
    const offers = await section("Your deployment offers");
    expect(offers).toHaveTextContent("Your deployment offers could not be loaded. Reload the page to try again.");
    expect(offers).not.toHaveTextContent("You have no deployment offer yet.");
    expect(within(offers).queryByRole("link")).toBeNull();
    expect(screen.queryByRole("heading", { name: "Public company page" })).toBeNull();
  });

  it("reads nothing of a company's for a site", async () => {
    workspace.role = "site_operator";
    serve({ items: [], access: APPROVED }, company());
    render(<Overview />);
    await new Promise(resolve => setTimeout(resolve, 20));
    expect(fetchMock).not.toHaveBeenCalledWith("/api/site-worlds/tasks", expect.anything());
    expect(fetchMock).not.toHaveBeenCalledWith("/api/site-worlds/pilot-offer", expect.anything());
    expect(screen.queryByRole("list", { name: "Your jobs at a glance" })).toBeNull();
  });
});
