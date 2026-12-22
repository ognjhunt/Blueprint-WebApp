// @vitest-environment node
// Staff open every listed job's page, so the media that page links to answers them too, under the job's own rules.
import { createHash } from "node:crypto";
import { createServer } from "node:http";
import express from "express";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { sharedFakeFirestoreState as state } from "./helpers/fake-firestore";
import { modelPassFindsNothing } from "./helpers/freeTextScreening";
import { currentTermsAcceptance, passedPrivacyScreen, sharedCompanyClip, sharedJobListing, sharedRecordingGrant } from "./helpers/sharedJob";

vi.mock("../../client/src/lib/firebaseAdmin", async () => {
  const fake = await import("./helpers/fake-firestore");
  const bucket = await import("./helpers/fake-upload-bucket");
  const people: Record<string, Record<string, unknown>> = {
    staff: { uid: "ops-1", email: "ops@fullshift.example", email_verified: true, admin: true, roles: ["admin"] },
    north: { uid: "n-1", email: "contact@north.example.com", email_verified: true },
  };
  return {
    default: { firestore: { FieldValue: { serverTimestamp: () => new Date().toISOString() } } },
    dbAdmin: fake.sharedFakeFirestore,
    storageAdmin: { bucket: () => bucket.sharedUploadBucket.bucket },
    authAdmin: { verifyIdToken: async (token: string) => { if (!people[token]) throw new Error("no"); return people[token]; } },
  };
});
vi.mock("../utils/email", () => ({ sendEmail: vi.fn(async () => ({ sent: true })) }));
vi.mock("../agents/runtime", () => ({ runAgentTask: vi.fn(() => { throw new Error("No model calls here"); }) }));

const id = "fold-1", capture = `walkthrough-${id}`, sentence = "Fold towels into thirds";
const north = createHash("sha256").update("contact@north.example.com").digest("hex");
const job = { requestId: id, contact: { email: "dana@site.example.com" },
  request: { buyerType: "site_operator", capture_mode: "self_capture", capture_region: "us",
    consent_attestation: sharedRecordingGrant() },
  public_task_listing: sharedJobListing(sentence), capture_privacy_screen: passedPrivacyScreen(id) };
let base = "", close = async () => {};

beforeAll(async () => {
  vi.stubEnv("PIPELINE_SYNC_TOKEN", "x-sync-secret");
  vi.stubEnv("TASK_EVALUATION_RESULT_DOWNLOAD_SIGNING_SECRET", "x-ticket-secret");
  vi.stubEnv("FIELD_ENCRYPTION_MASTER_KEY", Buffer.alloc(32, 7).toString("base64"));
  modelPassFindsNothing();
  const app = express(); app.use(express.json());
  app.use("/api/site-worlds", (await import("../routes/site-worlds")).default);
  app.use("/api/company-media", (await import("../routes/company-media")).default);
  const server = createServer(app);
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  const address = server.address(); if (!address || typeof address === "string") throw new Error("bind failed");
  base = `http://127.0.0.1:${address.port}`;
  close = () => new Promise<void>(resolve => server.close(() => resolve()));
  state.docs.set(`inboundRequests/${id}`, structuredClone(job));
  state.docs.set(`siteTaskBriefs/${id}`, { requestId: id, summary: sentence, confirmedAtIso: null });
  state.docs.set(`captureUploadSessions/${capture}`, { company_clip: sharedCompanyClip(capture) });
  state.docs.set(`robotTeamAccess/${north}`, { partnerRole: "deployment", termsAcceptance: currentTermsAcceptance(),
    termsAcceptedByUid: "n-1", name: "N", email: "contact@north.example.com", company: "North",
    website: "https://north.example", status: "approved" });
});
afterAll(async () => { await close(); vi.unstubAllEnvs(); });

async function videoLink(who: string) {
  const response = await fetch(`${base}/api/site-worlds/jobs/${id}`, { headers: { Authorization: `Bearer ${who}` } });
  const body = await response.json() as Record<string, any>;
  expect(body.item?.video?.state).toBe("ready");
  return String(body.item.video.url);
}
const answer = async (url: string) => (await fetch(new URL(url, base))).status;

describe("a listed job's media for staff", () => {
  it("answers staff as it answers an approved company, and closes when the site withdraws", async () => {
    const companyLink = await videoLink("north"), staffLink = await videoLink("staff");
    const { companyMediaRefusal } = await import("../utils/companyJobPage");
    const staffViewer = new URL(staffLink, base).searchParams.get("viewer")!;
    // 503: past every access check; this test has no Pipeline to read the bytes from.
    expect(await answer(companyLink)).toBe(503);
    expect(await answer(staffLink)).toBe(503);
    expect(await companyMediaRefusal(id, capture, staffViewer)).toBeNull();

    state.docs.set(`inboundRequests/${id}`, { ...structuredClone(job), capture_withdrawal: { atIso: "2026-12-02T00:00:00Z" },
      consent_revoked: true });
    expect(await answer(staffLink)).toBe(404);
    state.docs.set(`inboundRequests/${id}`, structuredClone(job));
  });

  it("refuses a company's ticket renamed to the staff viewer", async () => {
    const companyLink = new URL(await videoLink("north"), base);
    const staffViewer = new URL(await videoLink("staff"), base).searchParams.get("viewer")!;
    companyLink.searchParams.set("viewer", staffViewer);
    expect(await answer(companyLink.toString())).toBe(404);
  });

  it("counts nothing for a staff view", async () => {
    const staffViewer = new URL(await videoLink("staff"), base).searchParams.get("viewer")!;
    const { recordSimulationUse } = await import("../utils/simulationUse");
    recordSimulationUse(id, staffViewer, "viewer_open");
    recordSimulationUse(id, north, "viewer_open");
    await new Promise(resolve => setTimeout(resolve, 20));
    expect([...state.docs.keys()].filter(key => key.includes("simulationUse")))
      .toEqual([`inboundRequests/${id}/simulationUse/${north}-viewer_open`]);
  });
});
