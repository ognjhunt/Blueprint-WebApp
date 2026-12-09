// Procedural PBR materials for the generic humanoid. Deterministic (seeded hash), no image files.
import * as THREE from 'three';

function hash(x, y, s) {
  let h = (x * 374761393 + y * 668265263 + s * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}
function vnoise(x, y, s, period) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const P = (a) => ((a % period) + period) % period;
  const a = hash(P(xi), P(yi), s), b = hash(P(xi + 1), P(yi), s), c = hash(P(xi), P(yi + 1), s), d = hash(P(xi + 1), P(yi + 1), s);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
function fbm(x, y, s, period, oct = 4) {
  let a = 0, amp = 0.5, f = 1;
  for (let o = 0; o < oct; o++) { a += amp * vnoise(x * f, y * f, s + o * 17, period * f); amp *= 0.5; f *= 2; }
  return a;
}

function makeCanvas(size) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  return c;
}

// Height field -> normal map texture
function heightToNormal(size, heightFn, strength, repeat) {
  const H = new Float32Array(size * size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) H[y * size + x] = heightFn(x, y);
  const c = makeCanvas(size), ctx = c.getContext('2d'), img = ctx.createImageData(size, size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const l = H[y * size + ((x - 1 + size) % size)], r = H[y * size + ((x + 1) % size)];
    const u = H[((y - 1 + size) % size) * size + x], d = H[((y + 1) % size) * size + x];
    let nx = (l - r) * strength, ny = (u - d) * strength, nz = 1;
    const L = Math.hypot(nx, ny, nz);
    const i = (y * size + x) * 4;
    img.data[i] = (nx / L * 0.5 + 0.5) * 255;
    img.data[i + 1] = (ny / L * 0.5 + 0.5) * 255;
    img.data[i + 2] = (nz / L * 0.5 + 0.5) * 255;
    img.data[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat, repeat);
  t.anisotropy = 8;
  return t;
}
function greyTexture(size, fn, repeat, srgb = false) {
  const c = makeCanvas(size), ctx = c.getContext('2d'), img = ctx.createImageData(size, size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const v = Math.max(0, Math.min(255, fn(x, y) * 255));
    const i = (y * size + x) * 4;
    img.data[i] = img.data[i + 1] = img.data[i + 2] = v; img.data[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat, repeat);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

let cache = null;
export function createMaterials() {
  if (cache) return cache;
  // UVs on lofts are in metres. Fabric: fine twill weave, ~1.2 mm pitch => 256px tile covers 2 cm.
  const N = 256;
  const weave = heightToNormal(N, (x, y) => {
    const p = 16; // pixels per yarn bundle (2x2 basket weave, like ballistic nylon)
    const a = (Math.floor(x / p) + Math.floor(y / p)) % 2;
    const yarnX = 0.5 + 0.5 * Math.cos(((y % p) / p) * Math.PI * 2);
    const yarnY = 0.5 + 0.5 * Math.cos(((x % p) / p) * Math.PI * 2);
    return (a ? yarnX : yarnY) * 0.8 + fbm(x / 16, y / 16, 3, N / 16) * 0.4;
  }, 3.2, 1);
  weave.repeat.set(1 / 0.06, 1 / 0.06);
  // soft-touch plastic: very fine stipple + slow cloudiness in roughness
  const stipple = heightToNormal(N, (x, y) => fbm(x / 3, y / 3, 11, N / 3, 2), 0.35, 1);
  stipple.repeat.set(1 / 0.03, 1 / 0.03);
  const cloudRough = greyTexture(N, (x, y) => 0.82 + 0.18 * fbm(x / 32, y / 32, 5, N / 32), 1);
  cloudRough.repeat.set(1 / 0.25, 1 / 0.25);
  // brushed / turned metal (lathe UV: v along profile) — concentric fine lines
  const turned = greyTexture(N, (x, y) => 0.75 + 0.25 * hash(0, y, 9) * (0.6 + 0.4 * vnoise(x / 40, y, 4, N / 40)), 1);
  turned.repeat.set(1, 6);

  const shell = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#a7a39b'), roughness: 0.42, metalness: 0,
    roughnessMap: cloudRough, normalMap: stipple, normalScale: new THREE.Vector2(0.35, 0.35),
    vertexColors: true, specularIntensity: 0.55, sheen: 0.15, sheenRoughness: 0.8, sheenColor: new THREE.Color('#ffffff'),
  });
  shell.name = 'shell';
  // same shell colour, different finish per panel family
  const shellSatin = shell.clone(); shellSatin.roughness = 0.3; shellSatin.color = new THREE.Color('#aca89f'); shellSatin.name = 'shellSatin';
  const shellMatte = shell.clone(); shellMatte.roughness = 0.62; shellMatte.color = new THREE.Color('#9e9a93'); shellMatte.sheen = 0.3; shellMatte.name = 'shellMatte';
  const graphite = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#2a2c30'), roughness: 0.42, metalness: 0,
    roughnessMap: cloudRough, normalMap: stipple, normalScale: new THREE.Vector2(0.3, 0.3),
    vertexColors: true, specularIntensity: 0.6,
  });
  graphite.name = 'graphite';
  const graphiteMatte = graphite.clone(); graphiteMatte.roughness = 0.7; graphiteMatte.color = new THREE.Color('#303236'); graphiteMatte.name = 'graphiteMatte';
  const fabric = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#36383c'), roughness: 0.9, metalness: 0,
    normalMap: weave, normalScale: new THREE.Vector2(1.0, 1.0), vertexColors: true,
    sheen: 0.6, sheenRoughness: 0.55, sheenColor: new THREE.Color('#9a9ca2'), specularIntensity: 0.3,
  });
  fabric.name = 'fabric';
  const fabricLight = fabric.clone();
  fabricLight.color = new THREE.Color('#7f7c77');
  fabricLight.sheenColor = new THREE.Color('#d8d6d0');
  fabricLight.name = 'fabricLight';
  const alu = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#c6cad0'), metalness: 1, roughness: 0.18, roughnessMap: turned, envMapIntensity: 3.2,
  });
  alu.name = 'alu';
  const aluDark = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#5a5e65'), metalness: 1, roughness: 0.3, roughnessMap: turned, envMapIntensity: 2.2,
  });
  aluDark.name = 'aluDark';
  const rubber = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#1c1d1f'), roughness: 0.88, metalness: 0, vertexColors: true, specularIntensity: 0.4,
    normalMap: stipple, normalScale: new THREE.Vector2(0.6, 0.6),
  });
  rubber.name = 'rubber';
  const visor = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#06080b'), roughness: 0.08, metalness: 0.0,
    clearcoat: 1, clearcoatRoughness: 0.03, specularIntensity: 1, ior: 1.55, envMapIntensity: 1.6,
    transparent: true, opacity: 0.9,
  });
  visor.name = 'visor';
  const lensInner = new THREE.MeshPhysicalMaterial({ color: '#111418', roughness: 0.25, metalness: 0.6 });
  const amber = new THREE.MeshStandardMaterial({ color: '#2a1a08', emissive: new THREE.Color('#ffa634'), emissiveIntensity: 2.2, roughness: 0.3 });
  amber.name = 'amber';
  const amberPaint = new THREE.MeshPhysicalMaterial({ color: '#d98a2b', roughness: 0.45, vertexColors: true });
  amberPaint.name = 'amberPaint';
  const indicator = new THREE.MeshStandardMaterial({ color: '#dfe6ee', emissive: new THREE.Color('#e8f0ff'), emissiveIntensity: 2.0, roughness: 0.2 });
  cache = { shellSatin, shellMatte, graphiteMatte, indicator, shell, graphite, fabric, fabricLight, alu, aluDark, rubber, visor, lensInner, amber, amberPaint };
  return cache;
}
