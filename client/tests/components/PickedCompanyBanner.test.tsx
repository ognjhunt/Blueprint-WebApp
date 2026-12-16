import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  PickedCompanyBanner, pickedAskedLine, pickedCodeLine, pickedNotAskedLine, pickedNotFitLine, pickedWaitingLine, requestIdOfJobToken,
} from "@/components/site/PickedCompanyBanner";
import { PICKED_COMPANY_KEY, readPickedCompany, writePickedCompany } from "@/lib/describedJob";
import type { SitePilotOffer, SitePilotOffers } from "@/lib/pilotOffers";

vi.mock("@/lib/csrf", () => ({ withCsrfHeader: async (headers: Record<string, string>) => ({ ...headers, "x-csrf-token": "t" }) }));

// owner, 2026-12-16: the company picked on the post page is asked on the job page once the job is listed.
const REQUEST_ID = "req-picked-1";
const tokenFor = (requestId: string) => `${btoa(JSON.stringify({ kind: "capture_upload", requestId })).replace(/=+$/, "")}.sig`;
const TOKEN = tokenFor(REQUEST_ID);
const SLUG = "c-11111111111111111111";
const REF = `p-${"b".repeat(32)}`;
const offer = (overrides: Partial<SitePilotOffer> = {}): SitePilotOffer => ({
  offerRef: REF, company: { name: "Company A", website: null }, unknown: [], companySlug: SLUG,
  offer: { kinds: ["packing_kitting"], limits: { maxKg: null, maxSide: null, minHours: null, states: "all_us" },
    terms: { weeks: 4, sitePays: { kind: "after_review" }, siteProvides: [], afterPilot: "subscription" } }, ...overrides });
const pilot = (offers: SitePilotOffer[], extra: Partial<SitePilotOffers> = {}): SitePilotOffers =>
  ({ offers, introductionStatementVersion: "introduction-request-2026-11-24", ...extra });
const banner = () => document.querySelector<HTMLElement>(".dj-picked-banner");
// The version of the sentence shown beside the button on the post page, kept with the pick.
const SHOWN = "introduction-request-2026-11-24";

describe("the company picked on the post page, on the job page", () => {
  beforeEach(() => { window.sessionStorage.clear(); writePickedCompany({ slug: SLUG, name: "Company A", requestId: REQUEST_ID, statementVersion: SHOWN }); });
  afterEach(() => vi.unstubAllGlobals());

  it("reads the job's request id from its link", () => {
    expect(requestIdOfJobToken(TOKEN)).toBe(REQUEST_ID);
    expect(requestIdOfJobToken("not-a-token")).toBeNull();
  });

  it("shows nothing on another job's page, and sends nothing", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    render(<PickedCompanyBanner token={tokenFor("another-job")} pilot={pilot([offer()])} />);
    await act(async () => {});
    expect(banner()).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("waits while the offers are not read or the job is not listed yet, and sends nothing", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const { rerender } = render(<PickedCompanyBanner token={TOKEN} pilot={undefined} />);
    await waitFor(() => expect(banner()).toHaveTextContent(pickedWaitingLine("Company A")));
    rerender(<PickedCompanyBanner token={TOKEN} pilot={pilot([offer()], { waitingForListing: true })} />);
    await act(async () => {});
    expect(banner()).toHaveTextContent(pickedWaitingLine("Company A"));
    expect(fetchMock).not.toHaveBeenCalled();
    expect(readPickedCompany()).not.toBeNull();
  });

  it("asks once, as the card's button does, then says so and forgets the pick", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ ok: true, requestedAtIso: "2026-12-16T10:00:00.000Z" }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const onChanged = vi.fn();
    const { rerender } = render(<PickedCompanyBanner token={TOKEN} pilot={pilot([offer({ revision: "a".repeat(64) })])} onChanged={onChanged} />);
    await waitFor(() => expect(banner()).toHaveTextContent(pickedAskedLine("Company A")));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(`/api/site-task-brief/${encodeURIComponent(TOKEN)}/pilot-requests`);
    expect(JSON.parse(String(init.body))).toEqual({ offerRef: REF, statementVersion: "introduction-request-2026-11-24", offerRevision: "a".repeat(64) });
    expect(window.sessionStorage.getItem(PICKED_COMPANY_KEY)).toBeNull();
    expect(onChanged).toHaveBeenCalled();
    // The page read again does not send it again.
    rerender(<PickedCompanyBanner token={TOKEN} pilot={pilot([offer()])} onChanged={onChanged} />);
    await act(async () => {});
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("asks for the emailed code when the press needs it, and asks once the code is right", async () => {
    let proven = false;
    const fetchMock = vi.fn(async (url: string) => {
      if (url.endsWith("/email-code")) { proven = true; return new Response(JSON.stringify({ ok: true }), { status: 200 }); }
      return proven ? new Response(JSON.stringify({ ok: true, requestedAtIso: "2026-12-16T10:00:00.000Z" }), { status: 200 })
        : new Response(JSON.stringify({ ok: false, code: "site_proof_required" }), { status: 403 });
    });
    vi.stubGlobal("fetch", fetchMock);
    render(<PickedCompanyBanner token={TOKEN} pilot={pilot([offer()])} />);
    await waitFor(() => expect(banner()).toHaveTextContent(pickedCodeLine("Company A")), { timeout: 3000 });
    expect(readPickedCompany()).not.toBeNull();
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "123456" } });
    fireEvent.submit(screen.getByRole("textbox").closest("form")!);
    await waitFor(() => expect(banner()).toHaveTextContent(pickedAskedLine("Company A")));
    expect(fetchMock.mock.calls.filter(call => String(call[0]).endsWith("/pilot-requests"))).toHaveLength(2);
    expect(readPickedCompany()).toBeNull();
  });

  it("says the offer does not fit the job as posted, sends nothing and forgets the pick", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    render(<PickedCompanyBanner token={TOKEN} pilot={pilot([offer({ companySlug: "c-22222222222222222222" })])} />);
    await waitFor(() => expect(banner()).toHaveTextContent(pickedNotFitLine("Company A")));
    expect(fetchMock).not.toHaveBeenCalled();
    expect(readPickedCompany()).toBeNull();
  });

  it("presses once when the sentence the press records is the one shown on the post page", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ ok: true, requestedAtIso: "2026-12-16T10:00:00.000Z" }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    render(<PickedCompanyBanner token={TOKEN} pilot={pilot([offer()], { introductionStatementVersion: SHOWN })} />);
    await waitFor(() => expect(banner()).toHaveTextContent(pickedAskedLine("Company A")));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(JSON.parse(String((fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].body)).statementVersion).toBe(SHOWN);
  });

  it("does not press when the job page would record another sentence, and says the site can ask from the offers", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    render(<PickedCompanyBanner token={TOKEN} pilot={pilot([offer()], { introductionStatementVersion: "introduction-request-2026-11-12" })} />);
    await waitFor(() => expect(banner()).toHaveTextContent(pickedNotAskedLine("Company A")));
    expect(fetchMock).not.toHaveBeenCalled();
    expect(readPickedCompany()).toBeNull();
  });

  it("does not press for a pick that kept no sentence version", async () => {
    window.sessionStorage.clear();
    writePickedCompany({ slug: SLUG, name: "Company A", requestId: REQUEST_ID });
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    render(<PickedCompanyBanner token={TOKEN} pilot={pilot([offer()])} />);
    await waitFor(() => expect(banner()).toHaveTextContent(pickedNotAskedLine("Company A")));
    expect(fetchMock).not.toHaveBeenCalled();
    expect(readPickedCompany()).toBeNull();
  });

  it("keeps a known sentence version with the pick and refuses an unknown one", () => {
    expect(readPickedCompany()).toEqual({ slug: SLUG, name: "Company A", requestId: REQUEST_ID, statementVersion: SHOWN });
    window.sessionStorage.clear();
    writePickedCompany({ slug: SLUG, name: "Company A", statementVersion: "made-up" });
    expect(readPickedCompany()).toBeNull();
  });
});

describe("the site's offer cards carry the company's public slug", () => {
  it("keeps a well-formed slug and drops anything else", async () => {
    const { sanitizeSitePilotOffers } = await import("@/lib/pilotOffers");
    const card = (companySlug: unknown) => ({ ...offer(), companySlug });
    expect(sanitizeSitePilotOffers(pilot([card(SLUG) as SitePilotOffer]))!.offers[0].companySlug).toBe(SLUG);
    expect(sanitizeSitePilotOffers(pilot([card("north-robotics") as SitePilotOffer]))!.offers[0]).not.toHaveProperty("companySlug");
    expect(sanitizeSitePilotOffers(pilot([card(undefined) as SitePilotOffer]))!.offers[0]).not.toHaveProperty("companySlug");
  });
});
