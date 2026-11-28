import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { TaskBrowseCard } from "@/types/taskBrowse";

/** The company's job list marks which jobs fit its deployment offer, and what passed on each (owner, 2026-11-28). */
const auth = vi.hoisted(() => ({ currentUser: { uid: "u1", email: "team@example.test" } as null | { uid: string; email: string } }));
vi.mock("@/contexts/AuthContext", () => ({ useOptionalAuth: () => auth }));
vi.mock("@/lib/firebaseAuthHeaders", () => ({ withFirebaseAuthHeaders: async (_user: unknown, headers: Record<string, string> = {}) => headers }));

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
    expect(within(await row("Job B")).getByText("Asked for your offer")).toBeVisible();
    expect(within(await row("Job C")).getByText("You sent your offer")).toBeVisible();
    expect(within(await row("Job D")).getByText("Introduced")).toBeVisible();
    expect(within(await row("Job E")).queryByText(/offer|Introduced/)).toBeNull();
    for (const name of ["Job A", "Job B", "Job C", "Job D"]) {
      const icons = (await row(name)).querySelectorAll(".opportunity-label-offer svg");
      expect(icons).toHaveLength(1);
      expect(icons[0]).toHaveAttribute("aria-hidden", "true");
    }
    fireEvent.click(screen.getByRole("checkbox", { name: "Fits my offer" }));
    expect(screen.getAllByRole("listitem").map(item => within(item).getByRole("heading").textContent)).toEqual(["Job A", "Job B", "Job D"]);
    fireEvent.click(screen.getByRole("button", { name: "Clear filters" }));
    expect(screen.getAllByRole("listitem")).toHaveLength(5);
  });

  it("offers no filter to a company with no published offer", async () => {
    fetchMock.mockResolvedValueOnce({ ok: true, json: async () => ({ access, items: [card()] }) });
    render(<TaskBrowse />);
    expect(await screen.findByRole("checkbox", { name: "Simulation ready" })).toBeVisible();
    expect(screen.queryByRole("checkbox", { name: "Fits my offer" })).toBeNull();
  });
});
