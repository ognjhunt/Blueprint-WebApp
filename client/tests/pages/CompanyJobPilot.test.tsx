import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CompanyJobPage } from "@/types/taskBrowse";
import { COMPANY_RESPONSE_STATEMENT, COMPANY_RESPONSE_STATEMENT_VERSION } from "@/lib/companyResponses";
import { PILOT_OFFER_STATEMENT, PILOT_OFFER_STATEMENT_3, PILOT_OFFER_STATEMENT_3_VERSION, PILOT_OFFER_STATEMENT_VERSION, PILOT_SHEET_FOOTER,
  setAutoIntroduceOfferedForTests } from "@/lib/pilotOffers";

/** The company's side of a pilot offer (owner, 2026-11-28): the site's request on the job page, and the offer's form. */
const auth = vi.hoisted(() => ({ loading: false, currentUser: { uid: "u1", email: "team@example.test" } as null | { uid: string; email: string } }));
vi.mock("@/contexts/AuthContext", () => ({ useOptionalAuth: () => auth, useAuth: () => auth }));
vi.mock("@/lib/firebaseAuthHeaders", () => ({ withFirebaseAuthHeaders: async (user: unknown, headers: Record<string, string> = {}) =>
  user ? { ...headers, Authorization: "Bearer test-token" } : headers }));
vi.mock("@/lib/csrf", () => ({ withCsrfHeader: async (headers: Record<string, string>) => ({ ...headers, "X-CSRF-Token": "local-test" }) }));
vi.mock("wouter", () => ({ useParams: () => ({ jobId: "job-1" }), Link: ({ href, children, className }: { href: string; children: unknown; className?: string }) =>
  <a href={href} className={className}>{children as never}</a> }));
vi.mock("@/components/blueprint/app/AppShell", () => ({ AppShell: ({ children }: { children: unknown }) => <main>{children as never}</main> }));

const { default: CompanyJob } = await import("@/pages/CompanyJob");
const { default: PilotOfferSettings, PILOT_FORM_SET_UP_INVALID } = await import("@/pages/PilotOfferSettings");

const TERMS = { weeks: 6, sitePays: { kind: "nothing" as const }, siteProvides: ["power" as const], earliestStart: "within_month" as const,
  afterPilot: "undecided" as const };
const item = (overrides: Partial<CompanyJobPage> = {}): CompanyJobPage => ({
  schemaVersion: "company_job_page.v1", id: "job-1", title: "Carton palletizing opportunity", taskFamily: "Pallet handling",
  headline: "Stack cartons on pallets", headlineFacts: [], fitSummary: [], simulationStatus: null, visitMustConfirm: [], aboutSite: [],
  publishedAtIso: "2026-11-12T10:00:00.000Z", sentence: "Stack cartons onto the pallet.", jobFacts: [], country: "United States",
  video: { state: "preparing" }, simulation: { state: "not_finished" }, simulationDownload: { state: "not_finished" }, myAnswer: null,
  packetFacts: null, responseStatement: { version: COMPANY_RESPONSE_STATEMENT_VERSION, text: COMPANY_RESPONSE_STATEMENT }, ...overrides });
const fetchMock = vi.fn();
beforeEach(() => { fetchMock.mockReset(); vi.stubGlobal("fetch", fetchMock); setAutoIntroduceOfferedForTests(true); });

describe("the site's request on the company's job page", () => {
  it("shows the request with the company's own terms, and Confirm sends an Apply under the response line", async () => {
    const requested = item({ pilotRequest: { state: "requested", requestedAtIso: "2026-11-27T10:00:00.000Z", terms: TERMS } });
    fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ item: requested }) })
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ ok: true, introduced: true }) })
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ item: item({ pilotRequest: { state: "confirmed",
        requestedAtIso: "2026-11-27T10:00:00.000Z", terms: TERMS } }) }) });
    render(<CompanyJob />);
    const banner = await screen.findByRole("region", { name: "Your deployment offer" });
    expect(within(banner).getByRole("heading", { name: "The site asked for your deployment offer." })).toBeVisible();
    expect(within(banner).getByText("Your terms when it asked, Nov 27, 2026")).toBeVisible();
    // The company reads its own terms as tiles, about the site: "Site pays", never the site's "Cost to you".
    const terms = within(banner).getByRole("group", { name: "Your terms" });
    const tiles = [...terms.querySelectorAll("dl > div")].map(tile => [tile.querySelector("dt")!.textContent, tile.querySelector("dd")!.textContent]);
    expect(tiles).toEqual([["First stage", "6 weeks"], ["Site pays", "Nothing"], ["Earliest start", "Within a month"], ["After that", "Not decided yet"]]);
    expect(within(within(terms).getByRole("list", { name: "Site provides" })).getAllByRole("listitem").map(item => item.textContent)).toEqual(["Power"]);
    expect(within(banner).queryByText(/^Cost to you|^You provide/)).toBeNull();
    for (const icon of banner.querySelectorAll("svg")) expect(icon).toHaveAttribute("aria-hidden", "true");
    const button = within(banner).getByRole("button", { name: "Confirm" });
    expect(button).toHaveAccessibleDescription(COMPANY_RESPONSE_STATEMENT);
    fireEvent.click(button);
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(3));
    const [url, init] = fetchMock.mock.calls[1] as [string, RequestInit];
    expect(url).toBe("/api/site-worlds/jobs/job-1/pilot-request");
    expect(JSON.parse(String(init.body))).toEqual({ decision: "confirm", statementVersion: COMPANY_RESPONSE_STATEMENT_VERSION });
    expect(await screen.findByText("Confirmed. We are emailing you and the site each other's contact details.")).toBeVisible();
    expect(screen.queryByRole("button", { name: "Confirm" })).toBeNull();
  });

  it("says why an introduction was not made, and that the application stands", async () => {
    fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ item: item({ pilotRequest: { state: "refused",
      requestedAtIso: "2026-11-27T10:00:00.000Z", terms: TERMS, refusal: "statement_not_current" } }) }) });
    render(<CompanyJob />);
    expect(await screen.findByText("Your application is saved, but your agreement to meet did not go through. The site's details changed after it "
      + "asked, so it has to accept you again. The site can still accept your application.")).toBeVisible();
    expect(screen.queryByRole("button", { name: "Confirm" })).toBeNull();
  });

  it("shows the pilot sheet after the introduction", async () => {
    fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ item: item({
      pilotRequest: { state: "confirmed", requestedAtIso: "2026-11-27T10:00:00.000Z", terms: TERMS, introducedAtIso: "2026-11-28T10:00:00.000Z" },
      pilotSheet: { sentence: "Stack cartons onto the pallet.", done: "Every carton square.", terms: TERMS, requestedAtIso: "2026-11-27T10:00:00.000Z" } }) }) });
    render(<CompanyJob />);
    // Folded under its heading, closed until opened (owner, 2026-11-28).
    const sheet = await screen.findByRole("group", { name: "Deployment sheet" });
    expect(within(sheet).getByText("“Every carton square.”")).not.toBeVisible();
    fireEvent.click(within(sheet).getByText("Deployment sheet", { selector: "summary" }));
    expect(within(sheet).getByText("“Every carton square.”")).toBeVisible();
    expect(within(sheet).getByText(PILOT_SHEET_FOOTER)).toBeVisible();
    // The sheet holds the terms as of the request, in words both sides read; the banner does not show them a second time.
    const terms = within(sheet).getByRole("group", { name: "The company's terms" });
    expect(within(terms).getByText("Site pays")).toBeVisible();
    expect(within(terms).getByText("Nothing")).toBeVisible();
    expect(screen.getAllByText("6 weeks")).toHaveLength(1);
    expect(screen.getByText("Agreed to meet on Nov 28, 2026. We emailed you and the site each other's contact details.")).toBeVisible();
  });

  it("shows no banner when the site has not asked", async () => {
    fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ item: item() }) });
    render(<CompanyJob />);
    await screen.findByRole("heading", { name: "Stack cartons on pallets" });
    expect(screen.queryByRole("region", { name: "Your deployment offer" })).toBeNull();
  });
});

describe("the company's own offer on a job that fits it (Part 1)", () => {
  it("fits, nothing sent: its terms as tiles, Send my offer under the response line, and the form below", async () => {
    fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ item: item({ pilotOfferFit: { terms: TERMS } }) }) })
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ ok: true, offeredAtIso: "2026-11-28T10:00:00.000Z" }) })
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ item: item({ pilotRequest: { state: "offered", origin: "company",
        offeredAtIso: "2026-11-28T10:00:00.000Z", terms: TERMS } }) }) });
    render(<CompanyJob />);
    const banner = await screen.findByRole("region", { name: "Your deployment offer" });
    expect(within(banner).getByRole("heading", { name: "This job fits your deployment offer." })).toBeVisible();
    expect(within(banner).getByRole("group", { name: "Your terms" })).toBeVisible();
    expect(within(banner).getByText("Or answer below.")).toBeVisible();
    for (const icon of banner.querySelectorAll("svg")) expect(icon).toHaveAttribute("aria-hidden", "true");
    const button = within(banner).getByRole("button", { name: "Send my offer" });
    expect(button).toHaveAccessibleDescription(COMPANY_RESPONSE_STATEMENT);
    fireEvent.click(button);
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(3));
    const [url, init] = fetchMock.mock.calls[1] as [string, RequestInit];
    expect(url).toBe("/api/site-worlds/jobs/job-1/pilot-request");
    expect(JSON.parse(String(init.body))).toEqual({ decision: "offer", statementVersion: COMPANY_RESPONSE_STATEMENT_VERSION });
    // Offered: the line, the terms as sent, and no button.
    expect(await screen.findByRole("heading", { name: "You sent your offer." })).toBeVisible();
    expect(screen.getByText("Sent Nov 28, 2026. Waiting for the site.")).toBeVisible();
    expect(screen.getByRole("group", { name: "Your terms" })).toBeVisible();
    expect(screen.queryByRole("button", { name: "Send my offer" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Confirm" })).toBeNull();
  });

  it("introduced after the site accepted: the short line and the sheet", async () => {
    fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ item: item({
      pilotRequest: { state: "confirmed", origin: "company", offeredAtIso: "2026-11-27T10:00:00.000Z", requestedAtIso: "2026-11-28T09:00:00.000Z",
        terms: TERMS, introducedAtIso: "2026-11-28T10:00:00.000Z" },
      pilotSheet: { sentence: "Stack cartons onto the pallet.", done: null, terms: TERMS, requestedAtIso: "2026-11-28T09:00:00.000Z" } }) }) });
    render(<CompanyJob />);
    expect(await screen.findByText("Agreed to meet on Nov 28, 2026. We emailed you and the site each other's contact details.")).toBeVisible();
    expect(within(screen.getByRole("group", { name: "Deployment sheet" })).getByText("Deployment sheet", { selector: "summary" })).toBeVisible();
    expect(screen.queryByRole("button", { name: /Send my offer|Confirm/ })).toBeNull();
  });

  it("says a refusal in the route's own sentence", async () => {
    fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ item: item({ pilotOfferFit: { terms: TERMS } }) }) })
      .mockResolvedValueOnce({ ok: false, status: 409, json: async () => ({ reason: "offer_does_not_fit",
        error: "This job does not fit your deployment offer." }) });
    render(<CompanyJob />);
    fireEvent.click(await screen.findByRole("button", { name: "Send my offer" }));
    expect(await screen.findByText("This job does not fit your deployment offer.")).toBeVisible();
  });
});

describe("the company's own terms in the units it charges in (an option for the owner, 2026-12-06)", () => {
  it("shows its robots' rates, minimum and set-up on the job that fits, as \"Site pays\"", async () => {
    const terms = { ...TERMS, sitePays: { kind: "by_robot" as const, setUp: 10_000 },
      fleet: [{ name: "Digit", maker: "Agility Robotics", kind: "humanoid" as const, rates: { day: 120, week: 700 }, minDays: 5 }] };
    fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ item: item({ pilotOfferFit: { terms } }) }) });
    render(<CompanyJob />);
    const banner = await screen.findByRole("region", { name: "Your deployment offer" });
    const group = within(banner).getByRole("group", { name: "Your terms" });
    expect(group).toHaveTextContent("Site paysRates per robotOne-time set-up: $10,000");
    expect(within(group).getByRole("list", { name: "Your robots" })).toHaveTextContent("DigitAgility Robotics · Humanoid$120 a day · $700 a weekMinimum 5 days");
  });

  it("shows a per-item range with its set-up", async () => {
    const terms = { ...TERMS, sitePays: { kind: "per_item" as const, low: 0.05, high: 0.12, setUp: 10_000 } };
    fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ item: item({ pilotOfferFit: { terms } }) }) });
    render(<CompanyJob />);
    const banner = await screen.findByRole("region", { name: "Your deployment offer" });
    expect(within(banner).getByRole("group", { name: "Your terms" })).toHaveTextContent("Site pays$0.05 to $0.12 per itemOne-time set-up: $10,000");
  });
});

describe("the company's line for an introduction that was not made", () => {
  it("says the site can still accept only when it can", async () => {
    const { pilotCompanyRefusedLine } = await import("@/lib/pilotOffers");
    expect(pilotCompanyRefusedLine("company_email_failed")).toMatch(/The site can still accept your application\.$/);
    expect(pilotCompanyRefusedLine("company_not_approved", true)).not.toMatch(/The site can still accept/);
    expect(pilotCompanyRefusedLine("company_not_approved", true)).toMatch(/^Your application is saved, but your agreement to meet did not go through\. .+\.$/);
  });
});

describe("the company's pilot offer form", () => {
  it("publishes an offer under the statement it shows", async () => {
    fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ offer: null,
      statement: { version: PILOT_OFFER_STATEMENT_VERSION, text: PILOT_OFFER_STATEMENT } }) })
      .mockImplementationOnce(async (_url: string, init: RequestInit) => ({ ok: true, status: 200, json: async () => ({ ok: true,
        offer: { ...JSON.parse(String(init.body)), revision: "r", updatedAtIso: "2026-11-28T10:00:00.000Z" } }) }));
    render(<PilotOfferSettings />);
    expect(await screen.findByText("You have no deployment offer yet.")).toBeVisible();
    expect(screen.getByText(PILOT_OFFER_STATEMENT)).toBeVisible();
    fireEvent.click(screen.getByRole("checkbox", { name: "Palletizing" }));
    fireEvent.change(screen.getByRole("textbox", { name: /Heaviest item/ }), { target: { value: "25" } });
    fireEvent.click(screen.getByRole("radio", { name: "A one-time amount" }));
    fireEvent.change(screen.getByRole("textbox", { name: "From, in US dollars" }), { target: { value: "5,000" } });
    fireEvent.change(screen.getByRole("textbox", { name: "To, in US dollars" }), { target: { value: "8000" } });
    fireEvent.click(screen.getByRole("button", { name: "Publish" }));
    expect(await screen.findByText("Your deployment offer is published.")).toBeVisible();
    const [url, init] = fetchMock.mock.calls[1] as [string, RequestInit];
    expect(url).toBe("/api/site-worlds/pilot-offer");
    expect(init.method).toBe("PUT");
    expect(JSON.parse(String(init.body))).toEqual({ published: true, kinds: ["palletizing"],
      // Nothing assumed (first-yes design, 2026-12-14): where, the weeks and the earliest start left unstated.
      limits: { maxKg: 25, maxSide: null, minHours: null, states: "not_stated" },
      terms: { sitePays: { kind: "once", low: 5000, high: 8000 }, siteProvides: [], afterPilot: "undecided" },
      statementVersion: PILOT_OFFER_STATEMENT_VERSION, autoIntroduce: false, bookingUrl: null });
    expect(screen.getByRole("button", { name: "Pause the offer" })).toBeVisible();
  });

  // An option for the owner, 2026-12-06: per item beside the first three, a one-time set-up beside any way but nothing, all
  // under "Charge another way" beneath the robots ("just copy the ui/ux of how robowork does it").
  const startOffer = async (version = PILOT_OFFER_STATEMENT_3_VERSION, text = PILOT_OFFER_STATEMENT_3) => {
    fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ offer: null, statement: { version, text } }) })
      .mockImplementationOnce(async (_url: string, init: RequestInit) => ({ ok: true, status: 200, json: async () => ({ ok: true,
        offer: { ...JSON.parse(String(init.body)), revision: "r", updatedAtIso: "2026-11-28T10:00:00.000Z" } }) }));
    render(<PilotOfferSettings />);
    fireEvent.click(await screen.findByRole("checkbox", { name: "Palletizing" }));
  };
  const sentPays = () => JSON.parse(String((fetchMock.mock.calls[1] as [string, RequestInit])[1].body)).terms.sitePays;

  it("folds the other ways beneath the robots, the robots' rates first, and sends a per-item range with its set-up", async () => {
    await startOffer();
    const fold = document.querySelector("details#charge-another-way")!;
    expect(fold).not.toHaveAttribute("open");
    expect(fold.querySelector("summary")).toHaveTextContent("Charge another way");
    const ways = within(screen.getByRole("group", { name: "What the site pays for the first stage" })).getAllByRole("radio");
    expect(ways.map(way => way.closest("label")!.textContent!.trim())).toEqual(["Use my robots' rates above", "Nothing", "A one-time amount",
      "An amount each month", "An amount per item (a pick, a meal, a folded piece)"]);
    // Not chosen yet (first-yes design, 2026-12-14): no way is checked.
    for (const way of ways) expect(way).not.toBeChecked();
    fireEvent.click(screen.getByRole("radio", { name: "An amount per item (a pick, a meal, a folded piece)" }));
    fireEvent.change(screen.getByRole("textbox", { name: "From, in US dollars" }), { target: { value: "0.05" } });
    fireEvent.change(screen.getByRole("textbox", { name: "To, in US dollars" }), { target: { value: "0.12" } });
    fireEvent.change(screen.getByRole("textbox", { name: "One-time set-up, in US dollars (optional)" }), { target: { value: "10,000" } });
    fireEvent.click(screen.getByRole("button", { name: "Publish" }));
    expect(await screen.findByText("Your deployment offer is published.")).toBeVisible();
    expect(sentPays()).toEqual({ kind: "per_item", low: 0.05, high: 0.12, setUp: 10000 });
    // Read back from what the server saved, the fold open on the way chosen.
    expect(screen.getByRole("radio", { name: "An amount per item (a pick, a meal, a folded piece)" })).toBeChecked();
    expect(document.querySelector("details#charge-another-way")).toHaveAttribute("open");
    expect(screen.getByRole("textbox", { name: "One-time set-up, in US dollars (optional)" })).toHaveValue("10000");
  });

  // First-yes design, 2026-12-14: unstated is "Determined after reviewing the job", never Free; Nothing only when picked.
  it("sends not stated with no way picked and no rate, and Nothing only when Nothing is picked, with robots listed or not", async () => {
    await startOffer();
    fireEvent.click(screen.getByRole("button", { name: "Publish" }));
    expect(await screen.findByText("Your deployment offer is published.")).toBeVisible();
    expect(sentPays()).toEqual({ kind: "after_review" });
    for (const way of within(screen.getByRole("group", { name: "What the site pays for the first stage" })).getAllByRole("radio"))
      expect(way).not.toBeChecked();
    cleanup(); fetchMock.mockReset();
    await startOffer();
    fireEvent.click(screen.getByRole("radio", { name: "Use my robots' rates above" }));
    fireEvent.click(screen.getByRole("button", { name: "Publish" }));
    expect(await screen.findByText("Your deployment offer is published.")).toBeVisible();
    expect(sentPays()).toEqual({ kind: "after_review" });
    cleanup(); fetchMock.mockReset();
    // Under the first statement no robots are listed: no way checked, and Nothing only as picked.
    await startOffer(PILOT_OFFER_STATEMENT_VERSION, PILOT_OFFER_STATEMENT);
    const ways = within(screen.getByRole("group", { name: "What the site pays for the first stage" })).getAllByRole("radio");
    expect(ways.map(way => way.closest("label")!.textContent!.trim())[0]).toBe("Nothing");
    for (const way of ways) expect(way).not.toBeChecked();
    fireEvent.click(screen.getByRole("radio", { name: "Nothing" }));
    fireEvent.click(screen.getByRole("button", { name: "Publish" }));
    expect(await screen.findByText("Your deployment offer is published.")).toBeVisible();
    expect(sentPays()).toEqual({ kind: "nothing" });
    // Read back: the company's own Nothing stays picked.
    expect(screen.getByRole("radio", { name: "Nothing" })).toBeChecked();
  });

  it("sends nothing and says what to fix for a set-up the rule does not take", async () => {
    await startOffer();
    fireEvent.click(screen.getByRole("radio", { name: "A one-time amount" }));
    fireEvent.change(screen.getByRole("textbox", { name: "From, in US dollars" }), { target: { value: "5000" } });
    fireEvent.change(screen.getByRole("textbox", { name: "One-time set-up, in US dollars (optional)" }), { target: { value: "20,000,000" } });
    fireEvent.click(screen.getByRole("button", { name: "Publish" }));
    expect(await screen.findByText(PILOT_FORM_SET_UP_INVALID)).toBeVisible();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  // Owner, 2026-11-28 (Part A): one switch, off by default; while on, the company's response line under it, word for word.
  it("with Agree to meet as soon as a site asks not offered: no switch on the form, and no choice sent", async () => {
    setAutoIntroduceOfferedForTests(false);
    fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ offer: null,
      statement: { version: PILOT_OFFER_STATEMENT_VERSION, text: PILOT_OFFER_STATEMENT } }) })
      .mockImplementationOnce(async (_url: string, init: RequestInit) => ({ ok: true, status: 200, json: async () => ({ ok: true,
        offer: { ...JSON.parse(String(init.body)), revision: "r", updatedAtIso: "2026-11-28T10:00:00.000Z" } }) }));
    render(<PilotOfferSettings />);
    fireEvent.click(await screen.findByRole("checkbox", { name: "Palletizing" }));
    expect(screen.queryByRole("switch", { name: /as soon as a site asks/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Publish" }));
    expect(await screen.findByText("Your deployment offer is published.")).toBeVisible();
    const body = JSON.parse(String((fetchMock.mock.calls[1] as [string, RequestInit])[1].body));
    expect(body).not.toHaveProperty("autoIntroduce");
    expect(body).not.toHaveProperty("autoIntroduceStatementVersion");
  });

  it("offers Agree to meet as soon as a site asks, off by default, and sends its version only while it is on, with the response line under it", async () => {
    fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ offer: null,
      statement: { version: PILOT_OFFER_STATEMENT_VERSION, text: PILOT_OFFER_STATEMENT } }) })
      .mockImplementationOnce(async (_url: string, init: RequestInit) => ({ ok: true, status: 200, json: async () => ({ ok: true,
        offer: { ...JSON.parse(String(init.body)), revision: "r", updatedAtIso: "2026-11-28T10:00:00.000Z" } }) }));
    render(<PilotOfferSettings />);
    const toggle = await screen.findByRole("switch", { name: "Agree to meet as soon as a site asks" });
    // Right under "Jobs you take", never folded (owner, 2026-12-02): seen without opening anything.
    expect(toggle).toBeVisible();
    expect(toggle.closest("details")).toBeNull();
    expect(toggle).not.toBeChecked();
    expect(screen.queryByText(COMPANY_RESPONSE_STATEMENT)).toBeNull();
    fireEvent.click(toggle);
    expect(toggle).toBeChecked();
    expect(screen.getByText(COMPANY_RESPONSE_STATEMENT)).toBeVisible();
    expect(toggle).toHaveAccessibleDescription(COMPANY_RESPONSE_STATEMENT);
    fireEvent.click(screen.getByRole("checkbox", { name: "Palletizing" }));
    fireEvent.click(screen.getByRole("button", { name: "Publish" }));
    expect(await screen.findByText("Your deployment offer is published.")).toBeVisible();
    const body = JSON.parse(String((fetchMock.mock.calls[1] as [string, RequestInit])[1].body));
    // The label over the shorter response line (owner, 2026-12-01), which the form shows under the switch.
    expect(body).toMatchObject({ autoIntroduce: true, autoIntroduceStatementVersion: "agree-to-meet-switch-2026-12-01.2" });
    expect(COMPANY_RESPONSE_STATEMENT).toBe("The site sees your name, website and any estimate (an estimate, not a quote). If you apply and the site accepts, you each get the other's contact details.");
    // Read back on, it stays on.
    expect(screen.getByRole("switch", { name: "Agree to meet as soon as a site asks" })).toBeChecked();
  });

  // Owner, 2026-12-02 (remove friction): a changed offer never stops the switch silently.
  describe("Keep agreeing to meet as soon as a site asks", () => {
    const ON = { kinds: ["palletizing"], limits: { maxKg: null, maxSide: null, minHours: null, states: "all_us" }, terms: TERMS,
      published: true, revision: "r1", statementVersion: PILOT_OFFER_STATEMENT_VERSION, updatedAtIso: "2026-11-28T10:00:00.000Z",
      autoIntroduce: true, autoIntroduceActs: true, bookingUrl: null };
    const loads = (offer: Record<string, unknown>) => fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ offer,
      statement: { version: PILOT_OFFER_STATEMENT_VERSION, text: PILOT_OFFER_STATEMENT } }) })
      .mockImplementationOnce(async (_url: string, init: RequestInit) => {
        const sent = JSON.parse(String(init.body));
        return { ok: true, status: 200, json: async () => ({ ok: true, offer: { ...sent, revision: "r2", updatedAtIso: "2026-12-02T10:00:00.000Z",
          autoIntroduce: sent.autoIntroduce === true, ...(sent.autoIntroduce ? { autoIntroduceActs: true } : {}) } }) };
      });
    const sent = () => JSON.parse(String((fetchMock.mock.calls[1] as [string, RequestInit])[1].body));
    const keep = () => screen.queryByRole("checkbox", { name: "Keep agreeing to meet as soon as a site asks" });

    it("is not asked while the offer is unchanged and its agreement acts", async () => {
      loads(ON);
      render(<PilotOfferSettings />);
      expect(await screen.findByRole("switch", { name: "Agree to meet as soon as a site asks" })).toBeChecked();
      expect(keep()).toBeNull();
    });

    it("is asked, checked, beside Save changes once the offer changes, and agrees again in the same save under the switch's version", async () => {
      loads(ON);
      render(<PilotOfferSettings />);
      fireEvent.click(await screen.findByRole("checkbox", { name: "Machine tending" }));
      const box = keep()!;
      expect(box).toBeChecked();
      expect(box).toHaveAccessibleDescription(COMPANY_RESPONSE_STATEMENT);
      expect(box.closest(".of-actions")).toContainElement(screen.getByRole("button", { name: "Save changes" }));
      fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
      expect(await screen.findByText("Saved.")).toBeVisible();
      expect(sent()).toMatchObject({ kinds: ["palletizing", "machine_tending"], autoIntroduce: true,
        autoIntroduceStatementVersion: "agree-to-meet-switch-2026-12-01.2" });
      expect(screen.getByRole("switch", { name: "Agree to meet as soon as a site asks" })).toBeChecked();
      expect(keep()).toBeNull();
    });

    it("unchecked, turns the switch off in the same save, and the page says so", async () => {
      loads(ON);
      render(<PilotOfferSettings />);
      fireEvent.click(await screen.findByRole("checkbox", { name: "Machine tending" }));
      fireEvent.click(keep()!);
      expect(keep()).not.toBeChecked();
      fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
      expect(await screen.findByText("Saved. \u201cAgree to meet as soon as a site asks\u201d is off now: a site that asks waits for your Confirm."))
        .toBeVisible();
      expect(sent()).toMatchObject({ autoIntroduce: false });
      expect(sent()).not.toHaveProperty("autoIntroduceStatementVersion");
      expect(screen.getByRole("switch", { name: "Agree to meet as soon as a site asks" })).not.toBeChecked();
    });

    it("is asked when the agreement on record no longer acts for the offer as it stands, so one save agrees again", async () => {
      loads({ ...ON, autoIntroduceActs: false });
      render(<PilotOfferSettings />);
      expect(await screen.findByRole("checkbox", { name: "Keep agreeing to meet as soon as a site asks" })).toBeChecked();
      fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
      expect(await screen.findByText("Saved.")).toBeVisible();
      expect(sent()).toMatchObject({ autoIntroduce: true, autoIntroduceStatementVersion: "agree-to-meet-switch-2026-12-01.2" });
    });

    it("is never asked while the switch is off", async () => {
      loads({ ...ON, autoIntroduce: false, autoIntroduceActs: undefined });
      render(<PilotOfferSettings />);
      fireEvent.click(await screen.findByRole("checkbox", { name: "Machine tending" }));
      expect(keep()).toBeNull();
    });
  });

  // Owner, 2026-11-28 (Part E): one optional field, checked by the same rule as the route's.
  it("takes a booking link on the company's own site or a calendar service, and refuses another before sending", async () => {
    fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ offer: null, website: "https://north.example",
      statement: { version: PILOT_OFFER_STATEMENT_VERSION, text: PILOT_OFFER_STATEMENT } }) })
      .mockImplementationOnce(async (_url: string, init: RequestInit) => ({ ok: true, status: 200, json: async () => ({ ok: true,
        offer: { ...JSON.parse(String(init.body)), revision: "r", updatedAtIso: "2026-11-28T10:00:00.000Z" } }) }));
    render(<PilotOfferSettings />);
    const field = await screen.findByRole("textbox", { name: "Booking link (optional)" });
    expect(field).toHaveAccessibleDescription("Your calendar page. A site sees it only after you both agree to meet.");
    fireEvent.click(screen.getByRole("checkbox", { name: "Palletizing" }));
    fireEvent.change(field, { target: { value: "https://south.example/meet" } });
    fireEvent.click(screen.getByRole("button", { name: "Publish" }));
    expect(await screen.findByText("Use an https link on your website or a calendar service.")).toBeVisible();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    fireEvent.change(field, { target: { value: "https://www.north.example/meet" } });
    fireEvent.click(screen.getByRole("button", { name: "Publish" }));
    expect(await screen.findByText("Your deployment offer is published.")).toBeVisible();
    expect(JSON.parse(String((fetchMock.mock.calls[1] as [string, RequestInit])[1].body))).toMatchObject({ bookingUrl: "https://www.north.example/meet" });
  });

  it("asks for a kind of job before it sends anything", async () => {
    fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ offer: null,
      statement: { version: PILOT_OFFER_STATEMENT_VERSION, text: PILOT_OFFER_STATEMENT } }) });
    render(<PilotOfferSettings />);
    fireEvent.click(await screen.findByRole("button", { name: "Publish" }));
    expect(await screen.findByText("Choose at least one kind of job you take.")).toBeVisible();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  // Owner, 2026-11-28: the company sees its own website icon as sites see it, loaded from Fullshift with its sign-in.
  it("shows the company's own icon from Fullshift with one short line while its offer is published, and none without a copy", async () => {
    const created = vi.fn(() => "blob:own-mark");
    const revoked = vi.fn();
    Object.assign(URL, { createObjectURL: created, revokeObjectURL: revoked });
    const published = { kinds: ["palletizing"], limits: { maxKg: null, maxSide: null, minHours: null, states: "all_us" }, terms: TERMS,
      published: true, revision: "r", statementVersion: PILOT_OFFER_STATEMENT_VERSION, updatedAtIso: "2026-11-28T10:00:00.000Z" };
    const read = (extra: Record<string, unknown>) => ({ ok: true, status: 200, json: async () => ({ offer: published,
      statement: { version: PILOT_OFFER_STATEMENT_VERSION, text: PILOT_OFFER_STATEMENT },
      company: { name: "North Robotics", website: "https://north.example" }, ...extra }) });
    const digest = "e".repeat(64);
    fetchMock.mockResolvedValueOnce(read({ mark: { digest } }))
      .mockResolvedValueOnce({ ok: true, status: 200, headers: new Headers({ "content-type": "image/png" }), blob: async () => new Blob(["png"]) });
    const { unmount } = render(<PilotOfferSettings />);
    expect(await screen.findByText("Sites see this icon from your website beside your offer.")).toBeVisible();
    const [url, init] = fetchMock.mock.calls[1] as [string, RequestInit];
    expect(url).toBe(`/api/site-worlds/pilot-offer/mark?v=${digest}`);
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer test-token");
    expect(document.querySelector(".of-company .company-mark img")).toHaveAttribute("src", "blob:own-mark");
    unmount();
    expect(revoked).toHaveBeenCalledWith("blob:own-mark");

    fetchMock.mockReset();
    fetchMock.mockResolvedValueOnce(read({}));
    render(<PilotOfferSettings />);
    expect(await screen.findByText("Your deployment offer is published.")).toBeVisible();
    expect(screen.queryByText("Sites see this icon from your website beside your offer.")).toBeNull();
    expect(document.querySelector(".of-company .company-mark img")).toBeNull();
    expect(document.querySelector(".of-company .company-mark")).toHaveAttribute("data-initials", "NR");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

// The answer on record is the page's newest: Confirm in the banner writes an Apply over the answer the form drew.
describe("what you sent, after the banner's press writes a new answer", () => {
  const terms = { state: "requested" as const, requestedAtIso: "2026-11-27T10:00:00.000Z", terms: TERMS };
  const earlier = { state: "needs_something" as const, inputs: "What do the cartons weigh?", updatedAtIso: "2026-11-20T10:00:00.000Z",
    statementVersion: COMPANY_RESPONSE_STATEMENT_VERSION };
  const applied = { state: "interested" as const, inputs: "Our deployment offer.", updatedAtIso: "2026-11-27T11:00:00.000Z",
    statementVersion: COMPANY_RESPONSE_STATEMENT_VERSION };
  const answer = (body: unknown) => ({ ok: true, status: 200, json: async () => body });
  const confirm = async (before: CompanyJobPage, after: CompanyJobPage, typed?: string) => {
    window.sessionStorage.clear();
    fetchMock.mockResolvedValueOnce(answer({ item: before })).mockResolvedValueOnce(answer({ ok: true }))
      .mockResolvedValue(answer({ item: after }));
    render(<CompanyJob />);
    const banner = await screen.findByRole("region", { name: "Your deployment offer" });
    const form = screen.getByRole("form", { name: "Your response" });
    if (typed) fireEvent.change(within(form).getByRole("textbox", { name: "What details would help you decide?" }), { target: { value: typed } });
    fireEvent.click(within(banner).getByRole("button", { name: "Confirm" }));
    await screen.findByText("Confirmed. We are emailing you and the site each other's contact details.");
  };
  const introduced = { path: "pilot_request" as const, emailedAtIso: "2026-11-27T11:00:00.000Z" };
  const confirmed = (extra: Partial<CompanyJobPage> = {}) => item({ pilotRequest: { ...terms, state: "confirmed" }, myAnswer: applied, ...extra });

  it("shows the Apply once introduced, with no reload", async () => {
    await confirm(item({ pilotRequest: terms, myAnswer: earlier }), confirmed({ introduction: introduced as never }));
    const sent = screen.getByRole("region", { name: "What you sent" });
    await waitFor(() => expect(sent).toHaveTextContent("Our deployment offer."));
    expect(sent).not.toHaveTextContent("What do the cartons weigh?");
  });

  it("shows it over an answer saved on this page just before, whatever this computer's clock says", async () => {
    window.sessionStorage.clear();
    fetchMock.mockResolvedValueOnce(answer({ item: item({ pilotRequest: terms }) })).mockResolvedValueOnce(answer({ nextAction: "Saved." }))
      .mockResolvedValueOnce(answer({ ok: true })).mockResolvedValue(answer({ item: confirmed({ introduction: introduced as never }) }));
    render(<CompanyJob />);
    const form = await screen.findByRole("form", { name: "Your response" });
    fireEvent.click(within(form).getByLabelText("Need more details"));
    fireEvent.change(within(form).getByRole("textbox", { name: "What details would help you decide?" }), { target: { value: "Typed here." } });
    fireEvent.submit(form);
    await within(form).findByText("Saved.");
    fireEvent.click(screen.getByRole("button", { name: "Confirm" }));
    const sent = await screen.findByRole("region", { name: "What you sent" });
    await waitFor(() => expect(sent).toHaveTextContent("Our deployment offer."));
  });

  it("draws an untouched form from the new answer", async () => {
    await confirm(item({ pilotRequest: terms, myAnswer: earlier }), confirmed());
    const form = screen.getByRole("form", { name: "Your response" });
    await waitFor(() => expect(within(form).getByLabelText("Apply", { exact: true })).toBeChecked());
    expect(within(form).getByRole("textbox", { name: "How would you handle this job?" })).toHaveValue("Our deployment offer.");
  });

  it("keeps a note being typed when the page is read again", async () => {
    await confirm(item({ pilotRequest: terms, myAnswer: earlier }), confirmed(), "Half a note");
    const form = screen.getByRole("form", { name: "Your response" });
    expect(within(form).getByRole("textbox", { name: "What details would help you decide?" })).toHaveValue("Half a note");
    expect(within(form).getByLabelText("Need more details")).toBeChecked();
  });
});
