// @vitest-environment node
import { logger } from "../logger";
import express from "express";
import { createHash } from "node:crypto";
import type { Server } from "node:http";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { sharedFakeFirestoreState as state } from "./helpers/fake-firestore";
import { currentTermsAcceptance } from "./helpers/sharedJob";
import { ROUNDUP_CONSENT, ROUNDUP_VERSION, matchPromise, WAITLIST_VERSION, WAITLIST_VERSIONS, WAITLIST_CONSENT, UPDATE_BUTTON, UPDATE_CONSENT, UPDATE_VERSION, type UpdateRequest } from "../../client/src/lib/taskUpdates";
import { PILOT_OFFER_CURRENT_STATEMENT_VERSION, PILOT_OFFER_STATEMENT_5_VERSION } from "../../client/src/lib/pilotOffers";
import { csrfProtection } from "../middleware/csrf";
import { privateWorkLogPath } from "../utils/blueprintWorkLogPrivacy";

vi.mock("../../client/src/lib/firebaseAdmin", async () => ({
  default: {}, dbAdmin: (await import("./helpers/fake-firestore")).sharedFakeFirestore,
  authAdmin: {
    verifyIdToken: async (uid: string, revoked: boolean) => ({ uid, email_verified: revoked }),
    getUser: async (uid: string) => ({ customClaims: { ops: uid !== "company" } }),
  },
}));
vi.mock("../logger", () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }));
vi.mock("../utils/opsProcessAlerts", () => ({ sendRateLimitedOpsAlert: vi.fn(async () => ({ sent: true, suppressed: false })) }));
vi.mock("../utils/slack", () => ({ sendSlackMessage: vi.fn(async () => ({ sent: true })) }));
vi.mock("../utils/email", async importOriginal => ({
  ...await importOriginal<typeof import("../utils/email")>(), sendEmail: vi.fn(),
}));
const { sendEmail } = await import("../utils/email");
const { sendSlackMessage } = await import("../utils/slack");
const { sendRateLimitedOpsAlert } = await import("../utils/opsProcessAlerts");
const { demoUpdatesEnabled, productionUpdatesEnabled } = await import("../utils/taskUpdateRuntime");
const { default: router, managedDemand } = await import("../routes/task-updates");
const { monthlyRoboticsReaders, reviewUpdates, requestSchema, requestUpdate, verifyUpdate, reviewChange, deliverOne, stopUpdate, startTaskUpdateRecovery } = await import("../utils/taskUpdates");
const { evidenceChange } = await import("../utils/taskUpdateChanges");
const { publicJobPagesRouter } = await import("../routes/public-job-pages");
const { publicJobOffers } = await import("../utils/publicJobOffers");
const { beginJobCheck } = await import("../utils/jobCheckArchive");

let network = 0;
let server: Server, base: string;
const request: UpdateRequest = { kind: "palletizing", task: "Stack sealed cases.", email: "private@example.test",
  source: "edited", consent: UPDATE_VERSION, state: "TX", criterion: { barrier: "price", maximum: { value: 0.55, unit: "usd_item" } } };
const slug = "c-" + "1".repeat(20);
const record = () => [...state.docs.entries()].find(([key]) => key.startsWith("privateTaskUpdates/"))!;
const mail = () => String([...state.docs.entries()].find(([key]) => key.startsWith("privateTaskUpdateTestMail/"))?.[1].text);
const code = () => mail().match(/Enter (\d{6})/)![1];
function publish(high = 0.52, patch = {}) {
  const email = "contact@fixture.example";
  const id = createHash("sha256").update(email).digest("hex");
  state.docs.set("robotTeamAccess/" + id, { company: "Example Robotics", name: "Example Person", website: "https://fixture.example",
    email, partnerRole: "deployment", termsAcceptance: currentTermsAcceptance(), status: "approved", termsAcceptedByUid: "fixture" });
  state.docs.set("pilotOffers/" + id, {
    publicSlug: slug, statementVersion: PILOT_OFFER_CURRENT_STATEMENT_VERSION, published: true,
    publishedAtIso: new Date().toISOString(), kinds: ["palletizing"],
    limits: { maxKg: null, maxSide: null, minHours: null, states: ["TX"] },
    terms: { sitePays: { kind: "per_item", low: 0.4, high }, siteProvides: [], afterPilot: "per_task" }, ...patch,
  });
}

async function post(path: string, body: unknown, staff?: string) {
  const response = await fetch(base + "/api/task-updates/" + path, { method: "POST",
    headers: { "X-Forwarded-For": "192.0.2." + network, "Content-Type": "application/json", cookie: "csrf_token=test", "x-csrf-token": "test",
      ...(staff ? { authorization: "Bearer " + staff } : {}) }, body: JSON.stringify(body) });
  const raw = await response.text();
  return { status: response.status, raw, body: raw.startsWith("{") ? JSON.parse(raw) : null };
}

beforeEach(async () => {
  network++;
  state.docs.clear();
  vi.stubEnv("FIELD_ENCRYPTION_MASTER_KEY", Buffer.alloc(32, 4).toString("base64"));
  vi.stubEnv("BLUEPRINT_REQUEST_REVIEW_TOKEN_SECRET", "synthetic-only-task-updates-secret");
  vi.stubEnv("GOOGLE_CLOUD_PROJECT", "demo-blueprint-reliability");
  vi.stubEnv("FIRESTORE_EMULATOR_HOST", "127.0.0.1:8080");
  vi.stubEnv("FIREBASE_AUTH_EMULATOR_HOST", "127.0.0.1:9099");
  vi.mocked(sendEmail).mockReset();
  vi.mocked(sendRateLimitedOpsAlert).mockClear();
  vi.mocked(sendSlackMessage).mockReset().mockResolvedValue({ sent: true });
  const app = express();
  app.set("trust proxy", "loopback");
  // These requests stand for the live site: from anywhere else a measured visit is one of ours.
  app.use((req, _res, next) => { req.headers.host = "tryblueprint.io"; next(); });
  app.use(express.json());
  app.use("/api/task-updates", csrfProtection, router);
  app.post("/api/managed-demand",managedDemand);
  app.use(publicJobPagesRouter());
  await new Promise<void>(resolve => { server = app.listen(0, "127.0.0.1", resolve); });
  const address = server.address();
  base = "http://127.0.0.1:" + (typeof address === "object" && address?.port);
});
afterEach(async () => {
  await new Promise<void>(resolve => server.close(() => resolve()));
  vi.unstubAllEnvs();
});

it("retains the reviewed task through verification and staff review and screens its entire length", async () => {
  const task = "Pack glass bottles in cartons. ".repeat(15) + "Reject chipped glass and keep labels facing out.";
  const full = { ...request, task };
  expect(requestSchema.parse(full).task).toEqual(task);
  expect(requestSchema.safeParse({ ...full, task: task + " email test@example.test" }).success).toBe(false);
  await requestUpdate(full, "test-full-task");
  expect(await verifyUpdate(full, mail().match(/\b\d{6}\b/)![0])).toBe(true);
  expect((await reviewUpdates({})).rows[0].task).toEqual(task);
});

it("refuses extra data, mixed units, tracking, addresses, overlong tasks and missing consent", async () => {
  for (const patch of [{ payAnHour: 22 }, { jobNumbers: {} }, { draft: {} }, { ref: "bp" }, { task: "x".repeat(10001) },
    { task: "Pack at 123 Main Street" }, { task: "Pack for boss@example.test" }, { consent: undefined }, { state: "XX" },
    { criterion: { barrier: "price", maximum: { value: 1, unit: "good_units_hour" } } },
    { criterion: { barrier: "step", step: "seal", minimum: {} } }]) {
    expect(requestSchema.safeParse({ ...request, ...patch }).success, JSON.stringify(patch)).toBe(false);
  }
  expect((await post("request", { ...request, contact: {} })).status).toBe(400);
  expect(state.docs.size).toBe(0);
  expect(demoUpdatesEnabled({ ...process.env, NODE_ENV: "production" })).toBe(false);
  expect(demoUpdatesEnabled({ ...process.env, FIRESTORE_EMULATOR_HOST: "" })).toBe(false);
  for (const path of ["/post", "/contact/site-operator", "/api/task-updates/request"])
    expect(privateWorkLogPath(path + "?job=private")).toBe(path);
});

it("issues one private link per email and associates only an accepted check with the intended recipient", async () => {
  const endpoint = "staff/check-links";
  const recipients = ["first@example.test", "second@example.test"];
  const label = "Invitation A";
  const suggestion = "Inspect cartons for missing labels.";
  const body = { recipients, label, destination: "post", suggestion };
  expect((await post(endpoint, body)).status).toBe(401);
  expect((await post(endpoint, body, "company")).status).toBe(403);
  for (const patch of [{ recipients: [] }, { recipients: ["bad"] }, { recipients: [recipients[0], recipients[0].toUpperCase()] },
    { suggestion: "Write to " + recipients[0] }, { destination: "https://other.example.com" }, { label: "" }])
    expect((await post(endpoint, { ...body, ...patch }, "reviewer")).status).toBe(400);
  expect(state.docs.size).toBe(0);
  const issued = await post(endpoint, body, "reviewer");
  expect(issued.status).toBe(201);
  const again = await post(endpoint, { recipients, label, destination: "home" }, "reviewer");
  expect(new Set([...issued.body.links, ...again.body.links]).size).toBe(4);
  expect(new URL(again.body.links[0]).pathname).toBe("/");
  expect(issued.raw).not.toMatch(/example.test|Invitation/);
  expect([...state.docs.keys()].every(path => path.startsWith("privateJobEmailLinks/"))).toBe(true);
  expect(sendEmail).not.toHaveBeenCalled();
  const url = new URL(issued.body.links[1]);
  expect(url.pathname + url.search).toBe("/post");
  const fragment = new URLSearchParams(url.hash.slice(1));
  const token = fragment.get("job-email")!;
  expect(token).toMatch(/^[a-f0-9]{48}$/);
  expect(fragment.get("job")).toBe(suggestion);
  const check = (link: string) => beginJobCheck(suggestion, "post", link).finish({ failure: { reason: "credits" } });
  await check(token);
  await check("0".repeat(48));
  const rows = await post("staff/checks", {}, "reviewer");
  expect(rows.body.rows).toHaveLength(2);
  expect(rows.raw).not.toMatch(/example.test|Invitation|emailRef|sealed/);
  const attributed = rows.body.rows.filter((row: { viaEmail?: boolean }) => row.viaEmail);
  expect(attributed).toHaveLength(1);
  const { id } = attributed[0];
  expect((await post("staff/check", { id }, "company")).status).toBe(403);
  const detail = await post("staff/check", { id }, "reviewer");
  expect(detail.body.outreach).toMatchObject({ label, recipient: recipients[1], reference: expect.stringMatching(/^[a-f0-9]{12}$/) });
  expect(detail.raw).not.toContain(token);
  expect(detail.raw).not.toContain("emailRef");
  expect(JSON.stringify([...state.docs])).not.toMatch(/example.test|Invitation|Inspect cartons/);
  expect(JSON.stringify([...state.docs])).not.toContain(token);
  const key = "privateJobEmailLinks/" + createHash("sha256").update(token).digest("hex");
  state.docs.set(key, { ...state.docs.get(key), createdAt: Date.now() - 366 * 86400_000 });
  expect((await post("staff/check", { id }, "reviewer")).body.outreach).toBeNull();
  await check(token);
  const recent = [...state.docs.values()].filter(row => row.viaEmail);
  expect(recent).toHaveLength(1);
});

it("lists outreach links and deletes one only for verified staff", async () => {
  await post("staff/check-links", { recipients: ["first@example.test"], label: "Invitation A", destination: "home" }, "reviewer");
  for (const endpoint of ["staff/links", "staff/link-delete"]) {
    expect((await post(endpoint, {})).status).toBe(401);
    expect((await post(endpoint, {}, "company")).status).toBe(403);
  }
  expect((await post("staff/links", { email: request.email }, "reviewer")).status).toBe(400);
  const list = await post("staff/links", {}, "reviewer");
  expect(list.body).toMatchObject({ next: null, on: false, rows: [{ recipient: "first@example.test", label: "Invitation A" }] });
  expect(list.raw).not.toMatch(/sealed|expires_at/);
  const { id } = list.body.rows[0];
  expect((await post("staff/link-delete", { id: "nope" }, "reviewer")).status).toBe(400);
  expect((await post("staff/link-delete", { id }, "reviewer")).body).toEqual({ ok: true });
  expect((await post("staff/link-delete", { id }, "reviewer")).status).toBe(404);
  expect(state.docs.size).toBe(0);
});

it("keeps anonymous checks separate from leads and private until staff open a specific unexpired record", async () => {
  const task = "We pack fragile ornaments in Ohio. ".repeat(270) + "Final batch uses unusual inserts.";
  const advice = { kind: "packing_kitting", goal: "quality", siteState: "OH", question: null,
    approach: "Feed inserts in batches.", basis: { pay: 20.75, payroll: "unchanged" } } as const;
  const check = beginJobCheck(task, "spoofed@example.test");
  await check.finish({ advice });
  expect(state.docs.size).toBe(1);
  const [path, row] = [...state.docs][0];
  const id = path.split("/")[1];
  expect(path).toMatch(/^privateJobChecks\//);
  expect(row).toMatchObject({ source: "unknown", hasWage: true, status: "completed", characters: task.length });
  expect(JSON.stringify(row)).not.toMatch(/ornaments|inserts|20\.75|spoofed/);
  for (const endpoint of ["staff/check", "staff/checks"]) {
    expect((await post(endpoint, {})).status).toBe(401);
    expect((await post(endpoint, { id }, "company")).status).toBe(403);
  }
  expect((await post("staff/checks", { email: request.email }, "reviewer")).status).toBe(400);
  const result = await post("staff/checks", {}, "reviewer");
  expect(result.body.rows).toMatchObject([{ id, kind: "packing_kitting", goal: "quality", state: "OH" }]);
  expect(result.raw).not.toMatch(/ornaments|inserts|sealed|20\.75/);
  expect((await post("staff/check", { id }, "reviewer")).body).toMatchObject({ task, advice });
  expect((await post("staff/review", {}, "reviewer")).body.rows).toEqual([]);
  expect((await post("staff/roundup-count", {}, "reviewer")).body.count).toBe(0);
  expect(await (await fetch(base + "/jobs.json")).text()).not.toContain("ornaments");
  const expired = Number(row.startedAt) - 366 * 86400_000;
  state.docs.set(path, { ...row, startedAt: expired });
  expect((await post("staff/check", { id }, "reviewer")).status).toBe(404);
  expect((await post("staff/checks", {}, "reviewer")).body.rows).toEqual([]);
});

it("keeps one encrypted request, verifies only the submitted answers, excludes jobs.json and gates staff access", async () => {
  const receipt = await post("request", request);
  expect(receipt.status).toBe(202);
  const original = mail();
  const token = original.split("\n").at(-1)!;
  expect(await post("request", request)).toEqual(receipt);
  expect(mail()).toBe(original);
  expect(JSON.stringify(record())).not.toMatch(/Stack sealed|private@|usd_item/);
  expect((await post("staff/review", {}, "reviewer")).body.rows).toEqual([]);
  const proof = { request, code: code() };
  expect((await post("verify", { ...proof, request: { ...request, task: "Another task" } })).status).toBe(400);
  expect((await post("verify", proof)).status).toBe(200);
  expect((await post("verify", proof)).status).toBe(400);
  expect(await post("request", { ...request, state: "CA" })).toEqual(receipt);
  expect((await post("staff/review", {})).status).toBe(401);
  expect((await post("staff/review", {}, "company")).status).toBe(403);
  expect((await post("staff/review", {}, "other-ops")).status).toBe(200);
  const result = await post("staff/review", { kind: request.kind, state: "TX", barrier: "price" }, "reviewer");
  expect(result.body.rows).toEqual([expect.objectContaining({ email: request.email, task: request.task, criterion: request.criterion })]);
  expect((await post("staff/review", { state: "CA" }, "reviewer")).body.rows).toEqual([]);
  const feed = await fetch(base + "/jobs.json");
  expect(feed.status).toBe(200);
  expect(await feed.text()).not.toMatch(/Stack sealed|private@|usd_item/);
  expect([...state.docs.keys()].every(key => /^(privateTaskUpdate|durableDailyCap)/.test(key))).toBe(true);

  const candidate = { id: result.body.rows[0].id, change: { offer: slug } };
  publish();
  const preview = await post("staff/preview", candidate, "reviewer");
  expect(preview.status, preview.raw).toBe(200);
  expect(preview.raw).not.toContain(token);
  expect(mail()).toMatch(/Enter \d{6}/);
  expect((await post("staff/send-test", { ...candidate, preview: preview.body.preview }, "reviewer")).status).toBe(400);
  const signoff = { ...candidate, preview: preview.body.preview, comparableWork: true };
  expect((await post("staff/send", signoff, "reviewer")).status).toBe(404);
  expect((await post("staff/send-test", signoff, "reviewer")).status).toBe(204);
  expect(mail()).toContain("Unsubscribe");
  expect((await post("staff/send-test", signoff, "reviewer")).status).toBe(409);
  expect((await post("stop", { token })).status).toBe(200);
  expect(record()).toBeUndefined();
  expect((await post("staff/send-test", signoff, "reviewer")).status).toBe(409);
});

it("rechecks version, suppression, area, units, the entire rate range and approval before a unique delivery", async () => {
  await requestUpdate(request, "local");
  const id = record()[0].split("/")[1], change = { offer: slug };
  publish();
  expect(await reviewChange(id, change)).toBeNull();
  expect(await verifyUpdate(request, code())).toBe(true);
  await new Promise(resolve => setTimeout(resolve, 5));
  publish(0.52, { statementVersion: PILOT_OFFER_STATEMENT_5_VERSION });
  expect(await publicJobOffers("palletizing")).toEqual([]);
  expect(await reviewChange(id, change)).toBeNull();
  for (const patch of [{ published: false }, { kinds: ["sorting"] }, { publishedAtIso: "2020-01-01" },
    { limits: { maxKg: null, maxSide: null, minHours: null, states: ["CA"] } },
    { terms: { sitePays: { kind: "monthly", low: 0.1, high: 0.4 }, siteProvides: [], afterPilot: "per_task" } }]) {
    publish(0.52, patch);
    expect(await reviewChange(id, change)).toBeNull();
  }
  publish(0.52);
  const preview = await reviewChange(id, change);
  expect(preview).toBeTruthy();
  publish(0.6);
  expect(await reviewChange(id, change, preview!.preview, "ops")).toBeNull();
  publish();
  const next = await reviewChange(id, change);
  state.docs.set("email_suppressions/" + request.email, { suppressed_scopes: ["optional_updates"] });
  expect(await reviewChange(id, change, next!.preview, "ops")).toBeNull();
  state.docs.clear();
  state.docs.set("email_suppressions/" + request.email, { global_suppressed: true });
  await requestUpdate(request, "local");
  expect(record()).toBeUndefined();
});

it.each([true, false])("issues a revocable read-only link only for a delivered match, plain=%s", async plain => {
  await requestUpdate(request, "local");
  const stop = mail().split("\n").at(-1)!;
  expect(await verifyUpdate(request, code())).toBe(true);
  await new Promise(resolve => setTimeout(resolve, 5));
  publish();
  const id = record()[0].split("/")[1];
  const change = plain ? { offer: slug, plain: true as const } : { offer: slug };
  const preview = await reviewChange(id, change);
  expect(preview?.text).not.toContain("#review-match=");
  expect(await reviewChange(id, plain ? { offer: slug } : { offer: slug, plain: true }, preview!.preview, "ops")).toBeNull();
  await reviewChange(id, change, preview!.preview, "ops");
  expect(await reviewChange(id, { offer: slug })).toBeNull();
  if (plain) {
    expect(mail()).not.toContain("#review-match=");
    return;
  }
  const token = mail().match(/#review-match=([a-f0-9]{64})/)![1];
  const before = JSON.stringify(record());
  expect(before).not.toContain(token);
  expect((await post("match", { token: "a".repeat(64) })).status).toBe(404);
  const match = await post("match", { token });
  expect(match.body).toEqual({ kind: request.kind, task: request.task, company: "Example Robotics", slug, summary: expect.any(String) });
  expect(JSON.stringify(record())).toBe(before);
  state.docs.set("email_suppressions/" + request.email, { global_suppressed: true });
  expect((await post("match", { token })).status).toBe(404);
  state.docs.delete("email_suppressions/" + request.email);
  const now = vi.spyOn(Date, "now").mockReturnValue(Date.now() + 8 * 86400000);
  expect((await post("match", { token })).status).toBe(404);
  now.mockRestore();
  publish(0.45, { statementVersion: PILOT_OFFER_STATEMENT_5_VERSION });
  expect((await post("match", { token })).status).toBe(404);
  await stopUpdate(stop);
  expect((await post("match", { token })).status).toBe(404);
});

it("matches measured good output or a specific step, with current, relevant evidence only", () => {
  const evidence = { kind: request.kind, published: new Date().toISOString(), summary: "Synthetic test",
    source: "https://fixture.example/test", goodUnitsPerHour: 50, barrier: "pace" as const };
  const pace: UpdateRequest = { ...request, criterion: { barrier: "pace", minimum: { value: 50, unit: "good_units_hour" } } };
  expect(evidenceChange(pace, 0, evidence)).toBeTruthy();
  expect(evidenceChange(pace, 0, { ...evidence, goodUnitsPerHour: 49 })).toBeNull();
  expect(evidenceChange(pace, 0, { ...evidence, kind: "cleaning" })).toBeNull();
  expect(evidenceChange(pace, Date.now(), evidence)).toBeNull();
  expect(evidenceChange({ ...request, criterion: { barrier: "step", step: "Seal" } }, 0, { ...evidence, barrier: "step", step: "Lift" })).toBeNull();
});

it("locks a challenge after five misses, honors expiry and rechecks suppression at verification", async () => {
  await requestUpdate(request, "local");
  const proof = code();
  const wrong = proof === "000000" ? "000001" : "000000";
  for (let i = 0; i < 5; i++) expect(await verifyUpdate(request, wrong)).toBe(false);
  expect(await verifyUpdate(request, proof)).toBe(false);
  const [key, row] = record();
  state.docs.set(key, { ...row, tries: 0, consentAt: Date.now() - 86400001 });
  expect(await verifyUpdate(request, proof)).toBe(false);
  state.docs.set(key, { ...row, tries: 0 });
  state.docs.set("email_suppressions/" + request.email, { suppressed_scopes: ["optional_updates"] });
  expect(await verifyUpdate(request, proof)).toBe(false);
});

it("requires a matching hourly unit and a new preview if terms change under the ceiling", async () => {
  const hourly: UpdateRequest = { ...request, criterion: { barrier: "price", maximum: { unit: "usd_robot_hour", value: 19 } } };
  await requestUpdate(hourly, "local");
  expect(await verifyUpdate(hourly, code())).toBe(true);
  await new Promise(resolve => setTimeout(resolve, 5));
  const id = record()[0].split("/")[1], change = { offer: slug };
  publish();
  expect(await reviewChange(id, change)).toBeNull();
  const publishedAtIso = new Date().toISOString();
  const setRate = (hour: number) => publish(0, { publishedAtIso, terms: { sitePays: { kind: "by_robot" },
    fleet: [{ kind: "arm", rates: { hour } }], siteProvides: [], afterPilot: "subscription" } });
  setRate(20);
  expect(await reviewChange(id, change)).toBeNull();
  setRate(19);
  const first = await reviewChange(id, change);
  expect(first?.text).toContain("Example Robotics");
  setRate(18);
  expect(await reviewChange(id, change, first!.preview, "ops")).toBeNull();
  const fresh = await reviewChange(id, change);
  expect(await reviewChange(id, change, fresh!.preview, "ops")).toBeTruthy();
  expect(await reviewChange(id, change)).toBeNull();
});

it("ties the private opt-in words to the approved standalone permission", () => {
  expect(ROUNDUP_VERSION).toBe("robotics-monthly-2026-12-18.v1");
  expect(ROUNDUP_CONSENT).toBe("Monthly roundup of new robot demos");
  expect(UPDATE_VERSION).toBe("task-updates-2026-12-16.v1");
  expect(UPDATE_BUTTON).toBe("Get updates");
  expect(UPDATE_CONSENT).toBe("We’ll save this privately. Once you verify your email, Fullshift staff can review your request and email you about matches. Companies won’t see it. Stop and delete anytime.");
});

const accepted = { sent: true, provider: "resend" as const, messageId: "fake" };
const retry = { sent: false, provider: "resend" as const, messageId: null, failure: "unknown" as const };
function fakeProduction() {
  vi.stubEnv("RESEND_API_KEY", "re_synthetic");
  vi.stubEnv("RESEND_FROM_EMAIL", "fixture@example.test");
  vi.stubEnv("BLUEPRINT_EMAIL_TEST_REDIRECT", "");
  vi.stubEnv("FIRESTORE_EMULATOR_HOST", "");
  vi.stubEnv("FIREBASE_AUTH_EMULATOR_HOST", "");
  vi.stubEnv("RENDER_SERVICE_ID", "srv-fixture");
  vi.stubEnv("NODE_ENV", "production");
  expect(productionUpdatesEnabled()).toBe(true);
  for (const patch of [{ IS_PULL_REQUEST: "true" }, { BLUEPRINT_E2E: "1" }, { FIRESTORE_EMULATOR_HOST: "localhost" },
    { RENDER_SERVICE_ID: "" }, { BLUEPRINT_DISABLE_OPS_AUTOMATION_SCHEDULER: "1" }])
    expect(productionUpdatesEnabled({ ...process.env, ...patch })).toBe(false);
}
it("accepts private signups with an inactive test inbox and pauses them only during an active test", async () => {
  fakeProduction();
  vi.stubEnv("BLUEPRINT_EMAIL_TEST_REDIRECT", "test-inbox@example.test");
  vi.stubEnv("BLUEPRINT_EMAIL_TEST_REDIRECT_UNTIL", new Date(Date.now() + 60000).toISOString());
  expect((await post("request", request)).status).toBe(503);
  expect(logger.error).toHaveBeenCalledWith(expect.objectContaining({ err: expect.any(Error), path: "/api/task-updates/request" }), expect.any(String));
  expect(record()).toBeUndefined();
  expect(sendEmail).not.toHaveBeenCalled();

  vi.stubEnv("BLUEPRINT_EMAIL_TEST_REDIRECT_UNTIL", "");
  const send = vi.mocked(sendEmail).mockResolvedValue(accepted);
  expect((await post("request", request)).status).toBe(202);
  await vi.waitFor(() => expect(send).toHaveBeenCalledOnce());
  const letter = send.mock.calls[0][0];
  expect(letter.to).toBe(request.email);
  const code = letter.text.match(/Enter (\d{6})/)![1];
  expect((await post("verify", { request, code })).status).toBe(200);
  expect(record()[1].status).toBe("verified");
});

async function retryNow() {
  await vi.waitFor(() => expect(record()[1].delivery).toMatchObject({ attempts: 1 }));
  const [path, saved] = record();
  state.docs.set(path, { ...saved, deliverAt: 0 });
  await Promise.all([deliverOne(path.split("/")[1]), deliverOne(path.split("/")[1])]);
}

it("queues encrypted letters and retries the same private message once across concurrent workers", async () => {
  fakeProduction();
  const send = vi.mocked(sendEmail).mockResolvedValueOnce(retry).mockResolvedValue(accepted);
  await requestUpdate(request, "fake");
  await retryNow();
  expect(send).toHaveBeenCalledTimes(2);
  const letter = send.mock.calls[0][0];
  expect(send.mock.calls[1][0]).toEqual({ ...letter, privateRecipient: expect.any(Function) });
  expect(letter.privateRecipient).toEqual(expect.any(Function));
  expect(JSON.stringify(record())).not.toContain(letter.text);
  expect(mail()).toBe("undefined");
  expect(await verifyUpdate(request, letter.text.match(/Enter (\d{6})/)![1])).toBe(true);
  const id = record()[0].split("/")[1], change = { offer: slug };
  await new Promise(resolve => setTimeout(resolve, 5));
  publish();
  const preview = await reviewChange(id, change);
  send.mockResolvedValueOnce(retry);
  await reviewChange(id, change, preview!.preview, "staff");
  await retryNow();
  expect(send).toHaveBeenCalledTimes(4);
  expect(send.mock.calls[2][0]).toEqual({ ...send.mock.calls[3][0], privateRecipient: expect.any(Function) });
  expect(send.mock.calls[2][0].text).toContain("Unsubscribe");
  expect(record()[1].sent).toHaveLength(1);
  expect(await reviewChange(id, change)).toBeNull();
});

it.each(["deleted", "suppressed", "expired", "terms", "consent"])("cancels delivery on retry if %s", async reason => {
  await requestUpdate(request, "local");
  const token = mail().split("\n").at(-1)!;
  expect(await verifyUpdate(request, code())).toBe(true);
  const path = record()[0], id = path.split("/")[1], change = { offer: slug };
  await new Promise(resolve => setTimeout(resolve, 5));
  publish();
  const preview = await reviewChange(id, change);
  fakeProduction();
  const send = vi.mocked(sendEmail).mockResolvedValue(retry);
  await reviewChange(id, change, preview!.preview, "staff");
  await vi.waitFor(() => expect(send).toHaveBeenCalledTimes(1));
  const saved = record()[1];
  state.docs.set(path, { ...saved, deliverAt: 0,
    ...(reason === "consent" ? { version: "old" } : {}), ...(reason === "expired" ? { verifiedAt: 1 } : {}) });
  if (reason === "suppressed") state.docs.set("email_suppressions/" + request.email, { global_suppressed: true });
  if (reason === "deleted") expect(await stopUpdate(token)).toBe(true);
  if (reason === "terms") publish(0.99);
  await deliverOne(id);
  expect(send).toHaveBeenCalledTimes(1);
  expect(record()?.[1].delivery).toBeUndefined();
});

it("requires comparable good output for the right task and state, never just a peak", async () => {
  const pace: UpdateRequest = { ...request, kind: "packing_kitting", task: "Pack glass bottles into cartons.",
    criterion: { barrier: "pace", minimum: { value: 200, unit: "good_units_hour" } } };
  await requestUpdate(pace, "local");
  expect(await verifyUpdate(pace, code())).toBe(true);
  const id = record()[0].split("/")[1];
  const candidate = (goodUnitsPerHour: number) => ({ id, change: { offer: slug, proof: { goodUnitsPerHour, source: "https://fixture.example/run" } } });
  await new Promise(resolve => setTimeout(resolve, 5));
  publish(0.55, { kinds: [pace.kind], terms: { sitePays: { kind: "per_item", low: 0.4, high: 0.55 },
    siteProvides: [], itemsPerHour: 250, afterPilot: "per_task" } });
  expect(await reviewChange(id, { offer: slug })).toBeNull();
  for (const n of [199, 251]) expect((await post("staff/preview", candidate(n), "reviewer")).status).toBe(409);
  const preview = await post("staff/preview", candidate(220), "reviewer");
  expect(preview.body.text).toContain("200 good units");
  expect(preview.body.text).toContain("220 good units");
  expect(preview.body.text).toContain("/companies/" + slug);
  expect(preview.body.text).not.toContain(pace.task);
  expect((await post("staff/send-test", { ...candidate(211), preview: preview.body.preview, comparableWork: true }, "reviewer")).status).toBe(409);
  expect((await post("staff/send-test", { ...candidate(220), preview: preview.body.preview, comparableWork: true }, "reviewer")).status).toBe(204);
  expect(mail()).toContain("220 good units");
  expect(sendEmail).not.toHaveBeenCalled();
});

it("checks withdrawals again after provider pacing, before handing over a message", async () => {
  fakeProduction();
  for (const path of ["staff/send-test", "staff/SEND-TEST/"]) {
    expect((await post(path, {}, "reviewer")).status).toBe(404);
  }
  let checked = false;
  vi.mocked(sendEmail).mockImplementation(async options => {
    expect(await options.privateRecipient!()).toBe(true);
    await stopUpdate(options.text.split("\n").at(-1)!);
    expect(await options.privateRecipient!()).toBe(false);
    checked = true;
    return retry;
  });
  await requestUpdate(request, "local");
  await vi.waitFor(() => expect(checked).toBe(true));
  expect(record()).toBeUndefined();
});

it("requires a state only for local availability", () => {
  const coverage = { ...request, criterion: { barrier: "coverage" } };
  expect(requestSchema.safeParse(coverage).success).toBe(true);
  expect(requestSchema.safeParse({ ...coverage, state: undefined }).success).toBe(false);
  expect(requestSchema.safeParse({ ...request, state: undefined }).success).toBe(true);
});

it("preserves legacy task IDs, stop codes and delivery history on a repeat save", async () => {
  const { encryptBoundFieldValue } = await import("../utils/field-encryption");
  const { dailyCapSubjectKey } = await import("../utils/durableDailyCaps");
  const id = dailyCapSubjectKey("private_task", JSON.stringify([request.email, request.kind]));
  const path = "privateTaskUpdates/" + id;
  const now = Date.now() - 5000;
  state.docs.set(path, { status: "verified", version: request.consent, consentAt: now, verifiedAt: now,
    sealed: await encryptBoundFieldValue(JSON.stringify(request), path), sent: ["previous"], nonce: "legacy",
    expires_at: new Date(now + 86400000) });
  await requestUpdate(request, "local");
  const stop = mail().split("\n").at(-1)!;
  expect(stop.startsWith(id + ".")).toBe(true);
  expect(await verifyUpdate(request, code())).toBe(true);
  expect((await reviewUpdates({})).rows).toEqual([expect.objectContaining({ id, alerts: 1, verifiedAt: now })]);
  expect(await stopUpdate(stop)).toBe(true);
});

it("verifies separate tasks in one category independently and only changes answers after fresh proof", async () => {
  await requestUpdate(request, "local");
  const original = code();
  const stop = mail().split("\n").at(-1)!;
  expect(await verifyUpdate(request, original)).toBe(true);
  const changed = { ...request, task: "  STACK   sealed cases ".trim(), state: "VA" };
  await requestUpdate(changed, "local");
  const fresh = code();
  expect(await verifyUpdate({ ...changed, state: "CA" }, fresh)).toBe(false);
  expect((await reviewUpdates({})).rows).toEqual([expect.objectContaining({ state: "TX" })]);
  expect(await verifyUpdate(changed, fresh)).toBe(true);
  expect(await verifyUpdate(changed, fresh)).toBe(false);
  expect((await reviewUpdates({})).rows).toEqual([expect.objectContaining({ state: "VA" })]);
  const second = { ...request, task: "Build mixed pallets by destination." };
  await requestUpdate(second, "local");
  const secondCode = String([...state.docs.entries()].filter(([k]) => k.startsWith("privateTaskUpdateTestMail/")).at(-1)![1].text).match(/Enter (\d{6})/)![1];
  expect(await verifyUpdate(second, secondCode)).toBe(true);
  expect((await reviewUpdates({})).rows).toHaveLength(2);
  const keys = [...state.docs.entries()].filter(([k]) => k.startsWith("privateTaskUpdates/")).map(([, row]) => row.lookupKey);
  expect(keys).toEqual([expect.any(String), keys[0]]);
  expect(await stopUpdate(stop)).toBe(true);
  expect((await reviewUpdates({})).rows).toEqual([expect.objectContaining({ task: second.task })]);
});

it.each([
  { barrier: "minimum", before: 80, now: 40, words: "80 to 40 hours" },
  { barrier: "reliability", before: 93, now: 98, words: "93% to 98%" },
] as const)("reviews sourced $barrier improvements against a new eligible offer", async ({ barrier, before, now, words }) => {
  const r: UpdateRequest = { ...request, criterion: { barrier } };
  await requestUpdate(r, "local");
  expect(await verifyUpdate(r, code())).toBe(true);
  const [key, row] = record(), id = key.split("/")[1];
  state.docs.set(key, { ...row, verifiedAt: Date.now() - 3 * 86400000 });
  publish();
  const support = { source: "https://fixture.example/results", published: new Date(Date.now() - 86400000).toISOString().slice(0, 10),
    finding: { barrier, before, now } };
  const params = { id, change: { offer: slug, support } };
  expect(await reviewChange(id, { offer: slug })).toBeNull();
  for (const patch of [{ source: "https://other.example/results" }, { published: "2024-01-01" },
    { finding: { barrier, before: now, now: before } }, { finding: { barrier: "timing" } }]) {
    expect((await post("staff/preview", { id, change: { offer: slug, support: { ...support, ...patch } } }, "ops")).status).toBe(409);
  }
  const preview = await post("staff/preview", params, "ops");
  expect(preview.body.text).toContain(words);
  expect(preview.body.text).not.toContain("fixture.example");
  const signoff = { ...params, preview: preview.body.preview, comparableWork: true };
  expect((await post("staff/send-test", signoff, "ops")).status).toBe(204);
  expect(mail()).toContain(words);
  const token = mail().match(/#review-match=([a-f0-9]{64})/)![1];
  expect((await post("match", { token })).body.summary).toContain(words);
  expect((await post("staff/send-test", signoff, "ops")).status).toBe(409);
  expect(sendEmail).not.toHaveBeenCalled();
});

async function savedAndVerified(r: UpdateRequest) {
  const before = new Set(state.docs.keys());
  await requestUpdate(r, "local");
  const key = [...state.docs.keys()].find(k => k.startsWith("privateTaskUpdateTestMail/") && !before.has(k))!;
  const text = String(state.docs.get(key).text);
  expect(await verifyUpdate(r, text.match(/Enter (\d{6})/)![1])).toBe(true);
  return { id: key.split("/")[1], stop: text.split("\n").at(-1)! };
}

it("finds the requests one published offer fits, read-only and without any email", async () => {
  const at = (n: number) => `request${n}@example.test`;
  const fits = await savedAndVerified({ ...request, email: at(1) });
  const wrongKind = await savedAndVerified({ ...request, email: at(2), kind: "sorting" });
  const wrongState = await savedAndVerified({ ...request, email: at(3), state: "CA" });
  const pace = await savedAndVerified({ ...request, email: at(4), criterion: { barrier: "pace", minimum: { value: 200, unit: "good_units_hour" } } });
  const sent = await savedAndVerified({ ...request, email: at(5) });
  const queued = await savedAndVerified({ ...request, email: at(6) });
  await new Promise(resolve => setTimeout(resolve, 5));
  publish();
  const first = await reviewChange(sent.id, { offer: slug });
  expect(await reviewChange(sent.id, { offer: slug }, first!.preview, "ops")).toBeTruthy();
  const path = "privateTaskUpdates/" + queued.id;
  state.docs.set(path, { ...state.docs.get(path), delivery: { key: "k", sealed: {}, until: Date.now() + 60_000, attempts: 0 }, deliverAt: Date.now() + 60_000 });

  expect((await post("staff/candidates", { change: { offer: slug } })).status).toBe(401);
  expect((await post("staff/candidates", { change: { offer: slug } }, "company")).status).toBe(403);
  expect((await post("staff/candidates", { change: { offer: slug }, email: at(1) }, "reviewer")).status).toBe(400);
  const snapshot = JSON.stringify([...state.docs.entries()]);
  const found = await post("staff/candidates", { change: { offer: slug } }, "reviewer");
  expect(found.status, found.raw).toBe(200);
  expect(found.body).toEqual({ rows: [expect.objectContaining({ id: fits.id, task: request.task, kind: request.kind, state: "TX" })], cursor: null });
  for (const other of [wrongKind, wrongState, pace, sent, queued]) expect(found.raw).not.toContain(other.id);
  expect(found.raw).not.toMatch(/@example\.test|subject|preview|Unsubscribe|Example Robotics/);
  const measured = await post("staff/candidates", { change: { offer: slug, proof: { source: "https://fixture.example/run", goodUnitsPerHour: 220 } } }, "reviewer");
  expect(measured.body.rows.map((row: { id: string }) => row.id)).toEqual([pace.id]);
  expect(JSON.stringify([...state.docs.entries()])).toBe(snapshot);
  expect(sendEmail).not.toHaveBeenCalled();
});

it("shows the customer their saved request for the right stop code only, without the email", async () => {
  const { stop } = await savedAndVerified(request);
  const snapshot = JSON.stringify([...state.docs.entries()]);
  const saved = await post("saved", { token: stop });
  expect(saved.status).toBe(200);
  expect(saved.body).toEqual({ kind: request.kind, task: request.task, state: "TX", criterion: request.criterion,
    verified: true, until: record()[1].verifiedAt + 365 * 86400000 });
  expect(saved.raw).not.toMatch(/private@|nonce|example\.test/);
  const wrong = stop.slice(0, -1) + (stop.endsWith("0") ? "1" : "0");
  for (const token of [wrong, "a".repeat(40) + "." + "b".repeat(64)]) {
    const refused = await post("saved", { token });
    expect(refused.status).toBe(404);
    expect(refused.raw).not.toMatch(/Stack|palletizing|TX/);
  }
  expect((await post("saved", { token: stop, extra: 1 })).status).toBe(400);
  expect(JSON.stringify([...state.docs.entries()])).toBe(snapshot);
  expect((await post("stop", { token: stop })).status).toBe(200);
  expect((await post("saved", { token: stop })).status).toBe(404);
});

it("shows an unverified saved request as not verified, then verified with its lapse date", async () => {
  await requestUpdate(request, "local");
  const stop = mail().split("\n").at(-1)!;
  expect((await post("saved", { token: stop })).body).toEqual({ kind: request.kind, task: request.task, state: "TX",
    criterion: request.criterion, verified: false });
  expect(await verifyUpdate(request, code())).toBe(true);
  const saved = await post("saved", { token: stop });
  expect(saved.body).toEqual(expect.objectContaining({ verified: true, until: expect.any(Number) }));
});

it("keeps reviewed requirements private and requires both a qualifying price and demonstrated output", async () => {
  const requirements = { primary: "output" as const, steps: ["Stack sealed cases"], quantities: [],
    constraints: ["Keep staff"], exceptions: [], bottlenecks: ["the top layer"], secondary: [],
    future: ["Later, cover nights"], retained: "Keep staff" };
  const full: UpdateRequest = { ...request, task: "Stack sealed cases. Keep staff. Check the top layer. Later, cover nights.",
    context: "My priority is more output.", requirements, criterion: { barrier: "price",
      maximum: { value: 0.55, unit: "usd_item" }, minimum: { value: 200, unit: "good_units_hour" } } };
  expect(requestSchema.safeParse({ ...full, requirements: { ...requirements, steps: ["Unrelated instruction"] } }).success).toBe(false);
  expect(requestSchema.safeParse({ ...full, context: "email manager@example.test" }).success).toBe(false);
  const { id } = await savedAndVerified(requestSchema.parse(full));
  const [row] = (await reviewUpdates({})).rows;
  expect(row).toMatchObject({ requirements, context: full.context, criterion: full.criterion });
  const proof = (goodUnitsPerHour: number) => ({ offer: slug, proof: { goodUnitsPerHour, source: "https://fixture.example/run" } });
  await new Promise(resolve => setTimeout(resolve, 5));
  publish(0.56);
  expect(await reviewChange(id, proof(220))).toBeNull();
  publish(0.55);
  expect(await reviewChange(id, { offer: slug })).toBeNull();
  expect(await reviewChange(id, proof(199))).toBeNull();
  expect(await reviewChange(id, proof(200))).toBeTruthy();
  expect(sendEmail).not.toHaveBeenCalled();
});

it("does not propose a reviewed price match above the one-time installation limit", async () => {
  const { id } = await savedAndVerified({ ...request, criterion: { barrier: "price", setupMaximum: 40000,
    maximum: { value: 0.55, unit: "usd_item" } } });
  await new Promise(resolve => setTimeout(resolve, 5));
  const offer = (setUp: number) => publish(0.5, { terms: { sitePays: { kind: "per_item", low: 0.4, high: 0.5, setUp },
    siteProvides: [], afterPilot: "per_task" } });
  offer(40001);
  expect(await reviewChange(id, { offer: slug })).toBeNull();
  offer(40000);
  expect(await reviewChange(id, { offer: slug })).toBeTruthy();
});

async function readers() {
  const rows: string[] = [];
  for await (const row of monthlyRoboticsReaders()) rows.push(row.email);
  return rows;
}

it("binds the optional monthly roundup to the verified request and never enrolls an address by default", async () => {
  expect(requestSchema.safeParse({ ...request, roundup: true }).success).toBe(false);
  await requestUpdate(request, "default");
  expect(await verifyUpdate({ ...request, roundup: ROUNDUP_VERSION }, code())).toBe(false);
  expect(await verifyUpdate(request, code())).toBe(true);
  expect(await readers()).toEqual([]);
  expect(await post("stop-roundup", {token: mail().split("\n").at(-1)})).toMatchObject({status:400});
});

it("counts one verified reader across jobs and stops the roundup separately from either job", async () => {
  const first: UpdateRequest = { ...request, roundup: ROUNDUP_VERSION };
  await requestUpdate(first, "monthly");
  const token = mail().split("\n").at(-1)!;
  expect(mail()).toContain("monthly robotics roundup");
  expect(await readers()).toEqual([]);
  expect(await verifyUpdate(request, code())).toBe(false);
  expect(await verifyUpdate(first, code())).toBe(true);
  expect(await readers()).toEqual([request.email]);
  expect((await post("saved", {token})).body.roundup).toBe(ROUNDUP_VERSION);
  const second: UpdateRequest = { ...first, kind:"sorting", task:"Sort boxes by size." };
  await requestUpdate(second, "monthly-two");
  const other = [...state.docs.entries()].filter(([key]) => key.startsWith("privateTaskUpdateTestMail/")).at(-1)![1];
  expect(await verifyUpdate(second, String(other.text).match(/Enter (\d{6})/)![1])).toBe(true);
  expect(await readers()).toEqual([first.email]);
  expect((await post("staff/roundup-count", {})).status).toBe(401);
  expect((await post("staff/roundup-count", {}, "company")).status).toBe(403);
  expect((await post("staff/roundup-count", {}, "reviewer")).body).toEqual({ count:1 });
  const bad = token.slice(0,-1) + (token.endsWith("0") ? "1" : "0");
  expect((await post("stop-roundup", { token:bad })).status).toBe(400);
  expect(await readers()).toEqual([first.email]);
  expect((await post("stop-roundup", {token})).status).toBe(200);
  expect(await readers()).toEqual([]);
  expect((await post("saved", {token})).body).not.toHaveProperty("roundup");
  expect((await reviewUpdates({})).rows).toHaveLength(2);
  expect(sendEmail).not.toHaveBeenCalled();
});

it("withdraws outstanding roundup codes across new and verified jobs without breaking job-only codes", async () => {
  const subscribed: UpdateRequest = { ...request, roundup: ROUNDUP_VERSION };
  await requestUpdate(subscribed, "subscribed");
  const token = mail().split("\n").at(-1)!;
  expect(await verifyUpdate(subscribed, code())).toBe(true);

  async function challenge(job: UpdateRequest) {
    // Leave only the latest simulated email so we read the code for this job.
    for (const key of state.docs.keys()) if (key.startsWith("privateTaskUpdateTestMail/")) state.docs.delete(key);
    await requestUpdate(job, "other-jobs");
    return code();
  }
  const existing: UpdateRequest = { ...request, kind: "sorting", task: "Sort totes." };
  expect(await verifyUpdate(existing, await challenge(existing))).toBe(true);
  const addition: UpdateRequest = { ...existing, roundup: ROUNDUP_VERSION };
  const addCode = await challenge(addition);
  const pending = { ...subscribed, task: "Stack cartons." };
  const pendingCode = await challenge(pending);
  const jobOnly = { ...request, task: "Stack plastic bins." };
  const jobCode = await challenge(jobOnly);

  expect((await post("stop-roundup", { token })).status).toBe(200);
  expect(await verifyUpdate(addition, addCode)).toBe(false);
  expect(await verifyUpdate(pending, pendingCode)).toBe(false);
  expect(await verifyUpdate(jobOnly, jobCode)).toBe(true);
  expect(await readers()).toEqual([]);
  expect((await reviewUpdates({})).rows).toHaveLength(3);
});

it("rechecks suppressions, expiry and deletion when building a monthly audience", async () => {
  const r: UpdateRequest = { ...request, roundup: ROUNDUP_VERSION };
  await requestUpdate(r, "monthly");
  expect(await verifyUpdate(r, code())).toBe(true);
  for (const scope of ["optional_updates", "growth_campaign"]) {
    state.docs.set("email_suppressions/" + request.email, { suppressed_scopes: [scope] });
    expect(await readers()).toEqual([]);
  }
  state.docs.delete("email_suppressions/" + request.email);
  const [key,row] = record();
  state.docs.set(key, { ...row, verifiedAt: 0 });
  expect(await readers()).toEqual([]);
  state.docs.set(key, row);
  expect(await readers()).toEqual([r.email]);
  expect(await stopUpdate(mail().split("\n").at(-1)!)).toBe(true);
  expect(await readers()).toEqual([]);
});

it("describes the useful change without inventing a budget or promising availability", () => {
  const example = matchPromise("cut down on rework");
  expect(example).toContain("when we’ve verified that a robot can cut down on rework.");
  expect(example).not.toMatch(/guarantee|available now|in stock|budget/i);
});

it("requires explicit pay permission and binds private details to verification", async () => {
  const details = { people: 2, teamHours: 50, priority: "quality", notes: "Two sizes", timeline: "quarter",
    volume: { value: 700, unit: "boxes", period: "day" }, followUp: { question: "Do sizes vary?", answer: "Yes" } };
  const wage = { hourly: 19.73, permission: "private-matching-wage-v1" };
  for (const invalid of [{ wage: { hourly: 21 } }, { people: 1, teamHours: 250 }, { notes: "owner@example.test" },
    { notes: "pay $23/hr" }, { wage, email: "other@example.test" }, { timeline: "bad" }])
    expect(requestSchema.safeParse({ ...request, details: invalid }).success).toBe(false);
  const r = { ...request, details };
  await post("request", r);
  const proof = code();
  expect((await post("verify", { request: { ...r, details: { ...details, wage } }, code: proof })).status).toBe(400);
  const result = await post("verify", { request: r, code: proof });
  expect(result.status).toBe(200);
  const token = result.body.editToken;
  const update = { token, details: { ...details, wage }, state: "OH", criterion: request.criterion };
  expect((await post("details", { ...update, email: "different@example.test" })).status).toBe(400);
  expect((await post("details", { ...update, roundup: ROUNDUP_VERSION })).status).toBe(400);
  expect((await post("details", { ...update, token: token.split(".")[0] + "." + "0".repeat(64) })).status).toBe(409);
  expect((await post("details", update)).status).toBe(200);
  expect(JSON.stringify(record()[1])).not.toContain("19.73");
  expect(JSON.stringify(record()[1])).not.toContain(token);
  const row = (await reviewUpdates({ state: "OH" })).rows[0];
  // An edit never changes the address staff see.
  expect(row).toMatchObject({ email: request.email, task: request.task, details: update.details, criterion: request.criterion });
  expect((await post("saved", { token: mail().split("\n").at(-1) })).body.details).toEqual(update.details);
  const [id, data] = record();
  state.docs.set(id, { ...data, edit: { ...data.edit, until: 0 } });
  expect((await post("details", update)).status).toBe(409);
});

it("invalidates stale staff approval and prior edit access when matching details change or the job is deleted", async () => {
  const { verifyForEditing, editMatch } = await import("../utils/taskUpdates");
  await requestUpdate(request, "local");
  const stop = mail().split("\n").at(-1)!;
  const converted = vi.fn();
  const token = await verifyForEditing(request, code(), converted);
  expect(await verifyForEditing(request, code(), converted)).toBe(false);
  expect(converted.mock.calls).toEqual([[record()[0].split("/")[1], record()[1].firstVerifiedAt]]);
  if (!token) throw Error("Expected a verified tab");
  await new Promise(resolve => setTimeout(resolve, 5));
  publish();
  const id = token.split(".")[0];
  const change = { offer: slug };
  const preview = await reviewChange(id, change);
  expect(preview).toBeTruthy();
  const changes = { state: "TX", criterion: request.criterion, details: { notes: "Fits through narrow doors" } };
  expect(await editMatch(token, changes)).toBe(true);
  expect(await reviewChange(id, change, preview!.preview, "ops")).toBeNull();
  expect(await stopUpdate(stop)).toBe(true);
  expect(await editMatch(token, changes)).toBe(false);
  expect(record()).toBeUndefined();
});

/** A request saved when the text rules allowed what they now refuse. */
async function resave(id: string, patch: object) {
  const { decryptBoundFieldValue, encryptBoundFieldValue } = await import("../utils/field-encryption");
  const path = "privateTaskUpdates/" + id, row = state.docs.get(path) as any;
  const stored = JSON.parse(await decryptBoundFieldValue(row.sealed, path));
  state.docs.set(path, { ...row, sealed: await encryptBoundFieldValue(JSON.stringify({ ...stored, ...patch }), path) });
}
const refusedNow = "Call 512-555-0147 about the $40 cases.";

it("still opens a saved request whose words are refused today, and lets its owner leave the roundup", async () => {
  const { id, stop } = await savedAndVerified({ ...request, roundup: ROUNDUP_VERSION });
  await resave(id, { task: refusedNow });
  expect((await reviewUpdates({})).rows).toEqual([expect.objectContaining({ id, task: refusedNow })]);
  const readers: unknown[] = [];
  for await (const reader of monthlyRoboticsReaders()) readers.push(reader);
  expect(readers).toHaveLength(1);
  expect((await post("saved", { token: stop })).body.task).toBe(refusedNow);
  expect((await post("stop-roundup", { token: stop })).status).toBe(200);
  expect((await post("saved", { token: stop })).body.roundup).toBeUndefined();
  for (const task of ["Call 512-555-0147.", "Cases at $40 each."])
    expect((await post("request", { ...request, task })).status).toBe(400);
});

it("leaves out a saved request that cannot be opened without stopping the others, and its owner can still leave", async () => {
  const broken = await savedAndVerified({ ...request, roundup: ROUNDUP_VERSION });
  await savedAndVerified({ ...request, email: "second@example.test", task: "Wrap each pallet.", roundup: ROUNDUP_VERSION });
  const path = "privateTaskUpdates/" + broken.id;
  state.docs.set(path, { ...(state.docs.get(path) as any), sealed: "not a sealed value" });
  expect((await reviewUpdates({})).rows).toEqual([expect.objectContaining({ task: "Wrap each pallet." })]);
  const readers: unknown[] = [];
  for await (const reader of monthlyRoboticsReaders()) readers.push(reader);
  expect(readers).toEqual([expect.objectContaining({ email: "second@example.test" })]);
  const saved = await post("saved", { token: broken.stop });
  expect(saved.body).toEqual({ unreadable: true, verified: true });
  expect((await post("stop", { token: broken.stop })).status).toBe(200);
  expect(vi.mocked(logger.warn).mock.calls.flat().join(" ")).not.toContain("example.test");
});

it("keeps sending and deleting expired requests when one queued email cannot be opened", async () => {
  fakeProduction();
  const send = vi.mocked(sendEmail).mockResolvedValue(retry);
  await requestUpdate(request, "one");
  await requestUpdate({ ...request, email: "second@example.test" }, "two");
  await vi.waitFor(() => expect(send).toHaveBeenCalledTimes(2));
  const saved = () => [...state.docs.entries()].filter(([key]) => key.startsWith("privateTaskUpdates/")) as [string, any][];
  await vi.waitFor(() => expect(saved().every(([, row]) => row.delivery?.attempts === 1 && row.deliverAt > Date.now())).toBe(true));
  const [first, second] = saved();
  state.docs.set(first[0], { ...first[1], deliverAt: 1, sealed: "not a sealed value" });
  state.docs.set(second[0], { ...second[1], deliverAt: 2 });
  const expired = "privateTaskUpdates/" + "f".repeat(40);
  state.docs.set(expired, { expires_at: new Date(Date.now() - 1000).toISOString() });
  send.mockReset();
  send.mockResolvedValue(accepted);
  // The fake store keeps no write times, which the clean-up compares before it deletes, and reads every stored
  // date as past. So only the expired record is given a write time.
  const { sharedFakeFirestore } = await import("./helpers/fake-firestore");
  const run = sharedFakeFirestore.runTransaction.bind(sharedFakeFirestore);
  const times = vi.spyOn(sharedFakeFirestore, "runTransaction").mockImplementation(callback => run(tx => callback({ ...tx,
    get: async (ref: any) => Object.assign(await tx.get(ref), ref.id === "f".repeat(40)
      ? { updateTime: { isEqual: () => true } } : {}) } as any)));
  vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
  const stopRecovery = startTaskUpdateRecovery();
  try {
    for (let pass = 0; pass < 2; pass++) {
      await vi.advanceTimersByTimeAsync(60_000);
      await new Promise(resolve => setTimeout(resolve, 200));
    }
    expect(send).toHaveBeenCalledTimes(1);
    expect(state.docs.has(expired)).toBe(false);
  } finally { await stopRecovery(); vi.useRealTimers(); times.mockRestore(); }
});

it("recovers up to twenty due letters in one pass", async () => {
  fakeProduction();
  const send = vi.mocked(sendEmail).mockResolvedValue(retry);
  for (let n = 0; n < 22; n++) await requestUpdate({ ...request, email: "site" + n + "@example.test" }, "203.0.113." + n);
  await vi.waitFor(() => expect(send).toHaveBeenCalledTimes(22));
  const saved = () => [...state.docs.entries()].filter(([key]) => key.startsWith("privateTaskUpdates/")) as [string, any][];
  await vi.waitFor(() => expect(saved().every(([, row]) => row.delivery?.attempts === 1 && row.deliverAt > Date.now())).toBe(true));
  for (const [key, row] of saved()) state.docs.set(key, { ...row, deliverAt: 1 });
  send.mockReset();
  send.mockResolvedValue(accepted);
  vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
  const stopRecovery = startTaskUpdateRecovery();
  try {
    await vi.advanceTimersByTimeAsync(60_000);
    await vi.waitFor(() => expect(send).toHaveBeenCalledTimes(20), 5000);
    await new Promise(resolve => setTimeout(resolve, 200));
    expect(send).toHaveBeenCalledTimes(20);
  } finally { await stopRecovery(); vi.useRealTimers(); }
});

it("goes on to the next letter when a bad one cannot even be set aside", async () => {
  fakeProduction();
  const send = vi.mocked(sendEmail).mockResolvedValue(retry);
  await requestUpdate(request, "one");
  await requestUpdate({ ...request, email: "second@example.test" }, "two");
  await vi.waitFor(() => expect(send).toHaveBeenCalledTimes(2));
  const saved = () => [...state.docs.entries()].filter(([key]) => key.startsWith("privateTaskUpdates/")) as [string, any][];
  await vi.waitFor(() => expect(saved().every(([, row]) => row.delivery?.attempts === 1 && row.deliverAt > Date.now())).toBe(true));
  const [first, second] = saved();
  state.docs.set(first[0], { ...first[1], deliverAt: 1 });
  state.docs.set(second[0], { ...second[1], deliverAt: 2 });
  send.mockReset();
  send.mockResolvedValue(accepted);
  const { sharedFakeFirestore } = await import("./helpers/fake-firestore");
  const run = sharedFakeFirestore.runTransaction.bind(sharedFakeFirestore);
  const broken = vi.spyOn(sharedFakeFirestore, "runTransaction").mockImplementation(callback => run(tx => callback({ ...tx,
    get: async (ref: any) => { if (first[0].endsWith(ref.id)) throw new Error("contention"); return tx.get(ref); } } as any)));
  vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
  const stopRecovery = startTaskUpdateRecovery();
  try {
    await vi.advanceTimersByTimeAsync(60_000);
    await vi.waitFor(() => expect(send).toHaveBeenCalledTimes(1), 5000);
    expect(send.mock.calls[0][0].to).toBe("second@example.test");
  } finally { await stopRecovery(); vi.useRealTimers(); broken.mockRestore(); }
});

it("takes a description typed over two lines as one line, and verifies the code sent for it", async () => {
  const typed = { ...request, task: "Stack sealed cases.\nWrap each pallet." };
  expect((await post("request", typed)).status).toBe(202);
  expect((await post("verify", { request: typed, code: code() })).status).toBe(200);
  expect((await reviewUpdates({})).rows[0].task).toBe("Stack sealed cases. Wrap each pallet.");
  expect((await post("request", { ...request, task: "Stack cases.\nbob@example.test" })).status).toBe(400);
});

it("protects qualifications, requires evidence, rejects stale edits and deletes with the subscription", async () => {
  await requestUpdate(request, "qualification");
  expect(await verifyUpdate(request, code())).toBe(true);
  const { id, version } = (await reviewUpdates({})).rows[0];
  const decision = { stage: "qualified", facility: "FS-1234567890abcdef", mechanism: "arm", gain: "pose", horizon: "near", constraintsChecked: true, evidence: ["recurring", "item", "volume", "workflow"], reason: "confirmed", responsibility: "confirmed" };
  const payload = { id, version, decision };
  const save = (body: object) => post("staff/qualify", body, "reviewer");
  expect((await post("staff/qualify", payload, "company")).status).toBe(403);
  expect((await save({ ...payload, decision: { ...decision, evidence: ["state"] } })).status).toBe(400);
  expect((await save({ ...payload, decision: { ...decision, responsibility: "unknown" } })).status).toBe(400);
  for (const invalid of [{ facility: undefined }, { facility: "Site name" }, { horizon: "later" }, { gain: "none" },
    { mechanism: "unknown" }, { constraintsChecked: false }]) {
    expect((await save({ ...payload, decision: { ...decision, ...invalid } })).status).toBe(400);
  }
  const result = await save(payload);
  expect(result.status).toBe(200);
  expect(result.raw).not.toContain(request.email);
  expect((await save(payload)).status).toBe(409);
  expect((await reviewUpdates({})).rows[0].qualification).toMatchObject(decision);
  expect(sendEmail).not.toHaveBeenCalled();
  const stop = mail().match(/[a-f0-9]{40}\.[a-f0-9]{64}/)![0];
  await stopUpdate(stop);
  expect(state.docs.has("privateTaskUpdates/" + id)).toBe(false);
});

it("stores an optional city with the verified task, keeps it out of notifications and supports corrections", async () => {
  const city = "San José";
  const signup = { ...request, city: "  San  José  ", details: { role: "responsible" } };
  expect(requestSchema.parse(signup).city).toBe(city);
  for (const invalid of ["123 Main Street", "boss@example.test", "example.com", "A".repeat(81)]) {
    expect(requestSchema.safeParse({ ...request, city: invalid }).success).toBe(false);
  }
  expect(requestSchema.safeParse({ ...request, details: { role: "free text" } }).success).toBe(false);
  expect((await post("request", signup)).status).toBe(202);
  const stop = mail().split("\n").at(-1)!;
  expect(mail()).not.toContain(city);
  expect(JSON.stringify(record()[1])).not.toContain(city);
  expect((await post("saved", { token: stop })).body).not.toHaveProperty("city");
  const proof = code();
  expect((await post("verify", { request: { ...signup, city: "Oakland" }, code: proof })).status).toBe(400);
  const verify = await post("verify", { request: signup, code: proof });
  expect(verify.status).toBe(200);
  expect(verify.raw).not.toContain(city);
  expect((await reviewUpdates({})).rows[0]).toMatchObject({ city, details: { role: "responsible" } });
  expect((await post("saved", { token: stop })).body.city).toBe(city);
  const params = { token: verify.body.editToken, state: "CA", details: { role: "team" } };
  expect((await post("details", params)).status).toBe(200);
  expect((await reviewUpdates({})).rows[0].city).toBe(city);
  expect((await post("details", { ...params, city: "St. Louis" })).status).toBe(200);
  expect((await reviewUpdates({})).rows[0].city).toBe("St. Louis");
  expect((await post("details", { ...params, city: null })).status).toBe(200);
  expect((await post("saved", { token: stop })).body).not.toHaveProperty("city");
  expect(sendEmail).not.toHaveBeenCalled();
});

it("credits only a first, permitted verification and removes the facility after deletion", async () => {
  const { verifyForEditing, qualifyUpdate } = await import("../utils/taskUpdates");
  const { recordOutcome, readMeasurementRange } = await import("../utils/measurement");
  const { readFacilities } = await import("../utils/facilityAttribution");
  const { sharedFakeFirestore } = await import("./helpers/fake-firestore");
  const { REVIEW_PERMISSION } = await import("../../client/src/lib/paidSource");
  vi.stubEnv("FULLSHIFT_ANALYTICS", "on");
  const atStart = Date.now() - 500;
  await requestUpdate(request, "facility");
  const stop = mail().match(/[a-f0-9]{40}\.[a-f0-9]{64}/)![0];
  const ad = "120252725030760564";
  const context = JSON.stringify({ analytics: true, marketing: false, replay: false, page: "post",
    visitor: "1bbf6880-99f2-4937-9ac1-ec953bc965c6", session: "440367a2-6c14-4d6b-bcad-33eef70163c1",
    returning: false, device: "mobile", tags: { source: "ig", medium: "paid_social", ad } });
  const visit = { get: (name: string) => name === "x-fullshift-visit" ? context : undefined };
  const converted = vi.fn((id: string, at: number) => recordOutcome(visit as express.Request, {} as express.Response,
    "email_verified", id, { at, reviewPermission: REVIEW_PERMISSION, cityProvided: false }));
  expect(await verifyForEditing(request, code(), converted)).toBeTruthy();
  const { id, version } = (await reviewUpdates({})).rows[0];
  const now = Date.now() + 1;
  const range = { start: atStart, end: now, from: "", until: "", zone: "UTC" as const };
  const sample = await readMeasurementRange(range.start, range.end);
  expect(sample.events).toHaveLength(1);
  expect(JSON.stringify(sample)).not.toContain(request.email);
  expect(JSON.stringify(record()[1])).not.toContain(ad);
  const counts = () => readFacilities(sharedFakeFirestore as unknown as FirebaseFirestore.Firestore, sample, range, now);
  expect(await counts()).toEqual([{ ad, linked: 1, qualified: 0, pending: 1, arms: 0 }]);
  expect(await qualifyUpdate(id, version, { stage: "qualified", reason: "confirmed", responsibility: "confirmed",
    evidence: ["item", "recurring", "volume", "workflow"], facility: "FS-1111222233334444", mechanism: "arm",
    gain: "plan", horizon: "near", constraintsChecked: true })).toBeTruthy();
  expect(await counts()).toEqual([{ ad, linked: 1, qualified: 1, pending: 0, arms: 1 }]);
  await stopUpdate(stop);
  expect(await counts()).toEqual([]);
  expect(sendEmail).not.toHaveBeenCalled();
});

it("returns one registration header for the first correct code across failures, retries and a fresh code", async () => {
  const runtime = await import("../utils/taskUpdateRuntime");
  vi.stubEnv("FULLSHIFT_ANALYTICS", "on");
  vi.stubEnv("FULLSHIFT_META_CAPI_ENABLED", "");
  vi.stubEnv("FULLSHIFT_POSTHOG_ENABLED", "");
  const context = JSON.stringify({ analytics: true, marketing: true, replay: false, page: "post",
    visitor: "1bbf6880-99f2-4937-9ac1-ec953bc965c6", session: "440367a2-6c14-4d6b-bcad-33eef70163c1",
    returning: false, device: "mobile" });
  // Only the verification route takes its production measurement branch. The
  // code request uses the existing local mailbox and every write is in memory.
  async function verify(proof: string) {
    const demo = vi.spyOn(runtime, "demoUpdatesEnabled").mockReturnValue(false);
    const production = vi.spyOn(runtime, "productionUpdatesEnabled").mockReturnValue(true);
    try {
      const res = await fetch(base + "/api/task-updates/verify", { method: "POST",
        headers: { "Content-Type": "application/json", cookie: "csrf_token=test", "x-csrf-token": "test",
          "x-forwarded-for": "192.0.2." + network, "x-fullshift-visit": context,
          // A person's browser: the test's own client declares itself a script, and a script's visit converts nothing.
          "user-agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148" },
        body: JSON.stringify({ request, code: proof }) });
      await res.arrayBuffer();
      return { status: res.status, header: res.headers.get("x-fullshift-conversion") };
    } finally {
      demo.mockRestore();
      production.mockRestore();
    }
  }
  expect((await post("request", request)).status).toBe(202);
  const first = code();
  expect(await verify(first === "000000" ? "000001" : "000000")).toEqual({ status: 400, header: null });
  const result = await verify(first);
  expect(result.status).toBe(200);
  const event = JSON.parse(result.header!);
  expect(event).toEqual({ name: "email_verified", id: expect.stringMatching(/^[0-9a-f]{40}$/) });
  expect(await verify(first)).toEqual({ status: 400, header: null });
  expect((await post("request", request)).status).toBe(202);
  expect(await verify(code())).toEqual({ status: 200, header: null });
  const outcomes = [...state.docs.entries()].filter(([key]) => key.startsWith("websiteMeasurements/"));
  expect(outcomes).toHaveLength(1);
  expect(outcomes[0][1]).toMatchObject(event);
  expect(sendEmail).not.toHaveBeenCalled();
});

it("credits a private check without signup, excludes tagged tests and video supplements, and expires the link", async () => {
  const { checkAttribution } = await import("../utils/measurement");
  const { CHECK_AD_NOTICE, shelfAd } = await import("../../client/src/lib/paidSource");
  const { DAY } = await import("../../client/src/lib/reportWindow");
  vi.stubEnv("FULLSHIFT_ANALYTICS", "on");
  const visit = { analytics: true, marketing: false, replay: false, checkAdNotice: CHECK_AD_NOTICE,
    page: "home", visitor: "1ec8900e-d1cb-4fc1-91e9-55a47e382119", session: "5c34fe1f-bac7-456d-8fae-142e2e000321",
    device: "mobile", returning: false, tags: { source: "ig", medium: "paid_social", ad: shelfAd } };
  const source = (patch = {}, signal = "", cookie?: string) => checkAttribution({ get: (name: string) =>
    name === "x-fullshift-visit" ? JSON.stringify({ ...visit, ...patch }) : name === "cookie" ? cookie : name === signal ? "1" : undefined } as express.Request);
  expect(source()).toEqual({ ad: shelfAd, notice: CHECK_AD_NOTICE });
  for (const patch of [{ analytics: false, marketing: true }, { checkAdNotice: undefined }, { tags: undefined },
    { tags: { ...visit.tags, medium: "organic" } }, { tags: { ...visit.tags, ad: "bad" } }, { session: "bad" }])
    expect(source(patch)).toBeUndefined();
  expect(source({}, "dnt")).toBeUndefined();
  expect(source({}, "sec-gpc")).toBeUndefined();
  const submit = async (page: string, from?: ReturnType<typeof source>) => {
    const check = beginJobCheck("Move a wrapped shirt from a shelf", page, undefined, undefined, undefined, from);
    await check.finish({ advice: { kind: "pick_and_place", question: null } });
    return check.id;
  };
  const id = await submit("home", source());
  await submit("video", source());
  const qa = await submit("post", source({ tags: { ...visit.tags, campaign: "fullshift_qa_20261222" }, checkAdNotice: undefined }));
  const { staffQaCookie } = await import("../utils/staffQa");
  const signedQa = await submit("post", source({}, "", "fs_staff_qa=" + staffQaCookie(Date.now() + 60_000)));
  await submit("home");
  expect(state.docs.get("privateJobChecks/" + qa)).toMatchObject({ internalTest: true });
  const archive = state.docs.get("privateJobChecks/" + id)!;
  expect(JSON.stringify(archive)).not.toContain(shelfAd);
  expect(Object.keys(state.docs.get("privateJobCheckAds/" + id)!).sort()).toEqual(["ad", "expires_at", "notice"]);
  const rows = await post("staff/checks", {}, "reviewer");
  expect(rows.body.rows).toContainEqual(expect.objectContaining({ id, ad: shelfAd }));
  expect(rows.body.rows).toContainEqual(expect.objectContaining({ id: signedQa, internalTest: true, ad: shelfAd }));
  expect(rows.raw).not.toMatch(/wrapped shirt|visitor|session|@/);
  const input = { days: 7, includeAds: true };
  expect((await post("staff/activity", input, "company")).status).toBe(403);
  expect((await post("staff/activity", { ...input, days: 60 }, "reviewer")).status).toBe(400);
  const totals = await post("staff/activity", input, "reviewer");
  expect(totals.body).toMatchObject({ checks: 2, verified: 0, qualified: 0 });
  expect(totals.body.ads).toContainEqual({ ad: shelfAd, checks: 1, waitlisted: 0, verified: 0, qualified: 0 });
  expect((await post("staff/check-test", { id, internalTest: true }, "company")).status).toBe(403);
  expect((await post("staff/check-test", { id, internalTest: true }, "reviewer")).status).toBe(200);
  const hidden = await post("staff/activity", input, "reviewer");
  expect(hidden.body.checks).toBe(1);
  expect(hidden.body.ads).toContainEqual(expect.objectContaining({ ad: shelfAd, checks: 0 }));
  expect((await post("staff/check-test", { id, internalTest: false }, "reviewer")).status).toBe(200);
  expect((await post("staff/activity", input, "reviewer")).body.checks).toBe(2);
  state.docs.set("privateJobChecks/" + id, { ...archive, startedAt: Date.now() - 31 * DAY });
  expect((await post("staff/checks", {}, "reviewer")).body.rows.find((r: { id: string }) => r.id === id)).not.toHaveProperty("ad");
});

it("carries QA from a private signup to first verification, review and acquisition totals", async () => {
  const { verifyForEditing } = await import("../utils/taskUpdates");
  const { jobActivity } = await import("../utils/jobActivity");
  const verified = vi.fn();
  await requestUpdate(request, "qa", true);
  expect(record()[1].internalTest).toBe(true);
  await verifyForEditing(request, code(), verified);
  expect(verified).toHaveBeenCalledWith(expect.any(String), expect.any(Number), true);
  expect(record()[1]).toMatchObject({ status: "verified", internalTest: true, qualification: { stage: "excluded", reason: "test" } });
  expect((await reviewUpdates({})).rows[0]?.qualification?.reason).toBe("test");
  expect(await jobActivity(7, false, Date.now() + 1)).toMatchObject({ verified: 0, qualified: 0 });
});

const waitlist: UpdateRequest = { ...request, consent: WAITLIST_VERSION, city: "Fort Worth", details: { role: "team", notes: "Fragile cartons" } };
const editLink = () => mail().match(/#edit-updates=([a-f0-9]{40}\.[a-f0-9]{64})/)![1];
const unsubscribe = () => mail().match(/stop code:\n([a-f0-9]{40}\.[a-f0-9]{64})/)![1];

it("enforces the one-step scope and screens the entire task before a waitlist save", async () => {
  expect(WAITLIST_VERSION).toBe("task-waitlist-2026-12-23.v2");
  expect(WAITLIST_CONSENT).toBe("When you sign up, Fullshift staff can review this request and email you about matches, questions and robot progress for this job. Companies won’t see your request. Stop and delete anytime.");
  for (const patch of [{ consent: undefined }, { consent: UPDATE_VERSION }, { task: "Use the carton at 111 Main Street." },
    { email: "broken" }, { email: "yes@bad" }, { role: "team" }, { roundup: true }, { criterion: { barrier: "coverage" }, state: undefined }]) {
    expect((await post("waitlist", {request:{ ...waitlist, ...patch }})).status).toBe(400);
  }
  expect((await post("request", waitlist)).status).toBe(400);
  expect((await post("waitlist", {request:waitlist, reviewPermission: true})).status).toBe(400);
  expect(record()).toBeUndefined();
});

it("creates one active waitlist request, protects existing answers and keeps staff review separate from inbox proof", async () => {
  const signup = await post("waitlist", { request: waitlist });
  expect(signup.status, signup.raw).toBe(202);
  expect(signup.body).toEqual({ok:true,editToken:expect.stringMatching(/^[a-f0-9]{40}\.[a-f0-9]{64}$/)});
  const [path,row] = record();
  expect(row).toMatchObject({status:"waitlisted",version:WAITLIST_VERSION,waitlistedAt:expect.any(Number)});
  expect(row).not.toHaveProperty("verifiedAt");
  expect(row).not.toHaveProperty("firstVerifiedAt");
  expect(row).not.toHaveProperty("code");
  expect(JSON.stringify(row)).not.toContain(waitlist.email);
  expect(JSON.stringify(row)).not.toContain(waitlist.task);
  expect(JSON.stringify(row)).not.toContain(signup.body.editToken);
  const originalMail = mail();
  expect(originalMail).toContain("Unsubscribe");
  expect(originalMail).not.toMatch(/Fragile cartons|Stack sealed cases|Fort Worth|Enter \d{6}/);
  const duplicate = await post("waitlist", {request:{...waitlist, email:waitlist.email.toUpperCase(), task:"Stack SEALED cases!", city:"Austin",roundup:ROUNDUP_VERSION}});
  expect(duplicate.status).toBe(202);
  expect(duplicate.raw.length).toBe(signup.raw.length);
  expect(duplicate.body.editToken).not.toBe(signup.body.editToken);
  expect((await post("details",{token:duplicate.body.editToken,city:"Austin"})).status).toBe(409);
  expect((await post("request",request)).status).toBe(202);
  expect(state.docs.get(path)).toEqual(row);
  expect(mail()).toEqual(originalMail);
  expect((await post("details",{token:signup.body.editToken,city:"Dallas",details:{role:"responsible"}})).status).toBe(200);
  const rows = (await reviewUpdates({})).rows;
  expect(rows).toHaveLength(1);
  expect(rows[0]).toMatchObject({city:"Dallas",waitlistedAt:row.waitlistedAt,details:{role:"responsible"}});
  expect(rows[0]).not.toHaveProperty("verifiedAt");
  expect(rows[0].email).toBe(waitlist.email);
  const { jobActivity } = await import("../utils/jobActivity");
  expect(await jobActivity(7,false,Date.now()+1)).toMatchObject({waitlisted:1,verified:0});
  expect((await post("saved",{token:unsubscribe()})).body).toEqual({verified:false,waitlisted:true,until:Number(row.waitlistedAt)+365*86400000});
  const readers = [];
  for await (const item of monthlyRoboticsReaders()) readers.push(item);
  expect(readers).toHaveLength(0);
  expect(sendEmail).not.toHaveBeenCalled();
});

it("keeps a signup under the earlier notice active, counted and limited to match emails", async () => {
  const earlier = { ...waitlist, consent: "task-waitlist-2026-12-23.v1" as const };
  expect((await post("waitlist", { request: earlier })).status).toBe(202);
  expect(record()[1]).toMatchObject({ status: "waitlisted", version: "task-waitlist-2026-12-23.v1" });
  expect((await reviewUpdates({})).rows).toEqual([expect.objectContaining({ matchesOnly: true })]);
  const { jobActivity } = await import("../utils/jobActivity");
  expect(await jobActivity(7, false, Date.now() + 1)).toMatchObject({ waitlisted: 1 });
  // Signing up again for the same job never widens what they agreed to.
  expect((await post("waitlist", { request: waitlist })).status).toBe(202);
  expect(record()[1]).toMatchObject({ version: "task-waitlist-2026-12-23.v1" });
  state.docs.clear();
  expect((await post("waitlist", { request: waitlist })).status).toBe(202);
  expect((await reviewUpdates({})).rows[0]).not.toHaveProperty("matchesOnly");
});

it("grants one inbox exchange, rotates editing authority and revokes every path on stop", async () => {
  const original = (await post("waitlist",{request:{...waitlist,roundup:ROUNDUP_VERSION}})).body.editToken;
  const token = editLink(), stop = unsubscribe();
  expect((await post("open-edit",{token:stop})).status).toBe(404);
  expect((await post("open-edit",{token:original})).status).toBe(404);
  const access = await post("open-edit",{token});
  expect(access.status).toBe(200);
  expect(access.body).toMatchObject({task:waitlist.task,details:waitlist.details,city:waitlist.city});
  expect(access.raw).not.toContain(request.email);
  expect((await post("open-edit",{token})).status).toBe(404);
  expect((await post("details",{token:original,city:"Austin"})).status).toBe(409);
  const changed = {token:access.body.editToken,city:"Houston",state:"TX",details:{notes:"No crushed cases"}};
  expect((await post("details",{...changed,email:"new@example.com"})).status).toBe(400);
  expect((await post("details",changed)).status).toBe(200);
  const readers = [];
  for await (const item of monthlyRoboticsReaders()) readers.push(item.email);
  expect(readers).toEqual([waitlist.email]);
  expect((await post("stop-roundup",{token:stop})).status).toBe(200);
  expect((await post("saved",{token:stop})).body.roundup).toBeUndefined();
  expect((await post("manage-link",{token:stop})).status).toBe(202);
  const fresh = editLink();
  expect(fresh).not.toEqual(token);
  expect((await post("open-edit",{token:fresh})).body).toMatchObject({city:"Houston",details:changed.details});
  expect((await post("manage-link",{token:stop})).status).toBe(202);
  const last = editLink();
  expect((await post("stop",{token:stop})).status).toBe(200);
  expect((await post("open-edit",{token:last})).status).toBe(404);
  expect((await post("details",changed)).status).toBe(409);
  expect(record()).toBeUndefined();
});

it("expires same-tab editing at 30 minutes and inbox links at 24 hours without losing the waitlist signup", async () => {
  const result = await post("waitlist",{request:waitlist});
  const now = Date.now(), token=editLink();
  const clock=vi.spyOn(Date,"now").mockReturnValue(now+1800001);
  try {
    const {openEditLink,editMatch} = await import("../utils/taskUpdates");
    expect(await editMatch(result.body.editToken,{city:"Austin"})).toBe(false);
    clock.mockReturnValue(now+86400001);
    expect(await openEditLink(token)).toBeNull();
    expect((await reviewUpdates({})).rows[0].city).toBe("Fort Worth");
    clock.mockReturnValue(now+365*86400000+1);
    expect((await reviewUpdates({})).rows).toHaveLength(0);
  } finally {clock.mockRestore()}
});

it("never re-enrolls suppressed or bounced addresses or overwrites an existing verified subscription", async () => {
  state.docs.set("email_suppressions/"+waitlist.email,{suppressed_scopes:["address_blocked"]});
  const blocked = await post("waitlist",{request:waitlist});
  expect(blocked.status).toBe(202);
  expect(blocked.body.editToken).toHaveLength(105);
  expect(record()).toBeUndefined();
  state.docs.clear();
  await requestUpdate(request,"local");
  expect(await verifyUpdate(request,code())).toBe(true);
  const before = record()[1];
  const response = await post("waitlist",{request:waitlist});
  expect(response.status).toBe(202);
  expect(record()[1]).toEqual(before);
  expect((await post("details",{token:response.body.editToken,city:"Austin"})).status).toBe(409);
});

it.each([
  [undefined, "We’ll email you when we’ve verified a setup that fits."],
  ["setup-clear-table-to-tray", "We’ll check whether this setup fits your job"],
] as const)("confirms the request without a marketplace invitation or private job details · %s", async (setup, expected) => {
  fakeProduction();
  const send = vi.mocked(sendEmail).mockResolvedValue(accepted);
  const signup = await post("waitlist", { request: { ...waitlist, ...(setup ? { setup } : {}) } });
  expect(signup.status).toBe(202);
  await vi.waitFor(() => expect(send).toHaveBeenCalledOnce());
  const { text, html, subject } = send.mock.calls[0][0];
  expect(subject).toBe("Fullshift received your request");
  for (const part of [text, html]) {
    expect(part).toContain(expected);
    expect(part).toContain("Unsubscribe");
    expect(part).not.toMatch(/waitlist|meet the team|robot offers|looking for a provider|Fragile cartons|Stack sealed cases|Fort Worth|setup-clear-table/i);
    if (setup) expect(part).not.toContain("when we’ve verified");
  }
});

it("sends every request email under the Fullshift name, logo and company, with a text part that has no layout marks", async () => {
  fakeProduction();
  const send = vi.mocked(sendEmail).mockResolvedValue(accepted);
  await post("waitlist", { request: waitlist });
  await vi.waitFor(() => expect(send).toHaveBeenCalledTimes(1));
  await requestUpdate({ ...request, task: "Stack open cartons." }, "fake");
  await vi.waitFor(() => expect(send).toHaveBeenCalledTimes(2));
  for (const [letter] of send.mock.calls) {
    expect(letter).toMatchObject({ fromName: "Fullshift", fromEmail: "hello@fullshift.us", replyTo: "hello@fullshift.us" });
    expect(letter.html).toContain("/brand/email-wordmark-");
    expect(letter.html).toContain("Fullshift Robotics · 6801 Burnet Rd");
    expect(letter.text + letter.html).not.toMatch(/\[fine\]|Blueprint/);
  }
  const { text, html } = send.mock.calls[0][0];
  const link = text.match(/https:\S+#edit-updates=\S+/)![0];
  expect(html).toContain(`href="${link}"`);
  expect(html).toContain(">View or edit your answers</a>");
  expect(html).toContain(`href="${text.match(/Unsubscribe from [^\n:]+: (\S+)/)![1]}"`);
  expect(html).toContain(text.match(/stop code:\n(\S+)/)![1]);
  expect(html).not.toMatch(/Fragile cartons|Stack sealed cases|Fort Worth/);
});

it.each(WAITLIST_VERSIONS)("queues only reviewed public terms for new waitlist members, without a link disclosing private text · %s", async consent => {
  await post("waitlist", { request: { ...waitlist, consent, criterion: { barrier: "pace", minimum: { value: 193, unit: "good_units_hour" } } } });
  const id = record()[0].split("/")[1];
  publish();
  const change = { offer: slug, proof: { goodUnitsPerHour: 220, source: "https://fixture.example/run" } };
  const preview = await reviewChange(id,change);
  expect(preview?.text).toContain("Example Robotics");
  expect(preview?.text).not.toContain("Private review link");
  expect(await reviewChange(id,change,preview!.preview,"staff")).toBeTruthy();
  expect(mail()).not.toMatch(/#review-match|Fragile cartons|Stack sealed|193 good units|covering TX/);
  expect(mail()).toContain("220 good units");
  expect(mail()).toContain("Unsubscribe");
  expect(await reviewChange(id,change)).toBeNull();
});

it("counts the first consented save once in the correct ad and keeps invalid delivery separate", async () => {
  fakeProduction();
  vi.stubEnv("FULLSHIFT_ANALYTICS","on");
  const send = vi.mocked(sendEmail).mockResolvedValue({...retry,failure:"permanent"});
  const {packingAd, REVIEW_PERMISSION} = await import("../../client/src/lib/paidSource");
  const context = JSON.stringify({analytics:true,marketing:true,replay:false,page:"post",
    visitor:"1bbf6880-99f2-4937-9ac1-ec953bc965c6", session:"440367a2-6c14-4d6b-bcad-33eef70163c1",
    device:"mobile",returning:false,tags:{source:"ig",medium:"paid_social",ad:packingAd}});
  for (let attempt=0;attempt<2;attempt++){
    const res=await fetch(base+"/api/task-updates/waitlist",{method:"POST",headers:{
      "Content-Type":"application/json",cookie:"csrf_token=test","x-csrf-token":"test","x-forwarded-for":"192.0.2."+network,
      "x-fullshift-visit":context},body:JSON.stringify({request:waitlist,reviewPermission:REVIEW_PERMISSION})});
    expect(res.status).toBe(202);
    expect(res.headers.get("x-fullshift-conversion")).toBeNull();
    await res.arrayBuffer();
  }
  expect(send).toHaveBeenCalledOnce();
  expect(record()[1].welcomeFailed).toBe(true);
  const {readMeasurementRange}=await import("../utils/measurement");
  const now=Date.now()+1;
  const sample=await readMeasurementRange(now-60000,now);
  expect(sample.events).toHaveLength(1);
  expect(sample.events[0]).toMatchObject({name:"waitlist_joined",reviewPermission:REVIEW_PERMISSION,cityProvided:true,at:record()[1].waitlistedAt});
  expect(JSON.stringify(sample)).not.toMatch(/private@example|Stack sealed|Fort Worth|Fragile cartons/);
  const {jobActivity}=await import("../utils/jobActivity");
  const result=await jobActivity(7,true,now);
  expect(result.ads?.find(a=>a.ad===packingAd)).toMatchObject({waitlisted:1,verified:0});
});

it("credits each of the four source IDs independently and keeps unmeasured requests out of ad reporting", async () => {
  fakeProduction();
  vi.stubEnv("FULLSHIFT_ANALYTICS", "on");
  vi.mocked(sendEmail).mockResolvedValue(accepted);
  const { adRegistry } = await import("../../client/src/lib/paidSource");
  for (const { id } of adRegistry) {
    // Each entry is a fresh visit. A session keeps the first paid source it saw.
    const visit = { analytics: true, marketing: false, replay: false, page: "home",
      visitor: crypto.randomUUID(), session: crypto.randomUUID(),
      device: "mobile", returning: false, tags: { source: "ig", medium: "paid_social", ad: id } };
    const res = await fetch(base + "/api/task-updates/waitlist", { method: "POST", headers: {
      "Content-Type": "application/json", cookie: "csrf_token=test", "x-csrf-token": "test", "x-forwarded-for": "192.0.2." + network,
      "x-fullshift-visit": JSON.stringify(visit) }, body: JSON.stringify({ request: { ...waitlist, email: "test" + id + "@example.test" } }) });
    expect(res.status).toBe(202);
    await res.arrayBuffer();
  }
  expect((await post("waitlist", { request: waitlist })).status).toBe(202);
  const { jobActivity } = await import("../utils/jobActivity");
  const report = await jobActivity(7, true, Date.now() + 1);
  expect(report.waitlisted).toBe(5);
  for (const { id } of adRegistry) {
    expect(report.ads?.find(row => row.ad === id)).toMatchObject({ waitlisted: 1, verified: 0 });
  }
  expect([...state.docs.keys()].filter(key => key.startsWith("privateTaskUpdates/"))).toHaveLength(5);
});

// Research exercises use the in-memory database and test mailbox only.
const { PROGRESS_VERSION } = await import("../../client/src/lib/taskUpdates");
const { researchSources, scan, readWatch } = await import("../utils/weeklyResearch");
const { sharedFakeFirestore: researchDb } = await import("./helpers/fake-firestore");
const { researchDesk, reviewReport } = await import("../utils/taskUpdates");
const researchTime = Date.parse("2027-02-02T19:00:00Z");
const member = { ...waitlist, progress: PROGRESS_VERSION, roundup: ROUNDUP_VERSION };
async function sourceChange() {
  const base = await readWatch(researchDb as unknown as FirebaseFirestore.Firestore);
  const io = (html: string) => async (url: string) => new Response("<p>Robots in factories.</p>" +
    (url === "https://tutorintelligence.com/" ? html : ""));
  const old = await scan(base, researchTime-14*86400000,io(""));
  const latest = await scan(old,researchTime-7*86400000,io("<p>Robot demo of stacking mixed cases up to 800 per hour.</p>"));
  const current = await scan(latest,researchTime,io("<p>Robot demo of stacking mixed cases up to 800 per hour.</p>"));
  expect(current.signals).toHaveLength(1);
  state.docs.set("capabilityResearch/weekly",current);
  return {id:current.signals[0].id,decision:"demo",kind:"palletizing",action:0,published:"2027-01-24",verified:true};
}

it("limits research review to staff and rechecks progress consent on approval", async () => {
  const clock = vi.spyOn(Date,"now").mockReturnValue(researchTime-20*86400000);
  try {
    expect((await post("waitlist",{request:{...member,progress:true}})).status).toBe(400);
    expect((await post("waitlist",{request:{...member,consent:"task-waitlist-2026-12-23.v1"}})).status).toBe(400);
    expect((await post("request",{...member,consent:UPDATE_VERSION})).status).toBe(400);
    const signup = (await post("waitlist",{request:member})).body;
    expect(mail()).toContain("Reply reference");
    expect(mail()).not.toMatch(/Do you manage|your role|your city/i);
    const stop = unsubscribe();
    const ruling = await sourceChange();
    clock.mockReturnValue(researchTime);
    expect((await post("staff/research",{})).status).toBe(401);
    expect((await post("staff/ruling",ruling,"company")).status).toBe(403);
    expect((await post("staff/ruling",{...ruling,verified:false},"staff")).status).toBe(400);
    expect((await post("staff/ruling",ruling,"staff")).status).toBe(204);
    const board = await post("staff/research",{},"staff");
    expect(board.raw).not.toContain(member.email);
    expect(board.body.groups[0]).toMatchObject({requests:1,opted:1});
    const {id,choice} = board.body.drafts[0];
    const result = await post("staff/research-preview",{id,choice},"staff");
    expect(result.body.text).toContain("different sizes");
    expect(result.raw).not.toMatch(/Fort Worth|Fragile cartons|Stack sealed|800 per hour|private@example/);
    const approve={id,choice,preview:result.body.preview,reviewed:true};
    expect((await post("staff/research-approve",{...approve,reviewed:false},"staff")).status).toBe(400);
    expect((await post("staff/research-approve",{...approve,preview:"0".repeat(64)},"staff")).status).toBe(409);
    expect((await post("stop-progress",{token:signup.editToken})).status).toBe(400);
    expect((await post("stop-progress",{token:stop})).status).toBe(200);
    expect((await post("staff/research-approve",approve,"staff")).status).toBe(409);
    expect((await post("saved",{token:stop})).body).toMatchObject({roundup:ROUNDUP_VERSION});
    expect((await researchDesk()).drafts).toHaveLength(0);
    expect(sendEmail).not.toHaveBeenCalled();
  } finally {clock.mockRestore()}
});

it("creates one monthly issue per mailbox and one progress update per task, then honors withdrawals", async () => {
  const clock = vi.spyOn(Date,"now").mockReturnValue(researchTime-20*86400000);
  try {
    await post("waitlist",{request:member});
    const id = record()[0].split("/")[1];
    await post("waitlist",{request:{...waitlist,task:"Load machine parts.",kind:"machine_tending",roundup:ROUNDUP_VERSION}});
    const ruling = await sourceChange();
    clock.mockReturnValue(researchTime-5*86400000);
    expect((await post("staff/ruling",ruling,"staff")).status).toBe(204);
    clock.mockReturnValue(researchTime);
    const board = await researchDesk();
    expect(board.drafts).toHaveLength(2);
    for (const item of board.drafts) {
      const draft = await reviewReport(item.id,item.choice);
      expect(draft).toBeTruthy();
      expect(await reviewReport(item.id,item.choice,{preview:draft!.preview,reviewer:"staff"})).toBeTruthy();
      expect(await reviewReport(item.id,item.choice)).toBeUndefined();
      const letter = state.docs.get("privateTaskUpdateTestMail/"+item.id)!;
      expect(letter.text).toContain("Unsubscribe");
      expect(letter.text).not.toMatch(/Fragile|Fort Worth|Stack sealed|800 per hour/);
      expect(String(letter.html)).toContain("Tutor Intelligence");
      if(item.choice.channel==="progress") expect(letter.text).toContain("#edit-updates=");
      else expect(letter.text).not.toContain("#edit-updates=");
    }
    expect(await reviewReport(id,{channel:"roundup",month:board.month})).toBeUndefined();
    expect((await researchDesk()).metrics).toMatchObject({progress:1,roundup:1,matches:0});
    expect((await researchDesk()).drafts).toHaveLength(0);
    expect(sendEmail).not.toHaveBeenCalled();
  } finally {clock.mockRestore()}
});

it("holds a draft after source withdrawal or changed job and rejects staff and provider impersonation",async()=>{
  const clock=vi.spyOn(Date,"now").mockReturnValue(researchTime-20*86400000);
  try {
    await post("waitlist",{request:member});
    const edit = editLink();
    const ruling=await sourceChange();
    clock.mockReturnValue(researchTime-20*86400000+1000);
    const open=(await post("open-edit",{token:edit})).body;
    clock.mockReturnValue(researchTime);
    await post("staff/ruling",ruling,"staff");
    const {id,choice}=(await researchDesk()).drafts[0];
    const draft=await reviewReport(id,choice);
    const approval={preview:draft!.preview,reviewer:"staff"};
    clock.mockReturnValue(researchTime-20*86400000+2000);
    expect((await post("details",{token:open.editToken,state:"CA"})).status).toBe(200);
    clock.mockReturnValue(researchTime);
    expect(await reviewReport(id,choice,approval)).toBeUndefined();
    const refreshed=await reviewReport(id,choice);
    expect(refreshed).toBeTruthy();
    await post("staff/ruling",{id:ruling.id,decision:"dismiss"},"staff");
    expect(await reviewReport(id,choice,{...approval,preview:refreshed!.preview})).toBeUndefined();
    expect((await researchDesk()).drafts).toHaveLength(0);
    expect(sendEmail).not.toHaveBeenCalled();
  } finally {clock.mockRestore()}
});

it("requires an inbox click and a current provider offer, then only confirmed milestones in order",async()=>{
  const receipt=(await post("waitlist",{request:waitlist})).body;
  const id=record()[0].split("/")[1];
  publish();
  const change={offer:slug};
  const draft=await reviewChange(id,change);
  await reviewChange(id,change,draft!.preview,"staff");
  const content=mail();
  const access=(await post("open-edit",{token:editLink()})).body;
  expect(access.offer.company).toBe("Example Robotics");
  const press={requestIntroduction:true,token:access.editToken,version:access.offer.version};
  expect((await post("introduction",{...press,token:receipt.editToken})).status).toBe(409);
  expect((await post("introduction",{...press,requestIntroduction:false})).status).toBe(400);
  expect((await post("introduction",press)).status).toBe(200);
  expect((await post("introduction",press)).status).toBe(409);
  const first=(await researchDesk()).cases[0];
  const mark={id,version:first.version,confirmed:true};
  expect((await post("staff/milestone",{...mark,stage:"pilot"},"staff")).status).toBe(409);
  for (const stage of ["accepted","introduced","pilot","deployed"]) {
    const {version}=(await researchDesk()).cases[0];
    expect((await post("staff/milestone",{...mark,version,stage},"staff")).status).toBe(204);
  }
  expect((await researchDesk()).metrics).toMatchObject({requested:1,accepted:1,introduced:1,pilot:1,deployed:1,returns:1});
  expect(mail()).toBe(content);
  expect((await post("stop",{token:unsubscribe()})).status).toBe(200);
  expect((await researchDesk()).cases).toHaveLength(0);
  expect(sendEmail).not.toHaveBeenCalled();
});

it("cancels previously approved research if permission changes while the mock transport waits", async () => {
  const clock = vi.spyOn(Date,"now").mockReturnValue(researchTime-20*86400000);
  try {
    await post("waitlist",{request:member});
    const stop = unsubscribe();
    const ruling=await sourceChange();
    clock.mockReturnValue(researchTime);
    await post("staff/ruling",ruling,"staff");
    const {id,choice}=(await researchDesk()).drafts[0];
    const draft=await reviewReport(id,choice);
    expect(draft!.html).toContain("/brand/notes/stacking.png");
    expect(draft!.html).not.toMatch(/href=|#edit-updates|Fort Worth/);
    fakeProduction();
    expect(await reviewReport(id,choice,{preview:draft!.preview,reviewer:"staff"})).toBeUndefined();
    vi.stubEnv("FULLSHIFT_RESEARCH_MAIL","1");
    const {stopProgress}=await import("../utils/taskUpdates");
    let checked = false;
    vi.mocked(sendEmail).mockImplementationOnce(async options => {
      expect(await options.privateRecipient!()).toBe(true);
      expect(await stopProgress(stop)).toBe(true);
      expect(await options.privateRecipient!()).toBe(false);
      checked = true;
      return {...retry, failure:"permanent"};
    });
    await reviewReport(id,choice,{preview:draft!.preview,reviewer:"staff"});
    await vi.waitFor(() => expect(checked).toBe(true));
    expect((await researchDesk()).metrics.progress).toBe(0);
  } finally {clock.mockRestore()}
});

it("pauses waitlist mail without queuing a welcome or giving a duplicate control over the first signup", async () => {
  fakeProduction();
  vi.stubEnv("FULLSHIFT_WEEKLY_RESEARCH", "1");
  vi.stubEnv("FULLSHIFT_RESEARCH_MAIL", "1");
  vi.stubEnv("FULLSHIFT_TASK_MAIL_PAUSED", "1");
  vi.stubEnv("RESEND_API_KEY", "");
  const signup = await post("waitlist", { request: waitlist });
  expect(signup.body).toMatchObject({ok:true, mailPaused:true});
  const token = signup.body.editToken;
  const [path,row] = record();
  for (const field of ["delivery","deliverAt","manage"]) expect(row).not.toHaveProperty(field);
  expect((await post("details",{token, city:"Dallas"})).status).toBe(200);
  const other = await post("waitlist", { request: waitlist });
  expect(other.body).toMatchObject({ok:true, mailPaused:true});
  expect((await post("withdraw-new", {token:other.body.editToken})).status).toBe(409);
  expect((await post("manage-link", {token})).status).toBe(503);
  await expect(requestUpdate(request, "192.0.2.11")).rejects.toThrow("Mail unavailable");
  expect(state.docs.has(path)).toBe(true);
  vi.stubEnv("FULLSHIFT_TASK_MAIL_PAUSED", "0");
  await deliverOne(path.split("/")[1]);
  expect(sendEmail).not.toHaveBeenCalled();
  expect((await post("withdraw-new", {token})).status).toBe(200);
  expect(state.docs.has(path)).toBe(false);
  expect((await post("withdraw-new", {token})).status).toBe(409);
});

it("blocks an existing retry and rejects expired and inbox-based deletion leases", async () => {
  const {body:{editToken:token}} = await post("waitlist", {request: waitlist});
  const [key, row] = record();
  fakeProduction();
  vi.stubEnv("FULLSHIFT_WEEKLY_RESEARCH", "1");
  vi.stubEnv("FULLSHIFT_TASK_MAIL_PAUSED", "");
  state.docs.set(key, {...row, edit:{...row.edit, inbox:true}, delivery:{key:"held"}, deliverAt:Date.now()});
  await deliverOne(key.split("/")[1]);
  expect(record()[1].delivery).toEqual({key:"held"});
  expect(sendEmail).not.toHaveBeenCalled();
  expect((await post("withdraw-new", {token})).status).toBe(409);
  state.docs.set(key, {...row, edit:{...row.edit, until: Date.now()-1}});
  expect((await post("withdraw-new", {token})).status).toBe(409);
  expect(state.docs.has(key)).toBe(true);
});

it("requires staff for imports, then separate evidence and individual email approvals",async()=>{
  const clock=vi.spyOn(Date,"now").mockReturnValue(researchTime-20*86400000);
  try {
    await post("waitlist",{request:member});
    clock.mockReturnValue(researchTime);
    const row={company:"Example Robotics", published:"2027-02-01",kind:"palletizing",
      url:"https://demo.fixture.org/news/stacking",summary:"Mixed cases stacked. Unconfirmed rates claimed."};
    const batch={origin:"Codex",rows:[row]};
    const route="staff/research-import";
    expect((await post(route,batch)).status).toBe(401);
    expect((await post(route,batch,"company")).status).toBe(403);
    expect((await post(route,{...batch,rows:[row,{...row,url:"https://localhost"}]},"staff")).body)
      .toMatchObject({error:"invalid",row:2,field:"url"});
    expect((await researchDesk()).signals).toHaveLength(0);
    expect((await post(route,batch,"staff")).body).toEqual({added:1,duplicates:0});
    const desk=await researchDesk();
    expect(desk.drafts).toHaveLength(0);
    const ruling={id:desk.signals[0].id,kind:row.kind,published:row.published,decision:"demo",action:0,verified:true};
    expect((await post("staff/ruling",ruling,"staff")).status).toBe(204);
    const {id,choice}=(await researchDesk()).drafts[0];
    const draft=await post("staff/research-preview",{id,choice},"staff");
    expect(draft.body.text).toContain(row.url);
    expect(draft.body.text).not.toContain(row.summary);
    expect(draft.body.text).not.toContain(member.email);
    fakeProduction();
    vi.stubEnv("FULLSHIFT_WEEKLY_RESEARCH","1");
    vi.stubEnv("FULLSHIFT_TASK_MAIL_PAUSED","0");
    vi.stubEnv("FULLSHIFT_RESEARCH_MAIL","1");
    expect((await researchDesk()).delivery).toBe("live");
    const approve={id,choice,preview:draft.body.preview,reviewed:true};
    expect((await post("staff/research-approve",{...approve,reviewed:false},"staff")).status).toBe(400);
    expect((await post("staff/ruling",{id:ruling.id,decision:"dismiss"},"staff")).status).toBe(204);
    expect((await post("staff/research-approve",approve,"staff")).status).toBe(409);
    expect(sendEmail).not.toHaveBeenCalled();
  } finally {clock.mockRestore()}
});

const person = (n: number) => ({ ...waitlist, email: `person${n}@example.test` });
const rows = () => [...state.docs.entries()].filter(([key]) => key.startsWith("privateTaskUpdates/")) as [string, any][];

it("saves a signup when the day's email allowance is used up, tells staff once, and sends the welcome the next day", async () => {
  const { joinWaitlist, openEditLink } = await import("../utils/taskUpdates");
  for (let n = 0; n < 100; n++) await joinWaitlist(person(n), "198.51.100." + (n % 40), false);
  const before = new Set(rows().map(([key]) => key));
  const midnight = Date.parse(new Date().toISOString().slice(0, 10)) + 86400000;
  for (const n of [100, 101]) {
    expect(await joinWaitlist(person(n), "203.0.113.9", false)).toMatchObject({ limited: false, joined: expect.any(Object) });
  }
  const held = rows().filter(([key]) => !before.has(key));
  expect(held).toHaveLength(2);
  const [path, row] = held[0], id = path.split("/")[1];
  expect(row.deliverAt).toBeGreaterThanOrEqual(midnight);
  expect(state.docs.has("privateTaskUpdateTestMail/" + id)).toBe(false);
  expect(sendRateLimitedOpsAlert).toHaveBeenCalledTimes(1);
  expect(String(vi.mocked(sendRateLimitedOpsAlert).mock.calls[0][1])).not.toContain("@");
  const clock = vi.spyOn(Date, "now").mockReturnValue(row.deliverAt + 60_000);
  try {
    await deliverOne(id);
    const token = String(state.docs.get("privateTaskUpdateTestMail/" + id)!.text).match(/#edit-updates=(\S+)/)![1];
    expect(await openEditLink(token)).toMatchObject({ task: waitlist.task });
  } finally { clock.mockRestore(); }
});

it("does not spend the email allowance while private mail is paused", async () => {
  const { joinWaitlist } = await import("../utils/taskUpdates");
  fakeProduction();
  vi.stubEnv("FULLSHIFT_TASK_MAIL_PAUSED", "1");
  for (let n = 0; n < 101; n++) await joinWaitlist(person(n), "198.51.100." + (n % 40), false);
  expect(rows()).toHaveLength(101);
});

it("says when to come back once one network has used its signups for the day", async () => {
  const { joinWaitlist } = await import("../utils/taskUpdates");
  for (let n = 0; n < 30; n++) await joinWaitlist(person(n), "192.0.2." + network, false);
  const response = await fetch(base + "/api/task-updates/waitlist", { method: "POST",
    headers: { "X-Forwarded-For": "192.0.2." + network, "Content-Type": "application/json", cookie: "csrf_token=test", "x-csrf-token": "test" },
    body: JSON.stringify({ request: person(30) }) });
  expect(response.status).toBe(429);
  expect(await response.json()).toEqual({ ok: false, code: "network_limit" });
  expect(Number(response.headers.get("retry-after"))).toBeGreaterThan(0);
  expect(rows()).toHaveLength(30);
  // Only the limit on everyone says so.
  const { consumeDailyCaps } = await import("../utils/durableDailyCaps");
  await consumeDailyCaps({ scope: "private_task", failClosed: true, amount: 470, caps: [{ name: "task_waitlist_global", limit: 500 }] });
  expect(await joinWaitlist(person(31), "203.0.113.9", false)).toMatchObject({ limited: true, network: false });
});

/** Run the queued retries as the worker would, until the letter is sent or given up. */
async function retryUntilDropped(id: string, clock: ReturnType<typeof vi.spyOn>) {
  const path = "privateTaskUpdates/" + id;
  for (let i = 0; i < 40; i++) {
    const row = state.docs.get(path) as any;
    if (!row.delivery) return;
    clock.mockReturnValue(Math.max(Date.now(), row.deliverAt));
    await deliverOne(id);
  }
  throw new Error("still queued");
}

it("keeps trying a welcome for hours, and a repeat signup sends it again after it was given up", async () => {
  fakeProduction();
  const { joinWaitlist, openEditLink } = await import("../utils/taskUpdates");
  const send = vi.mocked(sendEmail).mockResolvedValue(retry);
  const start = Date.now();
  await joinWaitlist(waitlist, "198.51.100.1", false);
  await vi.waitFor(() => expect(record()[1].delivery).toMatchObject({ attempts: 1 }));
  await vi.waitFor(() => expect(record()[1].deliverAt).toBeGreaterThan(start));
  const id = record()[0].split("/")[1];
  const clock = vi.spyOn(Date, "now").mockReturnValue(start);
  try {
    await retryUntilDropped(id, clock);
    expect(Date.now() - start).toBeGreaterThan(6 * 3600000);
    expect(Date.now() - start).toBeLessThan(23 * 3600000);
    expect(new Set(send.mock.calls.map(([mail]) => mail.idempotencyKey)).size).toBe(1);
    expect(record()[1].welcomeFailed).toBe(true);
    send.mockReset();
    send.mockResolvedValue(accepted);
    expect((await joinWaitlist(waitlist, "198.51.100.1", false)).joined).toBeUndefined();
    await vi.waitFor(() => expect(record()[1].delivery).toBeUndefined());
    expect(send).toHaveBeenCalledOnce();
    expect(record()[1].welcomeFailed).toBeFalsy();
    const token = send.mock.calls[0][0].text.match(/#edit-updates=(\S+)/)![1];
    // The link lasts a day from when it was sent, not from when the person signed up.
    clock.mockReturnValue(Date.now() + 23 * 3600000);
    expect(await openEditLink(token)).not.toBeNull();
  } finally { clock.mockRestore(); }
});

it("lets an offer that did arrive be accepted after the welcome failed", async () => {
  await post("waitlist", { request: waitlist });
  const [path, row] = record(), id = path.split("/")[1];
  const { manage, ...unwelcomed } = row;
  state.docs.set(path, { ...unwelcomed, welcomeFailed: true });
  publish();
  const draft = await reviewChange(id, { offer: slug });
  await reviewChange(id, { offer: slug }, draft!.preview, "staff");
  expect(record()[1].welcomeFailed).toBeFalsy();
  state.docs.set(path, { ...record()[1], welcomeFailed: true });
  const access = (await post("open-edit", { token: editLink() })).body;
  expect(record()[1].welcomeFailed).toBeFalsy();
  expect((await post("introduction", { requestIntroduction: true, token: access.editToken, version: access.offer.version })).status).toBe(200);
});

/** A waitlisted request with one delivered offer, opened from its inbox link. */
async function offered(signup: UpdateRequest = { ...waitlist, details: { notes: "Fragile cartons" } }) {
  await post("waitlist", { request: signup });
  const id = record()[0].split("/")[1];
  publish();
  const draft = await reviewChange(id, { offer: slug });
  await reviewChange(id, { offer: slug }, draft!.preview, "staff");
  const access = (await post("open-edit", { token: editLink() })).body;
  const answers = { token: access.editToken, city: access.city, state: access.state,
    criterion: access.criterion, details: access.details };
  return { id, access, answers };
}
const press = (access: any) => post("introduction", { requestIntroduction: true, token: access.editToken, version: access.offer.version });

it("changes nothing when the same answers are saved again", async () => {
  const { id, access, answers } = await offered();
  const { qualifyUpdate } = await import("../utils/taskUpdates");
  const [{ version }] = (await reviewUpdates({})).rows;
  expect(await qualifyUpdate(id, version, { stage: "qualified", reason: "confirmed", responsibility: "confirmed",
    evidence: ["item", "recurring", "volume", "workflow"], facility: "FS-1111222233334444", mechanism: "arm",
    gain: "plan", horizon: "near", constraintsChecked: true })).toBeTruthy();
  const before = record()[1];
  const saved = await post("details", answers);
  expect(saved.body).toEqual({ ok: true, changed: false });
  expect(record()[1]).toEqual(before);
  expect((await press(access)).status).toBe(200);
});

it("lets staff review and send an unanswered offer again after the answers change, and only then", async () => {
  const { id, access, answers } = await offered();
  expect(await reviewChange(id, { offer: slug })).toBeNull();
  const saved = await post("details", { ...answers, details: { notes: "Sturdy cartons" } });
  expect(saved.body).toEqual({ ok: true, changed: true });
  expect((await press(access)).status).toBe(409);
  const draft = await reviewChange(id, { offer: slug });
  expect(draft?.text).toContain("Example Robotics");
  expect(await reviewChange(id, { offer: slug }, draft!.preview, "staff")).toBeTruthy();
  const fresh = (await post("open-edit", { token: editLink() })).body;
  expect(fresh.offer.company).toBe("Example Robotics");
  expect(await reviewChange(id, { offer: slug })).toBeNull();
  expect((await press(fresh)).status).toBe(200);
});

const secondSlug = "c-" + "2".repeat(20);
/** A second company publishes terms for the same kind of job. */
function publishSecond() {
  const email = "contact@second.example";
  const id = createHash("sha256").update(email).digest("hex");
  state.docs.set("robotTeamAccess/" + id, { company: "Second Robotics", name: "Second Person", website: "https://second.example",
    email, partnerRole: "deployment", termsAcceptance: currentTermsAcceptance(), status: "approved", termsAcceptedByUid: "second" });
  state.docs.set("pilotOffers/" + id, {
    publicSlug: secondSlug, statementVersion: PILOT_OFFER_CURRENT_STATEMENT_VERSION, published: true,
    publishedAtIso: new Date().toISOString(), kinds: ["palletizing"],
    limits: { maxKg: null, maxSide: null, minHours: null, states: ["TX"] },
    terms: { sitePays: { kind: "per_item", low: 0.4, high: 0.5 }, siteProvides: [], afterPilot: "per_task" },
  });
}

it("keeps the first offer and its link when a second company's offer is sent", async () => {
  await post("waitlist", { request: waitlist });
  const id = record()[0].split("/")[1];
  publish();
  publishSecond();
  const links: string[] = [];
  for (const offer of [slug, secondSlug]) {
    const draft = await reviewChange(id, { offer });
    expect(await reviewChange(id, { offer }, draft!.preview, "staff")).toBeTruthy();
    links.push(editLink());
  }
  const first = (await post("open-edit", { token: links[0] })).body;
  expect(first.offers.map((offer: any) => offer.company)).toEqual(["Example Robotics", "Second Robotics"]);
  expect((await post("open-edit", { token: links[0] })).status).toBe(404);
  const second = (await post("open-edit", { token: links[1] })).body;
  expect(second.offers).toHaveLength(2);
  const chosen = second.offers[0];
  const introduction = { requestIntroduction: true, token: second.editToken, version: chosen.version };
  expect((await post("introduction", introduction)).status).toBe(200);
  expect((await post("introduction", { ...introduction, version: second.offers[1].version })).status).toBe(409);
  expect((await researchDesk()).cases).toEqual([expect.objectContaining({ company: "Example Robotics", stage: "requested" })]);
});

it("tells the staff channel once when someone asks to meet, and tries again if it could not", async () => {
  const { access } = await offered();
  fakeProduction();
  vi.stubEnv("SLACK_INBOUND_WEBHOOK_URL", "https://hooks.example.test/staff");
  const slack = vi.mocked(sendSlackMessage).mockResolvedValueOnce({ sent: false });
  expect((await press(access)).status).toBe(200);
  await vi.waitFor(() => expect(slack).toHaveBeenCalledTimes(1));
  const [message, webhook] = slack.mock.calls[0];
  expect(webhook).toBe("https://hooks.example.test/staff");
  expect(message).toContain("Example Robotics");
  expect(message).toContain("/admin/jobs");
  expect(message).toMatch(/FS-[0-9A-F]{10}/);
  expect(message).not.toMatch(/private@|Stack sealed|Fort Worth|Fragile|\bTX\b/);
  // Private mail being paused does not hold back a staff notice.
  vi.stubEnv("FULLSHIFT_TASK_MAIL_PAUSED", "1");
  const later = vi.spyOn(Date, "now").mockReturnValue(Date.now() + 3600000);
  vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
  const stopRecovery = startTaskUpdateRecovery();
  try {
    for (let pass = 0; pass < 3; pass++) {
      await vi.advanceTimersByTimeAsync(60_000);
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    expect(slack).toHaveBeenCalledTimes(2);
    expect(slack.mock.calls[1][0]).toBe(message);
    expect(record()[1]).not.toHaveProperty("noticeAt");
    expect(sendEmail).not.toHaveBeenCalled();
  } finally { await stopRecovery(); vi.useRealTimers(); later.mockRestore(); }
});

/** The production test-inbox redirect, armed: private mail cannot go out. */
function armRedirect() {
  vi.stubEnv("BLUEPRINT_EMAIL_TEST_REDIRECT", "test-inbox@example.test");
  vi.stubEnv("BLUEPRINT_EMAIL_TEST_REDIRECT_UNTIL", new Date(Date.now() + 60000).toISOString());
}

it("refuses an approval, with the reason, while private email is off", async () => {
  await post("waitlist", { request: waitlist });
  const id = record()[0].split("/")[1], change = { offer: slug };
  publish();
  const preview = await reviewChange(id, change);
  const before = record()[1];
  fakeProduction();
  armRedirect();
  const refused = await post("staff/send", { id, change, preview: preview!.preview, comparableWork: true }, "reviewer");
  expect(refused).toMatchObject({ status: 503, body: { ok: false, error: "mail_off" } });
  expect(await reviewChange(id, change, preview!.preview, "staff")).toBeNull();
  expect(record()[1]).toEqual(before);
});

it.each([
  ["private email is unavailable", { failure: "transient" as const }, true],
  ["it was withheld at the last moment", { failure: "transient" as const, withheld: true }, false],
])("records no failed offer when %s", async (_why, outcome, queued) => {
  await post("waitlist", { request: waitlist });
  const id = record()[0].split("/")[1], change = { offer: slug };
  publish();
  const preview = await reviewChange(id, change);
  fakeProduction();
  const send = vi.mocked(sendEmail).mockResolvedValue({ sent: false, provider: null, messageId: null, ...outcome });
  await reviewChange(id, change, preview!.preview, "staff");
  await vi.waitFor(() => expect(send).toHaveBeenCalled());
  await new Promise(resolve => setTimeout(resolve, 50));
  expect(Boolean(record()[1].delivery)).toBe(queued);
  const clock = vi.spyOn(Date, "now").mockReturnValue(Date.now());
  try {
    await retryUntilDropped(id, clock);
    clock.mockRestore();
    expect(record()[1]).not.toHaveProperty("failed");
    expect(await reviewChange(id, change)).not.toBeNull();
  } finally { clock.mockRestore(); }
});

it.each(["the worker was down for the rest of the hour", "every try ends the same way"])(
  "gives a second approval its own key and says the first may have arrived when %s", async how => {
  await post("waitlist", { request: waitlist });
  const id = record()[0].split("/")[1], change = { offer: slug };
  publish();
  const preview = await reviewChange(id, change);
  expect(preview).not.toHaveProperty("mayHaveArrived");
  fakeProduction();
  const send = vi.mocked(sendEmail).mockResolvedValue(retry);
  await reviewChange(id, change, preview!.preview, "staff");
  await vi.waitFor(() => expect(record()[1].delivery).toMatchObject({ attempts: 1 }));
  await vi.waitFor(() => expect(record()[1].deliverAt).toBeGreaterThan(Date.now()));
  const clock = vi.spyOn(Date, "now").mockReturnValue(Date.now() + (how.startsWith("the worker") ? 7200000 : 0));
  try {
    await retryUntilDropped(id, clock);
  } finally { clock.mockRestore(); }
  expect(record()[1]).not.toHaveProperty("failed");
  const again = await reviewChange(id, change);
  expect(again).toMatchObject({ mayHaveArrived: true });
  const first = send.mock.calls[0][0].idempotencyKey;
  send.mockReset();
  send.mockResolvedValue(accepted);
  await reviewChange(id, change, again!.preview, "staff");
  await vi.waitFor(() => expect(record()[1].delivery).toBeUndefined());
  expect(send.mock.calls[0][0].idempotencyKey).not.toBe(first);
});

/** Use up today's email allowance with other people's signups. */
async function fillToday() {
  const { joinWaitlist } = await import("../utils/taskUpdates");
  for (let n = 0; n < 100; n++) await joinWaitlist(person(n), "198.51.100." + (n % 40), false);
  return new Set(rows().map(([key]) => key));
}

it("keeps one mailbox to its daily five welcomes after the day's email allowance is used up", async () => {
  const { joinWaitlist } = await import("../utils/taskUpdates");
  const before = await fillToday();
  for (let n = 0; n < 8; n++) {
    // The receipt is the same past the limit, so it never says whether an address is known.
    expect(await joinWaitlist({ ...person(500), task: "Stack cases on line " + "abcdefgh"[n] }, "203.0.113.9", false))
      .toMatchObject({ limited: false });
  }
  expect(rows().filter(([key]) => !before.has(key))).toHaveLength(5);
});

it("counts a held-over welcome against the day it goes out, and leaves room that day for new requests", async () => {
  const { joinWaitlist } = await import("../utils/taskUpdates");
  const before = await fillToday();
  for (let n = 100; n < 190; n++) await joinWaitlist(person(n), "203.0.113." + (n % 40), false);
  const days = new Map<number, number>();
  for (const [key, row] of rows()) if (!before.has(key)) {
    const day = Math.floor(row.deliverAt / 86400000) - Math.floor(Date.now() / 86400000);
    days.set(day, (days.get(day) ?? 0) + 1);
  }
  expect([...days]).toEqual([[1, 80], [2, 10]]);
  const tomorrow = Date.now() + 86400000;
  vi.useFakeTimers({ toFake: ["Date"], now: tomorrow });
  try {
    // Of tomorrow's 100, 80 are spoken for. The next 20 go at once and the one after waits.
    const known = new Set(rows().map(([key]) => key));
    for (let n = 200; n < 221; n++) await joinWaitlist(person(n), "192.0.2." + (n % 40), false);
    const fresh = rows().filter(([key]) => !known.has(key)).map(([, row]) => row);
    expect(fresh).toHaveLength(21);
    expect(fresh.filter(row => row.deliverAt > tomorrow)).toHaveLength(1);
  } finally { vi.useRealTimers(); }
});

it("saves a signup whose welcome has no room for a week, and sends it when the person asks again", async () => {
  const { joinWaitlist } = await import("../utils/taskUpdates");
  const before = await fillToday();
  const caps = await import("../utils/durableDailyCaps");
  for (let ahead = 1; ahead <= 7; ahead++) await caps.consumeDailyCaps({ scope: "private_task", failClosed: true, amount: 100,
    caps: [{ name: "task_verification_global", limit: 100 }] }, { now: () => new Date(Date.now() + ahead * 86400000) });
  expect(await joinWaitlist(person(300), "203.0.113.9", false)).toMatchObject({ limited: false, joined: expect.any(Object) });
  const [key, row] = rows().find(([path]) => !before.has(path))!;
  expect(row).toMatchObject({ status: "waitlisted", welcomeFailed: true });
  expect(row).not.toHaveProperty("delivery");
  vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + 8 * 86400000 });
  try {
    await joinWaitlist(person(300), "203.0.113.9", false);
    expect(state.docs.has(key.replace("privateTaskUpdates", "privateTaskUpdateTestMail"))).toBe(true);
    expect((state.docs.get(key) as any).welcomeFailed).toBeFalsy();
  } finally { vi.useRealTimers(); }
});

it("answers a signup without waiting for the staff alert", async () => {
  const { joinWaitlist } = await import("../utils/taskUpdates");
  await fillToday();
  vi.mocked(sendRateLimitedOpsAlert).mockImplementationOnce(() => new Promise(() => {}));
  const joined = await Promise.race([joinWaitlist(person(100), "203.0.113.9", false),
    new Promise(resolve => setTimeout(() => resolve("still waiting"), 2000))]);
  expect(joined).toMatchObject({ limited: false, joined: expect.any(Object) });
  await vi.waitFor(() => expect(sendRateLimitedOpsAlert).toHaveBeenCalledOnce());
});

it("sends every welcome that is due in one pass of the worker", async () => {
  fakeProduction();
  const { joinWaitlist } = await import("../utils/taskUpdates");
  const send = vi.mocked(sendEmail).mockResolvedValue(retry);
  for (let n = 0; n < 4; n++) await joinWaitlist(person(n), "198.51.100.1", false);
  await vi.waitFor(() => expect(rows().every(([, row]) => row.delivery?.attempts === 1 && row.deliverAt > Date.now())).toBe(true));
  for (const [key, row] of rows()) state.docs.set(key, { ...row, deliverAt: 1 });
  send.mockReset();
  send.mockResolvedValue(accepted);
  vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
  const stopRecovery = startTaskUpdateRecovery();
  try {
    await vi.advanceTimersByTimeAsync(60_000);
    await new Promise(resolve => setTimeout(resolve, 300));
    expect(send).toHaveBeenCalledTimes(4);
  } finally { await stopRecovery(); vi.useRealTimers(); }
});

it("names the company that was asked for when an older offer, saved before offers were listed, is the one chosen", async () => {
  await post("waitlist", { request: waitlist });
  const id = record()[0].split("/")[1];
  publish();
  publishSecond();
  const send = async (offer: string) => {
    const draft = await reviewChange(id, { offer });
    expect(await reviewChange(id, { offer }, draft!.preview, "staff")).toBeTruthy();
  };
  await send(slug);
  // As a record written before the lists: one offer, with neither its company's address nor its key.
  const [path, row] = record();
  const { invitations: [{ sealed, revision }], reportLinks: [reportLink], ...older } = row;
  state.docs.set(path, { ...older, invitation: { sealed, revision }, reportLink });
  await send(secondSlug);
  const access = (await post("open-edit", { token: editLink() })).body;
  const first = access.offers.find((offer: any) => offer.company === "Example Robotics");
  fakeProduction();
  expect((await post("introduction", { requestIntroduction: true, token: access.editToken, version: first.version })).status).toBe(200);
  await vi.waitFor(() => expect(sendSlackMessage).toHaveBeenCalledOnce());
  expect(vi.mocked(sendSlackMessage).mock.calls[0][0]).toContain("Example Robotics");
  expect((await researchDesk()).cases[0].company).toBe("Example Robotics");
});

it("remembers a try cut off by a restart, so staff are warned even if the later tries were turned away", async () => {
  await post("waitlist", { request: waitlist });
  const id = record()[0].split("/")[1], change = { offer: slug };
  publish();
  const preview = await reviewChange(id, change);
  fakeProduction();
  const send = vi.mocked(sendEmail).mockImplementationOnce(() => new Promise(() => {}))
    .mockResolvedValue({ sent: false, provider: null, messageId: null, failure: "transient" });
  await reviewChange(id, change, preview!.preview, "staff");
  await vi.waitFor(() => expect(send).toHaveBeenCalledOnce());
  const clock = vi.spyOn(Date, "now").mockReturnValue(Date.now());
  try { await retryUntilDropped(id, clock); } finally { clock.mockRestore(); }
  expect(await reviewChange(id, change)).toMatchObject({ mayHaveArrived: true });
});

it("keeps private deployment answers encrypted, editable and filterable by staff without changing consent", async () => {
  const preferences = { payment: "finance", monthlyBudget: 1675, robotHours: 40, nextStep: "trial", authority: "approval", fromDescription: ["payment"] };
  const details = { ...waitlist.details, preferences };
  const criterion = { barrier: "pace", minimum: { unit: "good_units_hour", value: 120 } };
  const requirements = { items: ["sealed cases"], presentation: [], acceptance: [], steps: [], bottlenecks: [],
    constraints: [], exceptions: [], quantities: [], future: [], secondary: [], retained: null };
  const signup = await post("waitlist", { request: { ...waitlist, details, criterion, requirements } });
  expect(signup.status, signup.raw).toBe(202);
  expect(JSON.stringify(record()[1])).not.toMatch(/monthlyBudget|finance|robotHours|sealed cases/);
  expect(mail()).not.toMatch(/1675|finance|trial|sealed cases/);
  const query = { payment: "finance", handling: "CASES sealed", minimumHours: 40, availablePace: 120, minimumBudget: 1675, nextStep: "trial", authority: "approval" };
  expect((await post("staff/review", query, "company")).status).toBe(403);
  const lookup = async (patch = {}) => (await post("staff/review", { ...query, ...patch }, "reviewer")).body.rows;
  expect(await lookup()).toMatchObject([{ details, requirements }]);
  for (const patch of [{ minimumBudget: 1676 }, { availablePace: 119 }, { minimumHours: 41 }, { answeredOnly: true },
    { payment: "buy" }, { handling: "glass" }, { nextStep: "proof" }, { authority: "decide" }])
    expect(await lookup(patch)).toEqual([]);
  expect((await post("details", { token: signup.body.editToken, details: { preferences: { ...preferences, fromDescription: undefined } }, criterion })).status).toBe(200);
  expect(await lookup({ answeredOnly: true })).toHaveLength(1);
});

it("keeps both answers about work between businesses sealed, shows them to staff only and lets a late answer replace them", async () => {
  const preferences = { payment: "buy", hire: "maybe", hireMonthly: 1850, outsideWork: "yes", outsideHours: 22, outsideRate: 27.5 };
  const signup = await post("waitlist", { request: { ...waitlist, details: { preferences } } });
  expect(signup.status, signup.raw).toBe(202);
  expect(JSON.stringify(record()[1])).not.toMatch(/hire|outside|1850|27\.5/);
  expect(mail()).not.toMatch(/hire|outside|1850|27\.5/);
  const rows = async () => (await post("staff/review", {}, "reviewer")).body.rows;
  expect((await post("staff/review", {}, "company")).status).toBe(403);
  expect(await rows()).toMatchObject([{ details: { preferences } }]);
  const late = { token: signup.body.editToken, sequence: 1, city: null };
  expect((await post("estimate", { ...late, details: { preferences: { hire: "no", hireMonthly: 1850 } } })).status).toBe(400);
  expect((await post("estimate", { ...late, details: { preferences: { hire: "no" } } })).status).toBe(200);
  expect((await rows())[0].details.preferences).toEqual({ hire: "no" });
});

it("tells staff which setup somebody asked about, and takes nothing but a setup's id", async () => {
  for (const setup of ["", "tray", "setup-", "setup-<b>", "setup-Tray", "setup-" + "a".repeat(80), 7])
    expect((await post("waitlist", { request: { ...waitlist, setup } })).status, String(setup)).toBe(400);
  const signup = await post("waitlist", { request: { ...waitlist, setup: "setup-clear-table" } });
  expect(signup.status, signup.raw).toBe(202);
  expect(JSON.stringify(record()[1])).not.toContain("setup-clear-table");
  const asked = async () => (await post("staff/review", {}, "reviewer")).body.rows[0].setup;
  expect(await asked()).toBe("setup-clear-table");
  // Changing the details later must not lose it.
  expect((await post("details", { token: signup.body.editToken, details: { notes: "Two shifts" } })).status).toBe(200);
  expect(await asked()).toBe("setup-clear-table");
});

const destination = { name: "Sam Rivera", contact: "(555) 010-4477", address: "500 Example Street, Fort Worth, TX 76102", hours: "Weekdays, 8 am to 3 pm",
  spot: "Packing area, next to the second table", doorInches: 34.5, power: true, internet: false, permission: "setup-destination-v1" };

it("saves where a setup would go without touching anything else, shows it to staff alone and deletes it with the request", async () => {
  const signup = await post("waitlist", { request: { ...waitlist, setup: "setup-clear-table" } });
  const token = signup.body.editToken;
  const { id, version } = (await reviewUpdates({})).rows[0];
  expect((await post("staff/qualify", { id, version, decision: { stage: "credible", reason: "unknown", responsibility: "unknown",
    evidence: ["recurring", "item"] } }, "reviewer")).status).toBe(200);
  const before = record()[1], shown = async () => (await post("staff/review", {}, "reviewer")).body.rows[0];
  const { destination: none, ...answers } = await shown();
  expect(none).toBeUndefined();
  const saved = await post("destination", { token, destination });
  expect(saved.raw).toBe(JSON.stringify({ ok: true }));
  // Only the sealed answers changed: the staff review, any offer and the edit permission stand.
  expect({ ...record()[1], sealed: null }).toEqual({ ...before, sealed: null });
  expect(await shown()).toEqual({ ...answers, destination });
  expect(JSON.stringify([...state.docs])).not.toMatch(/Rivera|010-4477|Example Street|second table/);
  expect((await post("staff/review", {}, "company")).status).toBe(403);
  // Neither a later edit of the job's details nor a second signup loses it, and a correction replaces it.
  expect((await post("details", { token, details: { notes: "Two shifts" } })).status).toBe(200);
  await post("waitlist", { request: { ...waitlist, setup: "setup-clear-table" } });
  expect((await shown()).destination).toEqual(destination);
  // The original permission stays recorded until a fresh save from the page showing the new privacy address.
  const { doorInches, power, internet, ...least } = { ...destination, contact: "sam@example.test", permission: "setup-destination-v2" };
  expect((await post("destination", { token, destination: least })).status).toBe(200);
  expect((await shown()).destination).toEqual(least);
  expect((await post("withdraw-new", { token })).status).toBe(200);
  expect(record()).toBeUndefined();
  expect((await post("destination", { token, destination })).status).toBe(409);
});

it("takes a destination only from whoever just asked about a setup, one line a field and with its permission", async () => {
  // A signup cannot carry one: it has its own button and its own permission.
  expect((await post("waitlist", { request: { ...waitlist, setup: "setup-clear-table", destination } })).status).toBe(400);
  const plain = await post("waitlist", { request: waitlist });
  expect((await post("destination", { token: plain.body.editToken, destination })).status).toBe(409);
  state.docs.clear();
  const token = (await post("waitlist", { request: { ...waitlist, setup: "setup-clear-table" } })).body.editToken;
  for (const patch of [{ name: "" }, { name: "x".repeat(101) }, { contact: "call me" }, { contact: "a@b" }, { address: "500 Example Street\nFort Worth" },
    { address: undefined }, { address: "x".repeat(301) }, { spot: "By the door\u0000" }, { hours: "\u2028" }, { doorInches: 0 }, { doorInches: 501 }, { power: "yes" },
    { permission: undefined }, { permission: "private-matching-wage-v1" }, { note: "more" }])
    expect((await post("destination", { token, destination: { ...destination, ...patch } })).status, JSON.stringify(patch)).toBe(400);
  expect((await post("destination", { token: "a".repeat(40) + "." + "b".repeat(64), destination })).status).toBe(409);
  const later = vi.spyOn(Date, "now").mockReturnValue(Date.now() + 31 * 60_000);
  try { expect((await post("destination", { token, destination })).status).toBe(409); }
  finally { later.mockRestore(); }
  expect((await post("staff/review", {}, "reviewer")).body.rows[0]).not.toHaveProperty("destination");
});

it("saves a setup that somebody asks about after signing up for the same job, tells staff, and lets the page show no difference", async () => {
  const first = await post("waitlist", { request: waitlist });
  const [, before] = record();
  const again = await post("waitlist", { request: { ...waitlist, setup: "setup-clear-table" } });
  expect(again.status).toBe(first.status);
  expect(Object.keys(again.body).sort()).toEqual(Object.keys(first.body).sort());
  const [, after] = record();
  expect({ ...after, sealed: 0 }).toEqual({ ...before, sealed: 0 });
  const row = async () => (await post("staff/review", {}, "reviewer")).body.rows;
  expect((await row()).map((r: { setup?: string }) => r.setup)).toEqual(["setup-clear-table"]);
  // The new page's word opens nothing of the earlier request.
  expect((await post("destination", { token: again.body.editToken, destination })).status).toBe(409);
  // Asking for the same setup once more changes nothing.
  await post("waitlist", { request: { ...waitlist, setup: "setup-clear-table" } });
  expect(record()[1]).toEqual(after);
});

it("tells the staff channel once when somebody asks about a setup, and never lets that note cost the request", async () => {
  fakeProduction();
  vi.stubEnv("SLACK_INBOUND_WEBHOOK_URL", "https://hooks.example.test/staff");
  const slack = vi.mocked(sendSlackMessage).mockRejectedValueOnce(new Error("Slack is down"));
  const signup = await post("waitlist", { request: { ...waitlist, setup: "setup-clear-table-to-tray" } });
  expect(signup.status, signup.raw).toBe(202);
  await vi.waitFor(() => expect(slack).toHaveBeenCalledTimes(1));
  const [message, webhook] = slack.mock.calls[0];
  expect(webhook).toBe("https://hooks.example.test/staff");
  expect(message).toMatch(/^:package: Fullshift: somebody asked about a setup: Clearing a table onto a tray\. State: TX\.\nOpen it under Waitlist and requests: https?:\/\/\S+\/admin\/jobs$/);
  // The first try failed, so it is sent again later, and only until it arrives.
  const later = vi.spyOn(Date, "now").mockReturnValue(Date.now() + 3600000);
  vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
  const stopRecovery = startTaskUpdateRecovery();
  try {
    for (let pass = 0; pass < 3; pass++) {
      await vi.advanceTimersByTimeAsync(60_000);
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    expect(slack).toHaveBeenCalledTimes(2);
    expect(slack.mock.calls[1][0]).toBe(message);
    expect(record()[1]).not.toHaveProperty("noticeAt");
  } finally { await stopRecovery(); vi.useRealTimers(); later.mockRestore(); }
  // Nobody is told about a plain signup, or about the same one again.
  await post("waitlist", { request: { ...waitlist, setup: "setup-clear-table-to-tray" } });
  await post("waitlist", { request: { ...waitlist, email: "another@example.test" } });
  await new Promise(resolve => setTimeout(resolve, 100));
  expect(slack).toHaveBeenCalledTimes(2);
  // Somebody who had signed up for the same job before and now asks about a setup is news.
  await post("waitlist", { request: { ...waitlist, email: "another@example.test", setup: "setup-clear-table-to-tray" } });
  await vi.waitFor(() => expect(slack).toHaveBeenCalledTimes(3));
});

it("rejects invalid limits, foreign requirements and unrelated permission flags", async () => {
  for (const preferences of [{ monthlyBudget: -1 }, { robotHours: 169 }, { nextStep: "book" }, { contact: true }, { fromDescription: ["payment"] }])
    expect((await post("waitlist", { request: { ...waitlist, details: { preferences } } })).status).toBe(400);
  const requirements = { items: ["glass bottles"], presentation: [], acceptance: [], steps: [], bottlenecks: [],
    constraints: [], exceptions: [], quantities: [], future: [], secondary: [], retained: null };
  expect((await post("waitlist", { request: { ...waitlist, requirements } })).status).toBe(400);
  expect(record()).toBeUndefined();
});

it("reports only aggregate current choices to verified staff and never guesses who should manage a purchase", async () => {
  vi.stubEnv("FULLSHIFT_ANALYTICS", "on");
  const preferences = { payment: "finance", management: "fullshift", nextStep: "trial" };
  const signup = await post("waitlist", { request: { ...waitlist, details: { preferences } } });
  expect(signup.status).toBe(202);
  expect(JSON.stringify(record()[1])).not.toMatch(/management|finance|trial/);
  expect(mail()).not.toMatch(/management|finance|trial/);
  const report = async (days = 7) => (await post("staff/demand", { days }, "reviewer")).body;
  expect((await post("staff/demand", { days: 7 }, "company")).status).toBe(403);
  expect((await post("staff/demand", { days: 90 }, "reviewer")).status).toBe(400);
  expect((await post("staff/demand", { days: 7, email: request.email }, "reviewer")).status).toBe(400);
  const [key, row] = record();
  const now = Date.now();
  state.docs.set("websiteMeasurements/first", { analytics: true, page: "home", visitor: "secret", session: "private",
    id: "one", at: now - 50, name: "check_completed" });
  state.docs.set("websiteMeasurements/second", { analytics: true, page: "post", visitor: "secret", session: "private",
    id: "two", at: now - 25, name: "waitlist_joined" });
  const data = await report();
  expect(data).toMatchObject({ waitlist: { jobs: { requests: 1, management: { fullshift: 1 }, managedTrials: 1,
    payment: { finance: 1 }, nextStep: { trial: 1 } } }, visits: { checkJoin: { eligible: 1, reached: 1 } } });
  expect(JSON.stringify(data)).not.toMatch(/secret|private|sealed|cartons|example[.]test|@|Fort Worth|nonce|visitor|session/i);
  expect((await post("staff/review", { management: "fullshift", nextStep: "trial" }, "reviewer")).body.rows).toHaveLength(1);
  expect((await post("staff/review", { management: "team" }, "reviewer")).body.rows).toHaveLength(0);
  expect((await post("details", { token: signup.body.editToken, details: { preferences: { payment: "buy" } } })).status).toBe(200);
  expect((await report()).waitlist.jobs).toMatchObject({ requests: 1, payment: { buy: 1, finance: 0 },
    management: { fullshift: 0, blank: 1 }, managedTrials: 0 });
  state.docs.set(key, { ...row, waitlistedAt: now - 8 * 86400000 });
  expect((await report()).waitlist.jobs.requests).toBe(0);
  expect((await report(14)).waitlist.jobs.managedTrials).toBe(1);
  vi.stubEnv("FULLSHIFT_ANALYTICS", "off");
  state.docs.set(key, { ...row, sealed: "invalid", internalTest: true });
  expect(await report()).toMatchObject({ waitlist: { jobs: { requests: 0 } }, visits: null });
  state.docs.set(key, { ...row, sealed: "invalid" });
  expect((await report()).waitlist).toBeNull();
  state.docs.delete(key);
  expect((await report()).waitlist.jobs.requests).toBe(0);
});

const {FIRST_ROBOT_VERSION}=await import("../../client/src/lib/firstRobot");
const {blankEconomics}=await import("../../client/src/lib/managedContract");
const firstJob={
  kind:"packing_kitting",task:"Place one pack in each tray with the label facing up.",source:"self",email:"first@example.test",
  consent:FIRST_ROBOT_VERSION,firstRobot:true,intent:"review",payment:"buy",
  work:{task:"tray",item:"bag",feed:"separate",variation:["pose"],finish:["single","up"],unit:"tray",units:600,windowHours:8,minimumSuccess:98},
  requirements:{steps:["Place one pack"],constraints:["label facing up"],exceptions:[],bottlenecks:[],quantities:[],future:[],secondary:[],retained:null},
};
it("keeps a published setup inquiry and its delivery permission out of a managed review", async () => {
  for (const extra of [{ setup: "setup-clear-table-to-tray" }, { destination: { address: "Do not copy" } }]) {
    expect((await post("robot/code", { request: { ...firstJob, ...extra } })).status).toBe(400);
  }
  expect([...state.docs.keys()].some(key => key.startsWith("privateRobot"))).toBe(false);
  expect(sendEmail).not.toHaveBeenCalled();
});
it("leaves managed intake closed on a regular production release, even with a forged check", async () => {
  const runtime = await import("../utils/taskUpdateRuntime");
  const production = { NODE_ENV:"production", RENDER_SERVICE_ID:"example" } as NodeJS.ProcessEnv;
  expect(runtime.managedIntakeEnabled(production)).toBe(false);
  expect(runtime.managedIntakeEnabled({ ...production, FULLSHIFT_FIRST_ROBOT:"1" })).toBe(true);
  expect(runtime.managedIntakeEnabled({ ...production, FULLSHIFT_FIRST_ROBOT:"1", IS_PULL_REQUEST:"true" })).toBe(false);
  vi.stubEnv("NODE_ENV", "production");
  vi.stubEnv("RENDER_SERVICE_ID", "example");
  vi.stubEnv("FIRESTORE_EMULATOR_HOST", "");
  vi.stubEnv("FIREBASE_AUTH_EMULATOR_HOST", "");
  vi.stubEnv("BLUEPRINT_E2E", "");
  vi.stubEnv("VITE_BLUEPRINT_OPERATOR_QA_FAKE_AUTH", "");
  vi.stubEnv("IS_PULL_REQUEST", "");
  vi.stubEnv("BLUEPRINT_DISABLE_OPS_AUTOMATION_SCHEDULER", "");
  vi.stubEnv("FULLSHIFT_FIRST_ROBOT", "");
  expect(runtime.productionUpdatesEnabled()).toBe(true);
  expect((await post("robot/check",{work:firstJob.work})).status).toBe(404);
  expect((await post("robot/code",{request:firstJob})).status).toBe(404);
  expect((await post("robot/confirm",{request:firstJob,code:"123456"})).status).toBe(404);
  expect([...state.docs.keys()].some(key => key.startsWith("privateRobot"))).toBe(false);
  expect(sendEmail).not.toHaveBeenCalled();
});
it("keeps a verified managed review separate, binds consent and pay to inbox proof, and supports immediate stopping",async()=>{
  const r={...firstJob,economics:{...blankEconomics(),hourlyCost:26},shareNumbers:true};
  const submit=async(req:unknown)=>post("robot/code",{request:req});
  for(const patch of [{shareNumbers:false},{intent:"watch"},{consent:WAITLIST_VERSION},{roundup:ROUNDUP_VERSION},{task:"Pack for bob@example.com"},{work:{...r.work,model:"ours"}},{firstRobot:false}])
    expect((await submit({...r,...patch})).status).toBe(400);
  expect((await post("waitlist",{request:r})).status).toBe(400);
  expect((await submit(r)).status).toBe(202);
  const otp=code(),token=mail().match(/[a-f0-9]{40}\.[a-f0-9]{64}/)![0];
  expect(mail()).not.toContain("label facing up");
  expect((await post("staff/robot-reviews",{},"ops")).body.items).toHaveLength(0);
  const confirm=(request:unknown)=>post("robot/confirm",{request,code:otp});
  expect((await confirm({...r,economics:{...r.economics,hourlyCost:72}})).status).toBe(400);
  expect((await confirm(r)).status).toBe(200);
  expect((await confirm(r)).status).toBe(400);
  const saved=[...state.docs.entries()].find(([key])=>key.startsWith("privateRobotReviews/"))!;
  expect(JSON.stringify(saved)).not.toMatch(/label facing up|hourlyCost|first@example/);
  expect((await reviewUpdates({})).rows).toHaveLength(0);
  expect((await post("staff/robot-reviews",{},"company")).status).toBe(403);
  const staff=(await post("staff/robot-reviews",{},"ops")).body;
  expect(staff.items).toMatchObject([{request:r,ready:false,outcome:"offline"}]);
  const {id,revision}=staff.items[0];
  expect((await post("staff/robot-decision",{id,revision,op:"transfer",reviewed:true},"ops")).status).toBe(409);
  expect((await post("saved",{token})).raw).not.toMatch(/first@example|hourlyCost|label facing up/);
  expect((await post("stop",{token})).status).toBe(200);
  expect(state.docs.has(saved[0])).toBe(false);
  expect((await post("saved",{token})).status).toBe(404);
  expect(sendEmail).not.toHaveBeenCalled();
},15000);

it("tells the staff channel once when a business asks for a review, in our own words, and tries again if it could not", async () => {
  fakeProduction();
  vi.stubEnv("FULLSHIFT_FIRST_ROBOT", "1");
  vi.stubEnv("SLACK_INBOUND_WEBHOOK_URL", "https://hooks.example.test/staff");
  const slack = vi.mocked(sendSlackMessage).mockRejectedValueOnce(new Error("Slack is down"));
  const send = vi.mocked(sendEmail).mockResolvedValue(accepted);
  const ask = async (request: unknown) => {
    expect((await post("robot/code", { request })).status).toBe(202);
    const pin = send.mock.calls.at(-1)![0].text.match(/Enter (\d{6})/)![1];
    expect((await post("robot/confirm", { request, code: pin })).status).toBe(200);
  };
  const saved = () => [...state.docs.entries()].filter(([key]) => key.startsWith("privateRobotReviews/")).map(([, row]) => row);
  await ask(firstJob);
  await vi.waitFor(() => expect(slack).toHaveBeenCalledTimes(1));
  const [message, webhook] = slack.mock.calls[0];
  expect(webhook).toBe("https://hooks.example.test/staff");
  expect(message).toMatch(/^:bell: Fullshift: a business asks us to look at its job for a first robot: Fill a tray or kit, flexible packs or bags\.\nOpen it under Deployment reviews: https?:\/\/\S+\/admin\/jobs\?view=reviews$/);
  // The first try failed, so it goes out later, and only until it arrives.
  const later = vi.spyOn(Date, "now").mockReturnValue(Date.now() + 3600000);
  vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
  const stopRecovery = startTaskUpdateRecovery();
  try {
    for (let pass = 0; pass < 3; pass++) {
      await vi.advanceTimersByTimeAsync(60_000);
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    expect(slack).toHaveBeenCalledTimes(2);
    expect(slack.mock.calls[1][0]).toBe(message);
    expect(saved()).toHaveLength(1);
    expect(saved()[0]).not.toHaveProperty("tellAt");
    expect(saved()[0]).toHaveProperty("sealed");
  } finally { await stopRecovery(); vi.useRealTimers(); later.mockRestore(); }
  // An alert for later is not a question for anybody today.
  await ask({ ...firstJob, email: "later@example.test", intent: "watch", payment: "unknown" });
  await new Promise(resolve => setTimeout(resolve, 100));
  expect(slack).toHaveBeenCalledTimes(2);
}, 15000);

it("hands one screened job to Office, invalidates a corrected version and only alerts separately opted-in jobs once",async()=>{
  const api=await import("../utils/managedOffice");
  const runtime=await import("../utils/taskUpdateRuntime");
  const ok=vi.spyOn(runtime,"productionUpdatesEnabled").mockReturnValue(true);
  const checks=vi.spyOn(api,"checkSetups").mockImplementation(async rows=>rows.map(()=>({reason:"matched"})));
  const handoff=vi.spyOn(api,"handoff").mockImplementation(async p=>({reference:p.reference,revision:p.revision,caseId:"case-1234567890abcdef"}));
  const withdraw=vi.spyOn(api,"withdrawReferral").mockResolvedValue({ok:true});
  const {allowedReview}=await import("../utils/firstRobotReviews");
  const verified=async(request:unknown)=>{
    expect((await post("robot/code",{request})).status).toBe(202);
    expect((await post("robot/confirm",{request,code:code()})).status).toBe(200);
    return (await post("staff/robot-reviews",{},"ops")).body.items[0];
  };
  try{
    const row=await verified(firstJob);
    const decision={id:row.id,revision:row.revision,reviewed:true,op:"transfer"};
    expect(await allowedReview(row.id,row.revision)).toBe(false);
    expect((await post("staff/robot-decision",{...decision,op:"notify"},"ops")).status).toBe(409);
    expect((await post("staff/robot-decision",decision,"ops")).status).toBe(200);
    expect(await allowedReview(row.id,row.revision)).toBe(true);
    expect(handoff).toHaveBeenCalledTimes(1);
    expect(handoff.mock.calls[0][0]).toMatchObject({requirements:["label facing up","Place one pack"],work:firstJob.work,task:firstJob.task});
    expect(JSON.stringify(handoff.mock.calls)).not.toMatch(/email|first@example|economics|video/i);
    withdraw.mockRejectedValueOnce(new Error("Office unavailable")).mockRejectedValueOnce(new Error("Still offline"));
    const updated=await verified({...firstJob,intent:"watch",payment:"unknown"});
    expect(updated.revision).toBeGreaterThan(row.revision);
    expect(await allowedReview(row.id,row.revision)).toBe(false);
    expect(withdraw).toHaveBeenCalledTimes(2);
    const stopRows=()=>[...state.docs.entries()].filter(([key])=>key.startsWith("privateRobotReviewStops/"));
    expect(stopRows()).toHaveLength(1);
    expect(JSON.stringify(stopRows())).not.toMatch(/@|firstJob|label facing up|email|hours|equipment/i);
    expect((await post("staff/robot-reviews",{},"ops")).body.pendingStops).toBe(false);
    expect(withdraw).toHaveBeenLastCalledWith("FR-"+row.id,row.revision);
    expect(stopRows()).toHaveLength(0);
    expect((await post("staff/robot-decision",decision,"ops")).status).toBe(409);
    const next={...decision,revision:updated.revision};
    expect((await post("staff/robot-decision",next,"ops")).status).toBe(409);
    expect((await post("staff/robot-decision",{...next,op:"notify"},"ops")).status).toBe(200);
    expect((await post("staff/robot-decision",{...next,op:"notify"},"ops")).status).toBe(409);
    expect(mail()).toContain("A reviewed robot setup");
  }finally{ok.mockRestore();checks.mockRestore();handoff.mockRestore();withdraw.mockRestore();}
},15000);

it("lets staff count one business across two verified requests without putting identity in a handoff", async () => {
  const api = await import("../utils/managedOffice");
  const runtime = await import("../utils/taskUpdateRuntime");
  const live = vi.spyOn(runtime, "productionUpdatesEnabled").mockReturnValue(true);
  const checks = vi.spyOn(api, "checkSetups").mockImplementation(async rows => rows.map(() => ({ reason: "matched" })));
  const handoff = vi.spyOn(api, "handoff").mockImplementation(async p => ({
    reference: p.reference, revision: p.revision, caseId: "case-" + p.reference.slice(-16),
  }));
  const list = async () => (await post("staff/robot-reviews", {}, "ops")).body.items;
  const add = async (email: string) => {
    const request = { ...firstJob, email };
    expect((await post("robot/code", { request })).status).toBe(202);
    const letter = [...state.docs.entries()].find(([k,v]) => k.startsWith("privateTaskUpdateTestMail/") && v.to === email);
    const pin = String(letter?.[1].text).match(/Enter (\d{6})/)![1];
    expect((await post("robot/confirm", { request, code: pin })).status).toBe(200);
    const { id, revision } = (await list()).find((r: {request:{email:string}}) => r.request.email === email);
    return { id, revision, reviewed: true, op: "transfer" };
  };
  try {
    const a = await add("lead@example.test");
    const b = await add("warehouse@example.test");
    const act = async (body: object) => (await post("staff/robot-decision", body, "ops")).status;
    expect(await act({...a, op:"identify", business:"new"})).toBe(409);
    expect(await act({...b, business:a.id})).toBe(409);
    expect(await act({...a, business:"new"})).toBe(200);
    expect(await act({...b, business:a.id})).toBe(200);
    const confirmed = async () => new Set((await list()).map((r:{confirmedBusiness?:string})=>r.confirmedBusiness).filter(Boolean));
    expect((await confirmed()).size).toBe(1);
    expect(await act({...b, op:"identify", business:"new"})).toBe(200);
    expect((await confirmed()).size).toBe(2);
    expect(await act({...b, op:"identify", business:"later"})).toBe(200);
    expect((await confirmed()).size).toBe(1);
    expect(handoff).toHaveBeenCalledTimes(2);
    expect(JSON.stringify(handoff.mock.calls)).not.toMatch(/@|organization|confirmedBusiness/);
  } finally {
    live.mockRestore(); checks.mockRestore(); handoff.mockRestore();
  }
}, 25000);

it("compares active untransferred demand in groups only on an authenticated server request",async()=>{
  const runtime = await import("../utils/taskUpdateRuntime");
  const pages = await import("../utils/publicJobPages");
  const { contractVersion } = await import("../../client/src/lib/managedContract");
  const secret = "k".repeat(43);
  const request = (key=secret, body:object={version:contractVersion}) => fetch(base+"/api/managed-demand",{
    method:"POST",headers:{Authorization:"Bearer "+key,"Content-Type":"application/json"},body:JSON.stringify(body)
  });
  vi.stubEnv("FULLSHIFT_MANAGED_KEY",secret);
  expect((await request()).status).toBe(403);
  const ok=vi.spyOn(runtime,"productionUpdatesEnabled").mockReturnValue(true);
  const posts=vi.spyOn(pages,"publicJobIndex").mockResolvedValue({
    open:[{summary:"Place one separate pack into each shipping tray, label up. 600 trays in 8 hours. Unseen SKUs.",title:"Never export",stateName:"California",slug:"never-export"}],
    bySlug:new Map(),gone:new Set(),builtAtIso:new Date().toISOString()
  } as Awaited<ReturnType<typeof pages.publicJobIndex>>);
  try {
    expect((await request("z".repeat(43))).status).toBe(403);
    expect((await request(secret,{version:contractVersion,extra:true})).status).toBe(400);
    expect(posts).not.toHaveBeenCalled();
    for(const [i,intent] of ["review","review","watch"].entries()){
      const r={...firstJob,intent,payment:"unknown",email:"demo"+i+"@example.test",...(intent==="review"?{economics:{...blankEconomics(),hourlyCost:17},shareNumbers:true}:{})};
      expect((await post("robot/code",{request:r})).status).toBe(202);
      const match=[...state.docs.entries()].find(([key,row])=>key.startsWith("privateTaskUpdateTestMail/") && row.to===r.email);
      expect((await post("robot/confirm",{request:r,code:match![1].text.match(/Enter (\d{6})/)[1]})).status).toBe(200);
    }
    const res=await request();
    expect(res.headers.get("cache-control")).toBe("no-store");
    const report=await res.json();
    expect(report.groups).toEqual(expect.arrayContaining([
      {source:"review",count:2,work:firstJob.work},{source:"watch",count:1,work:firstJob.work},
      expect.objectContaining({source:"posted",count:1,work:expect.objectContaining({units:600,unit:"tray",windowHours:8,variation:["unseen"]})})
    ]));
    expect(JSON.stringify(report)).not.toMatch(/test@|example\.test|Never export|California|identifier|hourlyCost|Place one|email|reference|slug|business|payment|city/);
    const docs=[...state.docs.entries()].filter(([key])=>key.startsWith("privateRobotReviews/"));
    Object.assign(docs[0][1],{test:true});
    Object.assign(docs[1][1],{transferred:"case-0123456789abcdef"});
    Object.assign(docs[2][1],{notice:{state:"sent"}});
    posts.mockRejectedValueOnce(new Error("unavailable"));
    expect(await(await request()).json()).toEqual({version:contractVersion,groups:[],partial:false,postsUnavailable:true});
  }finally{posts.mockRestore();ok.mockRestore();}
});

it.each([undefined, "setup-clear-table-to-tray"])("saves the lead first and orders incomplete estimates for %s", async (setup) => {
  const original = { ...waitlist, setup, details: { estimate: { dailyHours: 4 } } };
  const signup = await post("waitlist", { request: original });
  expect(signup.status).toBe(202);
  const token = signup.body.editToken;
  const read = async () => (await reviewUpdates({})).rows[0];
  expect(await read()).toMatchObject({ email: waitlist.email, details: original.details });
  const save = (sequence: number, details: unknown) =>
    post("estimate", { token, sequence, details, city: waitlist.city, state: waitlist.state, criterion: waitlist.criterion });
  const goal = { estimate: { dailyHours: 4, objective: "reduce" } };
  expect((await save(1, goal)).status).toBe(200);
  expect((await read()).details).toEqual(goal);
  const week = { people: 1, estimate: { ...goal.estimate, daysPerWeek: 5 }, teamHours: 20 };
  expect((await save(3, week)).status).toBe(200);
  expect((await save(2, goal)).status).toBe(200);
  expect((await read()).details).toEqual(week);
  const paid = { ...week, wage: { hourly: 25, permission: "private-matching-wage-v1" } };
  expect((await save(4, paid)).status).toBe(200);
  expect((await read()).details).toEqual(paid);
  expect((await save(6, week)).status).toBe(200);
  expect((await save(9, week)).status).toBe(200);
  expect((await save(8, paid)).status).toBe(200);
  expect((await read()).details).toEqual(week);
  expect((await read()).setup).toBe(setup);
  expect((await read()).task).toBe(waitlist.task);
  expect(JSON.stringify(record())).not.toContain("dailyHours");
  for (const details of [{estimate:{daysPerWeek:8}}, {estimate:{hourly:21}}, {wage:{hourly:25}}, {email:"manager@example.test"}])
    expect((await save(10, details)).status).toBe(400);
  const duplicate = await post("waitlist", {request:original});
  expect((await post("estimate",{token:duplicate.body.editToken,sequence:10,details:goal,city:null})).status).toBe(409);
  expect((await read()).details).toEqual(week);
  expect((await post("withdraw-new", {token})).status).toBe(200);
  expect((await save(10, paid)).status).toBe(409);
});
