// Shell and mechanism geometry for the generic humanoid. All dimensions in metres.
import * as THREE from 'three';
import { loft, lathe, filletProfile, roundedCylProfile } from './geom.js';

const PI = Math.PI, HP = Math.PI / 2;
export const FRONT = HP, BACK = 3 * HP;

export function mk(geo, mats, opts = {}) {
  const m = new THREE.Mesh(geo, mats);
  m.castShadow = opts.cast ?? true;
  m.receiveShadow = true;
  return m;
}

const GROOVE = { w: 0.0036, depth: 0.003 };
const GD = 0.72; // groove darkening

/** Actuator housing: graphite drum, anodised band, recessed cap with fasteners. axis: 'x' | 'y' | 'z'. */
export function actuator(M, r, len, axis = 'x', opts = {}) {
  const g = new THREE.Group();
  const f = Math.min(r * 0.18, len * 0.2);
  const capR = r * 0.68;
  const body = lathe(filletProfile([
    [0, -len / 2 + 0.003], [capR, -len / 2 + 0.003, 0.001], [capR + 0.002, -len / 2, 0.001], [r, -len / 2, f],
    [r, len / 2, f], [capR + 0.002, len / 2, 0.001], [capR, len / 2 - 0.003, 0.001], [0, len / 2 - 0.003],
  ], 4), 44);
  g.add(mk(body, opts.bodyMat ?? M.graphite));
  // anodised band
  const bw = Math.min(0.006, len * 0.12);
  const band = lathe(filletProfile([[r - 0.002, -bw], [r + 0.0016, -bw, 0.0012], [r + 0.0016, bw, 0.0012], [r - 0.002, bw]], 3), 44);
  for (const off of opts.bands ?? [0]) {
    const b = mk(band, M.aluDark); b.position.y = off * len; g.add(b);
  }
  // end caps (turned aluminium), each with a centre boss and fasteners
  for (const sgn of opts.caps ?? [-1, 1]) {
    const cap = lathe(filletProfile([
      [0, 0.0028], [capR * 0.32, 0.0028, 0.0006], [capR * 0.36, 0.0015, 0.0005], [capR - 0.001, 0.0015, 0.001], [capR, 0, 0],
    ], 3), 40);
    const cm = mk(cap, opts.capMat ?? M.alu);
    cm.position.y = sgn * (len / 2 - 0.0035);
    if (sgn < 0) cm.rotation.x = PI;
    g.add(cm);
    const nb = opts.bolts ?? 6;
    const boltGeo = lathe(filletProfile([[0, 0.0014], [0.0022, 0.0014, 0.0008], [0.0024, 0]], 2), 12);
    for (let i = 0; i < nb; i++) {
      const a = (i / nb) * PI * 2 + 0.3;
      const bm = mk(boltGeo, M.aluDark, { cast: false });
      bm.position.set(Math.cos(a) * capR * 0.66, sgn * (len / 2 - 0.0035 + 0.0012), Math.sin(a) * capR * 0.66);
      if (sgn < 0) bm.rotation.x = PI;
      g.add(bm);
    }
  }
  if (axis === 'x') g.rotation.z = HP;
  if (axis === 'z') g.rotation.x = HP;
  return g;
}

/** small rounded pin / knuckle cylinder */
export function pin(M, r, len, axis = 'z', mat) {
  const m = mk(lathe(roundedCylProfile(r, len, Math.min(r * 0.4, len * 0.3)), 24), mat ?? M.graphite);
  if (axis === 'x') m.rotation.z = HP;
  if (axis === 'z') m.rotation.x = HP;
  return m;
}

// material slots used by the shells
const SH = (M) => [M.shell, M.fabric, M.amber, M.graphite, M.shellSatin, M.shellMatte, M.rubber, M.indicator, M.visor];
const G = { shell: 0, fabric: 1, amber: 2, graphite: 3, satin: 4, matte: 5, rubber: 6, light: 7, visor: 8 };
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const wrapD = (u, c) => { let d = (u - c) % (2 * PI); if (d > PI) d -= 2 * PI; if (d < -PI) d += 2 * PI; return d; };
const slots = (u0, u1, yTop, n, h, gap, extra = {}) => Array.from({ length: n }, (_, i) => ({
  u0, u1, y0: yTop - i * (h + gap) - h, y1: yTop - i * (h + gap), group: G.graphite, offset: -0.0035, ...extra,
}));

/** small emissive indicator dot, placed on a surface with outward normal n */
export function indicator(M, pos, n, r = 0.0026) {
  const m = mk(lathe(filletProfile([[0, 0.0012], [r * 0.7, 0.0012, 0.0008], [r, 0]], 2), 16), M.indicator, { cast: false });
  m.position.copy(pos);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), n.clone().normalize());
  return m;
}

// ---------------------------------------------------------------- torso
export function buildChest(M) {
  const g = new THREE.Group();
  // character line: a crisp ledge across the front plate, rising toward the sides
  const ledge = (u, y) => {
    const du = Math.abs(wrapD(u, FRONT));
    if (du > 0.95 || y > 0.205 || y < 0.035) return 0;
    const yl = 0.112 + 0.035 * (du / 0.95) ** 1.5;
    return 0.0042 * smooth(yl - 0.0025, yl + 0.0025, y) * (1 - smooth(0.82, 0.95, du));
  };
  const extraY = [];
  for (let y = 0.1; y < 0.16; y += 0.0036) extraY.push(y);
  const geo = loft({
    stations: [
      { y: -0.075, w: 0.104, d: 0.072, b: 0.07, n: 3.0 },
      { y: -0.025, w: 0.116, d: 0.082, b: 0.078, n: 3.0 },
      { y: 0.04, w: 0.148, d: 0.1, b: 0.092, n: 3.2, z: 0.004 },
      { y: 0.11, w: 0.172, d: 0.118, b: 0.1, n: 3.4, z: 0.01 },
      { y: 0.175, w: 0.182, d: 0.112, b: 0.1, n: 3.7, z: 0.006 },
      { y: 0.215, w: 0.17, d: 0.094, b: 0.09, n: 3.9 },
    ],
    radial: 52, rings: 14, extraY,
    capTop: { f: 0.045, h: 0.008, k1: 10, k2: 6, m: 2.8 },
    capBottom: { f: 0.02, h: 0, k1: 5, k2: 3 },
    grooveDark: GD,
    bulge: ledge,
    grooves: [
      { y: 0.0, w: 0.0036, depth: 0.003 },
      { u: 0.0, w: 0.0036, depth: 0.003, v0: -0.08, v1: 0.24 },
      { u: PI, w: 0.0036, depth: 0.003, v0: -0.08, v1: 0.24 },
    ],
    regions: [
      { u0: -0.46, u1: 0.46, y0: -0.01, y1: 0.14, group: G.fabric, offset: 0.003, groove: GROOVE },
      { u0: PI - 0.46, u1: PI + 0.46, y0: -0.01, y1: 0.14, group: G.fabric, offset: 0.003, groove: GROOVE },
      { u0: FRONT - 0.95, u1: FRONT + 0.95, y0: 0.035, y1: 0.205, group: G.satin, offset: 0.006, groove: GROOVE },
      { u0: FRONT - 0.16, u1: FRONT + 0.16, y0: 0.176, y1: 0.182, group: G.amber, offset: -0.001, groove: { w: 0.002, depth: 0.0012 } },
      { u0: BACK - 0.58, u1: BACK + 0.58, y0: 0.01, y1: 0.15, group: G.matte, offset: 0.003, groove: GROOVE },
      // vents: upper back and both sides under the shoulder
      ...slots(BACK - 0.26, BACK + 0.26, 0.205, 4, 0.0042, 0.0065),
      ...slots(-0.13, 0.13, 0.205, 4, 0.0042, 0.0065),
      ...slots(PI - 0.13, PI + 0.13, 0.205, 4, 0.0042, 0.0065),
      { y0: -0.2, y1: -0.0, group: G.graphite },
    ],
  });
  g.add(mk(geo, SH(M)));
  const boltGeo = lathe(filletProfile([[0, 0.0016], [0.0026, 0.0016, 0.0009], [0.003, 0]], 2), 14);
  for (const [a, y] of [[BACK - 0.5, 0.02], [BACK + 0.5, 0.02], [BACK - 0.5, 0.14], [BACK + 0.5, 0.14]]) {
    const b = mk(boltGeo, M.aluDark, { cast: false });
    b.position.set(Math.cos(a) * 0.098, y, Math.sin(a) * 0.103);
    b.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(Math.cos(a) * 0.4, 0, Math.sin(a)).normalize());
    g.add(b);
  }
  g.add(indicator(M, new THREE.Vector3(0.05, 0.135, -0.104), new THREE.Vector3(0.2, 0, -1)));
  return g;
}

export function buildAbdomen(M) {
  const geo = loft({
    stations: [
      { y: -0.04, w: 0.1, d: 0.07, b: 0.072, n: 2.8 },
      { y: 0.06, w: 0.09, d: 0.064, b: 0.066, n: 2.8 },
      { y: 0.17, w: 0.1, d: 0.07, b: 0.07, n: 2.8 },
    ],
    radial: 60, rings: 30, ribs: { y0: 0.0, y1: 0.14, period: 0.035, amp: 0.0014 },
  });
  return mk(geo, M.fabric);
}

export function buildPelvis(M, wheeled = false) {
  const g = new THREE.Group();
  const geo = loft({
    stations: wheeled ? [
      { y: -0.135, w: 0.07, d: 0.06, b: 0.06, n: 3.0 },
      { y: -0.085, w: 0.114, d: 0.078, b: 0.082, n: 3.0 },
      { y: -0.02, w: 0.136, d: 0.088, b: 0.09, n: 3.2 },
      { y: 0.045, w: 0.14, d: 0.09, b: 0.094, n: 3.2 },
      { y: 0.1, w: 0.118, d: 0.078, b: 0.082, n: 3.2 },
    ] : [
      { y: -0.135, w: 0.06, d: 0.066, b: 0.07, n: 2.6 },
      { y: -0.085, w: 0.118, d: 0.086, b: 0.104, n: 2.8 },
      { y: -0.02, w: 0.146, d: 0.096, b: 0.108, n: 3.0 },
      { y: 0.045, w: 0.144, d: 0.092, b: 0.098, n: 3.2 },
      { y: 0.1, w: 0.118, d: 0.078, b: 0.082, n: 3.2 },
    ],
    radial: 56, rings: 16,
    capBottom: { f: 0.03, h: 0.004, k1: 7, k2: 4 },
    capTop: { f: 0.018, h: 0, k1: 5, k2: 3 },
    capGroupBottom: G.graphite,
    grooveDark: GD,
    grooves: [
      { y: 0.03, w: 0.0036, depth: 0.003 },
      { u: FRONT, w: 0.0032, depth: 0.0025, v0: -0.118, v1: 0.03 },
    ],
    regions: [
      { y0: -0.2, y1: -0.1, group: G.graphite, groove: GROOVE },
      { y0: 0.03, y1: 0.2, group: G.matte },
      { u0: -0.75, u1: 0.75, y0: -0.2, y1: 0.012, group: G.graphite, offset: -0.003, groove: GROOVE },
      { u0: PI - 0.75, u1: PI + 0.75, y0: -0.2, y1: 0.012, group: G.graphite, offset: -0.003, groove: GROOVE },
    ],
  });
  g.add(mk(geo, SH(M)));
  return g;
}

// ---------------------------------------------------------------- head & neck
export function buildNeck(M) {
  const g = new THREE.Group();
  const geo = loft({
    stations: [
      { y: -0.02, w: 0.04, d: 0.04, b: 0.044 },
      { y: 0.06, w: 0.036, d: 0.036, b: 0.042 },
    ],
    radial: 48, rings: 18, ribs: { y0: -0.01, y1: 0.06, period: 0.012, amp: 0.002 },
  });
  g.add(mk(geo, M.fabric));
  return g;
}

export function buildHead(M) {
  const g = new THREE.Group();
  // tapered, longer than wide, flat-ish crown, chin undercut, narrow recessed visor band
  const st = [
    { y: -0.034, w: 0.03, d: 0.034, b: 0.046, z: -0.014, n: 2.2 },
    { y: -0.012, w: 0.046, d: 0.058, b: 0.064, z: -0.002, n: 2.3 },
    { y: 0.022, w: 0.06, d: 0.083, b: 0.079, z: 0.01, n: 2.4 },
    { y: 0.058, w: 0.066, d: 0.092, b: 0.086, z: 0.013, n: 2.5 },
    { y: 0.09, w: 0.063, d: 0.087, b: 0.088, z: 0.007, n: 2.5 },
    { y: 0.106, w: 0.056, d: 0.078, b: 0.084, z: 0.002, n: 2.5 },
  ];
  const vis = { u0: FRONT - 0.82, u1: FRONT + 0.82, y0: 0.047, y1: 0.068 };
  const geo = loft({
    stations: st, radial: 64, rings: 20,
    capTop: { f: 0.04, h: 0.0, k1: 12, k2: 6 },
    capBottom: { f: 0.016, h: 0.002, k1: 6, k2: 4 },
    capGroupBottom: G.graphite,
    grooveDark: GD,
    grooves: [
      { y: 0.094, w: 0.003, depth: 0.0022, u0: BACK - 1.6, u1: BACK + 1.6 },
      { u: BACK, w: 0.003, depth: 0.0022, v0: -0.04, v1: 0.094 },
    ],
    regions: [
      // graphite face band that the visor is set into
      { u0: FRONT - 1.12, u1: FRONT + 1.12, y0: 0.034, y1: 0.08, group: G.graphite, offset: -0.0025, groove: GROOVE },
      { ...vis, group: G.visor, offset: -0.0045, groove: { w: 0.003, depth: 0.002 } },
      // flush side covers
      { u0: -0.36, u1: 0.36, y0: 0.014, y1: 0.08, group: G.matte, offset: 0.0006, groove: GROOVE },
      { u0: PI - 0.36, u1: PI + 0.36, y0: 0.014, y1: 0.08, group: G.matte, offset: 0.0006, groove: GROOVE },
      // chin undercut in graphite
      { y0: -0.06, y1: -0.008, group: G.graphite, groove: GROOVE },
    ],
  });
  g.add(mk(geo, SH(M)));
  const inner = loft({
    stations: st.map((s) => ({ ...s, w: s.w - 0.008, d: s.d - 0.008, b: s.b - 0.008 })),
    radial: 48, rings: 12, capTop: { f: 0.02, h: 0.01 }, capBottom: { f: 0.01 },
  });
  g.add(mk(inner, M.lensInner, { cast: false }));
  for (const sx of [-1, 1]) {
    const lens = lathe(filletProfile([[0, 0.004], [0.005, 0.004, 0.002], [0.007, 0.0], [0.009, 0.0, 0.001], [0.009, -0.006]], 3), 28);
    const lm = mk(lens, M.aluDark, { cast: false });
    lm.rotation.x = HP;
    lm.position.set(sx * 0.028, 0.057, 0.093);
    g.add(lm);
  }
  return g;
}

// ---------------------------------------------------------------- arm
/** shoulder roll actuator under the round pitch housing */
export function buildShoulderCap(M, s) {
  const g = new THREE.Group();
  const ra = actuator(M, 0.04, 0.086, 'z', { bolts: 5, bands: [-0.3, 0.3] });
  ra.position.set(s * 0.006, -0.058, 0);
  g.add(ra);
  return g;
}

export function buildUpperArm(M, s) {
  const medial = s > 0 ? PI : 0, lateral = s > 0 ? 0 : PI;
  const geo = loft({
    stations: [
      { y: -0.255, w: 0.036, d: 0.038, b: 0.037, n: 2.5 },
      { y: -0.2, w: 0.041, d: 0.043, b: 0.042, n: 2.5 },
      { y: -0.135, w: 0.045, d: 0.047, b: 0.046, n: 2.6 },
      { y: -0.095, w: 0.045, d: 0.046, b: 0.045, n: 2.7 },
    ],
    radial: 56, rings: 16,
    capTop: { f: 0.03, h: 0.006, k1: 7, k2: 4 },
    capBottom: { f: 0.02, h: 0.006, k1: 6, k2: 4 },
    grooveDark: GD,
    grooves: [{ y: -0.215, w: 0.0034, depth: 0.0026 }],
    regions: [
      { u0: medial - 0.95, u1: medial + 0.95, y0: -0.21, y1: -0.1, group: G.fabric, offset: 0.003, groove: GROOVE },
      { u0: lateral - 0.6, u1: lateral + 0.6, y0: -0.195, y1: -0.125, group: G.matte, offset: -0.0025, groove: GROOVE },
      { y0: -0.4, y1: -0.215, group: G.graphite },
    ],
  });
  return mk(geo, SH(M));
}

export function buildForearm(M, s) {
  const medial = s > 0 ? PI : 0, lateral = s > 0 ? 0 : PI;
  const geo = loft({
    stations: [
      { y: -0.236, w: 0.026, d: 0.029, b: 0.029, n: 2.7 },
      { y: -0.17, w: 0.031, d: 0.034, b: 0.034, n: 2.7 },
      { y: -0.09, w: 0.04, d: 0.042, b: 0.044, n: 2.6 },
      { y: -0.035, w: 0.041, d: 0.042, b: 0.046, n: 2.5 },
    ],
    radial: 56, rings: 18,
    capTop: { f: 0.026, h: 0.01, k1: 8, k2: 4 },
    capBottom: { f: 0.01, h: 0, k1: 4, k2: 3 },
    capGroupBottom: G.graphite,
    grooveDark: GD,
    grooves: [{ y: -0.2, w: 0.0034, depth: 0.0026 }],
    regions: [
      { u0: medial - 0.95, u1: medial + 0.95, y0: -0.19, y1: -0.055, group: G.fabric, offset: 0.003, groove: GROOVE },
      { u0: lateral - 0.62, u1: lateral + 0.62, y0: -0.175, y1: -0.07, group: G.matte, offset: -0.003, groove: GROOVE },
      { y0: -0.3, y1: -0.2, group: G.graphite },
    ],
  });
  return mk(geo, SH(M));
}

export const FINGERS = [
  { name: 'index', z: 0.0265, len: [0.04, 0.025, 0.022], r: 0.0095 },
  { name: 'middle', z: 0.0088, len: [0.044, 0.028, 0.023], r: 0.0097 },
  { name: 'ring', z: -0.0088, len: [0.041, 0.026, 0.022], r: 0.0093 },
  { name: 'little', z: -0.0262, len: [0.033, 0.021, 0.019], r: 0.0086 },
];
export const THUMB = { len: [0.034, 0.028, 0.024], r: 0.0104 };
export const PALM_LEN = 0.098;

export function buildPalm(M, s) {
  const palmU = s > 0 ? PI : 0;
  const g = new THREE.Group();
  const geo = loft({
    stations: [
      { y: -PALM_LEN + 0.004, w: 0.0155, d: 0.042, b: 0.041, n: 3.2 },
      { y: -0.06, w: 0.0175, d: 0.044, b: 0.042, n: 3.0 },
      { y: -0.025, w: 0.0165, d: 0.041, b: 0.037, n: 2.8 },
      { y: -0.008, w: 0.015, d: 0.033, b: 0.031, n: 2.6 },
    ],
    radial: 64, rings: 14,
    capBottom: { f: 0.009, h: 0, k1: 5, k2: 3 },
    capTop: { f: 0.008, h: 0, k1: 4, k2: 2 },
    capGroupBottom: G.graphite,
    grooveDark: GD,
    regions: [{ u0: palmU - 1.25, u1: palmU + 1.25, group: G.graphite, groove: { w: 0.0026, depth: 0.0018 } }],
    grooves: [{ y: -0.07, w: 0.0026, depth: 0.0018, u0: (palmU + PI) - 1.3, u1: (palmU + PI) + 1.3 }],
  });
  g.add(mk(geo, SH(M)));
  // knuckle housing across the finger bases
  const kh = loft({
    stations: [{ y: -0.038, w: 0.0105, d: 0.0105, b: 0.0105, n: 2.6 }, { y: 0.038, w: 0.0105, d: 0.0105, b: 0.0105, n: 2.6 }],
    radial: 28, rings: 2, capTop: { f: 0.006, h: 0, k1: 4, k2: 2 }, capBottom: { f: 0.006, h: 0, k1: 4, k2: 2 },
  });
  const km = mk(kh, M.graphite);
  km.rotation.x = HP; km.position.set(s * 0.003, -PALM_LEN + 0.002, 0);
  g.add(km);
  return g;
}

export function buildPhalanx(M, s, len, r, distal) {
  const palmU = s > 0 ? PI : 0;
  const g = new THREE.Group();
  const geo = loft({
    stations: [
      { y: -len + 0.002, w: r * 0.84, d: r * 0.86, b: r * 0.86, n: 2.4 },
      { y: -len * 0.5, w: r * 0.92, d: r * 0.95, b: r * 0.95, n: 2.5 },
      { y: -0.004, w: r, d: r * 1.0, b: r * 1.0, n: 2.5 },
    ],
    radial: 20, rings: 6,
    capBottom: distal ? { f: r * 0.7, h: r * 0.35, k1: 6, k2: 4 } : { f: r * 0.35, h: 0.0005, k1: 4, k2: 2 },
    capTop: { f: r * 0.35, h: 0, k1: 3, k2: 2 },
    regions: distal
      ? [{ u0: palmU - 1.35, u1: palmU + 1.35, y0: -1, y1: -0.006, group: G.rubber, offset: 0.0006, groove: { w: 0.0015, depth: 0.0008 } }]
      : [{ u0: palmU - 1.1, u1: palmU + 1.1, y0: -len + 0.006, y1: -0.008, group: G.rubber, offset: 0.0007 }],
    capGroupBottom: distal ? G.rubber : undefined,
  });
  g.add(mk(geo, SH(M)));
  g.add(pin(M, r * 0.8, r * 1.9, 'z'));
  return g;
}

// ---------------------------------------------------------------- leg
export function buildThigh(M, s) {
  const lateral = s > 0 ? 0 : PI, medial = s > 0 ? PI : 0;
  // crisp vertical crease down the front of the thigh
  const crease = (u, y) => {
    const du = Math.abs(wrapD(u, FRONT - s * 0.15));
    const win = smooth(-0.33, -0.29, y) * (1 - smooth(-0.1, -0.06, y));
    return 0.0045 * Math.max(0, 1 - du / 0.55) * win;
  };
  const geo = loft({
    stations: [
      { y: -0.375, w: 0.047, d: 0.05, b: 0.046, n: 2.5 },
      { y: -0.33, w: 0.053, d: 0.06, b: 0.052, n: 2.5, z: 0.004 },
      { y: -0.22, w: 0.064, d: 0.076, b: 0.064, n: 2.6, z: 0.01 },
      { y: -0.11, w: 0.07, d: 0.08, b: 0.074, n: 2.6, x: s * 0.004, z: 0.008 },
      { y: -0.06, w: 0.07, d: 0.075, b: 0.075, n: 2.6, x: s * 0.006, z: 0.002 },
    ],
    radial: 52, rings: 16, extraU: [FRONT - s * 0.15],
    capTop: { f: 0.034, h: 0.012, k1: 8, k2: 4 },
    capBottom: { f: 0.018, h: 0, k1: 5, k2: 3 },
    capGroupBottom: G.graphite,
    grooveDark: GD, bulge: crease,
    grooves: [{ y: -0.335, w: 0.0036, depth: 0.003 }],
    regions: [
      { u0: lateral - 0.55, u1: lateral + 0.55, y0: -0.3, y1: -0.11, group: G.matte, offset: -0.003, groove: GROOVE },
      { u0: medial - 0.85, u1: medial + 0.85, y0: -0.31, y1: -0.07, group: G.fabric, offset: 0.002, groove: GROOVE },
      { y0: -0.5, y1: -0.335, group: G.graphite },
    ],
  });
  return mk(geo, SH(M));
}

export function buildShin(M, s) {
  const geo = loft({
    stations: [
      { y: -0.33, w: 0.034, d: 0.037, b: 0.04, n: 2.5 },
      { y: -0.27, w: 0.038, d: 0.041, b: 0.047, n: 2.5 },
      { y: -0.18, w: 0.046, d: 0.048, b: 0.064, n: 2.6 },
      { y: -0.1, w: 0.051, d: 0.051, b: 0.072, n: 2.6 },
      { y: -0.05, w: 0.048, d: 0.05, b: 0.058, n: 2.6 },
    ],
    radial: 56, rings: 18,
    capTop: { f: 0.026, h: 0.006, k1: 7, k2: 4 },
    capBottom: { f: 0.014, h: 0, k1: 4, k2: 3 },
    capGroupTop: G.graphite, capGroupBottom: G.graphite,
    grooveDark: GD,
    grooves: [{ y: -0.285, w: 0.0036, depth: 0.003 }],
    regions: [
      // shin guard
      { u0: FRONT - 1.05, u1: FRONT + 1.05, y0: -0.275, y1: -0.045, group: G.satin, offset: 0.006, groove: GROOVE },
      // calf pad and the back of the knee
      { u0: BACK - 0.95, u1: BACK + 0.95, y0: -0.26, y1: -0.13, group: G.fabric, offset: 0.002, groove: GROOVE },
      { u0: BACK - 1.3, u1: BACK + 1.3, y0: -0.13, y1: 0.0, group: G.graphite, groove: GROOVE },
      { y0: -0.5, y1: -0.285, group: G.graphite },
    ],
  });
  return mk(geo, SH(M));
}

export function buildKneeCap(M) {
  const geo = loft({
    stations: [
      { y: -0.045, w: 0.036, d: 0.02, b: 0.004, n: 2.8 },
      { y: 0.0, w: 0.042, d: 0.024, b: 0.004, n: 3.0 },
      { y: 0.035, w: 0.036, d: 0.02, b: 0.004, n: 2.8 },
    ],
    radial: 48, rings: 10,
    capTop: { f: 0.012, h: 0.0 }, capBottom: { f: 0.012, h: 0 },
  });
  return mk(geo, M.shellSatin);
}

export const FOOT_HALF_H = 0.024;
export function buildFoot(M, s) {
  // built along y (heel -> toe), then rotated so y -> +z. Loft +z (front) maps to -y (down): d = below centre, b = above.
  const g = new THREE.Group();
  const geo = loft({
    stations: [
      { y: -0.065, w: 0.036, d: FOOT_HALF_H, b: 0.03, n: 4.2, x: s * 0.002 },
      { y: -0.025, w: 0.041, d: FOOT_HALF_H, b: 0.034, n: 4.4 },
      { y: 0.04, w: 0.045, d: FOOT_HALF_H, b: 0.026, n: 4.6, x: -s * 0.002 },
      { y: 0.1, w: 0.047, d: FOOT_HALF_H, b: 0.016, n: 4.8, x: -s * 0.004 },
      { y: 0.145, w: 0.044, d: FOOT_HALF_H, b: 0.008, n: 4.6, x: -s * 0.005 },
    ],
    radial: 64, rings: 16,
    capTop: { f: 0.012, h: 0.002, k1: 6, k2: 3, m: 2.4 },
    capBottom: { f: 0.016, h: 0.002, k1: 6, k2: 3 },
    grooveDark: GD,
    regions: [
      { group: G.graphite },
      { u0: BACK - 1.0, u1: BACK + 1.0, y0: -0.02, y1: 0.2, group: G.satin, offset: 0.002, groove: GROOVE },
      { u0: FRONT - 1.12, u1: FRONT + 1.12, group: G.rubber, groove: { w: 0.003, depth: 0.0025 } },
    ],
    capGroupTop: G.graphite,
    capGroupBottom: G.rubber,
  });
  const m = mk(geo, SH(M));
  m.rotation.x = HP;
  g.add(m);
  return g;
}
