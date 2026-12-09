// Timeline helpers. Everything is a pure function of t.
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const smooth = (x) => { x = clamp(x); return x * x * (3 - 2 * x); };
// Minimum-jerk (quintic) profile: zero velocity and acceleration at both ends.
export const minJerk = (x) => { x = clamp(x); return x * x * x * (10 + x * (-15 + 6 * x)); };
export const lerp = (a, b, x) => a + (b - a) * x;
export const wrap = (t, L) => ((t % L) + L) % L;
// Progress of t through [t0, t1] on a cyclic timeline of length L (handles windows that cross the wrap).
export function window01(t, t0, t1, L) {
  const d = wrap(t - t0, L), len = t1 - t0;
  return d <= len ? d / len : (d - len < (L - len) / 2 ? 1 : 0);
}

/**
 * Cyclic joint-space track. keys: [{t, q:[...], stop:bool}] with t in any order (wrapped into [0,L)).
 * Cubic Hermite between keys; velocity is zero at `stop` keys and Catmull-Rom (non-uniform) elsewhere.
 * Because the track is cyclic, q(0) == q(L) exactly and velocity is continuous across the wrap.
 */
export function cyclicTrack(keys, L) {
  const K = keys.map((k) => ({ ...k, t: wrap(k.t, L) })).sort((a, b) => a.t - b.t);
  const n = K.length, dim = K[0].q.length;
  const at = (i) => { const j = ((i % n) + n) % n; return { k: K[j], t: K[j].t + Math.floor(i / n) * L }; };
  const vel = K.map((k, i) => {
    if (k.stop) return new Array(dim).fill(0);
    const p = at(i - 1), nx = at(i + 1);
    const t0 = p.t, t1 = k.t, t2 = nx.t;
    return k.q.map((qi, d) => {
      const v0 = (qi - p.k.q[d]) / (t1 - t0), v1 = (nx.k.q[d] - qi) / (t2 - t1);
      // weighted average (smoother for uneven spacing), damped when direction reverses
      const v = (v0 * (t2 - t1) + v1 * (t1 - t0)) / (t2 - t0);
      return v0 * v1 <= 0 ? 0 : v;
    });
  });
  return function evaluate(t, out = new Array(dim)) {
    t = wrap(t, L);
    let a, b;
    if (t < K[0].t) { a = at(-1); b = at(0); } else {
      let i = 0; for (let j = 0; j < n; j++) if (K[j].t <= t) i = j;
      a = at(i); b = at(i + 1);
    }
    const ia = ((K.indexOf(a.k)) + n) % n, ib = K.indexOf(b.k);
    const h = b.t - a.t, s = (t - a.t) / h;
    const s2 = s * s, s3 = s2 * s;
    const h00 = 2 * s3 - 3 * s2 + 1, h10 = s3 - 2 * s2 + s, h01 = -2 * s3 + 3 * s2, h11 = s3 - s2;
    for (let d = 0; d < dim; d++) out[d] = h00 * a.k.q[d] + h10 * h * vel[ia][d] + h01 * b.k.q[d] + h11 * h * vel[ib][d];
    return out;
  };
}

/** Cyclic scalar made of moves [{t0, t1, to}] starting from the last move's `to` (so it is periodic). */
export function cyclicMoves(moves, L, ease = minJerk) {
  const M = [...moves].sort((a, b) => a.t0 - b.t0);
  return (t) => {
    t = wrap(t, L);
    let v = M[M.length - 1].to;
    // a move that crosses the wrap is still running at the start of the cycle
    for (let i = 0; i < M.length; i++) {
      const m = M[i], from = M[(i - 1 + M.length) % M.length].to;
      if (m.t1 > L && t < m.t1 - L) v = lerp(from, m.to, ease((t + L - m.t0) / (m.t1 - m.t0)));
    }
    for (let i = 0; i < M.length; i++) {
      const m = M[i], from = M[(i - 1 + M.length) % M.length].to;
      if (t >= m.t0) v = lerp(from, m.to, ease((t - m.t0) / (m.t1 - m.t0)));
    }
    return v;
  };
}
