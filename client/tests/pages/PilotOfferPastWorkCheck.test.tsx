import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PILOT_OFFER_STATEMENT_2, PILOT_OFFER_STATEMENT_2_VERSION, setAutoIntroduceOfferedForTests } from "@/lib/pilotOffers";
import { PAST_WORK_NOT_CHECKED } from "@/lib/companyProfiles";

/**
 * The offer form after a save whose past-work line the model name check could not read yet (E-3, owner 2026-11-29): the
 * offer is saved, and the form says the line is not shown yet, never "Saved." alone.
 */
const auth = vi.hoisted(() => ({ loading: false, currentUser: { uid: "u1", email: "team@example.test" } as null | { uid: string; email: string } }));
vi.mock("@/contexts/AuthContext", () => ({ useOptionalAuth: () => auth, useAuth: () => auth }));
vi.mock("@/lib/firebaseAuthHeaders", () => ({ withFirebaseAuthHeaders: async (user: unknown, headers: Record<string, string> = {}) =>
  user ? { ...headers, Authorization: "Bearer test-token" } : headers }));
vi.mock("@/lib/csrf", () => ({ withCsrfHeader: async (headers: Record<string, string>) => ({ ...headers, "X-CSRF-Token": "local-test" }) }));
vi.mock("wouter", () => ({ useParams: () => ({}), Link: ({ href, children, className }: { href: string; children: unknown; className?: string }) =>
  <a href={href} className={className}>{children as never}</a> }));
vi.mock("@/components/blueprint/app/AppShell", () => ({ AppShell: ({ children }: { children: unknown }) => <main>{children as never}</main> }));

const { default: PilotOfferSettings, PILOT_FORM_SAVED } = await import("@/pages/PilotOfferSettings");
const fetchMock = vi.fn();
beforeEach(() => { fetchMock.mockReset(); vi.stubGlobal("fetch", fetchMock); setAutoIntroduceOfferedForTests(true); });

describe("the offer form, when a past-work line could not be checked yet", () => {
  it("says the line is not shown yet instead of Saved.", async () => {
    fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ offer: null,
      statement: { version: PILOT_OFFER_STATEMENT_2_VERSION, text: PILOT_OFFER_STATEMENT_2 } }) })
      .mockImplementationOnce(async (_url: string, init: RequestInit) => ({ ok: true, status: 200, json: async () => ({ ok: true,
        offer: { ...JSON.parse(String(init.body)), revision: "r", updatedAtIso: "2026-11-29T10:00:00.000Z" }, fieldError: PAST_WORK_NOT_CHECKED }) }));
    render(<PilotOfferSettings />);
    fireEvent.click(await screen.findByRole("checkbox", { name: "Palletizing" }));
    fireEvent.click(screen.getByRole("button", { name: "Publish" }));
    expect(await screen.findByText(PAST_WORK_NOT_CHECKED)).toBeVisible();
    expect(screen.queryByText(PILOT_FORM_SAVED)).toBeNull();
  });
});
