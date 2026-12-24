import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CompanyJobPage } from "@/types/taskBrowse";
import { COMPANY_RESPONSE_STATEMENT, COMPANY_RESPONSE_STATEMENT_VERSION } from "@/lib/companyResponses";
import { PILOT_OFFER_STATEMENT_VERSION } from "@/lib/pilotOffers";

/**
 * Owner, 2026-11-30 (friction audit C-12): a company's Apply form starts from its published deployment offer where both ask
 * the same thing, "How you charge" (the offer's "How you charge after the first stage") and "Earliest start", said so
 * beside them, and both stay its own to change for the job.
 */
const auth = vi.hoisted(() => ({ loading: false, currentUser: { uid: "u1", email: "team@example.test" } }));
vi.mock("@/contexts/AuthContext", () => ({ useOptionalAuth: () => auth, useAuth: () => auth }));
vi.mock("@/lib/firebaseAuthHeaders", () => ({ withFirebaseAuthHeaders: async (user: unknown, headers: Record<string, string> = {}) =>
  user ? { ...headers, Authorization: "Bearer test-token" } : headers }));
vi.mock("@/lib/csrf", () => ({ withCsrfHeader: async (headers: Record<string, string>) => ({ ...headers, "X-CSRF-Token": "local-test" }) }));
vi.mock("wouter", () => ({ useParams: () => ({ jobId: "job-1" }), Link: ({ href, children }: { href: string; children: unknown }) =>
  <a href={href}>{children as never}</a> }));

const { default: CompanyJob, FROM_YOUR_OFFER } = await import("@/pages/CompanyJob");

const item = (overrides: Partial<CompanyJobPage> = {}): CompanyJobPage => ({
  schemaVersion: "company_job_page.v1", id: "job-1", title: "Carton palletizing opportunity", taskFamily: "Pallet handling",
  headline: "Stack cartons on pallets", headlineFacts: [], fitSummary: [], simulationStatus: null, visitMustConfirm: [], aboutSite: [],
  publishedAtIso: "2026-11-12T10:00:00.000Z", sentence: "Stack cartons onto the pallet.", jobFacts: [], country: "United States",
  video: { state: "preparing" }, simulation: { state: "not_finished" }, simulationDownload: { state: "not_finished" }, myAnswer: null,
  packetFacts: null, responseStatement: { version: COMPANY_RESPONSE_STATEMENT_VERSION, text: COMPANY_RESPONSE_STATEMENT }, ...overrides });
const offer = (published: boolean) => ({ kinds: ["palletizing"], limits: { maxKg: null, maxSide: null, minHours: null, states: "all_us" },
  terms: { weeks: 4, sitePays: { kind: "nothing" }, siteProvides: [], earliestStart: "one_to_three_months", afterPilot: "subscription" },
  published, revision: "r", statementVersion: PILOT_OFFER_STATEMENT_VERSION, updatedAtIso: "2026-11-28T10:00:00.000Z" });
const sent: unknown[] = [];
function serve(page: CompanyJobPage, ownOffer: unknown) {
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    if (url === "/api/site-worlds/pilot-offer") return { ok: true, status: 200, json: async () => ({ offer: ownOffer }) };
    if (url.endsWith("/interest")) { sent.push(JSON.parse(String(init?.body))); return { ok: true, status: 200, json: async () => ({ nextAction: "Saved." }) }; }
    return { ok: true, status: 200, json: async () => ({ item: page }) };
  }));
}
const selected = (select: HTMLElement) => (select as HTMLSelectElement).selectedOptions[0]?.textContent;
beforeEach(() => { sent.length = 0; });
afterEach(() => vi.unstubAllGlobals());

describe("a company's Apply form and its published offer", () => {
  it.each([
    ["no earliest start", { earliestStart: undefined }, "Monthly subscription", "Not specified", "How you charge"],
    ["a way of charging it does not know", { afterPilot: "barter" }, "Not specified", "In 1–3 months", "Earliest start"],
  ])("fills each field on its own: an offer with %s", async (_label, missing, charged, starts, hinted) => {
    const published = offer(true);
    serve(item(), { ...published, terms: { ...published.terms, ...missing } });
    render(<CompanyJob />);
    const form = await screen.findByRole("form", { name: "Your response" });
    fireEvent.click(within(form).getByLabelText("Apply", { exact: true }));
    const charge = within(form).getByLabelText("How you charge");
    const start = within(form).getAllByLabelText("Earliest start")[0];
    const line = await within(form).findByText(`${hinted} is filled in from your deployment offer. Change it for this job if you need to.`);
    expect(line).toHaveAttribute("id", "company-from-offer-hint");
    expect(within(form).queryByText(FROM_YOUR_OFFER)).toBeNull();
    expect(selected(charge)).toBe(charged);
    expect(selected(start)).toBe(starts);
    for (const [label, select] of [["How you charge", charge], ["Earliest start", start]] as const)
      expect(select.getAttribute("aria-describedby")).toBe(label === hinted ? "company-from-offer-hint" : null);
  });

  it("starts How you charge and Earliest start from the offer, says so, and sends what the company leaves or changes", async () => {
    serve(item(), offer(true));
    render(<CompanyJob />);
    const form = await screen.findByRole("form", { name: "Your response" });
    fireEvent.click(within(form).getByLabelText("Apply", { exact: true }));
    const charge = within(form).getByLabelText("How you charge");
    await waitFor(() => expect(selected(charge)).toBe("Monthly subscription"));
    const start = within(form).getAllByLabelText("Earliest start")[0];
    expect(selected(start)).toBe("In 1–3 months");
    expect(within(form).getByText(FROM_YOUR_OFFER)).toBeVisible();
    expect(charge).toHaveAccessibleDescription(FROM_YOUR_OFFER);
    // Still the company's own: changed for this job, and sent as changed.
    fireEvent.change(start, { target: { value: "within_month" } });
    expect(selected(start)).toBe("Within a month");
    fireEvent.change(within(form).getByRole("textbox", { name: "How would you handle this job?" }), { target: { value: "Two picking arms on the line." } });
    fireEvent.click(within(form).getByRole("button", { name: "Send" }));
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]).toMatchObject({ state: "interested", inputs: "Two picking arms on the line.",
      details: { chargeModel: "subscription", startWindow: "within_month" } });
  });

  it("starts from nothing when the offer is paused or there is none", async () => {
    for (const ownOffer of [offer(false), null]) {
      serve(item(), ownOffer);
      const { unmount } = render(<CompanyJob />);
      const form = await screen.findByRole("form", { name: "Your response" });
      fireEvent.click(within(form).getByLabelText("Apply", { exact: true }));
      await new Promise(resolve => setTimeout(resolve, 20));
      expect(selected(within(form).getByLabelText("How you charge"))).toBe("Not specified");
      expect(selected(within(form).getAllByLabelText("Earliest start")[0])).toBe("Not specified");
      expect(within(form).queryByText(FROM_YOUR_OFFER)).toBeNull();
      unmount();
    }
  });

  it("starts from the offer that fits this job, as the banner shows it, without reading offer 1", async () => {
    const fitting = { ...offer(true).terms, earliestStart: "within_month", afterPilot: "per_hour" };
    serve(item({ pilotOfferFit: { terms: fitting as never } }), offer(true));
    render(<CompanyJob />);
    const form = await screen.findByRole("form", { name: "Your response" });
    fireEvent.click(within(form).getByLabelText("Apply", { exact: true }));
    await waitFor(() => expect(selected(within(form).getByLabelText("How you charge"))).toBe("Per hour of work"));
    expect(selected(within(form).getAllByLabelText("Earliest start")[0])).toBe("Within a month");
    expect(vi.mocked(fetch).mock.calls.filter(([url]) => String(url).startsWith("/api/site-worlds/pilot-offer"))).toHaveLength(0);
  });

  it("with no offer fitting the job, fills in only when exactly one offer is published, whichever it is", async () => {
    const second = { ...offer(true), terms: { ...offer(true).terms, afterPilot: "per_hour" } };
    for (const [published, charged] of [[[false, true], "Per hour of work"], [[true, true], "Not specified"]] as const) {
      vi.stubGlobal("fetch", vi.fn(async (url: string) => ({ ok: true, status: 200, json: async () => url.startsWith("/api/site-worlds/pilot-offer")
        ? { offer: url.endsWith("?offer=2") ? second : offer(published[0]), offers: published.map((on, at) => ({ index: at + 1, published: on, kinds: [] })) }
        : { item: item() } })));
      const { unmount } = render(<CompanyJob />);
      const form = await screen.findByRole("form", { name: "Your response" });
      fireEvent.click(within(form).getByLabelText("Apply", { exact: true }));
      await new Promise(resolve => setTimeout(resolve, 30));
      expect(selected(within(form).getByLabelText("How you charge"))).toBe(charged);
      unmount();
    }
  });

  it("never replaces what an earlier answer gave", async () => {
    serve(item({ myAnswer: { state: "interested", inputs: "We stack cartons.", details: { chargeModel: "per_hour" },
      updatedAtIso: "2026-11-27T10:00:00.000Z", statementVersion: COMPANY_RESPONSE_STATEMENT_VERSION } }), offer(true));
    render(<CompanyJob />);
    const form = await screen.findByRole("form", { name: "Your response" });
    await waitFor(() => expect(selected(within(form).getAllByLabelText("Earliest start")[0])).toBe("In 1–3 months"));
    expect(selected(within(form).getByLabelText("How you charge"))).toBe("Per hour of work");
  });
});
