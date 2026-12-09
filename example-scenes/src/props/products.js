// Products: bottles, jars, small product boxes. No brands: labels carry colour bands and blank blocks only.
import * as THREE from 'three';
import { materials } from '../stage/materials.js';
import { mesh, rbox, bottleGeometry, capGeometry, jarGeometry } from '../stage/geometry.js';
import { rng } from '../stage/rng.js';

/** Sizes the robots plan with. grip = height of the gripper pads above the base. */
export const ITEM = {
  bottle: { r: 0.035, h: 0.19, grip: 0.197, width: 0.0325, pre: 0.055 },
  jar: { r: 0.037, h: 0.108, grip: 0.112, width: 0.0675, pre: 0.082 },
};

const geoCache = {};
function itemParts(kind, variant = 0) {
  const m = materials(), key = kind + variant;
  if (geoCache[key]) return geoCache[key];
  let parts;
  if (kind === 'bottle') {
    const { r, h } = ITEM.bottle;
    const body = bottleGeometry(r, h);
    const cap = capGeometry(0.0165, 0.024); cap.translate(0, h + 0.008, 0);
    const lab = new THREE.CylinderGeometry(r + 0.0007, r + 0.0007, h * 0.42, 28, 1, true); lab.translate(0, h * 0.36, 0);
    parts = [[body, [m.hdpeWhite, m.hdpeSage, m.petAmber][variant % 3]], [cap, variant % 3 === 2 ? m.capDark : m.capWhite], [lab, [m.labelA, m.labelB, m.labelC][variant % 3]]];
  } else if (kind === 'jar') {
    const { r, h } = ITEM.jar;
    const shell = jarGeometry(r, h);
    const fill = new THREE.CylinderGeometry(r - 0.004, r - 0.004, h * 0.72, 32); fill.translate(0, 0.006 + h * 0.36, 0);
    const lid = new THREE.CylinderGeometry(r - 0.003, r - 0.003, 0.016, 28); lid.translate(0, h + 0.004, 0);
    const lab = new THREE.CylinderGeometry(r + 0.0008, r + 0.0008, h * 0.4, 28, 1, true); lab.translate(0, h * 0.4, 0);
    parts = [[fill, variant % 2 ? m.jarFill2 : m.jarFill], [shell, m.glass], [lid, variant % 2 ? m.lidMetal : m.lidGreen], [lab, variant % 2 ? m.labelC : m.labelB]];
  } else throw new Error('unknown item kind ' + kind);
  return (geoCache[key] = parts);
}

/** One product as a Group (origin at the base centre). kind: 'bottle' | 'jar'. */
export function makeItem(kind, variant = 0) {
  const g = new THREE.Group();
  for (const [geo, mat] of itemParts(kind, variant)) g.add(mesh(geo, mat));
  g.userData.kind = kind; return g;
}

/** Many products as InstancedMeshes: list of {kind, variant, matrix}. One draw call per part. */
export function itemInstances(list) {
  const g = new THREE.Group(), groups = {};
  for (const it of list) (groups[it.kind + ':' + it.variant] ||= []).push(it);
  for (const [k, arr] of Object.entries(groups)) {
    const [kind, variant] = k.split(':');
    for (const [geo, mat] of itemParts(kind, Number(variant))) {
      const im = new THREE.InstancedMesh(geo, mat, arr.length); im.castShadow = true; im.receiveShadow = true;
      arr.forEach((it, i) => im.setMatrixAt(i, it.matrix)); g.add(im);
    }
  }
  return g;
}

/**
 * Fill a tote of inner size (w, d) with a loose grid of upright items. Returns {list, slots, nx, nz}
 * in tote-local space (origin at the tote's bottom centre). skip: [[i,j],...] slots left empty.
 */
export function fillTote(kind, seed, { w = 0.4, d = 0.3, nx = 4, nz = 3, variant = 0, skip = [], tilt = 0.06, floor = 0.008 } = {}) {
  const r = rng(seed), it = ITEM[kind], list = [], slots = [];
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
    const x = (i - (nx - 1) / 2) * (w - 0.03 - it.r * 2) / Math.max(1, nx - 1) + r.range(-0.006, 0.006);
    const z = (j - (nz - 1) / 2) * (d - 0.03 - it.r * 2) / Math.max(1, nz - 1) + r.range(-0.006, 0.006);
    const tilted = r() < 0.5;
    slots.push({ i, j, x, z });
    if (skip.some(([a, b]) => a === i && b === j)) { r(); r(); r(); continue; }
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(tilted ? r.range(-tilt, tilt) : 0, r() * Math.PI * 2, tilted ? r.range(-tilt, tilt) : 0));
    list.push({ kind, variant: variant >= 0 ? variant : Math.floor(r() * 3), matrix: new THREE.Matrix4().compose(new THREE.Vector3(x, floor, z), q, new THREE.Vector3(1, 1, 1)), i, j });
  }
  return { list, slots, nx, nz };
}

// ---- small product boxes (folding cartons) with printed graphics: colour fields and shapes, no text
const printCache = new Map();
function printMaterial(seed) {
  seed = ((seed % 5) + 5) % 5; // five designs, shared materials
  if (printCache.has(seed)) return printCache.get(seed);
  const r = rng(seed * 31 + 7), c = document.createElement('canvas'); c.width = 256; c.height = 256; const g = c.getContext('2d');
  const palettes = [['#e9e4d8', '#2f5d50', '#d9a441'], ['#f2f0ea', '#8c2f39', '#3b3b3b'], ['#dfe7ea', '#1f4e79', '#e07a2e'], ['#f4efe2', '#5b7f3a', '#c9b27a'], ['#ebe6f0', '#4b3b6b', '#9bb0c9']];
  const [bg, a, b] = palettes[seed % palettes.length];
  g.fillStyle = bg; g.fillRect(0, 0, 256, 256);
  g.fillStyle = a; g.fillRect(0, 0, 256, 60 + r() * 60);
  g.fillStyle = b; g.beginPath(); g.arc(80 + r() * 100, 150 + r() * 40, 30 + r() * 30, 0, Math.PI * 2); g.fill();
  g.globalAlpha = 0.25; g.fillStyle = '#000'; for (let i = 0; i < 3; i++) g.fillRect(20, 200 + i * 14, 80 + r() * 120, 6);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const m = new THREE.MeshStandardMaterial({ map: t, roughness: 0.6 }); m.name = 'print' + seed;
  printCache.set(seed, m); return m;
}
/** Small printed product box (paperboard). */
export function productBox({ w = 0.07, h = 0.12, d = 0.04, seed = 1 } = {}) {
  const b = mesh(rbox(w, h, d, 0.0015, 1), printMaterial(seed)); b.position.y = h / 2;
  const g = new THREE.Group(); g.add(b); g.userData.size = { w, h, d }; return g;
}
