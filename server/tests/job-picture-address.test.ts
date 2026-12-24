// @vitest-environment node
/**
 * A job picture's address. It is signed, so it changes; a browser keeps a picture only while its address stays the same.
 * The ticket's time is rounded down to five minutes, so the address holds that long, lasts 10 to 15 minutes, and carries
 * the picture's own version so a new picture gets a new address at once.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { jobThumbnailOwnerUrl, jobThumbnailViewUrl, thumbnailAddress, verifyJobThumbnailTicket } from "../utils/jobThumbnailTicket";

const COMPANY = "a".repeat(64);
const FIRST = thumbnailAddress("job-1", "b".repeat(64));
const SECOND = thumbnailAddress("job-1", "c".repeat(64));

beforeEach(() => { vi.stubEnv("TASK_EVALUATION_RESULT_DOWNLOAD_SIGNING_SECRET", "fixture-secret"); });
afterEach(() => { vi.unstubAllEnvs(); });

describe("a job picture's address", () => {
  const start = 1_800_000_000; // a five-minute step
  it("stays the same for five minutes, for a company and for the site", () => {
    expect(jobThumbnailViewUrl("job-1", COMPANY, FIRST, start + 1)).toBe(jobThumbnailViewUrl("job-1", COMPANY, FIRST, start + 299));
    expect(jobThumbnailOwnerUrl("job-1", "uid-1", FIRST, start + 1)).toBe(jobThumbnailOwnerUrl("job-1", "uid-1", FIRST, start + 299));
    expect(jobThumbnailViewUrl("job-1", COMPANY, FIRST, start + 300)).not.toBe(jobThumbnailViewUrl("job-1", COMPANY, FIRST, start));
  });

  it("lasts at least ten minutes and never more than fifteen, whenever it is made", () => {
    for (let second = 0; second < 600; second += 1) {
      const now = start + second;
      const query = new URL(jobThumbnailViewUrl("job-1", COMPANY, FIRST, now)!, "https://x").searchParams;
      const left = Number(query.get("expires")) - now;
      expect(left).toBeGreaterThan(600);
      expect(left).toBeLessThanOrEqual(900);
      expect(verifyJobThumbnailTicket("job-1", COMPANY, query.get("expires"), query.get("signature"), now)).toBe(true);
    }
  });

  it("changes with the picture", () => {
    expect(jobThumbnailViewUrl("job-1", COMPANY, FIRST, start)).not.toBe(jobThumbnailViewUrl("job-1", COMPANY, SECOND, start));
    expect(jobThumbnailOwnerUrl("job-1", "uid-1", FIRST, start)).not.toBe(jobThumbnailOwnerUrl("job-1", "uid-1", SECOND, start));
  });
});
