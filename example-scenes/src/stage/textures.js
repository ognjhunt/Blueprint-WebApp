// Procedural canvas textures (seeded). All return THREE textures.
import * as THREE from 'three';
import { rng } from './rng.js';

const cache = new Map();
function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
function tex(c, { srgb = true, repeat = [1, 1], aniso = 8 } = {}) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...repeat); t.anisotropy = aniso;
  return t;
}
function memo(key, f) { if (!cache.has(key)) cache.set(key, f()); return cache.get(key); }

// value noise, tileable
function noiseField(w, h, cells, r) {
  const g = []; for (let i = 0; i < cells * cells; i++) g.push(r());
  const at = (x, y) => g[((y % cells + cells) % cells) * cells + ((x % cells + cells) % cells)];
  return (px, py) => {
    const x = px / w * cells, y = py / h * cells, xi = Math.floor(x), yi = Math.floor(y);
    let fx = x - xi, fy = y - yi; fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
    const a = at(xi, yi), b = at(xi + 1, yi), c = at(xi, yi + 1), d = at(xi + 1, yi + 1);
    return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
  };
}
function fbm(w, h, r, octaves = [[4, 0.5], [8, 0.25], [16, 0.15], [64, 0.1]]) {
  const fs = octaves.map(([c, a]) => [noiseField(w, h, c, r), a]);
  return (x, y) => fs.reduce((s, [f, a]) => s + f(x, y) * a, 0);
}
function fill(c, f) {
  const ctx = c.getContext('2d'), img = ctx.createImageData(c.width, c.height), d = img.data;
  for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) {
    const [R, G, B] = f(x, y), i = (y * c.width + x) * 4; d[i] = R; d[i + 1] = G; d[i + 2] = B; d[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0); return ctx;
}

/** Kraft corrugated board: colour + roughness + bump (faint flutes). */
export function cardboard() {
  return memo('cardboard', () => {
    const W = 512, r = rng(11), n = fbm(W, W, r), n2 = fbm(W, W, rng(12), [[32, 0.6], [128, 0.4]]);
    const col = canvas(W, W), bump = canvas(W, W);
    fill(col, (x, y) => {
      const v = n(x, y) * 0.5 + n2(x, y) * 0.25, f = 0.97 + 0.03 * Math.sin(x / W * Math.PI * 2 * 64);
      return [(170 + v * 36) * f, (138 + v * 30) * f, (102 + v * 24) * f];
    });
    fill(bump, (x, y) => { const v = 128 + 50 * Math.sin(x / W * Math.PI * 2 * 64) + (n2(x, y) - 0.5) * 30; return [v, v, v]; });
    return { map: tex(col), bumpMap: tex(bump, { srgb: false }) };
  });
}

/** Light-grey sealed plastic, scuffed: roughness + colour variation. */
export function scuffedPlastic() {
  return memo('plastic', () => {
    const W = 512, r = rng(21), n = fbm(W, W, r), rough = canvas(W, W), ctx = fill(rough, (x, y) => {
      const v = 120 + (n(x, y) - 0.5) * 60; return [v, v, v];
    });
    ctx.globalAlpha = 0.25; ctx.strokeStyle = '#f0f0f0'; ctx.lineWidth = 1;
    for (let i = 0; i < 140; i++) { // fine scratches
      const x = r() * W, y = r() * W, a = r() * Math.PI, l = 10 + r() * 50;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); ctx.stroke();
    }
    return { roughnessMap: tex(rough, { srgb: false }) };
  });
}

/** Brushed metal: stretched streak roughness. */
export function brushed() {
  return memo('brushed', () => {
    const W = 256, H = 256, r = rng(31), rows = []; for (let y = 0; y < H; y++) rows.push(r());
    const c = canvas(W, H); fill(c, (x, y) => { const v = 100 + rows[y] * 50 + r() * 12; return [v, v, v]; });
    return { roughnessMap: tex(c, { srgb: false }) };
  });
}

/** Blank product label with a plain barcode and a coloured band (no text). */
export function label(seed, band = '#7a8f86') {
  return memo('label' + seed + band, () => {
    const r = rng(seed), c = canvas(512, 256), ctx = c.getContext('2d');
    ctx.fillStyle = '#f3f1ea'; ctx.fillRect(0, 0, 512, 256);
    ctx.fillStyle = band; ctx.fillRect(0, 0, 512, 46 + r() * 30);
    ctx.globalAlpha = 0.12; ctx.fillStyle = '#000';
    for (let i = 0; i < 3; i++) ctx.fillRect(40 + r() * 60, 110 + i * 26, 120 + r() * 140, 10); // blank text blocks
    ctx.globalAlpha = 1; ctx.fillStyle = '#1b1b1b';
    let x = 330; while (x < 470) { const w = 1 + Math.floor(r() * 4); ctx.fillRect(x, 120, w, 90); x += w + 1 + Math.floor(r() * 4); }
    return tex(c, { repeat: [1, 1] });
  });
}

/** Shipping label (white, barcode blocks only). */
export function shippingLabel(seed) {
  return memo('ship' + seed, () => {
    const r = rng(seed), c = canvas(256, 384), ctx = c.getContext('2d');
    ctx.fillStyle = '#f7f6f2'; ctx.fillRect(0, 0, 256, 384);
    ctx.strokeStyle = '#222'; ctx.lineWidth = 3; ctx.strokeRect(10, 10, 236, 364);
    ctx.fillStyle = 'rgba(0,0,0,0.18)'; for (let i = 0; i < 5; i++) ctx.fillRect(24, 30 + i * 18, 80 + r() * 110, 8);
    ctx.fillStyle = '#151515';
    for (const [y0, h] of [[150, 90], [270, 70]]) { let x = 24; while (x < 232) { const w = 1 + Math.floor(r() * 4); ctx.fillRect(x, y0, w, h); x += w + 1 + Math.floor(r() * 3); } }
    return tex(c);
  });
}

/** Packing tape (tan, glossy, faint stripes). */
export function tape() {
  return memo('tape', () => {
    const c = canvas(64, 256); fill(c, (x, y) => { const v = Math.sin(x * 0.9) * 4; return [196 + v, 164 + v, 118 + v]; });
    return tex(c);
  });
}

/** Worn floor-marking tape (alpha + colour). */
export function floorTape(color = [214, 176, 52]) {
  return memo('ftape' + color, () => {
    const W = 64, H = 1024, r = rng(41), n = fbm(W, H, r, [[8, 0.6], [32, 0.4]]), c = canvas(W, H), a = canvas(W, H);
    fill(c, (x, y) => { const v = 0.85 + n(x, y) * 0.25; return color.map((k) => k * v); });
    fill(a, (x, y) => { const v = n(x * 3, y) > 0.78 ? 60 : 255; return [v, v, v]; });
    return { map: tex(c), alphaMap: tex(a, { srgb: false }) };
  });
}

/** Insulated wall panel: vertical ribs, faint dirt. */
export function wallPanel() {
  return memo('wall', () => {
    const W = 512, r = rng(51), n = fbm(W, W, r), c = canvas(W, W);
    fill(c, (x, y) => { const rib = (x % 64) < 4 ? -14 : 0, v = 214 + rib + (n(x, y) - 0.5) * 18 - (y / W) * 10; return [v, v + 1, v + 2]; });
    return tex(c);
  });
}
