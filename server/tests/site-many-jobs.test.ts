// @vitest-environment node
/**
 * A site with many jobs (owner, 2026-11-28; spec 11): "More from this site" for companies and "Your jobs" for a site
 * without an account (`server/utils/sitePoster.ts`, `posterJobsToken.ts`, `posterJobsList.ts`, `routes/your-jobs.ts`).
 *
 * The real modules and routes against the fake Firestore and bucket; substituted: Firebase sign-in, the email transport
 * (counted, nothing leaves) and the model pass (finds nothing).
 *
 * What this pins:
 * - A: counts and cards only from jobs the company could open itself (a held, withdrawn, draft or internal test job is
 *   never counted); jobs are linked only by the same proven poster (an account, or an email proven by opening an emailed
 *   link), never by the same place; the same poster at two places gives "here" and "elsewhere"; no name, address, email
 *   or reversible poster reference in any payload; the Find jobs grouping and its reference; the site's own line appears
 *   only with another listed job;
 * - B: the press emails only the poster's address and always answers the same; at most three an hour per job; a list link
 *   for one poster never lists another's jobs; an expired, tampered or revoked link is refused, and one job's link never
 *   opens the list; "Open" gives that job's page only; a withdrawn job is not listed; the email carries no job detail.
 */
import express from "express";
import { createHash } from "node:crypto";
import { createServer, type Server } from "node:http";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { sharedFakeFirestoreState as state } from "./helpers/fake-firestore";
import { sharedUploadBucket } from "./helpers/fake-upload-bucket";
import { modelPassFindsNothing } from "./helpers/freeTextScreening";
import { currentTermsAcceptance, passedPrivacyScreen, sharedCompanyClip, sharedJobListing, sharedRecordingGrant } from "./helpers/sharedJob";

const seams = vi.hoisted(() => ({
  sendEmail: vi.fn(async (_message: { to?: unknown; subject?: unknown; text?: unknown }) =>
    ({ sent: true, provider: "resend", messageId: "accepted" })),
}));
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
vi.mock("../utils/email", () => ({ sendEmail: seams.sendEmail }));
vi.mock("../agents/runtime", () => ({ runAgentTask: vi.fn(() => { throw new Error("No model calls here"); }) }));

const originalFetch = globalThis.fetch;
let server: Server | undefined, base = "";
const sha = (email: string) => createHash("sha256").update(email.trim().toLowerCase()).digest("hex");
const company = (email: string) => ({ partnerRole: "deployment", termsAcceptance: currentTermsAcceptance(), termsAcceptedByUid: "uid-c",
  name: "Person", email, company: "North Robotics", website: "https://north.example.com", status: "approved",
  appliedAtIso: "2026-11-01T00:00:00.000Z", decidedAtIso: "2026-11-02T00:00:00.000Z", decidedBy: "ops", source: "application" });
const NORTH_ID = sha("contact@north.example.com");
const SOUTH_ID = sha("contact@south.example.com");

const SITE_NAME = "Harbor Fresh Foods";
const STREET = "12 Dock Street";
const SITE_EMAIL = "dana@harborfresh.example.com";
const OTHER_EMAIL = "lee@otherplace.example.com";
const PLACE_A = { placeId: "place-dock-street", formattedAddress: `${STREET}, Columbus, OH 43215, USA`, lat: 39.96118, lng: -82.99879,
  city: "Columbus", state: "Ohio", country: "US" };
const PLACE_B = { placeId: "place-mill-road", formattedAddress: "400 Mill Road, Dayton, OH 45402, USA", lat: 39.7589, lng: -84.1916,
  city: "Dayton", state: "Ohio", country: "US" };

type Seed = { uid?: string | null; email?: string; place?: Record<string, unknown>; extra?: Record<string, unknown>; clip?: boolean;
  sentence?: string; approvedAtIso?: string };
/** A site's job; listed (v4, listing record, sentence, company clip) unless the seed takes something away. */
function seedJob(id: string, seed: Seed = {}) {
  const capture = `walkthrough-${id}`;
  const listing = sharedJobListing(seed.sentence ?? "Stack cartons onto the pallet", seed.approvedAtIso ?? "2026-11-20T10:00:00.000Z");
  state.docs.set(`inboundRequests/${id}`, { requestId: id, contact: { email: seed.email ?? SITE_EMAIL, company: SITE_NAME },
    ...(seed.uid ? { account_owner_uid: seed.uid } : {}),
    request: { buyerType: "site_operator", capture_mode: "self_capture", capture_region: "us", consent_attestation: sharedRecordingGrant(),
      siteName: SITE_NAME, siteLocation: STREET, siteLocationMetadata: seed.place ?? PLACE_A },
    public_task_listing: listing, capture_privacy_screen: passedPrivacyScreen(id), ...(seed.extra ?? {}) });
  state.docs.set(`siteTaskBriefs/${id}`, { requestId: id, summary: seed.sentence ?? "Stack cartons onto the pallet", confirmedAtIso: null });
  state.docs.set(`captureUploadSessions/${capture}`, seed.clip === false ? {} : { company_clip: sharedCompanyClip(capture) });
}
const job = (id: string): any => state.docs.get(`inboundRequests/${id}`);
const outboxRows = () => [...state.docs.entries()].filter(([key]) => key.startsWith("captureOutbox/") && key.split("/").length === 2)
  .map(([key, value]) => ({ key, ...(value as Record<string, any>) }));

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
  const { default: yourJobs } = await import("../routes/your-jobs");
  const app = express();
  app.use(express.json({ limit: "2mb" }));
  app.use("/api/site-task-brief", brief);
  app.use("/api/your-jobs", yourJobs);
  server = createServer(app);
  await new Promise<void>(resolve => server!.listen(0, "127.0.0.1", resolve));
  base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
}, 300_000);
afterAll(async () => {
  if (server) await new Promise<void>((resolve, reject) => server!.close(error => error ? reject(error) : resolve()));
  vi.unstubAllEnvs(); vi.unstubAllGlobals();
});
beforeEach(async () => {
  vi.useRealTimers();
  // The three-an-hour limit on one address (`siteLinkEmailLimit.ts`) is held in the process: each case starts with none sent.
  (await import("../utils/siteLinkEmailLimit")).resetSiteLinkEmailLimitForTests();
  modelPassFindsNothing();
  state.docs.clear();
  sharedUploadBucket.clear();
  seams.sendEmail.mockClear();
  state.docs.set(`robotTeamAccess/${NORTH_ID}`, company("contact@north.example.com"));
  state.docs.set(`robotTeamAccess/${SOUTH_ID}`, company("contact@south.example.com"));
});

async function pageOf(id: string, companyId = NORTH_ID) {
  const { loadCompanyJobPage } = await import("../utils/companyJobPage");
  return loadCompanyJobPage(id, { companyId });
}
async function listFor(companyId = NORTH_ID) {
  const { listTaskBrowseCards } = await import("../utils/taskBrowse");
  return listTaskBrowseCards({ siteGroups: { companyId } });
}
const sha256 = (value: Buffer) => createHash("sha256").update(value).digest("hex");
const PRIVATE = [SITE_NAME, STREET, "Dock Street", SITE_EMAIL, "harborfresh", "place-dock-street", "43215", "39.96", "uid-site-1", "Columbus"];

describe("A. More from this site, for companies", () => {
  it("counts and shows only jobs the company could open itself; held, withdrawn, draft and internal test jobs never", async () => {
    const uid = "uid-site-1";
    seedJob("job-1", { uid });
    seedJob("job-2", { uid, approvedAtIso: "2026-11-21T10:00:00.000Z" });
    seedJob("job-3", { uid, place: PLACE_B, approvedAtIso: "2026-11-22T10:00:00.000Z" });
    seedJob("job-held", { uid, extra: { operator_listing_hold: { held: true, atIso: "2026-11-23T00:00:00.000Z" } } });
    seedJob("job-withdrawn", { uid, extra: { capture_withdrawal: { requested_at_iso: "2026-11-23T00:00:00.000Z" } } });
    seedJob("job-draft", { uid, clip: false });
    seedJob("job-test", { uid, extra: { internal_test: { label: "fixture", footage_id: "f1", created_by: "pipeline",
      created_at_iso: "2026-11-23T00:00:00.000Z" } } });
    const page = await pageOf("job-1");
    expect(page?.moreFromSite).toMatchObject({ others: 2, here: 1, elsewhere: 1 });
    expect(page!.moreFromSite!.jobs.map(card => card.id)).toEqual(["job-3", "job-2"]);
    expect(page!.moreFromSite!.siteRef).toMatch(/^s-[a-f0-9]{32}$/);
    // A job that is not listed has no page, and an internal test job is never linked to anything.
    expect(await pageOf("job-held")).toBeNull();
    const { loadListedSiteGroup } = await import("../utils/sitePoster");
    expect((await loadListedSiteGroup("job-test", job("job-test"))).jobs).toEqual([]);
    // Find jobs: the three listed jobs share one reference, the same one the page gives; nothing else is grouped.
    const cards = await listFor();
    expect(cards.map(card => card.id).sort()).toEqual(["job-1", "job-2", "job-3"]);
    for (const card of cards) expect(card).toMatchObject({ siteRef: page!.moreFromSite!.siteRef, siteJobs: 3 });
  });

  it("checks the site's other jobs together, not one after another", async () => {
    for (let at = 0; at < 12; at += 1) seedJob(`many-${at}`, { uid: "uid-many" });
    const { sharedFakeFirestore } = await import("./helpers/fake-firestore");
    const original = sharedFakeFirestore.collection.bind(sharedFakeFirestore);
    let running = 0, most = 0;
    const spy = vi.spyOn(sharedFakeFirestore, "collection").mockImplementation(((name: string) => {
      const collection = original(name) as any;
      if (name !== "siteTaskBriefs") return collection;
      return { ...collection, doc: (id: string) => {
        const ref = collection.doc(id);
        return { ...ref, get: async () => {
          most = Math.max(most, running += 1);
          await new Promise(resolve => setTimeout(resolve, 5));
          running -= 1;
          return ref.get();
        } };
      } };
    }) as never);
    try {
      const { loadListedSiteGroup } = await import("../utils/sitePoster");
      const group = await loadListedSiteGroup("many-0", job("many-0"));
      expect(group.jobs.map(entry => entry.id)).toEqual(Array.from({ length: 11 }, (_, at) => `many-${at + 1}`));
      expect(group.capped).toBe(false);
      expect(most).toBeGreaterThan(1);
      expect(most).toBeLessThanOrEqual(10);
      const few = await loadListedSiteGroup("many-0", job("many-0"), 4);
      expect(few.jobs.length).toBe(4);
    } finally { spy.mockRestore(); }
  });

  it("never links two posters with the same place, nor by an email nobody proved", async () => {
    seedJob("a-1", { uid: "uid-a" });
    seedJob("b-1", { uid: "uid-b" });
    // The same address on two jobs, typed at the start form: remembered, never proven, so never linked.
    const { posterEmailKey } = await import("../utils/sitePoster");
    seedJob("c-1", { email: OTHER_EMAIL, extra: { poster_email_key: posterEmailKey(OTHER_EMAIL) } });
    seedJob("c-2", { email: OTHER_EMAIL, extra: { poster_email_key: posterEmailKey(OTHER_EMAIL) } });
    for (const id of ["a-1", "b-1", "c-1", "c-2"]) expect((await pageOf(id))?.moreFromSite).toBeUndefined();
    for (const card of await listFor()) expect(card.siteRef).toBeUndefined();
  });

  it("links by email once the poster opened an emailed link to each job, and gives here and elsewhere by the stored place", async () => {
    seedJob("e-1", { email: OTHER_EMAIL });
    seedJob("e-2", { email: OTHER_EMAIL, place: { ...PLACE_A, placeId: null } });
    seedJob("e-3", { email: OTHER_EMAIL, place: PLACE_B });
    const { captureUploadUrlFor } = await import("../utils/captureUploadToken");
    const status = async (id: string, via?: "email") => {
      const token = captureUploadUrlFor(id, "owner", via ? { via } : {}).split("/capture-upload/")[1];
      expect((await fetch(`${base}/api/site-task-brief/${token}/status`)).status).toBe(200);
    };
    // The link handed to the browser at the start proves nothing, and its status read writes nothing.
    for (const id of ["e-1", "e-2", "e-3"]) await status(id);
    expect(job("e-1").poster_email_proof).toBeUndefined();
    expect(job("e-1").poster_email_key).toBeUndefined();
    expect((await pageOf("e-1"))?.moreFromSite).toBeUndefined();
    // Opened from links that went only to that address.
    for (const id of ["e-1", "e-2", "e-3"]) {
      await status(id, "email");
      await vi.waitFor(() => expect(job(id).poster_email_proof?.key).toBe(job(id).poster_email_key));
    }
    // e-2 has no place id but the same coordinates: here. e-3 is elsewhere.
    expect((await pageOf("e-1"))?.moreFromSite).toMatchObject({ others: 2, here: 1, elsewhere: 1 });
    // The stored key is a keyed hash, not the address's plain hash.
    expect(job("e-1").poster_email_key).not.toContain(sha(OTHER_EMAIL));
  });

  it("puts no name, address, email or reversible poster reference in any payload; the reference differs by company", async () => {
    const uid = "uid-site-1";
    for (const [index, id] of ["p-1", "p-2", "p-3"].entries()) seedJob(id, { uid, approvedAtIso: `2026-11-2${index}T10:00:00.000Z` });
    const north = await pageOf("p-1", NORTH_ID), south = await pageOf("p-1", SOUTH_ID);
    expect(north?.moreFromSite?.others).toBe(2);
    expect(north!.moreFromSite!.siteRef).not.toBe(south!.moreFromSite!.siteRef);
    const { posterEmailKey } = await import("../utils/sitePoster");
    const payloads = JSON.stringify([north!.moreFromSite, south!.moreFromSite, await listFor(NORTH_ID)]);
    for (const value of [...PRIVATE, sha(SITE_EMAIL), posterEmailKey(SITE_EMAIL)!, posterEmailKey(SITE_EMAIL)!.slice(3)])
      expect(payloads).not.toContain(value);
  });

  it("tells the site once, on its own page, only while another of its jobs is listed", async () => {
    const uid = "uid-site-1";
    seedJob("s-1", { uid });
    seedJob("s-2", { uid, extra: { operator_listing_hold: { held: true, atIso: "2026-11-23T00:00:00.000Z" } } });
    const { captureUploadUrlFor } = await import("../utils/captureUploadToken");
    const sharing = async () => {
      const token = captureUploadUrlFor("s-1", "owner").split("/capture-upload/")[1];
      const body = await (await fetch(`${base}/api/site-task-brief/${token}/status`)).json();
      return body.companyStatus?.sharing;
    };
    expect((await sharing())?.otherListedJobs).toBeUndefined();
    seedJob("s-3", { uid });
    expect(await sharing()).toMatchObject({ state: "visible", otherListedJobs: true });
  });
});

describe("B. Your jobs, for a site without an account", () => {
  const press = async (token: string) => fetch(`${base}/api/site-task-brief/${token}/your-jobs`, { method: "POST",
    headers: { "Content-Type": "application/json" }, body: "{}" });
  const ownerToken = async (id: string, scope: "owner" | "film" = "owner") =>
    (await import("../utils/captureUploadToken")).captureUploadUrlFor(id, scope).split("/capture-upload/")[1];
  /** The emails sent (the outbox clears a row's address and words once it is sent). */
  const sent = () => seams.sendEmail.mock.calls.map(([message]) => message);
  const listLink = async () => {
    await vi.waitFor(() => expect(outboxRows().filter(row => row.kind === "your_jobs").every(row => row.status === "sent")).toBe(true));
    const match = /\/your-jobs\/(yj1\.[A-Za-z0-9_-]+)/.exec(String(sent().at(-1)?.text ?? ""));
    return match?.[1] ?? "";
  };

  it("emails only the job's own address, answers the same every time, and the email carries no job detail", async () => {
    seedJob("j-1", { sentence: "Stack 12 kg cartons from line 3 onto the pallet" });
    const answers = await Promise.all([press(await ownerToken("j-1")), press(await ownerToken("j-1", "film")), press("forged.token")]);
    const bodies = await Promise.all(answers.map(response => response.json()));
    expect(answers.map(response => response.status)).toEqual([202, 202, 202]);
    expect(new Set(bodies.map(body => JSON.stringify(body))).size).toBe(1);
    expect(bodies[0]).toEqual({ ok: true, message: "We emailed you a link to all your jobs." });
    expect(outboxRows().filter(row => row.kind === "your_jobs")).toHaveLength(1);
    await listLink();
    expect(sent()).toHaveLength(1);
    expect(sent()[0]).toMatchObject({ to: SITE_EMAIL, subject: "Your jobs on Fullshift" });
    const text = String(sent()[0].text);
    expect(text).toContain("Here is the link to all your jobs on Fullshift. It opens them without a password for 30 days, so please don't forward it.");
    // Finding J-27 (owner, 2026-11-29): the email's button says it opens all the site's jobs, not "your job page".
    const html = String(sent()[0].html);
    expect(html).toContain("Open all your jobs");
    expect(html).not.toContain("Open your job page");
    const link = /https:\/\/[^\s]+\/your-jobs\/yj1\.[A-Za-z0-9_-]+/.exec(text)?.[0] ?? "";
    expect(link).not.toBe("");
    for (const detail of ["cartons", "line 3", "j-1", SITE_NAME, STREET, "Ohio", "Columbus"]) expect(text).not.toContain(detail);
    // The link is sealed: nothing in it reads as the poster or the job.
    const { posterEmailKey } = await import("../utils/sitePoster");
    expect(link).not.toContain(posterEmailKey(SITE_EMAIL)!.slice(3, 20));
    expect(Buffer.from(link.split("yj1.")[1], "base64url").toString("latin1")).not.toMatch(/poster|e1-|j-1/);
  });

  it("sends at most three an hour for one job (one each twenty minutes)", async () => {
    seedJob("j-1");
    const token = await ownerToken("j-1");
    vi.useFakeTimers({ toFake: ["Date"] });
    for (const minute of ["05", "06", "19", "25", "45", "59"]) {
      vi.setSystemTime(new Date(`2026-11-28T10:${minute}:00.000Z`));
      expect((await press(token)).status).toBe(202);
    }
    vi.useRealTimers();
    expect(outboxRows().filter(row => row.kind === "your_jobs")).toHaveLength(3);
  });

  it("lists every job of that poster that is not withdrawn, and nothing of another poster", async () => {
    seedJob("mine-1", { sentence: "Stack cartons onto the pallet" });
    seedJob("mine-2", { sentence: "Load parts into the lathe", place: PLACE_B, clip: false });
    seedJob("mine-gone", { extra: { capture_withdrawal: { requested_at_iso: "2026-11-23T00:00:00.000Z" } } });
    seedJob("theirs-1", { email: OTHER_EMAIL, sentence: "Sweep the packing floor" });
    // Every job carries its key once it is opened or pressed from; here, as the start form now writes it.
    const { posterEmailKey } = await import("../utils/sitePoster");
    for (const id of ["mine-1", "mine-2", "mine-gone"]) job(id).poster_email_key = posterEmailKey(SITE_EMAIL);
    job("theirs-1").poster_email_key = posterEmailKey(OTHER_EMAIL);
    await press(await ownerToken("mine-1"));
    const body = await (await fetch(`${base}/api/your-jobs/${await listLink()}`)).json();
    expect(body.jobs.map((row: { id: string }) => row.id).sort()).toEqual(["mine-1", "mine-2"]);
    const text = JSON.stringify(body);
    for (const value of ["Sweep the packing floor", "theirs-1", "mine-gone", SITE_EMAIL, OTHER_EMAIL, STREET, "43215", SITE_NAME, "North Robotics"])
      expect(text).not.toContain(value);
    expect(body.jobs.find((row: { id: string }) => row.id === "mine-1")).toMatchObject({ sentence: "Stack cartons onto the pallet",
      place: "Columbus, Ohio", status: { kind: "posted" } });
    expect(body.jobs.find((row: { id: string }) => row.id === "mine-2")).toMatchObject({ place: "Dayton, Ohio", status: { kind: "not_posted" } });
    // A video is optional (owner, 2026-11-29): no job of the list "needs a video".
    expect(text).not.toContain("needs_video");
    // The other poster's own list holds only its job.
    await press(await ownerToken("theirs-1"));
    const theirs = await (await fetch(`${base}/api/your-jobs/${await listLink()}`)).json();
    expect(theirs.jobs.map((row: { id: string }) => row.id)).toEqual(["theirs-1"]);
  });

  it("lets the browser keep a job's own picture for ten minutes, at an address that names its version", async () => {
    seedJob("pic-1");
    const { posterEmailKey } = await import("../utils/sitePoster");
    job("pic-1").poster_email_key = posterEmailKey(SITE_EMAIL);
    const bytes = Buffer.from("a picture"), digest = sha256(bytes);
    job("pic-1").public_task_listing = { ...job("pic-1").public_task_listing, thumbnailDigest: digest };
    state.docs.set("taskThumbnails/pic-1", { consentVersion: "job-thumbnail-v1", digest, pngBase64: bytes.toString("base64") });
    await press(await ownerToken("pic-1"));
    const { jobs } = await (await fetch(`${base}/api/your-jobs/${await listLink()}`)).json();
    const address = jobs.find((row: { id: string }) => row.id === "pic-1").thumbnailUrl as string;
    expect(address.endsWith(`?v=${digest.slice(0, 12)}`)).toBe(true);
    const picture = await fetch(`${base}${address}`);
    expect(picture.status).toBe(200);
    expect(picture.headers.get("cache-control")).toBe("private, max-age=600");
  });

  it("refuses an expired, tampered or revoked link, and one job's own link never opens the list", async () => {
    seedJob("j-1");
    const { createPosterJobsToken, openPosterJobsToken, POSTER_JOBS_TOKEN_TTL_SECONDS } = await import("../utils/posterJobsToken");
    const { posterEmailKey } = await import("../utils/sitePoster");
    const key = posterEmailKey(SITE_EMAIL)!;
    job("j-1").poster_email_key = key;
    const now = Math.floor(Date.now() / 1000);
    const expired = createPosterJobsToken(key, now - POSTER_JOBS_TOKEN_TTL_SECONDS - 5);
    expect(openPosterJobsToken(expired)).toBeNull();
    const good = createPosterJobsToken(key);
    const tampered = `${good.slice(0, -3)}${good.endsWith("AAA") ? "BBB" : "AAA"}`;
    for (const token of [expired, tampered, await ownerToken("j-1"), "yj1.", "nonsense"])
      expect((await fetch(`${base}/api/your-jobs/${encodeURIComponent(token)}`)).status).toBe(404);
    expect((await fetch(`${base}/api/your-jobs/${good}`)).status).toBe(200);
    // Revoked: every link of that address issued until the moment Fullshift set.
    state.docs.set(`sitePosterLists/${key}`, { revokedBeforeIso: new Date(Date.now() + 1000).toISOString() });
    expect((await fetch(`${base}/api/your-jobs/${good}`)).status).toBe(404);
  });

  // Found in review: a limit taken before the filter and the sort let older or withdrawn records crowd out the newest.
  it("reads every record of the poster, a page at a time, so withdrawn and older ones never hide a job", async () => {
    const { posterEmailKey } = await import("../utils/sitePoster");
    const { setPosterJobsPageSizeForTests } = await import("../utils/posterJobsList");
    setPosterJobsPageSizeForTests(2);
    try {
      // Five records in id order: the first three withdrawn, then two live ones, the last the newest.
      for (const [id, approvedAtIso] of [["a-1", "2026-11-01T10:00:00.000Z"], ["a-2", "2026-11-02T10:00:00.000Z"],
        ["a-3", "2026-11-03T10:00:00.000Z"], ["z-1", "2026-11-20T10:00:00.000Z"], ["z-2", "2026-11-25T10:00:00.000Z"]] as const) {
        seedJob(id, { approvedAtIso });
        job(id).poster_email_key = posterEmailKey(SITE_EMAIL);
        if (id.startsWith("a-")) job(id).capture_withdrawal = { requested_at_iso: "2026-11-10T00:00:00.000Z" };
      }
      await press(await ownerToken("z-1"));
      const listed = await (await fetch(`${base}/api/your-jobs/${await listLink()}`)).json();
      expect(listed.jobs.map((row: { id: string }) => row.id).sort()).toEqual(["z-1", "z-2"]);
    } finally { setPosterJobsPageSizeForTests(200); }
  });

  it("Open gives that one job's own page, marked as reached through the email, and nothing else", async () => {
    seedJob("mine-1");
    seedJob("theirs-1", { email: OTHER_EMAIL });
    const { posterEmailKey } = await import("../utils/sitePoster");
    job("mine-1").poster_email_key = posterEmailKey(SITE_EMAIL);
    job("theirs-1").poster_email_key = posterEmailKey(OTHER_EMAIL);
    await press(await ownerToken("mine-1"));
    const link = await listLink();
    const open = (jobId: string) => fetch(`${base}/api/your-jobs/${link}/open`, { method: "POST",
      headers: { "Content-Type": "application/json" }, body: JSON.stringify({ jobId }) });
    const opened = await (await open("mine-1")).json();
    const { verifyCaptureUploadToken } = await import("../utils/captureUploadToken");
    expect(verifyCaptureUploadToken(String(opened.url).split("/capture-upload/")[1])).toMatchObject({ requestId: "mine-1", scope: "owner", via: "email" });
    expect((await open("theirs-1")).status).toBe(404);
    expect((await open("no-such-job")).status).toBe(404);
    job("mine-1").capture_withdrawal = { requested_at_iso: "2026-11-28T00:00:00.000Z" };
    expect((await open("mine-1")).status).toBe(404);
    const after = await (await fetch(`${base}/api/your-jobs/${link}`)).json();
    expect(after.jobs).toEqual([]);
  });
});
