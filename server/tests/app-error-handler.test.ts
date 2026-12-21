// @vitest-environment node
/** The app's last error handler: what a sender is told, and what reaches the log. */
import express from "express";
import { createServer, type Server } from "node:http";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const lines = vi.hoisted(() => [] as string[]);
vi.mock("../logger", async (original) => {
  const actual = await original<typeof import("../logger")>();
  const pino = (await import("pino")).default;
  return { ...actual, logger: pino({ ...actual.loggerOptions, level: "debug" }, { write: (line: string) => { lines.push(line); } }) };
});

import { appErrorHandler } from "../utils/appErrorHandler";

const logged = () => lines.join("");
const entries = () => lines.map(line => JSON.parse(line));
let server: Server;
let base = "";
beforeAll(async () => {
  const app = express();
  app.use(express.json({ limit: "1kb" }));
  app.post("/api/thing", (_req, res) => { res.json({ ok: true }); });
  app.get("/api/broken", () => { throw new Error("the store is down"); });
  app.use(appErrorHandler);
  server = createServer(app);
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
});
afterAll(() => { server.close(); });
beforeEach(() => { lines.length = 0; });

const post = async (body: string) => {
  const response = await fetch(`${base}/api/thing`, { method: "POST", headers: { "Content-Type": "application/json" }, body });
  return { status: response.status, body: await response.json() };
};

describe("a request body that is not JSON", () => {
  it.each([
    '{"email":"person@example.com","address":"12 Elm Street",}',
    "person@example.com 12 Elm Street",
    '"12 Elm Street person@example.com',
  ])("is refused as unreadable, and none of it is logged: %s", async (body) => {
    expect(await post(body)).toEqual({ status: 400, body: { message: "We could not read that request." } });
    expect(logged()).not.toMatch(/person|Elm|example\.com/);
    expect(entries()).toEqual([expect.objectContaining({ level: 40, status: 400, path: "/api/thing" })]);
    expect(entries()[0].err?.stack).toBeUndefined();
  });
});

it("keeps the too-large sentence", async () => {
  expect(await post(JSON.stringify({ words: "x".repeat(2000) })))
    .toEqual({ status: 413, body: { message: "That was too large to send." } });
  expect(logged()).not.toContain("xxxx");
});

it("says the fault is ours for a fault that is ours, and logs its cause", async () => {
  const response = await fetch(`${base}/api/broken`);
  expect([response.status, await response.json()])
    .toEqual([500, { message: "Something went wrong on our side. Please try again." }]);
  expect(entries()).toEqual([expect.objectContaining({ level: 50,
    err: expect.objectContaining({ message: "the store is down", stack: expect.any(String) }) })]);
});
