// @vitest-environment node
/**
 * Public pages per job, with identity removed (owner, 2026-12-08). OFFLINE: the real routes and modules against the fake
 * Firestore; the name check is scripted (the same seam the other screening tests use); no model is called.
 *
 * A page shows the screened summary, the kind of robot, the state, a few fact values and the posting day. The tests feed
 * descriptions with a person's name, a business, a phone number, an email, a street, a spelled-out address and a door code,
 * and assert that none of them reaches the page HTML, the structured data, the sitemap, `/jobs.json` or the page's JSON, and
 * that a job whose words are not "shown" has no page (never a raw fallback).
 */
import express from "express";
import rateLimit from "express-rate-limit";
import { createHash } from "node:crypto";
import { createServer, type Server } from "node:http";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sharedFakeFirestoreState as state } from "./helpers/fake-firestore";

vi.mock("../../client/src/lib/firebaseAdmin", async () => {
  const { sharedFakeFirestore, FAKE_FIELD_DELETE } = await import("./helpers/fake-firestore");
  return { default: { firestore: { FieldValue: { serverTimestamp: () => "SERVER_TIMESTAMP", delete: () => FAKE_FIELD_DELETE } } },
    dbAdmin: sharedFakeFirestore, authAdmin: null, storageAdmin: null };
});
vi.mock("../logger", () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }));
vi.mock("../utils/field-encryption", async importOriginal => {
  const actual = await importOriginal<typeof import("../utils/field-encryption")>();
  return { ...actual, decryptFieldValue: vi.fn(async (value: unknown) => typeof value === "string" || value == null
    ? String(value ?? "").replace(/^encrypted:/, "") : actual.decryptFieldValue(value as never)) };
});
vi.mock("../utils/email", () => ({ sendEmail: vi.fn(async () => { throw new Error("No email is sent from this test"); }) }));
vi.mock("../utils/siteWalkthrough", async importOriginal => ({ ...await importOriginal<typeof import("../utils/siteWalkthrough")>(),
  savedWalkthrough: vi.fn(async () => ({ received: false, uploadState: "none", upload: { captureReceived: false, uploadState: "none" } })) }));

const { resetFreeTextScreeningForTests, useFreeTextRedactor } = await import("../utils/freeTextScreening");
const { resetSummaryLineForTests, summaryLinePassesSettledForTests, useSummaryLinePicker } = await import("../utils/jobSummaryLine");
const { resetJobBriefForTests, useJobBriefWriter } = await import("../utils/jobBrief");
const { forgetSharedReads } = await import("../utils/sharedRead");
const { PUBLIC_LISTS_CHECK_MS } = await import("../utils/publicListsChanged");
const publicJobs = await import("../../client/src/lib/publicJobs");
const { publicJobPagesRouter } = await import("../routes/public-job-pages");
const { setShellProvider } = await import("../utils/publicShell");
const { jobsListDataScript } = await import("../utils/publicJobPageHtml");
const { refreshPublicJobIndex, startPublicJobIndexRefresh, forgetPublicJobIndex, PUBLIC_JOB_INDEX_FRESH_MS, PUBLIC_JOB_INDEX_REFRESH_MS, publicJobIndex, publicJobSlug, jobIdForPublicSlug, publicJobPathFor, PUBLIC_JOB_SLUG, queryPublicJobs, moreForApprovedCompanies } = await import("../utils/publicJobPages");
const { listOpenNowRows } = await import("../utils/taskBrowse");
const { resetOpenNowDemandCache } = await import("../utils/openNowDemand");
const { buildJobSharedListing } = await import("../utils/jobSharedListing");
const { posterEmailKey } = await import("../utils/sitePoster");
const { sharedFakeFirestore } = await import("./helpers/fake-firestore");

const ID = "req-public-page-one";
const AT = "2026-12-08T10:00:00.000Z";
const V7 = "2026-11-29.v7";
const V10 = "2026-12-08.v10";
const V11 = "2026-12-15.v11";
const SITE = { name: "ZEBRAPLANT Foods", address: "77 QUOKKA Lane, Austin", email: "owner@site-plant.example", first: "Wilhelmina", last: "Zebraplant" };
/** Planted words the scripted name check takes out: a business in lower case, a first name, a door code. */
const PLANTED = ["harbor fresh", "Dana", "door code 4821"];
/** What the scripted name check also finds in one test: a spelled-out address no pattern can know. */
const alsoPlanted: string[] = [];
const SHELL = `<!doctype html><html lang="en"><head><meta charset="UTF-8" /><title>Fullshift | Post a job for robots.</title>
<meta name="description" content="Describe one repetitive job." /><meta property="og:title" content="old" /><meta name="robots" content="index, follow" /></head>
<body><div id="root"></div><script type="module" src="/src/main.tsx"></script></body></html>`;

function postedJob(extra: Record<string, unknown> = {}, version = V11) {
  return {
    requestId: ID,
    contact: { email: `encrypted:${SITE.email}`, firstName: `encrypted:${SITE.first}`, lastName: `encrypted:${SITE.last}`, company: `encrypted:${SITE.name}` },
    contactEmail: SITE.email,
    request: { buyerType: "site_operator", capture_mode: "self_capture", capture_region: "us", siteName: `encrypted:${SITE.address}`,
      siteLocation: `encrypted:${SITE.address}`, siteLocationMetadata: { formattedAddress: `encrypted:${SITE.address}`, country: "encrypted:US",
        state: "encrypted:Texas", city: "encrypted:Austin" },
      description_authority: { granted: true, statement_version: version, recorded_at_iso: AT }, consent_attestation: null },
    public_task_listing: buildJobSharedListing({ taskStatement: "Stack cartons onto the pallet", atIso: AT, descriptionStatementVersion: version }),
    poster_email_key: posterEmailKey(SITE.email),
    poster_email_proof: { key: posterEmailKey(SITE.email), proven_at_iso: AT },
    job_facts: { weight: "5_15kg", hours: "two_shifts", perHour: "60_300", updatedAtIso: AT, custom: { q1: 1 } },
    robot_kinds_wanted: ["humanoid", "arm"],
    ...extra,
  };
}
const SENTENCE = "Stack sealed cartons from harbor fresh off the packing line onto the pallet. Dana runs the line. Press the keypad with door code 4821 at the dock.";
const setSentence = (summary: string, id = ID) => state.docs.set(`siteTaskBriefs/${id}`, { requestId: id, summary, confirmedAtIso: AT });
const putJob = (job: Record<string, unknown>, id = ID) => state.docs.set(`inboundRequests/${id}`, job);
const jobDoc = () => state.docs.get(`inboundRequests/${ID}`) as Record<string, any>;

let server: Server;
let base = "";
const realFetch = globalThis.fetch;
const redactor = vi.hoisted(() => ({ answering: true, calls: 0 }));
const get = (path: string, headers?: Record<string, string>) => realFetch(`${base}${path}`, { headers });
const slug = () => publicJobSlug(ID)!;

async function mount(limiter?: express.RequestHandler) {
  const app = express();
  app.use(publicJobPagesRouter({ limiter }));
  app.get("/jobs", (_req, res) => res.type("html").send(SHELL));
  server = createServer(app);
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", () => resolve()));
  const address = server.address();
  base = `http://127.0.0.1:${typeof address === "object" && address ? address.port : 0}`;
}
async function settled() {
  await new Promise(resolve => setTimeout(resolve, 30));
  await summaryLinePassesSettledForTests();
}
/** Screening runs in the background after a first read; wait for it, then read again from a fresh index. */
async function screened() {
  await publicJobIndex();
  // The pass runs in the background: wait until its result is stored (or a moment has passed), then read from a fresh index.
  for (let wait = 0; wait < 80; wait += 1) {
    if ([...state.docs.entries()].some(([key, value]) => key.includes("/freeTextScreenings/") && (value as Record<string, unknown>).status === "done")) break;
    await new Promise(resolve => setTimeout(resolve, 25));
  }
  await settled();
  forgetSharedReads();
}

beforeEach(async () => {
  resetFreeTextScreeningForTests();
  resetSummaryLineForTests();
  resetJobBriefForTests();
  redactor.answering = true; redactor.calls = 0; alsoPlanted.length = 0;
  useFreeTextRedactor(async ({ text }) => { redactor.calls += 1; return redactor.answering ? [...PLANTED, ...alsoPlanted].filter(piece => text.toLowerCase().includes(piece.toLowerCase())) : null; });
  useSummaryLinePicker(async () => ({ fields: { action: "Stack", item: "sealed cartons", from: "packing line", to: "pallet" }, costUsd: 0.0004 }));
  useJobBriefWriter(async () => null);
  forgetSharedReads();
  state.docs.clear();
  vi.stubEnv("TASK_EVALUATION_RESULT_DOWNLOAD_SIGNING_SECRET", "fixture-ticket-secret");
  vi.stubEnv("FIELD_ENCRYPTION_MASTER_KEY", Buffer.alloc(32, 7).toString("base64"));
  vi.stubEnv("FIELD_ENCRYPTION_KMS_KEY_NAME", "");
  vi.stubEnv("BLUEPRINT_JOB_BRIEF_AT_POSTING", "");
  delete process.env.BLUEPRINT_DESCRIBED_JOB_NAME_CHECK;
  delete process.env.BLUEPRINT_JOB_SUMMARY_LINE;
  (await import("../utils/durableDailyCaps")).__resetDurableDailyCapsForTests();
  setSentence(SENTENCE);
  putJob(postedJob());
  setShellProvider(async () => SHELL);
  vi.spyOn(publicJobs, "SHOW_OPEN_JOBS", "get").mockReturnValue(true);
  await mount();
});
afterEach(async () => {
  await settled();
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  setShellProvider(null);
  resetSummaryLineForTests();
  resetJobBriefForTests();
  await new Promise<void>((resolve, reject) => server.close(error => (error ? reject(error) : resolve())));
});

/** Everything the public can read of the job: the page, its JSON, the list, the sitemap and the structured data. */
async function everythingPublic(): Promise<string> {
  const paths = [`/jobs/${slug()}`, `/api/public/job-pages/${slug()}`, "/jobs.json", "/sitemap.xml"];
  return (await Promise.all(paths.map(async path => `${path}\n${await (await get(path)).text()}`))).join("\n----\n");
}

describe("a page exists only once the words read shown", () => {
  it("has no page while the name check has not run, then a page with the planted words taken out", async () => {
    // First read: the words are not screened yet, so no page and no raw fallback; the pass starts.
    expect((await get(`/jobs/${slug()}`)).status).toBe(404);
    expect(await (await get("/sitemap.xml")).text()).not.toContain(slug());
    await screened();
    const response = await get(`/jobs/${slug()}`);
    expect(response.status).toBe(200);
    // Every cache asks again before reusing it, so a withdrawal is seen at the next request.
    expect(response.headers.get("cache-control")).toBe("public, no-cache");
    const html = await response.text();
    expect(html).toContain("<h1>");
    expect(html).toContain("Stack sealed cartons from [removed] off the packing line onto the pallet.");
    const everything = await everythingPublic();
    for (const planted of [...PLANTED, "4821", SITE.name, SITE.address, SITE.email, SITE.first, SITE.last, "Quokka", "Zebraplant", "Austin", ID])
      expect(everything.toLowerCase(), planted).not.toContain(planted.toLowerCase());
  });

  it("has no page when the name check fails: pending, never a raw fallback", async () => {
    redactor.answering = false;
    for (let attempt = 0; attempt < 5; attempt += 1) { await publicJobIndex(); await settled(); forgetSharedReads(); }
    expect((await get(`/jobs/${slug()}`)).status).toBe(404);
    const everything = await everythingPublic();
    expect(everything).not.toContain("Stack sealed cartons");
    expect(everything).not.toContain("harbor fresh");
    expect(JSON.parse(await (await get("/jobs.json")).text()).jobs).toEqual([]);
  });

  it("has no page with the name check off (the deterministic pass alone is not enough for a public page)", async () => {
    await screened();
    expect((await get(`/jobs/${slug()}`)).status).toBe(200);
    vi.stubEnv("BLUEPRINT_DESCRIBED_JOB_NAME_CHECK", "off");
    forgetSharedReads();
    expect((await get(`/jobs/${slug()}`)).status).toBe(404);
  });

  it.each([
    ["an email address", "Stack the cartons. Write to buyer@harbor-foods.example when done."],
    ["a phone number", "Stack the cartons. Call 512-555-0147 when done."],
    ["a street address", "Stack the cartons at 4100 Maple Avenue, Austin TX 78701."],
    ["a spelled-out address", "Stack the cartons at four thousand one hundred Maple Avenue in Austin."],
    ["a link", "Stack the cartons, see https://harbor-foods.example/line for the layout."],
  ])("holds back a description with %s: no page, and none of it anywhere public", async (name, sentence) => {
    // A spelled-out address is the model pass's to take out (no pattern can know it); the scripted pass finds it here.
    if (name === "a spelled-out address") alsoPlanted.push("four thousand one hundred Maple Avenue");
    setSentence(sentence);
    if (name === "a spelled-out address") await screened(); else { await publicJobIndex(); await settled(); forgetSharedReads(); }
    const everything = await everythingPublic();
    for (const piece of ["buyer@", "512-555", "Maple", "harbor-foods", "four thousand"]) expect(everything, piece).not.toContain(piece);
    // A description a pattern holds has no page (404 or, once listed and held, 410); the spelled-out address has a page with it taken out.
    const html = await get(`/jobs/${slug()}`);
    if (name === "a spelled-out address") { expect(html.status).toBe(200); expect(await html.text()).toContain("[removed]"); }
    else expect([404, 410]).toContain(html.status);
  });
});

describe("what a page shows", () => {
  beforeEach(async () => { await screened(); });

  it("shows the title, kind of robot, state, summary, fact values, the posting day and the apply button, with structured data", async () => {
    const html = await (await get(`/jobs/${slug()}`)).text();
    expect(html).toContain("<title>");
    expect(html).toContain("Fixed robot arm, Humanoid");
    expect(html).toContain("Texas");
    expect(html).toContain(">posted ");
    expect(html).toContain("Get access to see the full job");
    expect(html).toContain(`href="/jobs?next=${encodeURIComponent(`/jobs/${slug()}`)}#partner-application"`);
    // Fact values only: the answers' fixed labels, never a quote; a custom answer is not shown.
    expect(html).toContain("<dt>Heaviest item</dt><dd>5 to 15 kg (11 to 33 lb)</dd>");
    expect(html).toContain("<dt>Hours</dt><dd>Two shifts</dd>");
    expect(html).toContain("<dt>How often</dt><dd>60 to 300</dd>");
    expect(html).toContain(`<link rel="canonical" href="https://tryblueprint.io/jobs/${slug()}" />`);
    expect(html).toContain('name="robots" content="index, follow');
    expect(html).not.toContain("old");
    // The app's own document: the root holds the page, and the script that boots the app stays.
    expect(html).toMatch(/<div id="root"><main data-public-job-page=/);
    expect(html).toContain('<script type="module" src="/src/main.tsx">');
    const ld = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map(match => JSON.parse(match[1]));
    expect(ld.map(item => item["@type"])).toEqual(["Demand", "BreadcrumbList"]);
    expect(JSON.stringify(ld)).not.toContain("JobPosting");
    expect(ld[0]).toMatchObject({ itemOffered: { "@type": "Service" }, areaServed: { "@type": "State", name: "Texas" }, availabilityStarts: "2026-12-08" });
  });

  it("uses an address that is not the job's id, stable across reads, and names no one in the page's JSON", async () => {
    expect(slug()).toMatch(PUBLIC_JOB_SLUG);
    expect(slug()).not.toContain(ID);
    expect(publicJobSlug(ID)).toBe(slug());
    expect(publicJobSlug("another-job")).not.toBe(slug());
    const index = await publicJobIndex();
    expect(JSON.stringify(index)).not.toContain(ID);
    expect(await jobIdForPublicSlug(slug())).toBe(ID);
    expect(await publicJobPathFor(ID)).toBe(`/jobs/${slug()}`);
    expect(await publicJobPathFor("another-job")).toBeNull();
    const json = await (await get(`/api/public/job-pages/${slug()}`)).json() as { job: Record<string, unknown> };
    expect(Object.keys(json.job).sort()).toEqual(["facts", "postedAgo", "postedOn", "robot", "robotKinds", "slug", "state", "stateCode", "summary", "title"]);
  });

  it("escapes every word of a job in the page", async () => {
    setSentence('Stack cartons <script>alert("x")</script> & "quoted" onto the pallet.');
    await screened();
    const html = await (await get(`/jobs/${slug()}`)).text();
    expect(html).not.toContain("<script>alert");
    expect(html).toContain("&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; &amp; &quot;quoted&quot;");
    expect(html).not.toContain("</script>alert");
  });

  it("shows the site's labelled answers as a list under its words, escaped, ", async () => {
    setSentence("Move a capsule into a small container.\n\nWhat the robot handles: Glass <b>vials</b>.\n\nAnything unusual: Glass containers.");
    await screened();
    const html = await (await get(`/jobs/${slug()}`)).text();
    expect(html).toContain("<h2>The job</h2><p>Move a capsule into a small container.</p><dl><dt>What the robot handles</dt><dd>Glass &lt;b&gt;vials&lt;/b&gt;</dd><dt>Anything unusual</dt><dd>Glass containers</dd></dl>");
    expect(html).not.toContain("<p>What the robot handles");
  });

  it("leaves a paragraph whose label it does not know in the words", async () => {
    setSentence("Move a capsule.\n\nNote: Glass vials.");
    await screened();
    const noted = await (await get(`/jobs/${slug()}`)).text();
    expect(noted).toContain("<p>Move a capsule.</p><p>Note: Glass vials.</p><h2>Details</h2>");
  });

  it("filters /jobs.json by the kind of job, lists the kinds in filters, and answers cross-origin readers on this route only", async () => {
    const all = await (await get("/jobs.json")).json() as { filters: { kinds: Array<{ value: string; count: number }> }; jobs: Array<{ slug: string }> };
    expect(all.filters.kinds).toHaveLength(1);
    const kind = all.filters.kinds[0].value;
    expect(all.filters.kinds[0].count).toBe(1);
    const match = await (await get(`/jobs.json?kind=${encodeURIComponent(kind.toUpperCase())}`)).json() as { total: number };
    expect(match.total).toBe(1);
    const none = await get("/jobs.json?kind=not-a-kind");
    expect(none.status).toBe(200);
    expect(await none.json()).toMatchObject({ total: 0, jobs: [] });
    expect((await get("/jobs.json")).headers.get("access-control-allow-origin")).toBe("*");
    expect((await get(`/jobs/${slug()}`)).headers.get("access-control-allow-origin")).toBeNull();
  });

  it("lists the job in /jobs.json filtered by robot kind and state, and in the sitemap with its lastmod", async () => {
    const all = await (await get("/jobs.json")).json() as { total: number; jobs: Array<Record<string, unknown>>; filters: { robots: unknown[]; states: unknown[] } };
    expect(all.total).toBe(1);
    expect(all.jobs[0]).toMatchObject({ url: `https://tryblueprint.io/jobs/${slug()}`, state: "Texas", stateCode: "TX", postedOn: "2026-12-08" });
    expect(JSON.stringify(all)).not.toMatch(/ZEBRA|Quokka|owner@|harbor/i);
    expect((await (await get("/jobs.json?robot=humanoid")).json() as { total: number }).total).toBe(1);
    expect((await (await get("/jobs.json?robot=cleaning")).json() as { total: number }).total).toBe(0);
    expect((await (await get("/jobs.json?state=TX")).json() as { total: number }).total).toBe(1);
    expect((await (await get("/jobs.json?state=CA")).json() as { total: number }).total).toBe(0);
    const sitemap = await (await get("/sitemap.xml")).text();
    expect(sitemap).toContain(`<loc>https://tryblueprint.io/jobs/${slug()}</loc>\n    <lastmod>2026-12-08</lastmod>`);
    expect(sitemap).toContain("<loc>https://tryblueprint.io/jobs</loc>");
    expect(sitemap).toContain("<loc>https://tryblueprint.io/post</loc>");
  });

  it("leaves /jobs to the provider page without embedding listings during outreach", async () => {
    vi.restoreAllMocks();
    expect(publicJobs.SHOW_OPEN_JOBS).toBe(false);
    for (const path of ["/jobs", "/jobs?state=TX"]) {
      const response = await get(path);
      expect(response.status).toBe(200);
      expect(await response.text()).toBe(SHELL);
    }
  });

  it("adds the open jobs after the Find jobs page's own markup on /jobs, and leaves its title alone", async () => {
    const html = await (await get("/jobs?robot=humanoid")).text();
    expect(html).toContain("<title>Fullshift | Post a job for robots.</title>");
    expect(html).toContain('id="open-jobs-static"');
    expect(html).toContain(`href="/jobs/${slug()}"`);
    expect(html.indexOf('id="open-jobs-static"')).toBeGreaterThan(html.indexOf('<div id="root"></div>'));
    expect(html).toContain('<div id="root"></div>');
  });

  it("shows no page under an older statement, for an internal test job, or outside the United States", async () => {
    putJob(postedJob({}, V7));
    forgetSharedReads();
    expect((await get(`/jobs/${slug()}`)).status).toBe(404);
    expect(JSON.parse(await (await get("/jobs.json")).text()).total).toBe(0);
    putJob(postedJob({ internal_test: true }));
    forgetSharedReads();
    expect((await get(`/jobs/${slug()}`)).status).toBe(404);
    putJob({ ...postedJob(), request: { ...postedJob().request, capture_region: "non_us" } });
    forgetSharedReads();
    expect((await get(`/jobs/${slug()}`)).status).toBe(404);
  });
});

describe("the list on /jobs: kinds, the count of jobs shown only to approved companies, and the crawler copy", () => {
  const OLDER = "req-older-statement-job";
  const OTHER = "req-older-statement-job-two";
  const newCount = async () => { forgetSharedReads(); return (await (await get("/jobs.json")).json() as { moreForApprovedCompanies: number }).moreForApprovedCompanies; };

  it("sends each job's kind and its key, and no site words", async () => {
    await screened();
    const body = await (await get("/jobs.json")).json() as { jobs: Array<{ kind: string; kindKey: string }> };
    expect(body.jobs).toHaveLength(1);
    expect(typeof body.jobs[0].kind).toBe("string");
    expect(body.jobs[0].kind.length).toBeGreaterThan(0);
    expect(typeof body.jobs[0].kindKey).toBe("string");
  });

  it("counts none while the only listed job has its public page, and a job listed under an older statement once, never twice", async () => {
    await screened();
    expect(await newCount()).toBe(0);
    // Listed to companies (the one rule "Open now" uses) but posted under the older statement: no public page, so it is one of the "more".
    putJob({ ...postedJob({}, V7), requestId: OLDER }, OLDER);
    setSentence(SENTENCE, OLDER);
    expect(await newCount()).toBe(1);
    // Read again, from a cold cache, and the same number: a job is counted once however often it is read.
    expect(await newCount()).toBe(1);
    // Open now's own rows count both jobs; the count of more is those minus the ones with a page.
    expect(await listOpenNowRows()).toHaveLength(2);
    expect((await publicJobIndex()).open).toHaveLength(1);
    putJob({ ...postedJob({}, V7), requestId: OTHER }, OTHER);
    setSentence(SENTENCE, OTHER);
    expect(await newCount()).toBe(2);
  });

  it("never counts a closed, withdrawn, held or internal test job, and is never negative with no listed job at all", async () => {
    await screened();
    for (const closing of [{ capture_withdrawal: { withdrawn_at_iso: AT } }, { website_run_closures: { run1: { closedAtIso: AT } } },
      { operator_listing_hold: { held: true, atIso: AT } }, { internal_test: true }]) {
      putJob({ ...postedJob(closing, V7), requestId: OLDER }, OLDER);
      setSentence(SENTENCE, OLDER);
      expect(await newCount(), JSON.stringify(closing)).toBe(0);
    }
    // The job with a page is withdrawn: nothing is listed, and the count stays at zero, not below.
    putJob(postedJob({ capture_withdrawal: { withdrawn_at_iso: AT } }));
    expect(await newCount()).toBe(0);
    expect(await moreForApprovedCompanies()).toBe(0);
  });

  it("is a total only, whatever the filters, and carries no state, kind or id", async () => {
    await screened();
    putJob({ ...postedJob({}, V7), requestId: OLDER }, OLDER);
    setSentence(SENTENCE, OLDER);
    forgetSharedReads();
    const filtered = await (await get("/jobs.json?state=CA")).json() as Record<string, unknown>;
    expect(filtered.moreForApprovedCompanies).toBe(1);
    expect(JSON.stringify(filtered)).not.toContain(OLDER);
    expect(filtered.total).toBe(0);
  });

  it("leaves the list working, with none counted, when the listed jobs cannot be read", async () => {
    await screened();
    const original = sharedFakeFirestore.collection.bind(sharedFakeFirestore);
    const spy = vi.spyOn(sharedFakeFirestore, "collection").mockImplementation(((name: string) => {
      const collection = original(name) as any;
      if (name === "inboundRequests") {
        const where = collection.where.bind(collection);
        collection.where = (field: string, ...rest: unknown[]) => { if (field === "public_task_listing.consentVersion") throw new Error("listing read failed"); return (where as any)(field, ...rest); };
      }
      return collection;
    }) as never);
    forgetSharedReads();
    const body = await (await get("/jobs.json")).json() as { total: number; moreForApprovedCompanies: number };
    spy.mockRestore();
    expect(body).toMatchObject({ total: 1, moreForApprovedCompanies: 0 });
  });

  describe("the space the Find jobs page holds for the list (data-pj-pending)", () => {
    const HIDE = "<style data-no-open-jobs>[data-pj-pending]{display:none}</style>";

    it("is not hidden when a job is open, filtered or not", async () => {
      await screened();
      for (const path of ["/jobs", "/jobs?state=TX"]) {
        const html = await (await get(path)).text();
        expect(html, path).not.toContain("data-no-open-jobs");
        expect(html, path).toContain('id="open-jobs-static"');
      }
    });

    it("is hidden from the first paint when no job is open at all, and the page is otherwise the prerendered one", async () => {
      state.docs.clear();
      forgetSharedReads();
      for (const path of ["/jobs", "/jobs?state=TX"]) {
        const response = await get(path);
        expect(response.status, path).toBe(200);
        expect(response.headers.get("cache-control"), path).toBe("no-cache");
        expect(await response.text(), path).toBe(SHELL.replace("</head>", `${HIDE}</head>`));
      }
    });

    it("is hidden the same way when the open jobs cannot be read", async () => {
      await screened();
      const spy = vi.spyOn(sharedFakeFirestore, "collection").mockImplementation((() => { throw new Error("read failed"); }) as never);
      forgetSharedReads();
      const response = await get("/jobs");
      spy.mockRestore();
      expect(response.status).toBe(200);
      expect(await response.text()).toBe(SHELL.replace("</head>", `${HIDE}</head>`));
    });
  });

  it("writes the crawler copy in the page's order: the count line, then each job with its title link, meta and the site's words only", async () => {
    setSentence("Move a capsule into a small container.\n\nWhat the robot handles: Glass vials.\n\nAnything unusual: Glass containers.");
    await screened();
    putJob({ ...postedJob({}, V7), requestId: OLDER }, OLDER);
    setSentence(SENTENCE, OLDER);
    forgetSharedReads();
    const html = await (await get("/jobs")).text();
    const section = html.slice(html.indexOf('id="open-jobs-static"'), html.indexOf("</section>", html.indexOf('id="open-jobs-static"')));
    expect(section).toContain("<p data-open-jobs-count>1 open job, plus 1 more shown only to approved companies</p>");
    const at = (needle: string) => section.indexOf(needle);
    expect(at("<h2 id=\"open-jobs-heading\">Open jobs</h2>")).toBeGreaterThan(-1);
    expect(at("data-open-jobs-count")).toBeGreaterThan(at("open-jobs-heading"));
    expect(at(`<a href="/jobs/${slug()}">`)).toBeGreaterThan(at("data-open-jobs-count"));
    expect(section).toMatch(/<\/h3><p>[^<]+, Texas, posted \d+ days? ago<\/p><p>Move a capsule into a small container\.<\/p><\/li>/);
    // The labelled answers are not run into the words.
    expect(section).not.toContain("What the robot handles");
    expect(section).not.toContain("Glass vials");
    // The JSON's own summary is still the full text, for agents.
    const body = await (await get("/jobs.json")).json() as { jobs: Array<{ summary: string }> };
    expect(body.jobs[0].summary).toContain("What the robot handles: Glass vials.");
  });

  describe("the list the browser reads first, in the page (open-jobs-data)", () => {
    const DATA = /<script type="application\/json" id="open-jobs-data" data-robot="([^"]*)" data-state="([^"]*)">([\s\S]*?)<\/script>/g;
    const inPage = (html: string) => {
      const found = [...html.matchAll(DATA)];
      expect(found.length).toBeLessThanOrEqual(1);
      return found[0] ? { robot: found[0][1], state: found[0][2], data: JSON.parse(found[0][3]) as Record<string, unknown> } : null;
    };
    const untimed = ({ generatedAt: _at, ...rest }: Record<string, unknown>) => rest;
    const answer = async (path: string) => untimed(await (await get(path)).json() as Record<string, unknown>);

    it("is what /jobs.json answers for the same address, with the robot and state as the list applied them, after the crawler copy", async () => {
      await screened();
      putJob({ ...postedJob({}, V7), requestId: OLDER }, OLDER);
      setSentence(SENTENCE, OLDER);
      forgetSharedReads();
      const cases: Array<[string, string, string, string]> = [["/jobs", "", "", ""], ["/jobs?robot=humanoid&state=tx", "humanoid", "TX", "&robot=humanoid&state=TX"],
        ["/jobs?state=CA", "", "CA", "&state=CA"], ["/jobs?robot=not-a-kind&next=%2Fjobs", "", "", ""]];
      for (const [path, robot, state, query] of cases) {
        const html = await (await get(path)).text();
        const found = inPage(html)!;
        expect(found, path).toMatchObject({ robot, state });
        // The time is /jobs.json's alone: in the page it would change every request's body.
        expect(found.data, path).not.toHaveProperty("generatedAt");
        expect(untimed(found.data), path).toEqual(await answer(`/jobs.json?limit=20&page=1${query}`));
        expect(html.indexOf('id="open-jobs-data"'), path).toBeGreaterThan(html.indexOf("</section>", html.indexOf('id="open-jobs-static"')));
      }
      // The jobs shown only to approved companies are counted as /jobs.json counts them, filtered or not.
      expect(inPage(await (await get("/jobs?state=CA")).text())!.data).toMatchObject({ total: 0, jobs: [], moreForApprovedCompanies: 1 });
      // With nothing changed the page is the same, so a browser asking again with its copy's tag is answered "not modified".
      // (Cache-Control as a browser's reload sends it: left out, fetch adds "no-cache" beside If-None-Match, which is never fresh.)
      const first = await get("/jobs");
      const firstBody = await first.text();
      await new Promise(resolve => setTimeout(resolve, 5));
      expect(await (await get("/jobs")).text()).toBe(firstBody);
      expect(first.headers.get("etag")).toBeTruthy();
      expect((await get("/jobs", { "If-None-Match": first.headers.get("etag")!, "Cache-Control": "max-age=0" })).status).toBe(304);
    });

    it("is the second page of the list on page 2", async () => {
      const ids = Array.from({ length: 21 }, (_, at) => `req-public-page-many-${at}`);
      for (const id of ids) { putJob({ ...postedJob(), requestId: id }, id); setSentence(SENTENCE, id); }
      for (let wait = 0; wait < 200; wait += 1) {
        forgetSharedReads();
        if ((await publicJobIndex()).open.length >= 22) break;
        await new Promise(resolve => setTimeout(resolve, 25));
      }
      await settled();
      forgetSharedReads();
      const found = inPage(await (await get("/jobs?page=2")).text())!;
      expect(found.data).toMatchObject({ total: 22, page: 2, pages: 2 });
      expect(found.data.jobs).toHaveLength(2);
      expect(untimed(found.data)).toEqual(await answer("/jobs.json?limit=20&page=2"));
    });

    it("cannot be closed early by a job's words or title", async () => {
      setSentence('Stack cartons </script><script>alert("x")</script> <!-- onto the pallet.');
      await screened();
      const html = await (await get("/jobs")).text();
      expect(html).not.toContain("<script>alert");
      const found = inPage(html)!;
      expect((found.data.jobs as Array<{ summary: string }>)[0].summary).toContain('</script><script>alert("x")</script> <!--');
      const title = 'Stack </SCRIPT ><script>alert("x")</script> <!-- \u2028';
      const index = { open: [{ slug: `j-${"a".repeat(32)}`, title, jobKind: "x", jobKindKey: "other", robotKinds: [], robotLabel: "x", stateCode: "TX",
        stateName: "Texas", summary: "s", facts: [], postedOn: "2026-12-08", postedAtIso: AT }], bySlug: new Map(), gone: new Set<string>(), builtAtIso: AT };
      const script = jobsListDataScript(queryPublicJobs(index, {}), Date.parse(AT));
      expect(script.match(/<\/script/gi)).toHaveLength(1);
      expect(script).not.toMatch(/<!--|<script>alert|\u2028/i);
      expect((inPage(script)!.data.jobs as Array<{ title: string }>)[0].title).toBe(title);
    });

    it("is not in the page when no job is open", async () => {
      state.docs.clear();
      forgetSharedReads();
      expect(await (await get("/jobs")).text()).not.toContain("open-jobs-data");
    });
  });

  it("writes the count line for crawlers when every open job is shown only to approved companies", async () => {
    putJob(postedJob({}, V7));
    forgetSharedReads();
    const html = await (await get("/jobs")).text();
    expect(html).toContain('id="open-jobs-static"');
    expect(html).toContain("<p data-open-jobs-count>1 open job, shown only to approved companies</p>");
    expect(html).not.toContain("No open jobs match right now.");
    expect(html).not.toContain(`href="/jobs/${slug()}"`);
  });

  it("leaves the jobs shown only to approved companies out of a filtered crawler list, and writes the details when there are no words", async () => {
    setSentence("What the robot handles: Glass vials.\n\nAnything unusual: Glass containers.");
    await screened();
    putJob({ ...postedJob({}, V7), requestId: OLDER }, OLDER);
    setSentence(SENTENCE, OLDER);
    forgetSharedReads();
    const html = await (await get("/jobs?state=TX")).text();
    expect(html).toContain("<p data-open-jobs-count>1 open job</p>");
    expect(html).toContain("<p>Glass vials · Glass containers</p>");
  });
});

describe("closed, withdrawn and unknown", () => {
  beforeEach(async () => { await screened(); });

  it("answers 410 with a friendly noindex page once the job is withdrawn, closed by the site or unlisted", async () => {
    expect((await get(`/jobs/${slug()}`)).status).toBe(200);
    for (const closing of [{ capture_withdrawal: { withdrawn_at_iso: AT } }, { website_run_closures: { run1: { closedAtIso: AT } } },
      { operator_listing_hold: { held: true, atIso: AT } }]) {
      putJob(postedJob(closing));
      forgetSharedReads();
      const response = await get(`/jobs/${slug()}`);
      expect(response.status, JSON.stringify(closing)).toBe(410);
      expect(response.headers.get("x-robots-tag")).toContain("noindex");
      const html = await response.text();
      expect(html).toContain("This job is no longer open");
      expect(html).toContain('href="/jobs"');
      expect(html).toContain('content="noindex, nofollow"');
      expect(html).not.toContain("Stack sealed cartons");
      expect(await (await get("/sitemap.xml")).text()).not.toContain(slug());
      expect((await get(`/api/public/job-pages/${slug()}`)).status).toBe(410);
    }
  });

  it("answers 404 for a reference that names no job, a malformed one, and leaves every other /jobs/<id> to the app", async () => {
    expect((await get(`/jobs/j-${"0".repeat(32)}`)).status).toBe(404);
    expect((await get("/jobs/j-short")).status).toBe(404);
    const missing = await get(`/jobs/j-${"0".repeat(32)}`);
    expect(await missing.text()).toContain("We could not find that job");
    // The company's page address is not answered here: it falls through (no app is mounted in this test, so Express says 404 itself).
    const other = await get(`/jobs/${ID}`);
    expect(other.status).toBe(404);
    expect(await other.text()).toContain("Cannot GET");
  });
});

describe("one cached index", () => {
  const inboundReads = (spy: { mock: { calls: unknown[][] } }) => spy.mock.calls.filter(call => call[0] === "inboundRequests").length;

  it("shares one load among 20 concurrent cold requests, and none for the warm ones", async () => {
    await screened();
    // Count the index's one query (every job posted under the public-page statement); each build runs it once.
    const original = sharedFakeFirestore.collection.bind(sharedFakeFirestore);
    let queries = 0;
    const spy = vi.spyOn(sharedFakeFirestore, "collection").mockImplementation(((name: string) => {
      const collection = original(name) as any;
      if (name === "inboundRequests") {
        const where = collection.where.bind(collection);
        collection.where = (field: string, ...rest: unknown[]) => { if (field === "request.description_authority.statement_version") queries += 1; return (where as any)(field, ...rest); };
      }
      return collection;
    }) as never);
    forgetSharedReads();
    const paths = [`/jobs/${slug()}`, "/jobs.json", "/sitemap.xml", `/api/public/job-pages/${slug()}`, "/jobs"];
    const responses = await Promise.all(Array.from({ length: 20 }, (_, at) => get(paths[at % paths.length])));
    expect(responses.map(response => response.status)).toEqual(Array(20).fill(200));
    expect(queries).toBe(1);
    await Promise.all(Array.from({ length: 20 }, (_, at) => get(paths[at % paths.length])));
    expect(queries).toBe(1);
    spy.mockRestore();
  });

  it("is read again after its ten minutes, and the open-jobs query filters and pages newest first", async () => {
    const first = await publicJobIndex(1_000);
    expect(first.open).toEqual([]);
    const spy = vi.spyOn(sharedFakeFirestore, "collection");
    spy.mockClear();
    await publicJobIndex(1_000 + 9 * 60_000);
    expect(inboundReads(spy)).toBe(0);
    await publicJobIndex(1_000 + 11 * 60_000);
    expect(inboundReads(spy)).toBeGreaterThan(0);
    spy.mockRestore();
    const index = { open: Array.from({ length: 45 }, (_, at) => ({ slug: `j-${String(at).padStart(32, "0")}`, title: `Job ${at}`, jobKind: "x", jobKindKey: "other", robotKinds: at % 2 ? ["arm" as const] : [],
      robotLabel: "x", stateCode: at % 3 ? "TX" : "CA", stateName: at % 3 ? "Texas" : "California", summary: "s", facts: [], postedOn: "2026-12-08", postedAtIso: AT })),
      bySlug: new Map(), gone: new Set<string>(), builtAtIso: AT };
    const page = queryPublicJobs(index, { page: 2 });
    expect(page).toMatchObject({ total: 45, page: 2, pages: 3 });
    expect(page.jobs).toHaveLength(20);
    expect(queryPublicJobs(index, { robot: "arm", state: "TX" }).jobs.every(job => job.robotKinds.includes("arm") && job.stateCode === "TX")).toBe(true);
    expect(queryPublicJobs(index, { page: 99 }).page).toBe(3);
    expect(queryPublicJobs(index, { robot: "not-a-kind", state: "ZZ" }).total).toBe(45);
  });
});

describe("what a rebuild of the index reads", () => {
  beforeEach(async () => { await screened(); });
  const readsOfBuild = async () => {
    forgetSharedReads();
    state.readLog = [];
    try {
      const index = await publicJobIndex();
      // What is read beside each job to decide it: its brief and its video's session.
      return { index, reads: state.readLog.filter(name => name === "siteTaskBriefs" || name === "captureUploadSessions").length };
    } finally { state.readLog = undefined; }
  };

  it("settles a job that is withdrawn, closed or held from its own record, with no further read", async () => {
    await readsOfBuild();
    await settled();
    const open = await readsOfBuild();
    await settled();
    const closings = [{ capture_withdrawal: { withdrawn_at_iso: AT } }, { website_run_closures: { run1: { closedAtIso: AT } } },
      { operator_listing_hold: { held: true, atIso: AT } }];
    closings.forEach((closing, at) => putJob(postedJob({ ...closing, requestId: `closed-${at}` }), `closed-${at}`));
    const { index, reads } = await readsOfBuild();
    expect(reads).toBe(open.reads);
    expect(index.gone.size).toBe(closings.length);
    expect(index.open).toHaveLength(1);
  });

  it("reads every job however many there are, a page at a time", async () => {
    for (let at = 0; at < 450; at += 1) putJob(postedJob({ capture_withdrawal: { withdrawn_at_iso: AT } }), `closed-${String(at).padStart(3, "0")}`);
    const { index } = await readsOfBuild();
    expect(index.gone.size).toBe(450);
    expect(index.open).toHaveLength(1);
  });

  it("scans the listed jobs once for the count on /jobs and the \"Open now\" counts", async () => {
    forgetSharedReads();
    await moreForApprovedCompanies();
    state.readLog = [];
    try {
      expect(await listOpenNowRows({ shared: true })).toHaveLength(1);
      expect(state.readLog).toHaveLength(0);
    } finally { state.readLog = undefined; }
  });

  // A withdrawal empties the "Open now" counts first and the page index a moment later, once its module is loaded: a count
  // asked for in between must not be made again from the scan that still holds the withdrawn job.
  it("reads the listed jobs again as soon as a withdrawal empties the \"Open now\" counts", async () => {
    await moreForApprovedCompanies();
    expect(await listOpenNowRows({ shared: true })).toHaveLength(1);
    putJob(postedJob({ capture_withdrawal: { withdrawn_at_iso: AT } }));
    resetOpenNowDemandCache();
    expect(await listOpenNowRows({ shared: true })).toHaveLength(0);
    expect(await moreForApprovedCompanies()).toBe(0);
  });
});

describe("limits", () => {
  it("limits each route per address", async () => {
    await new Promise<void>(resolve => server.close(() => resolve()));
    await mount(rateLimit({ windowMs: 60_000, limit: 3, standardHeaders: false, legacyHeaders: false, keyGenerator: () => "one-address" }));
    const statuses: number[] = [];
    for (let at = 0; at < 5; at += 1) statuses.push((await get("/jobs.json")).status);
    expect(statuses.slice(0, 3)).toEqual([200, 200, 200]);
    expect(statuses.slice(3)).toEqual([429, 429]);
  });
});

describe("the posting wording", () => {
  it("records a new job under the statement that says it is listed publicly, v11", () => {
    expect(createHash("sha256").update(V11).digest("hex")).toHaveLength(64);
    expect(jobDoc().request.description_authority.statement_version).toBe(V11);
  });
});

describe("v10 and v11 give a job its public page alike (owner, 2026-12-15)", () => {
  it.each([["v10", V10], ["v11", V11]])("a job posted under %s gets a page and is shared as before", async (_name, version) => {
    putJob(postedJob({}, version));
    await screened();
    expect((await get(`/jobs/${slug()}`)).status).toBe(200);
    const list = JSON.parse(await (await get("/jobs.json")).text());
    expect(list.total).toBe(1);
    const everything = await everythingPublic();
    for (const hidden of [SITE.name, SITE.address, SITE.email, SITE.first, SITE.last]) expect(everything.toLowerCase(), hidden).not.toContain(hidden.toLowerCase());
  });

  it("lists a v10 job and a v11 job together, from one query that names both versions", async () => {
    const OLDER = "req-public-page-v10";
    putJob({ ...postedJob({}, V10), requestId: OLDER }, OLDER);
    setSentence(SENTENCE, OLDER);
    putJob(postedJob({}, V11));
    const original = sharedFakeFirestore.collection.bind(sharedFakeFirestore);
    const filters: unknown[][] = [];
    const spy = vi.spyOn(sharedFakeFirestore, "collection").mockImplementation(((name: string) => {
      const collection = original(name) as any;
      if (name === "inboundRequests") {
        const where = collection.where.bind(collection);
        collection.where = (field: string, ...rest: unknown[]) => { if (field === "request.description_authority.statement_version") filters.push(rest); return (where as any)(field, ...rest); };
      }
      return collection;
    }) as never);
    forgetSharedReads();
    await screened();
    spy.mockRestore();
    expect(filters.length).toBeGreaterThan(0);
    expect(filters[0]).toEqual(["in", [V10, V11]]);
    expect((await get(`/jobs/${slug()}`)).status).toBe(200);
    expect((await get(`/jobs/${publicJobSlug(OLDER)!}`)).status).toBe(200);
  });
});

// The first visitor in ten minutes waited for the whole index to be built (about 1.5 s of blank tab). The web process now
// builds the next one beside the kept one, before that runs out. A withdrawal still wins over a build already under way.
describe("the index is rebuilt before it runs out", () => {
  /** Starts a refresh and holds it after it has read the job's record, until `release` is called. */
  async function heldRefresh() {
    const { decryptFieldValue } = await import("../utils/field-encryption");
    let reached!: () => void, release!: () => void;
    const held = new Promise<void>(resolve => { reached = resolve; });
    const gate = new Promise<void>(resolve => { release = resolve; });
    vi.mocked(decryptFieldValue).mockImplementationOnce(async value => {
      reached();
      await gate;
      return String(value ?? "").replace(/^encrypted:/, "");
    });
    const done = refreshPublicJobIndex();
    await held;
    return { release, done };
  }
  const withdrawn = () => postedJob({ capture_withdrawal: { withdrawn_at_iso: AT } });

  it("serves the kept index while the next one is built, then the new one", async () => {
    await screened();
    expect((await publicJobIndex()).open).toHaveLength(1);
    const { release, done } = await heldRefresh();
    const before = (await publicJobIndex()).builtAtIso;
    await new Promise(resolve => setTimeout(resolve, 5));
    release();
    await done;
    expect((await publicJobIndex()).builtAtIso > before).toBe(true);
  });

  it("builds the count of jobs shown only to approved companies ahead too, so /jobs waits for neither", async () => {
    await screened();
    await moreForApprovedCompanies();
    const start = Date.now();
    vi.useFakeTimers({ toFake: ["Date"], now: start + PUBLIC_JOB_INDEX_REFRESH_MS });
    try {
      await refreshPublicJobIndex();
      await settled();
      vi.setSystemTime(start + PUBLIC_JOB_INDEX_FRESH_MS + 60_000);
      state.readLog = [];
      await moreForApprovedCompanies();
      expect(state.readLog.filter(name => name === "inboundRequests")).toEqual([]);
    } finally { state.readLog = undefined; vi.useRealTimers(); }
  });

  it("throws the build away when the job is withdrawn while it is under way", async () => {
    await screened();
    expect((await get(`/jobs/${slug()}`)).status).toBe(200);
    const { release, done } = await heldRefresh();
    putJob(withdrawn());
    forgetPublicJobIndex();
    release();
    await done;
    expect((await get(`/jobs/${slug()}`)).status).toBe(410);
  });

  it("is read again when another process withdraws the job while it is under way", async () => {
    await screened();
    await publicJobIndex();
    const { release, done } = await heldRefresh();
    putJob(withdrawn());
    state.docs.set("automationState/publicJobs", { changeId: "another-process" });
    release();
    await done;
    expect((await publicJobIndex(Date.now() + PUBLIC_LISTS_CHECK_MS + 1)).open).toEqual([]);
  });

  it("looks for a withdrawal another process took before it builds, not only when a page is next opened", async () => {
    await screened();
    await publicJobIndex();
    vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + PUBLIC_LISTS_CHECK_MS + 1 });
    try {
      putJob(withdrawn());
      state.docs.set("automationState/publicJobs", { changeId: "taken-before-the-build" });
      await refreshPublicJobIndex();
      await settled();
      // The build already has it: were the marker first read by the next page, that page would wait for another build.
      state.readLog = [];
      expect((await publicJobIndex()).open).toEqual([]);
      expect(state.readLog.filter(name => name === "inboundRequests")).toEqual([]);
    } finally { state.readLog = undefined; vi.useRealTimers(); }
  });

  it("reads the marker before the first build of a new process, so a withdrawal during that build is noticed", async () => {
    await screened();
    state.docs.set("automationState/publicJobs", { changeId: "before-this-process" });
    vi.resetModules();
    const order: string[] = [];
    const fresh = await import("../utils/publicJobPages");
    state.readLog = order;
    const stop = fresh.startPublicJobIndexRefresh();
    try {
      await fresh.publicJobIndex();
      expect(order.indexOf("automationState")).toBeGreaterThanOrEqual(0);
      expect(order.indexOf("automationState")).toBeLessThan(order.indexOf("inboundRequests"));
    } finally { stop(); state.readLog = undefined; }
  });

  it("runs by itself in the web process, a little under every ten minutes, until it is stopped", async () => {
    await screened();
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    try {
      const stop = startPublicJobIndexRefresh();
      const first = (await publicJobIndex()).builtAtIso;
      expect(PUBLIC_JOB_INDEX_REFRESH_MS).toBeLessThan(PUBLIC_JOB_INDEX_FRESH_MS);
      await vi.advanceTimersByTimeAsync(PUBLIC_JOB_INDEX_REFRESH_MS);
      await vi.waitFor(async () => expect((await publicJobIndex()).builtAtIso > first).toBe(true));
      stop();
      expect(vi.getTimerCount()).toBe(0);
    } finally { vi.useRealTimers(); }
  });
});
