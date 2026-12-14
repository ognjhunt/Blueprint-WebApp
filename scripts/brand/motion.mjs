/**
 * The header's animation, "Twin puts the dot on the i": the owner's file (`motion.json` beside this file) mapped into the
 * header's units, written by `drawing.mjs` as `client/src/components/site/brandMotion.ts` beside the logo's drawing.
 *
 * The header's units are the logo's own: the mark's 120 box at 0,0 (one unit is `--brand-h` / 120), the name from
 * x = 120 + the lockup's gap, centred on the box (its top at (120 - 77) / 2). The owner's file draws the same bee and the
 * same name in a 640 by 300 picture, with a full bee-height of sky above the letters; the header has a band of only about
 * half that above and below the logo (the row's min-height against `--brand-h`, in `bare-public.css`). So the flight is
 * adapted, keeping the owner's timing, horizontal path, wing beats, blink and gripper:
 *   - every position is moved by the file's offset to the header (the file's wordmark at `wordmarkOrigin`);
 *   - the file's resting bee sits a little off the still mark; that difference is added in full at rest and fades out
 *     over the first SETTLE units the bee travels, so it takes off from and lands on the still mark;
 *   - above the line where the dot's bottom is level with the letters' tops (the clear line) the path is lowered:
 *     y' = line - (line - y) * LIFT. Lowering about the dot's home line instead (which is below the letters' tops)
 *     brought the dot down onto the h as it came in to the i; about the clear line, the dot is above the letters exactly
 *     when it is in the owner's file;
 *   - the bee is drawn no larger than keeps its top TOP_CLEARANCE_PX pixels inside the header row's top edge at every
 *     breakpoint (a pixel is 120 / --brand-h units there), so it shrinks as it climbs and grows as it comes down.
 * Frame 0 and the last frame are the still logo exactly (the file's rests have wings a hundredth of a degree off).
 *
 * Only for the name and the symbol the animation was drawn for (`drawnFor` in motion.json): the flight ends on that
 * name's i. For any other, the file says why and exports no animation, and the header shows the still logo.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { GLYPHS, MARK_BOX, SYMBOLS, inkExtent, matrixOf, parseSymbol, root, symbolValues, wordmarkGlyphs } from "./drawing.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
export const MOTION_FILE = "client/src/components/site/brandMotion.ts";
export const HEADER_CSS = "client/src/components/bare/bare-public.css";
export const MOTION_SOURCE = JSON.parse(fs.readFileSync(path.join(here, "motion.json"), "utf8"));

/** How much of the file's height above the clear line the header keeps. */
export const LIFT = 0.12;
/** How far inside the header row's top edge the bee's top stays, in pixels, at every breakpoint. */
export const TOP_CLEARANCE_PX = 2;
/** Over how many units of travel from rest the correction to the still mark fades out. */
export const SETTLE = 30;

const round = (value, places = 3) => { const f = 10 ** places; const r = Math.round(value * f) / f; return Object.is(r, -0) ? 0 : r; };
const numbers = (text) => String(text).trim().split(/[\s,]+/).map(Number);

/**
 * The public header's rows, widest first: for each width band, the row's min-height and `--brand-h` in px, and the
 * room above and below the mark's box in units ((row - box) / 2, as the logo is centred in the row).
 */
export function headerRooms(css = fs.readFileSync(path.join(root, HEADER_CSS), "utf8")) {
  css = css.replace(/\/\*[\s\S]*?\*\//g, "");
  const blocks = [];
  let base = "";
  let at = 0;
  for (const media of css.matchAll(/@media\s*\(max-width:\s*(\d+)px\)\s*\{/g)) {
    if (media.index < at) continue;
    let depth = 1;
    let i = media.index + media[0].length;
    for (; depth > 0 && i < css.length; i += 1) depth += css[i] === "{" ? 1 : css[i] === "}" ? -1 : 0;
    base += css.slice(at, media.index);
    blocks.push({ maxWidth: Number(media[1]), body: css.slice(media.index + media[0].length, i - 1) });
    at = i;
  }
  blocks.push({ maxWidth: Infinity, body: base + css.slice(at) });
  const read = (body, selector, property) => {
    for (const rule of body.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
      if (!rule[1].split(",").some((part) => part.trim() === selector)) continue;
      const value = rule[2].match(new RegExp(`(?:^|;)\\s*${property}\\s*:\\s*(\\d+(?:\\.\\d+)?)px`));
      if (value) return Number(value[1]);
    }
    return undefined;
  };
  const merged = new Map();
  for (const { maxWidth, body } of blocks) merged.set(maxWidth, (merged.get(maxWidth) ?? "") + body);
  let row;
  let box;
  return [...merged].map(([maxWidth, body]) => ({ maxWidth, body })).sort((a, b) => b.maxWidth - a.maxWidth).map(({ maxWidth, body }) => {
    row = read(body, ".bare-site-row", "min-height") ?? row;
    box = read(body, ".bare-site-head .ms-brand", "--brand-h") ?? box;
    if (row === undefined || box === undefined) throw new Error(`${HEADER_CSS}: no row min-height or --brand-h for the widest header.`);
    return { maxWidth, rowHeight: row, brandHeight: box, room: ((row - box) / 2) * (MARK_BOX / box) };
  });
}

/** Every point of a path, control points included, by subpath, in absolute coordinates. No arcs. */
export function pathPoints(d) {
  const subpaths = [];
  let points = [];
  let x = 0;
  let y = 0;
  let startX = 0;
  let startY = 0;
  for (const [, command, list] of d.matchAll(/([A-Za-z])([^A-Za-z]*)/g)) {
    const v = list.trim() ? numbers(list) : [];
    const relative = command === command.toLowerCase();
    const upper = command.toUpperCase();
    const at = (px, py) => (relative ? [x + px, y + py] : [px, py]);
    if (upper === "M") {
      if (points.length) subpaths.push(points);
      points = [];
      for (let i = 0; i < v.length; i += 2) { [x, y] = at(v[i], v[i + 1]); points.push([x, y]); if (i === 0) [startX, startY] = [x, y]; }
    } else if (upper === "L" || upper === "T") for (let i = 0; i < v.length; i += 2) { [x, y] = at(v[i], v[i + 1]); points.push([x, y]); }
    else if (upper === "H") for (const value of v) { x = relative ? x + value : value; points.push([x, y]); }
    else if (upper === "V") for (const value of v) { y = relative ? y + value : value; points.push([x, y]); }
    else if (upper === "C" || upper === "S" || upper === "Q") {
      const step = upper === "C" ? 6 : 4;
      for (let i = 0; i < v.length; i += step) {
        const pairs = [];
        for (let j = 0; j < step; j += 2) pairs.push(at(v[i + j], v[i + j + 1]));
        points.push(...pairs);
        [x, y] = pairs.at(-1);
      }
    } else if (upper === "Z") [x, y] = [startX, startY];
    else throw new Error(`Unexpected path command ${command} in the animation's parts.`);
  }
  if (points.length) subpaths.push(points);
  return subpaths;
}

/** The subpaths of a path's d, as written. */
const subpathsOf = (d) => d.trim().split(/(?=[Mm])/).map((part) => part.trim()).filter(Boolean);
const apply = (m, [x, y]) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
const times = (a, b) => [a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1], a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3],
  a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5]];
const circlePoints = ({ cx, cy, r }) => [[cx - r, cy], [cx + r, cy], [cx, cy - r], [cx, cy + r]];
const box = (points) => ({ left: Math.min(...points.map((p) => p[0])), right: Math.max(...points.map((p) => p[0])),
  top: Math.min(...points.map((p) => p[1])), bottom: Math.max(...points.map((p) => p[1])) });

/** Why there is no animation for this name and symbol, or undefined if there is. */
export function motionProblem({ name, mark }) {
  const { drawnFor } = MOTION_SOURCE;
  if (name !== drawnFor.name) return `the animation was drawn for the name "${drawnFor.name}", whose i its flight ends on, not "${name}"`;
  if (mark !== drawnFor.mark) return `the animation was drawn for the symbol ${drawnFor.mark}, not ${mark}`;
  const shapes = parseSymbol(SYMBOLS[mark].markup);
  const tags = shapes.map((shape) => shape.tag).join(" ");
  if (tags !== "path path path circle circle path" || !shapes[0].transform || !shapes[5].transform || subpathsOf(shapes[1].d).length < 2
    || subpathsOf(shapes[5].d).length < 2) return `the symbol ${mark} is no longer drawn in the parts the animation moves`;
  const accents = wordmarkGlyphs(name).filter((glyph) => glyph.accent);
  if (accents.length !== 1) return `the name has ${accents.length} dots in the accent, not the one the dot is carried onto`;
  return undefined;
}

/** The animation in the header's units for the drawn name and symbol: the object brandMotion.ts holds, and its checks. */
export function planMotion({ name, mark }) {
  const problem = motionProblem({ name, mark });
  if (problem) throw new Error(problem);
  const { tracks, file, frames, durationSeconds } = MOTION_SOURCE;
  const values = (track) => tracks[track].values.map(numbers);
  const { lockupScale, lockupGap } = symbolValues(mark);
  const last = frames - 1;

  // The file's picture in the header's units, by the wordmark: its top-left there and here.
  const wordmark = [MARK_BOX + lockupGap, (MARK_BOX - GLYPHS.letterHeight) / 2];
  const offset = [file.wordmarkOrigin[0] - wordmark[0], file.wordmarkOrigin[1] - wordmark[1]];
  // The still dot, the one accent part of the name: its centre in the header, and its size against the file's dot.
  const dotGlyph = wordmarkGlyphs(name).find((glyph) => glyph.accent);
  const stillDot = box(pathPoints(dotGlyph.accent).flat());
  const fileDot = box(pathPoints(file.dotPath).flat());
  if (round(stillDot.right - stillDot.left) !== round(fileDot.right - fileDot.left) || round(stillDot.bottom - stillDot.top) !== round(fileDot.bottom - fileDot.top)
    || fileDot.left + fileDot.right !== 0 || fileDot.top + fileDot.bottom !== 0) throw new Error("The file's dot is not the size of the name's dot, centred.");
  const home = [wordmark[0] + dotGlyph.x + (stillDot.left + stillDot.right) / 2, wordmark[1] + (stillDot.top + stillDot.bottom) / 2];
  // Where the dot's centre is when its bottom is level with the tops of the letters: above it, the dot clears them.
  const lettersTop = wordmark[1] + Math.min(...wordmarkGlyphs(name).map((glyph) => inkExtent({ ...glyph, accent: undefined }).top));
  const clearLine = lettersTop - (fileDot.bottom - fileDot.top) / 2;
  const dotT = values("dotTranslate");
  const fileHome = [dotT[0][0] - offset[0], dotT[0][1] - offset[1]];
  if (round(fileHome[0]) !== round(home[0]) || round(fileHome[1]) !== round(home[1])) throw new Error("The file's dot does not start on the name's dot.");

  // The bee at rest: the file's, and the still mark's (its lockup transform, as translate(T) scale(k) about the pivot).
  const pivot = file.beePivot;
  const beeT = values("beeTranslate");
  const beeS = values("beeScale").map(([s]) => s);
  if (beeS[0] !== lockupScale || beeS[last] !== lockupScale) throw new Error("The file's bee does not rest at the lockup's scale.");
  const shift = MARK_BOX / 2 - (MARK_BOX / 2) * lockupScale;
  const still = [round(shift + lockupScale * pivot[0], 6), round(shift + lockupScale * pivot[1], 6)];
  const rest = beeT[0];
  const correction = [still[0] - (rest[0] - offset[0]), still[1] - (rest[1] - offset[1])];
  const place = ([x, y]) => {
    const w = Math.max(0, 1 - Math.hypot(x - rest[0], y - rest[1]) / SETTLE);
    let hx = x - offset[0] + correction[0] * w;
    let hy = y - offset[1] + correction[1] * w;
    if (hy < clearLine) hy = clearLine - (clearLine - hy) * LIFT;
    return [hx, hy];
  };

  // The symbol's parts, as the still mark draws them, split where the animation moves them separately.
  const shapes = parseSymbol(SYMBOLS[mark].markup);
  const [lowerWing, ...bodyParts] = subpathsOf(shapes[1].d);
  const [outline, ...eyes] = subpathsOf(shapes[5].d);
  const rotateValues = (track) => values(track).map(([angle]) => angle);
  const upperRotate = rotateValues("upperWingRotate");
  const lowerRotate = rotateValues("lowerWingRotate");
  const blink = values("eyesScale").map(([, sy]) => sy);
  const armScale = values("armScale");
  const clawLeft = rotateValues("clawLeftRotate");
  const clawRight = rotateValues("clawRightRotate");
  // The rests are the still mark exactly.
  for (const frame of [0, last]) { upperRotate[frame] = 0; lowerRotate[frame] = 0; blink[frame] = 1; armScale[frame] = [0, 0]; }

  const motion = {
    seconds: durationSeconds,
    frames,
    dot: { d: file.dotPath, translate: [], scale: values("dotScale").map(([s]) => round(s)).join(";") },
    flyer: { pivot, translate: [], scale: [] },
    upperWing: { transform: shapes[0].transform, d: shapes[0].d, rotate: upperRotate.map((a) => `${round(a)} ${file.upperWingAbout.join(" ")}`).join(";") },
    lowerWing: { d: lowerWing, rotate: lowerRotate.map((a) => `${round(a)} ${file.lowerWingAbout.join(" ")}`).join(";") },
    body: bodyParts.join(" "),
    antennae: shapes[2].d,
    balls: [shapes[3], shapes[4]].map(({ cx, cy, r }) => ({ cx, cy, r })),
    head: { transform: shapes[5].transform, d: shapes[5].d, outline, eyes: eyes.join(" "), blinkAbout: file.eyesBlinkAbout[1],
      blink: blink.map((sy) => `1 ${round(sy)}`).join(";"), mask: numbers(file.eyesMask.join(" ")), ...blinkSwitches(blink) },
    arm: { origin: file.armOrigin, stem: file.armStem, joint: Number(file.armJoint), claw: file.claw,
      scale: armScale.map(([sx, sy]) => `${round(sx)} ${round(sy)}`).join(";"),
      clawLeft: clawLeft.map((a) => `${round(a)} 0 0`).join(";"), clawRight: clawRight.map((a) => `${round(a)} 0 0`).join(";") },
  };

  const rooms = headerRooms();
  const room = Math.min(...rooms.map((entry) => entry.room));
  // The height the bee's top may reach above the box: the least, over the breakpoints, of the room less the clearance.
  const headroom = Math.min(...rooms.map((entry) => entry.room - (TOP_CLEARANCE_PX * MARK_BOX) / entry.brandHeight));
  const positions = [];
  for (let frame = 0; frame < frames; frame += 1) {
    const [x, y] = frame === 0 || frame === last ? still : place(beeT[frame]);
    const reach = pivot[1] - flyerExtent(motion, frame).top;
    // From the y the file holds (rounded), so the rounding cannot lift the bee past the clearance.
    const cap = Math.floor(((round(y) + headroom) / reach) * 10000) / 10000;
    const s = frame === 0 || frame === last ? lockupScale : Math.min(beeS[frame], cap);
    motion.flyer.translate.push(`${round(x)} ${round(y)}`);
    motion.flyer.scale.push(String(round(s, 4)));
    const [dx, dy] = frame === 0 || frame === last ? home : place(dotT[frame]);
    motion.dot.translate.push(`${round(dx)} ${round(dy)}`);
    positions.push({ x, y, s, cap });
  }
  motion.dot.translate = motion.dot.translate.join(";");
  motion.flyer.translate = motion.flyer.translate.join(";");
  motion.flyer.scale = motion.flyer.scale.join(";");
  return { motion, home, still, offset, correction, rooms, room, headroom, wordmark, positions, clearLine };
}

/** When the eyes blink: the head drawn with its eyes cut through a mask instead of as the still path, between frames. */
function blinkSwitches(blink) {
  const last = blink.length - 1;
  const times = [0];
  const open = ["visible"];
  let closedFrom;
  blink.forEach((sy, frame) => {
    if (sy !== 1 && closedFrom === undefined) { closedFrom = Math.max(0, frame - 1); times.push(closedFrom / last); open.push("hidden"); }
    if (sy === 1 && closedFrom !== undefined) { times.push(frame / last); open.push("visible"); closedFrom = undefined; }
  });
  return { blinkTimes: times.map((t) => round(t, 5)).join(";"), openWhen: open.join(";"),
    closedWhen: open.map((state) => (state === "visible" ? "hidden" : "visible")).join(";") };
}

const frameOf = (list, frame) => numbers(list.split(";")[frame]);

/** How far the bee reaches in its own units (the symbol's box) at a frame: wings, antennae, head and gripper. */
export function flyerExtent(motion, frame) {
  const points = [];
  const add = (m, list) => { for (const p of list) points.push(apply(m, p)); };
  const at = (transform) => matrixOf(transform);
  const [ua, ...uAbout] = frameOf(motion.upperWing.rotate, frame);
  add(times(at(`rotate(${ua} ${uAbout.join(" ")})`), at(motion.upperWing.transform)), pathPoints(motion.upperWing.d).flat());
  const [la, ...lAbout] = frameOf(motion.lowerWing.rotate, frame);
  add(at(`rotate(${la} ${lAbout.join(" ")})`), pathPoints(motion.lowerWing.d).flat());
  add(at(""), pathPoints(motion.body).flat());
  add(at(""), pathPoints(motion.antennae).flat());
  for (const ball of motion.balls) add(at(""), circlePoints(ball));
  add(at(motion.head.transform), pathPoints(motion.head.outline).flat());
  const [sx, sy] = frameOf(motion.arm.scale, frame);
  if (sx !== 0 || sy !== 0) {
    const arm = times(at(`translate(${motion.arm.origin.join(" ")})`), at(`scale(${sx} ${sy})`));
    add(arm, pathPoints(motion.arm.stem).flat());
    const joint = times(arm, at("translate(0 24)"));
    add(joint, circlePoints({ cx: 0, cy: 0, r: motion.arm.joint }));
    const [left] = frameOf(motion.arm.clawLeft, frame);
    const [right] = frameOf(motion.arm.clawRight, frame);
    add(times(joint, at(`rotate(${left} 0 0)`)), pathPoints(motion.arm.claw).flat());
    add(times(times(joint, at(`rotate(${right} 0 0)`)), at("scale(-1 1)")), pathPoints(motion.arm.claw).flat());
  }
  return box(points);
}

/** The bee's and the dot's boxes in the header's units at a frame, from the generated tracks. */
export function frameBoxes(motion, frame) {
  const [tx, ty] = frameOf(motion.flyer.translate, frame);
  const [s] = frameOf(motion.flyer.scale, frame);
  const local = flyerExtent(motion, frame);
  const [px, py] = motion.flyer.pivot;
  const flyer = { left: tx + s * (local.left - px), right: tx + s * (local.right - px), top: ty + s * (local.top - py), bottom: ty + s * (local.bottom - py) };
  const [dx, dy] = frameOf(motion.dot.translate, frame);
  const [ds] = frameOf(motion.dot.scale, frame);
  const own = box(pathPoints(motion.dot.d).flat());
  const dot = { left: dx + ds * own.left, right: dx + ds * own.right, top: dy + ds * own.top, bottom: dy + ds * own.bottom, scale: ds };
  return { flyer, dot };
}

/** A value as a TypeScript literal, keys bare. */
function literal(value, indent = "") {
  if (Array.isArray(value)) return value.every((item) => typeof item !== "object") ? `[${value.map((item) => literal(item)).join(", ")}]`
    : `[\n${value.map((item) => `${indent}  ${literal(item, `${indent}  `)},`).join("\n")}\n${indent}]`;
  if (value && typeof value === "object") {
    return `{\n${Object.entries(value).map(([key, item]) => `${indent}  ${key}: ${literal(item, `${indent}  `)},`).join("\n")}\n${indent}}`;
  }
  return JSON.stringify(value);
}

const MOTION_TYPE = `/** Values for animateTransform, one per frame, separated by ";"; the frames are evenly spaced over \`seconds\`. */
type Track = string;
type Point = readonly [number, number];
export type Motion = {
  readonly seconds: number;
  readonly frames: number;
  /** The dot: its path, centred on its origin, moved and scaled. */
  readonly dot: { readonly d: string; readonly translate: Track; readonly scale: Track };
  /** The bee: translate(T) scale(S) translate(-pivot), around the symbol's parts in its 120 box. */
  readonly flyer: { readonly pivot: Point; readonly translate: Track; readonly scale: Track };
  readonly upperWing: { readonly transform: string; readonly d: string; readonly rotate: Track };
  readonly lowerWing: { readonly d: string; readonly rotate: Track };
  readonly body: string;
  readonly antennae: string;
  readonly balls: readonly { readonly cx: number; readonly cy: number; readonly r: number }[];
  /**
   * The head, turned by \`transform\`: \`d\` is the still path, eyes cut out; while the eyes blink (\`openWhen\` hidden,
   * \`closedWhen\` visible, switched at \`blinkTimes\`) the outline is drawn through a mask of the eyes scaled by \`blink\`
   * about y = \`blinkAbout\`, the mask covering \`mask\` (x, y, width, height).
   */
  readonly head: { readonly transform: string; readonly d: string; readonly outline: string; readonly eyes: string; readonly blinkAbout: number;
    readonly blink: Track; readonly mask: readonly number[]; readonly blinkTimes: string; readonly openWhen: string; readonly closedWhen: string };
  /** The gripper: from \`origin\`, scaled; a stem, a joint of radius \`joint\` at y = 24, and two claws, the right one mirrored. */
  readonly arm: { readonly origin: Point; readonly stem: string; readonly joint: number; readonly claw: string; readonly scale: Track;
    readonly clawLeft: Track; readonly clawRight: Track };
};`;

/** The whole of brandMotion.ts for a name and a symbol. */
export function motionSource({ name, mark }) {
  const head = `/**
 * The header's animation. WRITTEN BY \`node scripts/brand/drawing.mjs\` (scripts/brand/motion.mjs): do not edit it by
 * hand. A test fails when this file is not what the script writes (scripts/brand/brand-motion.test.ts).
 *`;
  const problem = motionProblem({ name, mark });
  if (problem) {
    return `${head}
 * No animation: ${problem}. The header shows the still logo. The animation in scripts/brand/motion.json follows the
 * drawn name's letters and symbol; for a new name or symbol it has to be drawn again.
 */

${MOTION_TYPE}

export const MOTION: Motion | null = null;
`;
  }
  const { motion, headroom, rooms } = planMotion({ name, mark });
  return `${head}
 * "Twin puts the dot on the i" (the owner's file, 2026-12-14), played once a visit on the home page's header
 * (\`BrandMotion\`). In the logo's units: the mark's 120 box at 0,0. The flight is the owner's, lowered above the line
 * where the carried dot clears the letters (to ${LIFT} of its height above it), and the bee drawn no larger than keeps its
 * top ${TOP_CLEARANCE_PX} px inside the header row's top edge at every breakpoint (room above the box in units, by width:
 * ${rooms.map((r) => `${r.maxWidth === Infinity ? "widest" : `to ${r.maxWidth} px`} ${round(r.room, 2)}`).join(", ")}; bare-public.css;
 * so its top is never more than ${round(headroom, 2)} units above the box).
 * The first and the last frame are the still logo.
 */

${MOTION_TYPE}

export const MOTION: Motion | null = ${literal(motion)};
`;
}
