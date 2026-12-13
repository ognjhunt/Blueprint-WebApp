/**
 * Owner, 2026-11-30 (friction audit S-11): on the site's job page, what waits on the site comes before the quick questions
 * and the job's other sections: an application to accept or a company's question (Applicants, `#responses`), then the
 * deployment offers it can ask for (`#offers`). With nothing waiting, the order stays as it was.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import SelfCaptureUpload from "@/pages/SelfCaptureUpload";
import { loadJobPageLaterSections } from "@/components/site/jobPageLaterSections";
import { offersToActOn, responsesToActOn } from "@/lib/jobPageSections";
import { JobCompanyResponses } from "@/components/site/SiteAnswer";
import { readyAnswer, serverOutlookFor } from "../fixtures/siteAnswer";
import { projectSimulationProof } from "@/lib/simulationProof";

const TOKEN = "tok-act-first";
vi.mock("wouter", () => ({ useRoute: () => [true, { token: "tok-act-first" }], useLocation: () => ["/capture-upload/test", vi.fn()] }));

const SHARED = { state: "visible", sharedAtIso: "2026-11-29T10:00:00.000Z" };
const applicant = (extra: Record<string, unknown> = {}) => ({ kind: "answered", alias: "A", atIso: "2026-11-29T11:00:00.000Z", state: "interested",
  applicant: { name: "Ash Robotics", website: "https://ash.example" }, canIntroduce: true, ...extra });
const asking = (extra: Record<string, unknown> = {}) => ({ kind: "answered", alias: "B", atIso: "2026-11-29T11:05:00.000Z", state: "needs_something",
  question: { id: "q".repeat(64), text: "Is the cart always parked in the same spot?", ...extra } });
const activity = (entries: unknown[]) => ({ interested: entries.length > 0, entries, sent: { count: 4, firstAtIso: "2026-11-29T10:00:00.000Z" }, views: 2 });
const offer = (name: string, letter: string, request?: Record<string, unknown>) => ({ offerRef: `p-${letter.repeat(32)}`,
  company: { name, website: `https://${name.split(" ")[0].toLowerCase()}.example` }, unknown: [],
  offer: { kinds: ["pick_and_place"], limits: { maxKg: null, maxSide: null, minHours: null, states: "all_us" },
    terms: { weeks: 4, sitePays: { kind: "nothing" }, siteProvides: [], earliestStart: "within_month", afterPilot: "undecided" } },
  ...(request ? { request } : {}) });
const offers = (...rows: unknown[]) => ({ introductionStatementVersion: "introduction-request-2026-11-24", offers: rows });

/** A described job (no video) as its owner link reads it. */
function describedFetch(companyStatus: Record<string, unknown>) {
  return vi.fn((input: RequestInfo | URL) => {
    const url = String(input);
    if (url.endsWith(`/api/self-capture/uploads/${TOKEN}/status`)) return Promise.resolve({ ok: true, json: async () => ({ ok: true,
      state: "held", recordingConsentAvailable: true, accepts: ["mov", "mp4"], holdReason: "recording_consent_required",
      detail: "Confirm recording permission before adding footage.", blockers: [], openQuestions: [] }) });
    if (url === `/api/site-task-brief/${TOKEN}`) return Promise.resolve({ ok: true, json: async () => ({ ready: true, scope: "owner",
      brief: { summary: "Stack cartons onto the pallet", captureMode: "self_capture", proposed: [], unresolved: [], confirmedAtIso: "2026-11-29T10:00:00Z" } }) });
    if (url === `/api/site-task-brief/${TOKEN}/status`) return Promise.resolve({ ok: true, json: async () => ({ ok: true, scope: "owner",
      captureReceived: false, answer: null, jobFacts: null,
      status: { decision: "record", headline: "A recording is the next step.", operatorAction: null, missingViews: [], nextUpdateIso: null },
      companyStatus: { descriptionOnly: true, taskFamily: "Palletizing", sharing: SHARED, described: { posted: true, listed: true, askers: 0 },
        ...companyStatus } }) });
    return Promise.resolve({ ok: true, json: async () => ({ ok: true, ready: false }) });
  });
}

/** A job with a video and its first look, as its owner link reads it. */
function answerFetch(companies: unknown, pilotOffers: unknown) {
  const answer = { ...readyAnswer, sharing: SHARED, companies };
  return vi.fn((input: RequestInfo | URL) => {
    const url = String(input);
    if (url.endsWith(`/api/self-capture/uploads/${TOKEN}/status`)) return Promise.resolve({ ok: true, json: async () => ({
      ok: true, state: "open", accepts: ["mov", "mp4"], captureReceived: true, uploadState: "processing_ready" }) });
    if (url === `/api/site-task-brief/${TOKEN}/status`) return Promise.resolve({ ok: true, json: async () => ({
      scope: "owner", captureReceived: true, answer, outlook: serverOutlookFor(answer as never, projectSimulationProof({ evaluation: [], pick: null })),
      status: { decision: "footage_received", headline: "We have your recording.", operatorAction: null, outcome: null, missingViews: [], nextUpdateIso: null },
      companyStatus: { sharing: SHARED, descriptionOnly: false, companies, pilotOffers } }) });
    if (url === `/api/site-task-brief/${TOKEN}`) return Promise.resolve({ ok: true, json: async () => ({ ready: true, scope: "owner", brief: {
      summary: "Move cartons from the end of the conveyor onto the pallet.", captureMode: "self_capture", proposed: [], unresolved: [], confirmedAtIso: null } }) });
    return Promise.resolve({ ok: true, json: async () => ({ ok: true, ready: false }) });
  });
}

const before = (first: Element, second: Element) => Boolean(first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING);
const DESKTOP_UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/126.0 Safari/537.36";

beforeEach(() => { Object.defineProperty(window.navigator, "userAgent", { value: DESKTOP_UA, configurable: true }); });
afterEach(() => { vi.unstubAllGlobals(); window.history.replaceState(null, "", "/"); });

// The later sections' code first: these tests check what the page shows, not when its code downloads, which has its own test.
beforeAll(() => loadJobPageLaterSections());

describe("what waits on the site, and nothing else", () => {
  it("counts an application it can accept and a question with no reply, not one answered, accepted or not a fit", () => {
    expect(responsesToActOn(activity([applicant()]) as never)).toBe(true);
    expect(responsesToActOn(activity([asking()]) as never)).toBe(true);
    expect(responsesToActOn(activity([applicant({ canIntroduce: false })]) as never)).toBe(false);
    expect(responsesToActOn(activity([applicant({ introductionPending: true })]) as never)).toBe(false);
    expect(responsesToActOn(activity([applicant({ company: { name: "Ash Robotics", contactName: "Ash", email: "a@ash.example" } })]) as never)).toBe(false);
    expect(responsesToActOn(activity([asking({ answer: "Yes, always." })]) as never)).toBe(false);
    expect(responsesToActOn(activity([asking({ answerPending: true })]) as never)).toBe(false);
    expect(responsesToActOn(activity([{ kind: "answered", alias: "C", atIso: "2026-11-29T11:00:00.000Z", state: "declined" }]) as never)).toBe(false);
    expect(responsesToActOn(undefined)).toBe(false);
  });

  it("counts an offer it can ask for or accept, never one it asked for already or one waiting for the listing", () => {
    expect(offersToActOn(offers(offer("North Robotics", "a")) as never)).toBe(true);
    expect(offersToActOn(offers(offer("North Robotics", "a", { state: "offered", offeredAtIso: "2026-11-29T12:00:00.000Z", origin: "company" })) as never)).toBe(true);
    expect(offersToActOn(offers(offer("North Robotics", "a", { state: "requested", requestedAtIso: "2026-11-29T12:00:00.000Z" })) as never)).toBe(false);
    expect(offersToActOn(offers(offer("North Robotics", "a", { state: "confirmed", requestedAtIso: "2026-11-29T12:00:00.000Z" })) as never)).toBe(false);
    expect(offersToActOn({ ...offers(offer("North Robotics", "a")), waitingForListing: true } as never)).toBe(false);
    // A company that said Not a fit (S2-5): its card has no button, so nothing waits on the site there.
    expect(offersToActOn(offers({ ...offer("North Robotics", "a"), notAFit: { reason: "Not in Texas." } }) as never)).toBe(false);
    expect(offersToActOn(offers() as never)).toBe(false);
  });
});

/**
 * Owner, 2026-11-30 (friction audit S2-6): inside Applicants, what waits on the site came after a six-step stepper, a
 * comparison table and the companies already met (Reply at 1661 px, Accept at 2060 px at 390). It comes first now: an
 * application to Accept (a company that sent its offer applied too), a question to Reply to; then the stepper, the
 * comparison table, and the rest in date order.
 */
describe("inside Applicants, what waits on the site comes first", () => {
  const met = { kind: "answered", alias: "E", atIso: "2026-11-29T10:30:00.000Z", state: "interested",
    applicant: { name: "Elm Robotics", website: "https://elm.example" }, canIntroduce: false, introducedAtIso: "2026-11-29T10:40:00.000Z",
    company: { name: "Elm Robotics", contactName: "Eli Elm", email: "eli@elm.example" }, details: { chargeModel: "undecided" } };
  const notAFit = { kind: "answered", alias: "O", atIso: "2026-11-29T10:50:00.000Z", state: "declined", reason: "Not in Texas this year." };
  const fir = applicant({ alias: "F", atIso: "2026-11-29T11:10:00.000Z", applicant: { name: "Fir Robotics", website: "https://fir.example" },
    details: { chargeModel: "undecided" } });
  const all = (root: Element) => [...root.querySelectorAll("*")];

  it("puts Accept and Reply above the stepper, the comparison table and the companies already met", () => {
    render(<JobCompanyResponses token={TOKEN} sharing={SHARED as never} activity={activity([met, asking(), notAFit, fir]) as never} />);
    const section = screen.getByRole("region", { name: "Applicants" });
    const at = (element: Element) => all(section).indexOf(element);
    const accept = within(section).getByRole("button", { name: "Accept" });
    const reply = within(section).getByText("Reply", { selector: "summary" });
    const tracker = within(section).getByRole("list", { name: "Where your job stands" });
    const compare = within(section).getByRole("region", { name: "Compare applicants" });
    const metDetails = within(section).getByText("eli@elm.example");
    const notAFitEntry = within(section).getByText(/Not in Texas this year/);
    for (const waiting of [accept, reply]) for (const after of [tracker, compare, metDetails, notAFitEntry])
      expect(at(waiting), `${waiting.textContent} before ${after.textContent?.slice(0, 30)}`).toBeLessThan(at(after));
    // Waiting entries in their own list, in date order (the question came first); the rest in theirs.
    const waiting = within(section).getByRole("list", { name: "Waiting on you" });
    expect([...waiting.querySelectorAll(":scope > li")].map(item => item.querySelector("h3")?.textContent)).toEqual(["B", "Fir Robotics"]);
    const rest = within(section).getByRole("list", { name: "Company responses" });
    expect([...rest.querySelectorAll(":scope > li")].map(item => item.querySelector("h3")?.textContent)).toEqual(["Elm Robotics", "O"]);
    expect(at(waiting)).toBeLessThan(at(tracker));
  });

  // Owner, 2026-12-02: the email about one company's answer opens the page with that company's card first
  // (`?company=<letter>`, `withApplicantFirst`), its Accept the first in view; the rest keep their order.
  it("puts the company an email named first among what waits, when its link says which", () => {
    window.history.replaceState(null, "", `/capture-upload/${TOKEN}?company=F#responses`);
    try {
      render(<JobCompanyResponses token={TOKEN} sharing={SHARED as never} activity={activity([met, asking(), notAFit, fir]) as never} />);
      const section = screen.getByRole("region", { name: "Applicants" });
      const waiting = within(section).getByRole("list", { name: "Waiting on you" });
      expect([...waiting.querySelectorAll(":scope > li")].map(item => item.querySelector("h3")?.textContent)).toEqual(["Fir Robotics", "B"]);
      expect(within(waiting.querySelector(":scope > li")!).getByRole("button", { name: "Accept" })).toBeVisible();
    } finally { window.history.replaceState(null, "", "/"); }
  });

  it("keeps one list, after the stepper, when nothing waits", () => {
    render(<JobCompanyResponses token={TOKEN} sharing={SHARED as never} activity={activity([met, notAFit]) as never} />);
    const section = screen.getByRole("region", { name: "Applicants" });
    expect(within(section).queryByRole("list", { name: "Waiting on you" })).toBeNull();
    const at = (element: Element) => all(section).indexOf(element);
    expect(at(within(section).getByRole("list", { name: "Where your job stands" })))
      .toBeLessThan(at(within(section).getByRole("list", { name: "Company responses" })));
  });
});

describe("a described job's page puts what waits on the site first", () => {
  it("leads with Applicants when an application or a question waits, then the offers, then the status", async () => {
    vi.stubGlobal("fetch", describedFetch({ companies: activity([applicant(), asking()]), pilotOffers: offers(offer("North Robotics", "a")),
      companiesRead: { sentence: { text: "Stack cartons onto the pallet" } } }));
    render(<SelfCaptureUpload />);
    const page = await screen.findByTestId("described-job");
    const responses = await within(page).findByRole("region", { name: "Applicants" });
    const pilot = within(page).getByRole("region", { name: "Deployment offers that fit your job" });
    expect(responses).toHaveAttribute("id", "responses");
    expect(pilot).toHaveAttribute("id", "offers");
    expect(before(within(page).getByRole("heading", { level: 1, name: "Your job" }), responses)).toBe(true);
    expect(before(responses, pilot)).toBe(true);
    // Where the job stands is in the job's header card, its one place, above all of it (owner, 2026-12-01).
    const header = within(page).getByTestId("job-header");
    expect(header).toContainElement(within(page).getByTestId("described-status"));
    expect(before(header, responses)).toBe(true);
    expect(before(responses, within(page).getByText("“Stack cartons onto the pallet”"))).toBe(true);
    expect(before(pilot, within(page).getByText("“Stack cartons onto the pallet”"))).toBe(true);
    expect(within(responses).getByRole("button", { name: "Accept" })).toBeVisible();
  });

  it("leads with the offers when only they wait", async () => {
    vi.stubGlobal("fetch", describedFetch({ companies: activity([]), pilotOffers: offers(offer("North Robotics", "a")),
      companiesRead: { sentence: { text: "Stack cartons onto the pallet" } } }));
    render(<SelfCaptureUpload />);
    const page = await screen.findByTestId("described-job");
    const pilot = await within(page).findByRole("region", { name: "Deployment offers that fit your job" });
    expect(before(within(page).getByTestId("job-header"), pilot)).toBe(true);
    expect(before(pilot, within(page).getByRole("region", { name: "What companies read" }))).toBe(true);
    expect(before(pilot, within(page).getByRole("region", { name: "Applicants" }))).toBe(true);
  });

  it("keeps today's order when nothing waits: the status, the offers, Applicants", async () => {
    vi.stubGlobal("fetch", describedFetch({ companies: activity([applicant({ canIntroduce: false })]),
      pilotOffers: offers(offer("North Robotics", "a", { state: "requested", requestedAtIso: "2026-11-29T12:00:00.000Z" })) }));
    render(<SelfCaptureUpload />);
    const page = await screen.findByTestId("described-job");
    const pilot = await within(page).findByRole("region", { name: "Deployment offers that fit your job" });
    expect(before(within(page).getByTestId("described-status"), pilot)).toBe(true);
    expect(before(pilot, within(page).getByRole("region", { name: "Applicants" }))).toBe(true);
  });
});

describe("a job with a video puts what waits on the site first", () => {
  it("leads with Applicants, then the offers, before the first look and the quick questions", async () => {
    vi.stubGlobal("fetch", answerFetch(activity([asking()]), offers(offer("North Robotics", "a"))));
    render(<SelfCaptureUpload />);
    const responses = await screen.findByRole("region", { name: "Applicants" });
    const pilot = screen.getByRole("region", { name: "Deployment offers that fit your job" });
    expect(responses).toHaveAttribute("id", "responses");
    expect(screen.getAllByRole("region", { name: "Applicants" })).toHaveLength(1);
    expect(before(responses, pilot)).toBe(true);
    // A company has answered, so the first look is its closed chapter (Bench, 2026-12-11): its row comes after the offers.
    expect(before(pilot, screen.getByRole("button", { name: "First look" }))).toBe(true);
    expect(before(responses, screen.getByTestId("job-facts"))).toBe(true);
  });

  it("keeps today's order when nothing waits: the offers, Applicants, the quick questions, the first look", async () => {
    vi.stubGlobal("fetch", answerFetch(activity([applicant({ canIntroduce: false })]),
      offers(offer("North Robotics", "a", { state: "requested", requestedAtIso: "2026-11-29T12:00:00.000Z" }))));
    render(<SelfCaptureUpload />);
    const responses = await screen.findByRole("region", { name: "Applicants" });
    const pilot = screen.getByRole("region", { name: "Deployment offers that fit your job" });
    expect(before(pilot, responses)).toBe(true);
    // Bench's chapters (2026-12-11): Applicants closes the Companies chapter, the quick questions are in the job packet
    // after it, and the first look's chapter follows.
    expect(before(responses, screen.getByTestId("job-facts"))).toBe(true);
    expect(before(screen.getByTestId("job-facts"), screen.getByRole("button", { name: "First look" }))).toBe(true);
  });
});

/**
 * Owner, 2026-11-30 (X-8): an email that asks the site to act links to the section it is about, `#responses` for an
 * answer, an application or a question and `#offers` for an offer; the page lands there with its heading focused.
 */
describe("an emailed link lands on the section it is about", () => {
  const scrolled: Element[] = [];
  beforeEach(() => {
    scrolled.length = 0;
    Element.prototype.scrollIntoView = vi.fn(function (this: Element) { scrolled.push(this); }) as never;
  });

  it("opens Applicants for #responses, its heading focused", async () => {
    window.history.replaceState(null, "", `/capture-upload/${TOKEN}#responses`);
    vi.stubGlobal("fetch", answerFetch(activity([applicant()]), offers(offer("North Robotics", "a"))));
    render(<SelfCaptureUpload />);
    const responses = await screen.findByRole("region", { name: "Applicants" });
    await waitFor(() => expect(within(responses).getByRole("heading", { name: "Applicants" })).toHaveFocus());
    expect(scrolled).toEqual([responses]);
  });

  it("opens the offers for #offers, even below Applicants, its heading focused", async () => {
    window.history.replaceState(null, "", `/capture-upload/${TOKEN}#offers`);
    vi.stubGlobal("fetch", describedFetch({ companies: activity([asking()]), pilotOffers: offers(offer("North Robotics", "a")) }));
    render(<SelfCaptureUpload />);
    const pilot = await screen.findByRole("region", { name: "Deployment offers that fit your job" });
    await waitFor(() => expect(within(pilot).getByRole("heading", { name: "Deployment offers that fit your job" })).toHaveFocus());
    expect(scrolled).toEqual([pilot]);
  });

  it("moves nothing for a link with no section, or another fragment", async () => {
    for (const hash of ["", "#somewhere"]) {
      window.history.replaceState(null, "", `/capture-upload/${TOKEN}${hash}`);
      vi.stubGlobal("fetch", answerFetch(activity([applicant()]), offers(offer("North Robotics", "a"))));
      const { unmount } = render(<SelfCaptureUpload />);
      await screen.findByRole("region", { name: "Applicants" });
      expect(scrolled).toEqual([]);
      expect(document.activeElement).toBe(document.body);
      unmount();
    }
  });
});
