// @vitest-environment node
/**
 * "What counts as done", asked after posting (design 2026-12-14, 6): the site's answer is saved through the brief's confirm
 * route with only `successCriteria`, as the job page's quick questions send it. It keeps the site's confirmation and its
 * description, and changes what the job's brief is written from once (the brief's digest), so the brief is written again
 * once, inside the job's cap; saving the same answer again changes nothing.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { sharedFakeFirestoreState } from "./helpers/fake-firestore";

vi.mock("../../client/src/lib/firebaseAdmin", async () => {
  const { sharedFakeFirestore, FAKE_FIELD_DELETE } = await import("./helpers/fake-firestore");
  return { default: { firestore: { FieldValue: { serverTimestamp: () => "SERVER_TIMESTAMP", delete: () => FAKE_FIELD_DELETE } } },
    dbAdmin: sharedFakeFirestore };
});
vi.mock("../logger", () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }));

const { draftBrief, saveBrief, getBrief, confirmBrief } = await import("../utils/siteTaskBrief");
const { jobBriefDigest, jobBriefOfRecord } = await import("../utils/jobBrief");
const { JOB_BRIEF_SCHEMA_VERSION } = await import("../../client/src/lib/jobBrief");

const REQUEST = "req-1";
const SUMMARY = "Pack each order into a mailer and seal it.";
const ANSWER = { successDefinition: "Every item is in the mailer and the flap is sealed.", successRate: null, cycleTimeSeconds: null, unknown: false };

/** A brief written from the description alone, current for the success rule given. */
function storedBriefFor(successRule: string) {
  const digest = jobBriefDigest({ sentence: SUMMARY, successRule, reading: { kind: null, object: null, others: [] }, estimates: null,
    summary: null, notEvidenced: [], descriptionOnly: true });
  return { schemaVersion: JOB_BRIEF_SCHEMA_VERSION, rows: [], generatedAtIso: "2026-12-14T10:00:00.000Z", inputDigest: digest };
}

beforeEach(async () => {
  sharedFakeFirestoreState.docs.clear();
  sharedFakeFirestoreState.docs.set(`inboundRequests/${REQUEST}`, { requestId: REQUEST, job_brief: storedBriefFor("") });
  await saveBrief(draftBrief({ requestId: REQUEST, summary: SUMMARY, captureMode: "self_capture", proposed: [] }));
  await confirmBrief({ requestId: REQUEST, confirmedBy: "site" });
});

describe("saving what counts as done after posting", () => {
  it("keeps the site's confirmation and its description, and stores the answer where it has always been stored", async () => {
    const before = (await getBrief(REQUEST))!;
    expect(before.confirmedAtIso).toBeTruthy();
    const result = await confirmBrief({ requestId: REQUEST, confirmedBy: "site", successCriteria: ANSWER });
    expect(result?.reusedConfirmation).toBe(false);
    const after = (await getBrief(REQUEST))!;
    expect(after.confirmedAtIso).toBeTruthy();
    expect(after.confirmedBy).toBe("site");
    expect(after.summary).toBe(SUMMARY);
    expect(after.successCriteria?.successDefinition).toBe(ANSWER.successDefinition);
  });

  it("makes the job's brief out of date once, so it is written again once; the same answer again changes nothing", async () => {
    const record = () => sharedFakeFirestoreState.docs.get(`inboundRequests/${REQUEST}`) as Record<string, any>;
    expect(jobBriefOfRecord(record(), await getBrief(REQUEST)).current).not.toBeNull();
    await confirmBrief({ requestId: REQUEST, confirmedBy: "site", successCriteria: ANSWER });
    expect(jobBriefOfRecord(record(), await getBrief(REQUEST)).current).toBeNull();
    // Written again for the new rule, the brief is current, and saving the same answer again leaves it so.
    sharedFakeFirestoreState.docs.set(`inboundRequests/${REQUEST}`, { ...record(), job_brief: storedBriefFor(ANSWER.successDefinition) });
    expect(jobBriefOfRecord(record(), await getBrief(REQUEST)).current).not.toBeNull();
    const again = await confirmBrief({ requestId: REQUEST, confirmedBy: "site", successCriteria: ANSWER });
    expect(again?.reusedConfirmation).toBe(true);
    expect(jobBriefOfRecord(record(), await getBrief(REQUEST)).current).not.toBeNull();
  });
});
