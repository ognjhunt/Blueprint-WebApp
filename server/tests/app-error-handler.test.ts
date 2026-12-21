// @vitest-environment node
/** The app's last error handler: what a sender is told, and what reaches the log. */
import express from "express";
import { readFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import path from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const lines = vi.hoisted(() => [] as string[]);
vi.mock("../logger", async (original) => {
  const actual = await original<typeof import("../logger")>();
  const pino = (await import("pino")).default;
  return { ...actual, logger: pino({ ...actual.loggerOptions, level: "debug" }, { write: (line: string) => { lines.push(line); } }) };
});

import { publicJobPagesRouter } from "../routes/public-job-pages";
import { appErrorHandler } from "../utils/appErrorHandler";
import { setShellProvider } from "../utils/publicShell";

const logged = () => lines.join("");
const entries = () => lines.map(line => JSON.parse(line));
let server: Server;
let base = "";
beforeAll(async () => {
  const app = express();
  app.use(express.json({ limit: "1kb" }));
  app.post("/api/thing", (_req, res) => { res.json({ ok: true }); });
  app.get("/api/broken", () => { throw new Error("the store is down"); });
  app.get("/api/thing/:id", (_req, res) => { res.json({}); });
  app.use(publicJobPagesRouter());
  app.get("/broken-page", () => { throw new Error("a file could not be sent"); });
  setShellProvider(async () => "<!doctype html><title>the site's page</title>");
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

describe("a page that cannot be answered", () => {
  const page = (url: string) => fetch(`${base}${url}`, { headers: { Accept: "text/html" } });

  it("answers an address cut off inside a letter with 404 and the site's page", async () => {
    const response = await page("/jobs/%E0%A4%A");
    expect(response.status).toBe(404);
    expect(response.headers.get("content-type")).toContain("text/html");
    expect(response.headers.get("cache-control")).toBe("no-cache");
    expect(await response.text()).toContain("the site's page");
    expect(entries()).toHaveLength(1);
  });

  it("answers a fault while sending a page with the site's page and one error line", async () => {
    const response = await page("/broken-page");
    expect(response.status).toBe(500);
    expect(await response.text()).toContain("the site's page");
    expect(entries()).toEqual([expect.objectContaining({ level: 50, path: "/broken-page" })]);
  });

  it("still answers an API address in JSON", async () => {
    const response = await page("/api/thing/%E0%A4%A");
    expect([response.status, await response.json()]).toEqual([400, { message: "We could not read that request." }]);
  });

  it("is registered after every page, so it sees their errors", () => {
    const source = readFileSync(path.resolve(import.meta.dirname, "../index.ts"), "utf8");
    const handler = source.indexOf("app.use(appErrorHandler)");
    for (const registration of ["registerRoutes(app)", "publicJobPagesRouter(", "setupVite(app", "serveStatic("]) {
      expect(source.lastIndexOf(registration), registration).toBeLessThan(handler);
    }
  });
});
