// Totes and stack bins. All origins at the bottom centre; +z is the front.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { toteGeometry, mesh, rbox } from '../stage/geometry.js';
import { scuffedPlastic } from '../stage/textures.js';
import { colorMaterial, wearMap } from './wear.js';

/** Common Euro-container footprints (outer, metres). */
export const TOTE_SIZES = {
  '400x300': { w: 0.40, d: 0.30, h: 0.15 },
  '600x400': { w: 0.60, d: 0.40, h: 0.22 },
  '600x400-low': { w: 0.60, d: 0.40, h: 0.12 },
  '24x16in': { w: 0.61, d: 0.41, h: 0.25 },
};
/** Plastic colours seen on real sites (no maker's colours). */
export const PLASTIC = {
  slate: 0x56636e, grey: 0x8b9196, lightGrey: 0xb4b8bb, blue: 0x2f5f9a, red: 0xa8352c,
  yellow: 0xd4a72c, green: 0x3f7a4e, black: 0x2a2c2e, white: 0xe2e2dc,
};

const plasticCache = new Map();
/** Injection-moulded plastic material. wear 0..1. */
export function plastic(hex, { wear = 0.3, seed = 1 } = {}) {
  const key = hex + ':' + wear + ':' + seed;
  if (plasticCache.has(key)) return plasticCache.get(key);
  const m = new THREE.MeshPhysicalMaterial({ color: hex, roughness: 1, roughnessMap: wear ? wearMap(seed, wear, 0.55) : scuffedPlastic().roughnessMap, clearcoat: 0.05 });
  m.name = 'plastic:' + hex.toString(16);
  plasticCache.set(key, m); return m;
}

const geoCache = new Map();
const cachedGeo = (key, f) => { if (!geoCache.has(key)) geoCache.set(key, f()); return geoCache.get(key); };

/** Five plain walls and a rim: for totes far from the camera. */
function lowTote(w, d, h) {
  const t = 0.006, parts = [new THREE.BoxGeometry(w, t, d).translate(0, t / 2, 0),
    new THREE.BoxGeometry(w, h, t).translate(0, h / 2, d / 2 - t / 2), new THREE.BoxGeometry(w, h, t).translate(0, h / 2, -d / 2 + t / 2),
    new THREE.BoxGeometry(t, h, d).translate(w / 2 - t / 2, h / 2, 0), new THREE.BoxGeometry(t, h, d).translate(-w / 2 + t / 2, h / 2, 0),
    new THREE.BoxGeometry(w + 0.014, 0.01, d + 0.014).translate(0, h - 0.005, 0)];
  return mergeGeometries(parts.map((g) => g.toNonIndexed()));
}

/**
 * Open plastic tote.
 * @param {object} o  size: key of TOTE_SIZES or {w,d,h}; color: hex or material; low: plain far version
 */
export function tote({ size = '400x300', color = PLASTIC.slate, low = false, wear = 0.3, seed = 1 } = {}) {
  const s = typeof size === 'string' ? TOTE_SIZES[size] : size;
  const key = `${low ? 'low' : 'tote'}:${s.w}:${s.d}:${s.h}`;
  const geo = cachedGeo(key, () => (low ? lowTote(s.w, s.d, s.h) : toteGeometry(s.w, s.d, s.h)));
  const m = mesh(geo, color.isMaterial ? color : plastic(color, { wear, seed }));
  m.userData.size = s; return m;
}

/**
 * Stackable hopper-front bin ("shelf bin"): sloped open front, rear hang lip, label window.
 * w (x) width, d (z) depth, h height at the back.
 */
export function stackBin({ w = 0.105, d = 0.275, h = 0.125, color = PLASTIC.blue, wear = 0.25, seed = 1 } = {}) {
  const key = `bin:${w}:${d}:${h}`;
  const geo = cachedGeo(key, () => {
    const t = 0.003, hf = h * 0.55, slope = Math.min(0.07, d * 0.3);
    // side wall profile in (z, y): back at z=-d/2, front at z=+d/2
    const sh = new THREE.Shape();
    sh.moveTo(-d / 2, 0); sh.lineTo(d / 2, 0); sh.lineTo(d / 2, hf); sh.lineTo(d / 2 - slope, h); sh.lineTo(-d / 2, h); sh.closePath();
    const side = (x) => { const g = new THREE.ExtrudeGeometry(sh, { depth: t, bevelEnabled: false }); g.rotateY(-Math.PI / 2); g.translate(x + t / 2, 0, 0); return g; };
    const parts = [side(-w / 2 + t / 2), side(w / 2 - t / 2),
      new THREE.BoxGeometry(w, t, d).translate(0, t / 2, 0),
      new THREE.BoxGeometry(w, h, t).translate(0, h / 2, -d / 2 + t / 2),
      new THREE.BoxGeometry(w, hf, t * 1.5).translate(0, hf / 2, d / 2 - t * 0.75),
      new THREE.BoxGeometry(w + 0.004, 0.008, 0.012).translate(0, h - 0.004, -d / 2 - 0.004), // rear hang lip
      new THREE.BoxGeometry(w + 0.002, 0.006, 0.01).translate(0, hf - 0.003, d / 2 - 0.004), // front lip
    ];
    return mergeGeometries(parts.map((g) => (g.index ? g.toNonIndexed() : g)).map((g) => { for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k); return g; }));
  });
  const g = new THREE.Group();
  g.add(mesh(geo, plastic(color, { wear, seed })));
  // label window on the front lip: clear holder over a blank card
  const card = mesh(new THREE.PlaneGeometry(w * 0.6, 0.022), colorMaterial(0xeeece4, { roughness: 0.7 }), { cast: false });
  card.position.set(0, h * 0.55 * 0.62, d / 2 + 0.0012); g.add(card);
  g.userData.size = { w, d, h, front: h * 0.55 };
  return g;
}

/** A tray of small parts in a stack bin, as one simple mesh (rough heap). */
export function binContents({ w = 0.105, d = 0.275, h = 0.125, color = 0x9aa0a4, fill = 0.5 } = {}) {
  const heap = mesh(rbox(w - 0.012, h * fill * 0.55, d * 0.7, 0.01, 2), colorMaterial(color, { roughness: 0.5, metalness: 0.5 }));
  heap.position.set(0, h * fill * 0.28 + 0.004, d * 0.1); return heap;
}
