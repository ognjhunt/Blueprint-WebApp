/**
 * Offer terms that match how deployment companies sell (owner-approved, 2026-11-30): an optional term, "You pay only once it
 * runs at the agreed rate", that a site reads on the offer card in those words, and an optional "Smallest job we take"
 * limit read from the site's own rate and hours answers. A job below it does not fit the offer on paper; a job that has not
 * answered still fits, as an unanswered limit always has. An offer saved before keeps exactly the terms and revision it had.
 */
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { pilotOfferFit, type PilotFitJob } from "@/lib/pilotOfferFit";
import { PILOT_OFFER_STATEMENT_2, PILOT_OFFER_STATEMENT_2_VERSION, pilotUnknownLine, sanitizePilotOfferBody, setAutoIntroduceOfferedForTests,
  type PilotOfferBody } from "@/lib/pilotOffers";
import { PilotTerms } from "@/components/site/PilotTerms";

const auth = vi.hoisted(() => ({ loading: false, currentUser: { uid: "u1", email: "team@example.test", emailVerified: true } }));
vi.mock("@/contexts/AuthContext", () => ({ useOptionalAuth: () => auth, useAuth: () => auth }));
vi.mock("@/lib/firebaseAuthHeaders", () => ({ withFirebaseAuthHeaders: async (user: unknown, headers: Record<string, string> = {}) =>
  user ? { ...headers, Authorization: "Bearer test-token" } : headers }));
vi.mock("@/lib/csrf", () => ({ withCsrfHeader: async (headers: Record<string, string>) => ({ ...headers, "X-CSRF-Token": "local-test" }) }));
vi.mock("@/components/blueprint/app/AppShell", () => ({ AppShell: ({ children }: { children: unknown }) => <main>{children as never}</main> }));
vi.mock("wouter", () => ({ Link: ({ href, children }: { href: string; children: unknown }) => <a href={href}>{children as never}</a> }));

const { default: PilotOfferSettings } = await import("@/pages/PilotOfferSettings");

const TERMS = { weeks: 4, sitePays: { kind: "nothing" as const }, siteProvides: [], earliestStart: "within_month" as const, afterPilot: "per_hour" as const };
const OLD: PilotOfferBody = { kinds: ["palletizing"], limits: { maxKg: null, maxSide: null, minHours: null, states: "all_us" }, terms: TERMS };
const job = (facts: Record<string, string>): PilotFitJob => ({ kind: "palletizing", taskFamily: "Palletizing", facts: facts as never, usState: "TX" });
const smallest = (minRate: string, extra: Record<string, unknown> = {}) =>
  sanitizePilotOfferBody({ ...OLD, limits: { ...OLD.limits, minRate, ...extra } })!;
const fetchMock = vi.fn();
beforeEach(() => { fetchMock.mockReset(); vi.stubGlobal("fetch", fetchMock); setAutoIntroduceOfferedForTests(true); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe("the smallest job an offer takes", () => {
  it("rules out a job below it on the site's own rate answer, and keeps one that has not answered", () => {
    const offer = smallest("60_300");
    expect(offer.limits.minRate).toBe("60_300");
    expect(pilotOfferFit(offer, job({ perHour: "under_60" }))).toMatchObject({ fits: false, why: "rate" });
    expect(pilotOfferFit(offer, job({ perHour: "60_300" })).fits).toBe(true);
    expect(pilotOfferFit(offer, job({ perHour: "over_300" })).fits).toBe(true);
    // The busiest rate per minute, when the site gave that instead: even its busiest below the limit is below it.
    expect(pilotOfferFit(offer, job({ peakPerMinute: "0.5" }))).toMatchObject({ fits: false, why: "rate" });
    expect(pilotOfferFit(offer, job({ peakPerMinute: "2" })).fits).toBe(true);
    const unanswered = pilotOfferFit(offer, job({ perHour: "unsure" }));
    expect(unanswered.fits).toBe(true);
    expect(unanswered.unknown).toContain("rate");
    expect(pilotUnknownLine("rate", offer)).toBe("Rate not given. Takes jobs done at least 60 times an hour.");
    expect(pilotOfferFit(smallest("over_300"), job({ perHour: "60_300" }))).toMatchObject({ fits: false, why: "rate" });
  });

  it("reads the hours a day with it, as the shortest working day always has", () => {
    const offer = smallest("60_300", { minHours: "two_shifts" });
    expect(pilotOfferFit(offer, job({ perHour: "over_300", hours: "one_shift" }))).toMatchObject({ fits: false, why: "hours" });
    expect(pilotOfferFit(offer, job({ perHour: "over_300", hours: "two_shifts" })).fits).toBe(true);
  });

  it("leaves an offer saved before as it was, so its revision and the sites' pages read it alike", () => {
    expect(sanitizePilotOfferBody(OLD)).toEqual(OLD);
    expect(sanitizePilotOfferBody({ ...OLD, limits: { ...OLD.limits, minRate: null }, terms: { ...TERMS, paysOnceAtRate: false } })).toEqual(OLD);
    expect(sanitizePilotOfferBody({ ...OLD, limits: { ...OLD.limits, minRate: "lots" } })).toBeNull();
  });
});

describe("You pay only once it runs at the agreed rate", () => {
  it("is a term the site reads on the offer card in those words, and the company reads as the site's", () => {
    const terms = sanitizePilotOfferBody({ ...OLD, terms: { ...TERMS, paysOnceAtRate: true } })!.terms;
    expect(terms.paysOnceAtRate).toBe(true);
    const { unmount } = render(<PilotTerms terms={terms} label="North Robotics's terms" layout="row" />);
    expect(within(screen.getByRole("group", { name: "North Robotics's terms" })).getByText("You pay only once it runs at the agreed rate"))
      .toBeVisible();
    unmount();
    render(<PilotTerms terms={terms} reader="company" label="Your terms" />);
    expect(screen.getByText("The site pays only once it runs at the agreed rate")).toBeVisible();
  });

  it("is not said for an offer without it", () => {
    render(<PilotTerms terms={TERMS} label="Terms" />);
    expect(screen.queryByText(/only once it runs at the agreed rate/)).toBeNull();
  });
});

describe("the offer form's two optional fields", () => {
  it("asks for the smallest job and the term under the fold, and sends them", async () => {
    fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ offer: null,
      statement: { version: PILOT_OFFER_STATEMENT_2_VERSION, text: PILOT_OFFER_STATEMENT_2 } }) })
      .mockResolvedValue({ ok: true, status: 200, json: async () => ({ ok: true, offer: null }) });
    render(<PilotOfferSettings />);
    const form = await screen.findByRole("form", { name: "Your deployment offer" });
    fireEvent.click(within(form).getByLabelText("Palletizing"));
    const smallestJob = within(form).getByRole("group", { name: "Smallest job you take" });
    fireEvent.change(within(smallestJob).getByLabelText("How often the job is done"), { target: { value: "60_300" } });
    fireEvent.click(within(form).getByLabelText("The site pays only once it runs at the agreed rate"));
    fireEvent.click(within(form).getByRole("button", { name: "Publish" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    const body = JSON.parse(String((fetchMock.mock.calls[1] as [string, RequestInit])[1].body));
    expect(body.limits.minRate).toBe("60_300");
    expect(body.terms.paysOnceAtRate).toBe(true);
  });

  it("sends neither when they are left as they are", async () => {
    fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ offer: null,
      statement: { version: PILOT_OFFER_STATEMENT_2_VERSION, text: PILOT_OFFER_STATEMENT_2 } }) })
      .mockResolvedValue({ ok: true, status: 200, json: async () => ({ ok: true, offer: null }) });
    render(<PilotOfferSettings />);
    const form = await screen.findByRole("form", { name: "Your deployment offer" });
    fireEvent.click(within(form).getByLabelText("Palletizing"));
    fireEvent.click(within(form).getByRole("button", { name: "Publish" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    const body = JSON.parse(String((fetchMock.mock.calls[1] as [string, RequestInit])[1].body));
    expect(body.limits).not.toHaveProperty("minRate");
    expect(body.terms).not.toHaveProperty("paysOnceAtRate");
  });
});

// The robot's pace (owner, 2026-12-16): the company's own figure, a line beside the other non-money terms.
describe("the robot's pace in the terms a site reads", () => {
  it("shows the line when the offer states it, and nothing when it does not", () => {
    const { unmount } = render(<PilotTerms terms={{ ...TERMS, itemsPerHour: 1200 }} label="North Robotics's terms" />);
    expect(screen.getByRole("group", { name: "North Robotics's terms" })).toHaveTextContent("Up to 1,200 an hour");
    unmount();
    render(<PilotTerms terms={TERMS} label="Terms" />);
    expect(screen.queryByText(/an hour$/)).toBeNull();
  });
});
