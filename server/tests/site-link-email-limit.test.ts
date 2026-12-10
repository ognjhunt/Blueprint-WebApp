// @vitest-environment node
/**
 * The emails a press on a job's page sends to an address (stress test B-3, I-3 and I-4, owner-approved 2026-11-30):
 * "Your jobs", "Email me a new link" and "Send the filming link" reach one address at most three times an hour, across
 * every job and all three kinds (`server/utils/siteLinkEmailLimit.ts`). The real routes against the fake Firestore; the
 * email transport is counted and nothing leaves.
 */
import express from "express";
import { createServer, type Server } from "node:http";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { sharedFakeFirestoreState as state } from "./helpers/fake-firestore";

const seams = vi.hoisted(() => ({
  sendEmail: vi.fn(async (_message: { to?: unknown; subject?: unknown; text?: unknown }) =>
    ({ sent: true, provider: "resend", messageId: "accepted" })),
}));
vi.mock("../../client/src/lib/firebaseAdmin", async () => {
  const { sharedFakeFirestore, FAKE_FIELD_DELETE, fakeArrayUnion } = await import("./helpers/fake-firestore");
  return {
    dbAdmin: sharedFakeFirestore, storageAdmin: null, authAdmin: null,
    default: { firestore: { FieldValue: {
      serverTimestamp: () => new Date().toISOString(), delete: () => FAKE_FIELD_DELETE,
      arrayUnion: (...items: unknown[]) => fakeArrayUnion(...items), increment: (n: number) => n,
    } } },
  };
});
vi.mock("../utils/email", () => ({ sendEmail: seams.sendEmail }));
// A press sends its queued email in a pass it does not wait for (`void deliverOutbox(...)`). Each test waits for its own
// passes before the next one clears the store: the fake store's transactions write when they end, so a pass still in one
// would put this test's outbox row back into the next test, whose press then finds it queued already (CI, 2026-12-10).
const passes = vi.hoisted(() => new Set<Promise<unknown>>());
vi.mock("../utils/captureOutbox", async importOriginal => {
  const actual = await importOriginal<typeof import("../utils/captureOutbox")>();
  return { ...actual, deliverOutbox: (...args: Parameters<typeof actual.deliverOutbox>) => {
    const pass = actual.deliverOutbox(...args);
    passes.add(pass);
    void pass.catch(() => undefined).finally(() => passes.delete(pass));
    return pass;
  } };
});
vi.mock("../agents/runtime", () => ({ runAgentTask: vi.fn(() => { throw new Error("No model calls here"); }) }));

const VICTIM = "dana@harborfresh.example.com";
const STRANGER = "someone@elsewhere.example.com";
let server: Server | undefined, base = "";

function seedJob(id: string, email: string) {
  state.docs.set(`inboundRequests/${id}`, { requestId: id, contact: { email },
    request: { buyerType: "site_operator", capture_mode: "self_capture", capture_region: "us" } });
  state.docs.set(`siteTaskBriefs/${id}`, { requestId: id, summary: "Stack cartons onto the pallet", confirmedAtIso: null });
}
const tokenOf = async (id: string) => (await import("../utils/captureUploadToken")).captureUploadUrlFor(id, "owner").split("/capture-upload/")[1];
const answer = async (response: Response) => ({ status: response.status, text: await response.text() });
const press = async (id: string, route: "your-jobs" | "fresh-link") => answer(await fetch(`${base}/api/site-task-brief/${await tokenOf(id)}/${route}`,
  { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" }));
const film = async (id: string, to: string) => answer(await fetch(`${base}/api/site-task-brief/${await tokenOf(id)}/film-link/send`,
  { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ channel: "email", to }) }));
/** What was queued or sent to the victim: the outbox rows of the two kinds (by key), and the filming emails. */
const queued = () => [...state.docs.keys()].filter(key => /^captureOutbox\/[^/]+:(your_jobs|fresh_link):[^/]+$/.test(key)).sort();
const filmed = (to: string) => seams.sendEmail.mock.calls.filter(([message]) => message.to === to
  && message.subject === "You've been asked to film a job for Blueprint").length;

beforeAll(async () => {
  vi.stubEnv("FIELD_ENCRYPTION_KMS_KEY_NAME", "");
  vi.stubEnv("FIELD_ENCRYPTION_MASTER_KEY", Buffer.alloc(32, 7).toString("base64"));
  vi.stubEnv("PIPELINE_SYNC_TOKEN", "fixture-pipeline-sync-secret");
  const { default: brief } = await import("../routes/site-task-brief");
  const app = express();
  app.use(express.json());
  app.use("/api/site-task-brief", brief);
  server = createServer(app);
  await new Promise<void>(resolve => server!.listen(0, "127.0.0.1", resolve));
  base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
});
afterEach(async () => {
  await Promise.allSettled([...passes]);
});
afterAll(async () => {
  if (server) await new Promise<void>((resolve, reject) => server!.close(error => error ? reject(error) : resolve()));
  vi.unstubAllEnvs();
});
beforeEach(async () => {
  vi.useRealTimers();
  state.docs.clear();
  seams.sendEmail.mockClear();
  (await import("../utils/siteLinkEmailLimit")).resetSiteLinkEmailLimitForTests();
  seedJob("job-a", VICTIM);
  seedJob("job-b", VICTIM);
  seedJob("job-stranger", STRANGER);
});

describe("one address gets at most three of these emails an hour, across jobs and kinds", () => {
  it("the fourth 'Your jobs' or new-link email within the hour is not sent, and its answer is byte-identical to a sent one", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-30T10:01:00.000Z"));
    const first = await press("job-a", "your-jobs");
    // A second press in the same twenty minutes queues nothing new (the job's own limit), and uses up nothing.
    expect(await press("job-a", "your-jobs")).toEqual(first);
    const freshSent = await press("job-a", "fresh-link");
    expect(await press("job-b", "your-jobs")).toEqual(first);
    expect(queued()).toHaveLength(3);
    // Three emails went to the address this hour: the fourth, from the other job and another kind, is not queued.
    const freshHeld = await press("job-b", "fresh-link");
    expect(queued()).toHaveLength(3);
    expect(queued().some(key => key.startsWith("captureOutbox/job-b:fresh_link:"))).toBe(false);
    expect(freshHeld).toEqual(freshSent);
    // And a "Your jobs" email held back answers as a sent one does.
    vi.setSystemTime(new Date("2026-11-30T10:21:00.000Z"));
    expect(await press("job-a", "your-jobs")).toEqual(first);
    expect(queued()).toHaveLength(3);
    // An address with no job at all gets the same answer.
    expect(await answer(await fetch(`${base}/api/site-task-brief/forged.token/your-jobs`, { method: "POST" }))).toEqual(first);
    // An hour later the address can be emailed again.
    vi.setSystemTime(new Date("2026-11-30T11:02:00.000Z"));
    await press("job-b", "fresh-link");
    expect(queued().some(key => key.startsWith("captureOutbox/job-b:fresh_link:"))).toBe(true);
  });

  it("the filming link counts with them: a stranger's job cannot send it to the address a fourth time, and answers as if it had", async () => {
    // The filming link also takes the intake's daily message caps (main, 2026-11-29: `admitIntakeMessage`, kind
    // filmer_handoff); they are raised here so this case reads the hourly limit alone.
    vi.stubEnv("BLUEPRINT_INTAKE_EMAIL_PER_RECIPIENT_DAILY_LIMIT", "1000");
    vi.stubEnv("BLUEPRINT_INTAKE_EMAIL_DAILY_LIMIT", "1000");
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-30T10:01:00.000Z"));
    const sent = await film("job-stranger", "floor@elsewhere.example.com");
    expect(sent).toEqual({ status: 200, text: JSON.stringify({ ok: true, channel: "email", sent: true }) });
    await press("job-a", "your-jobs");
    await press("job-b", "fresh-link");
    // The same inbox under a +tag counts as the same address.
    expect(await film("job-stranger", "dana+floor@harborfresh.example.com")).toEqual(sent);
    expect(filmed("dana+floor@harborfresh.example.com")).toBe(1);
    // The fourth email to that inbox this hour, whichever way it is written: not sent, the same answer.
    expect(await film("job-stranger", VICTIM)).toEqual(sent);
    expect(filmed(VICTIM)).toBe(0);
    expect(await film("job-a", VICTIM)).toEqual(sent);
    expect(filmed(VICTIM)).toBe(0);
    expect(queued()).toHaveLength(2);
    // Another address is not affected.
    expect(await film("job-stranger", "other@elsewhere.example.com")).toEqual(sent);
    expect(filmed("other@elsewhere.example.com")).toBe(1);
    // A filming email that could not be sent gives its slot back.
    seams.sendEmail.mockResolvedValueOnce({ sent: false, provider: "resend", messageId: null } as never);
    expect((await film("job-stranger", "retry@elsewhere.example.com")).status).toBe(503);
    for (let index = 0; index < 3; index += 1) expect(await film("job-stranger", "retry@elsewhere.example.com")).toEqual(sent);
    expect(filmed("retry@elsewhere.example.com")).toBe(4);
  });

  it("is not counted against the intake's daily email limits, and keeps no address", async () => {
    // "Your jobs" and a new link: never against the intake's daily caps, so a site held back by them can always get its
    // link. (The filming link to someone else's address takes them as well: main, 2026-11-29.)
    await press("job-a", "your-jobs");
    await press("job-a", "fresh-link");
    expect([...state.docs.keys()].filter(key => key.startsWith("durableDailyCap"))).toEqual([]);
    await film("job-stranger", VICTIM);
    expect(JSON.stringify([...state.docs.entries()].filter(([key]) => !key.startsWith("inboundRequests/") && !key.startsWith("captureOutbox/")
      && !key.startsWith("siteTaskBriefs/")))).not.toContain("harborfresh");
  });
});
