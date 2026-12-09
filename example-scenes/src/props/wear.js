// Wear and seeded placement, shared by every prop.
import * as THREE from 'three';
import { rng } from '../stage/rng.js';

const texCache = new Map();
/** Roughness map with scuffs (glossier streaks) and dust (matte patches). amount 0..1. Seeded, tileable enough. */
export function wearMap(seed = 1, amount = 0.5, base = 0.55) {
  const key = seed + ':' + amount + ':' + base;
  if (texCache.has(key)) return texCache.get(key);
  const W = 256, c = document.createElement('canvas'); c.width = c.height = W;
  const g = c.getContext('2d'), r = rng(seed * 7919 + 13);
  const b = Math.round(base * 255); g.fillStyle = `rgb(${b},${b},${b})`; g.fillRect(0, 0, W, W);
  // dust: soft matte blobs, more toward the bottom (v near 0 is the bottom of most props)
  for (let i = 0; i < 40 * amount; i++) {
    const x = r() * W, y = W * (0.4 + 0.6 * r()), rad = 8 + r() * 40, gr = g.createRadialGradient(x, y, 0, x, y, rad);
    gr.addColorStop(0, `rgba(255,255,255,${0.18 * amount})`); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }
  // scuffs: short glossy strokes
  g.lineCap = 'round';
  for (let i = 0; i < 160 * amount; i++) {
    const x = r() * W, y = r() * W, a = r.range(-0.5, 0.5) + (r() < 0.5 ? 0 : Math.PI / 2), l = 4 + r() * 30;
    g.strokeStyle = `rgba(0,0,0,${0.15 + 0.3 * r()})`; g.lineWidth = 0.5 + r() * 2;
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke();
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.NoColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4;
  texCache.set(key, t); return t;
}

const matCache = new Map();
/**
 * A plain coloured material, cached by its options. wear: 0 (new) .. 1 (well used) adds a seeded
 * scuff/dust roughness map. Use for plastic, painted steel, etc.
 */
export function colorMaterial(hex, { roughness = 0.55, metalness = 0, wear = 0, seed = 1, clearcoat = 0 } = {}) {
  const key = [hex, roughness, metalness, wear, seed, clearcoat].join('|');
  if (matCache.has(key)) return matCache.get(key);
  const o = { color: hex, roughness: wear ? 1 : roughness, metalness };
  if (wear) o.roughnessMap = wearMap(seed, wear, roughness);
  const m = clearcoat ? new THREE.MeshPhysicalMaterial({ ...o, clearcoat, clearcoatRoughness: 0.4 }) : new THREE.MeshStandardMaterial(o);
  m.name = 'color:' + hex.toString(16);
  matCache.set(key, m); return m;
}

/** Copy of a material with wear added (roughness map). Cached per (material, amount, seed). */
export function worn(mat, amount = 0.5, seed = 1) {
  const key = mat.uuid + ':' + amount + ':' + seed;
  if (matCache.has(key)) return matCache.get(key);
  const m = mat.clone(); m.roughnessMap = wearMap(seed, amount, m.roughness ?? 0.55); m.roughness = 1;
  matCache.set(key, m); return m;
}

/**
 * Seeded placement: up to n points in the box {x:[a,b], z:[a,b]} at least minDist apart.
 * Returns [{x, z, ry, i}] (ry a random yaw). Same seed, same result.
 */
export function scatter(seed, n, { x = [-1, 1], z = [-1, 1], minDist = 0.2, tries = 30, yaw = Math.PI * 2 } = {}) {
  const r = rng(seed), out = [];
  for (let i = 0; i < n; i++) {
    for (let k = 0; k < tries; k++) {
      const p = { x: r.range(x[0], x[1]), z: r.range(z[0], z[1]), ry: r.range(-yaw / 2, yaw / 2), i };
      if (out.every((q) => Math.hypot(q.x - p.x, q.z - p.z) >= minDist)) { out.push(p); break; }
    }
  }
  return out;
}
