// @vitest-environment node
import express from "express";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { sharedFakeFirestoreState as state } from "./helpers/fake-firestore";
import { csrfProtection } from "../middleware/csrf";

const gate = vi.hoisted(() => ({ on: true, staffNetwork: false, origin: undefined as string | undefined }));
vi.mock("../../client/src/lib/firebaseAdmin", async () => ({
  default: {}, dbAdmin: (await import("./helpers/fake-firestore")).sharedFakeFirestore,
}));
vi.mock("../logger", () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }));
vi.mock("../../client/src/lib/linkActivityContract", async importOriginal => ({
  ...await importOriginal<object>(), linkActivityOn: () => gate.on,
}));
vi.mock("../utils/staffBrowser", async importOriginal => ({
  ...await importOriginal<object>(), isStaffNetwork: async () => gate.staffNetwork,
}));
vi.mock("../utils/visitOrigin", async importOriginal => ({
  ...await importOriginal<object>(), originOf: () => gate.origin,
}));

const { linkActivityRequestGuard, linkActivityRouter } = await import("../routes/link-activity");
const { createJobEmailLinks, jobCheckLifetime } = await import("../utils/jobEmailLinks");
const { deleteLink, listLinks } = await import("../utils/linkActivity");

let server: Server, base: string, network = 0;
beforeAll(async () => {
  const app = express();
  app.set("trust proxy", "loopback");
  app.post("/api/link-activity", ...linkActivityRequestGuard);
  app.use("/api/link-activity", csrfProtection, linkActivityRouter);
  await new Promise<void>(resolve => { server = app.listen(0, "127.0.0.1", resolve); });
  base = "http://127.0.0.1:" + (server.address() as AddressInfo).port + "/api/link-activity";
});
afterAll(async () => { await new Promise<void>(resolve => server.close(() => resolve())); });
beforeEach(() => {
  state.docs.clear();
  network++;
  Object.assign(gate, { on: true, staffNetwork: false, origin: undefined });
  vi.stubEnv("FULLSHIFT_ANALYTICS", "on");
  vi.stubEnv("FIELD_ENCRYPTION_MASTER_KEY", Buffer.alloc(32, 4).toString("base64"));
  vi.stubEnv("BLUEPRINT_REQUEST_REVIEW_TOKEN_SECRET", "synthetic-only-link-activity-secret");
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); });

const send = (body: unknown, headers: Record<string, string> = {}) => fetch(base, {
  method: "POST", body: typeof body === "string" ? body : JSON.stringify(body),
  headers: { "content-type": "application/json", cookie: "csrf_token=t", "x-csrf-token": "t",
    "x-forwarded-for": "192.0.2." + network, ...headers },
});
async function issue(recipient = "one@example.test", label = "Invitation A") {
  const { links } = await createJobEmailLinks({ destination: "home", recipients: [recipient], label });
  const token = new URLSearchParams(new URL(links[0]).hash.slice(1)).get("job-email")!;
  const id = createHash("sha256").update(token).digest("hex");
  return { token, id, key: "privateJobEmailLinks/" + id };
}
const at = (time: number) => { vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(time); };
const doc = (key: string) => state.docs.get(key) as Record<string, unknown>;

it("needs CSRF and a small JSON body with a link and a step, and nothing else", async () => {
  const { token } = await issue();
  expect((await send({ link: token, step: "opened" }, { "x-csrf-token": "wrong" })).status).toBe(403);
  for (const body of ['{"link":', { link: token }, { link: "short", step: "opened" }, { link: token, step: "left" },
    { link: token, step: "typed", text: "what was typed" }])
    expect((await send(body)).status, JSON.stringify(body)).toBe(400);
  expect((await send({ link: token, step: "x".repeat(2000) })).status).toBe(413);
  const ok = await send({ link: token, step: "opened" });
  expect(ok.status).toBe(204);
  expect(ok.headers.get("cache-control")).toBe("no-store");
});

it("sets each first time once, fills opened from a later step and moves only the last used", async () => {
  const start = Date.now();
  const { token, key } = await issue();
  const before = { ...doc(key) };
  at(start + 1000);
  await send({ link: token, step: "typed" });
  expect(doc(key)).toEqual({ ...before, opened: start + 1000, typed: start + 1000, lastAt: start + 1000 });
  at(start + 5000);
  await send({ link: token, step: "opened" });
  await send({ link: token, step: "typed" });
  await send({ link: token, step: "joined" });
  expect(doc(key)).toMatchObject({ opened: start + 1000, typed: start + 1000, joined: start + 5000, lastAt: start + 5000 });
  expect(JSON.stringify([...state.docs])).not.toContain(token);
});

it("never creates a record or revives an expired one, and never says whether a link exists", async () => {
  const { token, key } = await issue();
  expect((await send({ link: "0".repeat(48), step: "opened" })).status).toBe(204);
  expect(state.docs.size).toBe(1);
  state.docs.set(key, { ...doc(key), createdAt: Date.now() - jobCheckLifetime - 1 });
  const before = { ...doc(key) };
  expect((await send({ link: token, step: "opened" })).status).toBe(204);
  expect(doc(key)).toEqual(before);
});

it.each([
  ["the policy is not in force", () => { gate.on = false; }, {}],
  ["analytics is off on the server", () => { vi.stubEnv("FULLSHIFT_ANALYTICS", "off"); }, {}],
  ["the browser sends Global Privacy Control", () => {}, { "sec-gpc": "1" }],
  ["the browser sends Do Not Track", () => {}, { dnt: "1" }],
  ["it is a declared bot", () => { gate.origin = "declared_bot"; }, {}],
  ["a script drives it", () => { gate.origin = "automation"; }, {}],
  ["it comes from Meta's network", () => { gate.origin = "meta_network"; }, {}],
])("records nothing when %s", async (_why, arrange, headers) => {
  const { token, key } = await issue();
  arrange();
  const before = { ...doc(key) };
  expect((await send({ link: token, step: "opened" }, headers as Record<string, string>)).status).toBe(204);
  expect(doc(key)).toEqual(before);
});

const staffCookie = async () => {
  const { staffBrowserCookie } = await import("../utils/staffBrowser");
  return { cookie: "csrf_token=t; fs_staff_browser=" + staffBrowserCookie(Date.now() + 60_000) };
};
const staffTest = async () => {
  const { staffQaCookie } = await import("../utils/staffQa");
  return { cookie: "csrf_token=t; fs_staff_qa=" + staffQaCookie(Date.now() + 60_000) };
};
const liveSiteCopy = async () => { vi.stubEnv("NODE_ENV", "production"); return {}; };

it.each([
  ["a staff browser", staffCookie],
  ["a staff test", staffTest],
  ["a staff network", async () => { gate.staffNetwork = true; return {}; }],
  ["a copy of the site", liveSiteCopy],
] as [string, () => Promise<Record<string, string>>][])("keeps a step from %s apart, as our own", async (_name, arrange) => {
  const start = Date.now();
  const { token, key } = await issue();
  const headers = await arrange();
  const before = { ...doc(key) };
  at(start + 1000);
  gate.origin = "cloud_network";
  expect((await send({ link: token, step: "typed" }, headers)).status).toBe(204);
  expect(doc(key)).toEqual({ ...before, ours: { opened: start + 1000, typed: start + 1000, lastAt: start + 1000 } });
});

it("keeps our test and the recipient's later steps side by side", async () => {
  const start = Date.now();
  const { token, key, id } = await issue();
  at(start + 1000);
  await send({ link: token, step: "pressed" }, await staffCookie());
  at(start + 2000);
  await send({ link: token, step: "opened" });
  at(start + 3000);
  await send({ link: token, step: "opened" }, await staffCookie());
  const ours = { opened: start + 1000, pressed: start + 1000, lastAt: start + 3000 };
  expect(doc(key)).toMatchObject({ opened: start + 2000, lastAt: start + 2000, ours });
  expect(doc(key)).not.toHaveProperty("pressed");
  expect((await listLinks()).rows).toEqual([expect.objectContaining({ id, opened: start + 2000, lastAt: start + 2000, ours })]);
});

it("marks an open from a hosting network, until any step comes from elsewhere", async () => {
  const { token, key } = await issue();
  gate.origin = "cloud_network";
  await send({ link: token, step: "opened" });
  expect(doc(key).cloudOpen).toBe(true);
  gate.origin = undefined;
  await send({ link: token, step: "opened" });
  expect(doc(key).cloudOpen).toBe(false);
  gate.origin = "cloud_network";
  await send({ link: token, step: "opened" });
  expect(doc(key).cloudOpen).toBe(false);
});

it("answers 503 when storage fails", async () => {
  const { token } = await issue();
  const { sharedFakeFirestore } = await import("./helpers/fake-firestore");
  const broken = vi.spyOn(sharedFakeFirestore, "runTransaction").mockRejectedValueOnce(new Error("down"));
  expect((await send({ link: token, step: "opened" })).status).toBe(503);
  broken.mockRestore();
});

it("limits one address to 60 a minute", async () => {
  let status = 0;
  for (let i = 0; i < 61 && status !== 429; i++) status = (await send({ link: "0".repeat(48), step: "opened" })).status;
  expect(status).toBe(429);
});

it("lists 50 a page, newest first, with expired rows left out and nothing sealed", async () => {
  const start = Date.now();
  const first = await issue("first@example.test", "Old message");
  state.docs.set(first.key, { ...doc(first.key), createdAt: start - jobCheckLifetime - 1 });
  at(start);
  const { links } = await createJobEmailLinks({ destination: "home", label: "Batch",
    recipients: Array.from({ length: 25 }, (_, i) => `p${i}@example.test`) });
  expect(links).toHaveLength(25);
  at(start + 10);
  await createJobEmailLinks({ destination: "home", label: "Batch",
    recipients: Array.from({ length: 25 }, (_, i) => `q${i}@example.test`) });
  at(start + 20);
  const newest = await issue("new@example.test", "Newest");
  await send({ link: newest.token, step: "pressed" });
  const page = await listLinks();
  expect(page.on).toBe(true);
  expect(page.rows).toHaveLength(50);
  expect(page.rows[0]).toEqual({ id: newest.id, recipient: "new@example.test", label: "Newest", createdAt: start + 20,
    opened: start + 20, pressed: start + 20, lastAt: start + 20 });
  expect(page.next).toEqual({ id: page.rows[49].id, createdAt: start });
  const rest = await listLinks(page.next!);
  expect(rest.rows).toHaveLength(1);
  expect(rest.next).toBeNull();
  const all = [...page.rows, ...rest.rows];
  expect(new Set(all.map(row => row.id)).size).toBe(51);
  expect(JSON.stringify(all)).not.toMatch(/sealed|expires_at|first@|Old message/);
});

it("shows a row it cannot decrypt without its recipient, and says when recording is off", async () => {
  const { key, id } = await issue();
  state.docs.set(key, { ...doc(key), sealed: "not sealed" });
  gate.on = false;
  const page = await listLinks();
  expect(page.on).toBe(false);
  expect(page.rows).toEqual([{ id, createdAt: expect.any(Number) }]);
});

it("deletes only the link's own record", async () => {
  const { id } = await issue();
  state.docs.set("privateJobChecks/x", { emailRef: id });
  expect(await deleteLink("0".repeat(64))).toBe(false);
  expect(await deleteLink("../x")).toBe(false);
  expect(await deleteLink(id)).toBe(true);
  expect([...state.docs.keys()]).toEqual(["privateJobChecks/x"]);
});

it("is mounted behind CSRF, with its body read before the general parser", () => {
  expect(readFileSync("server/routes.ts", "utf8")).toContain('"/api/link-activity", csrfProtection, linkActivityRouter');
  const index = readFileSync("server/index.ts", "utf8");
  const guard = index.indexOf('app.post("/api/link-activity", ...linkActivityRequestGuard)');
  expect(guard).toBeGreaterThan(0);
  expect(guard).toBeLessThan(index.indexOf("const defaultJsonBody"));
});
