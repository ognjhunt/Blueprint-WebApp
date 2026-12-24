import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { TaskBrowseCard } from "@/types/taskBrowse";

/** The company's job list marks which jobs fit its deployment offer, and what passed on each (owner, 2026-11-28). */
const auth = vi.hoisted(() => ({ currentUser: { uid: "u1", email: "team@example.test" } as null | { uid: string; email: string } }));
vi.mock("@/contexts/AuthContext", () => ({ useOptionalAuth: () => auth }));
vi.mock("@/lib/firebaseAuthHeaders", () => ({ withFirebaseAuthHeaders: async (_user: unknown, headers: Record<string, string> = {}) => headers }));
// The job-preferences card is downloaded for a signed-in account and brings the workspace's stylesheets, which would draw
// the filter chips' real checkboxes as the page does (covering the chip, transparent); it is tested on its own.
vi.mock("@/components/workspace/JobPreferences", () => ({ JobPreferencesAsk: () => null }));

const { TaskBrowse } = await import("@/components/site/TaskBrowse");

const card = (overrides: Partial<TaskBrowseCard> = {}): TaskBrowseCard => ({
  id: "job-1", title: "Carton palletizing opportunity", taskFamily: "Pallet handling", siteType: "", region: "", objects: "Cartons",
  cycleTarget: "", pilotTiming: "", pilotBudget: "", opportunity: "open", stage: "capture", evaluationAvailable: false,
  publishedAtIso: "2026-11-11T10:00:00.000Z", thumbnailUrl: null, ...overrides });
const access = { status: "approved", signedIn: true, emailVerified: true, allowed: true, staff: false };
const fetchMock = vi.fn();
beforeEach(() => { fetchMock.mockReset(); vi.stubGlobal("fetch", fetchMock); });

describe("the job list and the company's offer", () => {
  it("tags each card with an icon and filters to the jobs that fit", async () => {
    fetchMock.mockResolvedValueOnce({ ok: true, json: async () => ({ access, offerPublished: true, items: [
      card({ id: "a", headline: "Job A", offerFit: "fits" }),
      card({ id: "b", headline: "Job B", offerFit: "fits", offerState: "asked" }),
      card({ id: "c", headline: "Job C", offerState: "sent" }),
      card({ id: "d", headline: "Job D", offerFit: "fits", offerState: "introduced" }),
      card({ id: "e", headline: "Job E" }),
    ] }) });
    render(<TaskBrowse />);
    const row = async (name: string) => (await screen.findByRole("heading", { name })).closest("li")!;
    expect(within(await row("Job A")).getByText("Fits your offer")).toBeVisible();
    // Owner, 2026-12-16 (the approved mockup): a site that asked and waits on the company reads "Asked to meet you", with
    // "Agree to meet" opening the job page at its request, and the card comes first.
    expect(within(await row("Job B")).getByText("Asked to meet you")).toBeVisible();
    expect(within(await row("Job B")).getByRole("link", { name: "Agree to meet" })).toHaveAttribute("href", "/jobs/b#your-response");
    expect(within(await row("Job C")).getByText("You sent your offer")).toBeVisible();
    expect(within(await row("Job D")).getByText("Agreed to meet")).toBeVisible();
    expect(within(await row("Job E")).queryByText(/offer|Agreed to meet/)).toBeNull();
    for (const name of ["Job A", "Job B", "Job C", "Job D"]) {
      const icons = (await row(name)).querySelectorAll(".opportunity-label-offer svg");
      expect(icons).toHaveLength(1);
      expect(icons[0]).toHaveAttribute("aria-hidden", "true");
    }
    fireEvent.click(screen.getByRole("checkbox", { name: "Fits your offer" }));
    expect(screen.getAllByRole("listitem").map(item => within(item).getByRole("heading").textContent)).toEqual(["Job B", "Job A", "Job D"]);
    fireEvent.click(screen.getByRole("button", { name: "Clear filters" }));
    expect(screen.getAllByRole("listitem")).toHaveLength(5);
  });

  // C-13 (owner-approved, 2026-11-30): each card says what the company already did on it, in one tag, the latest.
  it("tags each card with what the company did on it, one tag a card, over a fit", async () => {
    fetchMock.mockResolvedValueOnce({ ok: true, json: async () => ({ access, offerPublished: true, items: [
      card({ id: "a", headline: "Job A", offerFit: "fits", tag: "applied" }),
      card({ id: "b", headline: "Job B", tag: "not_a_fit" }),
      card({ id: "c", headline: "Job C", tag: "asked_question" }),
      card({ id: "d", headline: "Job D", tag: "asked_video" }),
      card({ id: "e", headline: "Job E", offerFit: "fits", tag: "introduced" }),
      card({ id: "f", headline: "Job F", offerFit: "fits" }),
    ] }) });
    render(<TaskBrowse />);
    const row = async (name: string) => (await screen.findByRole("heading", { name })).closest("li")!;
    const tags = async (name: string) => Array.from((await row(name)).querySelectorAll(".opportunity-label-offer")).map(tag => tag.textContent);
    expect(await tags("Job A")).toEqual(["Applied"]);
    expect(await tags("Job B")).toEqual(["Not a fit"]);
    expect(await tags("Job C")).toEqual(["Asked a question"]);
    expect(await tags("Job D")).toEqual(["Asked for a video"]);
    expect(await tags("Job E")).toEqual(["Agreed to meet"]);
    expect(await tags("Job F")).toEqual(["Fits your offer"]);
    for (const name of ["Job A", "Job B", "Job C", "Job D", "Job E"]) {
      const icons = (await row(name)).querySelectorAll(".opportunity-label-offer svg");
      expect(icons).toHaveLength(1);
      expect(icons[0]).toHaveAttribute("aria-hidden", "true");
    }
    // The fit filter still reads the fit, whatever the tag says.
    fireEvent.click(screen.getByRole("checkbox", { name: "Fits your offer" }));
    expect(screen.getAllByRole("listitem").map(item => within(item).getByRole("heading").textContent)).toEqual(["Job A", "Job E", "Job F"]);
  });

  // C2-5 (owner-approved, 2026-11-30): each row of the company's home opens Find jobs filtered to exactly the jobs it counts.
  it("filters to a home row's jobs by the company's standing on them, with a chip that clears it", async () => {
    const items = [
      card({ id: "a", headline: "Job A", offerFit: "fits", tag: "fits", standing: "new" }),
      card({ id: "b", headline: "Job B", offerFit: "fits", offerState: "asked", tag: "asked", standing: "waiting" }),
      card({ id: "c", headline: "Job C", offerState: "asked", tag: "asked", standing: "waiting" }),
      card({ id: "d", headline: "Job D", offerFit: "fits", tag: "introduced", standing: "introduced" }),
      card({ id: "e", headline: "Job E", offerFit: "fits", tag: "asked_question" }),
    ];
    const headings = () => screen.getAllByRole("listitem").map(item => within(item).getByRole("heading").textContent);
    for (const [query, expected] of [["standing=waiting", ["Job B", "Job C"]], ["standing=new", ["Job A"]],
      // A card the site asked about comes first (owner, 2026-12-16).
      ["standing=introduced", ["Job D"]], ["fits=1&standing=unanswered", ["Job B", "Job A"]]] as const) {
      window.history.replaceState({}, "", `/contact/robot-team?${query}`);
      fetchMock.mockResolvedValueOnce({ ok: true, json: async () => ({ access, offerPublished: true, items }) });
      const view = render(<TaskBrowse />);
      await screen.findByRole("heading", { name: expected[0] });
      expect(headings()).toEqual(expected);
      view.unmount();
    }
    window.history.replaceState({}, "", "/contact/robot-team?standing=waiting");
    fetchMock.mockResolvedValueOnce({ ok: true, json: async () => ({ access, offerPublished: true, items }) });
    render(<TaskBrowse />);
    const chip = await screen.findByRole("button", { name: /^Waiting for you/ });
    expect(chip).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("status")).toHaveTextContent("2 jobs");
    fireEvent.click(chip);
    expect(headings()).toHaveLength(5);
    expect(window.location.search).toBe("");
    // A value that is not one of the filters is ignored.
    window.history.replaceState({}, "", "/contact/robot-team?standing=everything");
    fetchMock.mockResolvedValueOnce({ ok: true, json: async () => ({ access, offerPublished: true, items }) });
    cleanup();
    render(<TaskBrowse />);
    await screen.findByRole("heading", { name: "Job A" });
    expect(headings()).toHaveLength(5);
    window.history.replaceState({}, "", "/");
  });

  // C2-10 (owner-approved, 2026-11-30): an application the site has not decided on fourteen days after it says so, beside
  // its tag, with no promise.
  it("says there is no answer from the site yet beside an application the server marks so, and nowhere else", async () => {
    fetchMock.mockResolvedValueOnce({ ok: true, json: async () => ({ access, items: [
      card({ id: "a", headline: "Job A", tag: "applied", noSiteAnswer: true }),
      card({ id: "b", headline: "Job B", tag: "applied" }),
      card({ id: "c", headline: "Job C", tag: "introduced", noSiteAnswer: true }),
    ] }) });
    render(<TaskBrowse />);
    const row = async (name: string) => (await screen.findByRole("heading", { name })).closest("li")!;
    expect(await row("Job A")).toHaveTextContent("No answer from the site yet.");
    expect(Array.from((await row("Job A")).querySelectorAll(".opportunity-label-offer")).map(tag => tag.textContent)).toEqual(["Applied"]);
    expect(await row("Job B")).not.toHaveTextContent("No answer from the site yet.");
    expect(await row("Job C")).not.toHaveTextContent("No answer from the site yet.");
  });

  it("offers no filter to a company with no published offer", async () => {
    fetchMock.mockResolvedValueOnce({ ok: true, json: async () => ({ access, items: [card()] }) });
    render(<TaskBrowse />);
    expect(await screen.findByRole("checkbox", { name: "Has a video" })).toBeVisible();
    expect(screen.queryByRole("checkbox", { name: "Simulation ready" })).toBeNull();
    expect(screen.queryByRole("checkbox", { name: "Fits your offer" })).toBeNull();
  });
});

// Owner, 2026-12-16 (the approved mockup): "Asked to meet you" over any other tag, those cards first, and what each job is
// worth at the company's own hourly rate from the hours the site gave.
describe("asked to meet, and the company's own rate", () => {
  beforeEach(() => window.history.replaceState({}, "", "/"));
  const row = async (name: string) => (await screen.findByRole("heading", { name })).closest("li")!;

  it("says Asked to meet you even over a later tag, puts those cards first, and links Agree to meet to the request", async () => {
    fetchMock.mockResolvedValueOnce({ ok: true, json: async () => ({ access, offerPublished: true, items: [
      card({ id: "new", headline: "Newer job", publishedAtIso: "2026-12-10T10:00:00.000Z", offerFit: "fits" }),
      card({ id: "old", headline: "Older job", publishedAtIso: "2026-11-01T10:00:00.000Z", offerState: "asked", tag: "asked_question" }),
    ] }) });
    render(<TaskBrowse />);
    await row("Older job");
    expect(screen.getAllByRole("listitem").map(item => within(item).getByRole("heading").textContent)).toEqual(["Older job", "Newer job"]);
    const asked = await row("Older job");
    expect(Array.from(asked.querySelectorAll(".opportunity-label-offer")).map(tag => tag.textContent)).toEqual(["Asked to meet you"]);
    expect(within(asked).getByRole("link", { name: "Agree to meet" })).toHaveAttribute("href", "/jobs/old#your-response");
    expect(within(await row("Newer job")).queryByRole("link", { name: "Agree to meet" })).toBeNull();
  });

  it("works out the month from exact hours, a band, or says there are no hours; nothing without an hourly rate", async () => {
    const own = { low: 18, high: 18 };
    fetchMock.mockResolvedValueOnce({ ok: true, json: async () => ({ access, items: [
      card({ id: "a", headline: "Exact", weekHours: 40, ownHourly: own }),
      card({ id: "b", headline: "Range", weekHours: 40, ownHourly: { low: 15, high: 18 } }),
      card({ id: "c", headline: "Band", weekHoursBand: "20_to_40", ownHourly: own }),
      card({ id: "d", headline: "Top band", weekHoursBand: "over_80", ownHourly: own }),
      card({ id: "e", headline: "No hours", ownHourly: own }),
      card({ id: "f", headline: "No rate", weekHours: 40 }),
    ] }) });
    render(<TaskBrowse />);
    expect(await row("Exact")).toHaveTextContent(`At your ${"$"}18 an hour: about ${"$"}3,120 a month`);
    expect(await row("Range")).toHaveTextContent(`At your ${"$"}15 to ${"$"}18 an hour: about ${"$"}2,600 to ${"$"}3,120 a month`);
    expect(await row("Band")).toHaveTextContent(`At your ${"$"}18 an hour: about ${"$"}1,560 to ${"$"}3,120 a month`);
    expect(await row("Top band")).not.toHaveTextContent("At your");
    expect(await row("No hours")).toHaveTextContent("The site has not given its hours yet, so there is no figure.");
    expect(await row("No rate")).not.toHaveTextContent(/At your|no figure/);
    expect(screen.getAllByText(/The monthly figure is your own offer's rate times the hours the site gave\. Only you see it\./)).toHaveLength(1);
  });

  it("shows no note when no card has a figure", async () => {
    fetchMock.mockResolvedValueOnce({ ok: true, json: async () => ({ access, items: [card({ headline: "Plain" })] }) });
    render(<TaskBrowse />);
    await row("Plain");
    expect(screen.queryByText(/The monthly figure is your own/)).toBeNull();
  });
});
