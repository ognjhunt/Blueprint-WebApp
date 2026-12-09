// Café and drinks-counter props. Real sizes in metres; origin at the base centre, +Y up, front toward +z.
// Only plain colour and roughness; no prints, no words, no marks. Lamps are meshes with an emissive bulb
// flagged userData.fixture = true so a path tracer can light the room from them.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { rbox, mesh, place } from '../stage/geometry.js';
import { rng } from '../stage/rng.js';
import { colorMaterial, wearMap } from './wear.js';
import * as T from '../stage/textures.js';

const H = Math.PI / 2;
const V2 = (x, y) => new THREE.Vector2(x, y);

// ---------------------------------------------------------------- materials
let CM = null;
/** Shared café materials (created once). */
export function cafeMaterials() {
  if (CM) return CM;
  const br = T.brushed();
  const phys = (o) => new THREE.MeshPhysicalMaterial(o), std = (o) => new THREE.MeshStandardMaterial(o);
  CM = {
    steel: phys({ color: 0xc9c9c5, metalness: 1, roughness: 0.3, roughnessMap: br.roughnessMap }),
    steelDull: phys({ color: 0xb4b5b2, metalness: 1, roughness: 0.5, roughnessMap: wearMap(31, 0.6, 0.45) }),
    chrome: phys({ color: 0xe4e4e2, metalness: 1, roughness: 0.1 }),
    black: std({ color: 0x1b1b1c, roughness: 0.5 }),
    blackGloss: phys({ color: 0x151516, roughness: 0.25, clearcoat: 0.6, clearcoatRoughness: 0.2 }),
    rubber: std({ color: 0x1e1e1f, roughness: 0.9 }),
    paper: std({ color: 0xf2efe7, roughness: 0.82 }),
    paperInside: std({ color: 0xefeadf, roughness: 0.55 }),   // poly-coated inside
    kraft: std({ color: 0xa9845a, roughness: 0.9, roughnessMap: wearMap(32, 0.3, 0.9) }),
    lidWhite: phys({ color: 0xf3f2ee, roughness: 0.35, clearcoat: 0.3 }),
    lidClear: phys({ color: 0xffffff, roughness: 0.08, transmission: 1, thickness: 0.0008, ior: 1.5 }),
    glass: phys({ color: 0xffffff, roughness: 0.03, metalness: 0, transmission: 1, thickness: 0.004, ior: 1.5, specularIntensity: 1 }),
    glassThick: phys({ color: 0xf4fbf8, roughness: 0.03, transmission: 1, thickness: 0.006, ior: 1.52 }),
    ceramic: phys({ color: 0xf0ece4, roughness: 0.25, clearcoat: 0.8, clearcoatRoughness: 0.1 }),
    ceramicSage: phys({ color: 0x9fae98, roughness: 0.3, clearcoat: 0.7, clearcoatRoughness: 0.15 }),
    ceramicTerracotta: phys({ color: 0xb46a48, roughness: 0.45, clearcoat: 0.3 }),
    coffee: phys({ color: 0x2a160b, roughness: 0.06, clearcoat: 1, clearcoatRoughness: 0.03 }),
    coffeeStain: std({ color: 0x5a3a22, roughness: 0.6 }),
    waterFilm: phys({ color: 0x3a2a1e, roughness: 0.05, clearcoat: 1, transparent: false }),
    beans: std({ color: 0x3a2214, roughness: 0.55 }),
    tea: std({ color: 0x4d5a2e, roughness: 0.9 }),
    leaves: std({ color: 0x6f6a3c, roughness: 0.9 }),
    sugar: std({ color: 0xe9e4d8, roughness: 0.95 }),
    syrupA: phys({ color: 0x7a3812, roughness: 0.05, transmission: 0.6, thickness: 0.05, attenuationColor: new THREE.Color(0x5a1e04), attenuationDistance: 0.04 }),
    syrupB: phys({ color: 0xc58a2a, roughness: 0.05, transmission: 0.6, thickness: 0.05, attenuationColor: new THREE.Color(0x9a5a08), attenuationDistance: 0.05 }),
    syrupC: phys({ color: 0x8a1f24, roughness: 0.05, transmission: 0.5, thickness: 0.05, attenuationColor: new THREE.Color(0x5a0a10), attenuationDistance: 0.03 }),
    cloth: std({ color: 0x5f6f78, roughness: 0.95 }),
    clothStripe: std({ color: 0xd8d2c2, roughness: 0.95 }),
    sponge: std({ color: 0xd6b84a, roughness: 0.95 }),
    spongeGreen: std({ color: 0x3f6a3c, roughness: 0.95 }),
    pastry: std({ color: 0xc0823c, roughness: 0.7 }),
    pastryDark: std({ color: 0x8a4f22, roughness: 0.7 }),
    muffinTop: std({ color: 0x9a6634, roughness: 0.85 }),
    muffinCase: std({ color: 0xe7ddc8, roughness: 0.85 }),
    cookie: std({ color: 0xb5864c, roughness: 0.9 }),
    chocolate: std({ color: 0x3a2116, roughness: 0.6 }),
    tinGreen: phys({ color: 0x2e4a3a, metalness: 0.5, roughness: 0.4, clearcoat: 0.5 }),
    tinRed: phys({ color: 0x8c2e24, metalness: 0.5, roughness: 0.4, clearcoat: 0.5 }),
    tinCream: phys({ color: 0xd9ccb0, metalness: 0.3, roughness: 0.45, clearcoat: 0.5 }),
    tinBlack: phys({ color: 0x232323, metalness: 0.5, roughness: 0.45, clearcoat: 0.4 }),
    brass: phys({ color: 0xc9a46a, metalness: 1, roughness: 0.35 }),
    copper: phys({ color: 0xc27a52, metalness: 1, roughness: 0.4 }),
    bulb: std({ color: 0xfff0d8, emissive: 0xffd9a0, emissiveIntensity: 6, roughness: 0.4 }),
    shadeOut: phys({ color: 0x23302b, metalness: 0.3, roughness: 0.45, clearcoat: 0.3 }),
    shadeIn: std({ color: 0xf2ece0, roughness: 0.6 }),
    cord: std({ color: 0x141414, roughness: 0.7 }),
    leaf: std({ color: 0x3f6b35, roughness: 0.6, side: THREE.DoubleSide }),
    leafLight: std({ color: 0x5c8a44, roughness: 0.6, side: THREE.DoubleSide }),
    soil: std({ color: 0x2e2218, roughness: 1 }),
    coin: phys({ color: 0xb08a4a, metalness: 1, roughness: 0.4 }),
    coinSilver: phys({ color: 0xbfbfba, metalness: 1, roughness: 0.35 }),
    straw: std({ color: 0xece6d6, roughness: 0.7 }),
    strawKraft: std({ color: 0xb28c60, roughness: 0.8 }),
    screen: phys({ color: 0x0b0c0d, roughness: 0.08, clearcoat: 1 }),
    gasket: std({ color: 0x2a2a2a, roughness: 0.8 }),
    milk: phys({ color: 0xf6f3ec, roughness: 0.2, clearcoat: 0.4 }),
  };
  return CM;
}

// ---------------------------------------------------------------- paper cups
/** 12 oz double-wall paper cup. Dimensions shared with the scene (metres). */
export const CUP = {
  h: 0.112, rBottom: 0.0285, rTop: 0.0448, wall: 0.0006, floor: 0.0086,
  shellFrom: 0.028, shell: 0.0016,     // outer wrap (double wall) from y = shellFrom to the rim, 1.6 mm off
  pitch: 0.028,                        // nesting step in a stack (the wrap stops the cups sinking further)
};
const cupR = (y) => CUP.rBottom + (CUP.rTop - CUP.rBottom) * (y / (CUP.h - 0.0025));
/** Inner radius of the cup at height y above its base (for the drink surface). */
export const cupInnerRadius = (y) => cupR(y) - CUP.wall;
/** Outer radius of the outer wrap at height y. */
export const cupOuterRadius = (y) => cupR(y) + (y >= CUP.shellFrom ? CUP.shell : 0);

const geoCache = new Map();
const memoGeo = (key, f) => { if (!geoCache.has(key)) geoCache.set(key, f()); return geoCache.get(key); };

function cupGeometries() {
  return memoGeo('cup', () => {
    const { h, wall, floor } = CUP, top = h - 0.0025, seg = 40;
    // body: outer wall up, rolled rim bead, inner wall down, floor; closed profile so the wall has thickness
    const pts = [V2(0, floor - 0.0007), V2(cupR(0) - 0.0012, floor - 0.0007), V2(cupR(0) - 0.0012, 0.0006), V2(cupR(0) - 0.0006, 0), V2(cupR(0), 0)];
    for (let i = 1; i <= 8; i++) { const y = top * i / 8; pts.push(V2(cupR(y), y)); }
    const bc = V2(cupR(top) + 0.0006, top + 0.0011), br = 0.0014; // rim bead (rolled lip)
    for (let i = 0; i <= 8; i++) { const a = -H + (i / 8) * Math.PI * 1.5; pts.push(V2(bc.x + Math.cos(a) * br, bc.y + Math.sin(a) * br)); }
    for (let i = 8; i >= 0; i--) { const y = floor + (top - floor) * i / 8; pts.push(V2(cupR(y) - wall, y)); }
    pts.push(V2(0, floor));
    const body = new THREE.LatheGeometry(pts, seg);
    // outer wrap: separate sleeve-like shell with its own thickness, rolled under at the bottom edge
    const s0 = CUP.shellFrom, s1 = top - 0.003, sh = CUP.shell;
    const wp = [V2(cupR(s0) + 0.0003, s0), V2(cupR(s0) + sh - 0.0002, s0 - 0.0002), V2(cupR(s0) + sh, s0 + 0.0008)];
    for (let i = 1; i <= 6; i++) { const y = s0 + (s1 - s0) * i / 6; wp.push(V2(cupR(y) + sh, y)); }
    wp.push(V2(cupR(s1) + sh - 0.0004, s1 + 0.0004), V2(cupR(s1) + 0.0002, s1 + 0.0002));
    for (let i = 5; i >= 1; i--) { const y = s0 + (s1 - s0) * i / 6; wp.push(V2(cupR(y) + 0.0003, y)); }
    wp.push(V2(cupR(s0) + 0.0003, s0));
    const shell = new THREE.LatheGeometry(wp, seg);
    return { body, shell };
  });
}

/**
 * A 12 oz double-wall paper cup. color: outer wrap colour (hex), inside is coated white paper.
 * Returns a Group (origin at base centre).
 */
export function paperCup({ wrap = 'kraft', seed = 0 } = {}) {
  const m = cafeMaterials(), g = new THREE.Group(), { body, shell } = cupGeometries();
  const bm = mesh(body, m.paper); bm.name = 'cupBody'; g.add(bm);
  const wm = wrap === 'kraft' ? m.kraft : wrap === 'white' ? m.paper : colorMaterial(wrap, { roughness: 0.85 });
  const sm = mesh(shell, wm); sm.name = 'cupWrap'; g.add(sm);
  g.rotation.y = seed * 1.3;
  return g;
}

/** Disc that stands for the drink surface inside a cup: unit radius, scale x/z to cupInnerRadius(y). */
export function drinkSurface() {
  const m = cafeMaterials();
  const g = memoGeo('drink', () => { const c = new THREE.CylinderGeometry(1, 1, 0.002, 40, 1); c.translate(0, -0.001, 0); return c; });
  return mesh(g, m.coffee, { cast: false });
}

/**
 * Drink stream: a thin tapered tube of unit length hanging down from its origin (top). Scale y to the
 * length, x/z to the thickness. Only moved by transform.
 */
export function drinkStream() {
  const m = cafeMaterials();
  const g = memoGeo('stream', () => {
    const pts = [];
    for (let i = 0; i <= 12; i++) { const s = i / 12; pts.push(V2(0.0034 * (1 - 0.42 * Math.sqrt(s)), -s)); }
    pts.push(V2(0, -1)); pts.unshift(V2(0, 0));
    return new THREE.LatheGeometry(pts.reverse(), 16);
  });
  const s = mesh(g, m.coffee, { cast: false }); s.name = 'stream'; return s;
}

/** Sip lid for the 12 oz cup (white or clear). */
export function cupLid({ clear = false } = {}) {
  const m = cafeMaterials();
  const geo = memoGeo('lid', () => {
    const r = CUP.rTop + 0.0028, pts = [V2(0, 0.004), V2(r - 0.01, 0.004), V2(r - 0.008, 0.012), V2(r - 0.003, 0.013), V2(r, 0.010), V2(r + 0.0005, 0.002), V2(r - 0.0015, -0.004), V2(r - 0.0025, -0.004), V2(r - 0.002, 0.0015), V2(r - 0.004, 0.009), V2(r - 0.008, 0.009), V2(r - 0.0105, 0.0035), V2(0, 0.0035)];
    return new THREE.LatheGeometry(pts, 36);
  });
  return mesh(geo, clear ? m.lidClear : m.lidWhite);
}

/** A nested stack of lids (n lids, 4 mm apart), origin at the base. */
export function lidStack({ n = 20, clear = false, lean = 0 } = {}) {
  const m = cafeMaterials(), g = new THREE.Group();
  const geo = memoGeo('lidstack:' + n, () => {
    const r = CUP.rTop + 0.0028, hh = n * 0.004;
    const pts = [V2(0, 0), V2(r - 0.002, 0), V2(r + 0.0005, 0.004)];
    for (let i = 0; i < n; i++) { const y = 0.004 + i * 0.004; pts.push(V2(r + 0.0005, y + 0.0015), V2(r - 0.0002, y + 0.004)); }
    pts.push(V2(r - 0.003, hh + 0.012), V2(r - 0.009, hh + 0.012), V2(r - 0.011, hh + 0.004), V2(0, hh + 0.004));
    return new THREE.LatheGeometry(pts, 36);
  });
  g.add(mesh(geo, clear ? m.lidClear : m.lidWhite)); g.rotation.z = lean; return g;
}

/**
 * Lid and straw organiser: a stainless frame with three slanted bays holding lid stacks, a cup of straws
 * and a tray of stirrers. About 0.32 wide, 0.26 tall. Origin at base centre.
 */
export function lidRack({ seed = 3 } = {}) {
  const m = cafeMaterials(), g = new THREE.Group(), r = rng(seed);
  const w = 0.33, d = 0.16, h = 0.24, t = 0.0015;
  // base tray and back panel, side panels (sheet steel with thickness)
  g.add(place(mesh(rbox(w, 0.004, d, 0.0015, 1), m.steel), 0, 0.002, 0));
  g.add(place(mesh(rbox(w, h, t * 2, 0.001, 1), m.steel), 0, h / 2, -d / 2 + t));
  for (const s of [-1, 1]) g.add(place(mesh(rbox(t * 2, h * 0.75, d, 0.001, 1), m.steel), s * (w / 2 - t), h * 0.375, 0));
  for (const x of [-0.055, 0.055]) g.add(place(mesh(rbox(t * 2, h * 0.6, d * 0.9, 0.001, 1), m.steel), x, h * 0.3, 0));
  // front lip
  g.add(place(mesh(rbox(w, 0.035, t * 2, 0.001, 1), m.steel), 0, 0.0175, d / 2 - t));
  // three bays: lid stacks lying tilted back against the back panel, standing on edge
  const bays = [-0.11, 0, 0.11];
  bays.forEach((x, i) => {
    if (i === 2) { // straws standing in a steel cup
      const c = new THREE.Group(); place(c, x, 0.004, -0.01);
      c.add(mesh(new THREE.CylinderGeometry(0.035, 0.032, 0.13, 28, 1, true), m.steelDull));
      c.children[0].position.y = 0.065; c.children[0].material = m.steelDull;
      c.add(place(mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.003, 28), m.steelDull), 0, 0.0015, 0));
      const sg = [];
      for (let k = 0; k < 26; k++) {
        const a = r() * Math.PI * 2, rr = Math.sqrt(r()) * 0.026, L = 0.2 + r() * 0.012;
        const s = new THREE.CylinderGeometry(0.0032, 0.0032, L, 8, 1, true); s.translate(0, L / 2, 0);
        s.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(r.range(-0.12, 0.12), 0, r.range(-0.12, 0.12))));
        s.translate(Math.cos(a) * rr, 0.003, Math.sin(a) * rr); sg.push(s);
      }
      c.add(mesh(mergeGeometries(sg), m.strawKraft)); g.add(c); return;
    }
    const st = lidStack({ n: 14 + Math.floor(r() * 10), clear: i === 1 });
    st.rotation.set(-1.25, 0, 0); st.position.set(x, 0.05, -0.03); g.add(st);
  });
  return g;
}

/**
 * In-counter self-levelling cup dispenser: the round collar sits on the worktop; a spring under the stack
 * keeps the top cup at the same height. Returns { group (collar, static), stack (Group of nested cups,
 * origin at the collar; set stack.position.y to raise it), topRimY (rim height of the top cup above the
 * collar) }. The stack holds `visible` cups above and just below the collar.
 */
export function cupDispenser({ cups = 6, wrap = 'kraft' } = {}) {
  const m = cafeMaterials(), g = new THREE.Group();
  const rIn = CUP.rTop + CUP.shell + 0.006, rOut = rIn + 0.018;
  const collar = new THREE.LatheGeometry([V2(rIn, -0.06), V2(rIn, 0.004), V2(rIn + 0.002, 0.006), V2(rOut - 0.003, 0.006), V2(rOut, 0.002), V2(rOut, 0)], 48);
  g.add(mesh(collar, m.steel));
  // rubber wiper fingers at the throat
  const wipers = [];
  for (let i = 0; i < 16; i++) { const a = i / 16 * Math.PI * 2, b = rbox(0.009, 0.003, 0.004, 0.001, 1); b.rotateY(-a); b.translate(Math.cos(a) * (rIn - 0.003), 0.004, Math.sin(a) * (rIn - 0.003)); wipers.push(b.index ? b.toNonIndexed() : b); }
  g.add(mesh(mergeGeometries(wipers), m.gasket));
  const stack = new THREE.Group(); stack.userData.dynamic = true;
  const topRimY = 0.075; // rim of the top cup above the collar
  for (let i = 0; i < cups; i++) {
    const c = paperCup({ wrap, seed: i });
    c.position.y = topRimY - CUP.h - i * CUP.pitch; stack.add(c);
  }
  return { group: g, stack, topRimY, radius: rOut };
}

// ---------------------------------------------------------------- tap tower and drip tray
/**
 * Stainless tap tower with `taps` faucets on its -z face (the staff side) and lever handles.
 * Returns { group, taps: [{ pivot (Group; rotate .rotation.x negative to pull toward -z), outlet (Vector3,
 * local), knob (Vector3 local, grasp point on the handle at rest), pivotPos (Vector3 local) }] }.
 */
export function tapTower({ xs = [-0.06, 0.06], height = 0.4, handleColors = [0x1c1c1c, 0x6b4a30] } = {}) {
  const m = cafeMaterials(), g = new THREE.Group();
  const w = Math.max(0.1, (xs[xs.length - 1] - xs[0]) + 0.1), d = 0.075;
  // flange, column, cap
  g.add(place(mesh(rbox(w + 0.03, 0.008, d + 0.03, 0.003, 2), m.steel), 0, 0.004, 0));
  g.add(place(mesh(rbox(w, height, d, 0.012, 3), m.steel), 0, height / 2 + 0.008, 0));
  g.add(place(mesh(rbox(w + 0.006, 0.012, d + 0.006, 0.005, 2), m.steelDull), 0, height + 0.014, 0));
  const taps = [];
  const fy = 0.25; // faucet axis height above counter
  xs.forEach((x, i) => {
    const f = new THREE.Group(); place(f, x, fy, -d / 2); g.add(f);
    // escutcheon and shank toward -z
    const esc = mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.008, 32), m.chrome); esc.rotation.x = H; esc.position.z = -0.004; f.add(esc);
    const sh = mesh(new THREE.CylinderGeometry(0.0115, 0.0115, 0.05, 24), m.chrome); sh.rotation.x = H; sh.position.z = -0.03; f.add(sh);
    // faucet body (lathe along z), nose with outlet pointing down
    const prof = [V2(0, 0), V2(0.0145, 0.002), V2(0.017, 0.012), V2(0.017, 0.05), V2(0.0145, 0.062), V2(0.011, 0.068), V2(0, 0.07)];
    const body = mesh(new THREE.LatheGeometry(prof, 28), m.chrome); body.rotation.x = -H; body.position.z = -0.05; f.add(body);
    const nose = mesh(new THREE.CylinderGeometry(0.0085, 0.0075, 0.03, 20), m.chrome); nose.position.set(0, -0.022, -0.105); f.add(nose);
    const out = mesh(new THREE.CylinderGeometry(0.0062, 0.0062, 0.004, 16), m.black); out.position.set(0, -0.0375, -0.105); f.add(out);
    // collar on top of the body, lever pivot
    const col = mesh(new THREE.CylinderGeometry(0.0115, 0.0125, 0.012, 24), m.chrome); col.position.set(0, 0.021, -0.082); f.add(col);
    const pivot = new THREE.Group(); pivot.position.set(0, 0.026, -0.082); f.add(pivot);
    const lever = mesh(new THREE.CylinderGeometry(0.0055, 0.0065, 0.03, 16), m.chrome); lever.position.y = 0.015; pivot.add(lever);
    const fer = mesh(new THREE.CylinderGeometry(0.011, 0.009, 0.012, 24), m.chrome); fer.position.y = 0.034; pivot.add(fer);
    // handle: tapered turned shaft with a round top
    const hp = [V2(0, 0), V2(0.010, 0), V2(0.0115, 0.01), V2(0.0125, 0.06), V2(0.0138, 0.095), V2(0.0142, 0.108), V2(0.0115, 0.116), V2(0, 0.118)];
    const hm = mesh(new THREE.LatheGeometry(hp, 24), colorMaterial(handleColors[i % handleColors.length], { roughness: 0.4, clearcoat: 0.4 }));
    hm.position.y = 0.04; pivot.add(hm);
    taps.push({ pivot, outlet: new THREE.Vector3(x, fy - 0.0395, -d / 2 - 0.105), pivotPos: new THREE.Vector3(x, fy + 0.026, -d / 2 - 0.082), knobUp: 0.04 + 0.075 });
  });
  return { group: g, taps, width: w, depth: d };
}

/** Stainless drip tray with a slotted grate (bars with thickness) and a little liquid in the well. */
export function dripTray({ w = 0.36, d = 0.17, seed = 1 } = {}) {
  const m = cafeMaterials(), g = new THREE.Group(), h = 0.022, t = 0.0012;
  g.add(place(mesh(rbox(w, 0.002, d, 0.001, 1), m.steelDull), 0, 0.001, 0));
  for (const s of [-1, 1]) {
    g.add(place(mesh(rbox(w, h, t * 2, 0.0008, 1), m.steel), 0, h / 2, s * (d / 2 - t)));
    g.add(place(mesh(rbox(t * 2, h, d, 0.0008, 1), m.steel), s * (w / 2 - t), h / 2, 0));
  }
  const film = mesh(new THREE.BoxGeometry(w - 0.01, 0.001, d - 0.01), m.waterFilm, { cast: false }); film.position.y = 0.0025; g.add(film);
  const bars = [];
  const n = Math.floor((w - 0.02) / 0.009);
  for (let i = 0; i < n; i++) { const b = new THREE.BoxGeometry(0.0035, 0.004, d - 0.012); b.translate(-w / 2 + 0.012 + i * ((w - 0.024) / (n - 1)), h + 0.001, 0); bars.push(b); }
  for (const z of [-d / 2 + 0.01, 0, d / 2 - 0.01]) { const b = new THREE.BoxGeometry(w - 0.012, 0.004, 0.004); b.translate(0, h - 0.002, z); bars.push(b); }
  g.add(mesh(mergeGeometries(bars), m.steel));
  // a few dark droplets on the grate
  const r = rng(seed);
  for (let i = 0; i < 7; i++) { const s = mesh(new THREE.SphereGeometry(0.003 + r() * 0.003, 10, 6), m.coffee, { cast: false }); s.scale.y = 0.35; s.position.set(r.range(-w / 2 + 0.03, w / 2 - 0.03), h + 0.0032, r.range(-d / 2 + 0.02, d / 2 - 0.02)); g.add(s); }
  return { group: g, top: h + 0.003 };
}

// ---------------------------------------------------------------- espresso bar
/** Two-group espresso machine (about 0.72 x 0.42 x 0.52 deep), plain steel and black, cups warming on top. */
export function espressoMachine({ seed = 2 } = {}) {
  const m = cafeMaterials(), g = new THREE.Group(), W = 0.72, Dd = 0.52, Hh = 0.42;
  // feet, body, work surface tray, top cup rail
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.add(place(mesh(new THREE.CylinderGeometry(0.018, 0.02, 0.025, 16), m.black), sx * (W / 2 - 0.05), 0.0125, sz * (Dd / 2 - 0.06)));
  g.add(place(mesh(rbox(W, Hh - 0.04, Dd - 0.12, 0.02, 3), m.steel), 0, 0.025 + (Hh - 0.04) / 2, -0.06));
  g.add(place(mesh(rbox(W - 0.01, 0.17, 0.02, 0.01, 2), m.blackGloss), 0, 0.27, Dd / 2 - 0.13));   // front panel
  g.add(place(mesh(rbox(W, 0.03, 0.16, 0.008, 2), m.steelDull), 0, 0.04, Dd / 2 - 0.08));          // drip tray
  const grate = [];
  for (let i = 0; i < 40; i++) { const b = new THREE.BoxGeometry(0.004, 0.004, 0.14); b.translate(-W / 2 + 0.03 + i * (W - 0.06) / 39, 0.057, Dd / 2 - 0.08); grate.push(b); }
  g.add(mesh(mergeGeometries(grate), m.steel));
  g.add(place(mesh(rbox(W - 0.04, 0.01, Dd - 0.16, 0.003, 1), m.steelDull), 0, Hh - 0.01, -0.06)); // cup tray on top
  for (const s of [-1, 1]) g.add(place(mesh(rbox(0.012, 0.05, Dd - 0.16, 0.004, 1), m.chrome), s * (W / 2 - 0.02), Hh + 0.02, -0.06));
  // group heads with portafilters (handles toward +z)
  for (const x of [-0.17, 0.17]) {
    g.add(place(mesh(new THREE.CylinderGeometry(0.045, 0.05, 0.05, 32), m.chrome), x, 0.205, Dd / 2 - 0.13));
    g.add(place(mesh(new THREE.CylinderGeometry(0.038, 0.034, 0.03, 32), m.chrome), x, 0.168, Dd / 2 - 0.12));
    const h = mesh(new THREE.CylinderGeometry(0.012, 0.015, 0.13, 16), m.black); h.rotation.x = H - 0.1; h.position.set(x, 0.165, Dd / 2 - 0.02); g.add(h);
    g.add(place(mesh(new THREE.CylinderGeometry(0.007, 0.006, 0.02, 12), m.chrome), x, 0.142, Dd / 2 - 0.12)); // spout
    // a buttons pad above each group
    for (let k = 0; k < 4; k++) g.add(place(mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.004, 16), m.chrome), x - 0.03 + k * 0.02, 0.33, Dd / 2 - 0.118, H, 0, 0));
  }
  // steam wands and hot-water spout
  for (const [x, len] of [[-0.31, 0.2], [0.31, 0.2], [0, 0.12]]) {
    const knob = mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.02, 20), m.black); knob.rotation.x = H; knob.position.set(x, 0.34, Dd / 2 - 0.11); g.add(knob);
    const wand = mesh(new THREE.CylinderGeometry(0.005, 0.005, len, 12), m.chrome); wand.position.set(x * 1.06, 0.3 - len / 2, Dd / 2 - 0.08); wand.rotation.z = x * 0.25; g.add(wand);
  }
  // two pressure gauges
  for (const x of [-0.06, 0.06]) {
    g.add(place(mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.012, 28), m.chrome), x, 0.37, Dd / 2 - 0.112, H, 0, 0));
    g.add(place(mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.002, 28), m.paper), x, 0.37, Dd / 2 - 0.105, H, 0, 0));
    g.add(place(mesh(new THREE.BoxGeometry(0.0015, 0.016, 0.001), m.black), x + 0.003, 0.372, Dd / 2 - 0.1035, 0, 0, -0.6));
  }
  // cups warming upside down on top
  const r = rng(seed);
  for (let i = 0; i < 7; i++) {
    const c = mesh(new THREE.CylinderGeometry(0.03, 0.04, 0.06, 24), i % 3 ? m.ceramic : m.ceramicSage);
    c.position.set(-W / 2 + 0.08 + i * 0.085 + r.range(-0.01, 0.01), Hh + 0.03, -0.12 + (i % 2) * 0.1); g.add(c);
  }
  return g;
}

/** Coffee grinder with a hopper of beans (about 0.2 x 0.6 tall). */
export function grinder() {
  const m = cafeMaterials(), g = new THREE.Group();
  g.add(place(mesh(rbox(0.2, 0.02, 0.26, 0.006, 2), m.black), 0, 0.01, 0));
  g.add(place(mesh(rbox(0.16, 0.3, 0.2, 0.02, 3), m.blackGloss), 0, 0.17, -0.02));
  g.add(place(mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.06, 32), m.steel), 0, 0.35, -0.01));
  const hop = new THREE.LatheGeometry([V2(0.03, 0), V2(0.08, 0.1), V2(0.085, 0.2), V2(0.082, 0.205), V2(0.077, 0.1), V2(0.027, 0.0)], 32);
  g.add(place(mesh(hop, m.glassThick), 0, 0.38, -0.01));
  g.add(place(mesh(new THREE.LatheGeometry([V2(0, 0), V2(0.03, 0.002), V2(0.074, 0.095), V2(0.076, 0.13), V2(0, 0.135)], 32), m.beans), 0, 0.382, -0.01));
  g.add(place(mesh(new THREE.CylinderGeometry(0.088, 0.088, 0.012, 32), m.black), 0, 0.59, -0.01));
  // portafilter fork and a dial
  g.add(place(mesh(rbox(0.05, 0.012, 0.06, 0.003, 1), m.steel), 0, 0.105, 0.09));
  g.add(place(mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.015, 24), m.chrome), 0.085, 0.3, -0.02, 0, 0, H));
  g.add(place(mesh(new THREE.CylinderGeometry(0.035, 0.03, 0.004, 24), m.steelDull), 0, 0.022, 0.06));
  return g;
}

/** Steel milk pitcher (about 0.6 L). */
export function milkPitcher() {
  const m = cafeMaterials(), g = new THREE.Group();
  g.add(mesh(new THREE.LatheGeometry([V2(0, 0), V2(0.04, 0), V2(0.043, 0.005), V2(0.044, 0.06), V2(0.038, 0.1), V2(0.039, 0.112), V2(0.0375, 0.112), V2(0.0365, 0.1), V2(0.0425, 0.06), V2(0.0415, 0.006), V2(0, 0.0055)], 32), m.steel));
  const h = mesh(new THREE.TorusGeometry(0.03, 0.005, 8, 20, Math.PI), m.steel); h.rotation.z = -H; h.position.set(-0.05, 0.06, 0); g.add(h);
  return g;
}

// ---------------------------------------------------------------- shelf goods
/** Glass storage jar with a wood or steel lid and contents. */
export function storeJar({ r = 0.05, h = 0.16, fill = 0.7, content = 'beans', lid = 'wood' } = {}) {
  const m = cafeMaterials(), g = new THREE.Group();
  g.add(mesh(new THREE.LatheGeometry([V2(0, 0), V2(r - 0.006, 0), V2(r, 0.006), V2(r, h - 0.01), V2(r - 0.004, h), V2(r - 0.007, h), V2(r - 0.004, h - 0.01), V2(r - 0.004, 0.008), V2(r - 0.01, 0.004), V2(0, 0.004)], 32), m.glassThick));
  const cm = { beans: m.beans, tea: m.tea, leaves: m.leaves, sugar: m.sugar }[content] || m.beans;
  const fh = (h - 0.02) * fill;
  g.add(place(mesh(new THREE.CylinderGeometry(r - 0.0045, r - 0.0045, fh, 28), cm), 0, 0.004 + fh / 2, 0));
  const lm = lid === 'wood' ? colorMaterial(0x9a7350, { roughness: 0.6 }) : m.steel;
  g.add(place(mesh(new THREE.CylinderGeometry(r - 0.002, r - 0.002, 0.022, 28), lm), 0, h + 0.006, 0));
  return g;
}
/** Round tin with a lid seam. */
export function tin({ r = 0.045, h = 0.13, mat = 'tinGreen' } = {}) {
  const m = cafeMaterials(), g = new THREE.Group();
  g.add(place(mesh(new THREE.CylinderGeometry(r, r, h, 32), m[mat]), 0, h / 2, 0));
  g.add(place(mesh(new THREE.CylinderGeometry(r + 0.0012, r + 0.0012, 0.03, 32), m[mat]), 0, h - 0.015, 0));
  g.add(place(mesh(new THREE.TorusGeometry(r + 0.0012, 0.0008, 6, 32), m.steelDull), 0, h - 0.03, 0, H, 0, 0));
  return g;
}
/** Syrup bottle (glass, coloured syrup) with a pump or a pour cap. */
export function syrupBottle({ syrup = 'syrupA', pump = true, h = 0.3 } = {}) {
  const m = cafeMaterials(), g = new THREE.Group(), r = 0.036;
  const pts = [V2(0, 0), V2(r - 0.004, 0), V2(r, 0.005), V2(r, h * 0.62)];
  for (let i = 1; i <= 6; i++) { const s = i / 6; pts.push(V2(r + (0.0135 - r) * Math.sin(s * H), h * 0.62 + h * 0.2 * s)); }
  pts.push(V2(0.0135, h * 0.92), V2(0.015, h * 0.93), V2(0.015, h * 0.95), V2(0, h * 0.95));
  g.add(mesh(new THREE.LatheGeometry(pts, 28), m.glass));
  g.add(place(mesh(new THREE.CylinderGeometry(r - 0.0035, r - 0.0035, h * 0.5, 28), m[syrup]), 0, 0.004 + h * 0.25, 0));
  if (pump) {
    g.add(place(mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.022, 20), m.black), 0, h * 0.95 + 0.011, 0));
    g.add(place(mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.05, 12), m.black), 0, h * 0.95 + 0.045, 0));
    g.add(place(mesh(rbox(0.024, 0.012, 0.024, 0.004), m.black), 0, h * 0.95 + 0.075, 0));
    const sp = mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.05, 10), m.black); sp.rotation.x = H; sp.position.set(0, h * 0.95 + 0.072, 0.03); g.add(sp);
  } else g.add(place(mesh(new THREE.CylinderGeometry(0.009, 0.015, 0.025, 16), m.chrome), 0, h * 0.95 + 0.012, 0));
  return g;
}
/** Ceramic mug, handle on +x. */
export function mug({ mat = 'ceramic' } = {}) {
  const m = cafeMaterials(), g = new THREE.Group();
  g.add(mesh(new THREE.LatheGeometry([V2(0, 0), V2(0.036, 0), V2(0.04, 0.006), V2(0.041, 0.09), V2(0.0385, 0.092), V2(0.0365, 0.09), V2(0.036, 0.012), V2(0, 0.01)], 28), m[mat]));
  const h = mesh(new THREE.TorusGeometry(0.025, 0.006, 10, 20, Math.PI * 1.2), m[mat]); h.rotation.z = -H * 1.2; h.position.set(0.045, 0.048, 0); g.add(h);
  return g;
}
/** Small potted trailing plant. */
export function pottedPlant({ seed = 1, trail = 0.25 } = {}) {
  const m = cafeMaterials(), g = new THREE.Group(), r = rng(seed);
  g.add(mesh(new THREE.LatheGeometry([V2(0, 0), V2(0.05, 0), V2(0.062, 0.11), V2(0.066, 0.11), V2(0.066, 0.118), V2(0.058, 0.118), V2(0.056, 0.105), V2(0, 0.1)], 28), m.ceramicTerracotta));
  g.add(place(mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.004, 24), m.soil), 0, 0.104, 0));
  const leafGeo = memoGeo('leaf', () => { const s = new THREE.Shape(); s.moveTo(0, 0); s.quadraticCurveTo(0.022, 0.018, 0, 0.05); s.quadraticCurveTo(-0.022, 0.018, 0, 0); return new THREE.ShapeGeometry(s, 4); });
  const leaves = [], leaves2 = [];
  for (let k = 0; k < 7; k++) { // vines: a few drooping strands of leaves
    const a0 = r() * Math.PI * 2, len = 0.05 + r() * trail, n = Math.floor(5 + len * 40);
    for (let i = 0; i < n; i++) {
      const s = i / (n - 1), out = 0.03 + s * 0.07, y = 0.12 + 0.05 * Math.sin(s * Math.PI * 0.6) - s * s * len;
      const L = leafGeo.clone(), sc = 0.6 + r() * 0.6;
      L.scale(sc, sc, sc); L.rotateX(-0.6 - r() * 0.8); L.rotateY(a0 + r.range(-1, 1));
      L.translate(Math.cos(a0) * out, y, Math.sin(a0) * out); (r() < 0.6 ? leaves : leaves2).push(L);
    }
  }
  g.add(mesh(mergeGeometries(leaves), m.leaf)); g.add(mesh(mergeGeometries(leaves2), m.leafLight));
  return g;
}

// ---------------------------------------------------------------- counter dressing
/** Glass tip jar with a few coins. */
export function tipJar({ seed = 4 } = {}) {
  const m = cafeMaterials(), g = new THREE.Group(), r = rng(seed);
  g.add(mesh(new THREE.LatheGeometry([V2(0, 0), V2(0.05, 0), V2(0.055, 0.008), V2(0.055, 0.13), V2(0.045, 0.145), V2(0.045, 0.155), V2(0.041, 0.155), V2(0.041, 0.145), V2(0.051, 0.13), V2(0.051, 0.01), V2(0.046, 0.006), V2(0, 0.006)], 32), m.glassThick));
  for (let i = 0; i < 9; i++) {
    const c = mesh(new THREE.CylinderGeometry(0.011 + r() * 0.003, 0.011, 0.0018, 18), r() < 0.5 ? m.coin : m.coinSilver);
    c.position.set(r.range(-0.03, 0.03), 0.008 + i * 0.0016, r.range(-0.03, 0.03)); c.rotation.set(r.range(-0.3, 0.3), 0, r.range(-0.3, 0.3)); g.add(c);
  }
  return g;
}
/** Stainless napkin dispenser with napkins showing at the slot. */
export function napkinDispenser() {
  const m = cafeMaterials(), g = new THREE.Group();
  g.add(place(mesh(rbox(0.13, 0.16, 0.12, 0.012, 3), m.steel), 0, 0.08, 0));
  g.add(place(mesh(rbox(0.1, 0.13, 0.002, 0.001, 1), m.paper), 0, 0.075, 0.0605));
  g.add(place(mesh(rbox(0.06, 0.09, 0.0015, 0.0007, 1), m.black), 0, 0.075, 0.0625));
  g.add(place(mesh(rbox(0.1, 0.13, 0.002, 0.001, 1), m.paper), 0, 0.075, -0.0605));
  return g;
}
/** Folded bar towel lying on the counter (two layers, soft edges), with a stripe. */
export function barTowel({ w = 0.2, d = 0.13, seed = 1 } = {}) {
  const m = cafeMaterials(), g = new THREE.Group(), r = rng(seed);
  for (let k = 0; k < 2; k++) {
    const geo = rbox(w - k * 0.01, 0.004, d - k * 0.012, 0.002, 2), p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i); p.setY(i, p.getY(i) + 0.0025 * Math.sin(x * 40 + k) * Math.cos(z * 30 + seed) + (k ? 0.0015 * Math.sin(x * 15) : 0)); }
    geo.computeVertexNormals();
    const c = mesh(geo, m.cloth); c.position.set(r.range(-0.004, 0.004), 0.002 + k * 0.0045, r.range(-0.004, 0.004)); c.rotation.y = r.range(-0.05, 0.05); g.add(c);
  }
  g.add(place(mesh(rbox(w - 0.01, 0.001, 0.012, 0.0005, 1), m.clothStripe), 0, 0.0115, d / 2 - 0.035));
  return g;
}
/** A ring stain left by a cup (thin raised film, 0.5 mm above the surface). */
export function ringStain({ r = 0.03, w = 0.0016, broken = 0.7 } = {}) {
  const g = new THREE.RingGeometry(r - w, r, 48, 1, 0.3, Math.PI * 2 * broken); g.rotateX(-H);
  const mm = mesh(g, cafeMaterials().coffeeStain, { cast: false, receive: true }); mm.position.y = 0.0006; return mm;
}
/** A small spill: a flattened glossy drop (has thickness, sits on the surface). */
export function spill({ r = 0.012, seed = 1 } = {}) {
  const rr = rng(seed), g = new THREE.SphereGeometry(1, 20, 8, 0, Math.PI * 2, 0, H); g.scale(r * rr.range(0.8, 1.6), 0.0012, r);
  const mm = mesh(g, cafeMaterials().coffee, { cast: false }); mm.position.y = 0.0005; mm.rotation.y = rr() * 3; return mm;
}

/** Tablet point-of-sale on a swivel stand, screen dark (no content). */
export function posTablet() {
  const m = cafeMaterials(), g = new THREE.Group();
  g.add(mesh(new THREE.CylinderGeometry(0.06, 0.065, 0.012, 32), m.black)); g.children[0].position.y = 0.006;
  g.add(place(mesh(new THREE.CylinderGeometry(0.012, 0.014, 0.13, 16), m.steelDull), 0, 0.075, 0));
  const head = new THREE.Group(); place(head, 0, 0.15, 0, -0.45, 0, 0); g.add(head);
  head.add(place(mesh(rbox(0.25, 0.18, 0.012, 0.01, 2), m.black), 0, 0.05, 0));
  head.add(place(mesh(rbox(0.235, 0.165, 0.002, 0.004, 1), m.screen), 0, 0.05, 0.0062));
  return g;
}

/** Countertop pastry case: steel base, glass panes with thickness, two trays of pastries. Origin base centre. */
export function pastryCase({ w = 0.62, d = 0.4, h = 0.42, seed = 6 } = {}) {
  const m = cafeMaterials(), g = new THREE.Group(), r = rng(seed), gt = 0.005;
  g.add(place(mesh(rbox(w, 0.05, d, 0.006, 2), m.steel), 0, 0.025, 0));
  // glass: front (+z, toward customers), sides, top; the back (staff side) has two sliding panes
  g.add(place(mesh(new THREE.BoxGeometry(w - 0.01, h - 0.06, gt), m.glass), 0, 0.05 + (h - 0.06) / 2, d / 2 - gt));
  for (const s of [-1, 1]) g.add(place(mesh(new THREE.BoxGeometry(gt, h - 0.06, d - 0.02), m.glass), s * (w / 2 - gt), 0.05 + (h - 0.06) / 2, 0));
  g.add(place(mesh(new THREE.BoxGeometry(w, gt, d), m.glass), 0, h - 0.008, 0));
  for (const x of [-w / 4, w / 4 - 0.02]) g.add(place(mesh(new THREE.BoxGeometry(w / 2 - 0.01, h - 0.07, gt), m.glass), x, 0.05 + (h - 0.07) / 2, -d / 2 + gt + (x > 0 ? 0.008 : 0)));
  // steel corner posts and top frame
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.add(place(mesh(rbox(0.012, h - 0.05, 0.012, 0.002), m.steel), sx * (w / 2 - 0.006), 0.05 + (h - 0.05) / 2, sz * (d / 2 - 0.006)));
  // shelf (glass) at mid height
  const shelfY = 0.23;
  g.add(place(mesh(new THREE.BoxGeometry(w - 0.03, 0.006, d - 0.04), m.glass), 0, shelfY, 0));
  const tray = (y, n, kind) => {
    g.add(place(mesh(rbox(w - 0.06, 0.006, d - 0.08, 0.002), m.paper), 0, y + 0.003, 0));
    for (let i = 0; i < n; i++) {
      const x = -w / 2 + 0.08 + i * (w - 0.16) / Math.max(1, n - 1) + r.range(-0.01, 0.01), z = r.range(-0.07, 0.07);
      const item = kind === 'croissant' ? croissant(r) : kind === 'muffin' ? muffin() : cookieStack(r);
      item.position.set(x, y + 0.006, z); item.rotation.y = r.range(-0.6, 0.6); g.add(item);
    }
  };
  tray(0.05, 4, 'croissant');
  tray(shelfY + 0.003, 5, r() < 0.5 ? 'muffin' : 'cookie');
  // remove one muffin: a gap where one sold
  return g;
}
function croissant(r) {
  const m = cafeMaterials(), g = new THREE.Group(), parts = [];
  for (let i = 0; i < 7; i++) {
    const s = (i - 3) / 3, a = s * 1.1, rad = 0.022 * (1 - 0.55 * Math.abs(s)), sp = new THREE.SphereGeometry(rad, 14, 10);
    sp.scale(1.15, 0.8, 1); sp.translate(Math.sin(a) * 0.05, rad * 0.75, Math.cos(a) * 0.035 - 0.03); parts.push(sp);
  }
  g.add(mesh(mergeGeometries(parts), r() < 0.5 ? m.pastry : m.pastryDark)); return g;
}
function muffin() {
  const m = cafeMaterials(), g = new THREE.Group();
  g.add(mesh(new THREE.LatheGeometry([V2(0, 0), V2(0.028, 0), V2(0.034, 0.042), V2(0, 0.042)], 24), m.muffinCase));
  const top = new THREE.SphereGeometry(0.04, 20, 10, 0, Math.PI * 2, 0, H); top.scale(1, 0.62, 1); top.translate(0, 0.04, 0);
  g.add(mesh(top, m.muffinTop)); return g;
}
function cookieStack(r) {
  const m = cafeMaterials(), g = new THREE.Group();
  for (let i = 0; i < 3; i++) { const c = mesh(new THREE.CylinderGeometry(0.04, 0.041, 0.011, 24), m.cookie); c.position.set(r.range(-0.006, 0.006), 0.0055 + i * 0.011, r.range(-0.006, 0.006)); c.rotation.set(r.range(-0.08, 0.08), 0, r.range(-0.08, 0.08)); g.add(c); }
  return g;
}

/** Pendant lamp: dome shade, cord to the ceiling, emissive bulb (fixture). Origin at the bulb. */
export function pendantLamp({ drop = 0.9, r = 0.16 } = {}) {
  const m = cafeMaterials(), g = new THREE.Group();
  const prof = [];
  for (let i = 0; i <= 10; i++) { const a = (i / 10) * H; prof.push(V2(Math.sin(a) * r, Math.cos(a) * r * 0.75 - 0.02)); }
  const inner = prof.map((p) => V2(p.x - 0.0015, p.y - 0.0015)).reverse();
  const shade = new THREE.LatheGeometry([V2(0, r * 0.75 - 0.02 + 0.002), ...prof, V2(r + 0.002, -0.022), ...inner, V2(0, r * 0.75 - 0.0235)], 40);
  const s = mesh(shade, m.shadeOut); g.add(s);
  const sin = mesh(new THREE.LatheGeometry(inner.map((p) => V2(p.x - 0.0004, p.y)), 40), m.shadeIn, { cast: false }); g.add(sin);
  const bulb = mesh(new THREE.SphereGeometry(0.035, 20, 14), m.bulb, { cast: false }); bulb.position.y = 0.02; bulb.userData.fixture = true; bulb.userData.dynamic = true; bulb.name = 'lamp-bulb'; g.add(bulb);
  g.add(place(mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.04, 16), m.brass), 0, r * 0.75 + 0.0, 0));
  g.add(place(mesh(new THREE.CylinderGeometry(0.003, 0.003, drop, 6), m.cord), 0, r * 0.75 + drop / 2, 0));
  g.add(place(mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.015, 20), m.shadeOut), 0, r * 0.75 + drop, 0));
  return g;
}

/**
 * Menu board: a dark board in a wood frame with colour blocks and rows of lines standing for items and
 * prices (raised 1 mm, no words). Origin at the centre of the back face, facing +z.
 */
export function menuBoard({ w = 1.0, h = 0.62, seed = 9 } = {}) {
  const m = cafeMaterials(), g = new THREE.Group(), r = rng(seed);
  const frame = colorMaterial(0x6a4a32, { roughness: 0.6 });
  g.add(place(mesh(rbox(w, h, 0.015, 0.003), colorMaterial(0x202422, { roughness: 0.85 })), 0, 0, 0.0075));
  for (const s of [-1, 1]) { g.add(place(mesh(rbox(w + 0.04, 0.025, 0.025, 0.004), frame), 0, s * (h / 2 + 0.0125), 0.0125)); g.add(place(mesh(rbox(0.025, h, 0.025, 0.004), frame), s * (w / 2 + 0.0125), 0, 0.0125)); }
  const cols = [0xd8c9a8, 0xb87a4b, 0x7e9a7a, 0xc9b26a];
  const lineMat = colorMaterial(0xe8e2d4, { roughness: 0.8 }), dim = colorMaterial(0x9a9688, { roughness: 0.8 });
  for (let c = 0; c < 3; c++) {
    const x0 = -w / 2 + 0.05 + c * (w - 0.1) / 3, cw = (w - 0.1) / 3 - 0.04;
    g.add(place(mesh(rbox(cw * 0.6, 0.04, 0.002, 0.0008, 1), colorMaterial(cols[c], { roughness: 0.7 })), x0 + cw * 0.3, h / 2 - 0.07, 0.016));
    for (let i = 0; i < 6; i++) {
      const y = h / 2 - 0.13 - i * 0.07, L = cw * r.range(0.45, 0.7);
      g.add(place(mesh(rbox(L, 0.011, 0.0015, 0.0005, 1), lineMat), x0 + L / 2, y, 0.016));
      g.add(place(mesh(rbox(L * 0.6, 0.006, 0.0015, 0.0005, 1), dim), x0 + L * 0.3, y - 0.02, 0.016));
      g.add(place(mesh(rbox(0.035, 0.011, 0.0015, 0.0005, 1), lineMat), x0 + cw - 0.02, y, 0.016));
    }
  }
  g.add(place(mesh(rbox(0.07, 0.07, 0.002, 0.003, 1), colorMaterial(cols[3], { roughness: 0.7 })), w / 2 - 0.08, -h / 2 + 0.07, 0.016));
  return g;
}

/** Stainless bar sink basin with a gooseneck tap and a sponge; drops into a worktop. Origin at the rim. */
export function barSink({ w = 0.4, d = 0.36, depth = 0.17 } = {}) {
  const m = cafeMaterials(), g = new THREE.Group(), t = 0.0012;
  g.add(place(mesh(rbox(w + 0.03, 0.004, 0.015, 0.001), m.steel), 0, 0.002, d / 2 + 0.0075));
  g.add(place(mesh(rbox(w + 0.03, 0.004, 0.015, 0.001), m.steel), 0, 0.002, -d / 2 - 0.0075));
  for (const s of [-1, 1]) g.add(place(mesh(rbox(0.015, 0.004, d + 0.03, 0.001), m.steel), s * (w / 2 + 0.0075), 0.002, 0));
  g.add(place(mesh(new THREE.BoxGeometry(w, t * 2, d), m.steelDull), 0, -depth, 0));
  for (const s of [-1, 1]) { g.add(place(mesh(new THREE.BoxGeometry(w, depth, t * 2), m.steelDull), 0, -depth / 2, s * d / 2)); g.add(place(mesh(new THREE.BoxGeometry(t * 2, depth, d), m.steelDull), s * w / 2, -depth / 2, 0)); }
  g.add(place(mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.003, 24), m.chrome), 0.08, -depth + 0.002, 0.05));
  // gooseneck tap at the back
  const path = new THREE.CatmullRomCurve3([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 0.25, 0), new THREE.Vector3(0, 0.33, 0.06), new THREE.Vector3(0, 0.27, 0.15), new THREE.Vector3(0, 0.22, 0.16)]);
  const tap = new THREE.Group(); place(tap, 0, 0, -d / 2 - 0.035); g.add(tap);
  tap.add(mesh(new THREE.TubeGeometry(path, 40, 0.011, 14), m.chrome));
  tap.add(place(mesh(new THREE.CylinderGeometry(0.026, 0.028, 0.03, 24), m.chrome), 0, 0.015, 0));
  tap.add(place(mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.07, 10), m.chrome), 0.04, 0.12, 0, 0, 0, -1.2));
  const sp = mesh(rbox(0.09, 0.03, 0.06, 0.006), m.sponge); place(sp, -0.14, 0.016, -d / 2 - 0.05, 0, 0.3, 0); g.add(sp);
  g.add(place(mesh(rbox(0.09, 0.008, 0.06, 0.003), m.spongeGreen), -0.14, 0.035, -d / 2 - 0.05, 0, 0.3, 0));
  return g;
}

/** A stack of paper cup sleeves (kraft bands) lying flat, and loose stirrers: small counter clutter. */
export function sleeveStack({ n = 12 } = {}) {
  const m = cafeMaterials(), g = new THREE.Group();
  g.add(place(mesh(rbox(0.15, 0.0022 * n, 0.055, 0.002), m.kraft), 0, 0.0011 * n, 0));
  return g;
}

/** Bar stool: round wood seat, four splayed black steel legs and a foot ring. Origin at the floor. */
export function barStool({ h = 0.68, seed = 1 } = {}) {
  const m = cafeMaterials(), g = new THREE.Group(), r = rng(seed);
  const wood = colorMaterial(0x7a5434, { roughness: 0.5, wear: 0.6, seed: 40 + seed });
  g.add(place(mesh(new THREE.CylinderGeometry(0.17, 0.165, 0.035, 36), wood), 0, h - 0.0175, 0));
  g.add(place(mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.02, 24), m.black), 0, h - 0.045, 0));
  for (let i = 0; i < 4; i++) {
    const a = i * Math.PI / 2 + Math.PI / 4, top = new THREE.Vector3(Math.cos(a) * 0.09, h - 0.05, Math.sin(a) * 0.09), bot = new THREE.Vector3(Math.cos(a) * 0.2, 0, Math.sin(a) * 0.2);
    const len = top.distanceTo(bot), leg = mesh(new THREE.CylinderGeometry(0.011, 0.011, len, 10), m.black);
    leg.position.copy(top).add(bot).multiplyScalar(0.5); leg.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), top.clone().sub(bot).normalize()); g.add(leg);
    g.add(place(mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.012, 12), m.rubber), bot.x, 0.006, bot.z));
  }
  const ring = mesh(new THREE.TorusGeometry(0.168, 0.008, 8, 40), m.black); ring.rotation.x = H; ring.position.y = 0.25; g.add(ring);
  g.rotation.y = r() * 6;
  return g;
}

/**
 * Window for a side wall: steel frame with mullions, deep sill and an emissive pane standing for daylight
 * (a fixture: userData.fixture = true). Origin at the bottom centre of the opening; faces +z.
 */
export function cafeWindow({ w = 1.4, h = 1.5, cols = 3, rows = 2 } = {}) {
  const m = cafeMaterials(), g = new THREE.Group();
  const frame = colorMaterial(0x1f2321, { roughness: 0.45, metalness: 0.4 });
  const pane = new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0xdde6ee, emissiveIntensity: 2.2, roughness: 1 });
  const p = mesh(new THREE.PlaneGeometry(w, h), pane, { cast: false, receive: false }); p.position.set(0, h / 2, -0.05); p.userData.fixture = true; p.userData.dynamic = true; p.name = 'window-daylight'; g.add(p);
  for (let i = 0; i <= cols; i++) g.add(place(mesh(rbox(0.04, h + 0.04, 0.06, 0.004), frame), -w / 2 + i * w / cols, h / 2, -0.02));
  for (let j = 0; j <= rows; j++) g.add(place(mesh(rbox(w + 0.04, 0.04, 0.06, 0.004), frame), 0, j * h / rows, -0.02));
  g.add(place(mesh(rbox(w + 0.12, 0.03, 0.2, 0.004), colorMaterial(0xcfc6b4, { roughness: 0.7 })), 0, -0.015, 0.06));
  return g;
}

/** Framed print of colour blocks (no image, no words). Origin at the centre of the back; faces +z. */
export function framedPrint({ w = 0.5, h = 0.65, seed = 3 } = {}) {
  const g = new THREE.Group(), r = rng(seed);
  g.add(place(mesh(rbox(w, h, 0.025, 0.004), colorMaterial(0x2a2520, { roughness: 0.5 })), 0, 0, 0.0125));
  g.add(place(mesh(rbox(w - 0.05, h - 0.05, 0.004, 0.001), colorMaterial(0xece6d8, { roughness: 0.9 })), 0, 0, 0.026));
  const cols = [0xb8603a, 0x2f4a3e, 0xd9b45a, 0x8aa39a];
  for (let i = 0; i < 4; i++) {
    const bw = r.range(0.08, 0.2), bh = r.range(0.08, 0.25);
    g.add(place(mesh(rbox(bw, bh, 0.002, 0.0008, 1), colorMaterial(cols[i], { roughness: 0.85 })), r.range(-w / 2 + 0.06 + bw / 2, w / 2 - 0.06 - bw / 2), r.range(-h / 2 + 0.06 + bh / 2, h / 2 - 0.06 - bh / 2), 0.0285 + i * 0.0006));
  }
  return g;
}
