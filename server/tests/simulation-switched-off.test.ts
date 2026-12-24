// @vitest-environment node
/**
 * Simulation is switched off (owner, 2026-12-24). The feature's own tests turn it on; these run with it off.
 */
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
