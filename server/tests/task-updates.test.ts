// @vitest-environment node
import express from "express";
import { createHash } from "node:crypto";
import type { Server } from "node:http";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { sharedFakeFirestoreState as state } from "./helpers/fake-firestore";
import { currentTermsAcceptance } from "./helpers/sharedJob";
import { UPDATE_BUTTON, UPDATE_CONSENT, UPDATE_VERSION, type UpdateRequest } from "../../client/src/lib/taskUpdates";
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
const { default: router, demoUpdatesEnabled } = await import("../routes/task-updates");
const { requestSchema, requestUpdate, verifyUpdate, reviewChange } = await import("../utils/taskUpdates");
const { evidenceChange } = await import("../utils/taskUpdateChanges");
const { publicJobPagesRouter } = await import("../routes/public-job-pages");
const { publicJobOffers } = await import("../utils/publicJobOffers");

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
    headers: { "Content-Type": "application/json", cookie: "csrf_token=test", "x-csrf-token": "test",
      ...(staff ? { authorization: "Bearer " + staff } : {}) }, body: JSON.stringify(body) });
  const raw = await response.text();
  return { status: response.status, raw, body: raw.startsWith("{") ? JSON.parse(raw) : null };
}

beforeEach(async () => {
  state.docs.clear();
  vi.stubEnv("FIELD_ENCRYPTION_MASTER_KEY", Buffer.alloc(32, 4).toString("base64"));
  vi.stubEnv("GOOGLE_CLOUD_PROJECT", "demo-blueprint-reliability");
  vi.stubEnv("FIRESTORE_EMULATOR_HOST", "127.0.0.1:8080");
  vi.stubEnv("FIREBASE_AUTH_EMULATOR_HOST", "127.0.0.1:9099");
  vi.stubEnv("TASK_UPDATE_REVIEWER_UIDS", "reviewer,company");
  const app = express();
  app.use(express.json());
  app.use("/api/task-updates", csrfProtection, router);
  app.use(publicJobPagesRouter());
  await new Promise<void>(resolve => { server = app.listen(0, "127.0.0.1", resolve); });
  const address = server.address();
  base = "http://127.0.0.1:" + (typeof address === "object" && address?.port);
});
afterEach(async () => {
  await new Promise<void>(resolve => server.close(() => resolve()));
  vi.unstubAllEnvs();
});

it("refuses extra data, mixed units, tracking, addresses, overlong tasks and missing consent", async () => {
  for (const patch of [{ payAnHour: 22 }, { jobNumbers: {} }, { draft: {} }, { ref: "bp" }, { task: "x".repeat(241) },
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
  expect(await post("request", { ...request, task: "Overwrite" })).toEqual(receipt);
  expect((await post("staff/review", {})).status).toBe(401);
  for (const staff of ["company", "other-ops"]) expect((await post("staff/review", {}, staff)).status).toBe(403);
  const result = await post("staff/review", { kind: request.kind, state: "TX", barrier: "price" }, "reviewer");
  expect(result.raw).not.toContain(request.email);
  expect(result.body.rows).toEqual([expect.objectContaining({ task: request.task, criterion: request.criterion })]);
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
  expect(mail()).toBe(original);
  const signoff = { ...candidate, preview: preview.body.preview };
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
  expect(await reviewChange(id, change, preview!.preview)).toBeNull();
  publish();
  const next = await reviewChange(id, change);
  state.docs.set("email_suppressions/" + request.email, { suppressed_scopes: ["optional_updates"] });
  expect(await reviewChange(id, change, next!.preview)).toBeNull();
  state.docs.clear();
  state.docs.set("email_suppressions/" + request.email, { global_suppressed: true });
  await requestUpdate(request, "local");
  expect(record()).toBeUndefined();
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
  expect(await reviewChange(id, change, first!.preview)).toBeNull();
  const fresh = await reviewChange(id, change);
  expect(await reviewChange(id, change, fresh!.preview)).toBeTruthy();
  expect(await reviewChange(id, change)).toBeNull();
});

it("ties the private opt-in words to their draft permission", () => {
  expect(UPDATE_VERSION).toBe("task-updates-2026-12-16.draft1");
  expect(UPDATE_BUTTON).toBe("Confirm this task and email me updates");
  expect(UPDATE_CONSENT).toBe("Fullshift will save your email, task, how you described it and any answers privately. After you verify your email, we’ll email you about relevant changes. Companies won’t see this request. You can stop updates and delete it anytime.");
});
