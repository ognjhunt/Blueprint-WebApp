import { describe, expect, it } from "vitest";
import { framingFor, scaleLine, usableBounds } from "@/lib/simulationViewerFraming";

const room = { min: { x: -2, y: 0, z: -3 }, max: { x: 4, y: 2.5, z: 5 } };

describe("how the 3D view frames a scene, in metres", () => {
  it("looks at the middle of the scene from outside it, back and above", () => {
    const framing = framingFor(room);
    expect(framing.target).toEqual({ x: 1, y: 1.25, z: 1 });
    expect(framing.position.x).toBeGreaterThan(framing.target.x);
    expect(framing.position.y).toBeGreaterThan(framing.target.y);
    expect(framing.position.z).toBeGreaterThan(framing.target.z);
    const distance = Math.hypot(framing.position.x - 1, framing.position.y - 1.25, framing.position.z - 1);
    // The whole box fits: its half-diagonal is inside the view cone from that distance.
    expect(distance * Math.sin(25 * Math.PI / 180)).toBeGreaterThanOrEqual(Math.hypot(6, 2.5, 8) / 2 - 1e-9);
    expect(framing.near).toBeLessThan(distance);
    expect(framing.far).toBeGreaterThan(distance + framing.sizeMetres);
    expect(framing.minDistance).toBeLessThan(distance);
    expect(framing.maxDistance).toBeGreaterThan(distance);
    expect(framing.sizeMetres).toBe(8);
  });

  it("draws a grid of whole one-metre squares at least as wide as the scene", () => {
    const framing = framingFor(room);
    expect(Number.isInteger(framing.gridMetres)).toBe(true);
    expect(framing.gridMetres).toBeGreaterThanOrEqual(8);
    expect(framingFor({ min: { x: 0, y: 0, z: 0 }, max: { x: 0.2, y: 0.2, z: 0.2 } }).gridMetres).toBeGreaterThanOrEqual(1);
  });

  it("frames a one-metre cube when the scene has no usable size, never nothing", () => {
    for (const bounds of [null, undefined, { min: { x: Infinity, y: Infinity, z: Infinity }, max: { x: -Infinity, y: -Infinity, z: -Infinity } },
      { min: { x: NaN, y: 0, z: 0 }, max: { x: 1, y: 1, z: 1 } }]) {
      const framing = framingFor(bounds);
      expect(framing.target).toEqual({ x: 0, y: 0.5, z: 0 });
      expect(Number.isFinite(framing.position.x + framing.position.y + framing.position.z + framing.far)).toBe(true);
      expect(framing.sizeMetres).toBe(1);
    }
    expect(usableBounds(room)).toBe(true);
    expect(usableBounds({ min: { x: 1, y: 0, z: 0 }, max: { x: 0, y: 0, z: 0 } })).toBe(false);
  });

  it("says the grid's unit and the scene's longest side to a tenth of a metre", () => {
    expect(scaleLine(framingFor(room))).toBe("The grid is in metres: one square is 1 m. The scene is 8 m across at its longest.");
    expect(scaleLine({ sizeMetres: 3.14159 })).toContain("3.1 m across");
  });
});
