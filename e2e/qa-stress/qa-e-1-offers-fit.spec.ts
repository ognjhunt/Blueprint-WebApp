/**
 * Lane E, stress test of 2026-11-29: deployment offers on jobs posted with no video. Offers published under each offer
 * statement, invalid offers refused at save, the fit on paper against a matrix of site answers, the site's page showing
 * the offers that fit at once after posting, the one "an offer fits" email per job, and the public companies list.
 *
 * Harness: real handlers on the Firebase emulators (`scripts/qa/answer-journey-local-app.ts`); no video anywhere.
 */
import { test, expect } from "@playwright/test";
import { ORIGIN, csrf, jobRecord, outbox, PRICE_PATTERN, companyIdOf } from "../helpers/journey";
import { PILOT_OFFER_STATEMENT_VERSION } from "../../client/src/lib/pilotOffers";
import { approvedCompany, gap, gapHolds, gaps, dumpOutbox, EVIDENCE, log, offerFor, postDescribed, proveByEmail, qaCompany, saveOffer, siteOffers,
  siteStatus, tap, until, type QaCompany, type Site } from "./qa-e-helpers";

test.describe.configure({ mode: "serial" });
test.use({ viewport: { width: 1440, height: 900 } });

const stamp = String(Date.now());
const missing: string[] = [];
const outsideRequests: string[] = [];
const companies: Record<string, QaCompany> = {};
const sites: Site[] = [];
let siteNumber = 100;
const PICK = "Move cartons from the conveyor onto the cart.";
const STACK = "Stack cartons onto pallets at the end of the packing line.";
const MOP = "Mop the floor of the warehouse aisles each night.";
const UNLOAD = "Unload boxes from the truck trailer onto the dock.";
const OTHER = "Water the plants along the greenhouse benches every morning.";
const TOTES = "Move totes between the receiving area and the shipping dock.";

test("offers under each statement, invalid offers refused at save", async ({ request }) => {
  test.setTimeout(300_000);
  for (const word of ["alder", "birch", "cedar", "dogwood", "gum", "ivy", "juniper"]) {
    companies[word] = qaCompany(word, stamp);
    await approvedCompany(request, companies[word]);
  }
  const { alder, birch, cedar, dogwood, gum, ivy, juniper } = companies;
  // `.1` lists nobody publicly, and may not carry robots or past work.
  expect((await saveOffer(request, alder, { kinds: ["pick_and_place"], statementVersion: PILOT_OFFER_STATEMENT_VERSION })).status).toBe(200);
  const alderWithRobots = await saveOffer(request, alder, { kinds: ["pick_and_place"], statementVersion: PILOT_OFFER_STATEMENT_VERSION,
    robots: { kinds: ["arm"], models: ["UR10e"] } });
  expect(alderWithRobots.status).toBe(400);
  // `.2`: listed, with robots and its own past work.
  const birchSaved = await saveOffer(request, birch, { kinds: ["pick_and_place", "palletizing"], maxKg: 10, states: ["TX"],
    sitePays: { kind: "monthly", low: 2000, high: 3000 }, robots: { kinds: ["arm", "mobile"], models: ["UR10e", "Fanuc M-20iD"] },
    pastWork: [{ kind: "palletizing", robot: "arm", year: 2025, line: "Palletized mixed cartons at a regional food warehouse" }] });
  expect(birchSaved.status, JSON.stringify(birchSaved.body)).toBe(200);
  expect(birchSaved.body?.offer?.publicSlug).toMatch(/^c-[a-f0-9]{20}$/);
  expect(birchSaved.body?.offer?.publicSlug).not.toContain(companyIdOf(birch.email).slice(0, 20));
  expect((await saveOffer(request, cedar, { kinds: ["palletizing"], minHours: "two_shifts", sitePays: { kind: "once", low: 5000, high: 8000 } })).status).toBe(200);
  expect((await saveOffer(request, dogwood, { kinds: ["cleaning"], maxSide: "under_30cm", states: ["OH", "MI"] })).status).toBe(200);
  expect((await saveOffer(request, gum, { kinds: ["unloading", "transport"] })).status).toBe(200);
  // Paused: no site sees it, and it is not listed.
  expect((await saveOffer(request, ivy, { kinds: ["pick_and_place"], published: false })).status).toBe(200);

  // Refused at save (spec 10; Part E): each answer, for the record.
  const refusals: Array<[string, Record<string, unknown>, number]> = [
    ["robot model with a phone number", { robots: { kinds: ["arm"], models: ["UR10e call 4155550199"] } }, 400],
    ["robot model with an email", { robots: { kinds: ["arm"], models: [juniper.email] } }, 400],
    ["robot model with a link", { robots: { kinds: ["arm"], models: ["see juniper.example.test/robots"] } }, 400],
    ["robot model with its contact person's name", { robots: { kinds: ["arm"], models: [juniper.contact] } }, 400],
    ["past work naming a business", { pastWork: [{ kind: "pick_and_place", robot: "arm", year: 2024, line: "Picked parcels for Harbor Fresh Foods" }] }, 400],
    ["past work naming a person", { pastWork: [{ kind: "pick_and_place", robot: "arm", year: 2024, line: "Worked with Dana Whitfield on a cell" }] }, 400],
    ["past work with a street address", { pastWork: [{ kind: "pick_and_place", robot: "arm", year: 2024, line: "Built a cell at 12 Testfield Road" }] }, 400],
    ["past work with an email", { pastWork: [{ kind: "pick_and_place", robot: "arm", year: 2024, line: `Ask us at ${juniper.email}` }] }, 400],
    ["past work link off its website", { pastWork: [{ kind: "pick_and_place", robot: "arm", year: 2024, line: "Picked parcels", url: "https://elsewhere.example.test/case" }] }, 400],
    ["past work in the future", { pastWork: [{ kind: "pick_and_place", robot: "arm", year: 2099, line: "Picked parcels" }] }, 400],
    ["booking link off its website", { bookingUrl: "https://elsewhere.example.test/book" }, 400],
    ["booking link over http", { bookingUrl: "http://calendly.com/juniper" }, 400],
    ["booking link with credentials", { bookingUrl: "https://user:pass@calendly.com/juniper" }, 400],
    ["booking link on a lookalike host", { bookingUrl: "https://calendly.com.elsewhere.example.test/juniper" }, 400],
    ["booking link on a near host", { bookingUrl: "https://calendly.co/juniper" }, 400],
    ["booking link as script", { bookingUrl: "javascript:alert(1)" }, 400],
    ["a range with the lower amount second", { sitePays: { kind: "monthly", low: 3000, high: 2000 } }, 400],
    ["an unknown statement version", { statementVersion: "deployment-offer-2026-11-28.3" }, 400],
    // Accepted, for contrast: a brand in a robot model, a listed scheduling service, its own website host.
    ["a brand in a robot model", { robots: { kinds: ["arm"], models: ["ABB IRB 6700"] } }, 200],
    ["a listed scheduling service", { bookingUrl: "https://calendly.com/juniper-qa" }, 200],
    ["a scheduling service's subdomain", { bookingUrl: "https://team.cal.com/juniper-qa" }, 200],
    ["its own website, www", { bookingUrl: `https://www.${new URL(juniper.website).host}/book` }, 200],
    ["past work in lower case naming a customer", { pastWork: [{ kind: "pick_and_place", robot: "arm", year: 2024, line: "picked returns for costco and walmart" }] }, 400],
  ];
  const results: Array<Record<string, unknown>> = [];
  for (const [label, change, expected] of refusals) {
    const saved = await saveOffer(request, juniper, { kinds: ["machine_tending"], states: ["AK"], ...change } as never);
    results.push({ label, expected, status: saved.status, error: saved.body?.error ?? null });
  }
  await log("offer-saves", { results });
  // The record first, then each answer against what the guides say. E-3 (fixed, owner 2026-11-29): the model name check
  // reads each past-work line at save, so customers named in lower case are refused with the rule-based sentence.
  const differ = results.filter(row => row.status !== row.expected);
  const lowerCase = results.find(row => row.label === "past work in lower case naming a customer");
  await gap("past-work-lowercase-name", lowerCase?.status === 400
    && lowerCase.error === "Leave out the names of customers, people and brands in your past work: say what the job was, not who it was for.", lowerCase);
  expect(differ, "offer saves answered differently than expected").toEqual([]);
  // What a refused save left: the booking link is the last accepted one, and nothing refused was stored.
  const own = await (await request.get(`${ORIGIN}/api/site-worlds/pilot-offer`, { headers: { Authorization: `Bearer ${juniper.token}` } })).json();
  await log("offer-saves", { juniperStored: { bookingUrl: own.offer?.bookingUrl, robots: own.offer?.robots, pastWork: own.offer?.pastWork } });
  expect(JSON.stringify(own.offer?.robots ?? {})).not.toMatch(/4155550199|@/);
  expect(JSON.stringify(own.offer?.pastWork ?? [])).not.toMatch(/costco|walmart/);
  // Juniper ends unpublished so it never fits a job in this run.
  expect((await saveOffer(request, juniper, { kinds: ["machine_tending"], states: ["AK"], published: false })).status).toBe(200);
});

/** One site, posted, answered and proven (unless `unproven`). */
async function site(browser: import("@playwright/test").Browser, request: import("@playwright/test").APIRequestContext,
  task: string, place: string, taps: Array<[string, string]> = [], options: { unproven?: boolean } = {}) {
  const posted = await postDescribed(browser, missing, { n: ++siteNumber, stamp, place, task });
  posted.context.on("request", req => { const url = new URL(req.url()); if (!/^(127\.0\.0\.1|localhost)$/.test(url.hostname)) outsideRequests.push(url.host); });
  sites.push(posted);
  for (const [key, code] of taps) await tap(posted, key, code);
  if (!options.unproven) await proveByEmail(request, posted);
  return posted;
}

const shownNames = async (posted: Site) => ((await siteOffers(posted))?.offers ?? []).map(offer => offer.company.name);

test("the fit on paper against the site's answers; an unanswered question never rules an offer out", async ({ browser, request }) => {
  test.setTimeout(600_000);
  const { alder, birch, cedar, dogwood, gum, ivy } = companies;
  type Row = { job: string; task: string; place: string; taps: Array<[string, string]>; expect: Record<string, "shown" | "out" | string[]> };
  // "shown": shown; "out": not shown; a list: shown with exactly these facts unchecked.
  const matrix: Row[] = [
    { job: "pick, TX, no answers", task: PICK, place: "Austin, TX", taps: [], expect: { alder: [], birch: ["weight"], cedar: "out", dogwood: "out", gum: "out", ivy: "out" } },
    { job: "pick, TX, 15-30 kg", task: PICK, place: "Austin, TX", taps: [["weight", "15_30kg"]], expect: { alder: [], birch: "out" } },
    { job: "pick, TX, under 5 kg", task: PICK, place: "Austin, Texas", taps: [["weight", "under_5kg"]], expect: { alder: [], birch: [] } },
    { job: "pick, TX, 5-15 kg", task: PICK, place: "Austin, TX, USA", taps: [["weight", "5_15kg"]], expect: { birch: ["weight"] } },
    { job: "pick, TX, weight not sure", task: PICK, place: "Austin, TX", taps: [["weight", "unsure"]], expect: { birch: ["weight"] } },
    { job: "pick, OH, under 5 kg", task: PICK, place: "Columbus, Ohio", taps: [["weight", "under_5kg"]], expect: { alder: [], birch: "out" } },
    { job: "pick, no state", task: PICK, place: "Springfield", taps: [["weight", "under_5kg"]], expect: { alder: ["region"], birch: ["region"] } },
    { job: "stack, TX, one shift", task: STACK, place: "Dallas, TX", taps: [["hours", "one_shift"]], expect: { cedar: "out", birch: ["weight"], alder: "out" } },
    { job: "stack, TX, two shifts", task: STACK, place: "Dallas, TX", taps: [["hours", "two_shifts"]], expect: { cedar: [] } },
    { job: "stack, TX, around the clock", task: STACK, place: "Dallas, TX", taps: [["hours", "around_the_clock"]], expect: { cedar: [] } },
    { job: "stack, TX, hours not sure", task: STACK, place: "Dallas, TX", taps: [["hours", "unsure"]], expect: { cedar: ["hours"] } },
    { job: "mop, OH, under 30 cm", task: MOP, place: "Cleveland, Ohio", taps: [["size", "under_30cm"]], expect: { dogwood: [], alder: "out" } },
    { job: "mop, OH, over 60 cm", task: MOP, place: "Cleveland, Ohio", taps: [["size", "over_60cm"]], expect: { dogwood: "out" } },
    { job: "mop, MI, no size", task: MOP, place: "Detroit, Michigan", taps: [], expect: { dogwood: ["size"] } },
    { job: "mop, TX", task: MOP, place: "Houston, TX", taps: [["size", "under_30cm"]], expect: { dogwood: "out" } },
    { job: "unload, TX", task: UNLOAD, place: "El Paso, TX", taps: [], expect: { gum: [], alder: "out", birch: "out" } },
    { job: "other kind, OH", task: OTHER, place: "Toledo, Ohio", taps: [], expect: { alder: ["job_type"], gum: ["job_type"], dogwood: ["job_type", "size"], birch: "out", cedar: ["job_type", "hours"] } },
    // E-4, fixed (owner-approved): the sentence reads as moving things between places (the transport kind), so an offer
    // that takes that fits it and one that takes only picking and placing does not.
    { job: "totes between places, TX", task: TOTES, place: "Austin, TX", taps: [], expect: { gum: [], alder: "out", birch: "out" } },
  ];
  const outcomes: Array<Record<string, unknown>> = [];
  for (const row of matrix) {
    const posted = await site(browser, request, row.task, row.place, row.taps);
    const offers = (await siteOffers(posted))?.offers ?? [];
    const seen: Record<string, unknown> = {};
    for (const [word, expected] of Object.entries(row.expect)) {
      const offer = offers.find(item => item.company.name === companies[word].name);
      const actual = offer ? [...offer.unknown].sort() : "out";
      seen[word] = actual;
      const ok = expected === "out" ? !offer : expected === "shown" ? Boolean(offer)
        : Boolean(offer) && JSON.stringify([...expected].sort()) === JSON.stringify(actual);
      outcomes.push({ job: row.job, requestId: posted.requestId, company: word, expected, actual, ok });
    }
    await log("fit-matrix", { job: row.job, requestId: posted.requestId, seen, all: offers.map(offer => ({ name: offer.company.name, unknown: offer.unknown,
      weightPartly: offer.weightPartly ?? false })) });
  }
  await dumpOutbox(request, "fit-matrix", sites.map(item => item.requestId));
  // Every cell of the matrix, then the one about "moving things between places" on its own (a finding, if it fails).
  const wrong = outcomes.filter(row => !row.ok);
  await gap("transport-never-fits-described", wrong.filter(row => row.job === "totes between places, TX").length === 0,
    wrong.filter(row => row.job === "totes between places, TX"));
  expect(wrong.filter(row => row.job !== "totes between places, TX"), "fit cells answered differently than the rule").toEqual([]);
  // The weight range only partly under the limit is said so.
  const partly = (await siteOffers(sites[3]))?.offers.find(offer => offer.company.name === birch.name);
  expect(partly?.weightPartly).toBe(true);
});

test("the site's page shows the offers that fit at once after posting, before any video, and its figure as the company's own", async ({ browser, request }) => {
  test.setTimeout(300_000);
  const { alder, birch } = companies;
  const posted = await postDescribed(browser, missing, { n: ++siteNumber, stamp, place: "Austin, TX", task: PICK });
  sites.push(posted);
  posted.context.on("request", req => { const url = new URL(req.url()); if (!/^(127\.0\.0\.1|localhost)$/.test(url.hostname)) outsideRequests.push(url.host); });
  const page = posted.page;
  // Listed as it is posted (owner, 2026-12-02), before its poster opens the emailed link: the offers that fit, each with
  // its button; the press itself asks for the emailed link's proof (finding I-2).
  const section = page.locator("section.site-pilot-offers");
  await expect(section).toBeVisible({ timeout: 30_000 });
  await expect(section.getByRole("heading", { name: "Deployment offers that fit your job" })).toBeVisible();
  await expect(section.getByRole("heading", { name: alder.name })).toBeVisible();
  await expect(section.getByRole("heading", { name: birch.name })).toBeVisible();
  await expect(section.getByRole("button", { name: "Ask to meet" })).toHaveCount(2);
  await page.screenshot({ path: `${EVIDENCE}/screens/fit-before-proof.png`, fullPage: true });
  const waitingText = await section.innerText();
  await log("site-page", { case: "before proof", requestId: posted.requestId, text: waitingText });
  // The company's own figure, and that Blueprint does not check it.
  const birchCard = section.getByRole("listitem").filter({ has: page.getByRole("heading", { name: birch.name }) });
  await expect(birchCard).toContainText("$2,000 to $3,000");
  await expect(birchCard).toContainText("Company's figure, not a quote");
  await expect(section).toContainText("Each offer is the company's own, made before a site visit. Blueprint does not check or guarantee it.");
  // No icon is stored for a company whose website the harness cannot reach: its initials.
  await expect(birchCard.locator("img")).toHaveCount(0);
  // Once proven, each card keeps its button.
  await proveByEmail(request, posted);
  await page.reload();
  await expect(section.getByRole("button", { name: "Ask to meet" }).first()).toBeVisible({ timeout: 30_000 });
  await page.screenshot({ path: `${EVIDENCE}/screens/fit-after-proof.png`, fullPage: true });
  // The company's page from its name: a `.2` company's header and more, with its terms beside it.
  await birchCard.getByRole("button", { name: birch.name }).click();
  const drawer = page.getByRole("dialog");
  await expect(drawer).toContainText("Their own work");
  await expect(drawer).toContainText("Company's figure, not a quote");
  const drawerText = await drawer.innerText();
  await page.screenshot({ path: `${EVIDENCE}/screens/fit-company-drawer.png`, fullPage: true });
  await log("site-page", { case: "company drawer", text: drawerText });
  await gap("drawer-figure-not-checked-line", /Blueprint does not check/.test(drawerText), drawerText.slice(0, 2000));
  expect(drawerText).not.toContain(birch.email);
  expect(drawerText).not.toContain(birch.contact);
  await page.keyboard.press("Escape");
});

test("the site is emailed once per job when an offer first fits: no company name, no figure", async ({ browser, request }) => {
  test.setTimeout(300_000);
  const { birch, cedar, alder } = companies;
  // Every proven job so far had an offer that fits when it was sent: one notice each, at most.
  const proven = sites.filter(item => item.emailToken);
  const counts: Record<string, number> = {};
  for (const item of proven) {
    const rows = await outbox(request, item.requestId);
    counts[item.requestId] = rows.filter(row => row.kind === "site_offers_fit").length;
    for (const row of rows.filter(entry => entry.kind === "site_offers_fit")) {
      const words = `${row.subject}\n${row.body}`;
      for (const company of Object.values(companies)) expect(words).not.toContain(company.name);
      expect(words).not.toMatch(PRICE_PATTERN);
      expect(words).not.toMatch(/\$|\d+ (?:offers|companies)/);
      expect(row.to).toBe(item.email.toLowerCase());
    }
  }
  const expected: Record<string, number> = {};
  for (const item of proven) expected[item.requestId] = ((await siteOffers(item))?.offers.length ?? 0) > 0 ? 1 : 0;
  await log("offer-notice", { counts, expected });
  // A job is listed as it is posted (owner, 2026-12-02), so its one notice may be queued before the site's own answers rule
  // an offer out. The outbox checks the fit again before it sends (`siteOfferNoticeIsCurrent`): such a notice is never sent.
  for (const item of proven) {
    expect.soft(counts[item.requestId], `${item.requestId}: one notice at most`).toBeLessThanOrEqual(1);
    if (expected[item.requestId] === 1) expect.soft(counts[item.requestId], `${item.requestId}: its notice`).toBe(1);
    else expect.soft((await outbox(request, item.requestId)).filter(row => row.kind === "site_offers_fit" && row.status === "sent"),
      `${item.requestId}: nothing fits now, so nothing was sent`).toEqual([]);
  }
  // A job with nothing that fits when it is sent: no notice; then a company publishes an offer that fits, and the sweep
  // queues the job's one notice; a second offer and a second sweep send none more.
  const lone = await site(browser, request, MOP, "Anchorage, Alaska", [["size", "under_30cm"]]);
  expect((await outbox(request, lone.requestId)).filter(row => row.kind === "site_offers_fit")).toEqual([]);
  expect((await siteOffers(lone))?.offers ?? []).toEqual([]);
  const kapok = companies.kapok = qaCompany("kapok", stamp);
  await approvedCompany(request, kapok);
  expect((await saveOffer(request, kapok, { kinds: ["cleaning"], states: ["AK"], sitePays: { kind: "once", low: 900, high: 1200 } })).status).toBe(200);
  const swept = await (await request.post(`${ORIGIN}/api/reliability/offer-notices`)).json();
  await log("offer-notice", { sweep: swept });
  const notices = await until(() => outbox(request, lone.requestId), rows => rows.some(row => row.kind === "site_offers_fit"));
  expect(notices.filter(row => row.kind === "site_offers_fit")).toHaveLength(1);
  const larch = companies.larch = qaCompany("larch", stamp);
  await approvedCompany(request, larch);
  expect((await saveOffer(request, larch, { kinds: ["cleaning"], states: "all_us" })).status).toBe(200);
  await request.post(`${ORIGIN}/api/reliability/offer-notices`);
  await request.post(`${ORIGIN}/api/reliability/offer-notices`);
  expect((await outbox(request, lone.requestId)).filter(row => row.kind === "site_offers_fit")).toHaveLength(1);
  await dumpOutbox(request, "offer-notice", [lone.requestId]);
  void birch; void cedar; void alder;
});

test("the public companies list and pages: `.2` only, no contact detail, opaque slugs, nothing for a guess or an id", async ({ browser, request }) => {
  test.setTimeout(300_000);
  const { alder, birch, cedar, dogwood, gum, ivy, juniper } = companies;
  const list = await (await request.get(`${ORIGIN}/api/public/companies`)).json() as { companies: Array<Record<string, any>>; total: number };
  const names = list.companies.map(card => card.name);
  await log("public-list", { names, total: list.total });
  for (const listed of [birch, cedar, dogwood, gum]) expect(names, listed.word).toContain(listed.name);
  for (const unlisted of [alder, ivy, juniper]) expect(names, unlisted.word).not.toContain(unlisted.name);
  const text = JSON.stringify(list);
  for (const company of Object.values(companies)) {
    for (const secret of [company.email, company.contact, companyIdOf(company.email)]) expect(text).not.toContain(secret);
  }
  // No terms on the list: no figure of a company's.
  expect(text).not.toMatch(/sitePays|"terms"|"weeks"|"low"|"high"/);
  const birchCard = list.companies.find(card => card.name === birch.name)!;
  expect(birchCard.slug).toMatch(/^c-[a-f0-9]{20}$/);
  const profile = await (await request.get(`${ORIGIN}/api/public/companies/${birchCard.slug}`)).json();
  await log("public-list", { birchProfile: profile });
  expect(profile.profile.name).toBe(birch.name);
  expect(profile.profile.onBlueprint).toEqual({ introductions: 0, visits: 0, deployments: 0 });
  const profileText = JSON.stringify(profile);
  for (const secret of [birch.email, birch.contact, companyIdOf(birch.email), "2000", "3000"]) expect(profileText).not.toContain(secret);
  // Guessing and ids give nothing.
  const birchId = companyIdOf(birch.email);
  const guesses = [`c-${birchId.slice(0, 20)}`, birchId, `c-${"0".repeat(20)}`, birchCard.slug.toUpperCase(), `${birchCard.slug}0`,
    encodeURIComponent(birch.name), "..%2F..%2Fpilot-offer", `c-${birchCard.slug.slice(2, 21)}`];
  const answers: Record<string, number> = {};
  for (const guess of guesses) answers[guess] = (await request.get(`${ORIGIN}/api/public/companies/${guess}`)).status();
  await log("public-list", { guesses: answers });
  expect(Object.values(answers).every(status => status === 404)).toBe(true);
  // `.1` and paused companies have no page: their offers carry no slug that a guess could find.
  for (const filter of ["kind=cleaning", "state=OH", "robot=mobile", "state=ZZ", "kind=<script>"]) {
    const filtered = await (await request.get(`${ORIGIN}/api/public/companies?${filter}`)).json();
    await log("public-list", { filter, names: filtered.companies.map((card: { name: string }) => card.name) });
  }
  // The pages a visitor sees, in a browser that holds no account.
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  await page.goto("/companies");
  await expect(page.getByText(birch.name).first()).toBeVisible({ timeout: 30_000 });
  await page.screenshot({ path: `${EVIDENCE}/screens/companies-list.png`, fullPage: true });
  const listText = await page.locator("body").innerText();
  expect(listText).not.toContain(alder.name);
  expect(listText).not.toMatch(PRICE_PATTERN);
  await page.goto(`/companies/${birchCard.slug}`);
  await expect(page.getByRole("heading", { name: birch.name })).toBeVisible({ timeout: 30_000 });
  await page.screenshot({ path: `${EVIDENCE}/screens/company-page.png`, fullPage: true });
  const pageText = await page.locator("body").innerText();
  await log("public-list", { pageText });
  for (const secret of [birch.email, birch.contact, "$2,000"]) expect(pageText).not.toContain(secret);
  await page.goto(`/companies/c-${birchId.slice(0, 20)}`);
  await expect(page.getByText("This company page does not exist.")).toBeVisible({ timeout: 30_000 });
  // A listed company that pauses its offer leaves the list and its page at once (a save empties the list's cache).
  const cedarSlug = list.companies.find(card => card.name === cedar.name)?.slug;
  expect(cedarSlug).toMatch(/^c-[a-f0-9]{20}$/);
  expect((await saveOffer(request, cedar, { kinds: ["palletizing"], minHours: "two_shifts", published: false,
    sitePays: { kind: "once", low: 5000, high: 8000 } })).status).toBe(200);
  const afterPause = await (await request.get(`${ORIGIN}/api/public/companies`)).json() as { companies: Array<{ name: string }> };
  expect(afterPause.companies.map(card => card.name)).not.toContain(cedar.name);
  expect((await request.get(`${ORIGIN}/api/public/companies/${cedarSlug}`)).status()).toBe(404);
  // Phone width: no horizontal scroll on the list.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/companies");
  await expect(page.getByText(birch.name).first()).toBeVisible({ timeout: 30_000 });
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  await page.screenshot({ path: `${EVIDENCE}/screens/companies-list-phone.png`, fullPage: true });
  await gap("companies-phone-overflow", overflow <= 1, { overflow });
  await context.close();
});

/* The findings this driver records (findings.json, lane E), each asserting the right behaviour: marked to fail until fixed. */
const KNOWN: Array<[string, string]> = [
];
/* Findings fixed since: each now a passing check of the right behaviour. */
const FIXED: Array<[string, string]> = [
  ["past-work-lowercase-name", "E-3 (fixed): a past-work line naming customers in lower case is refused at save, with the rule-based sentence"],
  ["transport-never-fits-described", "E-4 (fixed): a transport offer fits a described job about moving things between places"],
];
for (const [id, title] of FIXED) test(title, async () => {
  expect(gapHolds(id).length, `the driver recorded ${id}`).toBeGreaterThan(0);
  expect(gapHolds(id).every(entry => entry.ok)).toBe(true);
});
for (const [id, title] of KNOWN) test(title, async () => {
  test.fail(true, `finding ${title.split(":")[0]} (qa-2026-11-29/e/findings.json)`);
  expect(gapHolds(id).length, `the driver recorded ${id}`).toBeGreaterThan(0);
  expect(gapHolds(id).every(entry => entry.ok)).toBe(true);
});
test("no gap recorded beyond the known findings", async () => {
  expect(gaps.filter(entry => !entry.ok && !KNOWN.some(([id]) => id === entry.id)).map(entry => entry.id)).toEqual([]);
});

test.afterAll(async ({ request }) => {
  await dumpOutbox(request, "fit-all", sites.map(item => item.requestId));
  await log("fit-run", { jobs: sites.length, companies: Object.keys(companies).length, missing, outsideRequests: [...new Set(outsideRequests)],
    records: await Promise.all(sites.map(async item => ({ requestId: item.requestId, ...(await jobRecord(request, item.requestId)).access }))) });
  for (const item of sites) await item.context.close().catch(() => undefined);
  void csrf; void siteStatus; void offerFor;
});
