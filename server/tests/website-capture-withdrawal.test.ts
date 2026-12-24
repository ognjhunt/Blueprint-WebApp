// @vitest-environment node
import { beforeEach, expect, it, vi } from "vitest";
import { sharedFakeFirestoreState } from "./helpers/fake-firestore";
vi.mock("../../client/src/lib/firebaseAdmin", async () => ({ dbAdmin: (await import("./helpers/fake-firestore")).sharedFakeFirestore }));
const transport = vi.hoisted(() => ({ result: {} as any, calls: [] as any[] }));
vi.mock("../utils/captureLifecycleForwarding", () => ({ signedCaptureLifecycleRequest: async (value: any) => {
  transport.calls.push(value); return transport.result;
} }));
import { canonicalArtifactDigest as digest } from "../utils/taskCandidateContract";
import { websiteWithdrawalCommand, verifyWebsiteWithdrawalReceipt, forwardWebsiteCaptureWithdrawals } from "../utils/websiteCaptureWithdrawal";

const withdrawal = { requestedAtIso: "2026-10-06T00:00:00Z", requestId: "req1", sceneId: "site-req1",
  captureId: "walkthrough-req1", requestedBy: "private-owner", state: "uploads_stopped_cleanup_pending",
  pipelineAcknowledged: false, deletionConfirmed: false };
function receipt(command: ReturnType<typeof websiteWithdrawalCommand>, local = false) {
  const value = { schema_version: "website_capture_withdrawal_receipt.v1", request_id: command.request_id,
    scene_id: command.scene_id, capture_id: command.capture_id, withdrawal_id: command.withdrawal_id,
    command_digest: digest(command, "digest"), tombstone_digest: `sha256:${"1".repeat(64)}`,
    state: local ? "local_cleanup_verified_external_pending" : "pipeline_acknowledged_cleanup_pending",
    pipeline_acknowledged: true, serve_allowed: false, future_processing_allowed: false, local_cleanup_verified: local,
    local_cleanup_receipt_digest: local ? `sha256:${"2".repeat(64)}` : null, deletion_confirmed: false,
    provider_acknowledgement: "unknown", cloud_storage_cleanup_verified: false, delivered_copy_cleanup_verified: false,
    retained_audit_records: true, legal_hold: false, cleanup_scope: "server_mapped_site_local_files", external_cleanup_required: true };
  return { ...value, digest: digest(value, "digest") };
}
beforeEach(() => { sharedFakeFirestoreState.docs.clear(); transport.calls = []; transport.result = {};
  sharedFakeFirestoreState.docs.set("inboundRequests/req1", { consent_revoked: true, captureWithdrawalPending: true, capture_withdrawal: withdrawal });
});
it("legacy pending receipts create one stable command without owner data or deletion authority", () => {
  const command = websiteWithdrawalCommand("req1", withdrawal);
  expect(websiteWithdrawalCommand("req1", { ...withdrawal, state: "pipeline_acknowledged_cleanup_pending" })).toEqual(command);
  expect(JSON.stringify(command)).not.toContain("private-owner");
  expect(command).not.toHaveProperty("capture_root");
  expect(command).not.toHaveProperty("authorize_local_deletion");
  expect(() => websiteWithdrawalCommand("other", withdrawal)).toThrow();
});
it.each(["ack", "local"])("persists truthful %s proof and remains pending for external cleanup", async phase => {
  const command = websiteWithdrawalCommand("req1", withdrawal);
  const proof = receipt(command, phase === "local");
  transport.result = { status: "forwarded", value: proof };
  await forwardWebsiteCaptureWithdrawals();
  const stored = sharedFakeFirestoreState.docs.get("inboundRequests/req1") as any;
  expect(stored.capture_withdrawal).toMatchObject({ pipelineAcknowledged: true, deletionConfirmed: false,
    localCleanupVerified: phase === "local", providerAcknowledgement: "unknown", pipelineReceiptDigest: proof.digest });
  expect(stored.captureWithdrawalPending).toBe(true);
  expect(transport.calls).toHaveLength(1);
  await forwardWebsiteCaptureWithdrawals();
  expect(transport.calls).toHaveLength(1);
});
it.each(["unknown", "mismatch", "false_deletion", "tampered"])("keeps %s acknowledgement pending without asserting deletion", async fault => {
  const command = websiteWithdrawalCommand("req1", withdrawal), proof = receipt(command);
  if (fault === "mismatch") proof.request_id = "other";
  if (fault === "false_deletion") (proof as any).deletion_confirmed = true;
  if (fault === "tampered") proof.tombstone_digest = `sha256:${"9".repeat(64)}`;
  transport.result = fault === "unknown" ? { status: "failed", blocker: "unknown_ack" } : { status: "forwarded", value: proof };
  await forwardWebsiteCaptureWithdrawals();
  expect((sharedFakeFirestoreState.docs.get("inboundRequests/req1") as any).capture_withdrawal).toMatchObject({ pipelineAcknowledged: false, deletionConfirmed: false });
});
it("rejects internally inconsistent cleanup receipts even when their digest is valid", () => {
  const command = websiteWithdrawalCommand("req1", withdrawal), proof = receipt(command, true);
  proof.local_cleanup_receipt_digest = null;
  proof.digest = digest(proof, "digest");
  expect(() => verifyWebsiteWithdrawalReceipt(command, proof)).toThrow();
});
it("retains a dated historical cloud observation without asserting current absence", async () => {
  const command = websiteWithdrawalCommand("req1", withdrawal);
  const proof = { ...receipt(command), cloud_object_absence_verified: false, cloud_object_current_absence_status: "unknown",
    cloud_object_cleanup_receipt_digest: `sha256:${"7".repeat(64)}`, cloud_object_absence_observed_at_iso: "2026-10-06T00:00:00+00:00" };
  proof.digest = digest(proof, "digest");
  transport.result = { status: "forwarded", value: proof };
  await forwardWebsiteCaptureWithdrawals();
  expect((sharedFakeFirestoreState.docs.get("inboundRequests/req1") as any).capture_withdrawal).toMatchObject({
    pipelineAcknowledged: true, cloudObjectAbsenceVerified: false, cloudObjectCurrentAbsenceStatus: "unknown",
    cloudObjectAbsenceObservedAtIso: proof.cloud_object_absence_observed_at_iso, deletionConfirmed: false });
  proof.cloud_object_absence_verified = true;
  proof.digest = digest(proof, "digest");
  expect(() => verifyWebsiteWithdrawalReceipt(command, proof)).toThrow();
});
it("keeps one malformed pending command from blocking another owner's acknowledgement", async () => {
  sharedFakeFirestoreState.docs.clear();
  sharedFakeFirestoreState.docs.set("inboundRequests/req0", { consent_revoked: true, captureWithdrawalPending: true,
    capture_withdrawal: { ...withdrawal, requestId: "other" } });
  sharedFakeFirestoreState.docs.set("inboundRequests/req1", { consent_revoked: true, captureWithdrawalPending: true,
    capture_withdrawal: withdrawal });
  transport.result = { status: "forwarded", value: receipt(websiteWithdrawalCommand("req1", withdrawal)) };
  await forwardWebsiteCaptureWithdrawals();
  expect(transport.calls).toHaveLength(1);
  expect((sharedFakeFirestoreState.docs.get("inboundRequests/req1") as any).capture_withdrawal.pipelineAcknowledged).toBe(true);
  expect((sharedFakeFirestoreState.docs.get("inboundRequests/req0") as any).capture_withdrawal.pipelineAcknowledged).toBe(false);
});
it("retries an expired delivery lease with the same command and skips a current lease", async () => {
  const stored = sharedFakeFirestoreState.docs.get("inboundRequests/req1") as any;
  stored.captureWithdrawalOutbox = { lease: "interrupted", leaseUntilMs: Date.now() + 120_000 };
  transport.result = { status: "forwarded", value: receipt(websiteWithdrawalCommand("req1", withdrawal)) };
  await forwardWebsiteCaptureWithdrawals();
  expect(transport.calls).toHaveLength(0);
  stored.captureWithdrawalOutbox.leaseUntilMs = Date.now() - 1;
  await forwardWebsiteCaptureWithdrawals();
  expect(transport.calls).toHaveLength(1);
  expect(transport.calls[0].body).toEqual(websiteWithdrawalCommand("req1", withdrawal));
});

const seed = (id: string, patch: Record<string, unknown> = {}, outbox?: Record<string, unknown>) =>
  sharedFakeFirestoreState.docs.set(`inboundRequests/${id}`, { consent_revoked: true, captureWithdrawalPending: true,
    captureDeletionPending: true, capture_withdrawal: { ...withdrawal, requestId: id, sceneId: `site-${id}`,
      captureId: `walkthrough-${id}`, ...patch }, ...(outbox ? { captureWithdrawalOutbox: outbox } : {}) });
const backfillDone = () => sharedFakeFirestoreState.docs.set("automationCursors/withdrawal_forward_due_backfill",
  { complete_at_iso: "2026-12-01T00:00:00Z" });
const stored = (id: string) => sharedFakeFirestoreState.docs.get(`inboundRequests/${id}`) as any;
const answerFor = (id: string, patch: Record<string, unknown> = {}) => {
  const proof = { ...receipt(websiteWithdrawalCommand(id, stored(id).capture_withdrawal), true), ...patch } as any;
  proof.digest = digest(proof, "digest");
  return { status: "forwarded", value: proof };
};
const absent = { cloud_object_absence_verified: true, cloud_object_current_absence_status: "verified",
  cloud_object_cleanup_receipt_digest: `sha256:${"7".repeat(64)}`, cloud_object_absence_observed_at_iso: "2026-10-06T00:00:00+00:00" };

it("sends a new withdrawal at once however many acknowledged ones are waiting, and reads none of those", async () => {
  sharedFakeFirestoreState.docs.clear(); backfillDone();
  for (let index = 0; index < 600; index += 1)
    seed(`a${String(index).padStart(3, "0")}`, { pipelineAcknowledged: true }, { nextAttemptAtMs: Date.now() + 3_600_000 });
  seed("zz-new", {}, { nextAttemptAtMs: 0 });
  sharedFakeFirestoreState.reads = 0;
  await forwardWebsiteCaptureWithdrawals();
  expect(transport.calls.map(call => call.body.request_id)).toEqual(["zz-new"]);
  // The finished backfill's marker, the one due record, and its claim and result.
  expect(sharedFakeFirestoreState.reads).toBeLessThanOrEqual(4);
});
it("asks hourly on the first day and daily after it, and stops once local and cloud cleanup are verified", async () => {
  backfillDone();
  const hour = 3_600_000, day = 24 * hour;
  for (const [ageMs, waitMs] of [[hour, hour], [3 * day, day]]) {
    seed("req1", { requestedAtIso: new Date(Date.now() - ageMs).toISOString() }, { nextAttemptAtMs: 0 });
    transport.result = answerFor("req1");
    await forwardWebsiteCaptureWithdrawals();
    expect(stored("req1").captureWithdrawalPending).toBe(true);
    expect(Math.round((stored("req1").captureWithdrawalOutbox.nextAttemptAtMs - Date.now()) / 60_000)).toBe(waitMs / 60_000);
  }
  // A legal hold keeps the record in the queue even with both cleanups verified.
  seed("req1", { webappDeletion: { phase: "deleted" } }, { nextAttemptAtMs: 0 });
  transport.result = answerFor("req1", { ...absent, legal_hold: true, state: "cleanup_retained_legal_hold" });
  await forwardWebsiteCaptureWithdrawals();
  expect(stored("req1").captureWithdrawalPending).toBe(true);
  seed("req1", { webappDeletion: { phase: "deleted" } }, { nextAttemptAtMs: 0 });
  transport.result = answerFor("req1", absent);
  await forwardWebsiteCaptureWithdrawals();
  expect(stored("req1")).toMatchObject({ captureWithdrawalPending: false, captureWithdrawalOutbox: { nextAttemptAtMs: null },
    capture_withdrawal: { pipelineAcknowledged: true, cloudObjectAbsenceVerified: true } });
  transport.calls = []; sharedFakeFirestoreState.reads = 0;
  await forwardWebsiteCaptureWithdrawals();
  expect(transport.calls).toHaveLength(0);
  expect(sharedFakeFirestoreState.reads).toBeLessThanOrEqual(2);
});
// Until then the Pipeline's answer is how the deletion worker hears of a legal hold, and an upload may still land.
it.each([[undefined], ["pending"], ["awaiting_late_upload_sweep"]])(
  "keeps asking about a finished record while this site's own files are not deleted (%s)", async phase => {
    if (phase) seed("req1", { webappDeletion: { phase } });
    transport.result = answerFor("req1", absent);
    await forwardWebsiteCaptureWithdrawals();
    expect(stored("req1").captureWithdrawalPending).toBe(true);
    // A hold placed since the last answer reaches the record, so the deletion stops.
    stored("req1").captureWithdrawalOutbox.nextAttemptAtMs = 0;
    transport.result = answerFor("req1", { ...absent, legal_hold: true, state: "cleanup_retained_legal_hold" });
    await forwardWebsiteCaptureWithdrawals();
    expect(stored("req1").capture_withdrawal.legalHold).toBe(true);
  });
it("stamps and sends records written before the due time existed, and ones the old version writes during a deploy", async () => {
  sharedFakeFirestoreState.docs.clear();
  seed("old-untried");
  transport.result = { status: "failed", blocker: "down" };
  await forwardWebsiteCaptureWithdrawals();
  seed("old-web-during-deploy");
  await forwardWebsiteCaptureWithdrawals();
  expect(transport.calls.map(call => call.body.request_id)).toEqual(["old-untried", "old-web-during-deploy"]);
  expect(stored("old-web-during-deploy").captureWithdrawalOutbox.nextAttemptAtMs).toBeGreaterThan(Date.now());
});
it("does not let records that can never be sent hold the head of the queue", async () => {
  sharedFakeFirestoreState.docs.clear(); backfillDone();
  for (let index = 0; index < 25; index += 1)
    seed(`bad${String(index).padStart(2, "0")}`, { requestedAtIso: "not a date" }, { nextAttemptAtMs: 0 });
  seed("zz-good", {}, { nextAttemptAtMs: 1 });
  await forwardWebsiteCaptureWithdrawals();
  await forwardWebsiteCaptureWithdrawals();
  expect(transport.calls.map(call => call.body.request_id)).toEqual(["zz-good"]);
  expect(stored("bad00").captureWithdrawalPending).toBe(true);
  expect(stored("bad00").captureWithdrawalOutbox.nextAttemptAtMs).toBeGreaterThan(Date.now());
});
