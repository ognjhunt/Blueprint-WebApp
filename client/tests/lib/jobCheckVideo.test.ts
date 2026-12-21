import { describe, expect, it } from "vitest";
import {
  JOB_CHECK_VIDEO_ACCEPT, JOB_CHECK_VIDEO_MAX_BYTES, JOB_CHECK_VIDEO_MAX_SECONDS, JOB_CHECK_VIDEO_STATEMENT, JOB_CHECK_VIDEO_STATEMENT_2026_12_20,
  JOB_CHECK_VIDEO_STATEMENT_VERSION, JOB_CHECK_VIDEO_STATEMENT_VERSIONS,
  VIDEO_TOO_LARGE, VIDEO_TOO_LONG, VIDEO_WRONG_TYPE, jobCheckVideoExtension, jobCheckVideoLine, jobCheckVideoProblem,
} from "@/lib/jobCheckVideo";

describe("a video added to a job check", () => {
  it("takes MP4 and MOV files, by the end of the name", () => {
    expect(jobCheckVideoExtension("Packing line.MP4")).toBe("mp4");
    expect(jobCheckVideoExtension("IMG_0042.mov")).toBe("mov");
    expect(jobCheckVideoExtension("clip.webm")).toBeNull();
    expect(jobCheckVideoExtension("mov")).toBeNull();
    // The file picker offers the same two kinds.
    expect(JOB_CHECK_VIDEO_ACCEPT).toBe(".mov,.mp4,video/mp4,video/quicktime");
  });

  it("says what to do about a file it cannot take, and nothing about one it can", () => {
    expect(jobCheckVideoProblem({ name: "clip.mp4", size: JOB_CHECK_VIDEO_MAX_BYTES })).toBeNull();
    expect(jobCheckVideoProblem({ name: "clip.mp4", size: JOB_CHECK_VIDEO_MAX_BYTES + 1 })).toBe(VIDEO_TOO_LARGE);
    expect(jobCheckVideoProblem({ name: "notes.pdf", size: 10 })).toBe(VIDEO_WRONG_TYPE);
    expect(jobCheckVideoProblem({ name: "clip.mov", size: 0 })).toBe(VIDEO_WRONG_TYPE);
    // The messages name the limits the code holds.
    expect(JOB_CHECK_VIDEO_MAX_BYTES).toBe(150_000_000);
    expect(VIDEO_TOO_LARGE).toBe("Use a video under 150 MB.");
    expect(JOB_CHECK_VIDEO_MAX_SECONDS).toBe(120);
    expect(VIDEO_TOO_LONG).toBe("Use a video under 2 minutes.");
  });

  it("says where a sent video stands in one plain line", () => {
    expect(jobCheckVideoLine({ phase: "uploading", percent: 43 })).toBe("Uploading your video… 43%");
    expect(jobCheckVideoLine({ phase: "reading" })).toBe("Reading your video. This result will update when it is done.");
    expect(jobCheckVideoLine({ phase: "read", included: true })).toBe("This result includes your video.");
    expect(jobCheckVideoLine({ phase: "read", included: false })).toBe("Your video was read. Your next check will include it.");
    expect(jobCheckVideoLine({ phase: "removed" })).toBe("Video removed. Your next check won’t use it.");
    // A video that did not make it never blocks the answer: the line says why, and that the result is from the words.
    expect(jobCheckVideoLine({ phase: "unread", problem: "unread" })).toBe("We couldn’t read your video. This result uses your description only.");
    expect(jobCheckVideoLine({ phase: "unread", problem: "failed" })).toBe("We couldn’t upload your video. This result uses your description only.");
    expect(jobCheckVideoLine({ phase: "unread", problem: "limit" })).toBe("We can’t take more videos today. This result uses your description only.");
    expect(jobCheckVideoLine({ phase: "unread", problem: "unavailable" })).toBe("We can’t read videos right now. This result uses your description only.");
    expect(jobCheckVideoLine({ phase: "unread", problem: "too_long" })).toBe("Use a video under 2 minutes. This result uses your description only.");
    expect(jobCheckVideoLine({ phase: "unread", problem: "too_large" })).toBe("Use a video under 150 MB. This result uses your description only.");
    expect(jobCheckVideoLine({ phase: "unread", problem: "not_video" })).toBe("Use an MP4 or MOV video. This result uses your description only.");
  });

  // Owner, 2026-12-21: "cut it to the minimum". The words shown with a chosen video are one short line.
  it("shows one short line with a chosen video, under its own version, and still takes the line it replaced", () => {
    expect(JOB_CHECK_VIDEO_STATEMENT_VERSION).toBe("job-check-video-2026-12-21.v1");
    expect(JOB_CHECK_VIDEO_STATEMENT).toBe("Only add video you're allowed to film and share. Companies won't see it.");
    // A page loaded before the change still sends the earlier version, whose words say all of this and more.
    expect(JOB_CHECK_VIDEO_STATEMENT_2026_12_20).toBe(
      "By adding a video, you confirm you're allowed to film and share this work area. Companies won't see it, and we remove the sound.");
    expect([...JOB_CHECK_VIDEO_STATEMENT_VERSIONS]).toEqual(["job-check-video-2026-12-21.v1", "job-check-video-2026-12-20.v1"]);
  });
});
