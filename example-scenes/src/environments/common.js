// Helpers shared by places: cached loaders, PMREM, concrete floor, floor tape.
import * as THREE from 'three';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import * as T from '../stage/textures.js';

export function cached(ctx, key, f) { if (!ctx.cache.has(key)) ctx.cache.set(key, f()); return ctx.cache.get(key); }
export const loadTexture = (ctx, file) => cached(ctx, 'tex:' + file, () => new THREE.TextureLoader().loadAsync(ctx.assets + file));
export const loadHDR = (ctx, file) => cached(ctx, 'hdr:' + file, async () => {
  const t = await new HDRLoader().loadAsync(ctx.assets + file); t.mapping = THREE.EquirectangularReflectionMapping; return t;
});
/** PMREM of an equirect HDR file, cached. */
export const envFromHDR = (ctx, file) => cached(ctx, 'pmrem:' + file, async () => {
  const hdr = await loadHDR(ctx, file), pm = new THREE.PMREMGenerator(ctx.renderer);
  const tex = pm.fromEquirectangular(hdr).texture; pm.dispose(); return tex;
});

/** Sealed grey concrete (Poly Haven smooth_concrete_floor, desaturated). */
export async function concreteFloor(ctx, { size = 40, tint = 0xc4c6c6 } = {}) {
  const [d, n, r] = await Promise.all(['diff', 'nor_gl', 'rough'].map((k) => loadTexture(ctx, `smooth_concrete_floor_${k}_1k.jpg`)));
  const diff = cached(ctx, 'floor:diff', () => {
    const img = d.image, c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
    const g = c.getContext('2d'); g.drawImage(img, 0, 0); const id = g.getImageData(0, 0, c.width, c.height), a = id.data;
    for (let i = 0; i < a.length; i += 4) { const l = 0.3 * a[i] + 0.59 * a[i + 1] + 0.11 * a[i + 2]; a[i] = l * 0.97 + a[i] * 0.08 - 6; a[i + 1] = l * 0.98 + a[i + 1] * 0.08 - 5; a[i + 2] = l + a[i + 2] * 0.08 - 3; }
    g.putImageData(id, 0, 0); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  });
  for (const t of [diff, n, r]) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(size / 2.5, size / 2.5); t.anisotropy = 8; }
  const mat = new THREE.MeshPhysicalMaterial({ color: tint, map: diff, normalMap: n, normalScale: new THREE.Vector2(0.35, 0.35), roughnessMap: r, roughness: 0.62, clearcoat: 0.35, clearcoatRoughness: 0.32 });
  const g = new THREE.PlaneGeometry(size, size); g.rotateX(-Math.PI / 2);
  const m = new THREE.Mesh(g, mat); m.receiveShadow = true; m.name = 'floor';
  return m;
}

export function tapeLine(mat, x0, z0, x1, z1, w = 0.05) {
  const len = Math.hypot(x1 - x0, z1 - z0), g = new THREE.PlaneGeometry(w, len); g.rotateX(-Math.PI / 2);
  const m = new THREE.Mesh(g, mat); m.position.set((x0 + x1) / 2, 0.0012, (z0 + z1) / 2); m.rotation.y = Math.atan2(x1 - x0, z1 - z0);
  m.receiveShadow = true; return m;
}
export function tapeMaterial(rgb) {
  const ft = T.floorTape(rgb);
  return new THREE.MeshStandardMaterial({ map: ft.map, alphaMap: ft.alphaMap, transparent: true, roughness: 0.5, polygonOffset: true, polygonOffsetFactor: -2 });
}

/** A directional key light; the core makes it cast shadows. dir points toward the light. */
export function keyLight(color, intensity, dir, { shadowRadius = 3 } = {}) {
  const l = new THREE.DirectionalLight(color, intensity);
  l.userData.key = true; l.userData.dir = new THREE.Vector3(...dir).normalize(); l.userData.shadowRadius = shadowRadius;
  return l;
}
