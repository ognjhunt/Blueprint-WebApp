// Corrugated cartons in four states: flat-packed, open (flaps out), closed, closed and taped.
// Origin at the bottom centre. No printing beyond blank shipping labels.
import * as THREE from 'three';
import { materials } from '../stage/materials.js';
import { rbox, mesh, place, carton as openCartonGeo } from '../stage/geometry.js';
import { rng } from '../stage/rng.js';
import { worn } from './wear.js';

const M = () => { const m = materials(); return { board: m.board, boardInside: m.boardInside, tape: m.tape, label: m.label }; };

/** Open carton, four flaps folded out. flapAngle ~2 rad = flaps hanging outward. */
export function openCarton({ w = 0.36, d = 0.28, h = 0.2, flapAngle = 2.05, seed = 0 } = {}) {
  return openCartonGeo(M(), w, d, h, { flapAngle, seed });
}

const tones = new Map();
/** Board shade: 0 kraft, 1 darker kraft, 2 older/greyer kraft, 3 white-top board. */
export function boardTone(i = 0) {
  i = ((i % 4) + 4) % 4; if (i === 0) return materials().board;
  if (!tones.has(i)) { const m = materials().board.clone(); m.color.setHex([0, 0xd8cfc4, 0xc9c4bd, 0xffffff][i]); if (i === 3) { m.map = null; m.color.setHex(0xe6e3da); } tones.set(i, m); }
  return tones.get(i);
}

/** Closed carton; taped adds a tape strip over the top seam and down the short sides; label adds a shipping label. */
export function closedCarton({ w = 0.4, d = 0.3, h = 0.25, taped = true, label = false, tone = 0, wear = 0, seed = 1 } = {}) {
  const m = M(), g = new THREE.Group(), r = rng(seed);
  const board = wear ? worn(boardTone(tone), wear, seed % 3) : boardTone(tone);
  g.add(place(mesh(rbox(w, h, d, 0.004, 1), board), 0, h / 2, 0));
  // top seam (the long flaps meet down the middle)
  g.add(place(mesh(new THREE.BoxGeometry(0.0015, 0.0006, d - 0.01), m.boardInside, { cast: false }), 0, h + 0.0002, 0));
  if (taped) {
    g.add(place(mesh(new THREE.BoxGeometry(0.048, 0.0008, d + 0.002), m.tape, { cast: false }), r.range(-0.003, 0.003), h + 0.0004, 0));
    for (const s of [-1, 1]) g.add(place(mesh(new THREE.BoxGeometry(0.048, 0.06 + r() * 0.02, 0.0008), m.tape, { cast: false }), 0, h - 0.035, s * (d / 2 + 0.0004)));
  }
  if (label) {
    const lb = mesh(new THREE.PlaneGeometry(0.1, 0.15), m.label, { cast: false });
    place(lb, w * r.range(0.05, 0.25), h * 0.5, d / 2 + 0.0012, 0, 0, Math.PI / 2); g.add(lb);
  }
  g.userData.size = { w, d, h }; return g;
}

/**
 * A stack of flat-packed (knocked-down) cartons lying flat: each blank is a folded tube, so two
 * panels wide, with a crease line. count blanks, slightly offset. Origin at the bottom centre.
 */
export function flatPack({ w = 0.66, d = 0.48, count = 12, seed = 1, standing = false } = {}) {
  const m = M(), g = new THREE.Group(), r = rng(seed), t = 0.009; // two board walls
  for (let i = 0; i < count; i++) {
    const s = new THREE.Group();
    s.add(mesh(rbox(w, t, d, 0.002, 1), m.board));
    // fold crease and glue flap edge
    s.add(place(mesh(new THREE.BoxGeometry(0.002, 0.0006, d - 0.004), m.boardInside, { cast: false }), w * 0.02, t / 2 + 0.0002, 0));
    place(s, r.range(-0.006, 0.006), t / 2 + i * t, r.range(-0.006, 0.006), 0, r.range(-0.012, 0.012), 0);
    g.add(s);
  }
  if (standing) g.rotation.z = Math.PI / 2;
  g.userData.size = { w, d, h: count * t }; return g;
}

/** Loose cardboard scrap (an offcut or torn flap), slightly bent. */
export function cardboardScrap({ seed = 1, size = 0.12 } = {}) {
  const r = rng(seed), m = M(), w = size * r.range(0.6, 1.4), d = size * r.range(0.3, 0.8);
  const geo = new THREE.BoxGeometry(w, 0.004, d, 6, 1, 2), p = geo.attributes.position;
  const bend = r.range(-0.25, 0.25), twist = r.range(-0.15, 0.15);
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i); p.setY(i, p.getY(i) + bend * x * x * 2 + twist * x * z * 4); }
  geo.computeVertexNormals();
  const s = mesh(geo, r() < 0.5 ? m.board : m.boardInside); s.position.y = 0.003; return s;
}
