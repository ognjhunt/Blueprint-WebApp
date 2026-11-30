// @vitest-environment node
/**
 * "Email me links to my jobs" on the sign-in page (stress test S-3, owner-approved 2026-11-30), OFFLINE: the real route
 * against the fake Firestore; no email is delivered. The site types its email; Blueprint sends that address the existing
 * "Your jobs" email when it has jobs. The answer is the same whatever the address holds, it comes before the work, and the
 * work is bounded by the address's hourly limit and by a network's asks an hour.
 */
import express from "express";
import { createServer, type Server } from "node:http";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sharedFakeFirestoreState as state } from "./helpers/fake-firestore";

vi.mock("../../client/src/lib/firebaseAdmin", async () => {
  const { sharedFakeFirestore, FAKE_FIELD_DELETE } = await import("./helpers/fake-firestore");
  return { default: { firestore: { FieldValue: { serverTimestamp: () => "SERVER_TIMESTAMP", delete: () => FAKE_FIELD_DELETE } } },
    dbAdmin: sharedFakeFirestore, authAdmin: null, storageAdmin: null };
});
const logged = vi.hoisted(() => ({ lines: [] as unknown[] }));
vi.mock("../logger", () => {
  const keep = (...args: unknown[]) => { logged.lines.push(args); };
  return { logger: { info: vi.fn(keep), warn: vi.fn(keep), error: vi.fn(keep), debug: vi.fn(keep) } };
});
vi.mock("../utils/email", () => ({ sendEmail: vi.fn(async () => { throw new Error("No email is sent from this test"); }) }));

const { default: yourJobsRouter } = await import("../routes/your-jobs");
const { posterEmailKey } = await import("../utils/sitePoster");
const { openPosterJobsToken, YOUR_JOBS_EMAIL_SUBJECT } = await import("../utils/posterJobsToken");
const { resetSiteLinkEmailLimitForTests, SITE_LINK_EMAILS_PER_HOUR, takeSiteLinkEmail } = await import("../utils/siteLinkEmailLimit");
const { __resetDurableDailyCapsForTests } = await import("../utils/durableDailyCaps");
const { settleYourJobsAsksForTests, YOUR_JOBS_ASKS_PER_NETWORK_PER_HOUR } = await import("../utils/yourJobsByEmail");

const WITH_JOBS = "site.owner@example.test";
const NO_JOBS = "nobody.here@example.test";
const ONLY_WITHDRAWN = "withdrew@example.test";

function job(id: string, email: string, extra: Record<string, unknown> = {}) {
  state.docs.set(`inboundRequests/${id}`, { requestId: id, contact: { email }, request: { buyerType: "site_operator", capture_region: "us" },
    poster_email_key: posterEmailKey(email), createdAt: "2026-11-29T10:00:00.000Z", ...extra });
}

let server: Server;
let base = "";
async function ask(email: unknown, network = "10.3.0.1") {
  const response = await fetch(`${base}/api/your-jobs/by-email`, { method: "POST", headers: { "content-type": "application/json",
    cookie: "csrf_token=your-jobs-test", "x-csrf-token": "your-jobs-test", "x-forwarded-for": network }, body: JSON.stringify({ email }) });
  const raw = await response.text();
  await settleYourJobsAsksForTests();
  return { status: response.status, raw };
}
const listEmails = () => [...state.docs.entries()].filter(([key]) => key.startsWith("captureOutbox/"))
  .map(([key, value]) => ({ key: key.slice("captureOutbox/".length), ...(value as Record<string, any>) }))
  .filter(row => row.kind === "your_jobs");

beforeEach(async () => {
  state.docs.clear();
  logged.lines = [];
  resetSiteLinkEmailLimitForTests();
  __resetDurableDailyCapsForTests();
  job("job-older", WITH_JOBS, { createdAt: "2026-11-28T10:00:00.000Z" });
  job("job-newer", WITH_JOBS);
  job("job-withdrawn", ONLY_WITHDRAWN, { capture_withdrawal: { withdrawn_at_iso: "2026-11-29T11:00:00.000Z" } });
  const app = express();
  app.set("trust proxy", true);
  app.use(express.json());
  app.use("/api/your-jobs", yourJobsRouter);
  server = createServer(app);
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", () => resolve()));
  const address = server.address();
  base = `http://127.0.0.1:${typeof address === "object" && address ? address.port : 0}`;
});
afterEach(async () => {
  await new Promise<void>((resolve, reject) => server.close(error => (error ? reject(error) : resolve())));
});

describe("Email me links to my jobs", () => {
  it("emails an address with jobs the Your jobs link, only to that address; the answer is the same for any address", async () => {
    const answers = await Promise.all([ask(` ${WITH_JOBS.toUpperCase()} `, "10.3.0.1"), ask(NO_JOBS, "10.3.0.2"),
      ask(ONLY_WITHDRAWN, "10.3.0.3"), ask("not an address", "10.3.0.4"), ask(42, "10.3.0.5")]);
    for (const answer of answers) expect({ status: answer.status, raw: answer.raw }).toEqual({ status: 202, raw: answers[0].raw });
    const rows = listEmails();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ to: WITH_JOBS, subject: YOUR_JOBS_EMAIL_SUBJECT, requestId: "job-newer" });
    expect(rows[0].key).toMatch(/^job-newer:your_jobs:/);
    const token = /\/your-jobs\/(yj1\.[A-Za-z0-9_-]+)/.exec(rows[0].body)?.[1] ?? "";
    expect(openPosterJobsToken(token)).toMatchObject({ posterKey: posterEmailKey(WITH_JOBS) });
    // Nothing logs an address, or whether it has jobs.
    expect(JSON.stringify(logged.lines)).not.toMatch(/example\.test/);
  });

  // Review of #1484: a limit taken before leaving out withdrawn jobs let 20 of them hide the site's live one.
  it("finds a live job behind more than a page of withdrawn ones", async () => {
    const MANY = "many.withdrawn@example.test";
    for (let n = 0; n < 25; n++) job(`a-withdrawn-${String(n).padStart(2, "0")}`, MANY,
      { capture_withdrawal: { withdrawn_at_iso: "2026-11-29T11:00:00.000Z" } });
    job("z-live", MANY);
    await ask(MANY, "10.3.0.9");
    expect(listEmails()).toEqual([expect.objectContaining({ to: MANY, requestId: "z-live" })]);
  });

  it("is bounded by the three emails an hour one address may get", async () => {
    for (let n = 0; n < SITE_LINK_EMAILS_PER_HOUR; n += 1) expect(await takeSiteLinkEmail(WITH_JOBS)).not.toBeNull();
    expect((await ask(WITH_JOBS)).status).toBe(202);
    expect(listEmails()).toEqual([]);
  });

  it("is bounded by a network's asks an hour, whatever address each carries", async () => {
    for (let n = 0; n < YOUR_JOBS_ASKS_PER_NETWORK_PER_HOUR; n += 1) expect((await ask(`asker${n}@example.test`, "10.3.9.9")).status).toBe(202);
    expect((await ask(WITH_JOBS, "10.3.9.9")).status).toBe(202);
    expect(listEmails()).toEqual([]);
    expect((await ask(WITH_JOBS, "10.3.9.10")).status).toBe(202);
    expect(listEmails()).toHaveLength(1);
  });

  it("asks for the page's own CSRF token", async () => {
    const response = await fetch(`${base}/api/your-jobs/by-email`, { method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: WITH_JOBS }) });
    expect(response.status).toBe(403);
    await settleYourJobsAsksForTests();
    expect(listEmails()).toEqual([]);
  });
});
