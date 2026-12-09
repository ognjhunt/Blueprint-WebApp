/**
 * "Draft my offer from our website" on the offer page (spec 2026-12-09, "AI speed-ups", part C): one optional button above
 * the form of an offer never saved. A press fills the form from the company's own website for it to check, shows two notes
 * and each drafted field's source words, and saves nothing: the publish press is the company's, as before.
 */
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PILOT_OFFER_FORM_HEADING, PILOT_OFFER_STATEMENT_4, PILOT_OFFER_STATEMENT_4_VERSION } from "@/lib/pilotOffers";
import { OFFER_DRAFTED_NOTE, OFFER_DRAFT_BUTTON, OFFER_DRAFT_FAILURES, OFFER_DRAFT_LEAD, OFFER_DRAFT_MONEY_NOTE, OFFER_DRAFT_SOURCE_LABEL,
  type OfferDraft } from "@/lib/offerDraft";

const auth = vi.hoisted(() => ({ loading: false, currentUser: { uid: "u1", email: "team@example.test", emailVerified: true } }));
vi.mock("@/contexts/AuthContext", () => ({ useOptionalAuth: () => auth, useAuth: () => auth }));
vi.mock("@/lib/firebaseAuthHeaders", () => ({ withFirebaseAuthHeaders: async (user: unknown, headers: Record<string, string> = {}) =>
  user ? { ...headers, Authorization: "Bearer test-token" } : headers }));
vi.mock("@/lib/csrf", () => ({ withCsrfHeader: async (headers: Record<string, string>) => ({ ...headers, "X-CSRF-Token": "local-test" }) }));
vi.mock("@/components/blueprint/app/AppShell", () => ({ AppShell: ({ children }: { children: unknown }) => <main>{children as never}</main> }));
vi.mock("wouter", () => ({ Link: ({ href, children }: { href: string; children: unknown }) => <a href={href}>{children as never}</a> }));

const { default: PilotOfferSettings } = await import("@/pages/PilotOfferSettings");

const STATEMENT = { version: PILOT_OFFER_STATEMENT_4_VERSION, text: PILOT_OFFER_STATEMENT_4 };
const SAVED = { kinds: ["palletizing"], limits: { maxKg: null, maxSide: null, minHours: null, states: "all_us" },
  terms: { weeks: 6, sitePays: { kind: "nothing" }, siteProvides: [], earliestStart: "within_month", afterPilot: "undecided" },
  published: true, revision: "r", statementVersion: PILOT_OFFER_STATEMENT_4_VERSION, updatedAtIso: "2026-11-28T10:00:00.000Z" };
const DRAFT: OfferDraft = {
  kinds: [{ kind: "palletizing", quote: "Our robots handle palletizing of mixed cases" }],
  robots: [{ name: "Apollo", kind: "humanoid", maker: "Apptronik", quote: "Meet Apollo, the general-purpose humanoid robot by Apptronik" }],
  maxKg: { value: 22, quote: "lifts up to 50 lb" },
  states: { all: false, codes: ["TX", "OH"], quote: "customers in Texas and Ohio" },
};
const reply = (body: unknown, status = 200) => ({ ok: status < 300, status, json: async () => body });
const fetchMock = vi.fn();
beforeEach(() => { fetchMock.mockReset(); vi.stubGlobal("fetch", fetchMock); window.history.replaceState(null, "", "/settings/deployment-offer"); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

function serve(offer: unknown, draftReply: ReturnType<typeof reply> = reply({ draft: DRAFT })) {
  fetchMock.mockImplementation(async (url: string, init?: RequestInit) => {
    if (url === "/api/site-worlds/pilot-offer/draft") return draftReply;
    if (String(url).startsWith("/api/site-worlds/pilot-offer") && (!init?.method || init.method === "GET")) {
      return reply({ offer, offers: offer ? [{ index: 1, published: true, kinds: ["palletizing"] }] : [], statement: STATEMENT,
        website: "https://acme.example", company: { name: "Acme Robotics", website: "https://acme.example" } });
    }
    return reply({ error: "unexpected" }, 500);
  });
}
const calls = (url: string, method?: string) => fetchMock.mock.calls.filter(([called, init]) => called === url
  && (method === undefined || (init as RequestInit | undefined)?.method === method));

describe("the draft button", () => {
  it("shows, with its lead line, above the form of an offer never saved", async () => {
    serve(null);
    render(<PilotOfferSettings />);
    const button = await screen.findByRole("button", { name: OFFER_DRAFT_BUTTON });
    expect(screen.getByText(OFFER_DRAFT_LEAD)).toBeVisible();
    const form = screen.getByRole("form", { name: PILOT_OFFER_FORM_HEADING });
    expect(form.contains(button)).toBe(false);
    // Above the form, in document order.
    expect(button.compareDocumentPosition(form) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // What it adds keeps no fixed width, so it fits a phone (390 px) and a laptop (1280 px) alike.
    expect(button.closest("[data-offer-draft]")?.outerHTML).not.toMatch(/width|min-width/);
    expect(form.querySelectorAll("[required]")).toHaveLength(1);
  });

  it("does not show for a saved offer", async () => {
    serve(SAVED);
    render(<PilotOfferSettings />);
    await screen.findByRole("form", { name: PILOT_OFFER_FORM_HEADING });
    expect(screen.queryByRole("button", { name: OFFER_DRAFT_BUTTON })).toBeNull();
    expect(screen.queryByText(OFFER_DRAFT_LEAD)).toBeNull();
  });

  it("fills the form on one press, with both notes and each field's source words, and never saves", async () => {
    serve(null);
    render(<PilotOfferSettings />);
    fireEvent.click(await screen.findByRole("button", { name: OFFER_DRAFT_BUTTON }));
    await screen.findByText(OFFER_DRAFTED_NOTE);
    expect(calls("/api/site-worlds/pilot-offer/draft")).toHaveLength(1);
    expect((calls("/api/site-worlds/pilot-offer/draft")[0][1] as RequestInit).method).toBe("POST");
    expect(JSON.parse(String((calls("/api/site-worlds/pilot-offer/draft")[0][1] as RequestInit).body))).toEqual({});
    expect(calls("/api/site-worlds/pilot-offer", "PUT")).toHaveLength(0);
    const form = screen.getByRole("form", { name: PILOT_OFFER_FORM_HEADING });
    // Both notes, together, at the top of the form.
    const drafted = within(form).getByText(OFFER_DRAFTED_NOTE);
    expect(within(form).getByText(OFFER_DRAFT_MONEY_NOTE)).toBeVisible();
    expect(drafted.parentElement).toBe(within(form).getByText(OFFER_DRAFT_MONEY_NOTE).parentElement);
    expect(form.firstElementChild?.contains(drafted)).toBe(true);
    // The form is filled: the kind, the robot, the heaviest item and the states.
    expect(within(form).getByRole("checkbox", { name: "Palletizing" })).toBeChecked();
    expect(within(form).getByDisplayValue("Apollo")).toBeVisible();
    expect(within(form).getByDisplayValue("22")).toBeInTheDocument();
    expect(within(form).getByRole("checkbox", { name: "Every US state" })).not.toBeChecked();
    expect(within(form).getByRole("checkbox", { name: "Texas" })).toBeChecked();
    // Each drafted field's source words, in quotation marks.
    for (const quote of [DRAFT.kinds[0].quote, DRAFT.robots[0].quote, DRAFT.maxKg!.quote, DRAFT.states!.quote]) {
      expect(within(form).getByText(`${OFFER_DRAFT_SOURCE_LABEL} “${quote}”`)).toBeInTheDocument();
    }
    // The button has done its work; nothing was published and the publish press is unchanged.
    expect(screen.queryByRole("button", { name: OFFER_DRAFT_BUTTON })).toBeNull();
    expect(within(form).getByRole("button", { name: "Publish" })).toBeVisible();
    expect(within(form).getByText(PILOT_OFFER_STATEMENT_4)).toBeVisible();
  });

  it("names the offer slot for a later offer", async () => {
    window.history.replaceState(null, "", "/settings/deployment-offer?offer=2");
    serve(null);
    render(<PilotOfferSettings />);
    fireEvent.click(await screen.findByRole("button", { name: OFFER_DRAFT_BUTTON }));
    await screen.findByText(OFFER_DRAFTED_NOTE);
    expect(JSON.parse(String((calls("/api/site-worlds/pilot-offer/draft")[0][1] as RequestInit).body))).toEqual({ offerIndex: 2 });
  });

  it("shows a failure's sentence in place of the lead, and leaves the form as it was", async () => {
    serve(null, reply({ draft: null, reason: "not_own_site" }));
    render(<PilotOfferSettings />);
    fireEvent.click(await screen.findByRole("button", { name: OFFER_DRAFT_BUTTON }));
    expect(await screen.findByText(OFFER_DRAFT_FAILURES.not_own_site)).toBeVisible();
    expect(screen.queryByText(OFFER_DRAFT_LEAD)).toBeNull();
    expect(screen.queryByText(OFFER_DRAFTED_NOTE)).toBeNull();
    expect(screen.getByRole("checkbox", { name: "Palletizing" })).not.toBeChecked();
    await waitFor(() => expect(calls("/api/site-worlds/pilot-offer", "PUT")).toHaveLength(0));
  });

  it("says the draft is not available when the request itself fails", async () => {
    serve(null, reply({ error: "down" }, 503));
    render(<PilotOfferSettings />);
    fireEvent.click(await screen.findByRole("button", { name: OFFER_DRAFT_BUTTON }));
    expect(await screen.findByText(OFFER_DRAFT_FAILURES.no_model)).toBeVisible();
  });
});
