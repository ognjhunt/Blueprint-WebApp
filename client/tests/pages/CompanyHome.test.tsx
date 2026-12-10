import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PILOT_OFFER_STATEMENT_3_VERSION } from "@/lib/pilotOffers";

/**
 * The company's home (`/app`), rebuilt as the home of a deployment team (owner, 2026-12-01: "very bland - need more
 * visuals/icons, sections where needed/makes sense - needs to be a typical 'home page' for your deployment team"): its
 * mark and name with Find jobs and its public page, four counts that each open Find jobs filtered to them, what waits on
 * its press, the new jobs that fit, its offers, what it did lately and what its public page shows, each section with an
 * empty state that says what to do next. Only the company's own data: Find jobs' own cards and counts and its own offers.
 * With no published offer, publishing it stays the one primary action (C2-4, owner-approved 2026-11-30).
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
const line = (index: number, extra: Card = {}) => ({ index, published: true, kinds: ["palletizing"], robotKinds: [],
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
const section = async (name: string) => (await screen.findByRole("heading", { name, level: 2 })).closest("section")!;

describe("the header", () => {
  it("shows the company's mark and name, Find jobs as the primary press, and its public page once it is listed", async () => {
    serve({ items: [], access: APPROVED, offerPublished: true, home: ZERO }, company());
    const { container } = render(<Overview />);
    expect(await screen.findByRole("heading", { name: "Elm Robotics", level: 1 })).toBeVisible();
    expect(container.querySelector(".ch-hero .company-mark")).toHaveAttribute("data-initials", "ER");
    expect(screen.getByText("elm-robotics.example.test")).toBeVisible();
    const find = within(container.querySelector<HTMLElement>(".ch-hero")!).getByRole("link", { name: "Find jobs" });
    expect(find).toHaveAttribute("href", "/contact/robot-team");
    expect(find).toHaveClass("ws-primary");
    expect(screen.getAllByRole("link", { name: /^Your company page/ })[0]).toHaveAttribute("href", `/companies/${SLUG}`);
    expect(fetchMock).toHaveBeenCalledWith("/api/site-worlds/pilot-offer", expect.objectContaining({
      headers: expect.objectContaining({ Authorization: "Bearer test-token" }) }));
  });

  it("names no public page for a company that is not listed, and falls back to its account's name", async () => {
    serve({ items: [], access: APPROVED, home: ZERO }, { offer: null, offers: [] });
    render(<Overview />);
    expect(await screen.findByRole("heading", { name: "Elm Robotics", level: 1 })).toBeVisible();
    expect(screen.queryByRole("link", { name: /^Your company page/ })).toBeNull();
  });
});

describe("the four counts", () => {
  it("say each count with its icon and open Find jobs filtered to exactly those jobs", async () => {
    serve({ items: [card("a", { standing: "new", offerFit: "fits" }), card("b", { tag: "applied" }), card("c", { tag: "asked_question" }),
      card("d", { tag: "sent" }), card("e", { tag: "not_a_fit" })], access: APPROVED, offerPublished: true,
    home: { ...ZERO, waiting: 1, firstWaitingJobId: "w", newFits: 3, introduced: 2, fits: 4 } }, company());
    render(<Overview />);
    const stats = await screen.findByRole("list", { name: "Your jobs at a glance" });
    const links = within(stats).getAllByRole("link");
    expect(links.map(link => [link.getAttribute("aria-label"), link.getAttribute("href")])).toEqual([
      ["New jobs that fit your offers: 3", "/contact/robot-team?standing=new"],
      ["Waiting on you: 1", "/contact/robot-team?standing=waiting"],
      // Applied, sent its offer, asked a question; a Not a fit is not a response that waits.
      ["Responses you sent: 3", "/contact/robot-team?standing=responded"],
      ["Agreed to meet: 2", "/contact/robot-team?standing=introduced"],
    ]);
    for (const link of links) expect(link.querySelector(".ch-stat-icon svg")).not.toBeNull();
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
  it("lists the jobs whose site asked for the offer, newest request first, each with Confirm at the job's response", async () => {
    serve({ items: [card("old", { standing: "waiting", tag: "asked", tagAtIso: "2026-11-20T10:00:00.000Z", headline: "Stack cartons" }),
      card("new", { standing: "waiting", tag: "asked", tagAtIso: "2026-11-30T10:00:00.000Z", headline: "Scrub floors", region: "Phoenix, AZ, United States" }),
      card("other", { standing: "new" })], access: APPROVED, offerPublished: true, home: { ...ZERO, waiting: 2 } }, company());
    render(<Overview />);
    const waiting = await section("Waiting on you");
    const rows = within(waiting).getAllByRole("listitem");
    expect(rows).toHaveLength(2);
    expect(within(rows[0]).getByRole("link", { name: "Scrub floors" })).toHaveAttribute("href", "/jobs/new");
    expect(rows[0]).toHaveTextContent("A site asked for your offer");
    expect(rows[0]).toHaveTextContent("Phoenix, AZ");
    expect(rows[0]).not.toHaveTextContent("United States");
    expect(within(rows[0]).getByRole("link", { name: "Confirm on Scrub floors" })).toHaveAttribute("href", "/jobs/new#your-response");
    expect(within(rows[1]).getByRole("link", { name: "Confirm on Stack cartons" })).toHaveAttribute("href", "/jobs/old#your-response");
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
  it("shows the three newest with their picture, place and day, and See all opens the rest in Find jobs", async () => {
    const items = ["2026-11-25", "2026-11-28", "2026-11-26", "2026-11-27"].map((day, at) =>
      card(`n${at}`, { standing: "new", offerFit: "fits", publishedAtIso: `${day}T10:00:00.000Z`, headline: `New job ${at}` }));
    serve({ items, access: APPROVED, offerPublished: true, home: { ...ZERO, newFits: 4, fits: 4 } }, company());
    render(<Overview />);
    const fresh = await section("New jobs that fit");
    const cards = within(fresh).getAllByRole("listitem");
    expect(cards.map(item => within(item).getByRole("heading", { level: 3 }).textContent)).toEqual(["New job 1", "New job 3", "New job 2"]);
    expect(within(cards[0]).getByRole("link", { name: "New job 1" })).toHaveAttribute("href", "/jobs/n1");
    // Every card has a picture: here the labelled drawing of its kind of job, never a photo.
    expect(within(cards[0]).getByRole("img", { name: "Job illustration: palletizing" })).toBeInTheDocument();
    expect(cards[0]).toHaveTextContent("Job illustration · not a site photo");
    expect(cards[0]).toHaveTextContent("Columbus, OH");
    expect(cards[0]).toHaveTextContent(/Posted (Nov 28|\d+ days ago|yesterday|today)/);
    expect(within(fresh).getByRole("link", { name: /^See all/ })).toHaveAttribute("href", "/contact/robot-team?standing=new");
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
    serve({ items: [], access: APPROVED, home: ZERO }, { offer: null, offers: [] });
    render(<Overview />);
    expect(await section("New jobs that fit")).toHaveTextContent("Publish an offer and the jobs that fit it show here.");
  });
});

describe("your offers", () => {
  it("shows each offer with its kind's drawing, its robots by name, where it stands and Edit, and Add another offer under three", async () => {
    serve({ items: [], access: APPROVED, offerPublished: true, home: ZERO }, company({ offers: [
      line(1, { robotKinds: ["arm", "humanoid_wheeled"] }), line(2, { kinds: ["cleaning"], published: false, robotKinds: [] })] }));
    render(<Overview />);
    const offers = await section("Your offers");
    const [first, second, add] = within(offers).getAllByRole("listitem").filter(item => item.parentElement?.classList.contains("ch-offers"));
    expect(within(first).getByRole("heading", { name: "Offer 1" })).toBeVisible();
    expect(first.querySelector(".job-drawing")).toHaveAttribute("data-kind", "palletizing");
    expect(first).toHaveTextContent("Published");
    expect(within(first).getByRole("list", { name: "Robots this offer uses" })).toHaveTextContent("Fixed robot armHumanoid on wheels");
    expect(first.querySelectorAll(".ch-robot-icons svg[data-kind]")).toHaveLength(2);
    expect(within(first).getByRole("link", { name: "Edit offer 1" })).toHaveAttribute("href", "/settings/deployment-offer");
    expect(second.querySelector(".job-drawing")).toHaveAttribute("data-kind", "cleaning");
    expect(second).toHaveTextContent("Paused");
    expect(second).toHaveTextContent("No robots said yet");
    expect(within(second).getByRole("link", { name: "Edit offer 2" })).toHaveAttribute("href", "/settings/deployment-offer?offer=2");
    expect(within(add).getByRole("link", { name: "Add another offer" })).toHaveAttribute("href", "/settings/deployment-offer?offer=3");
  });

  it("offers no fourth, and with none says so with the way to publish one", async () => {
    serve({ items: [], access: APPROVED, offerPublished: true, home: ZERO }, company({ offers: [line(1), line(2), line(3)] }));
    render(<Overview />);
    const offers = await section("Your offers");
    expect(within(offers).queryByRole("link", { name: "Add another offer" })).toBeNull();
    cleanup();
    serve({ items: [], access: APPROVED, offerPublished: true, home: ZERO }, { offer: null, offers: [] });
    render(<Overview />);
    const none = await section("Your offers");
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
    render(<Overview />);
    const activity = await section("Recent activity");
    const entries = within(activity).getAllByRole("listitem");
    expect(entries.map(entry => entry.querySelector(".ch-timeline-text")!.firstChild!.textContent)).toEqual([
      "You agreed to meet the site", "You applied", "You edited offer 1", "You published offer 1"]);
    expect(within(entries[0]).getByRole("link", { name: "Scrub floors" })).toHaveAttribute("href", "/jobs/b");
    expect(within(entries[2]).getByRole("link", { name: "Offer 1 · Palletizing" })).toHaveAttribute("href", "/settings/deployment-offer");
    expect(entries[0].querySelector("time")).toHaveAttribute("dateTime", "2026-11-30T09:00:00.000Z");
  });

  it("says what will show there before anything has happened", async () => {
    serve({ items: [], access: APPROVED, home: ZERO }, { offer: null, offers: [] });
    render(<Overview />);
    expect(await section("Recent activity")).toHaveTextContent("Nothing yet.");
    expect(await section("Recent activity")).not.toHaveTextContent(/show here/);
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

describe("your company page", () => {
  it("checks what a visitor sees and links each missing part into the offer form", async () => {
    serve({ items: [], access: APPROVED, offerPublished: true, home: ZERO }, company());
    render(<Overview />);
    const page = await section("Your company page");
    // Owner, 2026-12-01: who sees it, not a list of what the checklist below already names.
    expect(page).toHaveTextContent("Anyone can see it. Your terms are shown only to sites whose job fits.");
    expect(within(page).getByRole("link", { name: /^See it/ })).toHaveAttribute("href", `/companies/${SLUG}`);
    expect(within(page).getByRole("link", { name: "Add robots" })).toHaveAttribute("href", "/settings/deployment-offer#offer-robots");
    expect(within(page).getByRole("link", { name: "Add past work" })).toHaveAttribute("href", "/settings/deployment-offer#past-work");
    // The callout carries the booking press while it shows, so the row keeps its line and drops the link.
    expect(within(page).queryByRole("link", { name: "Add a booking link" })).toBeNull();
    expect(page).toHaveTextContent("Booking link: missing");
    expect(page).toHaveTextContent("Your calendar page. Sites get it once you both agree to meet.");
    expect(page).toHaveTextContent("Website icon: missing");
  });

  it("shows the booking link press once, in the callout, never in the checklist row as well", async () => {
    serve({ items: [], access: APPROVED, offerPublished: true, home: ZERO }, company());
    render(<Overview />);
    await section("Your company page");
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
    await section("Your company page");
    expect(screen.queryByText(/Sites see 'Not stated'/)).toBeNull();
    cleanup();
    // A read that did not say: no nudge.
    serve({ items: [], access: APPROVED, offerPublished: true, home: ZERO }, null);
    render(<Overview />);
    await section("Your company page");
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
    const page = await section("Your company page");
    for (const done of ["Website icon: done", "Robots: done", "Past work: done", "Booking link: done"]) expect(page).toHaveTextContent(done);
    expect(page).toHaveTextContent("Fixed robot arm, Cleaning robot");
    expect(page).toHaveTextContent("1 job you have done.");
    expect(within(page).queryByRole("link", { name: /^Add/ })).toBeNull();
  });

  it("says the page is not listed until an offer is published", async () => {
    serve({ items: [], access: APPROVED, home: ZERO }, { offer: null, offers: [] });
    render(<Overview />);
    expect(await section("Your company page")).toHaveTextContent("Not listed yet. Publish an offer and anyone can see your company page.");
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
    expect(publish).toHaveAttribute("href", "/settings/deployment-offer");
    expect(publish).toHaveAttribute("aria-describedby", "publish-offer-why");
    expect(container.querySelector("#publish-offer-why")).toHaveTextContent("Once it is published, you see the jobs that fit it.");
    await screen.findByRole("heading", { name: "Elm Robotics", level: 1 });
    expect([...container.querySelectorAll(".ws-primary")]).toEqual([publish]);
    expect(within(container.querySelector<HTMLElement>(".ch-hero")!).getByRole("link", { name: "Find jobs" })).toHaveClass("ws-secondary");
    // The offers section's empty state has no second press while the call-out shows.
    expect(within(await section("Your offers")).queryByRole("link")).toBeNull();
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
    expect(callout).not.toHaveTextContent(/Once Blueprint approves/);
    expect(screen.queryByRole("list", { name: "Your jobs at a glance" })).toBeNull();
    expect(screen.queryByText(/fits? your deployment offer|Publish your offer|Waiting on you/)).toBeNull();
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
