// @vitest-environment node
/**
 * The new-job email's and the digest's words (owner, 2026-12-02: remove friction): the description's first lines, about
 * 300 characters cut at a word with "…", and the summary line's chips, each only when given (`robotTeamAccessEmails.ts`);
 * what is given is only what a company already reads on the job's page after the name check (`newJobEmailWords`, pinned
 * in `job-summary-line.test.ts`, `company-job-automation.test.ts` and `supply-job-emails.test.ts`).
 */
import { describe, expect, it, vi } from "vitest";

vi.mock("../../client/src/lib/firebaseAdmin", () => ({ default: {}, dbAdmin: null, authAdmin: null, storageAdmin: null }));
const { descriptionExcerpt, jobDigestEmail, newJobEmail, NEW_JOB_EXCERPT_MAX_CHARS, summaryChipsLine } = await import("../utils/robotTeamAccessEmails");

const LONG = "Stack the sealed cartons that come off the line onto a pallet, eight to a layer, five layers high, and wrap it. "
  + "The cartons weigh about twelve kilograms each and arrive every few seconds during two shifts. The pallet then goes "
  + "to the dock by forklift. We would like a robot to do the stacking so our people can run the wrapper and check labels.";

describe("the description's first lines", () => {
  it("is the whole description, on one line, when it fits", () => {
    expect(descriptionExcerpt("Stack cartons\n\nonto the  pallet.")).toBe("Stack cartons onto the pallet.");
    expect(descriptionExcerpt("")).toBe("");
    expect(descriptionExcerpt(null)).toBe("");
  });

  it("is cut at a word, near 300 characters, and ends with an ellipsis", () => {
    expect(LONG.length).toBeGreaterThan(NEW_JOB_EXCERPT_MAX_CHARS);
    const cut = descriptionExcerpt(LONG);
    expect(cut.endsWith("…")).toBe(true);
    expect(cut.length).toBeLessThanOrEqual(NEW_JOB_EXCERPT_MAX_CHARS + 1);
    const kept = cut.slice(0, -1);
    expect(LONG.startsWith(kept)).toBe(true);
    // Never half a word, never a space or a comma before the ellipsis.
    expect(LONG[kept.length]).toMatch(/[\s,.]/);
    expect(kept).not.toMatch(/[\s,]$/);
  });
});

describe("the email's lines", () => {
  const FIELDS = { action: "Stack", item: "sealed cartons", from: "conveyor", to: null };

  it("says the chips that are given, labelled as Blueprint's", () => {
    expect(summaryChipsLine(FIELDS)).toBe("Summary by Blueprint, from the site's words: Action: Stack · Item: sealed cartons · From: conveyor");
    expect(summaryChipsLine(null)).toBeNull();
  });

  it("carries the chips and the first lines after the job's other lines, and neither when not given", () => {
    const withWords = newJobEmail({ to: "team@north.example", jobUrl: "https://example.test/jobs/a", title: "Stack sealed cartons",
      country: "United States", sentence: LONG, summary: FIELDS });
    expect(withWords.body).toContain(`Job: Stack sealed cartons\nCountry: United States\n${summaryChipsLine(FIELDS)}\n`
      + `The job, in the site's words: ${descriptionExcerpt(LONG)}\n\nOpen the job:`);
    expect(withWords.subject).toBe("New job on Blueprint: Stack sealed cartons");
    const without = newJobEmail({ to: "team@north.example", jobUrl: "https://example.test/jobs/a", title: "Stack sealed cartons",
      country: "United States" });
    expect(without.body).not.toMatch(/site's words/);
  });

  it("does the same for each job of the digest", () => {
    const digest = jobDigestEmail({ to: "team@north.example", day: "2026-12-01", more: 0, findJobsUrl: "https://example.test/find",
      jobs: [{ jobUrl: "https://example.test/jobs/a", title: "Stack sealed cartons", sentence: "Stack the cartons.", summary: FIELDS },
        { jobUrl: "https://example.test/jobs/b", title: "Move totes" }] });
    expect(digest.body).toContain("Job: Stack sealed cartons\nSummary by Blueprint, from the site's words: Action: Stack · Item: sealed cartons · "
      + "From: conveyor\nThe job, in the site's words: Stack the cartons.\nOpen the job:\nhttps://example.test/jobs/a");
    expect(digest.body).toContain("Job: Move totes\nOpen the job:\nhttps://example.test/jobs/b");
  });
});
