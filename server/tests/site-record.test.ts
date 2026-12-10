// @vitest-environment node
/**
 * A site's record, for a deployment company reading its job (spec 2026-12-09, "The site profile comes back";
 * `server/utils/siteRecord.ts`). The real modules and routes against the fake Firestore and bucket; substituted: the email
 * transport (nothing leaves) and the model pass (finds nothing).
 *
 * What this pins:
 * - privacy first: the record holds numbers, one month and one label only; never the site's name, street, email, a job id,
 *   a company id or a single company's answer, on its own or in the company's page payload;
 * - the record rests on the Terms each job was posted under (2026-12-10.1 or later): a job under older Terms has none, an
 *   older job of the same poster is not counted and takes away the month, and an internal test job is never counted;
 * - companies met, site visits and deployments agreed (as the company's job page counts them today);
 * - no "would work with them again" count in this build, whatever answers exist (re-review R-C1);
 * - a job once covered stays covered, whatever acceptance it records later (R-I1);
 * - "Usually looks at an application within …" from the site's first look (`siteSeenAtIso`, `siteSawApplication.ts`) or
 *   its acceptance, counting only applications the site could have looked at by then (never-seen ones from before the job
 *   was covered, or on a job withdrawn or closed, left out);
 * - "Jobs posted" counts only jobs that were posted to companies; nothing is shown before the Terms take effect;
 * - a read that fails gives no record, never a zero; the record is kept per job for ten minutes, and dropped after.
 */
import express from "express";
import { createHash } from "node:crypto";
import { createServer, type Server } from "node:http";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { sharedFakeFirestore, sharedFakeFirestoreState as state } from "./helpers/fake-firestore";
import { sharedUploadBucket } from "./helpers/fake-upload-bucket";
import { modelPassFindsNothing } from "./helpers/freeTextScreening";
import { currentTermsAcceptance, passedPrivacyScreen, sharedCompanyClip, sharedJobListing, sharedRecordingGrant } from "./helpers/sharedJob";
import { FINAL_TERMS_COMPANY_STATEMENT_2_VERSION, FINAL_TERMS_COMPANY_STATEMENT_VERSION, FINAL_TERMS_SITE_STATEMENT_2_VERSION,
  FINAL_TERMS_SITE_STATEMENT_VERSION } from "../../client/src/lib/finalTerms";
import { REVIEW_COMPANY_STATEMENT_VERSION, REVIEW_SITE_STATEMENT_VERSION } from "../../client/src/lib/deploymentRecord";
import { COMPANY_RESPONSE_STATEMENT_VERSION } from "../../client/src/lib/companyResponses";

vi.mock("../../client/src/lib/firebaseAdmin", async () => {
  const { sharedFakeFirestore, FAKE_FIELD_DELETE, fakeArrayUnion } = await import("./helpers/fake-firestore");
  const { sharedUploadBucket: bucket } = await import("./helpers/fake-upload-bucket");
  return {
    dbAdmin: sharedFakeFirestore,
    storageAdmin: { bucket: () => bucket.bucket },
    authAdmin: { verifyIdToken: async () => { throw new Error("no sign-in here"); } },
    default: { firestore: { FieldValue: {
      serverTimestamp: () => new Date().toISOString(), delete: () => FAKE_FIELD_DELETE,
      arrayUnion: (...items: unknown[]) => fakeArrayUnion(...items), increment: (n: number) => n,
    } } },
  };
});
vi.mock("../utils/email", () => ({ sendEmail: vi.fn(async () => ({ sent: true, provider: "resend", messageId: "accepted" })) }));
vi.mock("../agents/runtime", () => ({ runAgentTask: vi.fn(() => { throw new Error("No model calls here"); }) }));

const originalFetch = globalThis.fetch;
let server: Server | undefined, base = "";
const sha = (email: string) => createHash("sha256").update(email.trim().toLowerCase()).digest("hex");
const company = (email: string) => ({ partnerRole: "deployment", termsAcceptance: currentTermsAcceptance(), termsAcceptedByUid: "uid-c",
  name: "Person", email, company: "North Robotics", website: "https://north.example.com", status: "approved",
  appliedAtIso: "2026-11-01T00:00:00.000Z", decidedAtIso: "2026-11-02T00:00:00.000Z", decidedBy: "ops", source: "application" });
const COMPANIES = ["north", "south", "east", "west", "upper", "lower"].map(tag => sha(`contact@${tag}.example.com`));
const [NORTH, SOUTH, EAST, WEST, UPPER, LOWER] = COMPANIES;

const SITE_NAME = "Harbor Fresh Foods";
const STREET = "12 Dock Street";
const SITE_EMAIL = "dana@harborfresh.example.com";
const UID = "uid-site-record";
const PLACE = { placeId: "place-dock-street", formattedAddress: `${STREET}, Columbus, OH 43215, USA`, lat: 39.96118, lng: -82.99879,
  city: "Columbus", state: "Ohio", country: "US" };

const DAY = 86_400_000;
const NOW_MS = Date.parse("2027-03-01T12:00:00.000Z");
const NOW = () => new Date(NOW_MS);
const ago = (days: number, ms = 0) => new Date(NOW_MS - days * DAY + ms).toISOString();
const terms = (version: string) => ({ accepted_terms: true, terms_version: version, privacy_version: version, terms_url: "/terms",
  privacy_url: "/privacy", accepted_at: "2026-12-10T09:00:00.000Z", accepted_from_ip_hash: null });

type Seed = { uid?: string | null; terms?: string; createdAt?: string; extra?: Record<string, unknown>; posted?: boolean };
/**
 * A site's job, listed (v4, listing record, sentence, company clip) and sent to companies (`company_auto_send`) unless
 * `posted` is false, posted under `terms` (2026-12-10.1 unless given).
 */
function seedJob(id: string, seed: Seed = {}) {
  const capture = `walkthrough-${id}`;
  state.docs.set(`inboundRequests/${id}`, { requestId: id, contact: { email: SITE_EMAIL, company: SITE_NAME },
    ...(seed.uid === null ? {} : { account_owner_uid: seed.uid ?? UID }),
    createdAt: seed.createdAt ?? "2026-12-15T10:00:00.000Z", terms_acceptance: terms(seed.terms ?? "2026-12-10.1"),
    request: { buyerType: "site_operator", capture_mode: "self_capture", capture_region: "us", consent_attestation: sharedRecordingGrant(),
      siteName: SITE_NAME, siteLocation: STREET, siteLocationMetadata: PLACE },
    public_task_listing: sharedJobListing("Stack cartons onto the pallet", "2026-12-15T10:00:00.000Z"), capture_privacy_screen: passedPrivacyScreen(id),
    ...(seed.posted === false ? {} : { company_auto_send: { schemaVersion: 1, sentAtIso: seed.createdAt ?? "2026-12-15T10:00:00.000Z", count: 6 } }),
    ...(seed.extra ?? {}) });
  state.docs.set(`siteTaskBriefs/${id}`, { requestId: id, summary: "Stack cartons onto the pallet", confirmedAtIso: null });
  state.docs.set(`captureUploadSessions/${capture}`, { company_clip: sharedCompanyClip(capture) });
}
const INTERNAL_TEST = { internal_test: { label: "fixture", footage_id: "f1", created_by: "pipeline", created_at_iso: "2026-12-20T00:00:00.000Z" } };
const job = (id: string): any => state.docs.get(`inboundRequests/${id}`);
function intro(jobId: string, companyId: string, data: Record<string, unknown> = {}) {
  state.docs.set(`inboundRequests/${jobId}/introductions/${companyId}`, { schemaVersion: 1, requestedAtIso: ago(5), ...data });
}
/** A company's application on a job, applied `days` ago. */
function application(jobId: string, companyId: string, appliedAtIso: string, extra: Record<string, unknown> = {}) {
  state.docs.set(`inboundRequests/${jobId}/robotTeamInterest/${companyId}`, { state: "interested", inputs: "", recordedBy: "company",
    statementVersion: COMPANY_RESPONSE_STATEMENT_VERSION, updatedAtIso: appliedAtIso, firstAnsweredAtIso: appliedAtIso,
    firstAppliedAtIso: appliedAtIso, ...extra });
}
/**
 * A deployment agreed on `jobId` with `companyId` under the `.2` statements (or `.1`), with the company's answer to "Would you
 * work with this site again?" given `answeredDaysAgo` and revealed when the site answered too (or 14 days on).
 */
function deployment(jobId: string, companyId: string, input: { again?: "yes" | "no"; answeredDaysAgo?: number; siteAnswered?: boolean;
  statementVersion?: string; terms?: ".1" | ".2" } = {}) {
  const two = input.terms !== ".1";
  state.docs.set(`deploymentAgreements/${jobId}_${companyId}`, { schemaVersion: 1, requestId: jobId, companyId, kind: "palletizing", weeks: 4,
    robots: 1, agreedAtIso: ago(120), termsVersion: 1, posterKeys: [`a:${UID}`], test: false,
    companyStatementVersion: two ? FINAL_TERMS_COMPANY_STATEMENT_2_VERSION : FINAL_TERMS_COMPANY_STATEMENT_VERSION,
    siteStatementVersion: two ? FINAL_TERMS_SITE_STATEMENT_2_VERSION : FINAL_TERMS_SITE_STATEMENT_VERSION });
  const atIso = ago(input.answeredDaysAgo ?? 30);
  intro(jobId, companyId, { finalTerms: { versions: [] }, ...(input.again ? { deploymentReviews: {
    company: { again: input.again, atIso, statementVersion: input.statementVersion ?? REVIEW_COMPANY_STATEMENT_VERSION },
    ...(input.siteAnswered !== false ? { site: { successRule: "yes", again: "yes", atIso, statementVersion: REVIEW_SITE_STATEMENT_VERSION } } : {}) } } : {}) });
}

/** The record now, read afresh (the kept one forgotten first). */
async function recordFor(id: string, now = NOW) {
  const [{ siteRecordFor }, { forgetSharedReads }] = await Promise.all([import("../utils/siteRecord"), import("../utils/sharedRead")]);
  forgetSharedReads();
  return siteRecordFor(id, now);
}
/** The company's page, read at `NOW_MS` (the record's moment) and afresh. */
async function pageOf(id: string, companyId = NORTH) {
  const [{ loadCompanyJobPage }, { forgetSharedReads }] = await Promise.all([import("../utils/companyJobPage"), import("../utils/sharedRead")]);
  forgetSharedReads();
  vi.useFakeTimers({ toFake: ["Date"], now: NOW_MS });
  return loadCompanyJobPage(id, { companyId }).finally(() => vi.useRealTimers());
}
const PRIVATE = [SITE_NAME, STREET, "Dock Street", SITE_EMAIL, "harborfresh", "Columbus", UID, "again", ...COMPANIES];

beforeAll(async () => {
  vi.stubEnv("FIELD_ENCRYPTION_KMS_KEY_NAME", "");
  vi.stubEnv("FIELD_ENCRYPTION_MASTER_KEY", Buffer.alloc(32, 7).toString("base64"));
  vi.stubEnv("PIPELINE_SYNC_TOKEN", "fixture-pipeline-sync-secret");
  vi.stubEnv("TASK_EVALUATION_RESULT_DOWNLOAD_SIGNING_SECRET", "fixture-ticket-secret");
  vi.stubGlobal("fetch", async (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
    const url = new URL(typeof input === "string" || input instanceof URL ? input : input.url);
    if (url.hostname !== "127.0.0.1") throw new Error(`External network forbidden here: ${url.hostname}`);
    return originalFetch(input, init);
  });
  const { default: brief } = await import("../routes/site-task-brief");
  const app = express();
  app.use(express.json({ limit: "2mb" }));
  app.use("/api/site-task-brief", brief);
  server = createServer(app);
  await new Promise<void>(resolve => server!.listen(0, "127.0.0.1", resolve));
  base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
}, 300_000);
afterAll(async () => {
  if (server) await new Promise<void>((resolve, reject) => server!.close(error => error ? reject(error) : resolve()));
  vi.unstubAllEnvs(); vi.unstubAllGlobals();
});
beforeEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  modelPassFindsNothing();
  state.docs.clear();
  sharedUploadBucket.clear();
  for (const [index, tag] of ["north", "south", "east", "west", "upper", "lower"].entries())
    state.docs.set(`robotTeamAccess/${COMPANIES[index]}`, company(`contact@${tag}.example.com`));
});

describe("what leaves the server", () => {
  it("holds numbers, one month and one label only: no name, street, email, job id, company id or answer", async () => {
    seedJob("job-secret-1");
    seedJob("job-secret-2", { createdAt: "2027-01-05T10:00:00.000Z" });
    intro("job-secret-2", UPPER, { progress: { visitAtIso: ago(50) } });
    for (const [index, id] of [NORTH, SOUTH, EAST].entries()) {
      deployment(index ? "job-secret-2" : "job-secret-1", id, { again: index ? "no" : "yes", answeredDaysAgo: 40 - index });
      application("job-secret-1", id, ago(20), { siteSeenAtIso: ago(20, 3_600_000) });
    }
    const record = await recordFor("job-secret-1");
    expect(record).toEqual({ jobsPosted: 2, sinceIso: "2026-12", companiesMet: 4, visits: 1, deployments: 3, looksWithin: "day" });
    const text = JSON.stringify(record);
    for (const value of [...PRIVATE, "job-secret"]) expect(text).not.toContain(value);
    // And in the company's page payload, beside everything else it already says, read at the same moment.
    const page = await pageOf("job-secret-1", WEST);
    expect(page?.siteRecord).toEqual(record);
    const shown = JSON.stringify({ siteRecord: page!.siteRecord, siteHas: page!.siteHas ?? null });
    for (const value of [...PRIVATE, "job-secret"]) expect(shown).not.toContain(value);
  });

  it("gives no record on a job posted under older Terms, nor on an internal test job", async () => {
    for (const version of ["2026-12-08.1", "2026-12-09.1"]) {
      seedJob(`job-${version}`, { terms: version });
      expect(await recordFor(`job-${version}`)).toBeNull();
      expect((await pageOf(`job-${version}`))?.siteRecord).toBeNull();
    }
    seedJob("job-test", { extra: INTERNAL_TEST });
    expect(await recordFor("job-test")).toBeNull();
  });

  it("gives no record when a read behind it fails, never a zero that was not counted", async () => {
    seedJob("job-1");
    const collection = sharedFakeFirestore.collection.bind(sharedFakeFirestore);
    vi.spyOn(sharedFakeFirestore, "collection").mockImplementation(((name: string) => {
      if (name === "deploymentAgreements") throw new Error("read failed");
      return collection(name);
    }) as never);
    expect(await recordFor("job-1")).toBeNull();
    expect((await pageOf("job-1"))?.siteRecord ?? null).toBeNull();
  });
});

describe("jobs posted and since", () => {
  it("counts only jobs under the new Terms; an older job of the same poster takes the month away", async () => {
    seedJob("job-new");
    seedJob("job-old", { terms: "2026-12-09.1", createdAt: "2026-11-20T10:00:00.000Z" });
    expect(await recordFor("job-new")).toMatchObject({ jobsPosted: 1 });
    expect(await recordFor("job-new")).not.toHaveProperty("sinceIso");
  });

  it("counts a withdrawn job, and gives the earlier month", async () => {
    seedJob("job-a", { createdAt: "2027-01-05T10:00:00.000Z" });
    seedJob("job-b", { createdAt: "2026-12-11T10:00:00.000Z", extra: { capture_withdrawal: { requested_at_iso: "2027-01-02T00:00:00.000Z" } } });
    // Another poster's job is never counted.
    seedJob("job-other", { uid: "uid-someone-else", createdAt: "2026-12-10T10:00:00.000Z" });
    expect(await recordFor("job-a")).toMatchObject({ jobsPosted: 2, sinceIso: "2026-12" });
  });

  it("never counts an internal test job, or anything on it", async () => {
    seedJob("job-1");
    seedJob("job-test", { extra: INTERNAL_TEST });
    intro("job-test", NORTH, { progress: { visitAtIso: ago(5) } });
    expect(await recordFor("job-1")).toMatchObject({ jobsPosted: 1, sinceIso: "2026-12", companiesMet: 0, visits: 0 });
  });
});

describe("companies met, visits and deployments", () => {
  it("counts a company once over its jobs, never a cancelled introduction, and each visit the site marked", async () => {
    seedJob("job-1");
    seedJob("job-2");
    intro("job-1", NORTH, { progress: { visitAtIso: ago(50) } });
    intro("job-2", NORTH, { progress: { visitAtIso: ago(40) } });
    intro("job-1", SOUTH);
    intro("job-2", EAST, { cancelledAtIso: ago(59), cancelReason: "company_not_approved", progress: { visitAtIso: ago(30) } });
    expect(await recordFor("job-1")).toMatchObject({ companiesMet: 2, visits: 2 });
  });

  it("counts deployments as the company's job page counts them today", async () => {
    seedJob("job-1");
    deployment("job-1", NORTH, { terms: ".1" });
    deployment("job-1", SOUTH);
    const { siteAgreedCount } = await import("../utils/finalTerms");
    expect(await siteAgreedCount(job("job-1"))).toBe(2);
    expect(await recordFor("job-1")).toMatchObject({ deployments: 2 });
  });

  it("counts deployments only on the jobs it counts (final2-review, Important 2)", async () => {
    // A site met company X on a November job and agreed a deployment; on 12 December it posts a second job, now covered.
    seedJob("job-november", { terms: "2026-12-09.1", createdAt: "2026-11-20T10:00:00.000Z" });
    deployment("job-november", NORTH);
    seedJob("job-december", { createdAt: "2026-12-12T10:00:00.000Z" });
    // The company's page still counts the poster's deployments under any Terms, where there is no record.
    const { siteAgreedCount } = await import("../utils/finalTerms");
    expect(await siteAgreedCount(job("job-december"))).toBe(1);
    // The record says one set of jobs: one posted, nobody met, no deployment.
    expect(await recordFor("job-december")).toMatchObject({ jobsPosted: 1, companiesMet: 0, visits: 0, deployments: 0 });
    // A deployment on the counted job is counted.
    deployment("job-december", SOUTH);
    expect(await recordFor("job-december")).toMatchObject({ jobsPosted: 1, companiesMet: 1, deployments: 1 });
  });
});

describe("no would-work-again count in this build", () => {
  /** A job posted with no video (v7), its poster's email proven, under 2026-12-10.1 and sent to companies. */
  async function seedDescribedJob(id: string) {
    const [{ buildJobSharedListing }, { posterEmailKey }] = await Promise.all([import("../utils/jobSharedListing"), import("../utils/sitePoster")]);
    const at = "2026-12-15T10:00:00.000Z";
    state.docs.set(`inboundRequests/${id}`, { requestId: id, contact: { email: SITE_EMAIL, company: SITE_NAME }, contactEmail: SITE_EMAIL,
      account_owner_uid: UID, createdAt: at, terms_acceptance: terms("2026-12-10.1"),
      request: { buyerType: "site_operator", capture_mode: "self_capture", capture_region: "us", siteName: SITE_NAME, siteLocation: STREET,
        siteLocationMetadata: PLACE, description_authority: { granted: true, statement_version: "2026-11-29.v7", recorded_at_iso: at },
        consent_attestation: null },
      public_task_listing: buildJobSharedListing({ taskStatement: "Stack cartons onto the pallet", atIso: at, descriptionStatementVersion: "2026-11-29.v7" }),
      poster_email_key: posterEmailKey(SITE_EMAIL), poster_email_proof: { key: posterEmailKey(SITE_EMAIL), proven_at_iso: at },
      company_auto_send: { schemaVersion: 1, sentAtIso: at, count: 6 } });
    state.docs.set(`siteTaskBriefs/${id}`, { requestId: id, summary: "Stack cartons onto the pallet", confirmedAtIso: null });
  }

  it("never gives it, with six revealed, counted answers, and neither page payload says it", async () => {
    seedJob("job-1");
    await seedDescribedJob("job-described");
    for (const [index, id] of [NORTH, SOUTH, EAST, WEST, UPPER, LOWER].entries())
      deployment(index % 2 ? "job-1" : "job-described", id, { again: index % 3 ? "yes" : "no", answeredDaysAgo: 40 - index });
    for (const id of ["job-1", "job-described"]) {
      const record = await recordFor(id);
      expect(record).toMatchObject({ jobsPosted: 2, deployments: expect.any(Number) });
      expect(record).not.toHaveProperty("wouldWorkAgain");
    }
    // Each read by a company with no deployment on that job, so nothing of its own answer is on the page.
    const video = await pageOf("job-1", NORTH);
    const described = await pageOf("job-described", SOUTH);
    expect(video?.siteRecord).toMatchObject({ jobsPosted: 2 });
    expect(described?.siteRecord).toMatchObject({ jobsPosted: 2 });
    for (const page of [video, described]) {
      const text = JSON.stringify(page);
      expect(text).not.toContain("wouldWorkAgain");
      expect(text.toLowerCase()).not.toContain("again");
    }
  });
});

describe("a job is covered by the Terms it was posted under", () => {
  /** Job `id` records a new acceptance under `version` at `atIso`, the earlier one kept, as `jobSharedListing.ts` writes it. */
  function acceptedAgain(id: string, atIso: string, version: string) {
    const record = job(id);
    state.docs.set(`inboundRequests/${id}`, { ...record, terms_acceptance: { ...terms(version), accepted_at: atIso },
      terms_acceptance_earlier: [...(record.terms_acceptance_earlier ?? []), record.terms_acceptance] });
  }

  it("still shows its record and is still counted when its current acceptance is 2026-12-09.1", async () => {
    seedJob("job-1");
    seedJob("job-2");
    intro("job-2", NORTH, { progress: { visitAtIso: ago(5) } });
    const before = await recordFor("job-1");
    expect(before).toMatchObject({ jobsPosted: 2, companiesMet: 1, visits: 1 });
    // A video added from a tab loaded before the release: the page sent no versions.
    acceptedAgain("job-2", ago(1), "2026-12-09.1");
    expect(job("job-2").terms_acceptance.terms_version).toBe("2026-12-09.1");
    expect(await recordFor("job-1")).toEqual(before);
    expect(await recordFor("job-2")).toEqual(before);
  });

  it("is not counted when no acceptance it ever recorded covers the record", async () => {
    seedJob("job-1");
    seedJob("job-2", { terms: "2026-12-09.1" });
    acceptedAgain("job-2", ago(1), "2026-12-09.1");
    expect(await recordFor("job-1")).toMatchObject({ jobsPosted: 1 });
    expect(await recordFor("job-2")).toBeNull();
  });

  it("is not covered when it was posted under older Terms and later records 2026-12-10.1 (final2-review, Minor 4)", async () => {
    seedJob("job-1");
    seedJob("job-2", { terms: "2026-12-09.1", createdAt: "2026-11-20T10:00:00.000Z" });
    intro("job-2", NORTH, { requestedAtIso: ago(60), progress: { visitAtIso: ago(50) } });
    deployment("job-2", SOUTH);
    // The site adds a video under the new Terms: the job was still posted under the older ones.
    acceptedAgain("job-2", ago(1), "2026-12-10.1");
    expect(await recordFor("job-2")).toBeNull();
    expect(await recordFor("job-1")).toMatchObject({ jobsPosted: 1, companiesMet: 0, visits: 0, deployments: 0 });
  });

  it("is covered with one acceptance only when that one covers the record", async () => {
    seedJob("job-1");
    expect(await recordFor("job-1")).toMatchObject({ jobsPosted: 1 });
    seedJob("job-old", { uid: "uid-someone-else", terms: "2026-12-09.1" });
    expect(await recordFor("job-old")).toBeNull();
  });

  it("goes by position where a time cannot be read: the first kept acceptance is the first", async () => {
    // Posted under 2026-12-09.1 with no readable time, then 2026-12-10.1: not covered.
    seedJob("job-a");
    state.docs.set("inboundRequests/job-a", { ...job("job-a"), terms_acceptance: { ...terms("2026-12-10.1"), accepted_at: ago(1) },
      terms_acceptance_earlier: [{ ...terms("2026-12-09.1"), accepted_at: null }] });
    expect(await recordFor("job-a")).toBeNull();
    // Posted under 2026-12-10.1 with no readable time, then 2026-12-09.1 from an old tab: covered.
    seedJob("job-b", { uid: "uid-someone-else" });
    state.docs.set("inboundRequests/job-b", { ...job("job-b"), terms_acceptance: { ...terms("2026-12-09.1"), accepted_at: ago(1) },
      terms_acceptance_earlier: [{ ...terms("2026-12-10.1"), accepted_at: "not a time" }] });
    expect(await recordFor("job-b")).toMatchObject({ jobsPosted: 1 });
    // Times readable but kept out of order: the earliest time wins over position.
    seedJob("job-c", { uid: "uid-third" });
    state.docs.set("inboundRequests/job-c", { ...job("job-c"), terms_acceptance: { ...terms("2026-12-10.1"), accepted_at: ago(30) },
      terms_acceptance_earlier: [{ ...terms("2026-12-09.1"), accepted_at: ago(1) }] });
    expect(await recordFor("job-c")).toMatchObject({ jobsPosted: 1 });
  });

  it("gives no month when the poster has more jobs than one scan reads", async () => {
    seedJob("job-1");
    const { SITE_GROUP_SCAN_CAP } = await import("../utils/sitePoster");
    for (let index = 0; index < SITE_GROUP_SCAN_CAP; index += 1) seedJob(`job-more-${index}`);
    const record = await recordFor("job-1");
    expect(record).toMatchObject({ jobsPosted: SITE_GROUP_SCAN_CAP });
    expect(record).not.toHaveProperty("sinceIso");
  });
});

describe("how quickly the site looks at an application", () => {
  const HOUR = 3_600_000;
  it("is within a day when at least half of three settled applications were looked at within one", async () => {
    seedJob("job-1");
    application("job-1", NORTH, ago(30), { siteSeenAtIso: ago(30, 2 * HOUR) });
    application("job-1", SOUTH, ago(20), { siteSeenAtIso: ago(20, 20 * HOUR) });
    // Waiting ten days, never seen, still open to the site: not looked at within any of the three.
    application("job-1", EAST, ago(10));
    expect(await recordFor("job-1")).toMatchObject({ looksWithin: "day" });
  });

  it("leaves out applications that arrived too recently to have been looked at (the review's example)", async () => {
    seedJob("job-1");
    application("job-1", NORTH, ago(30), { siteSeenAtIso: ago(30, HOUR) });
    application("job-1", SOUTH, ago(20), { siteSeenAtIso: ago(20, 50 * HOUR) });
    application("job-1", EAST, ago(0, -10 * 60_000));
    application("job-1", WEST, ago(0, -10 * 60_000));
    // Two settled, two too new for any step: fewer than three counted for each step, so no label.
    expect(await recordFor("job-1")).not.toHaveProperty("looksWithin");
    // A third settled one, looked at after 100 hours: a day is 1 of 3, three days is 2 of 3.
    application("job-1", UPPER, ago(15), { siteSeenAtIso: ago(15, 100 * HOUR) });
    expect(await recordFor("job-1")).toMatchObject({ looksWithin: "three_days" });
  });

  it("leaves out a never-seen application the company withdrew, and one older than 90 days", async () => {
    seedJob("job-1");
    application("job-1", NORTH, ago(30), { siteSeenAtIso: ago(30, HOUR) });
    application("job-1", SOUTH, ago(20), { siteSeenAtIso: ago(20, HOUR) });
    application("job-1", EAST, ago(10), { siteSeenAtIso: ago(10, 50 * HOUR) });
    application("job-1", WEST, ago(40), { state: "declined" });
    application("job-1", UPPER, ago(50), { state: "declined" });
    application("job-1", LOWER, ago(120));
    expect(await recordFor("job-1")).toMatchObject({ looksWithin: "day" });
  });

  it("counts an application still open and never seen, once it has waited the step, as not looked at", async () => {
    seedJob("job-1");
    application("job-1", NORTH, ago(30), { siteSeenAtIso: ago(30, HOUR) });
    application("job-1", SOUTH, ago(20), { siteSeenAtIso: ago(20, HOUR) });
    application("job-1", EAST, ago(15), { siteSeenAtIso: ago(15, 50 * HOUR) });
    application("job-1", WEST, ago(10));
    application("job-1", UPPER, ago(9));
    // A day: 2 of 5. Three days: 3 of 5.
    expect(await recordFor("job-1")).toMatchObject({ looksWithin: "three_days" });
  });

  it("never counts a look dated before the application as fast", async () => {
    seedJob("job-1");
    application("job-1", NORTH, ago(30), { siteSeenAtIso: ago(30, HOUR) });
    application("job-1", SOUTH, ago(20), { siteSeenAtIso: ago(20, 100 * HOUR) });
    application("job-1", EAST, ago(15), { siteSeenAtIso: ago(15, 100 * HOUR) });
    application("job-1", WEST, ago(10), { siteSeenAtIso: ago(11) });
    // Left out: a day is 1 of 3, three days 1 of 3, a week 3 of 3.
    expect(await recordFor("job-1")).toMatchObject({ looksWithin: "week" });
  });

  it("takes the earlier of the first look and the site's acceptance", async () => {
    seedJob("job-1");
    application("job-1", NORTH, ago(30), { siteSeenAtIso: ago(28) });
    intro("job-1", NORTH, { requestedAtIso: ago(30, 30 * HOUR) });
    application("job-1", SOUTH, ago(20), { siteSeenAtIso: ago(14) });
    application("job-1", EAST, ago(10), { siteSeenAtIso: ago(10, 60 * HOUR) });
    expect(await recordFor("job-1")).toMatchObject({ looksWithin: "three_days" });
  });

  it("leaves out a never-seen application that arrived before its job first came under covering Terms", async () => {
    seedJob("job-1");
    state.docs.set("inboundRequests/job-1", { ...job("job-1"), terms_acceptance: { ...terms("2026-12-10.1"), accepted_at: ago(25) } });
    application("job-1", NORTH, ago(20), { siteSeenAtIso: ago(20, HOUR) });
    application("job-1", SOUTH, ago(15), { siteSeenAtIso: ago(15, HOUR) });
    application("job-1", EAST, ago(10), { siteSeenAtIso: ago(10, 50 * HOUR) });
    // Two open, never stamped, from before the job was covered (no mark was set then): left out. Counted, a day would be 2 of 5.
    application("job-1", WEST, ago(40));
    application("job-1", UPPER, ago(30));
    expect(await recordFor("job-1")).toMatchObject({ looksWithin: "day" });
    // One after it is counted as not looked at: a day is 2 of 4.
    application("job-1", LOWER, ago(24));
    expect(await recordFor("job-1")).toMatchObject({ looksWithin: "day" });
    application("job-1", WEST, ago(23));
    expect(await recordFor("job-1")).toMatchObject({ looksWithin: "three_days" });
  });

  it("leaves out a never-seen application on a job that is withdrawn or closed", async () => {
    for (const [id, extra] of [["job-withdrawn", { capture_withdrawal: { requested_at_iso: ago(9) } }],
      ["job-closed", { website_run_closures: { [`walkthrough-job-closed`]: { closed_at_iso: ago(9) } } }],
      ["job-archived", { workspace_task: { archived: true } }]] as const) {
      state.docs.clear();
      for (const [index, tag] of ["north", "south", "east", "west", "upper", "lower"].entries())
        state.docs.set(`robotTeamAccess/${COMPANIES[index]}`, company(`contact@${tag}.example.com`));
      seedJob("job-open");
      seedJob(id, { extra });
      application("job-open", NORTH, ago(30), { siteSeenAtIso: ago(30, HOUR) });
      application("job-open", SOUTH, ago(20), { siteSeenAtIso: ago(20, HOUR) });
      application("job-open", EAST, ago(15), { siteSeenAtIso: ago(15, 50 * HOUR) });
      // Open answers on the ended job the site can no longer act on: left out. Counted, a day would be 2 of 5.
      application(id, WEST, ago(10));
      application(id, UPPER, ago(10));
      expect(await recordFor("job-open"), id).toMatchObject({ jobsPosted: 2, looksWithin: "day" });
      // The same two on the open job count as not looked at.
      application("job-open", WEST, ago(10));
      application("job-open", UPPER, ago(10));
      expect(await recordFor("job-open"), id).toMatchObject({ looksWithin: "three_days" });
    }
  });

  it("writes nothing on the site's own page read", async () => {
    seedJob("job-1", { extra: { company_aliases: { [NORTH]: "A" } } });
    application("job-1", NORTH, ago(1));
    const { captureUploadUrlFor } = await import("../utils/captureUploadToken");
    const token = captureUploadUrlFor("job-1", "owner").split("/capture-upload/")[1];
    expect((await fetch(`${base}/api/site-task-brief/${token}/status`)).status).toBe(200);
    await new Promise(resolve => setTimeout(resolve, 50));
    expect(state.docs.get(`inboundRequests/job-1/robotTeamInterest/${NORTH}`)).not.toHaveProperty("siteFirstSeenAtIso");
  });
});

describe("when the record is shown, and for how long it is kept", () => {
  it("shows nothing before the 2026-12-10.1 Terms take effect at 08:00 UTC on 2026-12-10", async () => {
    seedJob("job-1", { createdAt: "2026-12-09T10:00:00.000Z" });
    expect(await recordFor("job-1", () => new Date("2026-12-10T07:59:59.999Z"))).toBeNull();
    expect(await recordFor("job-1", () => new Date("2026-12-10T08:00:00.000Z"))).toMatchObject({ jobsPosted: 1 });
  });

  it("counts only jobs posted to companies; a draft never sent is neither counted nor takes the month away", async () => {
    seedJob("job-1");
    seedJob("job-draft-1", { posted: false, createdAt: "2026-12-11T10:00:00.000Z" });
    seedJob("job-draft-2", { posted: false, terms: "2026-12-09.1", createdAt: "2026-11-11T10:00:00.000Z" });
    expect(await recordFor("job-1")).toMatchObject({ jobsPosted: 1, sinceIso: "2026-12" });
    // The job being read is always one of them.
    expect(await recordFor("job-draft-1")).toMatchObject({ jobsPosted: 2 });
  });

  it("is kept per job for ten minutes, then counted again", async () => {
    const [{ siteRecordFor }, { forgetSharedReads }] = await Promise.all([import("../utils/siteRecord"), import("../utils/sharedRead")]);
    forgetSharedReads();
    seedJob("job-1");
    expect(await siteRecordFor("job-1", NOW)).toMatchObject({ companiesMet: 0 });
    intro("job-1", NORTH);
    expect(await siteRecordFor("job-1", () => new Date(NOW_MS + 9 * 60_000))).toMatchObject({ companiesMet: 0 });
    expect(await siteRecordFor("job-1", () => new Date(NOW_MS + 11 * 60_000))).toMatchObject({ companiesMet: 1 });
  });
  it("drops a kept record once it is older than ten minutes, on the next read of any job", async () => {
    const [{ siteRecordFor, siteRecordsKept }, { forgetSharedReads }] = await Promise.all([import("../utils/siteRecord"), import("../utils/sharedRead")]);
    forgetSharedReads();
    expect(siteRecordsKept()).toBe(0);
    seedJob("job-1");
    seedJob("job-2", { uid: "uid-someone-else" });
    await siteRecordFor("job-1", NOW);
    await siteRecordFor("job-2", () => new Date(NOW_MS + 5 * 60_000));
    expect(siteRecordsKept()).toBe(2);
    await siteRecordFor("job-2", () => new Date(NOW_MS + 11 * 60_000));
    expect(siteRecordsKept()).toBe(1);
    await siteRecordFor("job-2", () => new Date(NOW_MS + 30 * 60_000));
    expect(siteRecordsKept()).toBe(1);
  });
});

describe("the reading company's own offer", () => {
  it("says, for each thing the offer asks the site for that an answer covers, whether the site says it has it", async () => {
    const { siteHasOf } = await import("../utils/siteRecord");
    expect(siteHasOf(null, { power: "wall_outlet" })).toBeUndefined();
    expect(siteHasOf({ terms: { siteProvides: ["power", "wifi", "floor_space", "a_person"] } } as never,
      { power: "wall_outlet", network: "none" })).toEqual([
      { item: "power", label: expect.any(String), has: "has" }, { item: "wifi", label: expect.any(String), has: "has_not" },
      { item: "floor_space", label: expect.any(String), has: "not_sure" }]);
  });
});
