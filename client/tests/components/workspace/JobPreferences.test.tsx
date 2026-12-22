import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { TaskBrowseCard } from "@/types/taskBrowse";

/**
 * A deployment company's job preferences (the "first yes" design, section 4, 2026-12-14): Find jobs asks "What jobs should
 * we send you?" above the list, once, for an approved company that has neither saved nor skipped; the list is there and
 * usable from the first moment. Settings shows the same five rows, saved or cleared.
 */
const auth = vi.hoisted(() => ({ currentUser: { uid: "u1", email: "team@example.test" } as null | { uid: string; email: string } }));
const requests = vi.hoisted(() => ({ send: vi.fn() }));
vi.mock("@/contexts/AuthContext", () => ({ useOptionalAuth: () => auth }));
vi.mock("@/lib/firebaseAuthHeaders", () => ({ withFirebaseAuthHeaders: async (_user: unknown, headers: Record<string, string> = {}) => headers }));
vi.mock("@/lib/workspaceRequest", () => ({ workspaceRequest: requests.send }));

const { jobMatchesPreferences } = await import("@/lib/jobPreferences");
const { TaskBrowse } = await import("@/components/site/TaskBrowse");
const { JobPreferencesSettings, inputOf, draftOf } = await import("@/components/workspace/JobPreferences");

const card = (overrides: Partial<TaskBrowseCard> = {}): TaskBrowseCard => ({
  id: "job-1", title: "Carton palletizing opportunity", taskFamily: "Pallet handling", siteType: "", region: "", objects: "Cartons",
  cycleTarget: "", pilotTiming: "", pilotBudget: "", opportunity: "open", stage: "capture", evaluationAvailable: false,
  publishedAtIso: "2026-11-11T10:00:00.000Z", thumbnailUrl: null, ...overrides });
const access = { status: "approved", signedIn: true, emailVerified: true, allowed: true, staff: false };
const fetchMock = vi.fn();
const list = (extra: Record<string, unknown>) => fetchMock.mockResolvedValueOnce({ ok: true, json: async () => ({ access,
  items: [card({ id: "a", headline: "Job A" }), card({ id: "b", headline: "Job B" })], ...extra }) });
const ask = () => screen.queryByRole("region", { name: "What jobs should we send you?" });

beforeEach(() => { fetchMock.mockReset(); requests.send.mockReset(); vi.stubGlobal("fetch", fetchMock); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe("Find jobs asks which jobs to send", () => {
  it("shows the card above the list with its five rows, and the list is there and usable at once", async () => {
    list({ jobPreferencesAsk: true });
    render(<TaskBrowse />);
    expect(await screen.findByRole("heading", { name: "Job A" })).toBeVisible();
    const card = ask()!;
    expect(card).toBeInTheDocument();
    expect(card.compareDocumentPosition(screen.getByRole("list")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(Array.from(card.querySelectorAll("fieldset > legend"), legend => legend.textContent))
      .toEqual(["Jobs you take", "Where you deploy", "Minimum workload", "Item limits", "When you can start"]);
    expect(within(card).getByRole("button", { name: "Save and email me matching jobs" })).toBeEnabled();
    expect(within(card).getByRole("button", { name: "Skip" })).toBeEnabled();
    // What each press does, before the buttons (site audit, 2026-12-17): the server's save from Find jobs also chooses
    // matching jobs for new-job emails; Skip only closes the card, and the default is an email about every new job.
    expect(within(card).getByText("Save: new-job emails cover only jobs that match. Skip: your emails stay as they are. Change either in Settings.")).toBeVisible();
    // The list below works while the card is open.
    fireEvent.change(screen.getByRole("searchbox", { name: "Search jobs" }), { target: { value: "Job B" } });
    expect(screen.getAllByRole("listitem").map(item => within(item).getByRole("heading").textContent)).toEqual(["Job B"]);
  });

  it("is not shown once the company saved or skipped, or to anyone the server does not ask", async () => {
    list({});
    render(<TaskBrowse />);
    expect(await screen.findByRole("heading", { name: "Job A" })).toBeVisible();
    expect(ask()).toBeNull();
  });

  it("saves what the company picked from Find jobs, in kg, and closes", async () => {
    requests.send.mockResolvedValueOnce({ ok: true });
    list({ jobPreferencesAsk: true });
    render(<TaskBrowse />);
    const card = await screen.findByRole("region", { name: "What jobs should we send you?" });
    fireEvent.click(within(card).getByRole("checkbox", { name: "Palletizing" }));
    fireEvent.click(within(card).getByRole("checkbox", { name: "Unloading" }));
    fireEvent.click(within(card).getByText("Pick states"));
    fireEvent.click(within(card).getByRole("checkbox", { name: "Texas" }));
    fireEvent.change(within(card).getByRole("spinbutton", { name: "Hours a week, at least" }), { target: { value: "20" } });
    fireEvent.change(within(card).getByRole("textbox", { name: "Heaviest item you handle" }), { target: { value: "50" } });
    fireEvent.change(within(card).getByRole("combobox", { name: "Earliest start" }), { target: { value: "over_three_months" } });
    fireEvent.click(within(card).getByRole("button", { name: "Save and email me matching jobs" }));
    expect(requests.send).toHaveBeenCalledWith(auth.currentUser, "/job-preferences", "PUT", { from: "find_jobs", preferences: {
      kinds: ["palletizing", "unloading"], states: ["TX"], minHoursPerWeek: 20, maxKg: 22.68, earliestStart: "over_three_months" } });
    expect(await screen.findByText(/Saved\. New-job emails now follow your job preferences\./)).toBeVisible();
    expect(ask()).toBeNull();
    expect(screen.getByRole("link", { name: "Change them in Settings" })).toHaveAttribute("href", "/settings#job-preferences");
  });

  it("saves with every row left empty", async () => {
    requests.send.mockResolvedValueOnce({ ok: true });
    list({ jobPreferencesAsk: true });
    render(<TaskBrowse />);
    fireEvent.click(within(await screen.findByRole("region", { name: "What jobs should we send you?" })).getByRole("button", { name: "Save and email me matching jobs" }));
    expect(requests.send).toHaveBeenCalledWith(auth.currentUser, "/job-preferences", "PUT", { from: "find_jobs", preferences: {} });
  });

  it("says what to fix and sends nothing for hours that are not whole", async () => {
    list({ jobPreferencesAsk: true });
    render(<TaskBrowse />);
    const card = await screen.findByRole("region", { name: "What jobs should we send you?" });
    fireEvent.change(within(card).getByRole("spinbutton", { name: "Hours a week, at least" }), { target: { value: "7.5" } });
    fireEvent.click(within(card).getByRole("button", { name: "Save and email me matching jobs" }));
    expect(within(card).getByRole("alert")).toHaveTextContent("Enter whole hours a week, from 1 to 168, or leave it empty.");
    expect(requests.send).not.toHaveBeenCalled();
  });

  it("Skip closes the card for good and leaves the list", async () => {
    requests.send.mockResolvedValueOnce({ ok: true });
    list({ jobPreferencesAsk: true });
    render(<TaskBrowse />);
    fireEvent.click(within(await screen.findByRole("region", { name: "What jobs should we send you?" })).getByRole("button", { name: "Skip" }));
    expect(ask()).toBeNull();
    expect(requests.send).toHaveBeenCalledWith(auth.currentUser, "/job-preferences/skip", "POST", {});
    expect(screen.getAllByRole("listitem")).toHaveLength(2);
  });
});

describe("job preferences in Settings", () => {
  const saved = { kinds: ["cleaning" as const], states: "all_us" as const, maxKg: 20, earliestStart: "within_month" as const,
    updatedAtIso: "2026-12-14T00:00:00.000Z" };

  it("shows what is saved in the same five rows, saves a change and clears them", () => {
    const save = vi.fn();
    render(<JobPreferencesSettings saved={saved} pending={false} save={save} />);
    const section = screen.getByRole("region", { name: "Job preferences" });
    expect(section).toHaveAttribute("id", "job-preferences");
    // A save here leaves the email choice alone (`from: "settings"`), and says so with the way to the Emails section.
    expect(within(section).getByText(/^Saving here doesn't change which emails you get\./)).toBeVisible();
    expect(within(section).getByRole("link", { name: "Choose them in Emails" })).toHaveAttribute("href", "#ws-emails-heading");
    expect(within(section).getByRole("checkbox", { name: "Cleaning" })).toBeChecked();
    expect(within(section).getByRole("checkbox", { name: "All U.S. states" })).toBeChecked();
    expect(within(section).getByRole("textbox", { name: "Heaviest item you handle" })).toHaveValue("20");
    expect(within(section).getByRole("combobox", { name: "Unit" })).toHaveValue("kg");
    expect(within(section).getByRole("combobox", { name: "Earliest start" })).toHaveValue("within_month");
    fireEvent.change(within(section).getByRole("spinbutton", { name: "Hours a week, at least" }), { target: { value: "40" } });
    fireEvent.click(within(section).getByRole("button", { name: "Save job preferences" }));
    expect(save).toHaveBeenLastCalledWith({ kinds: ["cleaning"], states: "all_us", minHoursPerWeek: 40, maxKg: 20, earliestStart: "within_month" });
    fireEvent.click(within(section).getByRole("button", { name: "Clear job preferences" }));
    expect(save).toHaveBeenLastCalledWith(null);
  });

  it("starts empty with nothing to clear when none are saved", () => {
    render(<JobPreferencesSettings saved={null} pending={false} save={vi.fn()} />);
    expect(screen.queryByRole("button", { name: "Clear job preferences" })).toBeNull();
    expect(screen.getByRole("spinbutton", { name: "Hours a week, at least" })).toHaveValue(null);
    expect(screen.getByRole("combobox", { name: "Unit" })).toHaveValue("lb");
  });

  it("reads a weight in lb or kg into kg, as an offer stores it", () => {
    expect(inputOf({ ...draftOf(null), weight: "100", unit: "lb" })).toEqual({ input: { maxKg: 45.36 } });
    expect(inputOf({ ...draftOf(null), weight: "12.5", unit: "kg" })).toEqual({ input: { maxKg: 12.5 } });
    expect(inputOf({ ...draftOf(null), weight: "heavy", unit: "kg" })).toEqual({ error: "Enter the heaviest item as a number, or leave it empty." });
    expect(inputOf({ ...draftOf(null), weight: "0", unit: "kg" })).toHaveProperty("error");
    expect(inputOf({ ...draftOf(null), hours: "169" })).toHaveProperty("error");
  });

  it("reads a unit or a thousands comma written after the number, and refuses the other unit", () => {
    expect(inputOf({ ...draftOf(null), weight: "25 kg", unit: "kg" })).toEqual({ input: { maxKg: 25 } });
    expect(inputOf({ ...draftOf(null), weight: "1,000", unit: "kg" })).toEqual({ input: { maxKg: 1000 } });
    expect(inputOf({ ...draftOf(null), weight: "50 lbs", unit: "lb" })).toEqual({ input: { maxKg: 22.68 } });
    for (const [weight, unit] of [["25 kg", "lb"], ["50 lb", "kg"], ["10-20", "kg"], ["1e3", "kg"], ["1,5", "kg"]] as const)
      expect(inputOf({ ...draftOf(null), weight, unit })).toEqual({ error: "Enter the heaviest item as a number, or leave it empty." });
  });

  // The company's pounds are stored in kilograms to two decimals; the site's are kept as typed and read unrounded.
  it("matches a limit of N lb to a job of N lb and not of N+1 lb, for every whole pound to 200", () => {
    const job = (lb: number) => ({ kind: "palletizing", taskFamily: "Material handling", usState: null,
      facts: { maxLoadedWeightKg: `${lb}lb`, updatedAtIso: "2026-12-14T00:00:00.000Z" } }) as never;
    const wrong: string[] = [];
    for (let lb = 1; lb <= 200; lb += 1) {
      const read = inputOf({ ...draftOf(null), weight: String(lb), unit: "lb" });
      if (!("input" in read)) { wrong.push(`${lb} refused`); continue; }
      if (!jobMatchesPreferences(read.input, job(lb))) wrong.push(`${lb} at the limit`);
      if (jobMatchesPreferences(read.input, job(lb + 1))) wrong.push(`${lb} over the limit`);
    }
    expect(wrong).toEqual([]);
  });
});
