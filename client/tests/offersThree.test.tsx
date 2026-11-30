/**
 * Up to three deployment offers (owner, 2026-11-30): the offer form names each offer and opens one at a time, offers "Add
 * another offer" while the company has fewer than three, and saves each under its own number. The company's own booking
 * link, robots and past work are said once, on offer 1.
 */
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PILOT_OFFER_STATEMENT_2, PILOT_OFFER_STATEMENT_2_VERSION, setAutoIntroduceOfferedForTests } from "@/lib/pilotOffers";

const auth = vi.hoisted(() => ({ loading: false, currentUser: { uid: "u1", email: "team@example.test", emailVerified: true } }));
vi.mock("@/contexts/AuthContext", () => ({ useOptionalAuth: () => auth, useAuth: () => auth }));
vi.mock("@/lib/firebaseAuthHeaders", () => ({ withFirebaseAuthHeaders: async (user: unknown, headers: Record<string, string> = {}) =>
  user ? { ...headers, Authorization: "Bearer test-token" } : headers }));
vi.mock("@/lib/csrf", () => ({ withCsrfHeader: async (headers: Record<string, string>) => ({ ...headers, "X-CSRF-Token": "local-test" }) }));
vi.mock("@/components/blueprint/app/AppShell", () => ({ AppShell: ({ children }: { children: unknown }) => <main>{children as never}</main> }));
vi.mock("wouter", () => ({ Link: ({ href, children }: { href: string; children: unknown }) => <a href={href}>{children as never}</a> }));

const { default: PilotOfferSettings } = await import("@/pages/PilotOfferSettings");

const TERMS = { weeks: 4, sitePays: { kind: "nothing" }, siteProvides: [], earliestStart: "within_month", afterPilot: "undecided" };
const view = (index: number, kinds: string[]) => ({ offerIndex: index, kinds, limits: { maxKg: null, maxSide: null, minHours: null, states: "all_us" },
  terms: TERMS, published: true, revision: "r", statementVersion: PILOT_OFFER_STATEMENT_2_VERSION, updatedAtIso: "2026-11-28T10:00:00.000Z" });
const statement = { version: PILOT_OFFER_STATEMENT_2_VERSION, text: PILOT_OFFER_STATEMENT_2 };
const fetchMock = vi.fn();
beforeEach(() => { fetchMock.mockReset(); vi.stubGlobal("fetch", fetchMock); setAutoIntroduceOfferedForTests(true); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); window.history.replaceState(null, "", "/"); });

describe("the offer form with more than one offer", () => {
  it("names each offer, opens offer 1 by default, and offers another while there are fewer than three", async () => {
    fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ offer: view(1, ["palletizing"]), statement,
      offers: [{ index: 1, published: true, kinds: ["palletizing"] }, { index: 2, published: false, kinds: ["cleaning"] }] }) });
    render(<PilotOfferSettings />);
    const nav = await screen.findByRole("navigation", { name: "Your deployment offers" });
    expect(within(nav).getByRole("link", { name: /Offer 1/ })).toHaveAttribute("aria-current", "page");
    expect(within(nav).getByRole("link", { name: /Offer 2/ })).toHaveAttribute("href", "/settings/deployment-offer?offer=2");
    expect(within(nav).getByRole("link", { name: "Add another offer" })).toHaveAttribute("href", "/settings/deployment-offer?offer=3");
    expect(within(nav).getByRole("link", { name: /Offer 2/ })).toHaveTextContent("Paused");
    expect(fetchMock.mock.calls[0][0]).toBe("/api/site-worlds/pilot-offer");
  });

  it("opens the offer the address names, saves it under its number, and leaves the company's own fields to offer 1", async () => {
    window.history.replaceState(null, "", "/settings/deployment-offer?offer=2");
    fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ offer: view(2, ["cleaning"]), statement,
      offers: [{ index: 1, published: true, kinds: ["palletizing"] }, { index: 2, published: true, kinds: ["cleaning"] },
        { index: 3, published: true, kinds: ["transport"] }] }) })
      .mockResolvedValue({ ok: true, status: 200, json: async () => ({ ok: true, offer: view(2, ["cleaning"]) }) });
    render(<PilotOfferSettings />);
    const form = await screen.findByRole("form", { name: "Your deployment offer" });
    expect(fetchMock.mock.calls[0][0]).toBe("/api/site-worlds/pilot-offer?offer=2");
    const nav = screen.getByRole("navigation", { name: "Your deployment offers" });
    expect(within(nav).queryByRole("link", { name: "Add another offer" })).toBeNull();
    expect(within(form).queryByRole("textbox", { name: "Booking link (optional)" })).toBeNull();
    expect(within(form).queryByRole("group", { name: "Past work (optional)" })).toBeNull();
    fireEvent.click(within(form).getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    const body = JSON.parse(String((fetchMock.mock.calls[1] as [string, RequestInit])[1].body));
    expect(body.offerIndex).toBe(2);
    expect(body.kinds).toEqual(["cleaning"]);
    expect(body).not.toHaveProperty("bookingUrl");
    expect(body).not.toHaveProperty("pastWork");
  });

  it("shows no list for a company with no offer yet", async () => {
    fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ offer: null, statement, offers: [] }) });
    render(<PilotOfferSettings />);
    await screen.findByRole("form", { name: "Your deployment offer" });
    expect(screen.queryByRole("navigation", { name: "Your deployment offers" })).toBeNull();
  });
});
