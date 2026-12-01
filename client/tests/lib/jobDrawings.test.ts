/**
 * More drawings for common kinds of robot job, chosen by the job brief and checked by code (owner, 2026-12-01: "add more
 * drawings for common kinds"; "we should be using AI/agents wherever possible / for checking as well as doing work").
 *
 * - Every kind in the closed list has a drawing, a plain name for its alt text and a line for the brief's prompt.
 * - The brief's kind is kept only from the list; "other" and anything else keep nothing, and today's rules draw the job.
 * - A kind is kept when the job's own words say it, when today's rules read no kind in the job, or when the kind they read
 *   is the same job seen less sharply; a kind that clearly disagrees (welding, for a pallet job) is not kept, and the
 *   disagreement is returned for staff.
 * - The stored kind wins wherever the picture is drawn; today's rules are unchanged as the fallback.
 */
import { createElement } from "react";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { JobDrawing, TaskThumbnail } from "@/components/site/TaskThumbnail";
import { sanitizeStoredJobBrief } from "@/lib/jobBrief";
import {
  JOB_DRAWING_KINDS, JOB_DRAWING_LABELS, JOB_DRAWING_MEANINGS, checkJobDrawing, isJobDrawingKind, jobDrawingFor, jobDrawingRuleKinds,
  jobIllustrationKind, sanitizeJobDrawingKind,
} from "@/lib/jobDrawings";

const PALLETS = "Stack sealed cartons onto pallets at the end of our packing line. Cartons arrive on a conveyor.";
const job = (sentence: string, taskFamily = "", readerKind: "pick_and_place" | "palletizing" | "machine_tending" | "transport" | "other" | null = null) =>
  ({ sentence, taskFamily, readerKind });

describe("every kind of job has a drawing and a name", () => {
  it("lists the common kinds the owner asked for, with today's eight kept", () => {
    expect(JOB_DRAWING_KINDS).toEqual(expect.arrayContaining(["pick_and_place", "palletizing", "machine_tending", "transport", "unloading",
      "cleaning", "inspection", "other", "depalletizing", "case_packing", "sorting", "kitting", "assembly", "welding", "painting", "finishing",
      "labeling", "bin_picking", "food_handling", "shelf_stocking", "harvesting", "laundry_folding", "dish_handling", "lab_samples",
      "floor_delivery"]));
    expect(new Set(JOB_DRAWING_KINDS).size).toBe(JOB_DRAWING_KINDS.length);
  });

  it.each(JOB_DRAWING_KINDS)("draws %s, with its name as the alt text", kind => {
    expect(JOB_DRAWING_LABELS[kind]).toMatch(/^[a-z][a-z -]+[a-z]$/);
    expect(JOB_DRAWING_MEANINGS[kind].length).toBeGreaterThan(8);
    render(createElement(TaskThumbnail, { title: "A job", taskFamily: "", src: null, drawing: kind }));
    const picture = screen.getByRole("img", { name: `Job illustration: ${JOB_DRAWING_LABELS[kind]}` });
    expect(picture).toHaveAttribute("data-kind", kind);
    // A real drawing: lines and shapes on the ground, never an image.
    expect(picture.querySelectorAll("g > *").length).toBeGreaterThanOrEqual(4);
    expect(picture.querySelector("image, img")).toBeNull();
    const { container } = render(createElement(JobDrawing, { kind }));
    expect(container.querySelector(`svg.job-drawing[data-kind="${kind}"] g`)?.innerHTML).toBe(picture.querySelector("g")?.innerHTML);
  });

  it("gives each kind its own drawing", () => {
    const drawn = JOB_DRAWING_KINDS.map(kind => render(createElement(JobDrawing, { kind })).container.querySelector("g")!.innerHTML);
    expect(new Set(drawn).size).toBe(JOB_DRAWING_KINDS.length);
  });
});

describe("the brief's kind is kept only from the list", () => {
  it.each([["welding", "welding"], ["Welding", null], ["welding ", null], ["forklift_driving", null], [7, null], [null, null],
    [["welding"], null], ["__proto__", null], ["toString", null]])("%j reads as %j", (raw, kept) => {
    expect(sanitizeJobDrawingKind(raw)).toBe(kept);
    expect(isJobDrawingKind(raw)).toBe(kept !== null);
  });

  it("keeps nothing for \"other\" or a value not in the list, and records no disagreement: today's rules draw the job", () => {
    for (const raw of ["other", "forklift_driving", "", undefined, { kind: "welding" }])
      expect(checkJobDrawing(raw, job(PALLETS, "Palletizing"))).toEqual({ drawing: null, disagreement: null });
  });

  it("is stored with the brief only when it is one of the list", () => {
    const stored = (drawing: unknown) => sanitizeStoredJobBrief({ schemaVersion: "job_brief.v1", rows: [], generatedAtIso: "2026-12-01T00:00:00.000Z",
      inputDigest: "a".repeat(64), drawing });
    expect(stored("harvesting")?.drawing).toBe("harvesting");
    expect(stored("Harvesting")).not.toHaveProperty("drawing");
    expect(stored("<svg>")).not.toHaveProperty("drawing");
  });
});

describe("plain code checks the brief's choice against the job", () => {
  it("keeps a kind the job's own words say outright, whatever the category says", () => {
    expect(checkJobDrawing("welding", job("Weld the brackets and place them on the cart.", "Material handling")))
      .toEqual({ drawing: "welding", disagreement: null });
    expect(checkJobDrawing("bin_picking", job("Pick small items from shelf bins into order totes.", "Material handling")).drawing).toBe("bin_picking");
    expect(checkJobDrawing("cleaning", job("Scrub the warehouse floors every night.", "Cleaning")).drawing).toBe("cleaning");
    expect(checkJobDrawing("laundry_folding", job("Fold the towels that come out of the dryers.")).drawing).toBe("laundry_folding");
  });

  it("keeps a kind when the rules read none, or read the same job less sharply", () => {
    // No category, no reading and no rule word: nothing to disagree with.
    expect(jobDrawingRuleKinds(job("Put the cupcakes from the oven into the display."))).toEqual([]);
    expect(checkJobDrawing("food_handling", job("Put the cupcakes from the oven into the display.")).drawing).toBe("food_handling");
    // Depalletizing is pallet work: the rules' palletizing is the same job.
    expect(checkJobDrawing("depalletizing", job("Take each sack down and set it on the line.", "Palletizing")).drawing).toBe("depalletizing");
    // A video reading's kind counts as the rules' too.
    expect(checkJobDrawing("assembly", job("Join the two halves of each housing.", "", "machine_tending")).drawing).toBe("assembly");
  });

  it("does not keep a kind that clearly disagrees, and says what the rules read, for staff", () => {
    expect(checkJobDrawing("welding", job(PALLETS, "Palletizing"))).toEqual({ drawing: null,
      disagreement: { chosen: "welding", rules: ["palletizing"] } });
    expect(checkJobDrawing("harvesting", job("Clean the restrooms on each floor.", "Cleaning"))).toEqual({ drawing: null,
      disagreement: { chosen: "harvesting", rules: ["cleaning"] } });
  });

  it("reads the description's first sentence for the rules: a pallet named in passing later says nothing", () => {
    const words = "Fold the hand towels from the dryer. Finished stacks go into a cart, and the full carts wait by the pallet rack.";
    expect(jobDrawingRuleKinds(job(words))).toEqual([]);
    expect(checkJobDrawing("laundry_folding", job(words)).drawing).toBe("laundry_folding");
  });
});

describe("the stored kind wins where the picture is drawn", () => {
  it("uses the brief's kind, else today's rules, which are unchanged", () => {
    expect(jobDrawingFor({ drawing: "welding", title: "Stack bags", taskFamily: "Palletizing" })).toBe("welding");
    expect(jobDrawingFor({ drawing: "not_a_kind", title: "Stack bags", taskFamily: "Palletizing" })).toBe("palletizing");
    expect(jobDrawingFor({ drawing: null, title: "Fold towels", taskFamily: "" })).toBe("other");
    expect(jobIllustrationKind("Carry totes to the dock", "")).toBe("transport");
  });

  it("draws the stored kind on the thumbnail, and today's rule for a kind not in the list", () => {
    render(createElement(TaskThumbnail, { title: "Stack bags", taskFamily: "Palletizing", src: null, drawing: "lab_samples" }));
    expect(screen.getByRole("img", { name: "Job illustration: lab sample handling" })).toHaveAttribute("data-kind", "lab_samples");
    render(createElement(TaskThumbnail, { title: "Stack bags", taskFamily: "Palletizing", src: null, drawing: "robot_selfie" }));
    expect(screen.getByRole("img", { name: "Job illustration: palletizing" })).toHaveAttribute("data-kind", "palletizing");
  });

  it("still shows the job's own frame over any drawing", () => {
    const { container } = render(createElement(TaskThumbnail, { title: "Stack bags", taskFamily: "Palletizing", src: "/frame.png",
      source: "company_clip_frame", drawing: "welding" }));
    expect(container.querySelector("img")).toHaveAttribute("src", "/frame.png");
    expect(container.querySelector("svg")).toBeNull();
  });
});
