// @vitest-environment node
/**
 * Simulation is switched off (owner, 2026-12-24). The feature's own tests turn it on; these run with it off.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { setSimulationOnForTests, simulationOn } from "../../client/src/lib/simulationRequest";

describe("the switch", () => {
  it("is off unless a test turns it on", () => {
    expect(simulationOn()).toBe(false);
    setSimulationOnForTests(true);
    expect(simulationOn()).toBe(true);
    setSimulationOnForTests(null);
    expect(simulationOn()).toBe(false);
  });
});

describe("a company's job card while it is off", () => {
  it("reads a listed job with its video as ready, whether or not a package is stored", async () => {
    const { projectTaskBrowseCard } = await import("../utils/taskBrowse");
    const access = { listed: true, evaluationAvailable: false, reason: "simulation_not_ready", details: {} } as never;
    const record = { public_task_listing: { approvedAtIso: "2026-12-01T00:00:00.000Z" } } as never;
    expect(projectTaskBrowseCard("job-1", record, access)).toMatchObject({ stage: "ready", evaluationAvailable: true });
  });
});

describe("words a page reads while it is off", () => {
  it("name no simulation in a new-video ask, a first-look note or a reach cause", async () => {
    const { projectPreparationOutcome, RECAPTURE_SENTENCES } = await import("../utils/taskPreparationOutcome");
    const ask = projectPreparationOutcome({ reason: "website_capture_frames_unusable", evidence_digest: `sha256:${"1".repeat(64)}`,
      category: "insufficient_evidence", basis: "missing_evidence" } as never);
    expect(ask).toMatchObject({ title: "We need a new video", actionOwner: "site",
      reason: RECAPTURE_SENTENCES.website_capture_frames_unusable.reason });
    const { sceneOutrankedNote } = await import("../../client/src/lib/siteAnswer");
    expect(sceneOutrankedNote("UR10e")).not.toMatch(/simulat/i);
    const { missingCauseWords } = await import("../../client/src/lib/firstLookWords");
    expect(missingCauseWords("reach", "carry_check_undecided")).toBe("the carry check did not settle whether it reaches");
    // Every cause the sentence knows, read from the switch itself, so a new one is checked too.
    const causes = [...readFileSync(join(import.meta.dirname, "../../client/src/lib/firstLookWords.ts"), "utf8")
      .split("function missingCauseWords")[1].split("\n}")[0].matchAll(/case "([a-z_]+)"/g)].map(match => match[1]);
    expect(causes).toContain("job_geometry_not_finite");
    for (const cause of causes) for (const check of ["reach", "access", "payload"]) expect(missingCauseWords(check, cause) ?? "", cause).not.toMatch(/simulat/i);
  });
});
