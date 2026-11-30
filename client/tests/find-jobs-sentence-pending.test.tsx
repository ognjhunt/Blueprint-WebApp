/**
 * C-8 (stress test lane C, owner 2026-11-30): a Find jobs card whose site's sentence is still in the name check (its
 * model pass has not succeeded yet) showed no sentence and no word why, while the job's own page said "The site's
 * description can't be shown right now." The card now says that same plain line in the sentence's place.
 */
import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { SITE_DESCRIPTION_CANT_BE_SHOWN } from "@/lib/companyJobPage";

const auth = vi.hoisted(() => ({ loading: false, currentUser: { uid: "u1", email: "team@example.test" } }));
vi.mock("@/contexts/AuthContext", () => ({ useOptionalAuth: () => auth }));
vi.mock("@/lib/firebaseAuthHeaders", () => ({ withFirebaseAuthHeaders: async (_user: unknown, headers: Record<string, string> = {}) =>
  ({ ...headers, Authorization: "Bearer test-token" }) }));

const { TaskBrowse } = await import("@/components/site/TaskBrowse");

const card = (id: string, sentence?: string) => ({ id, stage: "ready", title: "Carton palletizing opportunity", taskFamily: "Pallet handling",
  region: "United States", evaluationAvailable: false, publishedAtIso: "2026-11-29T10:00:00.000Z", thumbnailUrl: null, headline: `Job ${id}`,
  ...(sentence === undefined ? {} : { sentence }) });
const fetchMock = vi.fn();
beforeEach(() => { fetchMock.mockReset(); vi.stubGlobal("fetch", fetchMock); });

describe("a Find jobs card whose sentence is still in the name check (C-8)", () => {
  it("says the description can't be shown right now, as the job's page does, and shows a ready sentence as before", async () => {
    fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ items: [card("job-1", ""), card("job-2", "Stack the cartons onto the pallet.")],
      access: { status: "approved", signedIn: true, emailVerified: true, allowed: true, staff: false } }) });
    render(<TaskBrowse />);
    expect(await screen.findByText("Stack the cartons onto the pallet.")).toBeInTheDocument();
    const pending = screen.getAllByText(SITE_DESCRIPTION_CANT_BE_SHOWN);
    expect(pending).toHaveLength(1);
    expect(pending[0].closest("li")?.id).toBe("job-job-1");
  });
});
