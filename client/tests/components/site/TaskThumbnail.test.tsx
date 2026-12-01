import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { TaskThumbnail, jobIllustrationKind } from "@/components/site/TaskThumbnail";

/** Every job card has a picture (owner, 2026-11-28): the job's own, or a labelled line drawing of its kind of job. */
describe("the job's thumbnail", () => {
  it.each([
    ["Pick parts into kits", "Material handling", "pick_and_place"],
    ["Stack bags", "Palletizing", "palletizing"],
    ["Load the lathe", "Machine tending", "machine_tending"],
    ["Carry totes to the dock", "", "transport"],
    ["Unload the trailer", "Unloading", "unloading"],
    ["Clean the packing floor", "Cleaning", "cleaning"],
    ["Fold towels", "", "other"],
    // The existing fallbacks: a pallet or a stack, then inspection.
    ["Carton stacking", "", "palletizing"],
    ["Inspect welds", "Quality inspection", "inspection"],
  ])("draws %j (%j) as %s", (title, family, kind) => {
    expect(jobIllustrationKind(title, family)).toBe(kind);
  });

  it("labels a drawing as an illustration, never a photo", () => {
    const { container } = render(<TaskThumbnail title="Unload the trailer" taskFamily="Unloading" src={null} />);
    expect(screen.getByRole("img", { name: "Job illustration: unloading" })).toHaveAttribute("data-kind", "unloading");
    expect(screen.getByText("Job illustration · not a site photo")).toBeVisible();
    expect(container.querySelector("img")).toBeNull();
  });

  it("draws the kind the job's brief chose when it kept one, over today's rules (`client/src/lib/jobDrawings.ts`)", () => {
    render(<TaskThumbnail title="Unload the trailer" taskFamily="Unloading" src={null} drawing="depalletizing" />);
    expect(screen.getByRole("img", { name: "Job illustration: depalletizing" })).toHaveAttribute("data-kind", "depalletizing");
  });

  it("shows the job's own frame when it has one", () => {
    render(<TaskThumbnail title="Stack cartons" taskFamily="Palletizing" src="/api/site-worlds/tasks/a/thumbnail" source="company_clip_frame" />);
    expect(screen.getByRole("img", { name: "A frame of the site's video: Stack cartons" })).toHaveAttribute("src", "/api/site-worlds/tasks/a/thumbnail");
    expect(screen.getByText("From the site's video")).toBeVisible();
  });
});
