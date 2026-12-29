// @vitest-environment node
import express from "express";
import { createServer } from "node:http";
import type { Server } from "node:http";
import { afterEach, describe, expect, it, vi } from "vitest";

async function startServer() {
  const { default: siteContentRouter } = await import("../routes/site-content");
  const app = express();
  app.use("/api/site-content", siteContentRouter);
  const server = createServer(app);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
  const address = server.address();
  if (!address || typeof address === "string") {
    throw new Error("server failed to bind");
  }
  return {
    server,
    baseUrl: `http://127.0.0.1:${address.port}`,
  };
}

async function stopServer(server: Server) {
  await new Promise<void>((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())));
}

type SiteContent = { summary: string; queryThemes: string[]; pages: Array<{ path: string; title: string }>; definitions: Array<{ term: string; definition: string }>; safety: string };

describe("site-content route", () => {
  afterEach(() => { vi.unstubAllEnvs(); vi.resetModules(); });

  // Posting is off until both sides are ready (owner, 2026-12-21): an agent reading this is told what a site can do now.
  it("describes the check, and says a job cannot be posted yet, while posting is off", async () => {
    vi.stubEnv("VITE_POSTING_OPEN", "");
    vi.resetModules();
    const { server, baseUrl } = await startServer();
    try {
      const payload = (await (await fetch(`${baseUrl}/api/site-content`)).json()) as SiteContent;
      expect(payload.summary).toContain("measured AI robot runs and compare labor and operating costs");
      expect(payload.summary).toContain("free, needs no email or account and stays private");
      expect(payload.summary).toContain("cannot certify performance or safety on site");
      expect(payload.definitions.map(({ term }) => term)).toEqual(["Fullshift", "Site sign-up"]);
      expect(payload.definitions[1].definition).toContain("A request never posts the job.");
      expect(payload.pages.find(page => page.path === "/post")?.title).toBe("Check my job");
      expect(payload.pages.find(page => page.path === "/jobs")?.title).toBe("Earlier job posts");
      expect(payload.pages.some(page => page.path === "/contact/robot-team")).toBe(false);
      expect(payload.queryThemes).toContain("robot cost compared with avoidable labor");
      expect(payload.summary).toContain("The business buys or finances equipment.");
      expect(payload.summary).toContain("A private review or setup alert never authorizes a purchase.");
      expect(JSON.stringify(payload)).not.toMatch(/job packet|can post a job|\bpilot\b|trial available|find work your robots|robot deployment companies|\$\s?\d/i);
    } finally {
      await stopServer(server);
    }
  });

  // The words below describe a posted job, so they are read with posting on.
  it("returns capture-grounded public summaries without upgrading support signals into operational proof", async () => {
    vi.stubEnv("VITE_POSTING_OPEN", "1");
    vi.resetModules();
    const { server, baseUrl } = await startServer();
    try {
      const response = await fetch(`${baseUrl}/api/site-content`);
      expect(response.status).toBe(200);
      const payload = (await response.json()) as {
        summary: string;
        definitions: Array<{ term: string; definition: string }>;
        safety: string;
      };

      // Simulation is switched off (owner, 2026-12-24): the summary names none, and bounds the first look instead.
      expect(payload.summary).not.toMatch(/simulat/i);
      expect(payload.summary).toContain("The first look is a bounded estimate; it is not physical proof and never certifies physical performance or safety.");
      expect(payload.summary).not.toContain("Task Evaluation Run");
      expect(payload.definitions).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            term: "Job packet",
            definition: expect.stringContaining("Fullshift's one service for a site"),
          }),
        ]),
      );
      // Launch copy (2026-11-20, a-006 to a-010, a-047): only the words a reader of the public pages needs. Pipeline's
      // internal vocabulary, other companies' products and the retired pilot frame are not served.
      expect(payload.definitions.map(({ term }) => term)).toEqual(["Fullshift", "Site sign-up", "Job packet"]);
      expect(payload.safety).toBe("This endpoint returns public summaries only.");
      expect(JSON.stringify(payload)).not.toMatch(/Pipeline|abstention|claim ceiling|Site-Task Testbed|Ground truth|Google|Waymo|\bpilot\b|\bbrief\b|\bpartner\b/i);
      // The frame of 2026-11-12: free for sites, no price stated, a job packet whose summary deployment companies
      // see only with the site's permission, the video private; Fullshift's own early trial is no longer described (2026-11-14).
      expect(JSON.stringify(payload)).toContain("Free for everyone. Nothing is charged today.");
      // A job is posted from its description; a video is optional (owner, 2026-11-29).
      expect(payload.summary).toContain("Fullshift turns a site's description of one recurring job into a job packet.");
      expect(payload.summary).toContain("a video is optional");
      expect(payload.summary).not.toMatch(/judge|evaluate the packet|receive the packet/i);
      expect(payload.summary).toContain("We add a first look at which robots could fit when we have enough detail. We use published specifications and a cited track record.");
      expect(payload.summary).not.toMatch(/early trial|openly available/i);
      // Sharing is the service (2026-11-12): the job packet goes to approved companies; contact details only by introduction.
      expect(payload.summary).toContain("The packet includes any video the site adds, without sound. Fullshift sends each job automatically to the deployment companies it has approved.");
      // A deployment offer (owner, 2026-11-28: "deployment", never "pilot").
      expect(payload.summary).toContain("Fullshift sends each job automatically to the deployment companies it has approved. A company can publish a deployment offer, and a site whose job fits it on paper can ask for it.");
      expect(payload.summary).toContain("A site sees each company's name and website with its answer, and its own name, address and contact details go to a company only when the site accepts that company.");
      expect(payload.summary).not.toMatch(/stays private|only the summary/);
      expect(payload.summary).not.toMatch(/never sees? the site's own sentence/);
      expect(payload.summary).not.toMatch(/proves it|which did best|top AI robots|paper check/);
      expect(JSON.stringify(payload.pages)).not.toMatch(/\$\s?\d/);
      expect(JSON.stringify(payload)).not.toMatch(/compare delivery proposals|full evaluation|join by invitation|evaluated free when invited/);
      expect(JSON.stringify(payload)).not.toContain("books it in one step");
      // Stress test 2026-11-29 (J-21; owner-approved words): a site outside the United States is saved, never listed.
      expect(JSON.stringify(payload)).toContain("anyone at a site in the United States can post a job");
      expect(JSON.stringify(payload)).not.toContain("anyone can post a job");
      expect(JSON.stringify(payload)).not.toMatch(/\$2,500|No pilot, no fee/);
      // Page and offer copy never speaks of matching sites to teams.
      const offerCopy = JSON.stringify([
        (payload as unknown as { pages: unknown }).pages,
        payload.definitions.filter(({ term }) => /recommendation|sign-up/i.test(term)),
      ]);
      expect(offerCopy).not.toMatch(/\bmatch(?:ed|es|ing)?\b/i);
      expect(JSON.stringify(payload)).not.toContain("per-episode rate");
      expect(JSON.stringify(payload)).not.toMatch(/Policy Shortlist|Robot Match|Policy Improvement Run|Post-Training Data Package/);
      expect(payload.safety).not.toMatch(/coming soon|not launched|not ready|placeholder/i);
    } finally {
      await stopServer(server);
    }
  });
});

describe("site-content while simulation is off", () => {
  it("names no simulation", async () => {
    const express = (await import("express")).default;
    const { createServer } = await import("node:http");
    const { default: router } = await import("../routes/site-content");
    const app = express(); app.use("/api/site-content", router);
    const server = createServer(app);
    await new Promise<void>(resolve => server.listen(0, "127.0.0.1", () => resolve()));
    try {
      const { port } = server.address() as { port: number };
      const body = await (await fetch(`http://127.0.0.1:${port}/api/site-content`)).json();
      expect(JSON.stringify([body.definitions, body.queryThemes])).not.toMatch(/simulation/i);
    } finally { await new Promise<void>(resolve => server.close(() => resolve())); }
  });
});
