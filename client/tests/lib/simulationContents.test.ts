import { describe, expect, it } from "vitest";
import { readSimulationContents, simulationContentsLine, simulationContentsOf, simulationFlagLines, simulationPackageLines,
  SIMULATION_JOB_OBJECT_NOT_MARKED, SIMULATION_ROOM_ONLY } from "@/lib/simulationContents";

const V2_FILES = ["README.txt", "success_rule.json", "objects.json", "mujoco/", "isaac_sim/", "urdf/", "glb/"];

describe("what a delivered simulation holds", () => {
  it("reads a version 1 package as before", () => {
    expect(simulationContentsOf({ files: ["README.txt", "scene.usda"], object_included: false })).toEqual({ objectIncluded: false, successRuleIncluded: false });
    expect(simulationContentsOf({ files: ["object.usdz", "success_rule.json"] })).toEqual({ objectIncluded: true, successRuleIncluded: true });
    expect(simulationContentsLine({ objectIncluded: false, successRuleIncluded: false })).toBe(SIMULATION_ROOM_ONLY);
  });

  it("reads a version 2 package as separate bodies, not as a room only, with its flags", () => {
    const contents = simulationContentsOf({ schema_version: "website_company_simulation.v2", files: V2_FILES, object_included: false,
      flags: ["job_object_not_identified", "intrinsics_estimated"] });
    expect(contents).toEqual({ objectIncluded: false, successRuleIncluded: true, separateObjects: true,
      flags: ["job_object_not_identified", "intrinsics_estimated"] });
    // The site's line is not "it shows your room".
    expect(simulationContentsLine(contents)).toBeNull();
    expect(simulationPackageLines(contents, "site")).toEqual(["Every object in your video is a separate body in it.", SIMULATION_JOB_OBJECT_NOT_MARKED,
      "The camera settings behind it were estimated; the video did not carry them."]);
    expect(simulationPackageLines(contents, "company")[0]).toBe("Every object the site filmed is a separate body in it.");
  });

  it("says the job's object is not marked only when the Pipeline flags it, and nothing for a version 1 package", () => {
    expect(simulationPackageLines({ separateObjects: true, flags: [] }, "company")).toEqual(["Every object the site filmed is a separate body in it."]);
    expect(simulationPackageLines({ separateObjects: true }, "site")).toEqual(["Every object in your video is a separate body in it."]);
    expect(simulationPackageLines(simulationContentsOf({ files: ["scene.usda"] }), "site")).toEqual([]);
    expect(simulationPackageLines(null, "site")).toEqual([]);
  });

  it("names a missing success rule of a version 2 package, and says each flag it knows in words, and none it does not", () => {
    expect(simulationContentsLine(simulationContentsOf({ schema_version: "website_company_simulation.v2",
      files: ["README.txt", "objects.json"], flags: [] }))).toBe("It does not check what counts as done.");
    expect(simulationFlagLines(["isaac_sim_dropped_for_size", "urdf_dropped_for_size", "viewer_too_large", "a_new_flag", "job_object_not_identified"]))
      .toEqual(["The Isaac Sim files (isaac_sim/) are not in this package: it was over the size limit.",
        "The URDF files (urdf/) are not in this package: it was over the size limit.",
        "The 3D view is not available: its file was over the size limit."]);
    expect(simulationFlagLines(null)).toEqual([]);
  });

  it("reads the status route's field strictly, version 2's included", () => {
    expect(readSimulationContents({ objectIncluded: false, successRuleIncluded: true, separateObjects: true, flags: ["viewer_too_large"] }))
      .toEqual({ objectIncluded: false, successRuleIncluded: true, separateObjects: true, flags: ["viewer_too_large"] });
    expect(readSimulationContents({ objectIncluded: false, successRuleIncluded: true, separateObjects: "yes", flags: [1] }))
      .toEqual({ objectIncluded: false, successRuleIncluded: true });
    expect(readSimulationContents({ objectIncluded: "no" })).toBeNull();
  });
});
