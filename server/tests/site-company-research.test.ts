// @vitest-environment node
/**
 * The private research of a site's company (owner decision 2026-12-01, private use only; `server/utils/siteCompanyResearch.ts`).
 * When a listed site job's poster has a work email, its company's public home page is read once and a private profile
 * is stored on the job; plain code decides the domain, the fetch, the caps, the quotes and the two flags; the model sees
 * only the public page and its host. The flags hold nothing. The business name found is taken out of what companies read,
 * never added to the Pipeline's task context.
 * OFFLINE: the fake Firestore, a stubbed public fetch and a scripted model; no real model call, fetch or email. Synthetic
 * companies at example.test domains.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sharedFakeFirestoreState as state } from "./helpers/fake-firestore";

vi.mock("../../client/src/lib/firebaseAdmin", async () => {
  const { sharedFakeFirestore, FAKE_FIELD_DELETE } = await import("./helpers/fake-firestore");
  return { default: { firestore: { FieldValue: { serverTimestamp: () => "SERVER_TIMESTAMP", delete: () => FAKE_FIELD_DELETE } } },
    dbAdmin: sharedFakeFirestore, authAdmin: null, storageAdmin: null };
});
vi.mock("../logger", () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }));
// Fixture strings stand for the site's encrypted fields ("encrypted:…"); what the research encrypts is real ciphertext,
// decrypted by the real function with the test's master key.
vi.mock("../utils/field-encryption", async importOriginal => {
  const actual = await importOriginal<typeof import("../utils/field-encryption")>();
  return { ...actual, decryptFieldValue: vi.fn(async (value: unknown) => typeof value === "string" || value == null
    ? String(value ?? "").replace(/^encrypted:/, "") : actual.decryptFieldValue(value as never)) };
});
vi.mock("../utils/email", () => ({ sendEmail: vi.fn(async () => { throw new Error("No email is sent from this test"); }) }));

const research = await import("../utils/siteCompanyResearch");
const { buildJobSharedListing } = await import("../utils/jobSharedListing");
const { posterEmailKey } = await import("../utils/sitePoster");
const { loadCompanyJobAccess } = await import("../utils/teamJobAccess");
const { knownSiteIdentity } = await import("../utils/siteIdentity");
const { taskContextSiteIdentity, TASK_CONTEXT_IDENTITY_FIELD } = await import("../utils/websiteTaskContext");
const { removeIdentifyingDetails } = await import("../../client/src/lib/contactRedaction");
const { consumeDailyCaps } = await import("../utils/durableDailyCaps");
const { decryptFieldValue } = await import("../utils/field-encryption");
const { JOB_LANE_RESERVATIONS_COLLECTION } = await import("../utils/websiteJobCeiling");
const { pageText } = await import("../utils/companyCheck");

type Deps = import("../utils/siteCompanyResearch").SiteCompanyResearchDeps;

const NOW = new Date("2026-12-01T12:00:00.000Z");
const AT = "2026-11-30T10:00:00.000Z";
const V7 = "2026-11-29.v7";
const DOMAIN = "acmefoods.example.test";
const EMAIL = `ops.lead@${DOMAIN}`;
const SENTENCE = "At Acme Foods we stack sealed cartons of tortillas onto the pallet at the end of the line.";
const HOME = "<html><head><title>Acme Foods</title><script>var ignore = 'We are a robot company';</script></head><body>"
  + "<h1>Welcome to Acme Foods</h1><p>Acme Foods is a family-owned maker of frozen tortillas and salsas.</p>"
  + "<p>We run two production plants in Austin, Texas and Tulsa, Oklahoma.</p>"
  + "<p>Our team of 120 employees ships to grocers across the Southwest.</p></body></html>";
const ANSWER = {
  business_name: { value: "Acme Foods", quote: "Acme Foods is a family-owned maker of frozen tortillas and salsas." },
  industry: { value: "food manufacturing", quote: "a family-owned maker of frozen tortillas and salsas" },
  what_it_does: { value: "makes frozen tortillas and salsas", quote: "maker of frozen tortillas and salsas" },
  size: { value: "mid", quote: "Our team of 120 employees ships to grocers" },
  places: [{ value: "Austin, Texas", quote: "two production plants in Austin, Texas and Tulsa, Oklahoma" },
    { value: "Tulsa, Oklahoma", quote: "two production plants in Austin, Texas and Tulsa, Oklahoma" }],
};

/** A site's job posted from its description, its poster proven by the emailed link: listed. */
function listedJob(id: string, extra: Record<string, unknown> = {}, email = EMAIL, place = { city: "Austin", state: "Texas" }) {
  return {
    requestId: id,
    contact: { email: `encrypted:${email}`, firstName: "encrypted:Odalys", lastName: "encrypted:Brenninkmeyer", company: "encrypted:" },
    request: { buyerType: "site_operator", capture_mode: "self_capture", capture_region: "us", siteName: "encrypted:Dock 4",
      siteLocation: "encrypted:1200 Quarry Road, Austin", siteLocationMetadata: { formattedAddress: "encrypted:1200 Quarry Road, Austin",
        country: "encrypted:US", state: `encrypted:${place.state}`, city: `encrypted:${place.city}` },
      description_authority: { granted: true, statement_version: V7, recorded_at_iso: AT }, consent_attestation: null },
    public_task_listing: buildJobSharedListing({ taskStatement: "Stack cartons onto the pallet", atIso: AT, descriptionStatementVersion: V7 }),
    poster_email_key: posterEmailKey(email),
    poster_email_proof: { key: posterEmailKey(email), proven_at_iso: AT },
    ...extra,
  };
}
function plant(id: string, extra: Record<string, unknown> = {}, email?: string, place?: { city: string; state: string }) {
  state.docs.set(`inboundRequests/${id}`, listedJob(id, extra, email, place));
  state.docs.set(`siteTaskBriefs/${id}`, { requestId: id, summary: SENTENCE, confirmedAtIso: AT });
}
const stored = (id: string) => (state.docs.get(`inboundRequests/${id}`) as Record<string, any>)[research.SITE_COMPANY_RESEARCH_FIELD];
const laneRows = (id: string) => [...state.docs.entries()]
  .filter(([key]) => key.startsWith(`inboundRequests/${id}/${JOB_LANE_RESERVATIONS_COLLECTION}/`)).map(([, value]) => value as Record<string, any>);

function deps(overrides: Partial<Deps> = {}) {
  const run = {
    now: () => NOW,
    fetchPage: vi.fn(async (url: string) => ({ status: 200, finalUrl: url, html: HOME })),
    modelReady: vi.fn(async () => true),
    maximumUsd: vi.fn(async () => 0.01),
    askModel: vi.fn(async (_input: { websiteHost: string; pageText: string }) => ({ output: ANSWER as unknown, model: "scripted", costUsd: 0.002 })),
    cityState: async (record: Record<string, any>) => {
      const { jobCityState } = await import("../utils/companyJobPage");
      return jobCityState(record);
    },
    ...overrides,
  };
  return run;
}

beforeEach(() => {
  state.docs.clear();
  vi.stubEnv("FIELD_ENCRYPTION_MASTER_KEY", Buffer.alloc(32, 7).toString("base64"));
  vi.stubEnv("FIELD_ENCRYPTION_KMS_KEY_NAME", "");
  vi.stubEnv("SITE_COMPANY_RESEARCH_ENABLED", "");
});
afterEach(() => { vi.unstubAllEnvs(); });

/* ------------------------------------------------------------------------------------------- plain code */

describe("the rules plain code applies", () => {
  it("is on by default (owner, 2026-12-01) and off only when set to 0, false, no or off", () => {
    expect(research.siteCompanyResearchEnabled({})).toBe(true);
    expect(research.siteCompanyResearchEnabled({ SITE_COMPANY_RESEARCH_ENABLED: "1" })).toBe(true);
    for (const off of ["0", "false", "FALSE", "no", "off", " Off "])
      expect(research.siteCompanyResearchEnabled({ SITE_COMPANY_RESEARCH_ENABLED: off }), off).toBe(false);
  });

  it("takes a work email's domain only: never a personal provider (the company check's list) or a throwaway one", () => {
    expect(research.isWorkEmailDomain(DOMAIN)).toBe(true);
    expect(research.isWorkEmailDomain("plant.acme.example.test")).toBe(true);
    for (const personal of ["gmail.com", "outlook.com", "icloud.com", "proton.me", "mailinator.com", "yopmail.com", "localhost", ""])
      expect(research.isWorkEmailDomain(personal), personal).toBe(false);
  });

  it("stays on the email's domain: the domain or a host under it, never a parent or another domain", () => {
    expect(research.onEmailDomain(DOMAIN, DOMAIN)).toBe(true);
    expect(research.onEmailDomain(`www.${DOMAIN}`, DOMAIN)).toBe(true);
    expect(research.onEmailDomain("example.test", DOMAIN)).toBe(false);
    expect(research.onEmailDomain(`${DOMAIN}.evil.test`, DOMAIN)).toBe(false);
    expect(research.onEmailDomain("acmefoods-shop.example.test", DOMAIN)).toBe(false);
  });

  it("keeps each field only when its quote is on the page word for word, the name and places only inside their quotes", () => {
    const text = pageText(HOME);
    expect(research.checkedProfile(ANSWER, text)).toEqual({ business_name: ANSWER.business_name, industry: ANSWER.industry,
      what_it_does: ANSWER.what_it_does, size: { value: "mid", quote: ANSWER.size.quote }, places: ANSWER.places });
    const made = research.checkedProfile({
      business_name: { value: "Acme Foods International", quote: "Acme Foods is a family-owned maker of frozen tortillas" },
      industry: { value: "robotics", quote: "We are the leading robot deployment company" },
      what_it_does: { value: "unknown", quote: "" },
      size: { value: "huge", quote: "Our team of 120 employees ships to grocers" },
      places: [{ value: "Dallas", quote: "two production plants in Austin, Texas and Tulsa, Oklahoma" }, ANSWER.places[0], ANSWER.places[0]],
    }, text);
    expect(made).toEqual({ business_name: null, industry: null, what_it_does: null, size: null, places: [ANSWER.places[0]] });
    // A page that is not text, or an answer that is not an object, keeps nothing.
    expect(research.checkedProfile("not json", text)).toEqual({ business_name: null, industry: null, what_it_does: null, size: null, places: [] });
  });

  it("works out the two flags: operating with a name and what it does, and the place by the job's city or state", () => {
    const places = ANSWER.places;
    expect(research.looksOperating({ business_name: ANSWER.business_name, industry: null, what_it_does: ANSWER.what_it_does, size: null, places }))
      .toBe(true);
    expect(research.looksOperating({ business_name: ANSWER.business_name, industry: ANSWER.industry, what_it_does: null, size: null, places }))
      .toBe(false);
    expect(research.placeMatches(places, { city: "Austin", state: "Texas" })).toBe("yes");
    expect(research.placeMatches(places, { city: "Round Rock", state: "TX" })).toBe("yes");
    expect(research.placeMatches([{ value: "Portland, OR", quote: "x" }], { city: "Salem", state: "Oregon" })).toBe("yes");
    expect(research.placeMatches(places, { city: "Fresno", state: "California" })).toBe("no");
    // "or" in lower case is a word, not Oregon.
    expect(research.placeMatches([{ value: "Austin or Dallas", quote: "x" }], { city: "Bend", state: "OR" })).toBe("no");
    expect(research.placeMatches([], { city: "Austin", state: "Texas" })).toBe("unknown");
    expect(research.placeMatches(places, null)).toBe("unknown");
    expect(research.placeMatches(places, { city: null, state: null })).toBe("unknown");
  });

  it("uses the business name to take names out only when it fits the email's domain", () => {
    expect(research.nameFitsDomain("Acme Foods", DOMAIN)).toBe(true);
    expect(research.nameFitsDomain("Acme Foods, Inc.", "acme.example.test")).toBe(true);
    expect(research.nameFitsDomain("International Business Machines", "ibm.test")).toBe(true);
    expect(research.nameFitsDomain("Welcome", DOMAIN)).toBe(false);
    expect(research.nameFitsDomain("Fresh Every Day", DOMAIN)).toBe(false);
  });
});

/* ------------------------------------------------------------------------------------------- one job */

describe("one listed site job", () => {
  it("is researched once: the model sees only the public page and its host, and the profile is stored encrypted", async () => {
    plant("job-a");
    expect((await loadCompanyJobAccess("job-a")).access.listed).toBe(true);
    const run = deps();
    const result = await research.researchSiteCompany("job-a", run);
    expect(result).toMatchObject({ outcome: "researched", looks_operating: true, place_matches: "yes", identity_name: true,
      model: "scripted", fetched_at_iso: NOW.toISOString(), attempts: 0 });
    expect(run.fetchPage).toHaveBeenCalledTimes(1);
    expect(run.fetchPage).toHaveBeenCalledWith(`https://${DOMAIN}/`);
    expect(run.askModel).toHaveBeenCalledTimes(1);
    const [input] = run.askModel.mock.calls[0];
    expect(Object.keys(input).sort()).toEqual(["pageText", "websiteHost"]);
    expect(input.websiteHost).toBe(DOMAIN);
    expect(input.pageText).toContain("Acme Foods is a family-owned maker");
    expect(input.pageText).not.toContain("var ignore");
    // Nothing private: not the job, its sentence, the site's email, its people, its address or its place.
    expect(JSON.stringify(run.askModel.mock.calls)).not.toMatch(/ops\.lead|Odalys|Brenninkmeyer|Quarry|Dock 4|stack sealed cartons|job-a/i);
    const record = stored("job-a");
    expect(record).toMatchObject({ schema_version: research.SITE_COMPANY_RESEARCH_SCHEMA, outcome: "researched", looks_operating: true,
      place_matches: "yes", page_digest: expect.stringMatching(/^sha256:[a-f0-9]{64}$/),
      profile_digest: expect.stringMatching(/^sha256:[a-f0-9]{64}$/), domain_key: research.siteCompanyDomainKey(DOMAIN) });
    // Encrypted: neither the host nor a word of the profile is on the record in the clear, and the domain is a keyed hash.
    expect(JSON.stringify(record)).not.toMatch(/acmefoods|Acme|tortilla|Austin|Tulsa/i);
    expect(await decryptFieldValue(record.source_host)).toBe(DOMAIN);
    expect(JSON.parse(await decryptFieldValue(record.profile))).toMatchObject({ business_name: { value: "Acme Foods" },
      size: { value: "mid" }, places: [{ value: "Austin, Texas" }, { value: "Tulsa, Oklahoma" }] });
    // The call was held against the job's one cap and settled at what it cost.
    expect(laneRows("job-a")).toEqual([expect.objectContaining({ lane: "site_company_research",
      admission: expect.objectContaining({ maximum_cost_usd: 0.01 }),
      settlement: expect.objectContaining({ actual_cost_usd: 0.002, basis: "reported_usage" }) })]);
    // Once is enough: it is not researched again.
    expect(await research.researchSiteCompany("job-a", run)).toBeNull();
    expect(run.fetchPage).toHaveBeenCalledTimes(1);
  });

  it("never holds, delays or changes the job: the listing and what a company reads are the same whatever the flags say", async () => {
    plant("job-flags", {}, EMAIL, { city: "Fresno", state: "California" });
    const before = await loadCompanyJobAccess("job-flags");
    const result = await research.researchSiteCompany("job-flags", deps({ askModel: vi.fn(async () =>
      ({ output: { business_name: null, what_it_does: null, places: ANSWER.places } as unknown, model: "scripted", costUsd: 0 })) }));
    expect(result).toMatchObject({ outcome: "researched", looks_operating: false, place_matches: "no" });
    const after = await loadCompanyJobAccess("job-flags");
    expect(after.access).toEqual(before.access);
    expect(after.access.listed).toBe(true);
  });

  // Owner, 2026-12-02: a job is listed before its poster is proven, so listed is not enough. An unproven address may not be
  // the site's: its domain is never read for it, and nothing is spent, however the sweep finds it.
  it("waits until the job's poster is proven, though the job is listed: an unproven poster's job costs nothing", async () => {
    plant("job-unproven", { poster_email_proof: null });
    expect((await loadCompanyJobAccess("job-unproven")).access.listed).toBe(true);
    expect(research.researchableJob(state.docs.get("inboundRequests/job-unproven") as Record<string, any>)).toBe(false);
    const run = deps();
    expect(await research.researchSiteCompany("job-unproven", run)).toBeNull();
    expect(await research.sweepSiteCompanyResearch(run)).toBe(0);
    expect(stored("job-unproven")).toBeUndefined();
    expect(run.fetchPage).not.toHaveBeenCalled();
    expect(run.askModel).not.toHaveBeenCalled();
  });

  it("records a personal email plainly, with no fetch and no model", async () => {
    plant("job-gmail", {}, "dock.manager@gmail.com");
    const run = deps();
    expect(await research.researchSiteCompany("job-gmail", run)).toMatchObject({ outcome: "not_a_work_email", domain_key: null,
      looks_operating: null, place_matches: "unknown" });
    expect(run.fetchPage).not.toHaveBeenCalled();
    expect(run.askModel).not.toHaveBeenCalled();
  });

  it("leaves an internal test job alone", async () => {
    plant("job-internal", { internal_test: { label: "carton test", footage_id: "f1" } });
    const run = deps();
    expect(await research.researchSiteCompany("job-internal", run)).toBeNull();
    expect(run.fetchPage).not.toHaveBeenCalled();
  });

  it("does nothing when switched off", async () => {
    vi.stubEnv("SITE_COMPANY_RESEARCH_ENABLED", "false");
    plant("job-off");
    const run = deps();
    expect(await research.researchSiteCompany("job-off", run)).toBeNull();
    expect(await research.sweepSiteCompanyResearch(run)).toBe(0);
    expect(run.fetchPage).not.toHaveBeenCalled();
    expect(stored("job-off")).toBeUndefined();
  });

  it("reads the www host when the bare domain does not answer", async () => {
    plant("job-www");
    const run = deps({ fetchPage: vi.fn(async (url: string) => {
      if (!url.includes("www.")) throw new Error("connection refused");
      return { status: 200, finalUrl: url, html: HOME };
    }) });
    expect(await research.researchSiteCompany("job-www", run)).toMatchObject({ outcome: "researched" });
    expect(run.fetchPage.mock.calls.map(([url]) => url)).toEqual([`https://${DOMAIN}/`, `https://www.${DOMAIN}/`]);
    expect(await decryptFieldValue(stored("job-www").source_host)).toBe(`www.${DOMAIN}`);
    expect(run.askModel.mock.calls[0][0].websiteHost).toBe(DOMAIN);
  });

  it.each([
    ["redirected_off_domain", { fetchPage: vi.fn(async () => ({ status: 200, finalUrl: "https://parked-domains.example.test/", html: HOME })) }],
    ["website_unreadable", { fetchPage: vi.fn(async (url: string) => ({ status: 503, finalUrl: url, html: "" })) }],
    ["website_unreadable", { fetchPage: vi.fn(async () => { throw new Error("blocked by the SSRF guard"); }) }],
    ["website_no_text", { fetchPage: vi.fn(async (url: string) => ({ status: 200, finalUrl: url, html: "<div id=app></div>" })) }],
    ["no_model", { modelReady: vi.fn(async () => false) }],
  ])("records %s plainly, with no model call and nothing counted against the day", async (outcome, overrides) => {
    plant("job-nothing");
    const run = deps(overrides as Partial<Deps>);
    expect(await research.researchSiteCompany("job-nothing", run)).toMatchObject({ outcome, looks_operating: null, profile: null });
    expect(run.askModel).not.toHaveBeenCalled();
    expect([...state.docs.keys()].some(key => key.startsWith("durableDailyCaps/"))).toBe(false);
    expect(laneRows("job-nothing")).toEqual([]);
    if (outcome === "no_model") expect(run.fetchPage).not.toHaveBeenCalled();
  });

  it("keeps only what the page says: a made-up quote is dropped, and with no name the business does not look operating", async () => {
    plant("job-quotes");
    const result = await research.researchSiteCompany("job-quotes", deps({ askModel: vi.fn(async () => ({ output: {
      ...ANSWER, business_name: { value: "Acme Global Foods", quote: "Acme Global Foods, a Fortune 500 company" } } as unknown,
      model: "scripted", costUsd: 0.001 })) }));
    expect(result).toMatchObject({ outcome: "researched", looks_operating: false, identity_name: false });
    expect(JSON.parse(await decryptFieldValue(stored("job-quotes").profile)).business_name).toBeNull();
  });

  it("records a model that did not answer, holds its cost in full, and tries again a day later, three times in all", async () => {
    plant("job-silent");
    const silent = (at: Date) => deps({ now: () => at, askModel: vi.fn(async () => ({ output: null, model: null, costUsd: null })) });
    expect(await research.researchSiteCompany("job-silent", silent(NOW))).toMatchObject({ outcome: "model_unavailable", attempts: 1 });
    expect(laneRows("job-silent")[0].settlement).toMatchObject({ actual_cost_usd: 0.01, basis: "unknown_counts_in_full" });
    // Not again the same day.
    expect(await research.researchSiteCompany("job-silent", silent(new Date(NOW.getTime() + 60_000)))).toBeNull();
    const day = 24 * 60 * 60 * 1000;
    expect(await research.researchSiteCompany("job-silent", silent(new Date(NOW.getTime() + day)))).toMatchObject({ attempts: 2 });
    expect(await research.researchSiteCompany("job-silent", silent(new Date(NOW.getTime() + 2 * day)))).toMatchObject({ attempts: 3 });
    expect(await research.researchSiteCompany("job-silent", silent(new Date(NOW.getTime() + 3 * day)))).toBeNull();
  });
});

/* ------------------------------------------------------------------------------------------- money */

describe("money: the job's cap, the day's and the domain's, counted only when a call is about to reach the model", () => {
  it("stops at the day's cap before any model call, settles the job's hold at nothing, and tries again the next day", async () => {
    await consumeDailyCaps({ scope: "test_fill", failClosed: true, amount: research.SITE_COMPANY_RESEARCH_DAILY_CAP,
      caps: [{ name: "site_company_research", limit: research.SITE_COMPANY_RESEARCH_DAILY_CAP }] }, { now: () => NOW });
    plant("job-day");
    const run = deps();
    expect(await research.researchSiteCompany("job-day", run)).toMatchObject({ outcome: "daily_cap", attempts: 0 });
    expect(run.askModel).not.toHaveBeenCalled();
    expect(laneRows("job-day")[0].settlement).toMatchObject({ actual_cost_usd: 0, basis: "no_provider_request" });
    // The next day's sweep picks it up.
    const tomorrow = deps({ now: () => new Date(NOW.getTime() + 24 * 60 * 60 * 1000) });
    expect(await research.sweepSiteCompanyResearch(tomorrow)).toBe(1);
    expect(stored("job-day")).toMatchObject({ outcome: "researched" });
  });

  it("stops at one domain's share of the day", async () => {
    for (let i = 0; i < research.SITE_COMPANY_RESEARCH_DOMAIN_DAILY_CAP; i += 1)
      await consumeDailyCaps({ scope: "test_fill", failClosed: true, caps: [{ name: "site_company_research_domain",
        limit: research.SITE_COMPANY_RESEARCH_DOMAIN_DAILY_CAP, subject: DOMAIN }] }, { now: () => NOW });
    plant("job-domain");
    const run = deps();
    expect(await research.researchSiteCompany("job-domain", run)).toMatchObject({ outcome: "domain_daily_cap" });
    expect(run.askModel).not.toHaveBeenCalled();
    // Another company's job still gets the day's share.
    plant("job-other", {}, "plant@borealbakery.example.test");
    expect(await research.researchSiteCompany("job-other", deps())).toMatchObject({ outcome: "researched" });
  });

  it("stops at the job's one cap, with no model call and nothing counted against the day", async () => {
    plant("job-cap");
    const run = deps({ maximumUsd: vi.fn(async () => 41) });
    expect(await research.researchSiteCompany("job-cap", run)).toMatchObject({ outcome: "job_cap" });
    expect(run.askModel).not.toHaveBeenCalled();
    expect([...state.docs.keys()].some(key => key.startsWith("durableDailyCaps/"))).toBe(false);
  });

  it("reuses a recent research of the same domain for another job, at no cost, with that job's own place compared", async () => {
    plant("job-first");
    const run = deps();
    await research.researchSiteCompany("job-first", run);
    plant("job-second", {}, `receiving@${DOMAIN}`, { city: "Fresno", state: "California" });
    const second = await research.researchSiteCompany("job-second", run);
    expect(second).toMatchObject({ outcome: "reused", looks_operating: true, place_matches: "no", identity_name: true,
      reused_from_checked_at_iso: NOW.toISOString() });
    expect(run.fetchPage).toHaveBeenCalledTimes(1);
    expect(run.askModel).toHaveBeenCalledTimes(1);
    expect(laneRows("job-second")).toEqual([]);
    // Not after 30 days: then the domain is read again.
    plant("job-later", {}, `night@${DOMAIN}`);
    const later = deps({ now: () => new Date(NOW.getTime() + research.SITE_COMPANY_RESEARCH_REUSE_MS + 1) });
    expect(await research.researchSiteCompany("job-later", later)).toMatchObject({ outcome: "researched" });
    expect(later.askModel).toHaveBeenCalledTimes(1);
  });
});

/* ------------------------------------------------------------------------------------------- the sweep */

describe("the ops monitor's sweep", () => {
  it("researches listed site jobs not yet researched, at most five a pass, and leaves the rest for the next", async () => {
    for (let i = 0; i < 7; i += 1) plant(`job-${i}`, {}, `ops@company${i}.example.test`);
    plant("job-done", { [research.SITE_COMPANY_RESEARCH_FIELD]: { schema_version: research.SITE_COMPANY_RESEARCH_SCHEMA,
      outcome: "not_a_work_email", checked_at_iso: AT, attempts: 0 } });
    plant("job-unlisted", { poster_email_proof: null }, "ops@unlisted.example.test");
    const run = deps();
    expect(await research.sweepSiteCompanyResearch(run)).toBe(5);
    expect(await research.sweepSiteCompanyResearch(run)).toBe(2);
    expect(await research.sweepSiteCompanyResearch(run)).toBe(0);
    expect(run.askModel).toHaveBeenCalledTimes(7);
    expect(stored("job-done")).toMatchObject({ outcome: "not_a_work_email" });
    expect(stored("job-unlisted")).toBeUndefined();
  });

  it("passes over unlisted jobs, however many and however old, so a later listed job is researched (review of PR 1493)", async () => {
    for (let i = 0; i < 30; i += 1) plant(`job-old-${i}`, { poster_email_proof: null }, `ops@old${i}.example.test`);
    plant("job-listed", { public_task_listing: buildJobSharedListing({ taskStatement: "Stack cartons onto the pallet",
      atIso: "2026-12-01T00:00:00.000Z", descriptionStatementVersion: V7 }) }, "ops@listed.example.test");
    const run = deps();
    expect(await research.sweepSiteCompanyResearch(run)).toBe(1);
    expect(stored("job-listed")).toMatchObject({ outcome: "researched" });
    expect(stored("job-old-0")).toBeUndefined();
  });

  // Efficiency audit T1 (2026-12-02): a pass reads the jobs owed a look, not every listed job.
  describe("what a pass reads", () => {
    const DUE = "site_company_research_due_at_ms";
    const backfillDone = () => state.docs.set("automationCursors/site_company_research_due_backfill", { complete_at_iso: AT });
    const done = () => ({ [DUE]: null, [research.SITE_COMPANY_RESEARCH_FIELD]: { schema_version: research.SITE_COMPANY_RESEARCH_SCHEMA,
      outcome: "researched", checked_at_iso: AT, attempts: 0 } });
    const readsOfOnePass = async (run: Deps) => {
      state.reads = 0;
      const count = await research.sweepSiteCompanyResearch(run);
      return { reads: state.reads, count };
    };

    it("costs the same few reads with 10 or 5,000 listed jobs when none is due", async () => {
      backfillDone();
      for (let i = 0; i < 10; i += 1) plant(`job-${i}`, done());
      const small = await readsOfOnePass(deps());
      state.docs.clear();
      backfillDone();
      for (let i = 0; i < 5_000; i += 1) plant(`job-${i}`, done());
      const large = await readsOfOnePass(deps());
      // The backfill's marker and one empty query of due jobs.
      expect(small).toEqual({ reads: 2, count: 0 });
      expect(large).toEqual(small);
    });

    it("researches the one job due among 5,000 that are not, and then never looks at it again", async () => {
      backfillDone();
      for (let i = 0; i < 5_000; i += 1) plant(`job-${i}`, done());
      plant("job-new", { [DUE]: Date.parse(AT) });
      const run = deps();
      const pass = await readsOfOnePass(run);
      expect(pass.count).toBe(1);
      expect(pass.reads).toBeLessThan(40);
      expect(stored("job-new")).toMatchObject({ outcome: "researched" });
      expect(state.docs.get("inboundRequests/job-new")).toMatchObject({ [DUE]: null });
      expect(await readsOfOnePass(run)).toEqual({ reads: 2, count: 0 });
    });

    it("gives a job listed before the due time existed one, and looks at an unlisted job again until its poster is proven", async () => {
      plant("job-legacy", {}, "ops@legacy.example.test");
      plant("job-unproven", { poster_email_proof: null }, "ops@unproven.example.test");
      plant("job-withdrawn", { poster_email_proof: null, capture_withdrawal: { requested_at_iso: AT } }, "ops@withdrawn.example.test");
      const run = deps();
      expect(await research.sweepSiteCompanyResearch(run)).toBe(1);
      expect(stored("job-legacy")).toMatchObject({ outcome: "researched" });
      // Its poster not proven yet (listed as it is posted since 2026-12-02, never researched before the proof): looked at again
      // in five minutes, not at every pass, and never once withdrawn.
      expect(state.docs.get("inboundRequests/job-unproven")).toMatchObject({ [DUE]: NOW.getTime() + 5 * 60_000 });
      expect(state.docs.get("inboundRequests/job-withdrawn")).toMatchObject({ [DUE]: null });
      expect(await research.sweepSiteCompanyResearch(run)).toBe(0);
      expect(run.fetchPage).toHaveBeenCalledTimes(1);
      const record = state.docs.get("inboundRequests/job-unproven") as Record<string, any>;
      state.docs.set("inboundRequests/job-unproven", { ...record,
        poster_email_proof: { key: posterEmailKey("ops@unproven.example.test"), proven_at_iso: AT } });
      expect(await research.sweepSiteCompanyResearch(deps({ now: () => new Date(NOW.getTime() + 5 * 60_000) }))).toBe(1);
      expect(stored("job-unproven")).toMatchObject({ outcome: "researched" });
      expect(stored("job-withdrawn")).toBeUndefined();
    });

    it("is due again a day after a momentary failure, within its tries, and never once done", () => {
      const nowMs = NOW.getTime(), day = research.SITE_COMPANY_RESEARCH_RETRY_MS;
      const prior = (outcome: string, attempts = 0) => ({ schema_version: research.SITE_COMPANY_RESEARCH_SCHEMA, outcome,
        checked_at_iso: AT, attempts });
      expect(research.siteCompanyResearchDueAtMs(undefined, nowMs)).toBe(nowMs);
      expect(research.siteCompanyResearchDueAtMs(prior("daily_cap"), nowMs)).toBe(Date.parse(AT) + day);
      expect(research.siteCompanyResearchDueAtMs(prior("model_unavailable", 3), nowMs)).toBeNull();
      expect(research.siteCompanyResearchDueAtMs(prior("researched"), nowMs)).toBeNull();
    });
  });

  it("reuses a recent reading of the domain however many older records of it come first (review of PR 1493)", async () => {
    // 25 earlier jobs of the same domain whose reading failed, planted before the one good reading.
    for (let i = 0; i < 25; i += 1) plant(`job-failed-${i}`, { [research.SITE_COMPANY_RESEARCH_FIELD]: {
      schema_version: research.SITE_COMPANY_RESEARCH_SCHEMA, outcome: "website_unreadable", checked_at_iso: AT, attempts: 3,
      domain_key: research.siteCompanyDomainKey(DOMAIN) } });
    plant("job-first");
    const run = deps();
    await research.researchSiteCompany("job-first", run);
    expect(run.askModel).toHaveBeenCalledTimes(1);
    plant("job-second", {}, `receiving@${DOMAIN}`);
    expect(await research.researchSiteCompany("job-second", run)).toMatchObject({ outcome: "reused" });
    expect(run.askModel).toHaveBeenCalledTimes(1);
  });
});

/* ------------------------------------------------------------------------------------------- identity */

describe("the business name found takes the name out of what companies read, never out of the Pipeline's text", () => {
  it("is added to the site's identity for current reads, so 'At Acme Foods we…' loses the name", async () => {
    plant("job-name");
    const before = state.docs.get("inboundRequests/job-name") as Record<string, any>;
    expect(removeIdentifyingDetails(SENTENCE, await knownSiteIdentity(before))).toContain("Acme Foods");
    await research.researchSiteCompany("job-name", deps());
    const after = state.docs.get("inboundRequests/job-name") as Record<string, any>;
    const known = await knownSiteIdentity(after);
    expect(known.names).toContain("Acme Foods");
    expect(known.organisations).toContain("Acme Foods");
    const read = removeIdentifyingDetails(SENTENCE, known);
    expect(read).not.toMatch(/Acme/);
    expect(read).toMatch(/^At the site we stack sealed cartons of tortillas onto the pallet/);
  });

  it("is not added when it does not fit the email's domain", async () => {
    plant("job-slogan");
    await research.researchSiteCompany("job-slogan", deps({ askModel: vi.fn(async () => ({ output: { ...ANSWER,
      business_name: { value: "Welcome", quote: "Welcome to Acme Foods" } } as unknown, model: "scripted", costUsd: 0 })) }));
    expect(stored("job-slogan")).toMatchObject({ outcome: "researched", identity_name: false });
    expect((await knownSiteIdentity(state.docs.get("inboundRequests/job-slogan") as Record<string, any>)).names).not.toContain("Welcome");
  });

  it("leaves the Pipeline's task context identity byte for byte as it was", async () => {
    plant("job-pipeline", { [TASK_CONTEXT_IDENTITY_FIELD]: true });
    const before = JSON.stringify(await taskContextSiteIdentity(state.docs.get("inboundRequests/job-pipeline") as Record<string, any>));
    await research.researchSiteCompany("job-pipeline", deps());
    const record = state.docs.get("inboundRequests/job-pipeline") as Record<string, any>;
    expect(record[research.SITE_COMPANY_RESEARCH_FIELD]).toMatchObject({ identity_name: true });
    expect(JSON.stringify(await taskContextSiteIdentity(record))).toBe(before);
    expect(before).not.toContain("Acme Foods");
  });

  it("fails closed when the stored profile cannot be read, as every other identity field does", async () => {
    plant("job-broken", { [research.SITE_COMPANY_RESEARCH_FIELD]: { schema_version: research.SITE_COMPANY_RESEARCH_SCHEMA,
      outcome: "researched", identity_name: true, profile: "encrypted:{not json" } });
    await expect(knownSiteIdentity(state.docs.get("inboundRequests/job-broken") as Record<string, any>)).rejects.toThrow("site_identity_unreadable");
  });
});

/* ------------------------------------------------------------------------------------------- staff */

describe("staff see the two flags", () => {
  it("as one line on the admin job page's detail, and plainly when nothing was read", async () => {
    plant("job-staff");
    await research.researchSiteCompany("job-staff", deps());
    expect(await research.siteCompanyResearchForStaff(state.docs.get("inboundRequests/job-staff") as Record<string, any>)).toEqual({
      looksOperating: true, placeMatches: "yes", atIso: NOW.toISOString(),
      line: `Its company's website (${DOMAIN}): looks like an operating business; the places it names include the job's city or state.` });
    plant("job-staff-gmail", {}, "someone@gmail.com");
    await research.researchSiteCompany("job-staff-gmail", deps());
    expect(await research.siteCompanyResearchForStaff(state.docs.get("inboundRequests/job-staff-gmail") as Record<string, any>))
      .toMatchObject({ looksOperating: null, placeMatches: "unknown",
        line: "Its company was not looked up: the site's email is at a personal email provider." });
    expect(await research.siteCompanyResearchForStaff(listedJob("job-none"))).toBeNull();
  });

  it("on the admin job page's detail, which only the admin-only route serves", async () => {
    plant("job-console");
    await research.researchSiteCompany("job-console", deps());
    const { getJobConsoleDetail } = await import("../utils/jobConsoleData");
    const detail = await getJobConsoleDetail("job-console");
    expect(detail?.job.siteCompany).toMatchObject({ looksOperating: true, placeMatches: "yes" });
  });
});
