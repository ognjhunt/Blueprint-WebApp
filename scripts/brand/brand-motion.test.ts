// @vitest-environment node
/**
 * The header's animation (`client/src/components/site/brandMotion.ts`, written by `scripts/brand/drawing.mjs` through
 * `motion.mjs` from the owner's file in `motion.json`): it is written for the name and the symbol it was drawn for and
 * for no other, it stays inside the header at every width, the carried dot never touches a letter, and it starts and
 * ends on the still logo.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { BRAND } from "../../client/src/data/brand";
import { LOCKUP_MARK_SCALE, LOCKUP_MARK_TRANSFORM, LOCKUP_WIDTH, MARK_BOX, MARK_SHAPES, WORDMARK_GLYPHS, WORDMARK_HEIGHT, LOCKUP_GAP }
  from "../../client/src/components/site/brandDrawing";
import { MOTION } from "../../client/src/components/site/brandMotion";
import { matrixOf } from "./drawing.mjs";
import { MOTION_FILE, MOTION_SOURCE, frameBoxes, headerRooms, motionProblem, motionSource, pathPoints } from "./motion.mjs";

const root = path.resolve(import.meta.dirname, "../..");
type Box = { left: number; right: number; top: number; bottom: number };
const boxOf = (points: number[][]): Box => ({ left: Math.min(...points.map(p => p[0])), right: Math.max(...points.map(p => p[0])),
  top: Math.min(...points.map(p => p[1])), bottom: Math.max(...points.map(p => p[1])) });
const motion = MOTION!;
const frames = motion.frames;
const at = (track: string, frame: number) => track.split(";")[frame];
// The name's letters in the header's units: from x = 120 + the gap, centred on the mark's box.
const wordmark = [MARK_BOX + LOCKUP_GAP, (MARK_BOX - WORDMARK_HEIGHT) / 2];
const placed = (d: string, glyph: { x: number; transform?: string }) => {
  const m = matrixOf(`translate(${wordmark[0] + glyph.x} ${wordmark[1]}) ${glyph.transform ?? ""}`);
  return boxOf(pathPoints(d).flat().map(([x, y]: number[]) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]]));
};
const stillDot = (() => { const glyph = WORDMARK_GLYPHS.find(g => g.accent)!; return placed(glyph.accent!, glyph); })();

describe("brandMotion.ts", () => {
  it("is what drawing.mjs writes for BRAND.name and BRAND.mark", () => {
    const written = fs.readFileSync(path.join(root, MOTION_FILE), "utf8");
    expect(written === motionSource({ name: BRAND.name, mark: BRAND.mark }), `${MOTION_FILE} is not what scripts/brand/motion.mjs writes `
      + `for "${BRAND.name}" with the symbol ${BRAND.mark}. It is written, not edited: run \`node scripts/brand/drawing.mjs\` (set-brand.mjs `
      + "runs it); after changing scripts/brand/motion.json or motion.mjs run it too.").toBe(true);
  });

  it("holds the animation for the name and symbol it was drawn for, and none for another", () => {
    expect(MOTION_SOURCE.drawnFor).toEqual({ name: "Fullshift", mark: "twin" });
    expect(motionProblem({ name: "Fullshift", mark: "twin" })).toBeUndefined();
    for (const other of [{ name: "Runlist", mark: "twin" }, { name: "Fullshift", mark: "worker-bee" }, { name: "Mechlist", mark: "stub" }]) {
      const source = motionSource(other);
      expect(source, JSON.stringify(other)).toContain("export const MOTION: Motion | null = null;");
      expect(source, JSON.stringify(other)).toMatch(/No animation: the animation was drawn for (the name "Fullshift"|the symbol twin)/);
    }
  });

  it("names no product and no symbol in its exports", () => {
    const written = fs.readFileSync(path.join(root, MOTION_FILE), "utf8");
    const exported = [...written.matchAll(/^export (?:const|type) (\w+)/gm)].map(match => match[1]);
    expect(exported).toEqual(["Motion", "MOTION"]);
  });
});

describe("the flight in the header", () => {
  it("measures the header's room above and below the logo from its stylesheet, at every width", () => {
    const rooms = headerRooms();
    expect(rooms.map((r: { maxWidth: number }) => r.maxWidth)).toEqual([Infinity, 1179, 960, 800, 580, 372]);
    expect(Math.min(...rooms.map((r: { room: number }) => r.room))).toBe(60);
  });

  it("keeps the bee, wings, antennae and gripper included, inside the header row in every frame at every width, its top at least 2 px below the row's top", () => {
    for (const { maxWidth, room, brandHeight } of headerRooms()) {
      const twoPixels = 2 * MARK_BOX / brandHeight;
      for (let frame = 0; frame < frames; frame += 1) {
        const { flyer } = frameBoxes(motion, frame);
        const where = `frame ${frame}, header to ${maxWidth} px`;
        expect(flyer.top, where).toBeGreaterThanOrEqual(-room + twoPixels - 1e-9);
        expect(flyer.bottom, where).toBeLessThanOrEqual(MARK_BOX + room);
        expect(flyer.left, where).toBeGreaterThanOrEqual(0);
        expect(flyer.right, where).toBeLessThanOrEqual(LOCKUP_WIDTH);
      }
    }
  });

  it("never lets the dot touch a letter before it is set down on the i", () => {
    const letters = WORDMARK_GLYPHS.map(glyph => ({ x: glyph.x, ...placed(glyph.d, glyph) }));
    const home = at(motion.dot.translate, 0);
    const left = Array.from({ length: frames }, (_, frame) => at(motion.dot.translate, frame)).findIndex(value => value !== home);
    const setDown = Array.from({ length: frames }, (_, frame) => frame).find(frame => frame > left && at(motion.dot.translate, frame) === home)!;
    expect(left).toBeGreaterThan(0);
    expect(setDown).toBeGreaterThan(left);
    for (let frame = 0; frame < setDown; frame += 1) {
      const { dot } = frameBoxes(motion, frame);
      if (dot.scale === 0) continue;
      for (const letter of letters) {
        const apart = dot.right < letter.left || dot.left > letter.right || dot.bottom < letter.top || dot.top > letter.bottom;
        expect(apart, `frame ${frame}: the dot touches the letter at ${letter.x}`).toBe(true);
      }
    }
  });

  it("starts and ends on the still logo: the mark at its lockup transform, the dot on the i", () => {
    const shift = Math.round((60 - 60 * LOCKUP_MARK_SCALE) * 1000) / 1000;
    expect(LOCKUP_MARK_TRANSFORM).toBe(`translate(${shift} ${shift}) scale(${LOCKUP_MARK_SCALE})`);
    const [px, py] = motion.flyer.pivot;
    const still = `${Math.round((shift + LOCKUP_MARK_SCALE * px) * 1000) / 1000} ${Math.round((shift + LOCKUP_MARK_SCALE * py) * 1000) / 1000}`;
    const dotHome = `${(stillDot.left + stillDot.right) / 2} ${(stillDot.top + stillDot.bottom) / 2}`;
    for (const frame of [0, frames - 1]) {
      expect(at(motion.flyer.translate, frame), `frame ${frame}`).toBe(still);
      expect(Number(at(motion.flyer.scale, frame))).toBe(LOCKUP_MARK_SCALE);
      expect(at(motion.upperWing.rotate, frame)).toMatch(/^0 /);
      expect(at(motion.lowerWing.rotate, frame)).toMatch(/^0 /);
      expect(at(motion.head.blink, frame)).toBe("1 1");
      expect(at(motion.arm.scale, frame)).toBe("0 0");
      expect(at(motion.dot.translate, frame)).toBe(dotHome);
      expect(at(motion.dot.scale, frame)).toBe("1");
      expect(motion.head.openWhen.split(";")[0]).toBe("visible");
      expect(motion.head.openWhen.split(";").at(-1)).toBe("visible");
    }
    expect(dotHome).toBe("426 28");
  });

  it("puts the dot home exactly on the still dot, and draws the bee from the still mark's own parts", () => {
    const own = boxOf(pathPoints(motion.dot.d).flat());
    const [hx, hy] = at(motion.dot.translate, 0).split(" ").map(Number);
    expect({ left: hx + own.left, right: hx + own.right, top: hy + own.top, bottom: hy + own.bottom }).toEqual(stillDot);
    expect(MARK_SHAPES[0]).toEqual({ tag: "path", transform: motion.upperWing.transform, d: motion.upperWing.d });
    expect(MARK_SHAPES[1]).toEqual({ tag: "path", d: `${motion.lowerWing.d} ${motion.body}` });
    expect(MARK_SHAPES[2]).toEqual({ tag: "path", d: motion.antennae });
    expect(MARK_SHAPES.slice(3, 5)).toEqual(motion.balls.map(ball => ({ tag: "circle", ...ball })));
    expect(MARK_SHAPES[5]).toEqual({ tag: "path", transform: motion.head.transform, d: motion.head.d });
    expect(motion.head.d).toBe(`${motion.head.outline} ${motion.head.eyes}`);
  });

  it("blinks only through the mask, between frames where the eyes are open", () => {
    const times = motion.head.blinkTimes.split(";").map(Number);
    expect(times[0]).toBe(0);
    expect(times.length).toBe(motion.head.openWhen.split(";").length);
    for (let frame = 0; frame < frames; frame += 1) {
      const closed = at(motion.head.blink, frame) !== "1 1";
      if (!closed) continue;
      const t = frame / (frames - 1);
      const switched = times.filter(time => time <= t).length - 1;
      expect(motion.head.openWhen.split(";")[switched], `frame ${frame}`).toBe("hidden");
    }
  });
});
