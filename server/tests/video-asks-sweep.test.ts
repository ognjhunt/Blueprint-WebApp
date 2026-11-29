// @vitest-environment node
/**
 * The "video added" sweep (`videoAsks.sweepVideoAddedNotices`) moves through its backlog. A job stays owed for as long
 * as its site adds no video, which may be for ever (a video is optional), so a first page of such jobs must not hold
 * back a later job whose video is in (a review of PR #1473). OFFLINE: the fake Firestore; the listing rule is scripted.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { sharedFakeFirestoreState as state } from "./helpers/fake-firestore";

vi.mock("../../client/src/lib/firebaseAdmin", async () => {
  const { sharedFakeFirestore, FAKE_FIELD_DELETE } = await import("./helpers/fake-firestore");
  return { default: { firestore: { FieldValue: { serverTimestamp: () => "SERVER_TIMESTAMP", delete: () => FAKE_FIELD_DELETE } } },
    dbAdmin: sharedFakeFirestore, authAdmin: null, storageAdmin: null };
});
vi.mock("../logger", () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }));
// A job whose id starts with "video-" is listed with its video; every other one is still a described job.
vi.mock("../utils/teamJobAccess", async () => {
  const { sharedFakeFirestoreState } = await import("./helpers/fake-firestore");
  return { loadCompanyJobAccess: async (id: string) => ({ record: sharedFakeFirestoreState.docs.get(`inboundRequests/${id}`),
    access: id.startsWith("video-") ? { listed: true, evaluationAvailable: false, reason: "simulation_not_ready", details: {} }
      : { listed: true, evaluationAvailable: false, reason: "no_video_yet", described: true, details: {} } }) };
});
vi.mock("../utils/companyTerms", () => ({ companyMaySeeJobs: () => true }));

const { sweepVideoAddedNotices, resetVideoAddedSweepForTests, companyVideoAddedKey, VIDEO_ASKS_COLLECTION } = await import("../utils/videoAsks");

const COMPANY = "c".repeat(64);
const owed = { video_ask: { askers: 1, first_asked_at_iso: "2026-11-29T10:00:00.000Z", video_added_notice_owed: true } };
const outboxKeys = () => [...state.docs.keys()].filter(key => key.startsWith("captureOutbox/"));

beforeEach(() => {
  state.docs.clear();
  resetVideoAddedSweepForTests();
  state.docs.set(`robotTeamAccess/${COMPANY}`, { status: "approved", email: "north@example.test" });
});

describe("the video-added sweep", () => {
  it("goes on past a first page of jobs still waiting for a video, reaches the job whose video is in, then starts round again", async () => {
    // Twenty jobs still with no video sort before the one whose video is in.
    for (let index = 1; index <= 20; index += 1) state.docs.set(`inboundRequests/described-${String(index).padStart(2, "0")}`, { ...owed });
    state.docs.set("inboundRequests/video-in", { ...owed });
    state.docs.set(`inboundRequests/video-in/${VIDEO_ASKS_COLLECTION}/${COMPANY}`, { schemaVersion: 1, companyId: COMPANY, askedAtIso: "2026-11-29T10:00:00.000Z" });

    expect(await sweepVideoAddedNotices(20)).toBe(0);
    expect(outboxKeys()).toEqual([]);
    // The second pass starts after the twentieth job, not at the first again.
    expect(await sweepVideoAddedNotices(20)).toBe(1);
    expect(outboxKeys()).toEqual([`captureOutbox/${companyVideoAddedKey("video-in", COMPANY)}`]);
    expect((state.docs.get("inboundRequests/video-in") as any).video_ask.video_added_notice_owed).toBe(false);
    // The backlog's end was reached: the next pass reads from the beginning, and queues nothing twice.
    expect(await sweepVideoAddedNotices(20)).toBe(0);
    expect(await sweepVideoAddedNotices(20)).toBe(0);
    expect(outboxKeys()).toHaveLength(1);
    // A job still waiting stays owed, so its askers are emailed when its video does arrive.
    expect((state.docs.get("inboundRequests/described-01") as any).video_ask.video_added_notice_owed).toBe(true);
  });
});
