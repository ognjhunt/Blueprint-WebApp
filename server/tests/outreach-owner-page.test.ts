// @vitest-environment node
/**
 * The owner's outreach page (`/admin/outreach`), what it needs for asking AI-robot deployment companies by hand
 * (2026-12-06): the "Web form" channel, the answer "Would look", "Add a company" (a research record like the prospects,
 * owner-only, a known domain refused), the AI-robot list tag on a row (information only), and the counts by source tag
 * (`goalCounts.sourceCounts`) with no names or emails.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import express from "express";
import { createServer, type Server } from "node:http";

import { sharedFakeFirestoreState as state } from "./helpers/fake-firestore";

vi.mock("../../client/src/lib/firebaseAdmin", async () => {
  const { sharedFakeFirestore } = await import("./helpers/fake-firestore");
  return { dbAdmin: sharedFakeFirestore, storageAdmin: null, authAdmin: null,
    default: { firestore: { FieldValue: { serverTimestamp: () => "server-time" } } } };
});
vi.mock("../logger", () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }));
vi.mock("../utils/access-control", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../utils/access-control")>()),
  hasAnyRole: vi.fn(async (res: { locals: { firebaseUser?: { roles?: string[] } } }, roles: string[]) =>
    roles.some((role) => (res.locals.firebaseUser?.roles ?? []).includes(role))),
}));
const readCounts = vi.hoisted(() => vi.fn());
vi.mock("../utils/outreachSourceCounts", () => ({ readOutreachSourceCounts: readCounts }));

const router = (await import("../routes/admin-robot-teams")).default;
const { sourceCounts } = await import("../utils/goalCounts");
const { listMatchableRobotTeams } = await import("../utils/robotTeamRegistry");
import type { RobotTeamRecord } from "../types/robot-team-registry";

function team(overrides: Partial<RobotTeamRecord> = {}): RobotTeamRecord {
  return { id: "team-a", name: "Team A", status: "prospect", capability: {}, fieldProvenance: {}, website: "https://www.mecka.ai/",
    createdAt: "2026-10-01T00:00:00.000Z", updatedAt: "2026-10-02T00:00:00.000Z", ...overrides };
}

let server: Server; let base: string;
beforeEach(async () => {
  state.docs.clear();
  readCounts.mockReset();
  state.docs.set("robotTeams/team-a", team() as never);
  state.docs.set("robotTeams/team-b", team({ id: "team-b", name: "Team B", website: "https://team-b.test" }) as never);
  const app = express(); app.use(express.json());
  app.use((req, res, next) => {
    const identity = req.headers["x-fixture-identity"];
    if (identity === "founder") res.locals.firebaseUser = { uid: "founder-uid", email: "founder@example.test", roles: ["admin"] };
    if (identity === "company") res.locals.firebaseUser = { uid: "company-uid", email: "lead@team-b.test", roles: [] };
    next();
  });
  app.use(router);
  server = createServer(app); await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
});
afterEach(async () => { await new Promise<void>((resolve) => server.close(() => resolve())); });

const post = (path: string, body: unknown, identity = "founder") => fetch(`${base}${path}`, {
  method: "POST", headers: { "content-type": "application/json", "x-fixture-identity": identity }, body: JSON.stringify(body) });
const get = (path: string, identity = "founder") => fetch(`${base}${path}`, { headers: { "x-fixture-identity": identity } });

describe("channel and answer", () => {
  it("records Web form as a channel and Would look as an answer, and still refuses an unknown one", async () => {
    const saved = await post("/team-b/outreach", { contactedOn: "2026-12-06", channel: "web_form", answer: "would_look" });
    expect(saved.status).toBe(200);
    expect((await saved.json()).outreach).toMatchObject({ channel: "web_form", answer: "would_look" });
    expect((await post("/team-b/outreach", { channel: "carrier_pigeon" })).status).toBe(400);
    // Recording it changes nothing about the record's status.
    expect((state.docs.get("robotTeams/team-b") as RobotTeamRecord).status).toBe("prospect");
  });
});

describe("Add a company", () => {
  it("creates a research record of the prospects' shape and status from a name and a website, for the owner only", async () => {
    expect((await post("/outreach/companies", { name: "Ultra", website: "ultra.tech" }, "company")).status).toBe(403);
    expect((await post("/outreach/companies", { name: "Ultra", website: "ultra.tech" }, "nobody")).status).toBe(401);
    const added = await post("/outreach/companies", { name: "Ultra", website: "ultra.tech" });
    expect(added.status).toBe(201);
    const { row } = await added.json();
    expect(row).toMatchObject({ teamId: "team-ultra", name: "Ultra", website: "https://ultra.tech", status: "prospect", outreach: null,
      referenceGroup: "A" });
    const stored = state.docs.get("robotTeams/team-ultra") as Record<string, unknown>;
    expect(stored).toEqual({ id: "team-ultra", name: "Ultra", website: "https://ultra.tech", status: "prospect", capability: {},
      fieldProvenance: {}, createdAt: expect.any(String), updatedAt: stored.createdAt, addedBy: "founder@example.test" });
    // The same keys as a researched prospect, plus who added it.
    expect(Object.keys(stored).filter(key => key !== "addedBy").sort())
      .toEqual(Object.keys(team({ id: "x" })).sort().filter(key => key !== "capabilityDescription"));
    const listed = await (await get("/outreach")).json();
    expect(listed.rows.map((r: { teamId: string }) => r.teamId)).toContain("team-ultra");
    // A prospect, as the researched ones: it is matched as they are, and claims nothing.
    const matchable = await listMatchableRobotTeams({ statuses: ["prospect"] });
    expect(matchable.map(t => t.id)).toContain("team-ultra");
    // Who added it stays with the owner: no registry read carries it.
    expect(matchable.find(t => t.id === "team-ultra")).not.toHaveProperty("addedBy");
  });

  it("refuses a website whose domain already has a record, with or without www, and asks for nothing else", async () => {
    for (const website of ["mecka.ai", "https://www.mecka.ai/about", "http://MECKA.ai"]) {
      const refused = await post("/outreach/companies", { name: "Mecka again", website });
      expect(refused.status).toBe(409);
      expect(await refused.json()).toMatchObject({ code: "research_company_domain_exists", existing: { teamId: "team-a", name: "Team A" },
        error: "A record for mecka.ai is already on the list: Team A." });
    }
    expect((await post("/outreach/companies", { name: "Only a name" })).status).toBe(400);
    expect((await post("/outreach/companies", { name: "Bad", website: "not a site" })).status).toBe(400);
    expect((await post("/outreach/companies", { name: "Extra", website: "extra.test", email: "x@extra.test" })).status).toBe(400);
    // A second company of the same name on another domain gets its own id.
    expect((await post("/outreach/companies", { name: "Team B", website: "team-b-two.test" })).status).toBe(201);
    expect(state.docs.has("robotTeams/team-team-b")).toBe(true);
    expect([...state.docs.keys()].filter(key => key.startsWith("robotTeams/"))).toHaveLength(3);
  });
});

describe("the AI-robot list tag", () => {
  it("tags a row whose website is on the list with its group, leaves others untagged, and hides or changes nothing", async () => {
    const body = await (await get("/outreach")).json();
    const byId = Object.fromEntries(body.rows.map((r: { teamId: string }) => [r.teamId, r]));
    expect(byId["team-a"].referenceGroup).toBe("B");
    expect(byId["team-b"].referenceGroup).toBeNull();
    expect(body.rows).toHaveLength(2);
    // Information only: the stored records carry no tag.
    expect(state.docs.get("robotTeams/team-a")).not.toHaveProperty("referenceGroup");
  });
});

describe("the counts by source tag", () => {
  it("are the three tallies outreach-counts.ts prints: applications (not invitations), approved companies, site jobs (not test jobs)", () => {
    const counts = sourceCounts({
      access: [
        { status: "applied", source: "application", arrivalSource: { ref: "meetup" }, email: "someone@example.test", name: "Some One" },
        { status: "approved", source: "application", arrivalSource: { ref: "meetup" } },
        { status: "approved", source: "invite" },
        { status: "declined", source: "application" },
      ],
      siteJobs: [
        { request: { buyerType: "site_operator" }, context: { arrivalSource: { utmSource: "LinkedIn" } } },
        { request: { buyerType: "site_operator" } },
        { request: { buyerType: "site_operator" }, internal_test: { label: "fixture" }, context: { arrivalSource: { ref: "test" } } },
        { request: { buyerType: "robot_team" }, context: { arrivalSource: { ref: "other" } } },
      ],
    });
    expect(counts).toEqual({ applicationsBySource: { "ref=meetup": 2, none: 1 }, approvedBySource: { "ref=meetup": 1, none: 1 },
      siteJobsBySource: { "utm_source=linkedin": 1, none: 1 } });
    expect(JSON.stringify(counts)).not.toMatch(/@|Some One/);
  });

  it("are served read-only to the owner only", async () => {
    readCounts.mockResolvedValue({ applicationsBySource: { none: 2 }, approvedBySource: { none: 1 }, siteJobsBySource: {} });
    expect((await get("/outreach/sources", "company")).status).toBe(403);
    const response = await get("/outreach/sources");
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true, counts: { applicationsBySource: { none: 2 }, approvedBySource: { none: 1 }, siteJobsBySource: {} } });
    expect((await post("/outreach/sources", {})).status).toBe(404);
  });
});
