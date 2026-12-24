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
