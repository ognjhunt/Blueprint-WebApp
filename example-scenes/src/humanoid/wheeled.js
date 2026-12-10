// Wheeled lower body for the generic humanoid: a squarish omnidirectional base with four
// steerable wheels, and one folding lift link (ankle + knee) carrying the shared upper body.
import * as THREE from 'three';
import { loft, lathe, filletProfile } from './geom.js';
import { actuator, mk, FRONT, BACK } from './parts.js';

const PI = Math.PI;
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const GROOVE = { w: 0.003, depth: 0.0016 };

export const WHEELED = {
  halfW: 0.31, halfL: 0.35, top: 0.325,
  ankleY: 0.37, link: 0.29, pelvisOffset: 0.09,
  wheelR: 0.068, wheelX: 0.236, wheelZ: 0.25,
  hMin: 0.025, hMax: 0.52,
};

function buildBaseShell(M) {
  const g = new THREE.Group();
  const B = WHEELED;
  // corner angle on an n=4 squircle for z = wheelZ
  const ua = Math.asin(Math.min(1, (B.wheelZ / B.halfL) ** 2));
  const bumper = loft({
    stations: [
      { y: 0.028, w: B.halfW - 0.006, d: B.halfL - 0.006, b: B.halfL - 0.006, n: 4.2 },
      { y: 0.06, w: B.halfW, d: B.halfL, b: B.halfL, n: 4.2 },
      { y: 0.104, w: B.halfW, d: B.halfL, b: B.halfL, n: 4.2 },
    ],
    radial: 220, rings: 18,
    capBottom: { f: 0.012, h: 0, k1: 4, k2: 3 },
    // low round wheel arches cut into the bumper around each wheel
    bulge: (u, y) => {
      let off = 0;
      for (const c of [ua, PI - ua, -ua, PI + ua]) {
        let du = (u - c) % (2 * PI); if (du > PI) du -= 2 * PI; if (du < -PI) du += 2 * PI;
        const dist = Math.hypot(du * 0.33, y - B.wheelR) - 0.09;
        off = Math.min(off, -0.07 * (1 - THREE.MathUtils.smoothstep(dist, -0.006, 0.004)));
      }
      return off;
    },
    grooveDark: 0,
  });
  g.add(mk(bumper, [M.rubber, M.graphite]));

  const s0 = { w: B.halfW - 0.004, d: B.halfL - 0.004, b: B.halfL - 0.004, n: 4.0 };
  const body = loft({
    stations: [
      { ...s0, y: 0.098, w: s0.w - 0.006, d: s0.d - 0.006, b: s0.b - 0.006 },
      { ...s0, y: 0.13 },
      { ...s0, y: 0.25, w: s0.w - 0.004, d: s0.d - 0.004, b: s0.b - 0.004 },
      { ...s0, y: 0.29, w: s0.w - 0.012, d: s0.d - 0.012, b: s0.b - 0.012 },
    ],
    radial: 136, rings: 22,
    capTop: { f: 0.035, h: 0.004, k1: 9, k2: 6, m: 3 },
    capBottom: { f: 0.006, h: 0, k1: 3, k2: 2 },
    grooves: [{ y: 0.122, w: 0.003, depth: 0.0018 }],
    regions: [
      // battery drawer at the back with a recessed pull
      { u0: BACK - 0.55, u1: BACK + 0.55, y0: 0.135, y1: 0.262, group: 0, offset: 0.003, groove: GROOVE },
      { u0: BACK - 0.16, u1: BACK + 0.16, y0: 0.232, y1: 0.248, group: 3, offset: -0.008 },
      // thin dark sensor slots on two opposite corners
      { u0: PI / 4 - 0.13, u1: PI / 4 + 0.13, y0: 0.19, y1: 0.205, group: 1, offset: -0.0012, groove: { w: 0.002, depth: 0.001 } },
      { u0: PI + PI / 4 - 0.13, u1: PI + PI / 4 + 0.13, y0: 0.19, y1: 0.205, group: 1, offset: -0.0012, groove: { w: 0.002, depth: 0.001 } },
      // front status light strip
      { u0: FRONT - 0.22, u1: FRONT + 0.22, y0: 0.236, y1: 0.242, group: 2, offset: -0.0008, groove: { w: 0.002, depth: 0.001 } },
      // lower skirt in graphite
      { y0: 0.0, y1: 0.122, group: 3 },
    ],
  });
  g.add(mk(body, [M.shell, M.visor, M.statusWhite, M.graphite]));

  // raised saddle on the deck that carries the lift link's ankle
  const saddle = loft({
    stations: [
      { y: 0.3, w: 0.13, d: 0.1, b: 0.1, n: 3.2 },
      { y: 0.335, w: 0.118, d: 0.088, b: 0.088, n: 3.2 },
    ],
    radial: 72, rings: 6, capTop: { f: 0.02, h: 0.002, k1: 5, k2: 3 },
  });
  g.add(mk(saddle, M.graphite));
  // deck fasteners
  const boltGeo = lathe(filletProfile([[0, 0.0016], [0.0028, 0.0016, 0.0009], [0.0032, 0]], 2), 14);
  for (const [x, z] of [[0.1, 0.07], [-0.1, 0.07], [0.1, -0.07], [-0.1, -0.07]]) {
    const b = mk(boltGeo, M.aluDark, { cast: false });
    b.position.set(x, 0.3555, z);
    g.add(b);
  }
  return g;
}

function buildWheel(M) {
  const B = WHEELED, r = B.wheelR, hw = 0.022;
  const g = new THREE.Group();
  const tyre = lathe(filletProfile([
    [r - 0.018, -hw], [r - 0.004, -hw, 0.004], [r, -hw + 0.006, 0.004], [r, -0.007], [r - 0.002, -0.005], [r - 0.002, 0.005], [r, 0.007],
    [r, hw - 0.006, 0.004], [r - 0.004, hw, 0.004], [r - 0.018, hw],
  ], 3), 64);
  const t = mk(tyre, M.rubber); t.rotation.z = PI / 2; g.add(t);
  const hub = lathe(filletProfile([[0, hw - 0.002], [r - 0.02, hw - 0.002, 0.002], [r - 0.017, hw - 0.006], [r - 0.017, -hw + 0.006], [r - 0.02, -hw + 0.002, 0.002], [0, -hw + 0.002]], 3), 48);
  const h = mk(hub, M.alu); h.rotation.z = PI / 2; g.add(h);
  // hub pockets so rotation reads
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * PI * 2;
    const p = mk(lathe(filletProfile([[0, 0.0012], [0.007, 0.0012, 0.002], [0.0075, -0.002]], 2), 16), M.graphite, { cast: false });
    p.rotation.z = -PI / 2;
    p.position.set(hw - 0.0015, Math.cos(a) * 0.026, Math.sin(a) * 0.026);
    g.add(p);
  }
  return g;
}

function buildLinkBeam(M, len, w, d) {
  // central upper link: light shell with graphite flanks; local +y from 0 to len
  const geo = loft({
    stations: [
      { y: 0.0, w, d, b: d, n: 3.0 },
      { y: len * 0.5, w: w * 0.92, d: d * 0.86, b: d * 0.86, n: 3.0 },
      { y: len, w, d, b: d, n: 3.0 },
    ],
    radial: 72, rings: 16,
    capTop: { f: d * 0.95, h: 0.0, k1: 8, k2: 3, m: 2 }, capBottom: { f: d * 0.95, h: 0, k1: 8, k2: 3, m: 2 },
    regions: [
      { u0: -0.6, u1: 0.6, y0: 0.03, y1: len - 0.03, group: 1, offset: -0.002, groove: GROOVE },
      { u0: PI - 0.6, u1: PI + 0.6, y0: 0.03, y1: len - 0.03, group: 1, offset: -0.002, groove: GROOVE },
    ],
  });
  return mk(geo, [M.shell, M.graphite]);
}

function buildForkPlate(M, len, x) {
  const geo = loft({
    stations: [
      { y: 0.0, w: 0.02, d: 0.064, b: 0.064, n: 3.4, x },
      { y: len * 0.5, w: 0.019, d: 0.052, b: 0.052, n: 3.4, x },
      { y: len, w: 0.02, d: 0.058, b: 0.058, n: 3.4, x },
    ],
    radial: 64, rings: 14,
    capTop: { f: 0.057, h: 0, k1: 8, k2: 3, m: 2 }, capBottom: { f: 0.062, h: 0, k1: 8, k2: 3, m: 2 },
    grooves: [{ y: len * 0.5, w: 0.0026, depth: 0.0012 }],
  });
  return mk(geo, M.shell);
}

// Forward offset of the lift (setLiftForward). Limits, at hip height h above the ankle:
//  - at most FWD_MAX;
//  - the two links never go straight (the same 1e-4 m margin the height clamp uses);
//  - the upper link never tips further from vertical than it does today at the lowest lift,
//    acos(hMin / 2 link) = 1.528 rad. The hip joint angle equals that tip, so the beam never meets
//    the pelvis at an angle the rig does not already show, and the knee never rises above the hip.
//    This is what limits low lifts: about 0.16 m at lift 0.5, 0.05 m at lift 0.3, 0 at lift 0.
export const FWD_MAX = 0.26;
export function fwdMaxAt(h) {
  const L = WHEELED.link, r = 2 * L - 1e-4;
  let f = Math.min(FWD_MAX, Math.sqrt(Math.max(0, r * r - h * h)));
  const tip = Math.acos(WHEELED.hMin / (2 * L));
  const s = Math.sin(tip), c = Math.cos(tip);
  // hip at (f, h), knee at hip - L (sin tip, cos tip) on the circle |knee| = L: smallest such f
  const disc = L * L * s * s - h * h + 2 * h * L * c;
  if (disc >= 0) f = Math.min(f, Math.max(0, L * s - Math.sqrt(disc)));
  return f;
}

export function buildWheeledBase(M, root, joint) {
  const B = WHEELED;
  if (!M.statusWhite) {
    M.statusWhite = new THREE.MeshStandardMaterial({ color: '#202224', emissive: new THREE.Color('#f2f6ff'), emissiveIntensity: 1.6, roughness: 0.3 });
  }
  const J = {};
  J.base = joint('base', root, V(0, 0, 0), 'YXZ');
  J.base.add(buildBaseShell(M));

  // wheels: steer node (yaw) -> spin node (about x)
  const wheels = [];
  for (const [name, sx, sz] of [['FL', 1, 1], ['FR', -1, 1], ['RL', 1, -1], ['RR', -1, -1]]) {
    const steer = joint(`wheel_${name}_steer`, J.base, V(sx * B.wheelX, B.wheelR, sz * B.wheelZ), 'YXZ');
    const spin = joint(`wheel_${name}_spin`, steer, V(0, 0, 0), 'XYZ');
    const w = buildWheel(M);
    if (sx < 0) w.rotation.y = PI; // hub face outward
    spin.add(w);
    J[steer.name] = steer; J[spin.name] = spin;
    wheels.push({ steer, spin, off: V(sx * B.wheelX, 0, sz * B.wheelZ) });
  }

  // lift link: ankle (fork, lower) -> knee -> hip (central beam, upper) -> pelvis mount
  J.liftAnkle = joint('liftAnkle', J.base, V(0, B.ankleY, 0), 'XYZ');
  J.liftKnee = joint('liftKnee', J.liftAnkle, V(0, B.link, 0), 'XYZ');
  J.liftHip = joint('liftHip', J.liftKnee, V(0, B.link, 0), 'XYZ');
  for (const x of [-0.088, 0.088]) J.liftAnkle.add(buildForkPlate(M, B.link, x));
  const aa = actuator(M, 0.056, 0.15, 'x', { bands: [-0.25, 0.25] }); J.liftAnkle.add(aa);
  const cover = (r) => lathe(filletProfile([[0, 0.006], [r * 0.45, 0.006, 0.002], [r * 0.5, 0.004], [r - 0.003, 0.004, 0.002], [r, 0]], 3), 48);
  for (const sx of [-1, 1]) for (const y of [0, B.link]) {
    const c = mk(cover(0.04), M.aluDark); c.rotation.z = -sx * PI / 2; c.position.set(sx * 0.107, y, 0); J.liftAnkle.add(c);
  }
  const ka = actuator(M, 0.05, 0.15, 'x', { bands: [-0.25, 0.25] }); J.liftKnee.add(ka);
  J.liftKnee.add(buildLinkBeam(M, B.link, 0.058, 0.054));
  const ha = actuator(M, 0.052, 0.15, 'x', { bands: [0] }); J.liftHip.add(ha);

  let lift = 1;
  let forward = 0;     // requested hip offset ahead of the ankle (m, along +z), see setLiftForward
  let fwdApplied = 0;  // the offset in effect after the lift-dependent clamp
  let settle = 0;
  function apply() {
    const h = THREE.MathUtils.clamp(B.hMin + lift * (B.hMax - B.hMin), B.hMin, 2 * B.link - 1e-4);
    // Equal links, hip target at (forward, h) from the ankle pivot. The chain points at the target
    // (phi from vertical, toward +z) and folds by a on each side of that line: lower link at phi - a,
    // knee 2a, hip -(phi + a), so the three rotations sum to zero and the pelvis mount stays level.
    // forward = 0 gives phi = 0: the lower link leans back by a, knee 2a, hip -a (as before).
    const f = Math.min(forward, fwdMaxAt(h));
    fwdApplied = f;
    const d = f === 0 ? h : Math.hypot(f, h);
    const phi = f === 0 ? 0 : Math.atan2(f, h);
    const a = Math.acos(THREE.MathUtils.clamp(d / (2 * B.link), -1, 1)) + settle;
    J.liftAnkle.rotation.x = phi - a;
    J.liftKnee.rotation.x = 2 * a;
    J.liftHip.rotation.x = -(phi + a);
  }
  function setLift(amount) { lift = THREE.MathUtils.clamp(amount, 0, 1); apply(); }
  function getLift() { return lift; }
  /**
   * setLiftForward(m): carry the hip (and the whole upper body) m metres ahead of the base centre
   * along the robot's forward axis (+z), pelvis level, height unchanged. 0 = default (hip over the
   * ankle). Clamped to [0, FWD_MAX] and, per lift, to what the links reach (see fwdMaxAt).
   * Kept across setLift calls. getLiftForward() returns the offset in effect at the current lift.
   */
  function setLiftForward(m) { forward = THREE.MathUtils.clamp(+m || 0, 0, FWD_MAX); apply(); }
  function getLiftForward() { return fwdApplied; }
  function idle(t) { settle = 0.0025 * Math.sin((t / 4.4) * PI * 2 + 0.6); apply(); }

  function setBasePose(x, z, yaw, wheelState) {
    J.base.position.set(x, 0, z);
    J.base.rotation.set(0, yaw, 0);
    if (wheelState) wheels.forEach((w, i) => { w.steer.rotation.y = wheelState[i].steer; w.spin.rotation.x = wheelState[i].spin; });
  }
  /**
   * drive(t, path): path(t) -> {x, z, yaw}. Places the base at path(t) and sets every wheel's steer
   * and spin from the motion, integrated deterministically from t=0 in fixed steps (pure in t).
   */
  function drive(t, path, dt = 1 / 60) {
    const state = wheels.map(() => ({ steer: 0, spin: 0 }));
    const n = Math.max(1, Math.ceil(t / dt));
    const h = t / n;
    let prev = path(0);
    for (let i = 1; i <= n; i++) {
      const cur = path(i * h);
      const dx = cur.x - prev.x, dz = cur.z - prev.z, dyaw = cur.yaw - prev.yaw;
      const yaw = (cur.yaw + prev.yaw) / 2;
      const c = Math.cos(yaw), s = Math.sin(yaw);
      // base-frame translation
      const lx = c * dx - s * dz, lz = s * dx + c * dz;
      wheels.forEach((w, k) => {
        // displacement of the wheel centre in base frame: v + omega x r (rotation about +y)
        const mx = lx + dyaw * w.off.z, mz = lz - dyaw * w.off.x;
        const d = Math.hypot(mx, mz);
        if (d < 1e-7) return;
        let steer = Math.atan2(mx, mz), dir = 1;
        if (steer > PI / 2) { steer -= PI; dir = -1; } else if (steer < -PI / 2) { steer += PI; dir = -1; }
        state[k].steer = steer;
        state[k].spin += (dir * d) / B.wheelR;
      });
      prev = cur;
    }
    const p = path(t);
    setBasePose(p.x, p.z, p.yaw, state);
    return state;
  }

  apply();
  return {
    mount: J.liftHip, pelvisOffset: B.pelvisOffset, joints: J, height: 1.75,
    setLift, getLift, setLiftForward, getLiftForward, idle, setBasePose, drive,
  };
}
