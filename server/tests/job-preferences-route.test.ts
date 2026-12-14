// @vitest-environment node
/**
 * A deployment company's job preferences (the "first yes" design, section 4, 2026-12-14): saved on its own account record
 * beside its email choices, from Find jobs' card or Settings, checked as an offer's limits are; Skip closes the card for
 * good. OFFLINE: the real workspace routes against the fake Firestore.
 */
import express from "express";
import { createServer, type Server } from "node:http";
import { createHash } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sharedFakeFirestoreState as state } from "./helpers/fake-firestore";

vi.mock("../../client/src/lib/firebaseAdmin", async () => {
  const { sharedFakeFirestore, FAKE_FIELD_DELETE } = await import("./helpers/fake-firestore");
  return { default: { firestore: { FieldValue: { serverTimestamp: () => "SERVER_TIMESTAMP", delete: () => FAKE_FIELD_DELETE } } },
    dbAdmin: sharedFakeFirestore, authAdmin: null, storageAdmin: null };
});
vi.mock("../logger", () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }));
vi.mock("../utils/accountInvitations", () => ({ accountHasAdmission: vi.fn(async () => true) }));

const EMAIL = "uid-company@example.com";
const CONTACT = `robotTeamAccess/${createHash("sha256").update(EMAIL).digest("hex")}`;
let server: Server;
let base = "";

beforeEach(async () => {
  state.docs.clear();
  state.docs.set("users/uid-company", { buyerType: "robot_team", name: "Company Person" });
  state.docs.set("users/uid-site", { buyerType: "site_operator", name: "Site Person" });
  state.docs.set(CONTACT, { email: EMAIL, status: "approved" });
  const { default: router } = await import("../routes/workspace");
  const app = express();
  app.use(express.json());
  app.use((req, res, next) => {
    res.locals.firebaseUser = { uid: req.headers["x-user"] || "", email: `${req.headers["x-user"]}@example.com`,
      email_verified: req.headers["x-unverified"] !== "1" };
    next();
  });
  app.use(router);
  server = createServer(app);
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
});
afterEach(async () => {
  server.closeAllConnections();
  await new Promise<void>(resolve => server.close(() => resolve()));
});

async function api(path: string, method: string, body?: unknown, headers: Record<string, string> = {}) {
  const response = await fetch(`${base}${path}`, { method, headers: { "content-type": "application/json", "x-user": "uid-company", ...headers },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  return { status: response.status, body: await response.json().catch(() => ({})) };
}
const user = () => state.docs.get("users/uid-company") as Record<string, any>;
const PREFERENCES = { kinds: ["palletizing", "unloading"], states: ["TX"], minHoursPerWeek: 20, maxKg: 22.7, earliestStart: "one_to_three_months" };

describe("saving job preferences", () => {
  it("saves them from Find jobs, closes the card and chooses matching jobs for new-job emails", async () => {
    const saved = await api("/job-preferences", "PUT", { preferences: PREFERENCES, from: "find_jobs" });
    expect(saved).toMatchObject({ status: 200, body: { ok: true } });
    expect(user().jobPreferences).toMatchObject(PREFERENCES);
    expect(Date.parse(user().jobPreferences.updatedAtIso)).not.toBeNaN();
    expect(typeof user().jobPreferencesAskClosedAtIso).toBe("string");
    expect(user().updatePreferences).toMatchObject({ newsletter: false, newJobAlerts: true, jobEmailJobs: "fits_preferences", source: "settings" });
    // The company's record reads this account's email choices from now on, as a save in Settings binds it.
    expect(state.docs.get(CONTACT)).toMatchObject({ preferencesAccountUid: "uid-company", newJobAlertsOptIn: true });
    // Settings reads them back; nothing else is in the account's reply about them.
    const read = await api("/", "GET");
    expect(read.body.profile.jobPreferences).toMatchObject(PREFERENCES);
    expect(read.body.profile.updatePreferences.jobEmailJobs).toBe("fits_preferences");
  });

  it("keeps the company's other email choices when the card chooses matching jobs", async () => {
    state.docs.set("users/uid-company", { ...user(), updatePreferences: { newsletter: true, newJobAlerts: false, jobEmailJobs: "every",
      jobEmailDigest: true, source: "settings", updatedAtIso: "2026-12-01T00:00:00.000Z", version: "optional-updates-v3" } });
    await api("/job-preferences", "PUT", { preferences: { kinds: ["cleaning"] }, from: "find_jobs" });
    expect(user().updatePreferences).toMatchObject({ newsletter: true, newJobAlerts: false, jobEmailJobs: "fits_preferences", jobEmailDigest: true });
  });

  it("leaves the email choice to the company when saved in Settings, and clears them there", async () => {
    await api("/job-preferences", "PUT", { preferences: { earliestStart: "over_three_months" }, from: "settings" });
    expect(user().jobPreferences).toMatchObject({ earliestStart: "over_three_months" });
    expect(user().updatePreferences).toBeUndefined();
    expect(typeof user().jobPreferencesAskClosedAtIso).toBe("string");
    const cleared = await api("/job-preferences", "PUT", { preferences: null, from: "settings" });
    expect(cleared.status).toBe(200);
    expect(user().jobPreferences).toBeNull();
    expect((await api("/", "GET")).body.profile.jobPreferences).toBeNull();
  });

  it.each([
    ["an unknown kind", { kinds: ["juggling"] }], ["an unknown state", { states: ["ZZ"] }],
    ["hours that are not whole", { minHoursPerWeek: 7.5 }], ["a weight over the offer's limit", { maxKg: 100_001 }],
    ["a weight under it", { maxKg: 0 }], ["an unknown start", { earliestStart: "asap" }], ["another field", { siteName: "x" }],
  ])("refuses %s and saves nothing", async (_label, preferences) => {
    const refused = await api("/job-preferences", "PUT", { preferences, from: "settings" });
    expect(refused.status).toBe(400);
    expect(user().jobPreferences).toBeUndefined();
  });

  it("refuses a body without where it came from, or with more", async () => {
    expect((await api("/job-preferences", "PUT", { preferences: {} })).status).toBe(400);
    expect((await api("/job-preferences", "PUT", { preferences: {}, from: "settings", jobEmailJobs: "every" })).status).toBe(400);
  });

  it("is a deployment company's own: a site account and an unverified address are refused", async () => {
    expect((await api("/job-preferences", "PUT", { preferences: {}, from: "settings" }, { "x-user": "uid-site" })).status).toBe(403);
    expect((await api("/job-preferences/skip", "POST", {}, { "x-user": "uid-site" })).status).toBe(403);
    expect((await api("/job-preferences", "PUT", { preferences: {}, from: "settings" }, { "x-unverified": "1" })).status).toBe(403);
    expect(state.docs.get("users/uid-site")).not.toHaveProperty("jobPreferences");
    expect((await api("/", "GET", undefined, { "x-user": "uid-site" })).body.profile).not.toHaveProperty("jobPreferences");
  });
});

describe("skipping the card", () => {
  it("closes it for good and saves nothing else", async () => {
    expect((await api("/job-preferences/skip", "POST", {})).status).toBe(200);
    const closed = user().jobPreferencesAskClosedAtIso;
    expect(typeof closed).toBe("string");
    expect(user()).not.toHaveProperty("jobPreferences");
    expect(user()).not.toHaveProperty("updatePreferences");
    await api("/job-preferences/skip", "POST", {});
    expect(user().jobPreferencesAskClosedAtIso).toBe(closed);
  });
});
