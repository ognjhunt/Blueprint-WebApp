// @vitest-environment node
/**
 * "Email me a link", the one email box on the sign-in page (owner-approved 2026-11-30; friction audit S2-4, X2-5), OFFLINE:
 * the real route and the real work against the fake Firestore; no email is delivered.
 *
 * A site that lost its job link used to type its email into a box that only ever sent a deployment company's sign-in
 * link, and got nothing; its own box sat a screen further down. Now one box serves any address: an approved company's
 * address gets the company sign-in link it got before, an address with jobs gets the "Your jobs" email it got before from
 * "Email me links to my jobs", an address that is both gets both, and any other address gets nothing. The answer is the
 * same for every address and goes before any of that work, so neither its words, its status nor its time says what an
 * address holds. Each email keeps its own limits: the company link's one per address each five minutes and the client's
 * five asks a minute; the "Your jobs" email's three an hour per address and a network's five asks an hour.
 */
import express from "express";
import { createServer, type Server } from "node:http";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sharedFakeFirestore, sharedFakeFirestoreState as state } from "./helpers/fake-firestore";

vi.mock("../../client/src/lib/firebaseAdmin", async () => {
  const { sharedFakeFirestore: store, FAKE_FIELD_DELETE } = await import("./helpers/fake-firestore");
  return { default: { firestore: { FieldValue: { serverTimestamp: () => "SERVER_TIMESTAMP", delete: () => FAKE_FIELD_DELETE } } },
    dbAdmin: store, authAdmin: null, storageAdmin: null };
});
const logged = vi.hoisted(() => ({ lines: [] as unknown[] }));
vi.mock("../logger", () => {
  const keep = (...args: unknown[]) => { logged.lines.push(args); };
  return { logger: { info: vi.fn(keep), warn: vi.fn(keep), error: vi.fn(keep), debug: vi.fn(keep) } };
});
vi.mock("../utils/email", () => ({ sendEmail: vi.fn(async () => { throw new Error("No email is sent from this test"); }) }));

const { default: router } = await import("../routes/robot-team-access");
const { csrfProtection } = await import("../middleware/csrf");
const { accessRecordId } = await import("../utils/robotTeamEarlyAccess");
const { verifyAccountSignInToken } = await import("../utils/request-review-auth");
const { SIGN_IN_LINK_EMAIL_SUBJECT } = await import("../utils/companySignInLink");
const { posterEmailKey } = await import("../utils/sitePoster");
const { openPosterJobsToken, YOUR_JOBS_EMAIL_LINE, YOUR_JOBS_EMAIL_SUBJECT } = await import("../utils/posterJobsToken");
const { resetSiteLinkEmailLimitForTests, SITE_LINK_EMAILS_PER_HOUR, takeSiteLinkEmail } = await import("../utils/siteLinkEmailLimit");
const { __resetDurableDailyCapsForTests } = await import("../utils/durableDailyCaps");
const { emailYourJobsSoon, YOUR_JOBS_ASKS_PER_NETWORK_PER_HOUR } = await import("../utils/yourJobsByEmail");
const { settleEmailMeALinkForTests } = await import("../utils/emailMeALink");
const { EMAIL_ME_A_LINK_ANSWER } = await import("../../client/src/lib/emailMeALink");

// Each test has its own addresses and jobs: a "Your jobs" email starts a delivery pass (`deliverOutbox`, not awaited) that
// can outlive its test, so no later test reuses an outbox key an earlier one wrote.
let COMPANY = "", SITE = "", BOTH = "", NEITHER = "", PENDING = "", DECLINED = "", ONLY_WITHDRAWN = "";
let testNo = 0;

function company(email: string, status = "approved") {
  state.docs.set(`robotTeamAccess/${accessRecordId(email)}`, { name: "Team Person", email, company: "Made-up Robotics",
    website: null, status, appliedAtIso: "2026-11-01T00:00:00.000Z", updatedAtIso: "2026-11-02T00:00:00.000Z",
    decidedAtIso: status === "applied" ? null : "2026-11-02T00:00:00.000Z", decidedBy: status === "applied" ? null : "ops@example.com",
    decisionNote: null });
}
function job(id: string, email: string, extra: Record<string, unknown> = {}) {
  state.docs.set(`inboundRequests/${id}`, { requestId: id, contact: { email }, request: { buyerType: "site_operator", capture_region: "us" },
    poster_email_key: posterEmailKey(email), createdAt: "2026-11-29T10:00:00.000Z", ...extra });
}
type Row = { key: string; kind: string; to: string; subject: string; body: string; requestId: string };
/** The outbox rows the work wrote: not a delivery pass's receipts, nor what a pass of an earlier test left behind. */
const rows = (): Row[] => [...state.docs.entries()].filter(([key]) => /^captureOutbox\/[^/]+$/.test(key))
  .map(([key, value]) => ({ key: key.slice("captureOutbox/".length), ...(value as Omit<Row, "key">) }))
  .filter(row => typeof row.kind === "string");
const sentTo = (address: string) => rows().filter(row => row.to === address).map(row => row.kind).sort();

let server: Server;
let base = "";
let network = 0;
/** One ask, as the page sends it, from its own network unless one is named. */
async function ask(body: unknown, from = `10.5.${Math.floor(++network / 200)}.${network % 200 + 1}`, headers: Record<string, string> = { cookie: "csrf_token=one-box",
  "x-csrf-token": "one-box" }) {
  const response = await fetch(`${base}/api/robot-team-access/email-link`, { method: "POST",
    headers: { "content-type": "application/json", "x-forwarded-for": from, ...headers }, body: JSON.stringify(body) });
  return { status: response.status, raw: await response.text(), cache: response.headers.get("cache-control") };
}

beforeEach(async () => {
  state.docs.clear();
  logged.lines = [];
  resetSiteLinkEmailLimitForTests();
  __resetDurableDailyCapsForTests();
  vi.stubEnv("BLUEPRINT_REQUEST_REVIEW_TOKEN_SECRET", "test-one-box-secret");
  const n = ++testNo;
  COMPANY = `ops-${n}@north-robotics.example.test`; SITE = `site.owner.${n}@example.test`; BOTH = `both-${n}@south-robotics.example.test`;
  NEITHER = `nobody.here.${n}@example.test`; PENDING = `pending-${n}@west-robotics.example.test`; ONLY_WITHDRAWN = `withdrew.${n}@example.test`;
  DECLINED = `declined-${n}@east-robotics.example.test`;
  company(COMPANY);
  company(BOTH);
  company(PENDING, "applied");
  company(DECLINED, "declined");
  job(`job-older-${n}`, SITE, { createdAt: "2026-11-28T10:00:00.000Z" });
  job(`job-newer-${n}`, SITE);
  job(`job-both-${n}`, BOTH);
  job(`job-withdrawn-${n}`, ONLY_WITHDRAWN, { capture_withdrawal: { withdrawn_at_iso: "2026-11-29T11:00:00.000Z" } });
  const app = express();
  app.set("trust proxy", true);
  app.use(express.json());
  app.use(csrfProtection);
  app.use("/api/robot-team-access", router);
  server = createServer(app);
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", () => resolve()));
  const address = server.address();
  base = `http://127.0.0.1:${typeof address === "object" && address ? address.port : 0}`;
});
afterEach(async () => {
  await settleEmailMeALinkForTests();
  vi.unstubAllEnvs();
  await new Promise<void>((resolve, reject) => server.close(error => (error ? reject(error) : resolve())));
});

describe("Email me a link: one box for any address", () => {
  it("answers every address the same, before any of the work, and sends each address what it holds", async () => {
    // Every Firestore transaction (the company link's, the network's count) waits until every answer is in: an answer that
    // waited on the work for an address would never come.
    let release!: () => void;
    const gate = new Promise<void>(resolve => { release = resolve; });
    const transaction = sharedFakeFirestore.runTransaction;
    const held = vi.spyOn(sharedFakeFirestore, "runTransaction").mockImplementation(async (...args: Parameters<typeof transaction>) => {
      await gate; return transaction(...args);
    });
    const answers = await Promise.all([COMPANY, ` ${SITE.toUpperCase()} `, BOTH, NEITHER, PENDING, DECLINED, ONLY_WITHDRAWN]
      .map(email => ask({ email })));
    expect(rows()).toEqual([]);
    release();
    await settleEmailMeALinkForTests();
    held.mockRestore();
    for (const answer of answers) expect(answer).toEqual(answers[0]);
    expect(answers[0].status).toBe(202);
    expect(JSON.parse(answers[0].raw)).toEqual({ ok: true, message: EMAIL_ME_A_LINK_ANSWER });
    expect(EMAIL_ME_A_LINK_ANSWER).toBe("If that address has a Fullshift account, an access request or jobs, we've emailed it a link. Check your inbox.");
    expect(answers[0].cache).toBe("no-store");

    expect(sentTo(COMPANY)).toEqual(["robot_team_sign_in_link"]);
    expect(sentTo(SITE)).toEqual(["your_jobs"]);
    expect(sentTo(BOTH)).toEqual(["robot_team_sign_in_link", "your_jobs"]);
    // A waiting or declined application's address gets its private link to follow it (owner, 2026-12-02).
    expect(sentTo(PENDING)).toEqual(["robot_team_application_status"]);
    expect(sentTo(DECLINED)).toEqual(["robot_team_application_status"]);
    for (const nothing of [NEITHER, ONLY_WITHDRAWN]) expect(sentTo(nothing)).toEqual([]);
    expect(rows()).toHaveLength(6);
    const status = rows().find(row => row.to === PENDING)!;
    expect(status.body).toContain("Here is the link to your request for access to jobs on Fullshift.");
    expect(status.body).toMatch(/\/partners\/application\/[\w-]+\.[\w-]+/);

    // Each email as it was: the company's one-use sign-in link, and the sealed list of the address's own jobs.
    const signIn = rows().find(row => row.to === COMPANY)!;
    expect(signIn.subject).toBe(SIGN_IN_LINK_EMAIL_SUBJECT);
    expect(signIn.body).toContain("Use this link to sign in to Fullshift:");
    expect(signIn.body).toContain("It works once and expires in 15 minutes.");
    const link = decodeURIComponent(/\/sign-in\?link=(\S+)/.exec(signIn.body)![1]);
    expect(verifyAccountSignInToken(link)).toMatchObject({ email: COMPANY, sourceId: accessRecordId(COMPANY) });
    const list = rows().find(row => row.to === SITE)!;
    expect(list).toMatchObject({ subject: YOUR_JOBS_EMAIL_SUBJECT, requestId: `job-newer-${testNo}` });
    expect(list.body).toContain(YOUR_JOBS_EMAIL_LINE);
    const token = /\/your-jobs\/(yj1\.[A-Za-z0-9_-]+)/.exec(list.body)?.[1] ?? "";
    expect(openPosterJobsToken(token)).toMatchObject({ posterKey: posterEmailKey(SITE) });
    // Nothing logs an address, or what it holds.
    expect(JSON.stringify(logged.lines)).not.toMatch(/example\.test/);
  });

  it("asked on the way to a job (the page's next), the company's link opens that job", async () => {
    expect((await ask({ email: COMPANY, next: "/jobs/req-e7" })).status).toBe(202);
    await settleEmailMeALinkForTests();
    const [row] = rows().filter(item => item.kind === "robot_team_sign_in_link");
    const link = decodeURIComponent(/\/sign-in\?link=(\S+)/.exec(row.body)![1]);
    expect(verifyAccountSignInToken(link)).toMatchObject({ email: COMPANY, job: "req-e7" });
  });

  it("keeps the company link's limits: one per address each five minutes, and five asks a minute from one client", async () => {
    await ask({ email: COMPANY });
    await ask({ email: COMPANY });
    await settleEmailMeALinkForTests();
    expect(sentTo(COMPANY)).toEqual(["robot_team_sign_in_link"]);
    // The client's limit is the one the company link had (`applyLimiter`), and says nothing of the address.
    const office = "10.5.200.1";
    const statuses: number[] = [];
    for (let n = 0; n < 5; n += 1) statuses.push((await ask({ email: `asker${n}@example.test` }, office)).status);
    expect(statuses).toEqual([202, 202, 202, 202, 202]);
    const company429 = await ask({ email: COMPANY }, office);
    const stranger429 = await ask({ email: NEITHER }, office);
    expect(company429.status).toBe(429);
    expect(JSON.parse(company429.raw).error).toBe(JSON.parse(stranger429.raw).error);
  });

  it("keeps the Your jobs email's three an hour for one address", async () => {
    for (let n = 0; n < SITE_LINK_EMAILS_PER_HOUR; n += 1) expect(await takeSiteLinkEmail(SITE)).not.toBeNull();
    expect((await ask({ email: SITE })).status).toBe(202);
    await settleEmailMeALinkForTests();
    expect(sentTo(SITE)).toEqual([]);
  });

  it("keeps a network's five asks an hour for the Your jobs email, whatever address each carries", async () => {
    const office = "10.5.201.1";
    for (let n = 0; n < YOUR_JOBS_ASKS_PER_NETWORK_PER_HOUR; n += 1) emailYourJobsSoon({ email: `asker${n}@example.test`, network: office });
    await settleEmailMeALinkForTests();
    expect((await ask({ email: SITE }, office)).status).toBe(202);
    await settleEmailMeALinkForTests();
    expect(sentTo(SITE)).toEqual([]);
    expect((await ask({ email: SITE }, "10.5.201.2")).status).toBe(202);
    await settleEmailMeALinkForTests();
    expect(sentTo(SITE)).toEqual(["your_jobs"]);
  });

  // Review of #1484: a limit taken before leaving out withdrawn jobs let 20 of them hide the site's live one.
  it("finds a live job behind more than a page of withdrawn ones", async () => {
    const MANY = `many.withdrawn.${testNo}@example.test`;
    for (let n = 0; n < 25; n++) job(`a-withdrawn-${testNo}-${String(n).padStart(2, "0")}`, MANY,
      { capture_withdrawal: { withdrawn_at_iso: "2026-11-29T11:00:00.000Z" } });
    job(`z-live-${testNo}`, MANY);
    await ask({ email: MANY });
    await settleEmailMeALinkForTests();
    expect(rows()).toEqual([expect.objectContaining({ to: MANY, requestId: `z-live-${testNo}`, kind: "your_jobs" })]);
  });

  it("refuses what is not an address in the same words whatever it is, and sends nothing", async () => {
    const answers = await Promise.all([ask({ email: "not an address" }), ask({ email: 42 }), ask({}), ask({ email: COMPANY, extra: 1 })]);
    for (const answer of answers) expect({ status: answer.status, raw: answer.raw }).toEqual({ status: 400, raw: answers[0].raw });
    await settleEmailMeALinkForTests();
    expect(rows()).toEqual([]);
  });

  it("asks for the page's own CSRF token", async () => {
    expect((await ask({ email: BOTH }, undefined, {})).status).toBe(403);
    await settleEmailMeALinkForTests();
    expect(rows()).toEqual([]);
  });

  it("no longer takes asks at the old Your jobs address: the one box is the only way in", async () => {
    const { default: yourJobsRouter } = await import("../routes/your-jobs");
    const app = express();
    app.use(express.json());
    app.use("/api/your-jobs", yourJobsRouter);
    const old = createServer(app);
    await new Promise<void>(resolve => old.listen(0, "127.0.0.1", () => resolve()));
    const port = (old.address() as { port: number }).port;
    const response = await fetch(`http://127.0.0.1:${port}/api/your-jobs/by-email`, { method: "POST",
      headers: { "content-type": "application/json", cookie: "csrf_token=t", "x-csrf-token": "t" }, body: JSON.stringify({ email: SITE }) });
    await new Promise<void>(resolve => old.close(() => resolve()));
    expect(response.status).not.toBe(202);
    await settleEmailMeALinkForTests();
    expect(rows()).toEqual([]);
  });
});

it("sends a private fleet link on explicit request even without a job", async () => {
  const answer = await ask({ email: NEITHER, fleet: true });
  expect(answer.status).toBe(202);
  await settleEmailMeALinkForTests();
  const row = rows().find(r => r.to === NEITHER);
  expect(row?.subject).toMatch(/fleet/);
  const token = row?.body.match(/your-jobs\/([^?]+)\?fleet=1/)?.[1] ?? "";
  expect(openPosterJobsToken(token)?.posterKey).toBe(posterEmailKey(NEITHER));
  const { renderBrandedEmailHtml } = await import("../utils/emailLayout");
  const html = renderBrandedEmailHtml({ subject: row!.subject, text: row!.body });
  expect(html).toContain("Open your fleet");
  expect(html).not.toContain("Open your job page");
});
