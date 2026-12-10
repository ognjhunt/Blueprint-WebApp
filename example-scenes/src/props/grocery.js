// Grocery props: chilled dairy products (cups, tubs, small cartons, bottles), an open-front multideck dairy
// case with price rails and shelf-edge light strips, black stack crates, a crate dolly, an island chest
// freezer with sliding glass lids, a roll cage and an exit sign. No words or brands anywhere: packs carry
// colour fields, stripes and simple shapes only. Origin at the floor or base centre, metres, front +z.
//
// Export notes: every light that should glow in the path-traced render is a real mesh with an emissive
// material and userData.fixture = true. Thin parts (shelves, glass, crate walls, tags) have real thickness.
import * as THREE from 'three';
import { mesh, place, rbox } from '../stage/geometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { rng } from '../stage/rng.js';
import { colorMaterial, wearMap } from './wear.js';

const PI = Math.PI;
const named = (m, n) => { m.name = n; return m; };
const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; };
const tex = (c, srgb = true) => { const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; };

// ------------------------------------------------------------------ product designs (no text)
/** Sleeve palettes: [paper, band, accent, lid]. Accent is the "fruit" shape on the front panel. */
export const DAIRY_PALETTES = [
  ['#f1ece2', '#c23a4a', '#d8536a', '#d9b8c0'], // 0 berry (the cup being restocked)
  ['#efe9d8', '#e0a62a', '#f0c24a', '#d9b356'], // 1 apricot
  ['#eef0ee', '#2d6aa8', '#5d8fc6', '#b9c3cc'], // 2 plain (blue)
  ['#f3efe6', '#5b8a3a', '#86b04e', '#c6cdb8'], // 3 green
  ['#ece6f0', '#6b4a8c', '#8f6bb0', '#c4bccd'], // 4 plum
  ['#f4eee4', '#8a5a34', '#b07a48', '#cdbba6'], // 5 caramel
  ['#e9eef0', '#1f3c5a', '#d9d4c6', '#a9b2ba'], // 6 dark blue / natural
  ['#f6f1e7', '#d0602a', '#e9864a', '#dcc3ae'], // 7 orange
  ['#262a2e', '#c9a24a', '#d8d2c4', '#6a6e72'], // 8 premium dark
  ['#f2f2ee', '#3a9a8c', '#7cc2b4', '#c2cfcc'], // 9 teal
];

const designCache = new Map();
/** Sleeve texture for a cylinder whose u = 0 faces +z: a paper colour, a band, a front panel with a round shape. */
function sleeveTexture(variant, style = 'cup') {
  const key = style + variant;
  if (designCache.has(key)) return designCache.get(key);
  const [paper, band, accent] = DAIRY_PALETTES[variant % DAIRY_PALETTES.length];
  const [c, g] = canvas(256, 128), W = 256, H = 128, r = rng(variant * 13 + (style === 'cup' ? 1 : 7));
  g.fillStyle = paper; g.fillRect(0, 0, W, H);
  // band around the lower third, a thin pinstripe above it
  g.fillStyle = band; g.fillRect(0, H * 0.62, W, H * 0.26);
  g.fillRect(0, H * 0.53, W, H * 0.025);
  // front panel at u = 0 (wraps across both edges)
  const panel = (x0) => {
    g.fillStyle = band; g.globalAlpha = 0.18; g.fillRect(x0 - 34, H * 0.1, 68, H * 0.5); g.globalAlpha = 1;
    g.fillStyle = accent; g.beginPath(); g.arc(x0, H * 0.33, 15 + r() * 4, 0, PI * 2); g.fill();
    g.fillStyle = band; g.beginPath(); g.arc(x0 + 13, H * 0.22, 6, 0, PI * 2); g.fill();
    g.fillStyle = 'rgba(40,40,40,0.55)'; g.fillRect(x0 - 26, H * 0.7, 52, 5); g.fillRect(x0 - 18, H * 0.79, 36, 4); // text-like blocks, unreadable
  };
  panel(0); panel(W);
  // back panel: small grey blocks (the "nutrition panel" area), barcode-ish bars
  g.fillStyle = 'rgba(60,60,60,0.35)'; for (let i = 0; i < 5; i++) g.fillRect(W * 0.42, H * (0.14 + i * 0.07), 40 - i * 4, 3);
  g.fillStyle = 'rgba(20,20,20,0.6)'; for (let i = 0; i < 14; i++) g.fillRect(W * 0.6 + i * 2.2, H * 0.14, i % 3 ? 1 : 1.6, 16);
  const t = tex(c); designCache.set(key, t); return t;
}

/** Printed foil lid (cylinder cap UVs are planar): a coloured disc, a ring and the accent shape. */
function lidTexture(variant) {
  const key = 'lid' + variant;
  if (designCache.has(key)) return designCache.get(key);
  const [paper, band, accent, lid] = DAIRY_PALETTES[variant % DAIRY_PALETTES.length];
  const [c, g] = canvas(64, 64);
  g.fillStyle = lid; g.fillRect(0, 0, 64, 64);
  g.strokeStyle = band; g.lineWidth = 5; g.beginPath(); g.arc(32, 32, 26, 0, PI * 2); g.stroke();
  g.fillStyle = paper; g.beginPath(); g.arc(32, 32, 15, 0, PI * 2); g.fill();
  g.fillStyle = accent; g.beginPath(); g.arc(30, 33, 9, 0, PI * 2); g.fill();
  const t = tex(c); designCache.set(key, t); return t;
}

/** Box print for small cartons: front (+z) panel with a shape, sides in the band colour. */
function cartonTexture(variant) {
  const key = 'carton' + variant;
  if (designCache.has(key)) return designCache.get(key);
  const [paper, band, accent] = DAIRY_PALETTES[variant % DAIRY_PALETTES.length];
  const [c, g] = canvas(128, 128);
  g.fillStyle = paper; g.fillRect(0, 0, 128, 128);
  g.fillStyle = band; g.fillRect(0, 84, 128, 44); g.fillRect(0, 0, 128, 10);
  g.fillStyle = accent; g.beginPath(); g.ellipse(64, 50, 22, 18, 0, 0, PI * 2); g.fill();
  g.fillStyle = 'rgba(40,40,40,0.5)'; g.fillRect(34, 92, 60, 5); g.fillRect(44, 102, 40, 4);
  const t = tex(c); designCache.set(key, t); return t;
}

// ------------------------------------------------------------------ product geometry
/** Sizes: footprint w (x) and d (z), height h, pitch between facings. Origin at the base centre. */
export const DAIRY = {
  cup: { w: 0.074, d: 0.074, h: 0.07, pitch: 0.078, grip: 0.045 },   // 125-150 g yogurt cup
  tub: { w: 0.112, d: 0.112, h: 0.084, pitch: 0.116 },               // 500 g tub
  carton: { w: 0.06, d: 0.042, h: 0.11, pitch: 0.064 },              // 200 ml brick
  bottle: { w: 0.064, d: 0.064, h: 0.15, pitch: 0.068 },             // drinking yogurt
  jug: { w: 0.096, d: 0.096, h: 0.235, pitch: 0.1 },                 // 1 l milk bottle
};

/** Lathe with v = height / h (so a sleeve texture maps by height), u = 0 toward +z. */
function lathe(points, segs, h) {
  const g = new THREE.LatheGeometry(points.map(([x, y]) => new THREE.Vector2(x, y)), segs);
  const p = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) uv.setY(i, THREE.MathUtils.clamp(p.getY(i) / h, 0, 1));
  return g;
}

const partCache = new Map();
const matCache = new Map();
function mat(key, make) { if (!matCache.has(key)) matCache.set(key, make()); return matCache.get(key); }

/** Parts [[geometry, material], ...] of one product kind and variant (cached; shared by all instances). */
export function dairyParts(kind, variant = 0) {
  const key = kind + ':' + variant;
  if (partCache.has(key)) return partCache.get(key);
  const pal = DAIRY_PALETTES[variant % DAIRY_PALETTES.length];
  let parts;
  if (kind === 'cup' || kind === 'tub') {
    const S = DAIRY[kind], R = S.w / 2, h = S.h, rb = kind === 'cup' ? R * 0.74 : R * 0.86;
    const body = lathe([[0, 0], [rb - 0.003, 0], [rb, 0.003], [R - 0.0035, h - 0.006], [R, h - 0.004], [R, h - 0.0012], [R - 0.004, h - 0.0012]], 14, h);
    const lid = new THREE.CylinderGeometry(R - 0.0006, R - 0.0006, 0.0012, 14, 1); lid.translate(0, h - 0.0006, 0);
    const sleeve = mat('sleeve' + kind + variant, () => named(new THREE.MeshPhysicalMaterial({ map: sleeveTexture(variant, kind), roughness: 0.42, clearcoat: 0.3, clearcoatRoughness: 0.4 }), `dairy_${kind}_sleeve_${variant}`));
    const foil = mat('foil' + variant, () => named(new THREE.MeshStandardMaterial({ map: lidTexture(variant), roughness: 0.32, metalness: 0.6 }), `dairy_foil_${variant}`));
    parts = [[body, sleeve], [lid, foil]];
  } else if (kind === 'carton') {
    const S = DAIRY.carton, b = rbox(S.w, S.h, S.d, 0.002, 1); b.translate(0, S.h / 2, 0);
    const straw = new THREE.CylinderGeometry(0.0025, 0.0025, 0.07, 6); straw.rotateZ(0.12); straw.translate(-0.02, S.h * 0.55, -S.d / 2 - 0.003);
    parts = [[b, mat('carton' + variant, () => named(new THREE.MeshStandardMaterial({ map: cartonTexture(variant), roughness: 0.5 }), `dairy_carton_${variant}`))],
      [straw, mat('straw', () => named(new THREE.MeshStandardMaterial({ color: 0xd8d4c8, roughness: 0.5 }), 'dairy_straw'))]];
  } else if (kind === 'bottle' || kind === 'jug') {
    const S = DAIRY[kind], R = S.w / 2;
    const bh = S.h * 0.9, nr = kind === 'jug' ? 0.019 : 0.015, sh = bh * 0.62;
    const prof = [[0, 0], [R - 0.005, 0], [R, 0.005], [R, sh]];
    for (let i = 1; i <= 4; i++) { const a = i / 4; prof.push([R + (nr - R) * (1 - Math.cos(a * PI / 2)), sh + (bh - 0.012 - sh) * Math.sin(a * PI / 2)]); }
    prof.push([nr, bh], [0, bh]);
    const body = lathe(prof, 16, bh);
    const cap = new THREE.CylinderGeometry(nr + 0.0015, nr + 0.0015, 0.018, 16); cap.translate(0, bh + 0.008, 0);
    const lab = new THREE.CylinderGeometry(R + 0.0006, R + 0.0006, S.h * 0.4, 16, 1, true); lab.translate(0, S.h * 0.32, 0);
    const plastic = mat('hdpe' + kind, () => named(new THREE.MeshPhysicalMaterial({ color: kind === 'jug' ? 0xf1efe8 : 0xeeeae0, roughness: 0.34, clearcoat: 0.4, clearcoatRoughness: 0.3 }), `dairy_${kind}_hdpe`));
    const capM = mat('cap' + variant, () => named(new THREE.MeshStandardMaterial({ color: pal[1], roughness: 0.45 }), `dairy_cap_${variant}`));
    const labM = mat('lab' + kind + variant, () => named(new THREE.MeshPhysicalMaterial({ map: sleeveTexture(variant, 'bottle'), roughness: 0.38, clearcoat: 0.4 }), `dairy_${kind}_label_${variant}`));
    parts = [[body, plastic], [cap, capM], [lab, labM]];
  } else throw new Error('unknown dairy kind ' + kind);
  partCache.set(key, parts); return parts;
}

/** One product as a Group (origin at the base centre). */
export function dairyItem(kind, variant = 0) {
  const g = new THREE.Group();
  for (const [geo, m] of dairyParts(kind, variant)) g.add(mesh(geo, m));
  g.userData.kind = kind; return g;
}

/** Many products as InstancedMeshes: list of {kind, variant, matrix}. One draw call per part and variant. */
export function dairyInstances(list, { name = 'dairy' } = {}) {
  const g = new THREE.Group(), groups = {}; g.name = name;
  for (const it of list) (groups[it.kind + ':' + it.variant] ||= []).push(it);
  for (const [k, arr] of Object.entries(groups)) {
    const [kind, variant] = k.split(':');
    for (const [geo, m] of dairyParts(kind, Number(variant))) {
      const im = new THREE.InstancedMesh(geo, m, arr.length); im.castShadow = true; im.receiveShadow = true; im.name = `${name}_${kind}_${variant}`;
      arr.forEach((it, i) => im.setMatrixAt(i, it.matrix)); im.computeBoundingSphere(); g.add(im);
    }
  }
  return g;
}

// ------------------------------------------------------------------ case materials
let CM = null;
/** Materials of the case, crates and fixtures (named for the exporter). */
export function groceryMaterials() {
  if (CM) return CM;
  const perf = (() => { // perforated back panel: grey dots on light grey
    const [c, g] = canvas(128, 128); g.fillStyle = '#c7cacb'; g.fillRect(0, 0, 128, 128); g.fillStyle = '#7e8386';
    for (let y = 4; y < 128; y += 8) for (let x = (y / 8) % 2 ? 8 : 4; x < 128; x += 8) { g.beginPath(); g.arc(x, y, 1.8, 0, PI * 2); g.fill(); }
    const t = tex(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
  })();
  const grille = (() => { // kick-plate vent slots
    const [c, g] = canvas(256, 32); g.fillStyle = '#9da2a5'; g.fillRect(0, 0, 256, 32); g.fillStyle = '#3c4044';
    for (let x = 6; x < 256; x += 10) g.fillRect(x, 8, 5, 16);
    const t = tex(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
  })();
  CM = {
    casePaint: named(new THREE.MeshPhysicalMaterial({ color: 0xd3d6d7, roughness: 1, roughnessMap: wearMap(21, 0.6, 0.4), metalness: 0.1, clearcoat: 0.3, clearcoatRoughness: 0.45 }), 'case_paint_light_grey'),
    caseTrim: named(new THREE.MeshStandardMaterial({ color: 0xa4a9ac, roughness: 0.6, metalness: 0.2 }), 'case_trim_grey'),
    darkMatte: named(new THREE.MeshStandardMaterial({ color: 0x1c1d1f, roughness: 0.75, metalness: 0.1 }), 'dark_matte'),
    perforated: named(new THREE.MeshStandardMaterial({ color: 0xffffff, map: perf, roughness: 0.7, metalness: 0.15 }), 'case_back_perforated'),
    kick: named(new THREE.MeshStandardMaterial({ color: 0xffffff, map: grille, roughness: 0.6, metalness: 0.2 }), 'case_kick_grille'),
    rail: named(new THREE.MeshPhysicalMaterial({ color: 0xeeeeea, roughness: 0.35, clearcoat: 0.4, clearcoatRoughness: 0.3 }), 'price_strip_white'),
    railClear: named(new THREE.MeshPhysicalMaterial({ color: 0xdfe6ea, roughness: 0.12, transmission: 0.85, thickness: 0.002, ior: 1.49 }), 'price_rail_cover'),
    steel: named(new THREE.MeshPhysicalMaterial({ color: 0xb9bec2, metalness: 0.9, roughness: 0.3 }), 'stainless'),
    bumper: named(new THREE.MeshStandardMaterial({ color: 0x80868b, roughness: 0.5, metalness: 0.3 }), 'case_bumper_grey'),
    stripOn: named(new THREE.MeshStandardMaterial({ color: 0xf4f7ff, emissive: 0xe8f0ff, emissiveIntensity: 2.4, roughness: 0.3 }), 'led_strip_on'),
    stripDead: named(new THREE.MeshStandardMaterial({ color: 0x9aa0a6, roughness: 0.35, metalness: 0.1 }), 'led_strip_dead'),
    stripDim: named(new THREE.MeshStandardMaterial({ color: 0xc8d2e0, emissive: 0x9fb0c8, emissiveIntensity: 0.35, roughness: 0.3 }), 'led_strip_flicker_dim'),
    blind: named(new THREE.MeshPhysicalMaterial({ color: 0x9a9fa4, metalness: 0.7, roughness: 0.48, sheen: 0.3 }), 'night_blind_fabric'),
    divider: named(new THREE.MeshPhysicalMaterial({ color: 0xe8eef2, roughness: 0.08, transmission: 0.9, thickness: 0.002, ior: 1.49 }), 'shelf_divider_clear'),
    crate: named(new THREE.MeshPhysicalMaterial({ color: 0x1a1b1d, roughness: 1, roughnessMap: wearMap(5, 0.85, 0.55), clearcoat: 0.05 }), 'crate_black_pp'),
    crateWorn: named(new THREE.MeshPhysicalMaterial({ color: 0x222326, roughness: 1, roughnessMap: wearMap(9, 1, 0.62) }), 'crate_black_pp_worn'),
    dolly: named(new THREE.MeshStandardMaterial({ color: 0x2c3a52, roughness: 1, roughnessMap: wearMap(12, 0.9, 0.5) }), 'dolly_blue_pp'),
    caster: named(new THREE.MeshStandardMaterial({ color: 0x8a8f93, roughness: 0.4, metalness: 0.8 }), 'caster_zinc'),
    rubber: named(new THREE.MeshStandardMaterial({ color: 0x1c1c1d, roughness: 0.85 }), 'rubber'),
    freezerBody: named(new THREE.MeshPhysicalMaterial({ color: 0xd8dadb, roughness: 1, roughnessMap: wearMap(33, 0.7, 0.38), clearcoat: 0.3, clearcoatRoughness: 0.35 }), 'freezer_body_white'),
    freezerInside: named(new THREE.MeshStandardMaterial({ color: 0xc9ccce, roughness: 0.55 }), 'freezer_liner'),
    frost: named(new THREE.MeshStandardMaterial({ color: 0xeef3f6, roughness: 0.9 }), 'frost'),
    glass: named(new THREE.MeshPhysicalMaterial({ color: 0xf2f6f6, roughness: 0.03, transmission: 1, thickness: 0.004, ior: 1.52, specularIntensity: 1 }), 'glass_lid'),
    lidFrame: named(new THREE.MeshPhysicalMaterial({ color: 0x8d9296, metalness: 0.85, roughness: 0.35 }), 'lid_frame_alu'),
    wire: named(new THREE.MeshStandardMaterial({ color: 0xbfc3c6, metalness: 0.85, roughness: 0.35 }), 'wire_zinc'),
    cage: named(new THREE.MeshStandardMaterial({ color: 0x9aa1a6, metalness: 0.8, roughness: 0.45 }), 'roll_cage_zinc'),
    exitFace: (() => {
      const [c, g] = canvas(256, 128); g.fillStyle = '#1f9a4a'; g.fillRect(0, 0, 256, 128);
      g.fillStyle = '#f4fff6'; // pictogram without a figure: an open door and an arrow
      g.fillRect(150, 22, 56, 84); g.fillStyle = '#1f9a4a'; g.fillRect(158, 30, 40, 76);
      g.fillStyle = '#f4fff6'; g.beginPath(); g.moveTo(158, 30); g.lineTo(184, 40); g.lineTo(184, 112); g.lineTo(158, 106); g.closePath(); g.fill();
      g.fillRect(40, 56, 70, 16); g.beginPath(); g.moveTo(30, 64); g.lineTo(62, 36); g.lineTo(62, 92); g.closePath(); g.fill();
      const t = tex(c);
      return named(new THREE.MeshStandardMaterial({ color: 0xffffff, map: t, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 1.6, roughness: 0.3 }), 'exit_sign_face');
    })(),
    panelOn: named(new THREE.MeshStandardMaterial({ color: 0xeef2f8, emissive: 0xe4ecfa, emissiveIntensity: 3.2, roughness: 0.6 }), 'ceiling_light_on'),
    panelDim: named(new THREE.MeshStandardMaterial({ color: 0xe6ecf6, emissive: 0xb8c8e8, emissiveIntensity: 1.0, roughness: 0.6 }), 'ceiling_light_night'),
    panelOff: named(new THREE.MeshStandardMaterial({ color: 0x5c6066, roughness: 0.6 }), 'ceiling_light_off'),
    cardboard: named(new THREE.MeshStandardMaterial({ color: 0x9a7a54, roughness: 0.92 }), 'tray_cardboard'),
  };
  return CM;
}

// ------------------------------------------------------------------ price tags
const tagCache = new Map();
/** Shelf ticket material: white card with a colour stripe and grey blocks (no digits). kind 'empty' = bright out-of-stock tag. */
export function tagMaterial(variant, kind = 'price') {
  const key = kind + variant;
  if (tagCache.has(key)) return tagCache.get(key);
  const [c, g] = canvas(128, 64);
  if (kind === 'empty') { // out-of-stock ticket: white card, red block, grey bars
    g.fillStyle = '#f6f5f1'; g.fillRect(0, 0, 128, 64);
    g.fillStyle = '#c4302a'; g.fillRect(8, 10, 40, 44);
    g.fillStyle = '#f6f5f1'; g.fillRect(16, 29, 24, 6);
    g.fillStyle = '#9a9a96'; g.fillRect(58, 16, 56, 5); g.fillRect(58, 28, 40, 5); g.fillRect(58, 42, 48, 4);
  } else if (kind === 'offer') { // yellow offer tag: a dark block and grey bars, no digits
    g.fillStyle = '#f2c522'; g.fillRect(0, 0, 128, 64);
    g.fillStyle = '#c4302a'; g.fillRect(0, 0, 128, 9);
    g.fillStyle = '#262626'; g.fillRect(66, 18, 52, 32);
    g.fillStyle = '#6e5a12'; g.fillRect(10, 20, 44, 5); g.fillRect(10, 32, 34, 4); g.fillRect(10, 44, 26, 4);
  } else {
    const [, band] = DAIRY_PALETTES[variant % DAIRY_PALETTES.length];
    g.fillStyle = '#f4f3ef'; g.fillRect(0, 0, 128, 64);
    g.fillStyle = band; g.fillRect(0, 0, 10, 64);
    g.fillStyle = '#2a2a2a'; g.fillRect(70, 18, 48, 26); // big price block (blank)
    g.fillStyle = '#9a9a96'; g.fillRect(18, 12, 40, 5); g.fillRect(18, 22, 30, 4); g.fillRect(18, 46, 22, 4);
    for (let i = 0; i < 16; i++) g.fillRect(18 + i * 2.4, 32, i % 3 ? 1 : 1.6, 9);
  }
  const m = named(new THREE.MeshStandardMaterial({ map: tex(c), roughness: 0.55 }), `shelf_tag_${kind}_${variant}`);
  tagCache.set(key, m); return m;
}

// ------------------------------------------------------------------ multideck dairy case
/**
 * Open-front chilled multideck, a run of modules along x, front at z = 0, back toward -z.
 * opts.decks: [{y (deck top), depth}] from the bottom; the first is the base well.
 * Returns { group, fixtures: [meshes], shelves: [{y, front, back, x0, x1, module, level}] }.
 * opts.dead: [[module, level]] strips that are dead; opts.dim: flickering-dim strips; opts.blinds: modules with the night blind down.
 */
export function multideckCase({ modules = 4, width = 1.25, depth = 0.7, height = 2.12, decks, dead = [], dim = [], blinds = [], seed = 1 } = {}) {
  const M = groceryMaterials(), g = new THREE.Group(), fixtures = [], shelves = [];
  decks = decks || [{ y: 0.32, depth: 0.62 }, { y: 0.66, depth: 0.58 }, { y: 0.98, depth: 0.54 }, { y: 1.3, depth: 0.5 }, { y: 1.62, depth: 0.46 }];
  const L = modules * width, x0 = -L / 2, back = -depth + 0.04, canopyY = 1.95;
  const add = (geo, m, x, y, z, o) => { const me = mesh(geo, m, o); place(me, x, y, z); g.add(me); return me; };
  // carcass: kick plate, front panel with bumper, base deck, back panel, top, canopy
  add(rbox(L, 0.16, 0.02, 0.003), M.kick, 0, 0.08, -0.05);
  M.kick.map.repeat.set(L / 0.6, 1);
  add(rbox(L, 0.28, 0.025, 0.004), M.casePaint, 0, 0.30, -0.0125);                       // front panel 0.16..0.44
  add(rbox(L, 0.03, 0.05, 0.01), M.bumper, 0, 0.19, 0.01);                                // kick bumper
  add(rbox(L, 0.025, 0.035, 0.008), M.steel, 0, 0.4475, -0.0125);                         // top trim of the front panel
  add(rbox(L, 0.02, decks[0].depth, 0.003), M.casePaint, 0, decks[0].y - 0.01, -0.025 - decks[0].depth / 2);
  const backH = canopyY - decks[0].y;
  const bp = add(rbox(L, backH, 0.012, 0.002), M.perforated, 0, decks[0].y + backH / 2, back - 0.006);
  M.perforated.map.repeat.set(L / 0.25, backH / 0.25);
  add(rbox(L, 0.16, 0.012, 0.003), M.casePaint, 0, 0.08, -depth + 0.02);                 // back of the plinth
  add(rbox(L, 0.02, depth + 0.06, 0.004), M.casePaint, 0, height - 0.01, -depth / 2 + 0.03); // top
  add(rbox(L, height - canopyY - 0.02, 0.03, 0.006), M.casePaint, 0, (height + canopyY) / 2 - 0.01, 0.015); // canopy fascia
  add(rbox(L, 0.01, 0.16, 0.003), M.caseTrim, 0, canopyY + 0.005, -0.06);           // canopy underside (air-curtain honeycomb)
  add(rbox(L, 0.012, 0.03, 0.003), M.steel, 0, height - 0.06, 0.033);                     // fascia trim
  // canopy light strip, facing down at the front (on)
  const cl = add(rbox(L - 0.04, 0.012, 0.03, 0.004), M.stripOn, 0, canopyY - 0.002, -0.17, { cast: false }); cl.userData.fixture = true; fixtures.push(cl);
  // end panels (thick, black, with a steel edge)
  for (const s of [-1, 1]) {
    const ep = new THREE.Shape(); ep.moveTo(0, 0); ep.lineTo(0, 0.46); ep.lineTo(-0.02, 0.5); ep.lineTo(-0.02, height); ep.lineTo(-depth, height); ep.lineTo(-depth, 0); ep.closePath();
    const eg = new THREE.ExtrudeGeometry(ep, { depth: 0.04, bevelEnabled: true, bevelSize: 0.003, bevelThickness: 0.003, bevelSegments: 1 });
    eg.rotateY(PI / 2); eg.translate(s * (L / 2 + 0.02) - 0.02, 0, 0);
    const em = mesh(eg, M.casePaint); g.add(em);
  }
  // module joints: uprights at the back, shelf brackets
  for (let i = 0; i <= modules; i++) {
    const x = x0 + i * width;
    add(rbox(0.03, backH, 0.03, 0.004), M.caseTrim, x, decks[0].y + backH / 2, back + 0.016);
  }
  const deadKey = new Set(dead.map(([a, b]) => a + ':' + b)), dimKey = new Set(dim.map(([a, b]) => a + ':' + b));
  for (let i = 0; i < modules; i++) {
    const mx0 = x0 + i * width, mx1 = mx0 + width, cx = (mx0 + mx1) / 2;
    shelves.push({ y: decks[0].y, front: -0.03, back: back, x0: mx0 + 0.012, x1: mx1 - 0.012, module: i, level: 0 });
    for (let k = 1; k < decks.length; k++) {
      const d = decks[k], front = back + d.depth, sw = width - 0.012;
      add(rbox(sw, 0.018, d.depth, 0.003), M.casePaint, cx, d.y - 0.009, back + d.depth / 2);           // shelf sheet (folded, 18 mm)
      add(rbox(sw, 0.012, 0.012, 0.002), M.casePaint, cx, d.y + 0.004, front - 0.008);                   // front up-stand (stops product sliding off)
      add(rbox(sw, 0.03, 0.012, 0.002), M.casePaint, cx, d.y - 0.012, back + 0.006);                     // back up-stand
      for (const s of [-1, 1]) add(rbox(0.012, 0.05, d.depth - 0.04, 0.003), M.caseTrim, cx + s * (sw / 2 - 0.006), d.y - 0.04, back + d.depth / 2 - 0.02); // brackets
      // price strip: white channel on the shelf front
      add(rbox(sw, 0.04, 0.014, 0.003), M.rail, cx, d.y - 0.012, front + 0.007);
      // shelf-edge light strip under the front edge, facing down into the shelf below
      const key = i + ':' + k, strip = add(rbox(sw - 0.06, 0.008, 0.016, 0.003), deadKey.has(key) ? M.stripDead : dimKey.has(key) ? M.stripDim : M.stripOn, cx, d.y - 0.022, front - 0.024, { cast: false });
      if (!deadKey.has(key)) { strip.userData.fixture = true; fixtures.push(strip); }
      shelves.push({ y: d.y, front: front - 0.012, back: back + 0.012, x0: mx0 + 0.012, x1: mx1 - 0.012, module: i, level: k, railZ: front + 0.014 });
    }
    if (blinds.includes(i)) { // night blind pulled down: aluminium-coated fabric, bottom bar hooked on the front trim
      const bh = canopyY - 0.47;
      add(rbox(width - 0.02, bh, 0.0012, 0.0005), M.blind, cx, 0.47 + bh / 2, 0.035);
      add(rbox(width - 0.02, 0.02, 0.012, 0.004), M.steel, cx, 0.47, 0.035);
      for (let r = 0; r < 18; r++) add(rbox(width - 0.02, 0.003, 0.0012, 0.0005), M.caseTrim, cx, 0.5 + r * bh / 18, 0.0365, { cast: false }); // fold creases
    }
    add(rbox(width - 0.02, 0.07, 0.05, 0.01), M.caseTrim, cx, canopyY - 0.04, 0.005); // blind cassette
  }
  return { group: g, fixtures, shelves, decks, length: L, x0, back };
}

/**
 * Stock one shelf: runs of facings of one product, filled from the front ("pulled forward"), some gaps.
 * Returns {list, tags:[{x, variant, kind}]} with world-space matrices relative to the case group.
 */
export function stockShelf(shelf, { seed = 1, kinds = ['cup'], stack = 1, fill = [0.55, 1], gapRate = 0.08, skip = null } = {}) {
  const r = rng(seed), list = [], tags = [];
  let x = shelf.x0 + 0.01;
  while (true) {
    const kind = r.pick(kinds), S = DAIRY[kind], variant = Math.floor(r() * DAIRY_PALETTES.length), n = 2 + Math.floor(r() * 4);
    const runW = n * S.pitch; if (x + runW > shelf.x1 - 0.005) break;
    tags.push({ x: x + Math.min(runW / 2, 0.05), variant, kind: r() < 0.12 ? 'offer' : 'price' });
    const nd = Math.floor((shelf.front - shelf.back) / (S.d + 0.004));
    for (let i = 0; i < n; i++) {
      const cx = x + S.pitch * (i + 0.5);
      if (skip && skip(cx)) continue;
      const frac = fill[0] + (fill[1] - fill[0]) * r();
      let k0 = r() < gapRate ? 1 + Math.floor(r() * 3) : r() < 0.12 ? 1 : 0, k1 = Math.max(k0 + 1, Math.round(nd * frac));
      if (r() < 0.06) k1 = k0; // an empty column
      for (let k = k0; k < k1; k++) for (let s = 0; s < stack; s++) {
        if (s === 1 && r() < 0.15) continue;
        const z = shelf.front - S.d / 2 - 0.004 - k * (S.d + 0.004);
        const yaw = r.range(-0.09, 0.09) + (r() < 0.25 ? r.range(-0.5, 0.5) : 0);
        const lean = s === 1 && r() < 0.12 ? r.range(-0.08, 0.08) : 0; // a top cup sitting crooked on the one below
        const m = new THREE.Matrix4().compose(new THREE.Vector3(cx + r.range(-0.005, 0.005), shelf.y + s * (S.h + 0.001), z + r.range(-0.006, 0.003)),
          new THREE.Quaternion().setFromEuler(new THREE.Euler(lean, yaw, lean * 0.5)), new THREE.Vector3(1, 1, 1));
        list.push({ kind, variant: r() < 0.04 ? (variant + 1 + Math.floor(r() * 3)) % DAIRY_PALETTES.length : variant, matrix: m });
      }
      if (k0 > 0 && r() < 0.6) tags.push({ x: cx, variant, kind: 'empty' });
    }
    x += runW + r.range(0.0, 0.012);
  }
  return { list, tags };
}

/** Price tickets on a shelf rail (thin cards, 1 mm off the rail face). */
export function railTags(shelf, tags) {
  const g = new THREE.Group(), geo = rbox(0.075, 0.034, 0.0008, 0.0003, 1);
  for (const t of tags) {
    const m = mesh(geo, tagMaterial(t.variant, t.kind), { cast: false });
    place(m, t.x, shelf.y - 0.012 + (t.kind === 'offer' ? -0.004 : 0), shelf.railZ + 0.0015 + (t.kind === 'offer' ? 0.0012 : 0), 0, 0, t.kind === 'offer' ? 0.03 : 0);
    g.add(m);
  }
  return g;
}

// ------------------------------------------------------------------ crates, dolly, roll cage
export const CRATE = { w: 0.4, d: 0.6, h: 0.17, wall: 0.006, stackPitch: 0.165, floor: 0.01 };
/** Black stack crate 600 x 400 x 170, open top, solid walls with hand holes and ribs. Long side along z. */
export function stockCrate({ worn = false } = {}) {
  const M = groceryMaterials(), m = worn ? M.crateWorn : M.crate, C = CRATE, t = C.wall, g = new THREE.Group();
  const parts = [];
  const box = (w, h, d, x, y, z, r = 0.002) => { const b = rbox(w, h, d, r, 1); b.translate(x, y, z); parts.push(b.index ? b.toNonIndexed() : b); };
  box(C.w - 0.02, C.floor, C.d - 0.02, 0, C.floor / 2 + 0.004, 0);
  // long walls (z sides) and short walls with a hand hole (two pieces around the hole)
  for (const s of [-1, 1]) {
    box(t, C.h - 0.01, C.d, s * (C.w / 2 - t / 2), C.h / 2 + 0.005, 0);
    box(C.w - 2 * t, C.h - 0.06, t, 0, (C.h - 0.06) / 2 + 0.005, s * (C.d / 2 - t / 2));
    box(0.12, 0.05, t, -0.13, C.h - 0.025, s * (C.d / 2 - t / 2)); box(0.12, 0.05, t, 0.13, C.h - 0.025, s * (C.d / 2 - t / 2));
    box(0.14, 0.014, t, 0, C.h - 0.006, s * (C.d / 2 - t / 2));  // grip bar over the hole
    // outer ribs
    for (let i = -3; i <= 3; i++) box(0.008, C.h - 0.035, 0.007, s * (C.w / 2 + 0.002), (C.h - 0.035) / 2 + 0.01, i * C.d / 7.5);
    box(0.01, 0.012, C.d + 0.008, s * (C.w / 2 + 0.003), C.h - 0.006, 0); // rim lip
    box(C.w + 0.008, 0.012, 0.01, 0, C.h - 0.006, s * (C.d / 2 + 0.003));
    // stacking feet
    box(C.w - 0.04, 0.008, 0.02, 0, 0.004, s * (C.d / 2 - 0.03));
  }
  const geo = mergeGeometries(parts); g.add(mesh(geo, m));
  return g;
}

/** Low four-caster dolly for one 600 x 400 crate stack. Top at 0.14. */
export function crateDolly() {
  const M = groceryMaterials(), g = new THREE.Group(), C = CRATE;
  g.add(place(mesh(rbox(C.w + 0.03, 0.035, C.d + 0.03, 0.008), M.dolly), 0, 0.1225, 0));
  for (const s of [-1, 1]) g.add(place(mesh(rbox(C.w + 0.02, 0.012, 0.012, 0.003), M.dolly), 0, 0.146, s * (C.d / 2 + 0.004))); // locating lip
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const c = new THREE.Group(); place(c, sx * (C.w / 2 - 0.035), 0, sz * (C.d / 2 - 0.05), 0, sx * sz * 0.3, 0);
    c.add(place(mesh(rbox(0.06, 0.006, 0.06, 0.002), M.caster), 0, 0.102, 0));
    for (const s of [-1, 1]) c.add(place(mesh(rbox(0.004, 0.06, 0.03, 0.001), M.caster), s * 0.016, 0.07, -0.008));
    const w = mesh(new THREE.CylinderGeometry(0.038, 0.038, 0.024, 20), M.rubber); w.rotation.z = PI / 2; w.position.set(0, 0.038, -0.012); c.add(w);
    g.add(c);
  }
  return g;
}

/** Fill a crate with cups in a 4 x 7 grid; skip: [[i, j]]. Returns {list, slot(i, j)} in crate-local space. */
export function crateCups(seed, { variant = 0, skip = [] } = {}) {
  const r = rng(seed), C = CRATE, S = DAIRY.cup, list = [], nx = 5, nz = 7;
  const px = (C.w - 2 * C.wall - 0.01) / nx, pz = (C.d - 2 * C.wall - 0.01) / nz;
  const slot = (i, j) => new THREE.Vector3((i - (nx - 1) / 2) * px, C.floor + 0.004, (j - (nz - 1) / 2) * pz);
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
    const yaw = r.range(-0.6, 0.6), jx = r.range(-0.004, 0.004), jz = r.range(-0.004, 0.004);
    if (skip.some(([a, b]) => a === i && b === j)) continue;
    const p = slot(i, j).add(new THREE.Vector3(jx, 0, jz));
    list.push({ kind: 'cup', variant, i, j, matrix: new THREE.Matrix4().compose(p, new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yaw, 0)), new THREE.Vector3(1, 1, 1)) });
  }
  return { list, slot, nx, nz, px, pz };
}

/** Roll cage (dairy roll container), 0.7 x 0.8 x 1.7, mesh sides, two shelves. */
export function rollCage({ seed = 1 } = {}) {
  const M = groceryMaterials(), g = new THREE.Group(), W = 0.7, D = 0.8, H = 1.7;
  const parts = [];
  const bar = (a, b, r = 0.006) => { const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), c = new THREE.CylinderGeometry(r, r, A.distanceTo(B), 6, 1);
    c.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.clone().sub(A).normalize())); c.translate(...A.clone().add(B).multiplyScalar(0.5).toArray()); parts.push(c.toNonIndexed()); };
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) bar([sx * W / 2, 0.14, sz * D / 2], [sx * W / 2, H, sz * D / 2], 0.012);
  for (const sx of [-1, 1]) { // mesh side panels (left, right, back)
    for (let y = 0.2; y < H; y += 0.1) bar([sx * W / 2, y, -D / 2], [sx * W / 2, y, D / 2], 0.003);
    for (let z = -D / 2; z <= D / 2 + 1e-6; z += 0.1) bar([sx * W / 2, 0.14, z], [sx * W / 2, H, z], 0.003);
  }
  for (let y = 0.2; y < H; y += 0.1) bar([-W / 2, y, -D / 2], [W / 2, y, -D / 2], 0.003);
  for (let x = -W / 2; x <= W / 2 + 1e-6; x += 0.1) bar([x, 0.14, -D / 2], [x, H, -D / 2], 0.003);
  for (const y of [0.14, 0.9]) for (let x = -W / 2; x <= W / 2 + 1e-6; x += 0.05) bar([x, y, -D / 2], [x, y, D / 2], 0.003);
  g.add(mesh(mergeGeometries(parts), M.cage));
  g.add(place(mesh(rbox(W + 0.04, 0.05, D + 0.04, 0.01), M.cage), 0, 0.115, 0));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) { const w = mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.03, 16), M.rubber); w.rotation.z = PI / 2; w.position.set(sx * (W / 2 - 0.06), 0.045, sz * (D / 2 - 0.08)); g.add(w); }
  g.userData.shelves = [0.165, 0.925];
  return g;
}

// ------------------------------------------------------------------ chest freezer
/**
 * Island chest freezer with two sliding glass lids (one slid open by `open` 0..1). Long side along x.
 * Returns {group, inside: {x0, x1, z0, z1, floor}}.
 */
export function chestFreezer({ L = 1.86, D = 0.86, H = 0.84, open = 0.42, seed = 1 } = {}) {
  const M = groceryMaterials(), g = new THREE.Group(), wall = 0.08, floor = 0.38;
  const add = (geo, m, x, y, z, o) => { const me = mesh(geo, m, o); place(me, x, y, z); g.add(me); return me; };
  add(rbox(L - 0.06, 0.1, D - 0.06, 0.01), M.darkMatte, 0, 0.05, 0);                 // plinth (recessed)
  for (const s of [-1, 1]) {
    add(rbox(L, H - 0.1, wall, 0.012), M.freezerBody, 0, 0.1 + (H - 0.1) / 2, s * (D / 2 - wall / 2));
    add(rbox(wall, H - 0.1, D - 2 * wall, 0.012), M.freezerBody, s * (L / 2 - wall / 2), 0.1 + (H - 0.1) / 2, 0);
    add(rbox(L + 0.02, 0.04, 0.03, 0.012), M.bumper, 0, 0.42, s * (D / 2 + 0.006));         // bumper rail
  }
  add(rbox(L - 2 * wall, 0.02, D - 2 * wall, 0.004), M.freezerInside, 0, floor, 0);
  // top rim with lid tracks
  for (const s of [-1, 1]) {
    add(rbox(L + 0.01, 0.03, 0.07, 0.008), M.lidFrame, 0, H + 0.015, s * (D / 2 - 0.035));
    add(rbox(0.07, 0.03, D - 0.1, 0.008), M.lidFrame, s * (L / 2 - 0.035), H + 0.015, 0);
  }
  // frost on the liner at the top edge
  for (const s of [-1, 1]) add(rbox(L - 2 * wall, 0.012, 0.006, 0.002), M.frost, 0, H - 0.03, s * (D / 2 - wall - 0.003), { cast: false });
  // contents: boxes and bags in four wire baskets
  const r = rng(seed), list = [];
  const box = rbox(1, 1, 1, 0.02, 1);
  const colors = [0x2e5a8a, 0xc8a23a, 0x8a2e3a, 0xe8e2d4, 0x3a7a4a, 0x5a3a7a, 0xd27a2a];
  const mats = colors.map((c, i) => named(new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.35, clearcoat: 0.6, clearcoatRoughness: 0.25 }), `frozen_pack_${i}`));
  const byMat = mats.map(() => []);
  for (let b = 0; b < 4; b++) {
    const bx = -L / 2 + wall + (b + 0.5) * (L - 2 * wall) / 4, c = Math.floor(r() * colors.length);
    for (let n = 0; n < 14; n++) {
      const sx = r.range(0.12, 0.2), sy = r.range(0.03, 0.06), sz = r.range(0.1, 0.18), ci = r() < 0.75 ? c : Math.floor(r() * colors.length);
      const m4 = new THREE.Matrix4().compose(new THREE.Vector3(bx + r.range(-0.1, 0.1), floor + 0.02 + sy / 2 + r.range(0, 0.22), r.range(-0.25, 0.25)),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(r.range(-0.3, 0.3), r.range(-0.6, 0.6), r.range(-0.3, 0.3))), new THREE.Vector3(sx, sy, sz));
      byMat[ci].push(m4);
    }
    // basket dividers (wire grid planes, real thickness)
    add(rbox(0.006, 0.3, D - 2 * wall - 0.02, 0.002), M.wire, -L / 2 + wall + b * (L - 2 * wall) / 4, floor + 0.16, 0);
  }
  byMat.forEach((arr, i) => { if (!arr.length) return; const im = new THREE.InstancedMesh(box, mats[i], arr.length); arr.forEach((m4, k) => im.setMatrixAt(k, m4)); im.castShadow = im.receiveShadow = true; im.name = 'frozen_packs_' + i; g.add(im); });
  // sliding lids: two panes on separate tracks, 4 mm glass in alu frames; the back pane slides over the front one
  const paneL = L / 2 + 0.05;
  const pane = (x, y) => {
    const p = new THREE.Group(); place(p, x, y, 0);
    p.add(mesh(rbox(paneL - 0.04, 0.004, D - 0.08, 0.001), M.glass, { cast: false }));
    for (const s of [-1, 1]) { p.add(place(mesh(rbox(paneL, 0.016, 0.025, 0.004), M.lidFrame), 0, 0, s * (D / 2 - 0.045))); p.add(place(mesh(rbox(0.025, 0.016, D - 0.09, 0.004), M.lidFrame), s * (paneL / 2 - 0.0125), 0, 0)); }
    p.add(place(mesh(rbox(0.02, 0.012, 0.22, 0.004), M.bumper), 0, 0.012, 0)); // pull handle
    g.add(p); return p;
  };
  pane(-L / 4 + 0.02 - open * 0.0, H + 0.036);
  pane(L / 4 - 0.02 - open * (L / 2 - 0.06), H + 0.056);
  return { group: g, inside: { x0: -L / 2 + wall, x1: L / 2 - wall, z0: -D / 2 + wall, z1: D / 2 - wall, floor }, height: H };
}

// ------------------------------------------------------------------ fixtures
/** Exit sign: housing with an emissive green face (door and arrow pictogram, no figure). Faces +z. */
export function exitSign() {
  const M = groceryMaterials(), g = new THREE.Group();
  g.add(place(mesh(rbox(0.38, 0.2, 0.05, 0.008), M.darkMatte), 0, 0, 0));
  const f = mesh(rbox(0.34, 0.16, 0.004, 0.001), M.exitFace, { cast: false }); place(f, 0, 0, 0.026); f.userData.fixture = true; g.add(f);
  g.userData.face = f;
  return g;
}

/** Linear pendant light, 1.5 m, hung on two wires. on: emissive diffuser (fixture). */
export function linearPendant({ on = false, dim = false, len = 1.5, drop = 0.6 } = {}) {
  const M = groceryMaterials(), g = new THREE.Group();
  g.add(place(mesh(rbox(len, 0.06, 0.08, 0.01), M.caseTrim), 0, 0, 0));
  const d = mesh(rbox(len - 0.02, 0.01, 0.06, 0.003), on ? M.panelOn : dim ? M.panelDim : M.panelOff, { cast: false }); place(d, 0, -0.032, 0); if (on || dim) d.userData.fixture = true; g.add(d);
  for (const s of [-1, 1]) g.add(place(mesh(new THREE.CylinderGeometry(0.0015, 0.0015, drop, 4), M.wire, { cast: false }), s * (len / 2 - 0.1), drop / 2 + 0.03, 0));
  g.userData.diffuser = d;
  return g;
}

/** A torn cardboard shrink tray (the cups came in it), lying flat or tilted. */
export function cardboardTray({ w = 0.3, d = 0.22, h = 0.035 } = {}) {
  const M = groceryMaterials(), g = new THREE.Group(), t = 0.003;
  g.add(place(mesh(rbox(w, t, d, 0.001), M.cardboard), 0, t / 2, 0));
  for (const s of [-1, 1]) { g.add(place(mesh(rbox(w, h, t, 0.001), M.cardboard), 0, h / 2, s * (d / 2 - t / 2))); g.add(place(mesh(rbox(t, h * 0.6, d - 0.02, 0.001), M.cardboard), s * (w / 2 - t / 2), h * 0.3, 0)); }
  return g;
}


