// @vitest-environment node
import express from "express";
import fs from "fs/promises";
import http from "http";
import os from "os";
import path from "path";
import { fileURLToPath } from "url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { isRemovedPublicAsset, redirectRemovedPublicAssets } from "../utils/removedPublicAssets";
import { registerLegacyPublicRedirects } from "../utils/legacyPublicRedirects";
import { serveStatic } from "../vite";

let root = "";
let server: http.Server;
let baseUrl = "";

beforeAll(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), "blueprint-removed-assets-"));
  await fs.mkdir(path.join(root, "proof"), { recursive: true });
  await fs.mkdir(path.join(root, "brand"), { recursive: true });
  await fs.mkdir(path.join(root, "illustrations"), { recursive: true });
  await fs.writeFile(path.join(root, "index.html"), "home shell", "utf8");
  await fs.writeFile(path.join(root, "proof", "fullshift-proof-reel.mp4"), "reel", "utf8");
  await fs.writeFile(path.join(root, "brand", "wordmark.svg"), "<svg/>", "utf8");
  await fs.writeFile(path.join(root, "illustrations", "site-package-diagram.svg"), "<svg/>", "utf8");

  const app = express();
  registerLegacyPublicRedirects(app);
  redirectRemovedPublicAssets(app);
  serveStatic(app, root, { routePatterns: ["/"] });
  server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("no TCP address");
  baseUrl = `http://127.0.0.1:${address.port}`;
});

afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
  await fs.rm(root, { recursive: true, force: true });
});

describe("removed public assets", () => {
  it.each([
    "/generated/humanoid-readiness-2026-06-03/humanoid-proof-board.png",
    "/generated/wam-policy-eval-pov-2026-06-25/dishwasher-pov.jpg",
    "/editorial/2026-06-06/robot-team-eval-workflow.png",
    "/redesign/rollout-strip.png",
    "/proof/cup-evaluation/provenance.json",
    "/proof/blueprint-site-motion-loop.mp4",
    "/illustrations/task-evaluation/02-arm-evaluation.webp",
    "/siteworld-f5fd54898cfb-runtime-reference.png",
    "/brand/wordmark-paper.svg",
  ])("answers %s with 301 to the home page", async (assetPath) => {
    const response = await fetch(`${baseUrl}${assetPath}`, { redirect: "manual" });
    expect(response.status).toBe(301);
    expect(response.headers.get("location")).toBe("/");
  });

  it.each(["GET", "HEAD"])("keeps old reel links working on %s", async (method) => {
    const url = `${baseUrl}/proof/blueprint-proof-reel.mp4?ref=source%2Fexternal`;
    const old = await fetch(url, { method, redirect: "manual" });
    expect(old.status).toBe(301);
    expect(old.headers.get("location")).toBe("/proof/fullshift-proof-reel.mp4?ref=source%2Fexternal");
    const current = await fetch(url, { method });
    expect(current.status).toBe(200);
    expect(current.headers.get("content-type")).toContain("video/mp4");
    expect(await current.text()).toBe(method === "HEAD" ? "" : "reel");
  });

  it.each([
    "/proof/fullshift-proof-reel.mp4",
    "/brand/wordmark.svg",
    "/illustrations/site-package-diagram.svg",
  ])("still serves the kept asset %s", async (assetPath) => {
    const response = await fetch(`${baseUrl}${assetPath}`, { redirect: "manual" });
    expect(response.status).toBe(200);
  });

  it("lists no address that a file in client/public still serves", async () => {
    const publicDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../client/public");
    const entries = await fs.readdir(publicDir, { recursive: true, withFileTypes: true });
    const served = entries
      .filter((entry) => entry.isFile())
      .map((entry) => `/${path.relative(publicDir, path.join(entry.parentPath, entry.name)).split(path.sep).join("/")}`);
    expect(served.length).toBeGreaterThan(0);
    for (const address of served) {
      expect(
        isRemovedPublicAsset(address),
        `${address}: this address is in the removed-assets list; take it out of the list before adding a file here`,
      ).toBe(false);
    }
  });
});
