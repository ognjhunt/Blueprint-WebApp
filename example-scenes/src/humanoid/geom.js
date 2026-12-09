// Geometry helpers for the generic humanoid.
// Core idea: every shell is a "loft" — a superellipse cross-section swept along y,
// with filleted / domed end caps, recessed seam grooves, raised panels and
// per-face material regions. All smooth, no raw primitives.
import * as THREE from 'three';

const TAU = Math.PI * 2;
const sgnpow = (v, p) => Math.sign(v) * Math.pow(Math.abs(v), p);
const smooth = (e0, e1, x) => {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};
// wrap angle difference into [-PI, PI]
const angDiff = (a, b) => {
  let d = (a - b) % TAU;
  if (d > Math.PI) d -= TAU;
  if (d < -Math.PI) d += TAU;
  return d;
};

function catmull(p0, p1, p2, p3, t) {
  const t2 = t * t, t3 = t2 * t;
  return 0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3);
}

const KEYS = ['w', 'd', 'b', 'x', 'z', 'n'];
function normStation(s) {
  return { y: s.y, w: s.w, d: s.d, b: s.b ?? s.d, x: s.x ?? 0, z: s.z ?? 0, n: s.n ?? 2.4 };
}
function sampleStations(st, y) {
  if (y <= st[0].y) return { ...st[0], y };
  if (y >= st[st.length - 1].y) return { ...st[st.length - 1], y };
  let i = 0;
  while (i < st.length - 2 && y > st[i + 1].y) i++;
  const a = st[Math.max(0, i - 1)], b = st[i], c = st[i + 1], d = st[Math.min(st.length - 1, i + 2)];
  const t = (y - b.y) / (c.y - b.y);
  const out = { y };
  for (const k of KEYS) {
    // monotone-ish: clamp catmull to the segment's min/max envelope (+small overshoot)
    let v = catmull(a[k], b[k], c[k], d[k], t);
    const lo = Math.min(b[k], c[k]), hi = Math.max(b[k], c[k]);
    const pad = (hi - lo) * 0.15;
    v = Math.min(hi + pad, Math.max(lo - pad, v));
    out[k] = v;
  }
  return out;
}

function superPoint(s, th, inset = 0) {
  const c = Math.cos(th), sn = Math.sin(th);
  const e = 2 / s.n;
  // uniform shrink keeps the cross-section's character (no lobes at squircle corners)
  const k = Math.max(1e-4, 1 - inset / ((s.w + (s.d + s.b) / 2) / 2));
  const w = s.w * k;
  const dz = (sn >= 0 ? s.d : s.b) * k;
  return [s.x + w * sgnpow(c, e), s.z + dz * sgnpow(sn, e)];
}

/**
 * loft(opts)
 *  stations: [{y, w, d, b?, x?, z?, n?}] bottom->top. w = half width (x), d = half depth front (+z), b = back.
 *  radial, rings: base sample counts
 *  capTop / capBottom: { f: fillet radius, h: dome height } or null (open)
 *  grooves: [{ y } | { u, v0?, v1? (y range) }] each with w (width m), depth (m)
 *  regions: [{ u0, u1, y0, y1, group, offset, groove: {w,depth} }]
 *  ribs: { y0, y1, period, amp }  periodic radial modulation (bellows)
 *  bulge: fn(u, y) -> extra radial offset
 */
export function loft(o) {
  const st = o.stations.map(normStation).sort((a, b) => a.y - b.y);
  const y0 = st[0].y, y1 = st[st.length - 1].y;
  const radial = o.radial ?? 64;
  const rings = o.rings ?? 32;
  const grooves = o.grooves ?? [];
  const regions = o.regions ?? [];

  // region boundary grooves
  for (const r of regions) {
    if (!r.groove) continue;
    const g = r.groove;
    if (r.y0 !== undefined && r.y0 > y0) grooves.push({ y: r.y0, w: g.w, depth: g.depth, u0: r.u0, u1: r.u1 });
    if (r.y1 !== undefined && r.y1 < y1) grooves.push({ y: r.y1, w: g.w, depth: g.depth, u0: r.u0, u1: r.u1 });
    if (r.u0 !== undefined) {
      grooves.push({ u: r.u0, w: g.w, depth: g.depth, v0: r.y0 ?? y0 - 1, v1: r.y1 ?? y1 + 1 });
      grooves.push({ u: r.u1, w: g.w, depth: g.depth, v0: r.y0 ?? y0 - 1, v1: r.y1 ?? y1 + 1 });
    }
  }

  // --- angular samples (adaptive around u-grooves and region edges)
  const meanR = st.reduce((a, s) => a + (s.w + s.d + s.b) / 3, 0) / st.length;
  let us = [];
  for (let i = 0; i < radial; i++) us.push((i / radial) * TAU);
  const addU = (u, wAng) => {
    for (const k of [-1.8, -0.8, 0, 0.8, 1.8]) us.push(((u + k * wAng) % TAU + TAU) % TAU);
  };
  for (const g of grooves) if (g.u !== undefined) addU(g.u, (g.w / meanR) * 0.5);
  for (const r of regions) if (r.u0 !== undefined && !r.groove) { us.push((r.u0 % TAU + TAU) % TAU, (r.u1 % TAU + TAU) % TAU); }
  if (o.extraU) for (const u of o.extraU) addU(u, 0.004 / meanR);
  us.sort((a, b) => a - b);
  us = us.filter((u, i) => i === 0 || u - us[i - 1] > 1e-4);
  if (TAU - us[us.length - 1] < 1e-4) us.pop();

  // --- longitudinal samples
  let ys = [];
  for (let i = 0; i <= rings; i++) ys.push(y0 + (y1 - y0) * (i / rings));
  const addY = (y, w) => {
    for (const k of [-1.8, -0.8, 0, 0.8, 1.8]) {
      const v = y + k * w * 0.5;
      if (v > y0 && v < y1) ys.push(v);
    }
  };
  for (const g of grooves) if (g.y !== undefined) addY(g.y, g.w);
  for (const r of regions) {
    if (r.groove) continue;
    for (const y of [r.y0, r.y1]) if (y !== undefined && y > y0 && y < y1) ys.push(y);
  }
  if (o.extraY) for (const y of o.extraY) ys.push(y);
  ys.sort((a, b) => a - b);
  ys = ys.filter((y, i) => i === 0 || y - ys[i - 1] > 1e-5);

  // --- build ring descriptors (including caps): {s (station), y, inset, scale, onBody}
  const ringDesc = [];
  const capRings = (cap, end, dir) => {
    // one smooth quarter-superellipse profile: no creases, no plateaus
    const out = [];
    const s = sampleStations(st, end);
    const H = (cap.f ?? 0.01) + (cap.h ?? 0);
    const m = cap.m ?? (cap.h > cap.f * 0.5 ? 2.2 : 2.8);
    const K = (cap.k1 ?? 6) + (cap.k2 ?? 6);
    for (let k = 1; k <= K; k++) {
      const t = (k / K) * Math.PI / 2;
      const scale = k === K ? 0 : Math.pow(Math.cos(t), 2 / m);
      const yy = Math.pow(Math.sin(t), 2 / m);
      out.push({ s: { ...s, n: 2 + (s.n - 2) * Math.pow(scale, 0.5) }, y: end + dir * H * yy, inset: 0, scale, body: false, pole: k === K });
    }
    return out;
  };
  if (o.capBottom) ringDesc.push(...capRings(o.capBottom, y0, -1).reverse());
  for (const y of ys) ringDesc.push({ s: sampleStations(st, y), y, inset: 0, scale: 1, body: true });
  if (o.capTop) ringDesc.push(...capRings(o.capTop, y1, 1));

  const nu = us.length;
  const cols = nu + 1; // duplicate seam column for UVs
  const pos = [], uv = [], col = [];
  const gAt = [];
  const grooveVal = (u, y) => {
    let gmax = 0, dep = 0;
    for (const g of grooves) {
      let dist, win = 1;
      if (g.y !== undefined) {
        dist = Math.abs(y - g.y);
        if (g.u0 !== undefined) {
          const a = angDiff(u, (g.u0 + g.u1) / 2), half = Math.abs(angDiff(g.u1, g.u0)) / 2;
          const edge = (Math.abs(a) - half) * meanR;
          win = 1 - smooth(-0.0005, g.w * 0.6, edge);
        }
      } else {
        dist = Math.abs(angDiff(u, g.u)) * meanR;
        const edge = Math.max(g.v0 - y, y - g.v1);
        win = 1 - smooth(-0.0005, g.w * 0.6, edge);
      }
      const p = (1 - smooth(g.w * 0.25, g.w * 0.5, dist)) * win;
      if (p * g.depth > dep) { dep = p * g.depth; gmax = Math.max(gmax, p); }
    }
    return [dep, gmax];
  };
  const inRegion = (r, u, y) => {
    let du = 0, dy = 0;
    if (r.u0 !== undefined) {
      const mid = (r.u0 + r.u1) / 2, half = Math.abs(angDiff(r.u1, r.u0)) / 2;
      du = (Math.abs(angDiff(u, mid)) - half) * meanR; // <0 inside
    } else du = -1;
    const lo = r.y0 ?? -1e9, hi = r.y1 ?? 1e9;
    dy = Math.max(lo - y, y - hi);
    return Math.max(du, dy);
  };

  for (let i = 0; i < ringDesc.length; i++) {
    const R = ringDesc[i];
    for (let j = 0; j < cols; j++) {
      const u = j === nu ? TAU : us[j];
      let [px, pz] = superPoint(R.s, u, R.inset);
      // scale towards ring centre for cap faces
      px = R.s.x + (px - R.s.x) * R.scale;
      pz = R.s.z + (pz - R.s.z) * R.scale;
      let off = 0, gdark = 0;
      if (R.body) {
        const [dep, g] = grooveVal(u, R.y);
        off -= dep; gdark = g;
        for (const r of regions) if (r.offset) off += r.offset * (1 - smooth(-0.003, 0.0005, inRegion(r, u, R.y)));
        if (o.ribs) {
          const rb = o.ribs;
          if (R.y > rb.y0 && R.y < rb.y1) {
            const env = smooth(rb.y0, rb.y0 + rb.period, R.y) * (1 - smooth(rb.y1 - rb.period, rb.y1, R.y));
            off += rb.amp * env * (0.5 + 0.5 * Math.cos(((R.y - rb.y0) / rb.period) * TAU));
          }
        }
        if (o.bulge) off += o.bulge(u, R.y);
      }
      if (off !== 0) {
        // offset along approximate 2D normal of the superellipse
        const nx = (px - R.s.x) / (R.s.w * R.s.w), nz = (pz - R.s.z) / ((Math.sin(u) >= 0 ? R.s.d : R.s.b) ** 2);
        const l = Math.hypot(nx, nz) || 1;
        px += (nx / l) * off; pz += (nz / l) * off;
      }
      pos.push(px, R.y, pz);
      const perim = (R.s.w + (R.s.d + R.s.b) / 2) * Math.PI;
      // body: unrolled cylinder; caps: planar, so detail maps do not pinch toward the pole
      if (R.body) uv.push((u / TAU) * perim, R.y);
      else uv.push(px, pz);
      const c = 1 - gdark * (o.grooveDark ?? 0.55);
      col.push(c, c, c);
      gAt.push(0);
    }
  }

  // faces by group
  const groupFaces = new Map();
  const nRings = ringDesc.length;
  for (let i = 0; i < nRings - 1; i++) {
    const A = ringDesc[i], B = ringDesc[i + 1];
    for (let j = 0; j < nu; j++) {
      const a = i * cols + j, b = i * cols + j + 1, c = (i + 1) * cols + j, d = (i + 1) * cols + j + 1;
      let grp = 0;
      const uc = (us[j] + (j + 1 === nu ? TAU : us[j + 1])) / 2;
      const yc = (A.y + B.y) / 2;
      if (A.body && B.body) {
        for (const r of regions) if (r.group !== undefined && inRegion(r, uc, yc) < 0) grp = r.group;
      } else if (o.capGroupTop !== undefined && A.y >= y1 && B.y >= y1) grp = o.capGroupTop;
      else if (o.capGroupBottom !== undefined && A.y <= y0 && B.y <= y0) grp = o.capGroupBottom;
      if (!groupFaces.has(grp)) groupFaces.set(grp, []);
      const arr = groupFaces.get(grp);
      if (B.pole) arr.push(a, c, b);
      else if (A.pole) arr.push(a, c, d);
      else arr.push(a, d, b, a, c, d);
    }
  }
  const index = [];
  const geo = new THREE.BufferGeometry();
  const keys = [...groupFaces.keys()].sort((a, b) => a - b);
  for (const k of keys) {
    const f = groupFaces.get(k);
    geo.addGroup(index.length, f.length, k);
    for (const v of f) index.push(v);
  }
  geo.setIndex(index);
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.computeVertexNormals();
  // weld seam normals and pole normals
  const n = geo.attributes.normal;
  for (let i = 0; i < nRings; i++) {
    const a = i * cols, b = i * cols + nu;
    const x = n.getX(a) + n.getX(b), y = n.getY(a) + n.getY(b), z = n.getZ(a) + n.getZ(b);
    const l = Math.hypot(x, y, z) || 1;
    n.setXYZ(a, x / l, y / l, z / l); n.setXYZ(b, x / l, y / l, z / l);
    if (ringDesc[i].pole) {
      const dir = i === 0 ? -1 : 1;
      for (let j = 0; j < cols; j++) n.setXYZ(i * cols + j, 0, dir, 0);
    }
  }
  return geo;
}

/** Lathe of a 2D profile [[r, y], ...] around y with optional fillet expansion. */
export function lathe(points, segs = 48) {
  const pts = points.map(([r, y]) => new THREE.Vector2(Math.max(r, 0), y));
  const g = new THREE.LatheGeometry(pts, segs);
  g.computeVertexNormals();
  return g;
}

/** Profile helper: rounded cylinder radius r, height h (centred), fillet f. */
export function roundedCylProfile(r, h, f, k = 5) {
  const p = [[0, -h / 2]];
  for (let i = 0; i <= k; i++) {
    const t = (i / k) * Math.PI / 2;
    p.push([r - f + f * Math.sin(t), -h / 2 + f - f * Math.cos(t)]);
  }
  for (let i = 0; i <= k; i++) {
    const t = (i / k) * Math.PI / 2;
    p.push([r - f + f * Math.cos(t), h / 2 - f + f * Math.sin(t)]);
  }
  p.push([0, h / 2]);
  return p;
}

/** Build a profile from a list of [r, y, fillet] corners, rounding each corner. */
export function filletProfile(corners, k = 4) {
  const out = [];
  for (let i = 0; i < corners.length; i++) {
    const [r, y, f] = corners[i];
    if (!f || i === 0 || i === corners.length - 1) { out.push([r, y]); continue; }
    const P = new THREE.Vector2(r, y);
    const A = new THREE.Vector2(corners[i - 1][0], corners[i - 1][1]);
    const B = new THREE.Vector2(corners[i + 1][0], corners[i + 1][1]);
    const da = A.clone().sub(P).normalize(), db = B.clone().sub(P).normalize();
    const ang = Math.acos(THREE.MathUtils.clamp(da.dot(db), -1, 1));
    const dist = Math.min(f / Math.tan(ang / 2), A.distanceTo(P) * 0.49, B.distanceTo(P) * 0.49);
    const p0 = P.clone().addScaledVector(da, dist), p1 = P.clone().addScaledVector(db, dist);
    for (let j = 0; j <= k; j++) {
      const t = j / k;
      // quadratic bezier corner
      const x = (1 - t) * (1 - t) * p0.x + 2 * (1 - t) * t * P.x + t * t * p1.x;
      const yv = (1 - t) * (1 - t) * p0.y + 2 * (1 - t) * t * P.y + t * t * p1.y;
      out.push([x, yv]);
    }
  }
  return out;
}

/** Rounded box via a squircle loft (for small brackets). */
export function softBox(w, h, d, f = 0.004, n = 6) {
  return loft({
    stations: [{ y: -h / 2 + f, w: w / 2, d: d / 2, n }, { y: h / 2 - f, w: w / 2, d: d / 2, n }],
    radial: 40, rings: 2, capTop: { f, h: 0, k1: 4, k2: 2 }, capBottom: { f, h: 0, k1: 4, k2: 2 },
  });
}

export { smooth, angDiff, TAU };
