import { describe, expect, it } from "vitest";
import { JOB_DESCRIPTION_MAX_LENGTH, JOB_DESCRIPTION_TOO_LONG, jobDescriptionTooLong } from "@/lib/jobDescriptionLimit";

/**
 * Owner, 2026-11-30: "the site should be able to be as descriptive as possible ... the more details, the better". The one
 * limit on a job's description is 10,000 characters, everywhere it applies, and a box over it says so in a plain sentence.
 */
describe("the one limit on a job's description", () => {
  it("is 10,000 characters", () => {
    expect(JOB_DESCRIPTION_MAX_LENGTH).toBe(10000);
  });

  it("says the length and the limit in plain words, with no word about a sentence", () => {
    expect(jobDescriptionTooLong(10001)).toBe("Your description is 10,001 characters. Shorten it to 10,000 characters or fewer.");
    expect(JOB_DESCRIPTION_TOO_LONG).toBe("Shorten the description to 10,000 characters or fewer.");
  });
});
