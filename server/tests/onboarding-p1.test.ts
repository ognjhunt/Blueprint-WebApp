// @vitest-environment node
// The simulation is switched off (owner, 2026-12-24); these tests are of the feature, so they run with it on.
import { setSimulationOnForTests } from "../../client/src/lib/simulationRequest";
import { beforeEach as turnSimulationOn } from "vitest";
turnSimulationOn(() => setSimulationOnForTests(true));
import { sharedCompanyClip } from "./helpers/sharedJob";
import { beforeEach, afterEach, describe, it, expect, vi } from "vitest";
import express from "express";
import { createRequire } from "node:module";
const { PNG } = createRequire(import.meta.url)("pngjs");
const { sanitizeTaskThumbnail } = await import("../utils/taskThumbnail");
import { createServer, type Server } from "node:http";
import { sharedFakeFirestoreState as state } from "./helpers/fake-firestore";
import type { InboundRequest } from "../types/inbound-request";
const sendEmail = vi.hoisted(() => vi.fn());
vi.mock("../../client/src/lib/firebaseAdmin", async () => {
  const { sharedFakeFirestore, FAKE_FIELD_DELETE } = await import("./helpers/fake-firestore");
  return { dbAdmin: sharedFakeFirestore, storageAdmin: null, default: { firestore: { FieldValue: { serverTimestamp: () => "SERVER_TIMESTAMP", delete: () => FAKE_FIELD_DELETE } } } };
});
vi.mock("../utils/email", () => ({ sendEmail }));
vi.mock("../logger", () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }));
const { projectTaskBrowseCard, listTaskBrowseCards } = await import("../utils/taskBrowse");
const { approvedTaskDetails, listingDetailsForSentence, sharedJobListing, taskListingSchema } = await import("../utils/taskListingDetails");
const { deliverOutbox } = await import("../utils/captureOutbox");
const { createCaptureUploadToken } = await import("../utils/captureUploadToken");
// Sharing follows the job's outlook (review, 2026-11-11). These tests are about cards on jobs that have an answer,
// so the outlook is a test result unless a test sets another phase.
const outlookPhase = vi.hoisted(() => ({ value: "simulation_ready" as string }));
vi.mock("../utils/jobOutlook", async importOriginal => ({ ...await importOriginal<typeof import("../utils/jobOutlook")>(),
  loadJobOutlookDecision: vi.fn(async () => ({ outlook: { phase: outlookPhase.value, reason: null, sentence: null }, certain: true })) }));
const publicRouter = (await import("../routes/site-worlds")).default;
const thumbnail = () => PNG.sync.write({ width: 24, height: 15, data: Buffer.alloc(24 * 15 * 4, 160) }).toString("base64");
const details = { title: "Move cartons from conveyor to pallet", taskFamily: "Palletizing", region: "US Midwest", siteType: "Warehouse", objects: "Sealed cartons", cycleTarget: "12 seconds", pilotTiming: "October", pilotBudget: "", opportunity: "past" };
const record = (patch: Record<string, unknown> = {}) => ({
  requestId: "req1", contact: { email: "owner@example.test", firstName: "PRIVATE PERSON" },
  request: { buyerType: "site_operator", taskStatement: "PRIVATE TASK", siteName: "PRIVATE SITE", siteLocation: "PRIVATE ADDRESS", capture_mode: "self_capture", siteTaskGates: { sceneStability: "stable", taskShape: "single", objectVariety: "under_10", deploymentTimeline: "this_quarter", accessWindow: "scheduled" },
    consent_attestation: { granted: true, statement_version: "2026-11-12.v4", recorded_at_iso: "2026-09-19T00:00:00.000Z" } },
  public_task_listing: { enabled: true, consentVersion: "job-shared-2026-11-12", approvedAtIso: "2026-09-19T00:00:00.000Z", details },
  capture_privacy_screen: { capture_id: "walkthrough-req1", proceeded: true, eligibility: "eligible", screened_at_iso: "2026-09-19T00:00:00.000Z" },
  site_task_triage: { disposition: "qualified" }, site_task_brief_confirmed_at: "2026-09-19T00:00:00.000Z",
  pipeline: { artifacts: { worldlabs_world_manifest_uri: "gs://private/scene.json" } },
  evaluation_readiness: { runtime_launchable: true, benchmark_coverage_status: "ready" }, ...patch,
} as unknown as InboundRequest);
beforeEach(() => { outlookPhase.value = "simulation_ready"; state.docs.clear(); sendEmail.mockReset().mockResolvedValue({ sent: true, messageId: "fake", provider: "fake" }); });
afterEach(() => vi.useRealTimers());

describe("public task disclosure", () => {
  it("publishes only the closed category of the job, with no contact, intake, storage, footage or stored free text", () => {
    const card = projectTaskBrowseCard("req1", record());
    // The stored title is free text, so the card shows the neutral category (2026-11-12: never trust stored text).
    expect(card).toMatchObject({ title: "Job opportunity", opportunity: "open", evaluationAvailable: false, stage: "preparing" });
    expect(card).not.toHaveProperty("costUsd");
    expect(JSON.stringify(card)).not.toMatch(/PRIVATE|gs:\/\/|email|contact|worldlabs|Move cartons|US Midwest|Warehouse|Sealed cartons/);
  });
  it("rebuilds a shared card from its category and never shows the site's proposed terms or any stored text", () => {
    const proposed = { ...details, title: "Carton palletizing opportunity", pilotBudget: "$20,000", pilotPriceStatus: "site_offer",
      pilotConditions: "PLANTED Four weeks including setup and support", ongoingTarget: "$5,000 per month" };
    const card = projectTaskBrowseCard("req1", record({ public_task_listing: {
      enabled: true, consentVersion: "job-shared-2026-11-12", approvedAtIso: "2026-09-19T00:00:00.000Z", details: proposed } }));
    expect(card).toMatchObject({ title: "Carton palletizing opportunity", taskFamily: "Palletizing", objects: "Cartons",
      pilotBudget: "", pilotConditions: "", ongoingTarget: "", region: "", siteType: "" });
    expect(JSON.stringify(card)).not.toMatch(/PLANTED|\$20,000|\$5,000|US Midwest|Warehouse/);
    expect(taskListingSchema.parse({ ...proposed, pilotBudget: "" }).pilotBudget).toBe("");
    expect(taskListingSchema.parse({ ...proposed, pilotBudget: undefined }).pilotBudget).toBe("");
  });
  it.each([
    ["Stack cartons onto the pallet", "Palletizing"],
    ["Depalletize boxes and place them on the conveyor", "Depalletizing"],
    // Stress test, 2026-11-24: depalletizing read by its words, not only its name.
    ["Take each carton off the incoming pallet and put it on the conveyor", "Depalletizing"],
    ["Move empty pallets between stations", "Pallet handling"],
    ["Pack the finished parts into shipping cases", "Case packing"],
    ["Load parts into the CNC machine", "Machine tending"],
    ["Inspect seals for defects", "Quality inspection"],
  ])("classifies an existing listing for %s, with only allowlisted text", (sentence, family) => {
    const stored = record({ public_task_listing: { enabled: true, consentVersion: "job-shared-2026-11-12",
      approvedAtIso: "2026-09-19T00:00:00.000Z", details: { title: "Pallet handling opportunity" } } });
    const entry = listingDetailsForSentence(sharedJobListing(stored)!.details, `${sentence}. Contact PRIVATE PERSON.`);
    expect(entry.taskFamily).toBe(family);
    expect(JSON.stringify(entry)).not.toContain("PRIVATE PERSON");
    expect(sharedJobListing({ public_task_listing: { ...stored.public_task_listing, details: entry } })?.details).toEqual(entry);
  });
  it.each([
    { public_task_listing: undefined }, { public_task_listing: { enabled: true, details } },
    { workspace_task: { archived: true } }, { debug: { autoCreatedByPipeline: true } },
    { evidence_tier: "development_only" }, { pipeline: { rights_review_status: "blocked" } },
    // Where the Pipeline sync actually reports its rights verdict.
    { evaluation_readiness: { runtime_launchable: true, benchmark_coverage_status: "ready", rights_review_status: "needs_review" } },
    { consent_revoked: true },
    // A card under an older statement (2026-11-12).
    { public_task_listing: { enabled: true, consentVersion: "public-task-card-v1", approvedAtIso: "2026-09-19T00:00:00.000Z", details } },
  ])("does not expose unconsented, closed, development or restricted records: %j", patch => {
    expect(projectTaskBrowseCard("req1", record(patch))).toBeNull();
  });
  it("does not read Ready from the retired runnable proof: only the stored company simulation makes a card Ready", () => {
    // The fixture carries the retired runnable proof; without a stored company simulation the card is not Ready.
    expect(projectTaskBrowseCard("req1", record())).toMatchObject({ stage: "preparing", evaluationAvailable: false });
    expect(projectTaskBrowseCard("req1", record({ evaluation_readiness: null }), { companySimulationReady: true }))
      .toMatchObject({ stage: "ready", evaluationAvailable: true });
  });
  it("shows capture progress separately and keeps closed scenes out of paid supply", () => {
    // The fixture's video arrived (its admission record is on file), so it is past "capture"; with no video it is not.
    expect(projectTaskBrowseCard("req1", record({ pipeline: null, evaluation_readiness: null }))).toMatchObject({ stage: "preparing" });
    expect(projectTaskBrowseCard("req1", record({ pipeline: null, evaluation_readiness: null, capture_privacy_screen: undefined })))
      .toMatchObject({ stage: "capture" });
    // A close still closes the job.
    expect(projectTaskBrowseCard("req1", record({ workspace_task: { archived: true } }))).toBeNull();
  });
  it("lists a shared job", () => {
    expect(projectTaskBrowseCard("req1", record())).toMatchObject({ id: "req1", stage: "preparing" });
  });
  it("does not wait on an upload-time privacy decision: no screen has held a video since 2026-09-24", () => {
    expect(projectTaskBrowseCard("req1", record({ capture_privacy_screen: { eligibility: "rejected", proceeded: false } })))
      .toMatchObject({ id: "req1" });
    expect(projectTaskBrowseCard("req1", record({ capture_privacy_screen: undefined }))).toMatchObject({ id: "req1" });
  });
  it("listing reads share the same admission and withdrawal checks", async () => {
    state.docs.set("siteTaskBriefs/req1", { requestId: "req1", summary: "Move cartons from the conveyor to a pallet" } as never);
    state.docs.set("inboundRequests/req1", record() as never);
    expect(await listTaskBrowseCards()).toEqual([]);
    state.docs.set("captureUploadSessions/walkthrough-req1", { company_clip: sharedCompanyClip("walkthrough-req1") });
    expect(await listTaskBrowseCards()).toHaveLength(1);
    state.docs.set("inboundRequests/req1", record({ public_task_listing: { enabled: false } }) as never);
    expect(await listTaskBrowseCards()).toEqual([]);
    expect(approvedTaskDetails(record({ public_task_listing: {} }))).toBeNull();
  });

  it("reads every listed job, more than 200, newest shared first and then by id", async () => {
    const ids = Array.from({ length: 205 }, (_, index) => `req${index + 1}`);
    for (const [index, id] of ids.entries()) {
      state.docs.set(`siteTaskBriefs/${id}`, { requestId: id, summary: "Move cartons from the conveyor to a pallet" } as never);
      const base = record();
      // Two jobs per day, so jobs shared at the same moment are ordered by id.
      const approvedAtIso = new Date(Date.UTC(2026, 10, 1) + Math.floor(index / 2) * 86_400_000).toISOString();
      state.docs.set(`inboundRequests/${id}`, { ...base, public_task_listing: { ...base.public_task_listing, approvedAtIso } } as never);
      state.docs.set(`captureUploadSessions/walkthrough-${id}`, { company_clip: sharedCompanyClip(`walkthrough-${id}`) });
    }
    const cards = await listTaskBrowseCards();
    expect(cards).toHaveLength(205);
    expect(cards.slice(0, 3).map(card => card.id)).toEqual(["req205", "req203", "req204"]);
    const order = cards.map(card => `${card.publishedAtIso}|${card.id}`);
    expect(cards.every((card, index) => index === 0 || cards[index - 1].publishedAtIso > card.publishedAtIso
      || (cards[index - 1].publishedAtIso === card.publishedAtIso && cards[index - 1].id < card.id))).toBe(true);
    expect(new Set(order).size).toBe(205);
  });
});

describe("timed check-ins are retired", () => {
  it("cancels a check-in that was already queued in the outbox", async () => {
    state.docs.set("inboundRequests/req1", record() as never);
    state.docs.set("captureOutbox/req1:progress_update:1", {
      idempotencyKey: "req1:progress_update:1", requestId: "req1", kind: "progress_update",
      to: "owner@example.test", subject: "Your Fullshift task — scheduled update", body: "check-in",
      status: "pending", attempts: 0,
    });
    await deliverOutbox();
    expect(sendEmail).not.toHaveBeenCalled();
    expect(state.docs.get("captureOutbox/req1:progress_update:1")?.status).toBe("cancelled");
  });
});

// The owner's Share settings route (`task-listings.ts`) and its card, thumbnail and "summary is shared" tests were
// removed with it on 2026-11-12: sharing is the service, agreed once with recording statement v4.

// Add a valid PNG text chunk to prove that re-encoding drops location-like metadata.
describe("task thumbnail metadata", () => {
  it("strips metadata and refuses oversized or non-raster inputs", () => {
    const png = Buffer.from(thumbnail(), "base64");
    const value = Buffer.from("Location\0PRIVATE SITE ADDRESS");
    const chunk = Buffer.alloc(value.length + 12);
    chunk.writeUInt32BE(value.length); chunk.write("tEXt", 4); value.copy(chunk, 8);
    let crc = 0xffffffff;
    for (const byte of chunk.subarray(4, chunk.length - 4)) {
      crc ^= byte;
      for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
    }
    chunk.writeUInt32BE((crc ^ 0xffffffff) >>> 0, chunk.length - 4);
    const withMetadata = Buffer.concat([png.subarray(0, 33), chunk, png.subarray(33)]);
    const cleaned = Buffer.from(sanitizeTaskThumbnail(withMetadata.toString("base64")).pngBase64, "base64");
    expect(cleaned.includes(Buffer.from("PRIVATE SITE ADDRESS"))).toBe(false);
    expect(PNG.sync.read(cleaned).data).toEqual(PNG.sync.read(png).data);
    const oversized = Buffer.from(png); oversized.writeUInt32BE(100_000, 16);
    expect(() => sanitizeTaskThumbnail(oversized.toString("base64"))).toThrow(/480/);
    expect(() => sanitizeTaskThumbnail(Buffer.from("<svg/>").toString("base64"))).toThrow(/PNG/);
  });
});
