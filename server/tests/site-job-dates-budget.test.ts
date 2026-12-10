// @vitest-environment node
/**
 * The job's dates and the site's rough budget (owner, 2026-12-08; `client/src/lib/jobDates.ts`, the `budget` business
 * question in `client/src/lib/jobFacts.ts`). OFFLINE: the real routes against the fake Firestore; no email is delivered.
 *
 * What this pins:
 * - a company reads the dates on the job's page (an At a glance row) and its Find jobs card, in plain words: "Dates: 5 Jan
 *   2027 to 2 Feb 2027", or "Start: 5 Jan 2027" with no end; a job without dates shows neither;
 * - a start date answers "when": the page and the card read the bucket worked out from it, whatever was tapped;
 * - the budget is the site's own rough figure: read once given ("Site's rough budget"), named on the "Not stated yet" line
 *   when skipped; on the card when answered; never in the fit rule;
 * - the site's own page reads its dates ("What companies read") and its Job settings its stored dates.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Server } from "node:http";
import { sharedFakeFirestoreState as state } from "./helpers/fake-firestore";
import { AT, company, putCompanies, putDescribedJob, signInWith, startApp, type Seams } from "./helpers/supplyHarness";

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
const seams = vi.hoisted((): Seams => ({ tokens: new Map() }));
vi.mock("../utils/robotTeamLibraryAccess", async () => {
  const { sharedFakeFirestore } = await import("./helpers/fake-firestore");
  const { accessRecordId } = await import("../utils/robotTeamEarlyAccess");
  const viewerFor = async (req: import("express").Request) => {
    const account = seams.tokens.get(String(req.headers.authorization ?? "").replace(/^Bearer /, ""));
    if (!account) return { access: { status: "none", signedIn: false, emailVerified: false, allowed: false, staff: false }, viewer: null };
    const companyId = accessRecordId(account.email);
    const record = (await sharedFakeFirestore.collection("robotTeamAccess").doc(companyId).get()).data();
    const { companyMaySeeJobs } = await import("../utils/companyTerms");
    return { access: { status: record?.status ?? "none", signedIn: true, emailVerified: true, allowed: companyMaySeeJobs(record), staff: false },
      viewer: { uid: account.uid, email: account.email, companyId, staff: false } };
  };
  return { companyViewerForRequest: viewerFor, libraryAccessForRequest: async (req: import("express").Request) => (await viewerFor(req)).access };
});
vi.mock("../middleware/verifyFirebaseToken", () => ({ default: (req: import("express").Request, res: import("express").Response, next: () => void) => {
  const account = seams.tokens.get(String(req.headers.authorization ?? "").replace(/^Bearer /, ""));
  res.locals.firebaseUser = account ? { uid: account.uid, email: account.email, email_verified: true } : undefined;
  next();
} }));
vi.mock("../utils/email", () => ({ sendEmail: vi.fn(async () => { throw new Error("No email is sent from this test"); }) }));
vi.mock("../utils/siteWalkthrough", async importOriginal => ({ ...await importOriginal<typeof import("../utils/siteWalkthrough")>(),
  savedWalkthrough: vi.fn(async () => ({ received: false, uploadState: "none", upload: { captureReceived: false, uploadState: "none" } })) }));

const { resetFreeTextScreeningForTests, useFreeTextRedactor } = await import("../utils/freeTextScreening");
const { createCaptureUploadToken } = await import("../utils/captureUploadToken");

const READER = company("Reader");
const inDays = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);

let server: Server;
let base = "";
const realFetch = globalThis.fetch;
async function list(record: { email: string }) {
  const response = await realFetch(`${base}/api/site-worlds/tasks`, { headers: signInWith(seams, record) });
  return await response.json() as { items: Array<Record<string, any>> };
}
async function page(record: { email: string }, id: string) {
  const response = await realFetch(`${base}/api/site-worlds/jobs/${id}`, { headers: signInWith(seams, record) });
  const body = await response.json() as Record<string, any>;
  return (body.item ?? body) as Record<string, any>;
}
const rowsOf = async (id: string) => (await page(READER, id)).fitSummary as Array<Record<string, any>>;
const cardOf = async (id: string): Promise<Array<Record<string, any>>> =>
  (await list(READER)).items.find(item => item.id === id)?.keyFacts ?? [];

beforeEach(async () => {
  resetFreeTextScreeningForTests();
  useFreeTextRedactor(async () => []);
  state.docs.clear();
  seams.tokens.clear();
  vi.stubEnv("TASK_EVALUATION_RESULT_DOWNLOAD_SIGNING_SECRET", "fixture-ticket-secret");
  vi.stubEnv("BLUEPRINT_DESCRIBED_JOB_NAME_CHECK", "off");
  putCompanies(READER);
  await putDescribedJob("req-both", { job_facts: { weight: "5_15kg", timing: "just_looking", budget: "10k_50k", updatedAtIso: AT },
    job_start_date: "2027-01-05", job_end_date: "2027-02-02" });
  await putDescribedJob("req-start", { job_facts: { weight: "5_15kg", updatedAtIso: AT }, job_start_date: inDays(5) });
  await putDescribedJob("req-soon", { job_facts: { weight: "5_15kg", timing: "just_looking", updatedAtIso: AT }, job_start_date: inDays(40) });
  await putDescribedJob("req-far", { job_facts: { weight: "5_15kg", timing: "asap", updatedAtIso: AT }, job_start_date: "2090-01-01" });
  await putDescribedJob("req-none", { job_facts: { weight: "5_15kg", budget: "unsure", updatedAtIso: AT } });
  await putDescribedJob("req-bad", { job_facts: { weight: "5_15kg", updatedAtIso: AT }, job_start_date: "soon", job_end_date: "next week" });
  ({ server, base } = await startApp());
});
afterEach(async () => {
  vi.unstubAllEnvs();
  await new Promise<void>((resolve, reject) => server.close(error => (error ? reject(error) : resolve())));
});

describe("companies read the job's dates in plain words, only when the site gave them", () => {
  it("on the job's page as one At a glance row: both dates, or a start alone", async () => {
    expect((await rowsOf("req-both")).find(row => row.key === "dates"))
      .toMatchObject({ key: "dates", label: "Dates", value: "5 Jan 2027 to 2 Feb 2027", state: "stated" });
    expect((await rowsOf("req-start")).find(row => row.key === "dates"))
      .toMatchObject({ label: "Start", value: expect.stringMatching(/^\d{1,2} [A-Z][a-z]{2} \d{4}$/) });
    expect((await rowsOf("req-none")).some(row => row.key === "dates")).toBe(false);
    // A stored value that is not a date is no date.
    expect((await rowsOf("req-bad")).some(row => row.key === "dates")).toBe(false);
  });

  it("on its Find jobs card after the business answers", async () => {
    const both = await cardOf("req-both");
    expect(both).toContainEqual({ label: "Dates", value: "5 Jan 2027 to 2 Feb 2027", kind: "dates" });
    expect(both.findIndex(fact => fact.kind === "dates")).toBeGreaterThan(both.findIndex(fact => fact.kind === "business"));
    expect((await cardOf("req-none")).some(fact => fact.kind === "dates")).toBe(false);
  });

  it("not in the brief's rows or the first look: the dates are a row of their own", async () => {
    const rows = await rowsOf("req-both");
    expect(rows.filter(row => String(row.key).startsWith("brief:") && /date|start|end/i.test(String(row.label)))).toEqual([]);
    expect((await page(READER, "req-both")).firstLook).toBeUndefined();
  });
});

describe("a start date answers when", () => {
  it("is read from the date by plain code, whatever was tapped", async () => {
    const when = async (id: string) => (await rowsOf(id)).find(row => row.key === "timing");
    expect(await when("req-start")).toMatchObject({ label: "When", value: "As soon as possible", state: "stated" });
    expect(await when("req-soon")).toMatchObject({ value: "Within three months", state: "stated" });
    // A start far beyond this year fits none of the four answers: no "When" row, and not named as not stated beside the dates.
    expect(await when("req-far")).toBeUndefined();
    // A job without a start date reads what was tapped, and names a skipped "when" as not stated.
    expect(await when("req-none")).toMatchObject({ label: "When", state: "not_stated" });
  });

  it("is on the card as a business fact", async () => {
    expect(await cardOf("req-start")).toContainEqual({ label: "When", value: "As soon as possible", kind: "business", key: "timing" });
  });
});

describe("the site's rough budget, read as the site's own figure", () => {
  it("is a row once given, in the choice's words, and named on the Not stated yet line when skipped", async () => {
    expect((await rowsOf("req-both")).find(row => row.key === "budget"))
      .toMatchObject({ label: "Site's rough budget", value: "$10,000 to $50,000", state: "stated" });
    expect((await rowsOf("req-none")).find(row => row.key === "budget")).toMatchObject({ label: "Site's rough budget", state: "unsure" });
    expect((await rowsOf("req-start")).find(row => row.key === "budget")).toMatchObject({ value: null, state: "not_stated" });
  });

  it("is on the card when answered with an amount, and not when it is Not sure or skipped", async () => {
    expect(await cardOf("req-both")).toContainEqual({ label: "Site's rough budget", value: "$10,000 to $50,000", kind: "business", key: "budget" });
    for (const id of ["req-none", "req-start"]) expect((await cardOf(id)).some(fact => fact.label === "Site's rough budget")).toBe(false);
  });
});

describe("the site's own page", () => {
  const status = async (id: string) => {
    const token = createCaptureUploadToken({ requestId: id, captureId: `walkthrough-${id}`, sceneId: `site-${id}`, scope: "owner" });
    const response = await realFetch(`${base}/api/site-task-brief/${token}/status`);
    expect(response.status).toBe(200);
    return await response.json() as Record<string, any>;
  };

  it("reads the dates under What companies read, and its Job settings read the stored dates", async () => {
    const both = await status("req-both");
    expect(both.jobDates).toEqual({ start: "2027-01-05", end: "2027-02-02" });
    expect(both.companyStatus?.companiesRead?.dates).toEqual({ start: "2027-01-05", end: "2027-02-02" });
    const none = await status("req-none");
    expect(none.jobDates).toBeNull();
    expect(none.companyStatus?.companiesRead?.dates).toBeUndefined();
  });
});
