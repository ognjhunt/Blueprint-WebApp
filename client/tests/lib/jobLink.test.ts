/**
 * The description a link carries (`?job=`, owner 2026-12-05): the start form opens with it in the box.
 */
import { describe, expect, it } from "vitest";

import { JOB_DESCRIPTION_MAX_LENGTH } from "@/lib/jobDescriptionLimit";
import { jobFromLink } from "@/lib/jobLink";

describe("jobFromLink", () => {
  it("reads the words, with + or %20 for spaces", () => {
    expect(jobFromLink("?job=Stack+sealed+cartons%20on+a+pallet")).toBe("Stack sealed cartons on a pallet");
  });

  it("trims the words and ignores every other parameter", () => {
    expect(jobFromLink("?ref=BP-000001&job=%20Tend+two+CNC+mills%20&authoring=default")).toBe("Tend two CNC mills");
  });

  it("is null when the link carries no words", () => {
    expect(jobFromLink("")).toBeNull();
    expect(jobFromLink("?ref=BP-000001")).toBeNull();
    expect(jobFromLink("?job=%20%20")).toBeNull();
  });

  it("is null when the words are longer than a description may be", () => {
    expect(jobFromLink(`?job=${"a".repeat(JOB_DESCRIPTION_MAX_LENGTH)}`)).toHaveLength(JOB_DESCRIPTION_MAX_LENGTH);
    expect(jobFromLink(`?job=${"a".repeat(JOB_DESCRIPTION_MAX_LENGTH + 1)}`)).toBeNull();
  });
});
