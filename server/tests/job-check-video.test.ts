// @vitest-environment node
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { Writable } from "node:stream";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { JOB_CHECK_VIDEO_STATEMENT_VERSION } from "../../client/src/lib/jobCheckVideo";
import { sharedFakeFirestore, sharedFakeFirestoreState as state } from "./helpers/fake-firestore";
import {
  JOB_CHECK_VIDEO_TRIES_A_DAY, JobCheckVideoRefused, admitJobCheckVideoTry, claimJobCheckVideo, deleteJobCheckVideo, jobCheckVideoAvailable,
  jobCheckVideoCollection as collection, jobCheckVideoModel, videoUsageCollection, jobCheckVideoReading, jobCheckVideoStatus, purgeJobCheckVideos, storeJobCheckVideo, type JobCheckVideoDeps,
} from "../utils/jobCheckVideo";
import { GeminiVideoError } from "../agents/adapters/gemini-video";
import { decryptBoundFieldValue } from "../utils/field-encryption";

vi.mock("../../client/src/lib/firebaseAdmin", async () => ({
  dbAdmin: (await import("./helpers/fake-firestore")).sharedFakeFirestore, storageAdmin: null,
}));
vi.mock("../logger", () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));

const DAY = 86_400_000;
const VISITOR = "203.0.113.7";
const NOW = Date.parse("2026-12-20T18:00:00Z");
// The first bytes of an MP4: a 24-byte `ftyp` box with the brand "isom". Everything after is filler.
const MP4_HEAD = Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from("ftypisom"), Buffer.alloc(12)]);
const ORIGINAL = Buffer.concat([MP4_HEAD, Buffer.from("picture and SOUND as the phone recorded them")]);
const SOUNDLESS = Buffer.from("the same picture with the sound taken out");
const SUMMARY = "A person takes folded cartons from a stack, opens each one and places six jars inside. The jars are glass and arrive on a moving belt.";
const STEPS = ["take a folded carton from the stack", "open the carton", "place jars inside"];
const ITEMS = ["folded cartons", "glass jars"];
const HARD = ["jars arrive touching each other on the belt"];
const reading = (over: Record<string, unknown> = {}) => JSON.stringify({ shows_work: true, summary: SUMMARY, steps: STEPS, items: ITEMS,
  hard_for_a_robot: HARD, people_visible: true, ...over });
/** What the check is handed: the summary, then each list that has anything in it, as plain sentences. */
const SEEN = `${SUMMARY} Steps seen: take a folded carton from the stack; open the carton; place jars inside. `
  + "Items handled: folded cartons; glass jars. Looks hard for a robot: jars arrive touching each other on the belt.";

let dir: string;
let objects: Map<string, Buffer>;
let cleanup: ReturnType<typeof vi.fn>;

/** A stand-in bucket: what was written, by object name. */
function bucket(failDelete = false) {
  return { file: (name: string) => ({
    createWriteStream: () => {
      const chunks: Buffer[] = [];
      return new Writable({
        write(chunk, _encoding, done) { chunks.push(Buffer.from(chunk)); done(); },
        final(done) { objects.set(name, Buffer.concat(chunks)); done(); },
      });
    },
    delete: async () => { if (failDelete) throw new Error("storage down"); objects.delete(name); },
  }) };
}

function deps(over: Partial<JobCheckVideoDeps> = {}): Partial<JobCheckVideoDeps> {
  return {
    now: () => NOW,
    configured: () => true,
    bucket: () => bucket() as never,
    probe: vi.fn(async () => ({ durationSeconds: 31 })),
    strip: vi.fn(async () => ({
      byteLength: SOUNDLESS.length, contentType: "video/mp4", sha256: "a".repeat(64), videoStreams: 1,
      open: () => new Blob([SOUNDLESS]).stream(), readAll: async () => SOUNDLESS, cleanup,
    }) as never),
    read: vi.fn(async () => ({ text: reading(), model: "test-reader" })),
    caps: { store: sharedFakeFirestore as never, now: () => new Date(NOW), env: { BLUEPRINT_REQUEST_REVIEW_TOKEN_SECRET: "test-only-secret" } as never },
    env: {} as never,
    ...over,
  };
}

async function upload(bytes = ORIGINAL, name = "clip.mp4") {
  const file = path.join(dir, `upload-${Math.random().toString(16).slice(2)}`);
  await writeFile(file, bytes);
  return { path: file, size: bytes.length, originalname: name, mimetype: "video/mp4" };
}
const stored = () => [...state.docs.entries()].filter(([key]) => key.startsWith(collection + "/"));
const refusal = async (work: Promise<unknown>) => {
  const error = await work.then(() => null, caught => caught);
  expect(error).toBeInstanceOf(JobCheckVideoRefused);
  return { status: (error as JobCheckVideoRefused).status, code: (error as JobCheckVideoRefused).code };
};

beforeEach(async () => {
  state.docs.clear();
  objects = new Map();
  cleanup = vi.fn(async () => undefined);
  dir = await mkdtemp(path.join(os.tmpdir(), "job-check-video-test-"));
  vi.stubEnv("FIELD_ENCRYPTION_MASTER_KEY", Buffer.alloc(32, 8).toString("base64"));
  vi.stubEnv("FIELD_ENCRYPTION_KMS_KEY_NAME", "");
});
afterEach(async () => {
  vi.unstubAllEnvs();
  await rm(dir, { recursive: true, force: true });
});

describe("a video added to a job check", () => {
  it("stores only the sound-free copy, remembers what was agreed, and seals what the video shows", async () => {
    const d = deps();
    const { id, done } = await storeJobCheckVideo(await upload(), JOB_CHECK_VIDEO_STATEMENT_VERSION, VISITOR, d);
    expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    // Until it is read it says so.
    expect(await jobCheckVideoStatus(id, d)).toBe("reading");
    await done;

    // One object, away from the capture path, and it is the copy without sound.
    expect([...objects.keys()]).toEqual([`jobCheckVideos/${id}/video.mp4`]);
    expect(objects.get(`jobCheckVideos/${id}/video.mp4`)).toEqual(SOUNDLESS);
    expect(d.strip).toHaveBeenCalledTimes(1);
    expect(d.read).toHaveBeenCalledTimes(1);
    // The local copy is deleted once the reading is over.
    expect(cleanup).toHaveBeenCalledTimes(1);

    const [[key, record]] = stored();
    expect(key).toBe(`${collection}/${id}`);
    expect(record).toMatchObject({ schemaVersion: 1, status: "read", statement: JOB_CHECK_VIDEO_STATEMENT_VERSION, object: `jobCheckVideos/${id}/video.mp4`,
      bytes: SOUNDLESS.length, seconds: 31, contentType: "video/mp4", createdAt: NOW, model: "test-reader", peopleVisible: true,
      // Not yet used by a check: kept one day.
      expiresAt: NOW + DAY });
    // What the video shows is sealed: no plain field holds it.
    expect(JSON.stringify(record)).not.toContain("cartons");
    expect(JSON.stringify(record)).not.toContain("touching each other");
    expect(await jobCheckVideoStatus(id, d)).toBe("read");
    expect(await jobCheckVideoReading(id, d)).toBe(SEEN);
  });

  it("keeps the steps, the items and what looks hard, drops any line that fails the screen, and never keeps a time or a count", async () => {
    const d = deps({ read: vi.fn(async () => ({ model: "test-reader", text: reading({
      steps: ["open the carton", "call 919-555-0142 when the pallet is full", "  place jars   inside  ", 7, "x".repeat(400)],
      items: ["glass jars", "labels printed with orders@example.test"],
      hard_for_a_robot: [],
      // A reader that answers with figures anyway: none of these fields is read.
      cycle_seconds: 6.5, cycles_seen: 14, units_per_hour: 550,
    }) })) });
    const { id, done } = await storeJobCheckVideo(await upload(), JOB_CHECK_VIDEO_STATEMENT_VERSION, VISITOR, d);
    await done;
    expect(stored()[0][1]).toMatchObject({ status: "read" });
    // The summary stands; the two lines with contact details, the non-text one and the over-long one are gone; an empty list adds nothing.
    expect(await jobCheckVideoReading(id, d)).toBe(`${SUMMARY} Steps seen: open the carton; place jars inside. Items handled: glass jars.`);
    // Looked for inside the seal and in the plain fields. The sealed text and the random id are left out: either can hold "550" by chance.
    const { sealedReading, ...plain } = stored()[0][1] as Record<string, unknown>;
    const kept = await decryptBoundFieldValue(sealedReading as never, `${collection}/${id}/reading`);
    expect(kept).toContain("open the carton");
    for (const text of [kept, JSON.stringify(plain).replaceAll(id, "")]) expect(text).not.toMatch(/cycle|units_per_hour|550/);
  });

  it("reads with Gemini Neon unless a setting names another model", async () => {
    expect(jobCheckVideoModel({} as never)).toBe("gemini-4-neon");
    expect(jobCheckVideoModel({ BLUEPRINT_JOB_CHECK_VIDEO_MODEL: " gemini-3.8-flash " } as never)).toBe("gemini-3.8-flash");
    // A value that is not a model name is not sent anywhere.
    expect(jobCheckVideoModel({ BLUEPRINT_JOB_CHECK_VIDEO_MODEL: "neon; rm -rf /" } as never)).toBe("gemini-4-neon");
    // The model for a posted job's video is another setting and is left alone.
    expect(jobCheckVideoModel({ GEMINI_VIDEO_MODEL: "gemini-3.8-flash", BLUEPRINT_SITE_VIDEO_EVIDENCE_MODEL: "gemini-3.8-flash" } as never)).toBe("gemini-4-neon");
  });

  it("still takes a video sent under the line shown before 2026-12-21, and keeps the version that was pressed", async () => {
    const d = deps();
    const { done } = await storeJobCheckVideo(await upload(), "job-check-video-2026-12-20.v1", VISITOR, d);
    await done;
    expect(stored()[0][1]).toMatchObject({ status: "read", statement: "job-check-video-2026-12-20.v1" });
    expect(JOB_CHECK_VIDEO_STATEMENT_VERSION).toBe("job-check-video-2026-12-21.v1");
  });

  it("refuses a file that is not a video by its first bytes, and keeps nothing", async () => {
    const d = deps();
    expect(await refusal(storeJobCheckVideo(await upload(Buffer.from("%PDF-1.7 not a video at all")), JOB_CHECK_VIDEO_STATEMENT_VERSION, VISITOR, d)))
      .toEqual({ status: 415, code: "video_content_not_recognized" });
    expect(d.probe).not.toHaveBeenCalled();
    expect(d.strip).not.toHaveBeenCalled();
    expect(objects.size).toBe(0);
    expect(stored()).toEqual([]);
  });

  it("refuses a name that is not MP4 or MOV, and a statement it does not know", async () => {
    expect(await refusal(storeJobCheckVideo(await upload(ORIGINAL, "clip.webm"), JOB_CHECK_VIDEO_STATEMENT_VERSION, VISITOR, deps())))
      .toEqual({ status: 415, code: "video_content_not_recognized" });
    expect(await refusal(storeJobCheckVideo(await upload(), "job-check-video-2020-01-01.v0", VISITOR, deps())))
      .toEqual({ status: 400, code: "video_statement_required" });
    expect(objects.size).toBe(0);
    expect(stored()).toEqual([]);
  });

  it("refuses a video longer than two minutes, or one it cannot open, before anything is stored", async () => {
    const long = deps({ probe: vi.fn(async () => ({ durationSeconds: 120.5 })) });
    expect(await refusal(storeJobCheckVideo(await upload(), JOB_CHECK_VIDEO_STATEMENT_VERSION, VISITOR, long))).toEqual({ status: 422, code: "video_too_long" });
    expect(long.strip).not.toHaveBeenCalled();
    const broken = deps({ probe: vi.fn(async () => { throw Object.assign(new Error("video_unreadable"), { code: "video_unreadable" }); }) });
    expect(await refusal(storeJobCheckVideo(await upload(), JOB_CHECK_VIDEO_STATEMENT_VERSION, VISITOR, broken))).toEqual({ status: 415, code: "video_unreadable" });
    // The tool that opens videos being away is ours to fix, not the visitor's file.
    const away = deps({ probe: vi.fn(async () => { throw Object.assign(new Error("video_probe_unavailable"), { code: "video_probe_unavailable" }); }) });
    expect(await refusal(storeJobCheckVideo(await upload(), JOB_CHECK_VIDEO_STATEMENT_VERSION, VISITOR, away))).toEqual({ status: 503, code: "video_unavailable" });
    expect(objects.size).toBe(0);
    expect(stored()).toEqual([]);
  });

  it.each([
    ["is not of hands-on work", reading({ shows_work: false }), "not_work"],
    ["carries contact details", reading({ summary: "Call the supervisor at 919-555-0142 about the cartons on line two." }), "screened"],
    ["is empty", reading({ summary: "   " }), "screened"],
    ["cannot be parsed", "Sorry, I cannot help with that.", "unparsed"],
  ])("keeps a video out of the check when its reading %s", async (_name, text, reason) => {
    const d = deps({ read: vi.fn(async () => ({ text, model: "test-reader" })) });
    const { id, done } = await storeJobCheckVideo(await upload(), JOB_CHECK_VIDEO_STATEMENT_VERSION, VISITOR, d);
    await done;
    expect(stored()[0][1]).toMatchObject({ status: "unread", reason });
    expect(stored()[0][1]).not.toHaveProperty("sealedReading");
    expect(await jobCheckVideoStatus(id, d)).toBe("unread");
    expect(await jobCheckVideoReading(id, d)).toBeNull();
    expect(cleanup).toHaveBeenCalledTimes(1);
  });

  it("says a video was not read when the reader fails, and when a reading never finished", async () => {
    const d = deps({ read: vi.fn(async () => { throw new Error("provider said no, with the private details in this message"); }) });
    const { id, done } = await storeJobCheckVideo(await upload(), JOB_CHECK_VIDEO_STATEMENT_VERSION, VISITOR, d);
    await done;
    expect(stored()[0][1]).toMatchObject({ status: "unread", reason: "reader_failed" });
    // The provider's words are never kept.
    expect(JSON.stringify(stored()[0][1])).not.toContain("private details");
    expect(await jobCheckVideoStatus(id, d)).toBe("unread");

    // A reading still marked as going ten minutes on (the process stopped) counts as not read.
    const hung = deps({ read: vi.fn(() => new Promise<never>(() => undefined)) });
    const second = await storeJobCheckVideo(await upload(), JOB_CHECK_VIDEO_STATEMENT_VERSION, VISITOR, hung);
    expect(await jobCheckVideoStatus(second.id, hung)).toBe("reading");
    expect(await jobCheckVideoStatus(second.id, { ...hung, now: () => NOW + 10 * 60_000 + 1 })).toBe("unread");
  });

  it("keeps what a reading used apart from the video, so its cost outlives one that is deleted", async () => {
    const used = () => [...state.docs.entries()].filter(([key]) => key.startsWith(videoUsageCollection + "/")).map(([, row]) => row);
    const usage = { promptTokenCount: 17_000, candidatesTokenCount: 500, thoughtsTokenCount: 400, totalTokenCount: 17_900 };
    const d = deps({ read: vi.fn(async () => ({ text: reading(), model: "test-reader-001", usage })) });
    const { id, done } = await storeJobCheckVideo(await upload(), JOB_CHECK_VIDEO_STATEMENT_VERSION, VISITOR, d);
    await done;
    await deleteJobCheckVideo(id, d);
    expect(stored()).toHaveLength(0);
    // When, the model asked for and its tokens. Nothing says whose video it was or what it showed.
    expect(used()).toEqual([{ at: NOW, expires_at: new Date(NOW + 365 * DAY).toISOString(), model: "gemini-4-neon", inputTokens: 17_000, cachedTokens: 0, outputTokens: 900 }]);
    expect(JSON.stringify([...state.docs.entries()].filter(([key]) => key.startsWith(videoUsageCollection)))).not.toContain(id);

    // An answer cut off part way was still paid for; one that never reported counts has none, not 0.
    state.docs.clear();
    for (const error of [new GeminiVideoError("gemini_video_incomplete", "cut off", { text: "", usage }), new Error("timed out")]) {
      const failing = deps({ read: vi.fn(async () => { throw error; }) });
      await (await storeJobCheckVideo(await upload(), JOB_CHECK_VIDEO_STATEMENT_VERSION, VISITOR, failing)).done;
    }
    expect(used()[0]).toMatchObject({ inputTokens: 17_000, outputTokens: 900 });
    expect(used()[1]).not.toHaveProperty("inputTokens");
  });

  it("has no status and no reading for an id it does not hold, a malformed one, or one past its time", async () => {
    const d = deps();
    expect(await jobCheckVideoStatus("7b0d3f0e-5d0a-4c0e-9d57-0f6a2f1f8a11", d)).toBeNull();
    expect(await jobCheckVideoReading("7b0d3f0e-5d0a-4c0e-9d57-0f6a2f1f8a11", d)).toBeNull();
    expect(await jobCheckVideoStatus("../privateJobChecks/x", d)).toBeNull();
    const { id, done } = await storeJobCheckVideo(await upload(), JOB_CHECK_VIDEO_STATEMENT_VERSION, VISITOR, d);
    await done;
    const later = { ...d, now: () => NOW + DAY + 1 };
    expect(await jobCheckVideoStatus(id, later)).toBeNull();
    expect(await jobCheckVideoReading(id, later)).toBeNull();
  });

  it("keeps a video a check has used for as long as the check, and deletes the rest with their files", async () => {
    const d = deps();
    const used = await storeJobCheckVideo(await upload(), JOB_CHECK_VIDEO_STATEMENT_VERSION, VISITOR, d);
    const unused = await storeJobCheckVideo(await upload(), JOB_CHECK_VIDEO_STATEMENT_VERSION, VISITOR, d);
    await Promise.all([used.done, unused.done]);
    expect(await claimJobCheckVideo(used.id, d)).toBe(true);
    expect(state.docs.get(`${collection}/${used.id}`)).toMatchObject({ expiresAt: NOW + 365 * DAY, claimedAt: NOW });
    // A second check with the same video does not move the date again.
    expect(await claimJobCheckVideo(used.id, { ...d, now: () => NOW + 5 * DAY })).toBe(true);
    expect(state.docs.get(`${collection}/${used.id}`)).toMatchObject({ expiresAt: NOW + 365 * DAY, claimedAt: NOW });
    expect(await claimJobCheckVideo("7b0d3f0e-5d0a-4c0e-9d57-0f6a2f1f8a11", d)).toBe(false);

    // Two days on: the unused video and its file are gone, the used one stays.
    const later = { ...d, now: () => NOW + 2 * DAY };
    await purgeJobCheckVideos(later);
    expect([...objects.keys()]).toEqual([`jobCheckVideos/${used.id}/video.mp4`]);
    expect(stored().map(([key]) => key)).toEqual([`${collection}/${used.id}`]);
    // After its year the used one goes too.
    await purgeJobCheckVideos({ ...d, now: () => NOW + 365 * DAY + 1 });
    expect(objects.size).toBe(0);
    expect(stored()).toEqual([]);
  });

  it("keeps the record when the file could not be deleted, so the next pass tries again", async () => {
    const d = deps();
    const { id, done } = await storeJobCheckVideo(await upload(), JOB_CHECK_VIDEO_STATEMENT_VERSION, VISITOR, d);
    await done;
    await purgeJobCheckVideos({ ...d, now: () => NOW + 2 * DAY, bucket: () => bucket(true) as never });
    expect(stored().map(([key]) => key)).toEqual([`${collection}/${id}`]);
    expect(objects.size).toBe(1);
  });

  it("counts a video against the day's limits once it is known to be one the box takes, a smaller number from one visitor", async () => {
    const d = deps({ env: { BLUEPRINT_JOB_CHECK_VIDEO_DAILY_LIMIT: "3", BLUEPRINT_JOB_CHECK_VIDEO_VISITOR_DAILY_LIMIT: "1" } as never });
    const store = async (visitor: string, over: Partial<JobCheckVideoDeps> = {}) => {
      const made = await storeJobCheckVideo(await upload(), JOB_CHECK_VIDEO_STATEMENT_VERSION, visitor, { ...d, ...over });
      await made.done;
    };
    // Files that are refused use up nothing: not a video, too long, an unknown statement.
    expect(await refusal(storeJobCheckVideo(await upload(Buffer.from("%PDF-1.7 not a video")), JOB_CHECK_VIDEO_STATEMENT_VERSION, "203.0.113.7", d))).toMatchObject({ status: 415 });
    expect(await refusal(storeJobCheckVideo(await upload(), JOB_CHECK_VIDEO_STATEMENT_VERSION, "203.0.113.7", { ...d, probe: vi.fn(async () => ({ durationSeconds: 500 })) })))
      .toMatchObject({ status: 422 });
    expect(await refusal(storeJobCheckVideo(await upload(), "job-check-video-2020-01-01.v0", "203.0.113.7", d))).toMatchObject({ status: 400 });
    await store("203.0.113.7");
    // The same visitor's second video is refused before its sound is removed or anything is stored.
    const strip = vi.fn(d.strip!);
    expect(await refusal(storeJobCheckVideo(await upload(), JOB_CHECK_VIDEO_STATEMENT_VERSION, "203.0.113.7", { ...d, strip }))).toEqual({ status: 429, code: "video_daily_limit" });
    expect(strip).not.toHaveBeenCalled();
    await store("203.0.113.8");
    await store("203.0.113.9");
    expect(await refusal(storeJobCheckVideo(await upload(), JOB_CHECK_VIDEO_STATEMENT_VERSION, "203.0.113.10", d))).toEqual({ status: 429, code: "video_daily_limit" });
    expect(objects.size).toBe(3);
    expect(stored()).toHaveLength(3);
    // The next day starts again.
    await store("203.0.113.7", { now: () => NOW + DAY, caps: { ...d.caps, now: () => new Date(NOW + DAY) } });
    expect(objects.size).toBe(4);
  });

  it("lets a visitor try a set number of times a day before any bytes are read, without touching anyone else's count", async () => {
    const d = deps({ env: { BLUEPRINT_JOB_CHECK_VIDEO_DAILY_LIMIT: "2" } as never });
    for (let i = 0; i < JOB_CHECK_VIDEO_TRIES_A_DAY; i++) await admitJobCheckVideoTry("203.0.113.7", d);
    expect(await refusal(admitJobCheckVideoTry("203.0.113.7", d))).toEqual({ status: 429, code: "video_daily_limit" });
    // Tries are per visitor: twenty empty requests from one address close nothing for the next.
    await admitJobCheckVideoTry("203.0.113.8", d);
    // Nothing was stored or counted as a video by trying.
    const first = await storeJobCheckVideo(await upload(), JOB_CHECK_VIDEO_STATEMENT_VERSION, "203.0.113.8", d);
    const second = await storeJobCheckVideo(await upload(), JOB_CHECK_VIDEO_STATEMENT_VERSION, "203.0.113.9", d);
    await Promise.all([first.done, second.done]);
    // Once the day's videos are used up, a try is turned away before its bytes are read.
    expect(await refusal(admitJobCheckVideoTry("203.0.113.10", d))).toEqual({ status: 429, code: "video_daily_limit" });
  });

  it("takes no video when the limit is 0, when nothing can read one, or when the count cannot be kept", async () => {
    expect(await refusal(admitJobCheckVideoTry("203.0.113.7", deps({ env: { BLUEPRINT_JOB_CHECK_VIDEO_DAILY_LIMIT: "0" } as never }))))
      .toEqual({ status: 503, code: "video_unavailable" });
    expect(await refusal(admitJobCheckVideoTry("203.0.113.7", deps({ configured: () => false })))).toEqual({ status: 503, code: "video_unavailable" });
    expect(await refusal(admitJobCheckVideoTry("203.0.113.7", deps({ caps: { store: null } })))).toEqual({ status: 503, code: "video_unavailable" });
    // The same at the second count, should the try have been let through.
    expect(await refusal(storeJobCheckVideo(await upload(), JOB_CHECK_VIDEO_STATEMENT_VERSION, VISITOR, deps({ caps: { store: null } }))))
      .toEqual({ status: 503, code: "video_unavailable" });
    expect(objects.size).toBe(0);
    expect(stored()).toEqual([]);
  });

  it("leaves no record without a file and no file without a record when storing fails part way", async () => {
    const failing = { file: () => ({
      createWriteStream: () => new Writable({ write(_chunk, _encoding, done) { done(new Error("storage down")); } }),
      delete: async () => undefined,
    }) };
    const d = deps({ bucket: () => failing as never });
    expect(await refusal(storeJobCheckVideo(await upload(), JOB_CHECK_VIDEO_STATEMENT_VERSION, VISITOR, d))).toEqual({ status: 503, code: "video_unavailable" });
    expect(stored()).toEqual([]);
    expect(d.read).not.toHaveBeenCalled();
    expect(cleanup).toHaveBeenCalledTimes(1);
  });

  // Second review, 2026-12-21: "Remove video" pressed in the seconds after the upload finished only closed the connection,
  // and the server went on to store the video and have it read.
  it("stores and reads nothing when the page that sent the video has already gone", async () => {
    const d = deps({ env: { BLUEPRINT_JOB_CHECK_VIDEO_VISITOR_DAILY_LIMIT: "1" } as never });
    // Gone before anything was done: nothing is counted, and the sound is never even removed.
    expect(await refusal(storeJobCheckVideo(await upload(), JOB_CHECK_VIDEO_STATEMENT_VERSION, VISITOR, d, () => false)))
      .toEqual({ status: 400, code: "video_withdrawn" });
    expect(d.strip).not.toHaveBeenCalled();
    // Gone while the server was storing it: the file and the record are taken out again, and it is not read.
    let asked = 0;
    expect(await refusal(storeJobCheckVideo(await upload(), JOB_CHECK_VIDEO_STATEMENT_VERSION, "203.0.113.20", d, () => ++asked < 2)))
      .toEqual({ status: 400, code: "video_withdrawn" });
    expect(objects.size).toBe(0);
    expect(stored()).toEqual([]);
    expect(d.read).not.toHaveBeenCalled();
    expect(cleanup).toHaveBeenCalledTimes(1);
    // The first visitor's one video for the day was not used up by the upload that was withdrawn.
    const kept = await storeJobCheckVideo(await upload(), JOB_CHECK_VIDEO_STATEMENT_VERSION, VISITOR, d, () => true);
    await kept.done;
    expect(objects.size).toBe(1);
    expect(d.read).toHaveBeenCalledTimes(1);
  });

  it("deletes a video and its file when the person who sent it takes it back", async () => {
    const d = deps();
    const { id, done } = await storeJobCheckVideo(await upload(), JOB_CHECK_VIDEO_STATEMENT_VERSION, VISITOR, d);
    await done;
    expect(await deleteJobCheckVideo(id, d)).toBe(true);
    expect(objects.size).toBe(0);
    expect(stored()).toEqual([]);
    expect(await jobCheckVideoStatus(id, d)).toBeNull();
    expect(await jobCheckVideoReading(id, d)).toBeNull();
    // Nothing to delete for an id it does not hold.
    expect(await deleteJobCheckVideo(id, d)).toBe(false);
    expect(await deleteJobCheckVideo("../privateJobChecks/x", d)).toBe(false);
  });

  it("says whether a video can be taken at all, so the home box only offers one when it can", () => {
    expect(jobCheckVideoAvailable(deps())).toBe(true);
    expect(jobCheckVideoAvailable(deps({ configured: () => false }))).toBe(false);
    expect(jobCheckVideoAvailable(deps({ env: { BLUEPRINT_JOB_CHECK_VIDEO_DAILY_LIMIT: "0" } as never }))).toBe(false);
  });

});
