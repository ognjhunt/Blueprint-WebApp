/**
 * Terry towels as solid cloth sheets whose vertices are moved each frame (userData.deforms = true).
 *
 * A TowelSheet is a grid of material points (u along the length W, v along the width D), with a top and a
 * bottom face `th` apart and a rim joining them. Its shape is computed by small geometric models, each a
 * pure function of its inputs, which can be chained:
 *
 *   flat(out, {x0, z0, top, rumple})        spread on a surface, seeded rumples of height `rumple`
 *   fold(inp, out, o)                       a fold with a rounded bend: one end stays flat, a held end is
 *                                           carried; the cloth lies flat to a contact line, wraps an arc of
 *                                           radius R and runs straight to the held end (see drapeSolve)
 *   carry(inp, out, o)                      a folded bundle held at one edge, drooping, landing on a support
 *   rope(inp, out, o)                       a towel drawn out by one corner: hanging below the hand, the rest
 *                                           lying along a trail (over a rim, into a pile)
 *   turn(inp, out, o)                       a towel lying flat, turned about one corner (squaring it up)
 *
 * Every array is world positions, 3 floats per vertex, top face first.
 */
import * as THREE from 'three';
import { rng } from '../stage/rng.js';
import { clamp, smooth, lerp } from '../stage/timeline.js';

/** Common sizes (m): economy hotel bath towel 22 x 44 in, hand towel 16 x 27 in, washcloth 13 x 13 in. */
export const TOWEL = { bath: { W: 1.12, D: 0.56 }, hand: { W: 0.69, D: 0.41 }, wash: { W: 0.33, D: 0.33 } };

const TAU = Math.PI * 2;

/** Terry cloth: off-white, matte, sheen, loop texture from a tiled normal map (metres per tile: tile). */
export function terryMaterial({ normalMap = null, color = 0xeeece6, tile = 0.05, normalScale = 0.9, sheen = 0.9 } = {}) {
  const o = { color, roughness: 0.93, metalness: 0, sheen, sheenColor: new THREE.Color(0xffffff), sheenRoughness: 0.55, side: THREE.FrontSide };
  if (normalMap) {
    const n = normalMap.clone(); n.wrapS = n.wrapT = THREE.RepeatWrapping; n.repeat.set(1, 1); n.anisotropy = 8; n.needsUpdate = true;
    o.normalMap = n; o.normalScale = new THREE.Vector2(normalScale, normalScale);
  }
  const m = new THREE.MeshPhysicalMaterial(o); m.name = 'terry'; m.userData.tile = tile; return m;
}

// ------------------------------------------------------------------ drape solver (2D)
// Coordinates: e along the fold direction, measured from the fixed end (which lies at e = 0, s = 0);
// y up from the support. Material coordinate s runs from the fixed end (0) to the held end (Ls).
// Shape: flat for s < a, then an arc of radius R from the contact point (a, 0) turning up and back,
// then a straight run to the held end H. a is found so that the length matches.

function arcLine(c, He, Hy, R, o) {
  const dx = He - c, dy = Hy - R, L2 = dx * dx + dy * dy;
  if (L2 <= R * R * 1.000001) { // held end on or inside the circle: end the arc at H
    const th = Math.atan2(dy, dx); let phi = th + Math.PI / 2; phi = ((phi % TAU) + TAU) % TAU; if (phi > TAU - 0.05) phi = 0;
    if (o) { o.th = th; o.phi = phi; o.Tx = c + R * Math.cos(th); o.Ty = R + R * Math.sin(th); o.tx = -Math.sin(th); o.ty = Math.cos(th); o.line = 0; }
    return R * phi;
  }
  const L = Math.sqrt(L2), al = Math.atan2(dy, dx), be = Math.acos(R / L);
  let th = al - be, Tx = c + R * Math.cos(th), Ty = R + R * Math.sin(th), tx = -Math.sin(th), ty = Math.cos(th);
  if ((He - Tx) * tx + (Hy - Ty) * ty < 0) { th = al + be; Tx = c + R * Math.cos(th); Ty = R + R * Math.sin(th); tx = -Math.sin(th); ty = Math.cos(th); }
  let phi = th + Math.PI / 2; phi = ((phi % TAU) + TAU) % TAU; if (phi > TAU - 0.05) phi = 0;
  const line = Math.sqrt(L2 - R * R);
  if (o) { o.th = th; o.phi = phi; o.Tx = Tx; o.Ty = Ty; o.tx = tx; o.ty = ty; o.line = line; }
  return R * phi + line;
}

/** Solve the drape for held end (He, Hy), cloth length Ls, bend radius R. Returns a solution object. */
export function drapeSolve(Ls, He, Hy, R, sol = {}) {
  Hy = Math.max(0, Hy);
  const Re = Math.max(0.0012, Math.min(R, Hy * 0.5 + 0.0004));
  sol.Ls = Ls; sol.R = Re; sol.He = He; sol.Hy = Hy;
  if (Hy < 1e-5 && He >= Ls - 1e-5) { sol.a = Ls; sol.flat = true; return sol; } // lying flat
  sol.flat = false; sol.shift = 0;
  const g = (a) => (Ls - a) - arcLine(a, He, Hy, Re, null);
  let lo = 0, hi = Ls;
  if (g(0) <= 0) { // out of reach: the fixed end slides toward the held end
    let s0 = 0, s1 = Math.max(0, He);
    for (let i = 0; i < 30; i++) { const m = (s0 + s1) / 2; if (Ls - arcLine(0, He - m, Hy, Re, null) > 0) s1 = m; else s0 = m; }
    sol.shift = s1; sol.a = 0; arcLine(0, He - s1, Hy, Re, sol); return sol;
  }
  for (let i = 0; i < 34; i++) { const m = (lo + hi) / 2; if (g(m) > 0) lo = m; else hi = m; }
  sol.a = hi; arcLine(hi, He, Hy, Re, sol);
  return sol;
}

/** Point at material coordinate s on a solved drape: writes [e, y, ne, ny] (position, unit normal). */
export function drapeAt(sol, s, out) {
  if (sol.flat || s <= sol.a) { out[0] = s + (sol.shift || 0); out[1] = 0; out[2] = 0; out[3] = 1; return out; }
  const R = sol.R, d = s - sol.a, sh = sol.shift || 0;
  if (d <= R * sol.phi) {
    const ang = -Math.PI / 2 + d / R, cx = sol.a, cy = R, px = cx + R * Math.cos(ang), py = cy + R * Math.sin(ang);
    out[0] = px + sh; out[1] = py; out[2] = (cx - px) / R; out[3] = (cy - py) / R; return out;
  }
  const l = d - R * sol.phi;
  out[0] = sol.Tx + sol.tx * l + sh; out[1] = sol.Ty + sol.ty * l; out[2] = -sol.ty; out[3] = sol.tx; return out;
}

// ------------------------------------------------------------------ the sheet
export class TowelSheet {
  /**
   * @param {object} o  W, D (m); nu, nv grid; th thickness; seed (rumples, jitter)
   */
  constructor({ W = 0.69, D = 0.41, nu = 46, nv = 28, th = 0.004, seed = 1, tile = 0.05 } = {}) {
    Object.assign(this, { W, D, nu, nv, th, seed });
    const N = nu * nv, n = 2 * N; this.N = N; this.count = n;
    this.U = new Float32Array(n); this.V = new Float32Array(n); this.Lr = new Uint8Array(n); this.I = new Uint16Array(n); this.J = new Uint16Array(n);
    for (let l = 0; l < 2; l++) for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      const k = (1 - l) * N + j * nu + i; // top face (l = 1) first
      this.U[k] = (i / (nu - 1)) * W; this.V[k] = (j / (nv - 1)) * D; this.Lr[k] = l; this.I[k] = i; this.J[k] = j;
    }
    // rumple field per grid node in [0, 1]: elongated ridges plus lifted, curling edges; and in-plane jitter
    const r = rng(seed * 131 + 7), ridges = [];
    const nr = Math.round(10 + 8 * W * D / 0.28);
    for (let q = 0; q < nr; q++) ridges.push({ cu: r() * W, cv: r() * D, a: r() * Math.PI, len: r.range(0.08, 0.3), wid: r.range(0.02, 0.05), h: r.range(0.35, 1) });
    const wav = [r.range(6, 14), r.range(6, 14), r() * 9, r() * 9, r.range(15, 25), r() * 9];
    const edgeN = [r() * 9, r() * 9, r() * 9, r() * 9], jit = [r() * 9, r() * 9, r() * 9, r() * 9];
    this.rum = new Float32Array(N); this.jx = new Float32Array(N); this.jz = new Float32Array(N); this.tf = new Float32Array(N);
    let mx = 0;
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      const u = (i / (nu - 1)) * W, v = (j / (nv - 1)) * D; let h = 0;
      for (const g of ridges) {
        const du = u - g.cu, dv = v - g.cv, ca = Math.cos(g.a), sa = Math.sin(g.a), p = du * ca + dv * sa, q = -du * sa + dv * ca;
        h += g.h * Math.exp(-(p * p) / (g.len * g.len) - (q * q) / (g.wid * g.wid));
      }
      h += 0.35 * (1 + Math.sin(u * wav[0] + wav[2]) * Math.sin(v * wav[1] + wav[3])) + 0.12 * (1 + Math.sin((u - v) * wav[4] + wav[5]));
      const dE = Math.min(u, W - u, v, D - v), side = u < W / 2 ? (v < D / 2 ? 0 : 1) : (v < D / 2 ? 2 : 3);
      h += 0.8 * Math.exp(-dE / 0.02) * (0.5 + 0.5 * Math.sin(u * 23 + v * 17 + edgeN[side]));
      this.rum[j * nu + i] = h; mx = Math.max(mx, h);
      const band = W > 0.3 ? Math.max(Math.exp(-(((u - 0.05) / 0.012) ** 4)), Math.exp(-(((W - u - 0.05) / 0.012) ** 4))) : 0;
      this.tf[j * nu + i] = 1 + 0.6 * Math.exp(-((dE / 0.007) ** 2)) - 0.3 * band;
      this.jx[j * nu + i] = 0.003 * Math.sin(v * 9 + jit[0]) + 0.0015 * Math.sin(u * 13 + v * 5 + jit[1]);
      this.jz[j * nu + i] = 0.003 * Math.sin(u * 7 + jit[2]) + 0.0015 * Math.sin(v * 15 + u * 4 + jit[3]);
    }
    { const sorted = Array.from(this.rum).sort((a, b) => a - b), p95 = sorted[Math.floor(N * 0.95)] || 1, lo = sorted[0];
      for (let i = 0; i < N; i++) this.rum[i] = Math.min(1.15, (this.rum[i] - lo) / (p95 - lo)); }

    // geometry
    const geo = new THREE.BufferGeometry(), pos = new Float32Array(n * 3), uv = new Float32Array(n * 2);
    for (let k = 0; k < n; k++) { uv[2 * k] = this.U[k] / tile; uv[2 * k + 1] = this.V[k] / tile; }
    const idx = [], vid = (l, i, j) => (1 - l) * N + j * nu + i;
    for (let j = 0; j < nv - 1; j++) for (let i = 0; i < nu - 1; i++) {
      const a = vid(1, i, j), b = vid(1, i + 1, j), c = vid(1, i, j + 1), d = vid(1, i + 1, j + 1);
      idx.push(a, c, b, b, c, d); // top, facing +y when flat
      const A = vid(0, i, j), B = vid(0, i + 1, j), C = vid(0, i, j + 1), Dd = vid(0, i + 1, j + 1);
      idx.push(A, B, C, B, Dd, C); // bottom, facing -y
    }
    // rim: walk the boundary; orient each quad outward (checked on the flat layout)
    const ring = [];
    for (let i = 0; i < nu - 1; i++) ring.push([i, 0, i + 1, 0]);
    for (let j = 0; j < nv - 1; j++) ring.push([nu - 1, j, nu - 1, j + 1]);
    for (let i = nu - 1; i > 0; i--) ring.push([i, nv - 1, i - 1, nv - 1]);
    for (let j = nv - 1; j > 0; j--) ring.push([0, j, 0, j - 1]);
    for (const [i0, j0, i1, j1] of ring) {
      const p = vid(1, i0, j0), q = vid(1, i1, j1), P = vid(0, i0, j0), Q = vid(0, i1, j1);
      // flat layout: x = u, y = layer, z = v; outward = away from the centre
      const ex = (i1 - i0) / (nu - 1) * W, ez = (j1 - j0) / (nv - 1) * D; // edge direction
      // triangle (p, q, Q): normal = (q - p) x (Q - p) = (ex, 0, ez) x (ex, -th, ez)
      const nx = 0 * ez - ez * -th, nz = ex * -th - 0 * ex; // (y component irrelevant)
      const mxp = ((i0 + i1) / 2) / (nu - 1) * W - W / 2, mzp = ((j0 + j1) / 2) / (nv - 1) * D - D / 2;
      if (nx * mxp + nz * mzp > 0) idx.push(p, q, Q, p, Q, P); else idx.push(p, Q, q, p, P, Q);
    }
    geo.setIndex(idx);
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    this.geometry = geo; this.pos = pos;
    this.tmp = [new Float32Array(n * 3), new Float32Array(n * 3), new Float32Array(n * 3), new Float32Array(n * 3)];
  }

  /** Triangle count. */
  get triangles() { return this.geometry.index.count / 3; }

  /** Mesh for this sheet (deforming: not baked, not frustum culled). */
  mesh(material) {
    const m = new THREE.Mesh(this.geometry, material); m.castShadow = m.receiveShadow = true; m.frustumCulled = false;
    m.userData.deforms = true; m.userData.dynamic = true; m.name = 'towel'; return m;
  }

  /** Copy positions into the geometry and recompute normals. */
  commit(src = this.pos) {
    if (src !== this.pos) this.pos.set(src);
    const g = this.geometry; g.attributes.position.needsUpdate = true; g.computeVertexNormals(); g.computeBoundingSphere();
  }

  /** A static copy of the current shape (own geometry). */
  snapshot(material) {
    const g = this.geometry.clone(); g.attributes.position = g.attributes.position.clone(); g.computeVertexNormals();
    const m = new THREE.Mesh(g, material); m.castShadow = m.receiveShadow = true; m.name = 'towel:static'; return m;
  }

  // ---------------------------------------------------------------- models
  /** Spread flat, back edge (v = 0) toward -z, centre (x0, z0), lying on y = top. rumple: height (m). */
  flat(out, { x0 = 0, z0 = 0, top = 0, rumple = 0.006 } = {}) {
    const { U, V, Lr, I, J, nu, W, D, th } = this;
    for (let k = 0; k < this.count; k++) {
      const g = J[k] * nu + I[k], h = rumple * this.rum[g];
      out[3 * k] = x0 - W / 2 + U[k] + this.jx[g];
      out[3 * k + 1] = top + h + Lr[k] * th * this.tf[g];
      out[3 * k + 2] = z0 - D / 2 + V[k] + this.jz[g];
    }
    return out;
  }

  /**
   * Fold an input shape (lying on y = top) along one axis.
   *  axis 'z' | 'x'; dir +1 | -1: the along-coordinate e = dir * (coord - base) is 0 at the fixed end.
   *  Ls: length from the fixed end to the held end. hc: height of the bend's centre line above top.
   *  R: bend radius. hold(k, across, sol) -> [He, Hy] in drape coordinates (Hy above the centre line).
   *  key(k, across): cache key (vertices with one key share a solution).
   *  pull(k, frac, across) optional: new across coordinate for a vertex a fraction frac up the free part.
   *  ripple: [amplitude, wavelength] of hanging folds across the free part (scaled by o.lift 0..1).
   */
  fold(inp, out, o) {
    const ax = o.axis === 'x' ? 0 : 2, cx = 2 - ax, cache = new Map(), q = [0, 0, 0, 0];
    const { top, base, dir, Ls, hc = 0, R } = o, rip = o.ripple || [0, 1], lift = o.lift ?? 0;
    for (let k = 0; k < this.count; k++) {
      const along = inp[3 * k + ax], across = inp[3 * k + cx], y = inp[3 * k + 1];
      const key = o.key(k, across);
      let sol = cache.get(key);
      if (!sol) { const [He, Hy] = o.hold(k, across); sol = drapeSolve(Ls, He, Hy, R, {}); cache.set(key, sol); }
      const s = dir * (along - base), layer = y - top - hc;
      drapeAt(sol, s, q);
      let off = layer;
      let ac = across;
      if (!sol.flat && s > sol.a) {
        const frac = clamp((s - sol.a) / Math.max(1e-4, Ls - sol.a));
        if (rip[0]) off += rip[0] * lift * smooth(frac * 1.6) * Math.sin(TAU * across / rip[1] + 1.3);
        if (o.extra) off += o.extra(k, s, frac, across);
        if (o.pull) ac = o.pull(k, frac, across);
      }
      out[3 * k + ax] = base + dir * (q[0] + q[2] * off);
      out[3 * k + 1] = top + hc + q[1] + q[3] * off;
      out[3 * k + cx] = ac;
    }
    return out;
  }

  /**
   * A bundle held at a pinch point: rigid transform M (Matrix4) from its resting shape `inp`, drooping by
   * droop * d^2 with horizontal distance d from the pinch, never below the support. support(x, z) -> y of the
   * surface under the bundle; restTop: the height the resting shape lies on.
   */
  carry(inp, out, { M, pinch, droop = 0, support, restTop }) {
    const e = M.elements, px = pinch.x, pz = pinch.z, pw = pinch.clone().applyMatrix4(M);
    for (let k = 0; k < this.count; k++) {
      const x = inp[3 * k], y = inp[3 * k + 1], z = inp[3 * k + 2];
      const dx = x - px, dz = z - pz, d2 = dx * dx + dz * dz;
      const wx = e[0] * x + e[4] * y + e[8] * z + e[12], wy = e[1] * x + e[5] * y + e[9] * z + e[13], wz = e[2] * x + e[6] * y + e[10] * z + e[14];
      const shrink = 1 - 0.5 * droop * droop * d2; // keep length roughly as it bends down
      const ox = pw.x + (wx - pw.x) * shrink, oz = pw.z + (wz - pw.z) * shrink;
      out[3 * k] = ox; out[3 * k + 2] = oz;
      out[3 * k + 1] = Math.max(wy - droop * d2, support(ox, oz) + (y - restTop));
    }
    return out;
  }

  /**
   * Drawn out by one corner. inp: the flat (spread) shape, A: that shape's held corner (Vector3), dFinal:
   * unit (x, z) of the diagonal from A in the spread shape. H: the hand (pinch point). trail: polyline
   * [G, ...] of Vector3 that the lying part follows from below the hand outward (G = ground under H).
   * Points nearer the corner than the hanging length (H.y - G.y) hang below H, narrowed and in soft folds.
   */
  rope(inp, out, { A, dFinal, H, trail, top, sway = 0, turn = 0.9, folds = 0.055 }) {
    const hv = Math.max(0, H.y - trail[0].y), segs = [];
    let acc = 0;
    for (let i = 0; i < trail.length - 1; i++) {
      const a = trail[i], b = trail[i + 1], dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, len = Math.hypot(dx, dy, dz);
      let hx = dx, hz = dz, hl = Math.hypot(hx, hz); if (hl < 1e-4) { hx = -1; hz = 0; hl = 1; }
      segs.push({ a, dx: dx / len, dy: dy / len, dz: dz / len, len, s0: acc, hx: hx / hl, hz: hz / hl }); acc += len;
    }
    const s0 = segs[0], px = -dFinal[1], pz = dFinal[0]; // perpendicular of the spread diagonal
    for (let k = 0; k < this.count; k++) {
      const x = inp[3 * k] - A.x, z = inp[3 * k + 2] - A.z, layer = inp[3 * k + 1] - top;
      const a = x * dFinal[0] + z * dFinal[1], b = x * px + z * pz;
      let ox, oy, oz;
      const g = (this.J[k] * this.nu + this.I[k]);
      if (a < hv) { // hanging below the hand: narrowed, turned toward its face, in deep soft folds
        const f = smooth((hv - a) / 0.12), sq = lerp(1, 0.55, f), gm = turn * f, c = Math.cos(gm), sn = Math.sin(gm);
        const px0 = -s0.hz, pz0 = s0.hx, lx = px0 * c + s0.hx * sn, lz = pz0 * c + s0.hz * sn, nx = -lz, nz = lx; // lateral and face normal
        const depth = smooth(a / 0.25);
        const fold = f * depth * (folds * Math.sin(b * 13 + a * 4 + 0.7) + 0.4 * folds * Math.sin(b * 29 - a * 7 + 2.1)) + sway * (a / Math.max(0.1, hv)) ** 2;
        ox = H.x + lx * b * sq + nx * (fold + layer * f);
        oz = H.z + lz * b * sq + nz * (fold + layer * f);
        oy = H.y - a * (1 - 0.06 * f * depth) + layer * (1 - f);
      } else { // lying along the trail; bunched where it touches down while the hand is up
        let d = a - hv, sg = segs[segs.length - 1];
        for (const S of segs) if (d <= S.s0 + S.len) { sg = S; break; }
        const t = d - sg.s0, lx = -sg.hz, lz = sg.hx, bunch = smooth(hv / 0.06) * Math.exp(-d / 0.12) * (0.012 + 0.03 * this.rum[g]);
        ox = sg.a.x + sg.dx * t + lx * b; oz = sg.a.z + sg.dz * t + lz * b; oy = sg.a.y + sg.dy * t + layer + bunch;
      }
      out[3 * k] = ox; out[3 * k + 1] = oy; out[3 * k + 2] = oz;
    }
    return out;
  }

  /** The spread shape turned by psi about corner A (moved to `pivot`); `lift` raises the cloth near point B. */
  turn(inp, out, { A, pivot, psi, B = null, lift = 0, radius = 0.14 }) {
    const c = Math.cos(psi), s = Math.sin(psi);
    for (let k = 0; k < this.count; k++) {
      const x = inp[3 * k] - A.x, z = inp[3 * k + 2] - A.z;
      let y = inp[3 * k + 1];
      if (B && lift > 0) { const dx = inp[3 * k] - B.x, dz = inp[3 * k + 2] - B.z; y += lift * Math.exp(-(dx * dx + dz * dz) / (radius * radius)); }
      out[3 * k] = pivot.x + c * x + s * z; out[3 * k + 1] = y; out[3 * k + 2] = pivot.z - s * x + c * z;
    }
    return out;
  }
}

/** Rotation used by TowelSheet.turn: the angle psi that takes unit (x, z) vector a onto b. */
export function turnAngle(a, b) { return Math.atan2(a[1] * b[0] - a[0] * b[1], a[0] * b[0] + a[1] * b[1]); }
