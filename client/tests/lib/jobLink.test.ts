/**
 * The description a link carries (`?job=`, owner 2026-12-05): the start form opens with it in the box.
 */
import { describe, expect, it } from "vitest";

import { JOB_DESCRIPTION_MAX_LENGTH } from "@/lib/jobDescriptionLimit";
import { homeJobCheck, jobFromLink, takeHomeCheck, takeHomeVideo } from "@/lib/jobLink";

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

// A video chosen in the home box (owner, 2026-12-20) goes to /post with the press, held in the page and never in history.
describe("a video handed over with the home page's check", () => {
  const file = new File(["made-up bytes"], "clip.mp4", { type: "video/mp4" });

  it("comes with its check, once, and only after the check itself is taken", () => {
    const state = homeJobCheck("Pack jars into cartons.", file);
    // History holds the words, a random id and that there was a video. A file cannot be recovered from it.
    expect(Object.keys(state).sort()).toEqual(["bpJob", "bpReview", "bpVideo"]);
    expect(JSON.stringify(state)).not.toContain("clip");
    window.history.replaceState(state, "", "/post");
    expect(takeHomeVideo()).toBeUndefined();
    expect(takeHomeCheck()).toBe("Pack jars into cartons.");
    expect(takeHomeVideo()).toBe(file);
    expect(takeHomeVideo()).toBeUndefined();
    window.history.replaceState(null, "", "/");
  });

  it("is dropped when the check is not the one this page started", () => {
    homeJobCheck("Pack jars into cartons.", file);
    // A reload or a shared link: the history state does not carry this press.
    window.history.replaceState({ bpJob: "Pack jars into cartons." }, "", "/post");
    expect(takeHomeCheck()).toBeUndefined();
    expect(takeHomeVideo()).toBeUndefined();
    // A check without a video hands none over, even right after one that had it.
    window.history.replaceState(homeJobCheck("Fold towels.", file), "", "/post");
    window.history.replaceState(homeJobCheck("Fold towels."), "", "/post");
    expect(takeHomeCheck()).toBe("Fold towels.");
    expect(takeHomeVideo()).toBeUndefined();
    window.history.replaceState(null, "", "/");
  });
});
