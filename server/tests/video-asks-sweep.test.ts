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

  // G-6 (owner, 2026-11-30): "The site added a video" carries that company's one-use sign-in link for the job, as the
  // new-job email does (`jobEmailUrl`), so a company opening it signed out is signed in on the way.
  it("links each asking company's 'The site added a video' with its own one-use sign-in link for that job", async () => {
    const { verifyAccountSignInToken } = await import("../utils/request-review-auth");
    const { notifyVideoAskersIfVideoIn } = await import("../utils/videoAsks");
    const OTHER = "d".repeat(64);
    state.docs.set(`robotTeamAccess/${COMPANY}`, { status: "approved", email: "north@example.test", decidedAtIso: "2026-11-02T00:00:00.000Z" });
    state.docs.set(`robotTeamAccess/${OTHER}`, { status: "approved", email: "south@example.test", decidedAtIso: "2026-11-03T00:00:00.000Z" });
    state.docs.set("inboundRequests/video-in", { ...owed, video_ask: { ...owed.video_ask, askers: 2 } });
    for (const id of [COMPANY, OTHER])
      state.docs.set(`inboundRequests/video-in/${VIDEO_ASKS_COLLECTION}/${id}`, { schemaVersion: 1, companyId: id, askedAtIso: "2026-11-29T10:00:00.000Z" });
    expect(await notifyVideoAskersIfVideoIn("video-in")).toEqual({ queued: 2 });
    for (const [id, email, revision] of [[COMPANY, "north@example.test", "2026-11-02T00:00:00.000Z"], [OTHER, "south@example.test", "2026-11-03T00:00:00.000Z"]]) {
      const row = state.docs.get(`captureOutbox/${companyVideoAddedKey("video-in", id)}`) as Record<string, any>;
      expect(row.to).toBe(email);
      const link = new URL(/\nOpen the job:\n(\S+)/.exec(row.body)?.[1] ?? /https?:\/\/\S+\/jobs\/\S+/.exec(row.body)![0]);
      expect(link.pathname).toBe("/jobs/video-in");
      const payload = verifyAccountSignInToken(link.searchParams.get("link")!)!;
      // Each link is that company's alone: its address, its record and its decision, and this job.
      expect(payload).toMatchObject({ kind: "account_sign_in", email, sourceId: id, revision, job: "video-in" });
    }
  });
});

// G-12 (owner, 2026-11-30): two presses of "Ask for a video" at once by one company (two tabs, a double click), while
// other companies ask too, never answer 503: the press whose transaction loses to the other's answers as already asked.
describe("two presses of Ask for a video at once (G-12)", () => {
  it("answers the press that lost its transaction to the other as already asked, and records the ask once", async () => {
    const { askForVideo } = await import("../utils/videoAsks");
    const { sharedFakeFirestore } = await import("./helpers/fake-firestore");
    state.docs.set("inboundRequests/described-job", {});
    const spy = vi.spyOn(sharedFakeFirestore, "runTransaction").mockImplementationOnce(async () => {
      // The other tab's press commits first; this one's transaction is then refused, as Firestore refuses one under
      // contention or a create of a document that now exists.
      expect(await askForVideo({ taskId: "described-job", companyId: COMPANY })).toMatchObject({ ok: true, already: false, askers: 1 });
      throw Object.assign(new Error("10 ABORTED: Too much contention on these documents. Please try again."), { code: 10 });
    });
    try {
      const second = await askForVideo({ taskId: "described-job", companyId: COMPANY });
      expect(second).toMatchObject({ ok: true, already: true, askers: 1 });
      expect(second.ok && second.askedAtIso).toBe((state.docs.get(`inboundRequests/described-job/${VIDEO_ASKS_COLLECTION}/${COMPANY}`) as any).askedAtIso);
      expect((state.docs.get("inboundRequests/described-job") as any).video_ask.askers).toBe(1);
    } finally { spy.mockRestore(); }
  });

  it("still fails when the press's transaction failed and no ask was recorded", async () => {
    const { askForVideo } = await import("../utils/videoAsks");
    const { sharedFakeFirestore } = await import("./helpers/fake-firestore");
    state.docs.set("inboundRequests/described-job", {});
    const spy = vi.spyOn(sharedFakeFirestore, "runTransaction").mockRejectedValueOnce(new Error("14 UNAVAILABLE"));
    try {
      await expect(askForVideo({ taskId: "described-job", companyId: COMPANY })).rejects.toThrow("UNAVAILABLE");
    } finally { spy.mockRestore(); }
  });
});
