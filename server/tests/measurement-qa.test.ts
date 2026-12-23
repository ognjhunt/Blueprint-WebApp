// @vitest-environment node
import { randomUUID } from "node:crypto";
import type { Request, Response } from "express";
import { afterEach, expect, it, vi } from "vitest";
import { sharedFakeFirestore as store, sharedFakeFirestoreState as state } from "./helpers/fake-firestore";
import { adRegistry, CHECK_AD_NOTICE, pilotCampaign, REVIEW_PERMISSION, shelfAd } from "../../client/src/lib/paidSource";
import { UPDATE_VERSION, WAITLIST_VERSION } from "../../client/src/lib/taskUpdates";
import type { MeasurementEvent } from "../../client/src/lib/measurementContract";

vi.mock("../../client/src/lib/firebaseAdmin", async () => ({
  dbAdmin: (await import("./helpers/fake-firestore")).sharedFakeFirestore,
}));

import { dailyCapSubjectKey } from "../utils/durableDailyCaps";
import { staffQaCookie } from "../utils/staffQa";
import { beginJobCheck, listJobChecks } from "../utils/jobCheckArchive";
import { jobActivity } from "../utils/jobActivity";
import { checkAttribution, ingestMeasurement, recordOutcome, readMeasurementRange } from "../utils/measurement";
import { buildMeasurementReport } from "../utils/measurementReport";
import { readFacilities, verifiedByAd, waitlistedByAd } from "../utils/facilityAttribution";
import { readUsage } from "../utils/campaignCosts";

vi.mock("../utils/measurementVendors", () => ({
  forwardMeasurement: vi.fn(async () => {}), forwardMeta: vi.fn(async () => {}),
}));

afterEach(() => { state.docs.clear(); vi.unstubAllEnvs(); });

it("excludes exact marked sessions across report boundaries and keeps every check in operational usage", async () => {
  const now = Date.now();
  const start = now - 20_000;
  const range = { start, end: now, zone: "UTC" as const, from: "", until: "" };
  const db = store as unknown as FirebaseFirestore.Firestore;
  for (const [key, staff, fromReview] of [["qa", true, false], ["review", false, true], ["customer", false, false]] as const) {
    const session = staff ? "qa-session" : fromReview ? "review-session" : "real-session";
    const at = staff ? start - 1 : start + 1;
    const sample = { analytics: true, visitor: "same-browser", session, device: "mobile", replay: true,
      marketing: true, page: "post", tags: { source: "ig", medium: "paid_social", ad: shelfAd } } as const;
    const save = (id: string, row: MeasurementEvent) => state.docs.set("websiteMeasurements/" + id, row);
    const checkId = dailyCapSubjectKey("measurement-check_completed", key);
    state.docs.set("privateJobChecks/" + key, { internalTest: staff, startedAt: at, status: "completed", sealedTask: "private" });
    save("outcome_" + checkId, { ...sample, name: "check_completed", at, id: checkId });
    save("client_" + key, { ...sample, name: "page_view", at: start + 2, id: "view-" + key });
    const verifiedAt = start + 3;
    const verifyId = dailyCapSubjectKey("measurement-email_verified", key);
    state.docs.set("privateTaskUpdates/" + key, { status: "verified", version: UPDATE_VERSION, firstVerifiedAt: verifiedAt,
      ...(fromReview ? { qualification: { stage: "excluded", reason: "test", evidence: [], responsibility: "unknown" } } : {}) });
    save("outcome_" + verifyId, { ...sample, name: "email_verified", at: verifiedAt, id: verifyId, reviewPermission: REVIEW_PERMISSION });
  }
  const sample = await readMeasurementRange(start, now);
  const report = buildMeasurementReport({ ...sample, days: 1, now, range });
  expect(report.analysis.excluded).toBe(2);
  expect(report.totals).toMatchObject({ sessions: 1, verified: 1, checks: 1, views: 1 });
  expect(verifiedByAd(sample, range)?.get(shelfAd)).toBe(1);
  expect(await readFacilities(db, sample, range, now)).toEqual([{ ad: shelfAd, linked: 1, pending: 1, qualified: 0, arms: 0 }]);
  expect(await readUsage(db, { ...range, start: start - 2 })).toMatchObject({ attempts: 3, completed: 3 });
  expect(JSON.stringify(report)).not.toMatch(/qa-session|real-session|private|same-browser|sealedTask/);
  // Reverting the staff classification takes effect on the next read, without modifying the originals.
  state.docs.get("privateJobChecks/qa")!.internalTest = false;
  expect((await readMeasurementRange(start, now)).events.filter(e => e.internalTest)).toHaveLength(3);
  expect(state.docs.get("websiteMeasurements/client_qa")).not.toHaveProperty("internalTest");
});

it("reconciles all four no-email check links across private checks, Jobs and Numbers with the same staff tests present", async () => {
  vi.stubEnv("FULLSHIFT_ANALYTICS", "on");
  vi.stubEnv("FIELD_ENCRYPTION_MASTER_KEY", Buffer.alloc(32, 5).toString("base64"));
  const start = Date.now() - 1000;
  const visitor = randomUUID();
  const testCookie = "fs_staff_qa=" + staffQaCookie(start + 60_000);
  for (const { id } of adRegistry) {
    for (const staff of [false, true]) {
      const visit = { visitor, session: randomUUID(), device: "mobile", page: "home", returning: false,
        analytics: true, marketing: false, replay: false, tags: { source: "fb", medium: "paid_social",
          campaign: pilotCampaign, ad: id, placement: "facebook_feed" } };
      const req = { body: { ...visit, id: randomUUID(), name: "page_view" },
        get: (key: string) => key === "cookie" && staff ? testCookie : key === "x-fullshift-visit"
          ? JSON.stringify({ ...visit, checkAdNotice: CHECK_AD_NOTICE }) : undefined } as Request;
      expect(await ingestMeasurement(req)).toBe("accepted");
      const check = beginJobCheck("Private check fixture", "home", undefined, undefined, undefined, checkAttribution(req));
      recordOutcome(req, {} as Response, "check_started", check.id);
      await check.finish({ advice: { kind: "pick_and_place", question: null } });
      recordOutcome(req, {} as Response, "check_completed", check.id);
    }
  }
  const now = Date.now() + 5;
  const archive = await listJobChecks();
  expect(archive.rows).toHaveLength(8);
  const jobs = await jobActivity(7, true, now);
  expect(jobs).toMatchObject({ checks: 4, verified: 0 });
  const sample = await readMeasurementRange(start, now);
  const report = buildMeasurementReport({ ...sample, days: 7, now });
  expect(report.analysis.excluded).toBe(4);
  expect(report.totals).toMatchObject({ sessions: 4, checks: 4, views: 4, verified: 0 });
  for (const { id } of adRegistry) {
    const rows = archive.rows.filter(row => row.ad === id);
    expect(rows).toHaveLength(2);
    expect(rows.filter(row => "internalTest" in row && row.internalTest)).toHaveLength(1);
    expect(jobs.ads).toContainEqual(expect.objectContaining({ ad: id, checks: 1, verified: 0 }));
    expect(report.analysis.journey.ads).toContainEqual(expect.objectContaining({
      ad: id, sessions: 1, completed: 1, verified: 0, requested: 0,
    }));
  }
  expect(JSON.stringify([report, jobs])).not.toContain("Private check fixture");
  expect([...state.docs.keys()].some(key => key.startsWith("privateTaskUpdates/"))).toBe(false);
});

it("excludes staff test waitlist joins from job totals and attribution even after the join", async () => {
  const now = Date.now();
  const start = now - 20_000;
  const range = { start, end: now, zone: "UTC" as const, from: "", until: "" };
  for (const key of ["real", "staff", "reviewed"]) {
    const at = start + 10;
    const id = dailyCapSubjectKey("measurement-waitlist_joined", key);
    const visit = { analytics: true, visitor: "same-browser", session: key, replay: false, marketing: false,
      page: "post", tags: { source: "ig", medium: "paid_social", ad: shelfAd } } as const;
    state.docs.set("privateTaskUpdates/" + key, {
      status: "waitlisted", version: WAITLIST_VERSION, waitlistedAt: at,
      ...(key === "staff" ? { internalTest: true } : {}),
      ...(key === "reviewed" ? { qualification: { reason: "test" } } : {}),
    });
    state.docs.set("websiteMeasurements/outcome_" + id,
      { ...visit, name: "waitlist_joined", at, id, reviewPermission: REVIEW_PERMISSION });
    state.docs.set("websiteMeasurements/client_" + key, { ...visit, name: "page_view", at: at + 1, id: key });
  }
  const sample = await readMeasurementRange(start, now);
  expect(sample.events.filter(e => e.internalTest)).toHaveLength(4);
  expect(waitlistedByAd(sample, range)?.get(shelfAd)).toBe(1);
  const jobs = await jobActivity(7, true, now);
  expect(jobs).toMatchObject({ waitlisted: 1, verified: 0, qualified: 0 });
  expect(jobs.ads).toContainEqual({ ad: shelfAd, checks: 0, waitlisted: 1, verified: 0, qualified: 0 });
  const db = store as unknown as FirebaseFirestore.Firestore;
  expect(await readFacilities(db, sample, range, now)).toEqual([{ ad: shelfAd, linked: 1, pending: 1, qualified: 0, arms: 0 }]);
});
