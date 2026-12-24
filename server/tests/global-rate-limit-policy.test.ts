// @vitest-environment node
/**
 * One address is often a whole warehouse. A site's film going up (a part every four seconds), a company's video coming
 * down (many Range reads) and the Pipeline's signed calls must not spend the budget that everything else shares.
 */
import express from "express";
import { createServer, type Server } from "node:http";
import { afterEach, describe, expect, it } from "vitest";

import { apiRateLimiters } from "../utils/globalRateLimitPolicy";

let server: Server | undefined;
afterEach(() => { server?.closeAllConnections(); server?.close(); });

async function api() {
  const app = express();
  app.use("/api", apiRateLimiters(), (_req, res) => { res.json({}); });
  server = createServer(app);
  await new Promise<void>(resolve => server!.listen(0, "127.0.0.1", resolve));
  const base = `http://127.0.0.1:${(server.address() as { port: number }).port}/api`;
  return async (url: string, times: number, method = "GET") => {
    const counts: Record<number, number> = {};
    for (let i = 0; i < times; i += 1) {
      const response = await fetch(`${base}${url}`, { method });
      await response.arrayBuffer();
      counts[response.status] = (counts[response.status] ?? 0) + 1;
    }
    return counts;
  };
}

describe("the baseline /api limit", () => {
  it.each([
    ["PUT", "/self-capture/uploads/token/parts/3"],
    ["GET", "/self-capture/uploads/token/parts"],
    ["POST", "/self-capture/uploads/token/parts/complete"],
    ["GET", "/company-media/jobs/job-1/video.mp4?expires=1&signature=x"],
    ["POST", "/internal/pipeline/attachments"],
    ["POST", "/fleet/watch"],
    ["POST", "/fleet/stations"],
    ["POST", "/fleet/live"],
    ["POST", "/fleet/shifts"],
    ["POST", "/fleet/submit"],
  ])("lets %s %s through 400 times, and the rest of the site is still open", async (method, url) => {
    const ask = await api();
    expect(await ask(url, 400, method)).toEqual({ 200: 400 });
    expect(await ask("/site-task-brief/token/status", 1)).toEqual({ 200: 1 });
  });

  it("still limits every other address, and a spent budget does not stop an upload", async () => {
    const ask = await api();
    expect(await ask("/inbound-request", 302, "POST")).toEqual({ 200: 300, 429: 2 });
    for (const url of ["/auth/x", "/job-check", "/workspace/tasks", "/self-capture/uploads/token", "/company-media-x",
      "/site-worlds/sessions", "/task-evaluation-result-downloads/x",
      "/fleet/pair", "/fleet/job-pair", "/fleet/stations-x"]) {
      expect(await ask(url, 1), url).toEqual({ 429: 1 });
    }
    expect(await ask("/self-capture/uploads/token/parts/1", 1, "PUT")).toEqual({ 200: 1 });
  });

  it("leaves a visit measurement to its own limit, so counting visits never spends the shared one", async () => {
    const ask = await api();
    expect(await ask("/measurement", 301, "POST")).toEqual({ 200: 301 });
    expect(await ask("/Measurement/", 1, "POST")).toEqual({ 200: 1 });
    expect(await ask("/measurement", 301)).toEqual({ 200: 300, 429: 1 });
    expect(await ask("/measurement-x", 1, "POST")).toEqual({ 429: 1 });
  });

  it("gives browser error reports a small limit of their own, so they never spend the shared one", async () => {
    const ask = await api();
    expect(await ask("/errors", 31, "POST")).toEqual({ 200: 30, 429: 1 });
    expect(await ask("/inbound-request", 300, "POST")).toEqual({ 200: 300 });
    expect(await ask("/Errors/", 1, "POST")).toEqual({ 429: 1 });
  });

  it("limits the signed routes too, higher", async () => {
    const ask = await api();
    expect(await ask("/Self-Capture/uploads/token/parts/1", 3001, "PUT")).toEqual({ 200: 3000, 429: 1 });
  }, 60_000);
});
