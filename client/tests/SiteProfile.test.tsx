/**
 * Spec 2026-12-09, "The site profile comes back": what a deployment company sees about the site at the top of the site
 * block of its job page. Four numbers of equal weight in the record (only where the server counted one), the site's own
 * answers apart from it, "Not answered" where the site gave none, the line for the company's own offer, and never "pilot".
 */
import { render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { SiteProfile, type SiteProfileProps } from "@/components/site/SiteProfile";
import type { CompanyJobPage } from "@/types/taskBrowse";
import { COMPANY_RESPONSE_STATEMENT, COMPANY_RESPONSE_STATEMENT_VERSION } from "@/lib/companyResponses";
import { SITE_IDENTITY_RULE } from "@/lib/companyJobPage";

const FULL_RECORD = { jobsPosted: 3, sinceIso: "2026-12", companiesMet: 4, visits: 2, deployments: 1, looksWithin: "three_days",
  wouldWorkAgain: { n: 4, m: 6 } };
const ALL_ROWS = [
  { key: "hours", label: "Hours a day", value: "Two shifts", state: "stated" },
  { key: "timing", label: "When", value: "Within three months", state: "stated" },
  { key: "funding", label: "Approval", value: "Yes, approved", state: "stated" },
  { key: "deciderRole", label: "Who you're talking to", value: "I decide", state: "stated" },
  { key: "recording", label: "Recording at the work area", value: "Yes", state: "stated" },
  { key: "peopleNear", label: "People near the work", value: "Staff work alongside", state: "stated" },
  { key: "siteKind", label: "Kind of place", value: "Warehouse or distribution center", state: "stated" },
] as SiteProfileProps["fitSummary"];
const ALL_SPACE = ["Clear floor by the work: About two parking spaces", "Power near the work: Ordinary wall outlets",
  "Network: Not sure", "Conditions at the work: Chilled or frozen"];
const BASE: SiteProfileProps = { place: "Columbus, Ohio, United States", emailVerified: true, fitSummary: ALL_ROWS,
  aboutSite: [SITE_IDENTITY_RULE, "Answers questions from companies here, usually within a day.", ...ALL_SPACE], siteRecord: FULL_RECORD };

const show = (props: Partial<SiteProfileProps> = {}) => render(<SiteProfile {...BASE} {...props} />);
const recordSection = () => screen.queryByRole("region", { name: "This site on Blueprint" });
const siteSection = () => screen.getByRole("region", { name: "The site" });
/** The value shown beside a number's label. */
const valueOf = (record: HTMLElement, label: string) =>
  within(record).getAllByText(label).map(node => node.closest(".rb-number")).find(Boolean)?.querySelector(".rb-value") ?? null;
/** The answer beside a row's label in a card of the site's own answers. */
const answerOf = (section: HTMLElement, label: string) => within(section).getByText(label, { selector: "dt" }).nextElementSibling;

describe("the site profile", () => {
  it("with a full record shows the band, the four numbers, the count, the note and the month", () => {
    show();
    expect(screen.getByRole("heading", { name: "A warehouse or distribution center in Columbus, Ohio, United States" })).toBeInTheDocument();
    expect(screen.getByText("Poster's email verified")).toBeInTheDocument();
    expect(screen.getByText("On Blueprint since December 2026")).toBeInTheDocument();
    expect(screen.getByText("Usually looks at an application within 3 days")).toBeInTheDocument();
    expect(screen.getByText("Answers questions from companies here, usually within a day.")).toBeInTheDocument();
    expect(screen.getByText("Name, street address and contact details are shared only when you both agree to meet.")).toBeInTheDocument();
    // The band says it in its own words: the old line is not said a second time.
    expect(screen.queryByText(SITE_IDENTITY_RULE)).toBeNull();
    const record = recordSection()!;
    expect(record).toHaveTextContent("Recorded on Blueprint");
    expect(record).toHaveTextContent("What Blueprint recorded from what this site and companies pressed.");
    for (const [value, label] of [["3", "Jobs posted"], ["4", "Companies met"], ["2", "Site visits"], ["1", "Deployments agreed"],
      ["4 of 6", "Companies would work with them again"]]) expect(valueOf(record, label), label).toHaveTextContent(value);
    // Four numbers of equal weight.
    expect(record.querySelectorAll(".rb-number-headline")).toHaveLength(4);
    expect(record).toHaveTextContent("Counted since December 10, 2026, from what this site and the companies it met pressed on Blueprint. Blueprint has not checked what happened on site.");
    expect(record).not.toHaveTextContent(/Doing the job now|Finished as agreed/);
    // Deployments agreed is said once, in the panel.
    expect(screen.queryByText(/This site has agreed \d+ deployments? through Blueprint/)).toBeNull();
  });

  it("with no record shows no record panel, keeps today's line about deployments agreed, and renders the rest", () => {
    show({ siteRecord: null, siteAgreed: 2 });
    expect(recordSection()).toBeNull();
    expect(screen.queryByText("Recorded on Blueprint")).toBeNull();
    expect(screen.queryByText(/On Blueprint since/)).toBeNull();
    expect(screen.queryByText(/Usually looks at an application/)).toBeNull();
    expect(screen.getByText("This site has agreed 2 deployments through Blueprint")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "A warehouse or distribution center in Columbus, Ohio, United States" })).toBeInTheDocument();
    expect(answerOf(siteSection(), "People near the work")).toHaveTextContent("Staff work alongside");
    expect(screen.getByRole("region", { name: "How a decision gets made here" })).toBeInTheDocument();
  });

  it("treats a record the page's sanitizer refuses as no record", () => {
    show({ siteRecord: { jobsPosted: 0, companiesMet: 1, visits: 0, deployments: 0 }, siteAgreed: 1 });
    expect(recordSection()).toBeNull();
    expect(screen.getByText("This site has agreed 1 deployment through Blueprint")).toBeInTheDocument();
  });

  it("without the count of answers shows no work-again row and promises none", () => {
    const { wouldWorkAgain: _left, ...record } = FULL_RECORD;
    show({ siteRecord: record });
    const panel = recordSection()!;
    expect(panel.querySelectorAll(".rb-number-headline")).toHaveLength(4);
    expect(panel).not.toHaveTextContent("Companies would work with them again");
    expect(panel).not.toHaveTextContent(/Shown once|have answered/);
    expect(panel).not.toHaveTextContent(/\d+ of \d+/);
    expect(panel).toHaveTextContent("from what this site and the companies it met pressed on Blueprint.");
  });

  it("says \"Not answered\" only where the site was asked: the four space facts of a job listed in full", () => {
    show({ fitSummary: [], aboutSite: [SITE_IDENTITY_RULE] });
    const site = siteSection();
    for (const label of ["Clear floor by the work", "Power near the work", "Network", "Conditions at the work"])
      expect(answerOf(site, label), label).toHaveTextContent("Not answered");
    // The server sends no row for these until the site answers, and leaves some out on purpose: the page cannot know, so no row.
    for (const label of ["People near the work", "Recording at the work area", "Kind of place", "Hours a day"])
      expect(within(site).queryByText(label), label).toBeNull();
    expect(site).toHaveTextContent("The site's own answers.");
    expect(site).toHaveTextContent("Their own statement");
    // No row at all for who decides: no card.
    expect(screen.queryByRole("region", { name: "How a decision gets made here" })).toBeNull();
    // Without the kind of place, the title is the place.
    expect(screen.getByRole("heading", { name: "A site in Columbus, Ohio, United States" })).toBeInTheDocument();
  });

  it("names a row \"Not answered\" where the server named it not stated, \"Not sure\" where the site said so", () => {
    show({ fitSummary: [{ key: "funding", label: "Approval", value: null, state: "not_stated" },
      { key: "deciderRole", label: "Who you're talking to", value: null, state: "unsure" },
      { key: "timing", label: "When", value: null, state: "not_stated" }] });
    const decision = screen.getByRole("region", { name: "How a decision gets made here" });
    expect(answerOf(decision, "Approval")).toHaveTextContent(/^Not answered$/);
    expect(answerOf(decision, "Who you're talking to")).toHaveTextContent(/^Not sure$/);
    expect(answerOf(decision, "When")).toHaveTextContent(/^Not answered$/);
  });

  it("with a start date and no \"When\" row, shows no \"When\" row", () => {
    show({ fitSummary: [{ key: "funding", label: "Approval", value: "Yes, approved", state: "stated" },
      { key: "deciderRole", label: "Who you're talking to", value: "I decide", state: "stated" },
      { key: "dates", label: "Dates", value: "Start: March 2027", state: "stated" }] });
    const decision = screen.getByRole("region", { name: "How a decision gets made here" });
    expect(within(decision).queryByText("When")).toBeNull();
    expect(decision).not.toHaveTextContent("Not answered");
    expect(answerOf(decision, "Approval")).toHaveTextContent("Yes, approved");
  });

  it("on an older job listed as its card only, shows neither card and names nothing as not answered", () => {
    show({ card: true, siteRecord: null, aboutSite: [SITE_IDENTITY_RULE] });
    expect(screen.queryByRole("region", { name: "The site" })).toBeNull();
    expect(screen.queryByRole("region", { name: "How a decision gets made here" })).toBeNull();
    expect(screen.queryByText("Not answered")).toBeNull();
  });

  it("keeps a page standing when siteHas is not a list, and with no place", () => {
    show({ siteHas: null as never, place: null });
    expect(screen.queryByText("For your offer:")).toBeNull();
    expect(screen.getByRole("heading", { name: "A warehouse or distribution center" })).toBeInTheDocument();
    show({ siteHas: "has" as never, place: null, fitSummary: [] });
    expect(screen.getByRole("heading", { name: "A site" })).toBeInTheDocument();
  });

  it("says \"in the United States\" for the country alone, and leaves other places as they are", () => {
    show({ place: "United States" });
    expect(screen.getByRole("heading", { name: "A warehouse or distribution center in the United States" })).toBeInTheDocument();
    show({ place: "Canada" });
    expect(screen.getByRole("heading", { name: "A warehouse or distribution center in Canada" })).toBeInTheDocument();
  });

  it("shows the site's answers in its own card, the recording answer with the line that it is not a permission", () => {
    show();
    const site = siteSection();
    expect(answerOf(site, "Clear floor by the work")).toHaveTextContent("About two parking spaces");
    expect(answerOf(site, "Network")).toHaveTextContent("Not sure");
    expect(answerOf(site, "Conditions at the work")).toHaveTextContent("Chilled or frozen");
    expect(within(site).queryByText("Two shifts")).toBeNull();
    // The row keeps its mark; the sentence is the card's note, once.
    expect(answerOf(site, "Recording at the work area")).toHaveTextContent(/^Yes · Not a permission$/);
    expect(answerOf(site, "Kind of place")).toHaveTextContent("Warehouse or distribution center");
    expect(site).toHaveTextContent("The recording answers are the site's answer to a question, not a permission.");
    expect(site.querySelector(".rb-claim")).not.toBeNull();
    expect(site.querySelector(".rb-record")).toBeNull();
    const decision = screen.getByRole("region", { name: "How a decision gets made here" });
    expect(answerOf(decision, "Approval")).toHaveTextContent("Yes, approved");
    expect(answerOf(decision, "Who you're talking to")).toHaveTextContent("I decide");
    expect(answerOf(decision, "When")).toHaveTextContent("Within three months");
  });

  it("says for the company's own offer only what the site has", () => {
    show({ siteHas: [{ item: "floor_space", label: "Floor space", has: "has" }, { item: "power", label: "Power", has: "has_not" },
      { item: "wifi", label: "Wi-Fi", has: "not_sure" }] });
    const line = screen.getByRole("list", { name: "For your offer:" });
    expect(within(line).getAllByRole("listitem").map(item => item.textContent)).toEqual(["Floor space: has it"]);
    expect(siteSection()).toHaveTextContent("For your offer:");
    expect(line).not.toHaveTextContent(/does not have it|not sure/i);
  });

  it("does not contradict the site's own answer beside it (final2-review, Important 1)", () => {
    // The site answered "Less than a parking space"; the offer asks for floor space. The answer row says it; the offer line
    // says nothing the site did not say, and the visit check under the offer's terms says it with the site's own answer.
    show({ aboutSite: [SITE_IDENTITY_RULE, "Clear floor by the work: Less than a parking space"],
      siteHas: [{ item: "floor_space", label: "Floor space", has: "has_not" }] });
    expect(answerOf(siteSection(), "Clear floor by the work")).toHaveTextContent("Less than a parking space");
    expect(screen.queryByText("For your offer:")).toBeNull();
    expect(siteSection()).not.toHaveTextContent("does not have it");
  });

  it("does not say \"not sure\" for a site that never answered", () => {
    show({ aboutSite: [SITE_IDENTITY_RULE], siteHas: [{ item: "floor_space", label: "Floor space", has: "not_sure" }] });
    expect(answerOf(siteSection(), "Clear floor by the work")).toHaveTextContent("Not answered");
    expect(screen.queryByText("For your offer:")).toBeNull();
    expect(siteSection()).not.toHaveTextContent(/not sure/i);
  });

  it("shows no offer line when there is nothing for the offer", () => {
    show({ siteHas: [] });
    expect(screen.queryByText("For your offer:")).toBeNull();
    show({ siteHas: undefined });
    expect(screen.queryByText("For your offer:")).toBeNull();
  });

  it("shows the site's other jobs under their heading, below the rest", () => {
    show({ otherJobs: <p>Two other jobs</p> });
    const jobs = screen.getByRole("region", { name: "This site's other jobs" });
    expect(jobs).toHaveTextContent("Two other jobs");
  });

  it("never says pilot, and names no price", () => {
    const { container } = show({ siteHas: [{ item: "power", label: "Power", has: "has" }], otherJobs: <p>One other job</p> });
    expect(container.textContent).not.toMatch(/pilot|\$/i);
  });
});

const auth = vi.hoisted(() => ({ loading: false, currentUser: { uid: "u1", email: "team@example.test" } }));
vi.mock("@/contexts/AuthContext", () => ({ useOptionalAuth: () => auth, useAuth: () => auth }));
vi.mock("@/lib/firebaseAuthHeaders", () => ({ withFirebaseAuthHeaders: async (_user: unknown, headers: Record<string, string> = {}) =>
  ({ ...headers, Authorization: "Bearer test-token" }) }));
vi.mock("@/lib/csrf", () => ({ withCsrfHeader: async (headers: Record<string, string>) => ({ ...headers, "X-CSRF-Token": "local-test" }) }));
vi.mock("wouter", () => ({ useParams: () => ({ jobId: "job-1" }), Link: ({ href, children }: { href: string; children: unknown }) =>
  <a href={href}>{children as never}</a> }));

const PAGE: CompanyJobPage = { schemaVersion: "company_job_page.v1", id: "job-1", title: "Carton palletizing opportunity",
  taskFamily: "Pallet handling", headline: "Stack cartons on pallets", headlineFacts: [], fitSummary: ALL_ROWS, simulationStatus: null,
  visitMustConfirm: [], aboutSite: BASE.aboutSite, publishedAtIso: "2026-11-28T09:00:00.000Z", sentence: "Stack cartons onto the pallet.",
  jobFacts: [], country: "Columbus, Ohio, United States", video: { state: "none" }, described: true, videoAsk: { askedAtIso: null },
  simulation: { state: "not_finished" }, simulationDownload: { state: "not_finished" }, myAnswer: null, packetFacts: null,
  responseStatement: { version: COMPANY_RESPONSE_STATEMENT_VERSION, text: COMPANY_RESPONSE_STATEMENT },
  validated: { emailVerified: true, answered: 5, video: false }, siteAgreed: 1, siteRecord: FULL_RECORD as CompanyJobPage["siteRecord"],
  moreFromSite: { siteRef: "s-1", others: 1, here: 1, elsewhere: 0, jobs: [{ id: "job-2", headline: "Wrap pallets", taskFamily: "Pallet handling",
    thumbnailUrl: null, place: "Columbus, Ohio, United States" }] } as unknown as CompanyJobPage["moreFromSite"] };

describe("the site profile on the company's job page", () => {
  const fetchMock = vi.fn();
  beforeEach(() => { fetchMock.mockReset(); vi.stubGlobal("fetch", fetchMock); });
  it("leads the site block, with the other jobs inside it and the old list gone", async () => {
    fetchMock.mockResolvedValue({ ok: true, status: 200, json: async () => ({ item: PAGE }) });
    const { default: CompanyJob } = await import("@/pages/CompanyJob");
    render(<CompanyJob />);
    const record = await screen.findByRole("region", { name: "This site on Blueprint" });
    const profile = record.closest(".sp")!;
    expect(within(profile as HTMLElement).getByRole("region", { name: "This site's other jobs" })).toHaveTextContent("Wrap pallets");
    expect(screen.queryByRole("list", { name: "About the site" })).toBeNull();
    expect(screen.queryByText("This site has agreed 1 deployment through Blueprint")).toBeNull();
    expect(screen.getAllByText("Deployments agreed")).toHaveLength(1);
  });

  it("with no record keeps today's line about deployments agreed", async () => {
    fetchMock.mockResolvedValue({ ok: true, status: 200, json: async () => ({ item: { ...PAGE, siteRecord: null } }) });
    const { default: CompanyJob } = await import("@/pages/CompanyJob");
    render(<CompanyJob />);
    expect(await screen.findByText("This site has agreed 1 deployment through Blueprint")).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "This site on Blueprint" })).toBeNull();
    expect(screen.getByRole("region", { name: "The site" })).toBeInTheDocument();
  });
});

describe("the company's job page says each fact once (polish round 1)", () => {
  const fetchMock = vi.fn();
  beforeEach(() => { fetchMock.mockReset(); vi.stubGlobal("fetch", fetchMock); });
  const FULL_ROWS = [
    { key: "weight", label: "Weight", value: "5 to 15 kg (11 to 33 lb)", state: "stated" },
    { key: "hours", label: "Hours a day", value: "Two shifts", state: "stated" },
    { key: "peopleOnJob", label: "People on the job", value: "2 to 3", state: "stated" },
    { key: "timing", label: "When", value: "Within three months", state: "stated" },
    { key: "funding", label: "Approval", value: "Yes, approved", state: "stated" },
    { key: "deciderRole", label: "Who you're talking to", value: "I decide", state: "stated" },
    { key: "recording", label: "Recording at the work area", value: "Yes, with faces and screens kept out", state: "stated" },
    { key: "training", label: "Using recordings to improve its robot", value: "Only for the robot working here", state: "stated" },
    { key: "peopleNear", label: "People near the work", value: "Staff work alongside", state: "stated" },
    { key: "mistakeCost", label: "A mistake means", value: "Product is wasted", state: "stated" },
    { key: "siteKind", label: "Kind of place", value: "Warehouse or distribution center", state: "stated" },
  ] as CompanyJobPage["fitSummary"];
  const SPACE = { "Clear floor by the work": "About two parking spaces", "Power near the work": "Ordinary wall outlets",
    "Network": "Wi-Fi a visitor's device can join", "Conditions at the work": "Chilled or frozen" };
  const FULL: CompanyJobPage = { ...PAGE, headlineFacts: [], validated: undefined, fitSummary: FULL_ROWS,
    aboutSite: [SITE_IDENTITY_RULE, ...Object.entries(SPACE).map(([label, value]) => `${label}: ${value}`)] };
  const exactlyOnce = (text: string) => expect(screen.getAllByText(text, { exact: true }), text).toHaveLength(1);
  const glanceTerms = () => within(screen.getByLabelText("The site's answers")).getAllByRole("term").map(term => term.textContent);

  it("shows every answer the page showed before exactly once, each label once", async () => {
    fetchMock.mockResolvedValue({ ok: true, status: 200, json: async () => ({ item: FULL }) });
    const { default: CompanyJob } = await import("@/pages/CompanyJob");
    render(<CompanyJob />);
    await screen.findByRole("region", { name: "The site" });
    for (const row of FULL_ROWS) { exactlyOnce(row.label); exactlyOnce(row.value!); }
    for (const [label, value] of Object.entries(SPACE)) { exactlyOnce(label); exactlyOnce(value); }
    // At a glance keeps the job's facts and the two answers the profile does not show.
    expect(glanceTerms()).toEqual(["Weight", "Hours a day", "People on the job", "Using recordings to improve its robot", "A mistake means"]);
    // The permission sentence once, with the Recording row; the unchecked-answers line stays, as At a glance still holds site answers.
    expect(screen.getAllByText(/not a permission\. Any recording is agreed/)).toHaveLength(1);
    expect(screen.getByRole("region", { name: "The site" })).toHaveTextContent("The recording answers are the site's answer to a question");
    expect(screen.getByText("The site's own answers. Blueprint has not checked them.")).toBeInTheDocument();
  });

  it("drops the unchecked-answers line under At a glance when it holds no answer of the site's", async () => {
    // Only the object, read from the video, is left for At a glance: no answer of the site's.
    const rows = [{ key: "object", label: "Object", value: "cartons", state: "from_video" },
      ...FULL_ROWS.filter(row => !["weight", "hours", "peopleOnJob", "training", "mistakeCost"].includes(row.key))] as CompanyJobPage["fitSummary"];
    fetchMock.mockResolvedValue({ ok: true, status: 200, json: async () => ({ item: { ...FULL, fitSummary: rows } }) });
    const { default: CompanyJob } = await import("@/pages/CompanyJob");
    render(<CompanyJob />);
    await screen.findByRole("region", { name: "The site" });
    expect(glanceTerms()).toEqual(["Object"]);
    expect(screen.queryByText("The site's own answers. Blueprint has not checked them.")).toBeNull();
    expect(screen.getAllByText(/not a permission\. Any recording is agreed/)).toHaveLength(1);
  });

  it("puts the job and the response before the site profile", async () => {
    fetchMock.mockResolvedValue({ ok: true, status: 200, json: async () => ({ item: FULL }) });
    const { default: CompanyJob } = await import("@/pages/CompanyJob");
    render(<CompanyJob />);
    const site = await screen.findByRole("region", { name: "The site" });
    for (const name of ["The job", "Your response"])
      expect(screen.getByRole("region", { name }).compareDocumentPosition(site) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("on an older job listed as its card only, leaves At a glance as today", async () => {
    fetchMock.mockResolvedValue({ ok: true, status: 200, json: async () => ({ item: { ...FULL, card: true, siteRecord: null } }) });
    const { default: CompanyJob } = await import("@/pages/CompanyJob");
    render(<CompanyJob />);
    await screen.findByLabelText("The site's answers");
    expect(glanceTerms()).toEqual(FULL_ROWS.map(row => row.label));
    expect(screen.queryByRole("region", { name: "The site" })).toBeNull();
    expect(screen.queryByRole("region", { name: "How a decision gets made here" })).toBeNull();
    expect(screen.queryByText("Not answered")).toBeNull();
    expect(screen.getAllByText(/not a permission\. Any recording is agreed/)).toHaveLength(1);
  });
});
