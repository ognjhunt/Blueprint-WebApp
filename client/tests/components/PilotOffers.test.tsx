import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ApplicantOffer, PilotOffers } from "@/components/site/PilotOffers";
import type { SitePilotOffer, SitePilotOffers } from "@/lib/pilotOffers";
import { PILOT_SHEET_FOOTER } from "@/lib/pilotOffers";
import { SITE_PROOF_REQUIRED } from "@/lib/siteIntroductions";

vi.mock("@/lib/csrf", () => ({ withCsrfHeader: async (headers: Record<string, string>) => ({ ...headers, "x-csrf-token": "t" }) }));

const REF = `p-${"b".repeat(32)}`;
const offer = (overrides: Partial<SitePilotOffer> = {}): SitePilotOffer => ({
  offerRef: REF, company: { name: "North Robotics", website: "https://north.example" }, unknown: [],
  offer: { kinds: ["palletizing"], limits: { maxKg: 25, maxSide: null, minHours: null, states: ["TX"] },
    terms: { weeks: 6, sitePays: { kind: "once", low: 5000, high: 8000 }, siteProvides: ["floor_space"], earliestStart: "within_month",
      afterPilot: "per_task" } }, ...overrides });
const pilot = (offers: SitePilotOffer[], version = "introduction-request-2026-11-24"): SitePilotOffers =>
  ({ offers, introductionStatementVersion: version });

describe("the site's pilot offers", () => {
  afterEach(() => vi.unstubAllGlobals());

  // Stress test 2026-11-29 (lane J): while no approved company can see jobs, the page said "No approved company can see
  // jobs yet." and, right under it, "Approved companies can still see your job and answer."
  it("does not say approved companies can see the job while none can", () => {
    render(<PilotOffers token="tok" pilot={pilot([])} noCompanyCanSee />);
    const section = screen.getByRole("region", { name: "Deployment offers that fit your job" });
    expect(section.textContent).toContain("No deployment offer fits your job on paper yet.");
    expect(section.textContent).not.toMatch(/can still see your job/);
  });

  it("says plainly when no offer fits on paper", () => {
    render(<PilotOffers token="tok" pilot={pilot([])} />);
    expect(screen.getByText("No deployment offer fits your job on paper yet. Approved companies can still see your job and answer.")).toBeVisible();
    expect(screen.queryByRole("button")).toBeNull();
  });

  // Owner, 2026-11-28 (Part A): a company that introduces as soon as a site asks carries a small tag; the button and its
  // sentence are unchanged, and the press reads as the introduction at once.
  it("tags an offer whose company agrees to meet at once, and reads Agreed to meet at once after the press", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ ok: true, requestedAtIso: "2026-11-28T10:00:00.000Z",
      introduced: true, introducedAtIso: "2026-11-28T10:00:01.000Z" }), { status: 200 })));
    const onChanged = vi.fn();
    render(<PilotOffers token="tok" pilot={pilot([offer({ introducesAtOnce: true }), offer({ offerRef: `p-${"c".repeat(32)}`,
      company: { name: "South Robotics", website: null } })])} onChanged={onChanged} />);
    const [north, south] = screen.getAllByRole("listitem").filter(item => item.classList.contains("pilot-offer"));
    expect(within(north).getByText("Agrees to meet at once")).toBeVisible();
    expect(within(north).getByText("Agrees to meet at once").querySelector("svg")).toHaveAttribute("aria-hidden", "true");
    expect(within(south).queryByText("Agrees to meet at once")).toBeNull();
    const button = within(north).getByRole("button", { name: "Ask to meet" });
    expect(button).toHaveAccessibleDescription("We give North Robotics your email address and the place you gave us, and give you theirs.");
    fireEvent.click(button);
    expect(await within(north).findByRole("status")).toHaveTextContent("Agreed to meet on Nov 28, 2026. Contact details are under Applicants.");
    // Spec 10: the company's name opens its page; the card has no press button left.
    expect(within(north).getAllByRole("button").map(button => button.textContent)).toEqual(["North Robotics"]);
    expect(onChanged).toHaveBeenCalled();
  });

  // Stress test 2026-11-29 (J-24): "Add your video to ask" and "Companies need to see the job before you ask." showed
  // only for a `needsVideo` flag the server no longer sends (a video is optional, owner 2026-11-29; it sends
  // `waitingForListing`, pinned in server/tests/pilot-offers.test.ts). A stray flag asks for no video.
  it("never asks for a video before asking a company, whatever the payload says", () => {
    render(<PilotOffers token="tok" pilot={{ ...pilot([offer({ unknown: ["job_type"] })]), needsVideo: true } as never} />);
    const region = screen.getByRole("region", { name: "Deployment offers that fit your job" });
    expect(within(region).getByRole("heading", { name: "North Robotics" })).toBeVisible();
    // An unknown kind of job is said, and never rules the offer out.
    expect(within(region).getByText("Kind of job not read yet. Takes palletizing.")).toBeVisible();
    expect(within(region).getByRole("button", { name: "Ask to meet" })).toBeVisible();
    expect(region).not.toHaveTextContent(/video/i);
    for (const icon of region.querySelectorAll("svg")) expect(icon).toHaveAttribute("aria-hidden", "true");
  });

  it("shows the company's name, website and terms at a glance, each open fact, and the introduction sentence under the button", () => {
    render(<PilotOffers token="tok" pilot={pilot([offer({ unknown: ["weight"] })])} />);
    const region = screen.getByRole("region", { name: "Deployment offers that fit your job" });
    expect(within(region).getByRole("heading", { name: "North Robotics" })).toBeVisible();
    // The website reads as its host and still opens the company's own address.
    expect(within(region).getByRole("link", { name: "north.example" })).toHaveAttribute("href", "https://north.example");
    // The terms are tiles: a short label and its value, never a sentence each (owner, 2026-11-28: fewer words).
    const terms = within(region).getByRole("group", { name: "North Robotics's terms" });
    const tiles = [...terms.querySelectorAll("dl > div")].map(tile => [tile.querySelector("dt")!.textContent, tile.querySelector("dd")!.textContent]);
    expect(tiles).toEqual([["First stage", "6 weeks"], ["Cost to you", "$5,000 to $8,000 in totalCompany's figure, not a quote"],
      ["Earliest start", "Within a month"], ["After that", "Per task or item"]]);
    expect(within(within(terms).getByRole("list", { name: "You provide" })).getAllByRole("listitem").map(item => item.textContent)).toEqual(["Floor space"]);
    // Every icon is decoration: the facts are in the text.
    for (const icon of region.querySelectorAll("svg")) expect(icon).toHaveAttribute("aria-hidden", "true");
    expect(within(within(region).getByRole("list", { name: "Not checked yet" })).getByText("Weight not given. Takes up to 25 kg.")).toBeVisible();
    const button = within(region).getByRole("button", { name: "Ask to meet" });
    expect(button).toHaveAccessibleDescription("We give North Robotics your email address and the place you gave us, and give you theirs.");
  });

  // Owner, 2026-12-01: the card "just doesn't look like good UI / not super professional with spacing and lines". One card:
  // a header row (mark, name, website), a facts grid with each label above its value and "Free" in the same type as the
  // other values, then a footer where the button's sentence, word for word, stays right beside the button.
  it("keeps the sentence that says what pressing shares next to its button, in the card's footer", () => {
    const free = offer({ offer: { ...offer().offer, terms: { ...offer().offer.terms, sitePays: { kind: "nothing" } } } });
    render(<PilotOffers token="tok" pilot={pilot([free])} />);
    const card = document.querySelector<HTMLElement>("li.pilot-offer")!;
    const head = card.querySelector<HTMLElement>(".jp-offer-head")!;
    expect(head.querySelector(".company-mark")).not.toBeNull();
    expect(within(head).getByRole("heading", { name: "North Robotics" })).toBeVisible();
    expect(within(head).getByRole("link", { name: "north.example" })).toBeVisible();
    // Labels above values: each term's label comes first, and "Free" is plain text like the others, never a tag.
    const terms = within(card).getByRole("group", { name: "North Robotics's terms" });
    expect(terms).toHaveClass("pilot-terms-grid");
    for (const tile of terms.querySelectorAll("dl > div")) {
      const [label, value] = [tile.querySelector("dt")!, tile.querySelector("dd")!];
      expect(Boolean(label.compareDocumentPosition(value) & Node.DOCUMENT_POSITION_FOLLOWING)).toBe(true);
    }
    const cost = [...terms.querySelectorAll("dl > div")].find(tile => tile.querySelector("dt")!.textContent === "Cost to you")!;
    expect(cost.querySelector("dd")!.textContent).toBe("Free");
    expect(cost.querySelector(".pilot-free-tag")).toBeNull();
    // The button and its sentence: siblings in the footer, the sentence straight after the button and describing it.
    const button = within(card).getByRole("button", { name: "Ask to meet" });
    const sentence = within(card).getByText("We give North Robotics your email address and the place you gave us, and give you theirs.");
    expect(button.closest(".jp-offer-foot")).not.toBeNull();
    expect(button.nextElementSibling).toBe(sentence);
    expect(button).toHaveAccessibleDescription(sentence.textContent!);
    // No chevron and no other icon beside the company's name.
    expect(within(head).getByRole("button", { name: "North Robotics" }).querySelector("svg")).toBeNull();
  });

  // Owner, 2026-11-28: "each one should have at least a thumbnail". The mark is the initials of the name beside it.
  it("gives each offer its company's mark, hidden from screen readers, with no image and no request", () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    render(<PilotOffers token="tok" pilot={pilot([offer(), offer({ offerRef: `p-${"c".repeat(32)}`, company: { name: "harbor automation", website: null } })])} />);
    const marks = [...document.querySelectorAll(".pilot-offer .company-mark")];
    expect(marks.map(mark => mark.getAttribute("data-initials"))).toEqual(["NR", "HA"]);
    for (const mark of marks) expect(mark).toHaveAttribute("aria-hidden", "true");
    expect(document.querySelector(".pilot-offer img")).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
    // A figure of the company's own is never shown without its note; Free is a tag.
    expect(screen.getAllByText("Company's figure, not a quote")).toHaveLength(2);
  });

  it("keeps the section to a few words: one short lead, one short note, no sentence per term", () => {
    render(<PilotOffers token="tok" pilot={pilot([offer()])} />);
    const region = screen.getByRole("region", { name: "Deployment offers that fit your job" });
    expect(within(region).getByText("Matched on paper to what you told us.")).toBeVisible();
    // AGENTS.md: a company's terms are its own, not a quote, and Blueprint does not check or guarantee them.
    expect(within(region).getByText("Each offer is the company's own, made before a site visit. Blueprint does not check or guarantee it.")).toBeVisible();
    // One offer with one thing to provide stays under 80 words, the heading and the button's sentence included (it was
    // over 100 as sentences).
    expect((region.textContent ?? "").split(/\s+/).filter(Boolean).length).toBeLessThan(80);
  });

  it("uses the job's own sentence, and sends its version with the opaque reference", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ ok: true, requestedAtIso: "2026-11-28T10:00:00.000Z" }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const onChanged = vi.fn();
    render(<PilotOffers token="tok/1" pilot={pilot([offer()], "introduction-request-2026-11-12")} onChanged={onChanged} />);
    expect(screen.getByRole("button", { name: "Ask to meet" }))
      .toHaveAccessibleDescription("We give North Robotics your name, address and contact details, and give you theirs.");
    fireEvent.click(screen.getByRole("button", { name: "Ask to meet" }));
    expect(await screen.findByText("Asked to meet on Nov 28, 2026. Waiting for the company.")).toBeVisible();
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("/api/site-task-brief/tok%2F1/pilot-requests");
    expect(JSON.parse(String(init.body))).toEqual({ offerRef: REF, statementVersion: "introduction-request-2026-11-12" });
    expect(onChanged).toHaveBeenCalled();
  });

  // Owner, 2026-11-30 (finding I-2): a browser that never opened a link we emailed for the job is refused before anything
  // is recorded, for "Ask to meet" and "Accept this offer" alike. The card says so under its button, keeps
  // the button, marks nothing as requested and does not read the job again.
  it.each([
    [undefined, "Ask to meet"],
    [{ state: "offered" as const, offeredAtIso: "2026-11-28T09:00:00.000Z", origin: "company" as const }, "Accept this offer"],
  ])("says to open the emailed link when the browser has not opened it: %o", async (request, label) => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ ok: false, code: "site_proof_required",
      error: "Open the link we emailed to you to meet this company." }), { status: 403 }));
    vi.stubGlobal("fetch", fetchMock);
    const onChanged = vi.fn();
    const other = offer({ offerRef: `p-${"c".repeat(32)}`, company: { name: "South Robotics", website: null } });
    render(<PilotOffers token="tok" pilot={pilot([offer(request ? { request } : {}), other])} onChanged={onChanged} />);
    const cards = screen.getAllByRole("listitem").filter(item => item.classList.contains("pilot-offer"));
    fireEvent.click(within(cards[0]).getByRole("button", { name: label }));
    const alert = await within(cards[0]).findByRole("alert");
    expect(alert).toHaveTextContent(SITE_PROOF_REQUIRED);
    expect(SITE_PROOF_REQUIRED).toBe("Open the link we emailed to you to meet this company.");
    expect(within(cards[0]).getByRole("button", { name: label })).toBeEnabled();
    expect(within(cards[1]).queryByRole("alert")).toBeNull();
    expect(screen.queryByText(/^Asked to meet on /)).toBeNull();
    expect(onChanged).not.toHaveBeenCalled();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  // Owner, 2026-11-30 (finding E-6): the press carries the revision of the terms the card shows; an offer the company
  // changed since is refused in one sentence and the job is read again.
  it("sends the revision of the terms it shows, and says an offer changed since in its own sentence, reading the job again", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ ok: false, code: "pilot_request_refused", reason: "offer_changed",
      error: "This offer changed. Reload the page to see its terms." }), { status: 409 }));
    vi.stubGlobal("fetch", fetchMock);
    const onChanged = vi.fn();
    render(<PilotOffers token="tok" pilot={pilot([offer({ revision: "e".repeat(64) })])} onChanged={onChanged} />);
    fireEvent.click(screen.getByRole("button", { name: "Ask to meet" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("This offer changed. Reload the page to see its terms.");
    const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(JSON.parse(String(init.body))).toEqual({ offerRef: REF, statementVersion: "introduction-request-2026-11-24", offerRevision: "e".repeat(64) });
    expect(onChanged).toHaveBeenCalledTimes(1);
    expect(screen.queryByText(/Try again shortly/)).toBeNull();
  });

  it("says a refusal in its own sentence, and takes the job's sentence the server names", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ ok: false, reason: "statement_not_current",
      statementVersion: "introduction-request-2026-11-12" }), { status: 409 })));
    render(<PilotOffers token="tok" pilot={pilot([offer()])} />);
    fireEvent.click(screen.getByRole("button", { name: "Ask to meet" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("The wording on this page has changed.");
    await waitFor(() => expect(screen.getByRole("button", { name: "Ask to meet" }))
      .toHaveAccessibleDescription("We give North Robotics your name, address and contact details, and give you theirs."));
  });

  it.each([
    [{ state: "requested" as const, requestedAtIso: "2026-11-27T10:00:00.000Z" }, "Asked to meet on Nov 27, 2026. Waiting for the company."],
    [{ state: "question" as const, requestedAtIso: "2026-11-27T10:00:00.000Z" }, "The company asked a question. Reply under Applicants."],
    [{ state: "declined" as const, requestedAtIso: "2026-11-27T10:00:00.000Z", reason: "We do not lift over 20 kg." },
      "The company said not a fit: We do not lift over 20 kg."],
    [{ state: "confirmed" as const, requestedAtIso: "2026-11-27T10:00:00.000Z" }, "Confirmed. We are emailing you both each other's contact details."],
    [{ state: "refused" as const, requestedAtIso: "2026-11-27T10:00:00.000Z" }, "Confirmed, but this could not go ahead. See Applicants."],
    // X-5 (owner-approved 2026-11-30): unanswered 14 days on, the request ended; the site asks another company.
    [{ state: "ended" as const, requestedAtIso: "2026-11-13T10:00:00.000Z" }, "North Robotics did not answer. You can ask another company."],
  ])("says where a request stands, with no button: %o", (request, line) => {
    render(<PilotOffers token="tok" pilot={pilot([offer({ request })])} />);
    expect(screen.getByRole("status")).toHaveTextContent(line);
    expect(screen.queryByRole("button", { name: "Ask to meet" })).toBeNull();
  });

  // Owner, 2026-11-30 (friction audit S2-5): a company whose answer on the job is Not a fit keeps its card, with one line in
  // place of the button, and its reason only when the server cleared one; nothing on the card can be pressed but its name.
  it("says Said not a fit, with the company's cleared reason, in place of Ask to meet", () => {
    const { unmount } = render(<PilotOffers token="tok" pilot={pilot([offer({ introducesAtOnce: true,
      notAFit: { reason: "We do not work in Texas this year." } })])} />);
    const card = screen.getAllByRole("listitem").find(item => item.classList.contains("pilot-offer"))!;
    expect(within(card).getByRole("status")).toHaveTextContent("Said not a fit: “We do not work in Texas this year.”");
    expect(within(card).getAllByRole("button").map(button => button.textContent)).toEqual(["North Robotics"]);
    expect(within(card).queryByText("Agrees to meet at once")).toBeNull();
    expect(card.textContent).not.toMatch(/We give North Robotics/);
    unmount();
    render(<PilotOffers token="tok" pilot={pilot([offer({ notAFit: {} })])} />);
    expect(screen.getByRole("status")).toHaveTextContent(/^Said not a fit\.$/);
    expect(screen.queryByRole("button", { name: "Ask to meet" })).toBeNull();
  });

  it("keeps Accept this offer on an offer the company sent", () => {
    render(<PilotOffers token="tok" pilot={pilot([offer({ notAFit: {}, request: { state: "offered", origin: "company",
      offeredAtIso: "2026-11-28T10:00:00.000Z" } })])} />);
    expect(screen.getByRole("status")).toHaveTextContent("Offered to you Nov 28, 2026.");
    expect(screen.getByRole("button", { name: "Accept this offer" })).toBeVisible();
  });

  it("shows an offer the company sent as offered, with Accept this offer under the introduction sentence", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ ok: true, introduced: true, requestedAtIso: "2026-11-28T11:00:00.000Z" }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    render(<PilotOffers token="tok" pilot={pilot([offer({ request: { state: "offered", origin: "company", offeredAtIso: "2026-11-28T10:00:00.000Z" } })])} />);
    expect(screen.getByRole("status")).toHaveTextContent("Offered to you Nov 28, 2026.");
    const button = screen.getByRole("button", { name: "Accept this offer" });
    expect(button).toHaveAccessibleDescription("We give North Robotics your email address and the place you gave us, and give you theirs.");
    expect(screen.queryByRole("button", { name: "Ask to meet" })).toBeNull();
    for (const icon of document.querySelectorAll("svg")) expect(icon).toHaveAttribute("aria-hidden", "true");
    fireEvent.click(button);
    expect(await screen.findByText("Accepted. We are emailing you both each other's contact details.")).toBeVisible();
    expect(JSON.parse(String((fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].body))).toEqual({ offerRef: REF,
      statementVersion: "introduction-request-2026-11-24" });
    expect(screen.queryByRole("button", { name: "Accept this offer" })).toBeNull();
  });

  // Spec 7 (2026-11-28): a confirmed request whose introduction was cancelled reads refused; for a reason it may be made
  // again after (`retry`), the card offers its own button again, under the same sentence.
  it("offers its button again beside the refused line when the introduction may be made again, and only then", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ ok: true, introduced: true, requestedAtIso: "2026-11-28T11:00:00.000Z" }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const asked = { state: "refused" as const, requestedAtIso: "2026-11-27T10:00:00.000Z", refusal: "company_email_failed" };
    const { unmount } = render(<PilotOffers token="tok" pilot={pilot([offer({ request: { ...asked, retry: true } })])} />);
    expect(screen.getByRole("status")).toHaveTextContent("Confirmed, but this could not go ahead. See Applicants.");
    const button = screen.getByRole("button", { name: "Ask to meet" });
    expect(button).toHaveAccessibleDescription("We give North Robotics your email address and the place you gave us, and give you theirs.");
    fireEvent.click(button);
    expect(await screen.findByText("Accepted. We are emailing you both each other's contact details.")).toBeVisible();
    expect(screen.queryByRole("button", { name: "Ask to meet" })).toBeNull();
    unmount();
    // A sent offer: Accept this offer again.
    const view = render(<PilotOffers token="tok" pilot={pilot([offer({ request: { ...asked, origin: "company",
      offeredAtIso: "2026-11-26T10:00:00.000Z", retry: true } })])} />);
    expect(screen.getByRole("status")).toHaveTextContent("This could not go ahead. See Applicants.");
    expect(screen.getByRole("button", { name: "Accept this offer" })).toBeVisible();
    view.unmount();
    // Not made again: the line, and no button.
    render(<PilotOffers token="tok" pilot={pilot([offer({ request: { ...asked, refusal: "company_not_approved" } })])} />);
    expect(screen.getByRole("status")).toHaveTextContent("Confirmed, but this could not go ahead. See Applicants.");
    // Spec 10: only the company's name, which opens its page.
    expect(screen.getAllByRole("button").map(button => button.textContent)).toEqual(["North Robotics"]);
  });

  it("says the refusal sentence the route gives after Accept", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ ok: true, introduced: false, refusal: "company_not_approved",
      error: "This company can no longer be accepted." }), { status: 200 })));
    render(<PilotOffers token="tok" pilot={pilot([offer({ request: { state: "offered", origin: "company", offeredAtIso: "2026-11-28T10:00:00.000Z" } })])} />);
    fireEvent.click(screen.getByRole("button", { name: "Accept this offer" }));
    expect(await screen.findByText("This company can no longer be accepted.")).toBeVisible();
  });

  it("shows the pilot sheet once the introduction is made", () => {
    render(<PilotOffers token="tok" pilot={pilot([offer({ request: { state: "confirmed", requestedAtIso: "2026-11-27T10:00:00.000Z",
      introducedAtIso: "2026-11-28T10:00:00.000Z", sheet: { sentence: "Stack cartons onto the pallet", done: null,
        requestedAtIso: "2026-11-27T10:00:00.000Z", terms: offer().offer.terms } } })])} />);
    // Folded under its heading, closed until opened (owner, 2026-11-28).
    const sheet = screen.getByRole("group", { name: "Deployment sheet" });
    expect(sheet.tagName).toBe("DETAILS");
    expect(sheet).not.toHaveAttribute("open");
    expect(within(sheet).getByText("“Stack cartons onto the pallet”")).not.toBeVisible();
    fireEvent.click(within(sheet).getByText("Deployment sheet", { selector: "summary" }));
    expect(within(sheet).getByText("“Stack cartons onto the pallet”")).toBeVisible();
    expect(within(sheet).getByText("Not stated")).toBeVisible();
    // The sheet is read by both sides, so it says "Site pays"; and the card does not show the terms a second time.
    const terms = within(sheet).getByRole("group", { name: "The company's terms" });
    expect(within(terms).getByText("Site pays")).toBeVisible();
    // The figure's words are unchanged; it is set in two parts so a narrow column breaks between the amount and its unit.
    expect(terms).toHaveTextContent("$5,000 to $8,000 in total");
    expect(within(terms).getByText("Company's figure, not a quote")).toBeVisible();
    expect(within(within(terms).getByRole("list", { name: "Site provides" })).getByText("Floor space")).toBeVisible();
    expect(screen.getAllByText("6 weeks")).toHaveLength(1);
    expect(screen.queryByText("Cost to you")).toBeNull();
    expect(within(sheet).getByText(PILOT_SHEET_FOOTER)).toBeVisible();
    expect(screen.getByRole("status")).toHaveTextContent("Agreed to meet on Nov 28, 2026. Contact details are under Applicants.");
  });
});

// Spec 2026-12-09, "AI in the middle", part D: why an offer fits, and what to check on the visit, under its terms.
describe("why an offer fits, and what to check on the visit", () => {
  const FIT_LINES = { why: ["They take palletizing jobs. Yours is one.", "They work in Texas, where your job is."],
    checks: ["Floor space: they ask you to provide it."],
    pastWork: "They say they have done this before: “Palletized drinks at a bottler” (2025). Their own claim; Blueprint has not checked it." };

  it("lists them under the offer's terms, with the company's own claim in its own statement block", () => {
    render(<PilotOffers token="tok" pilot={pilot([offer({ fitLines: FIT_LINES })])} />);
    const card = screen.getAllByRole("listitem").find(item => item.classList.contains("pilot-offer"))!;
    const why = within(card).getByRole("list", { name: "Why it fits" });
    expect(within(why).getAllByRole("listitem").map(li => li.textContent)).toEqual(FIT_LINES.why);
    const checks = within(card).getByRole("list", { name: "What to check on the visit" });
    expect(within(checks).getAllByRole("listitem").map(li => li.textContent)).toEqual(FIT_LINES.checks);
    const claim = within(card).getByText(FIT_LINES.pastWork);
    expect(claim.closest(".rb-claim")).not.toBeNull();
    expect(within(claim.closest(".rb-claim") as HTMLElement).getByText("Their own statement")).toBeVisible();
    // Under the terms: the terms come first in the card.
    const terms = within(card).getByRole("group", { name: "North Robotics's terms" });
    expect(terms.compareDocumentPosition(why) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // Nothing that opens or folds, and no button of their own.
    expect(card.querySelector("details")).toBeNull();
    expect(within(card).getAllByRole("button").map(button => button.textContent)).toEqual(["North Robotics", "Ask to meet"]);
  });

  it("shows nothing new for an offer that carries no lines", () => {
    render(<PilotOffers token="tok" pilot={pilot([offer()])} />);
    expect(screen.queryByText("Why it fits")).toBeNull();
    expect(screen.queryByText("What to check on the visit")).toBeNull();
    expect(document.querySelector(".pilot-fit-lines")).toBeNull();
  });

  it("lists them in the card under Applicants that carries the offer", () => {
    const sent = offer({ fitLines: FIT_LINES, request: { state: "offered", offeredAtIso: "2026-11-28T10:00:00.000Z", origin: "company" } });
    render(<ApplicantOffer token="tok" pilot={pilot([sent])} offer={sent} met={false} />);
    expect(within(screen.getByRole("list", { name: "Why it fits" })).getAllByRole("listitem").map(li => li.textContent)).toEqual(FIT_LINES.why);
    expect(screen.getByRole("list", { name: "What to check on the visit" })).toBeVisible();
    expect(screen.getByText(FIT_LINES.pastWork)).toBeVisible();
  });
});

// Fix round 1 (2026-12-09): nothing said twice on a card, and no "Why it fits" beside the company's own "not a fit".
describe("the offer card's open points, said once", () => {
  const CHECKS = { why: ["They work in Texas, where your job is."],
    checks: ["The weight of the heaviest item: they take up to 25 kg, and your job does not say."] };
  const notChecked = (card: HTMLElement) => within(card).queryByRole("list", { name: "Not checked yet" });
  const cardOf = () => screen.getAllByRole("listitem").find(item => item.classList.contains("pilot-offer"))!;

  it("leaves out of Not checked yet a limit its visit checks already name, and keeps what they do not cover", () => {
    render(<PilotOffers token="tok" pilot={pilot([offer({ unknown: ["job_type", "weight"], fitLines: CHECKS })])} />);
    const card = cardOf();
    expect(within(notChecked(card)!).getAllByRole("listitem").map(li => li.textContent)).toEqual(["Kind of job not read yet. Takes palletizing."]);
    expect(card.textContent).not.toContain("Weight not given.");
    expect(within(card).getByRole("list", { name: "What to check on the visit" })).toHaveTextContent("The weight of the heaviest item");
  });

  it("shows no Not checked yet when the visit checks cover all of it", () => {
    render(<PilotOffers token="tok" pilot={pilot([offer({ unknown: ["weight"], fitLines: CHECKS })])} />);
    expect(notChecked(cardOf())).toBeNull();
  });

  it("keeps Not checked yet exactly as before on a card without lines", () => {
    render(<PilotOffers token="tok" pilot={pilot([offer({ unknown: ["job_type", "weight"] })])} />);
    expect(within(notChecked(cardOf())!).getAllByRole("listitem").map(li => li.textContent))
      .toEqual(["Kind of job not read yet. Takes palletizing.", "Weight not given. Takes up to 25 kg."]);
  });

  it("shows no lines on a card whose company said Not a fit, and keeps its Not checked yet whole", () => {
    render(<PilotOffers token="tok" pilot={pilot([offer({ unknown: ["weight"], fitLines: CHECKS, notAFit: {} })])} />);
    const card = cardOf();
    expect(within(card).queryByRole("list", { name: "Why it fits" })).toBeNull();
    expect(within(card).queryByRole("list", { name: "What to check on the visit" })).toBeNull();
    expect(within(notChecked(card)!).getAllByRole("listitem").map(li => li.textContent)).toEqual(["Weight not given. Takes up to 25 kg."]);
  });

  it("does the same in the card under Applicants", () => {
    const sent = offer({ unknown: ["job_type", "weight"], fitLines: CHECKS,
      request: { state: "offered", offeredAtIso: "2026-11-28T10:00:00.000Z", origin: "company" } });
    render(<ApplicantOffer token="tok" pilot={pilot([sent])} offer={sent} met={false} />);
    expect(within(screen.getByRole("list", { name: "Not checked yet" })).getAllByRole("listitem").map(li => li.textContent))
      .toEqual(["Kind of job not read yet. Takes palletizing."]);
  });
});
