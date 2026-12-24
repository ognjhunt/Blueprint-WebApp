// @vitest-environment node
import express from "express";
import http from "node:http";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const listed = vi.hoisted(() => vi.fn());
vi.mock("../utils/companyProfiles", () => ({ companyPageListed: listed }));
vi.mock("../logger", () => ({ logger: { warn: vi.fn() } }));

import { companyPageRouter } from "../routes/company-page";
import { setShellProvider } from "../utils/publicShell";

let server: http.Server;
let base = "";

beforeAll(async () => {
  setShellProvider(async () => "the app");
  const app = express();
  app.use(companyPageRouter(30));
  app.use((_req, res) => { res.status(200).send("served as before"); });
  server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
});
afterAll(async () => { setShellProvider(null); await new Promise((resolve) => server.close(resolve)); });

const SLUG = `c-${"a".repeat(20)}`;
const status = async (path: string) => (await fetch(`${base}${path}`)).status;

describe("a company page's status", () => {
  it("is 404, unindexed and not kept, for a company the list does not name, and for no possible company without a read", async () => {
    listed.mockReset().mockResolvedValue(false);
    const response = await fetch(`${base}/companies/${SLUG}`);
    expect(response.status).toBe(404);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.headers.get("x-robots-tag")).toBe("noindex, nofollow");
    expect(await response.text()).toBe("the app");
    listed.mockClear();
    expect(await status("/companies/zzz")).toBe(404);
    expect(listed).not.toHaveBeenCalled();
  });

  it("stays 200 for a listed company, an unknown answer, a failed read, a slow one, a file and the list", async () => {
    for (const answer of [() => Promise.resolve(true), () => Promise.resolve(null),
      () => Promise.reject(new Error("no database")), () => new Promise<boolean>(() => {})]) {
      listed.mockReset().mockImplementation(answer);
      expect(await status(`/companies/${SLUG}`), String(answer)).toBe(200);
    }
    listed.mockReset().mockResolvedValue(false);
    expect(await status("/companies/logo.png")).toBe(200);
    expect(await status("/companies")).toBe(200);
    expect(listed).not.toHaveBeenCalled();
  });
});
