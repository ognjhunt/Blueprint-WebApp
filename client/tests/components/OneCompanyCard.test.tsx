/**
 * One card per company on the site's job page (walk 2026-12-02, F3 and S2). A company that pressed "Send my offer" was
 * listed twice: under Applicants as "Applied" with Accept, and among the offers that fit with "Accept this offer". Both
 * presses made the same meeting, and the two cards disagreed on price ("Charges: Not decided yet" against "Cost to you:
 * Free"). A company that only sent its offer, or confirmed the site's request, was tagged "Applied".
 *
 * Now a company with a card under Applicants shows its offer there (`offerOfApplicant`), once: the offer's terms as the
 * one price line, its one press "Accept this offer" (the offer's own route, `requestPilot`, which makes the meeting by
 * `requestIntroduction`), and a tag that says what it did. The offers that fit leave it out. "Said not a fit" stays.
 */
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { JobCompanyResponses } from "@/components/site/SiteAnswer";
import { PilotOffers } from "@/components/site/PilotOffers";
import { offerOfApplicant, offersToActOn, offersUnderApplicants, responsesToActOn } from "@/lib/jobPageSections";
import { CONFIRMED_YOUR_REQUEST_TAG, SENT_ITS_OFFER_TAG, SITE_RESPONSE_LABELS, siteResponseTag, type SiteCompanyActivity } from "@/lib/companyResponses";
import { ACCEPT_OFFER_LABEL, pilotOffersUnderApplicants, type SitePilotOffer, type SitePilotOffers } from "@/lib/pilotOffers";
import { SITE_PROOF_REQUIRED } from "@/lib/siteIntroductions";

vi.mock("@/lib/csrf", () => ({ withCsrfHeader: async (headers: Record<string, string>) => ({ ...headers, "x-csrf-token": "t" }) }));

const TOKEN = "tok-one-card";
const SHARED = { state: "visible" as const, sharedAtIso: "2026-12-02T09:00:00.000Z" };
const COBALT = `p-${"c".repeat(32)}`;
const DELTA = `p-${"d".repeat(32)}`;
const REVISION = "e".repeat(64);
const terms = { weeks: 4, sitePays: { kind: "nothing" as const }, siteProvides: [], earliestStart: "within_month" as const,
  afterPilot: "undecided" as const };
const offer = (offerRef: string, name: string, extra: Partial<SitePilotOffer> = {}): SitePilotOffer => ({ offerRef,
  company: { name, website: `https://${name.split(" ")[0].toLowerCase()}.example` }, unknown: [], revision: REVISION,
  offer: { kinds: ["palletizing"], limits: { maxKg: null, maxSide: null, minHours: null, states: "all_us" }, terms }, ...extra });
const pilot = (...offers: SitePilotOffer[]): SitePilotOffers => ({ offers, introductionStatementVersion: "introduction-request-2026-11-24" });
type Entry = Extract<SiteCompanyActivity["entries"][number], { kind: "answered" }>;
const entry = (alias: string, name: string, extra: Partial<Entry> = {}): Entry => ({ kind: "answered", alias, atIso: "2026-12-02T10:00:00.000Z",
  state: "interested", canIntroduce: true, applicant: { name, website: `https://${name.split(" ")[0].toLowerCase()}.example` }, ...extra });
const activity = (...entries: Entry[]): SiteCompanyActivity => ({ interested: true, entries, sent: { count: 4, firstAtIso: "2026-12-02T09:00:00.000Z" } });
/** Cobalt sent its offer: its Apply is recorded with it, carrying the offer's start and how it charges after the first stage. */
const sentOffer = offer(COBALT, "Cobalt Robotics", { request: { state: "offered", origin: "company", offeredAtIso: "2026-12-02T10:00:00.000Z" } });
const cobalt = entry("Company A", "Cobalt Robotics", { offerRef: COBALT, details: { chargeModel: "undecided", startWindow: "within_month" } });
const walkway = entry("Company B", "Walkway Robotics", { atIso: "2026-12-02T10:05:00.000Z", reason: "We palletize sealed cartons today.",
  details: { startWindow: "within_month" } });

/** The page as the job page draws it: Applicants and the offers, each given the same offers and the same activity. */
function page(companies: SiteCompanyActivity, offers: SitePilotOffers, onChanged = vi.fn()) {
  return render(<>
    <JobCompanyResponses token={TOKEN} sharing={SHARED} activity={companies} pilot={offers} onChanged={onChanged} />
    <PilotOffers token={TOKEN} pilot={offers} activity={companies} onChanged={onChanged} />
  </>);
}
const applicants = () => screen.getByRole("region", { name: "Applicants" });
const offersSection = () => screen.getByRole("region", { name: "Deployment offers that fit your job" });
const cardOf = (name: string) => screen.getAllByRole("heading", { name }).map(heading => heading.closest("li")!);
/** The tag beside the company's name: what it did. */
const tagOf = (card: HTMLElement) => card.querySelector(".site-company-response-title > span:not(.company-mark)");
const presses = (card: HTMLElement) => within(card).getAllByRole("button").map(button => button.textContent)
  .filter(label => label !== card.querySelector("h3")?.textContent);

afterEach(() => vi.unstubAllGlobals());

describe("one card per company on the site's job page", () => {
  it("shows a company that sent its offer and applied once, under Applicants, with the offer's terms and one button", () => {
    page(activity(cobalt, walkway), pilot(sentOffer, offer(DELTA, "Delta Robotics")));
    // One card for Cobalt on the whole page, under Applicants, among what waits on the site.
    const cards = cardOf("Cobalt Robotics");
    expect(cards).toHaveLength(1);
    const [card] = cards;
    expect(applicants()).toContainElement(card);
    expect(within(applicants()).getByRole("list", { name: "Waiting on you" })).toContainElement(card);
    // What it did, not "Applied" (S2).
    expect(tagOf(card)).toHaveTextContent(SENT_ITS_OFFER_TAG);
    expect(card).not.toHaveTextContent("Applied");
    // Where the offer stands, its terms as the one price line, and that the terms are the company's own.
    expect(within(card).getByRole("status")).toHaveTextContent("Offered to you Dec 2, 2026.");
    const tiles = [...within(card).getByRole("group", { name: "Cobalt Robotics's terms" }).querySelectorAll("dl > div")]
      .map(tile => [tile.querySelector("dt")!.textContent, tile.querySelector("dd")!.textContent]);
    expect(tiles).toEqual([["First stage", "4 weeks"], ["Cost to you", "Free"], ["Earliest start", "Within a month"], ["After that", "Not decided yet"]]);
    expect(card).not.toHaveTextContent("Charges");
    expect(within(card).getAllByText("Within a month")).toHaveLength(1);
    expect(within(card).getByText("Each offer is the company's own, made before a site visit. Blueprint does not check or guarantee it.")).toBeVisible();
    // One button, the offer's, under the sentence that says what pressing it shares.
    expect(presses(card)).toEqual([ACCEPT_OFFER_LABEL]);
    expect(within(card).getByRole("button", { name: ACCEPT_OFFER_LABEL }))
      .toHaveAccessibleDescription("We give Cobalt Robotics your email address and the place you gave us, and give you theirs.");
    // The offers that fit leave Cobalt out and keep Delta, with its own button.
    expect(within(offersSection()).queryByRole("heading", { name: "Cobalt Robotics" })).toBeNull();
    expect(within(offersSection()).getByRole("heading", { name: "Delta Robotics" })).toBeVisible();
    expect(within(offersSection()).getAllByRole("button", { name: "Ask to meet" })).toHaveLength(1);
    // Across the page: one "Accept this offer" (Cobalt), one "Accept" (Walkway, which applied), one "Ask to meet" (Delta).
    expect(screen.getAllByRole("button", { name: ACCEPT_OFFER_LABEL })).toHaveLength(1);
    expect(screen.getAllByRole("button", { name: "Accept" })).toHaveLength(1);
    expect(within(cardOf("Walkway Robotics")[0]).getByRole("button", { name: "Accept" })).toBeVisible();
    expect(tagOf(cardOf("Walkway Robotics")[0])).toHaveTextContent("Applied");
  });

  it("presses the offer's own route once, with the terms' revision, and says it in the card", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ ok: true, requestedAtIso: "2026-12-02T11:00:00.000Z", introduced: true,
      introducedAtIso: "2026-12-02T11:00:01.000Z" }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const onChanged = vi.fn();
    page(activity(cobalt, walkway), pilot(sentOffer), onChanged);
    const [card] = cardOf("Cobalt Robotics");
    fireEvent.click(within(card).getByRole("button", { name: ACCEPT_OFFER_LABEL }));
    expect(await within(card).findByText("Accepted. We are emailing you both each other's contact details.")).toBeVisible();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(`/api/site-task-brief/${TOKEN}/pilot-requests`);
    expect(JSON.parse(String(init.body))).toEqual({ offerRef: COBALT, statementVersion: "introduction-request-2026-11-24", offerRevision: REVISION });
    expect(presses(card)).toEqual([]);
    // The card is under Applicants: it never sends the site there.
    expect(applicants()).not.toHaveTextContent(/Applicants\./);
    expect(onChanged).toHaveBeenCalled();
  });

  it("keeps the proof rule: a browser that never opened the emailed link is refused in the card, nothing recorded", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ ok: false, code: "site_proof_required",
      error: SITE_PROOF_REQUIRED }), { status: 403 })));
    const onChanged = vi.fn();
    page(activity(cobalt), pilot(sentOffer), onChanged);
    const [card] = cardOf("Cobalt Robotics");
    fireEvent.click(within(card).getByRole("button", { name: ACCEPT_OFFER_LABEL }));
    expect(await within(card).findByRole("alert")).toHaveTextContent(SITE_PROOF_REQUIRED);
    expect(within(card).getByRole("button", { name: ACCEPT_OFFER_LABEL })).toBeEnabled();
    expect(onChanged).not.toHaveBeenCalled();
  });

  it("says where every offer is when each is in its company's card, and leaves those companies out of the comparison", () => {
    const elm = entry("Company C", "Elm Robotics", { canIntroduce: false, introducedAtIso: "2026-12-02T09:30:00.000Z",
      company: { name: "Elm Robotics", contactName: "Eli", email: "eli@elm.example" }, details: { chargeModel: "per_task" } });
    page(activity(cobalt, walkway, elm), pilot(sentOffer));
    expect(within(offersSection()).getByText(pilotOffersUnderApplicants(1))).toBeVisible();
    expect(pilotOffersUnderApplicants(1)).toBe("The offer that fits your job is shown under Applicants.");
    expect(within(offersSection()).queryByRole("button")).toBeNull();
    // The comparison is of applications: Cobalt's card says its own terms, and is not a row there with another price line.
    const table = within(applicants()).getByRole("table", { name: "Compare applicants" });
    expect(within(table).getAllByRole("rowheader").map(row => row.textContent)).toEqual(["Walkway Robotics", "Elm RoboticsAccepted"]);
  });

  it("shows a company that confirmed the site's request once, tagged so, with its details and the deployment sheet", () => {
    const sheet = { sentence: "Stack cartons onto the pallet", done: null, requestedAtIso: "2026-12-02T10:00:00.000Z", terms };
    const delta = entry("Company D", "Delta Robotics", { offerRef: DELTA, canIntroduce: false, introducedAtIso: "2026-12-02T10:30:00.000Z",
      introductionPath: "asked", company: { name: "Delta Robotics", contactName: "Dee", email: "dee@delta.example" } });
    page(activity(delta), pilot(offer(DELTA, "Delta Robotics", { request: { state: "confirmed", requestedAtIso: "2026-12-02T10:00:00.000Z",
      introducedAtIso: "2026-12-02T10:30:00.000Z", sheet } })));
    const cards = cardOf("Delta Robotics");
    expect(cards).toHaveLength(1);
    const [card] = cards;
    expect(tagOf(card)).toHaveTextContent(CONFIRMED_YOUR_REQUEST_TAG);
    expect(card).toHaveTextContent("You asked Delta Robotics for their deployment offer, and they confirmed on December 2, 2026.");
    expect(within(card).getByText("dee@delta.example")).toBeVisible();
    expect(within(card).getByRole("group", { name: "Deployment sheet" })).toBeInTheDocument();
    expect(card).not.toHaveTextContent("Contact details are under Applicants");
    expect(presses(card).filter(label => label === ACCEPT_OFFER_LABEL || label === "Accept")).toEqual([]);
    expect(within(offersSection()).getByText(pilotOffersUnderApplicants(1))).toBeVisible();
  });

  it("gives a company that applied and whose offer fits one card, with Accept this offer on the offer's terms", () => {
    const applied = entry("Company A", "Cobalt Robotics", { offerRef: COBALT, details: { chargeModel: "subscription",
      estimate: { lowUsd: 4000, highUsd: 6000 } } });
    page(activity(applied), pilot(offer(COBALT, "Cobalt Robotics")));
    const [card] = cardOf("Cobalt Robotics");
    expect(cardOf("Cobalt Robotics")).toHaveLength(1);
    expect(tagOf(card)).toHaveTextContent("Applied");
    expect(card).toHaveTextContent("Answered December 2, 2026");
    expect(within(card).getByRole("group", { name: "Cobalt Robotics's terms" })).toBeVisible();
    // One price line, from the offer: not the application's charge and estimate beside it.
    expect(card).not.toHaveTextContent("$4,000");
    expect(card).not.toHaveTextContent("Charges");
    expect(presses(card)).toEqual([ACCEPT_OFFER_LABEL]);
    expect(within(offersSection()).queryByRole("heading", { name: "Cobalt Robotics" })).toBeNull();
  });

  it("keeps an application with no offer as it was: Applied, Accept and its own facts", () => {
    page(activity(entry("Company B", "Walkway Robotics", { details: { chargeModel: "per_task", startWindow: "within_month" } })),
      pilot(offer(DELTA, "Delta Robotics")));
    const [card] = cardOf("Walkway Robotics");
    expect(tagOf(card)).toHaveTextContent("Applied");
    expect(card).toHaveTextContent("ChargesPer task or item");
    expect(presses(card)).toEqual(["Accept"]);
    expect(within(offersSection()).getByRole("heading", { name: "Delta Robotics" })).toBeVisible();
  });

  it("keeps the Said not a fit card among the offers for an offer nobody asked for", () => {
    const declined = entry("Company E", "North Robotics", { offerRef: `p-${"a".repeat(32)}`, state: "declined", canIntroduce: false,
      reason: "We do not work in Texas this year." });
    const notAFit = offer(`p-${"a".repeat(32)}`, "North Robotics", { notAFit: { reason: "We do not work in Texas this year." } });
    page(activity(declined), pilot(notAFit));
    expect(offerOfApplicant(declined, pilot(notAFit))).toBeNull();
    const card = within(offersSection()).getByRole("heading", { name: "North Robotics" }).closest("li")!;
    expect(within(card).getByRole("status")).toHaveTextContent("Said not a fit: “We do not work in Texas this year.”");
    expect(within(offersSection()).queryByRole("button", { name: "Ask to meet" })).toBeNull();
  });

  it("offers no press in the card of a company whose approval was withdrawn", () => {
    page(activity({ ...cobalt, canIntroduce: false, notApprovedNow: true }), pilot(sentOffer));
    const [card] = cardOf("Cobalt Robotics");
    expect(card).toHaveTextContent("Cobalt Robotics can't be accepted right now because it isn't approved by Blueprint at the moment.");
    expect(presses(card)).toEqual([]);
  });
});

describe("the rule behind the card", () => {
  it("draws an offer under Applicants only from a row that shows the company's name and links to it, once the job is listed", () => {
    const offers = pilot(sentOffer, offer(DELTA, "Delta Robotics"));
    expect(offerOfApplicant(cobalt, offers)?.offerRef).toBe(COBALT);
    // A row that reads only its alias is never tied to the offer's name (the server links none).
    expect(offerOfApplicant({ ...cobalt, offerRef: undefined, applicant: undefined }, offers)).toBeNull();
    expect(offerOfApplicant(cobalt, { ...offers, waitingForListing: true })).toBeNull();
    // An offer nobody asked for, of a company that cannot be accepted now, stays among the offers.
    expect(offerOfApplicant({ ...entry("Company D", "Delta Robotics", { offerRef: DELTA }), canIntroduce: false }, offers)).toBeNull();
    expect([...offersUnderApplicants(activity(cobalt, walkway), offers)]).toEqual([COBALT]);
  });

  it("puts the press first under Applicants, never among the offers as well", () => {
    expect(responsesToActOn(activity(cobalt))).toBe(true);
    expect(offersToActOn(pilot(sentOffer), activity(cobalt))).toBe(false);
    expect(offersToActOn(pilot(sentOffer))).toBe(true);
    expect(offersToActOn(pilot(sentOffer, offer(DELTA, "Delta Robotics")), activity(cobalt))).toBe(true);
  });

  it("tags what the company did, and keeps the stored answer's label for everything else", () => {
    expect(siteResponseTag({ state: "interested" })).toBe("Applied");
    expect(siteResponseTag({ state: "interested" }, true)).toBe(SENT_ITS_OFFER_TAG);
    expect(siteResponseTag({ state: "interested", introductionPath: "sent" })).toBe(SENT_ITS_OFFER_TAG);
    expect(siteResponseTag({ state: "interested", introductionPath: "asked" })).toBe(CONFIRMED_YOUR_REQUEST_TAG);
    expect(siteResponseTag({ state: "interested", introductionPath: "auto" })).toBe(CONFIRMED_YOUR_REQUEST_TAG);
    expect(siteResponseTag({ state: "declined" }, true)).toBe("Not a fit");
    expect(siteResponseTag({ state: "needs_something" })).toBe("Need more details");
    // The emails read the stored answer's label: it is unchanged.
    expect(SITE_RESPONSE_LABELS.interested).toBe("Applied");
  });
});

describe("the deployment record in a company's card", () => {
  it("names the company by its own name once the two sides met, even where the card shows only its alias", async () => {
    const agreedTerms = { startDate: "2027-01-04", weeks: 4, robots: { count: 1, which: "Arm" }, work: "Fold towels", successRule: "Folded",
      siteProvides: [], sitePays: { kind: "nothing" }, afterPilot: "undecided" };
    const met = entry("Company C", "unused", { applicant: undefined, canIntroduce: false, introducedAtIso: "2026-12-02T09:30:00.000Z",
      company: { name: "Elm Robotics", contactName: "Eli", email: "eli@elm.example" },
      finalTerms: { versions: [{ n: 1, status: "agreed", terms: agreedTerms, sentAtIso: "2026-12-03T09:00:00.000Z",
        agreedAtIso: "2026-12-04T09:00:00.000Z" }], statementVersion: "final-terms-site-2026-12-08.1" } as never,
      deploymentMarks: [{ by: "company", state: "robot_on_site", atIso: "2026-12-05T09:00:00.000Z" }] });
    page(activity(met), pilot());
    // The record is downloaded when the page first shows it (`jobPageLaterSections.ts`).
    await waitFor(() => expect(document.querySelector(".rb-deployment")).not.toBeNull());
    const record = document.querySelector(".rb-deployment")!.textContent!;
    expect(record).toContain("Robots on site, marked by Elm Robotics");
    expect(record).not.toContain("Company C");
  });
});
