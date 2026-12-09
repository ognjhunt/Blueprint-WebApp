// Page wiring: a list of panels (image, live scene or placeholder) and a larger view of the selected live scene.
// Wall-clock time lives here only; scenes are stepped with setTime(t).
import { createArmsScene } from './scenes/arms.js';

/**
 * Panels, in order. A live scene is a factory: async ({canvas, backdrop, quality, assets}) =>
 * { LOOP, hardware, setTime(t), render(), setSize(w,h,dpr), setBackdrop(name), setOrbit(yaw,pitch), compile() }.
 * To add a scene, set `factory` (and `clip` for the no-WebGL fallback) on its entry.
 */
export const PANELS = [
  { id: 'today', title: 'Today', note: 'The current card’s line drawing.', image: 'today.png' },
  { id: 'arms', title: 'Real arms', note: 'Two-arm packing station, live 3D.', factory: createArmsScene, clip: 'clips/arms.mp4', still: 3.3,
    hardwareLine: 'Real hardware shown: two Universal Robots UR5e arms with Robotiq 2F-85 grippers. Arm and gripper meshes come from the makers\u2019 public ROS 2 description repositories (BSD-3-Clause); environment light and floor texture from Poly Haven (CC0). The station, cameras, totes, cartons, conveyor, products and building are modelled in code. Full list: LICENSES.md.' },
  { id: 'humanoid', title: 'Unbranded humanoid', note: 'Original humanoid, coming next.', factory: null },
  { id: 'wheeled', title: 'Unbranded wheeled humanoid', note: 'Same upper body on a wheeled base, coming next.', factory: null },
];
window.BLUEPRINT_PANELS = PANELS; // lets a later module register a factory before boot

const params = new URLSearchParams(location.search);
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const hasWebGL = (() => { try { const c = document.createElement('canvas'); return !!c.getContext('webgl2'); } catch { return false; } })();

// ---------------------------------------------------------------- shot mode (tools/shoot.mjs, tools/record.mjs)

async function shotMode() {
  if (params.has('look')) globalThis.__LOOK = JSON.parse(params.get('look'));
  document.body.className = 'shot';
  const P = PANELS.find((p) => p.id === (params.get('scene') || 'arms'));
  const canvas = document.createElement('canvas'); document.body.append(canvas);
  const w = Number(params.get('w') || 1460), h = Number(params.get('h') || 900), dpr = Number(params.get('dpr') || 1);
  canvas.style.width = w + 'px'; canvas.style.height = h + 'px';
  const s = await P.factory({ canvas, backdrop: params.get('backdrop') || 'site', quality: params.get('quality') || 'high', assets: './assets/' });
  s.setSize(w, h, dpr);
  if (params.has('cam')) { const c = params.get('cam').split(',').map(Number); s.rig.pos.set(c[0], c[1], c[2]); s.rig.target.set(c[3], c[4], c[5]); if (c[6]) s.camera.fov = c[6]; s.camera.updateProjectionMatrix(); }
  if (params.has('yaw')) s.setOrbit(Number(params.get('yaw')), Number(params.get('pitch') || 0));
  await s.compile();
  const gl = s.renderer.getContext();
  window.__scene = s;
  window.__frame = async (t) => { s.setTime(t); s.render(); gl.finish(); await new Promise((r) => requestAnimationFrame(() => r())); return true; };
  await window.__frame(Number(params.get('t') || 0));
  await window.__frame(Number(params.get('t') || 0));
  window.__ready = true;
}

// ---------------------------------------------------------------- page
function el(tag, cls, html) { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; }
const ICON_PAUSE = '<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><rect x="3.5" y="2.5" width="3" height="11" rx="1" fill="currentColor"/><rect x="9.5" y="2.5" width="3" height="11" rx="1" fill="currentColor"/></svg>';
const ICON_PLAY = '<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M4.5 2.8v10.4a.6.6 0 0 0 .9.5l8.3-5.2a.6.6 0 0 0 0-1L5.4 2.3a.6.6 0 0 0-.9.5z" fill="currentColor"/></svg>';

/** A live view: one canvas + one scene instance, with its own clock, pause state and visibility. */
function liveView(P, host, { large = false, onSelect } = {}) {
  const canvas = el('canvas'); host.append(canvas);
  const status = el('div', 'status', 'Loading 3D…'); host.append(status);
  const view = { P, scene: null, playing: !reduced, visible: false, t: P.still || 0, last: 0, backdrop: 'site', yaw: 0, pitch: 0, vyaw: 0, vpitch: 0, dragging: false };
  if (!hasWebGL) { fallback(host, P); status.remove(); canvas.remove(); view.dead = true; return view; }
  const quality = params.get('quality') || 'panel';
  P.factory({ canvas, backdrop: view.backdrop, quality, assets: './assets/' }).then(async (s) => {
    view.scene = s; resize(); await s.compile(); s.setTime(view.t); s.render(); status.remove(); host.classList.add('ready');
  }).catch((e) => { console.error(e); status.textContent = 'Could not start 3D here; showing the recorded clip.'; canvas.remove(); fallback(host, P); view.dead = true; });
  function resize() {
    if (!view.scene) return;
    const r = host.getBoundingClientRect(); if (r.width < 2) return;
    view.scene.setSize(Math.round(r.width), Math.round(r.height), Math.min(2, devicePixelRatio || 1));
    if (!view.playing) { view.scene.setTime(view.t); view.scene.render(); }
  }
  new ResizeObserver(resize).observe(host);
  new IntersectionObserver((ents) => { view.visible = ents[0].isIntersecting; }, { threshold: 0.01 }).observe(host);
  view.tick = (now, dt) => {
    const s = view.scene; if (!s || !view.visible || document.hidden) return;
    let dirty = false;
    if (view.playing) { view.t = (view.t + dt) % s.LOOP; dirty = true; }
    if (large) { // spring back after a drag
      if (!view.dragging && (Math.abs(view.yaw) > 1e-4 || Math.abs(view.pitch) > 1e-4 || Math.abs(view.vyaw) > 1e-4)) {
        const k = 40, c = 2 * Math.sqrt(k), h = Math.min(dt, 0.05);
        view.vyaw += (-k * view.yaw - c * view.vyaw) * h; view.yaw += view.vyaw * h;
        view.vpitch += (-k * view.pitch - c * view.vpitch) * h; view.pitch += view.vpitch * h;
        dirty = true;
      }
      s.setOrbit(view.yaw, view.pitch);
    }
    if (dirty || view.needs) { s.setTime(view.t); s.render(); view.needs = false; }
  };
  view.setPlaying = (p) => { view.playing = p; };
  view.setBackdrop = (b) => { view.backdrop = b; if (view.scene) { view.scene.setBackdrop(b); view.needs = true; } };
  if (large) {
    let sx = 0, sy = 0, y0 = 0, p0 = 0;
    host.addEventListener('pointerdown', (e) => { view.dragging = true; sx = e.clientX; sy = e.clientY; y0 = view.yaw; p0 = view.pitch; host.setPointerCapture(e.pointerId); });
    host.addEventListener('pointermove', (e) => {
      if (!view.dragging) return;
      view.yaw = Math.max(-0.38, Math.min(0.38, y0 - (e.clientX - sx) * 0.004));
      view.pitch = Math.max(-0.12, Math.min(0.1, p0 + (e.clientY - sy) * 0.003)); view.needs = true;
    });
    const up = () => { view.dragging = false; view.vyaw = 0; view.vpitch = 0; };
    host.addEventListener('pointerup', up); host.addEventListener('pointercancel', up);
  }
  return view;
}

function fallback(host, P) {
  if (!P.clip) return;
  const v = el('video'); Object.assign(v, { src: P.clip, muted: true, loop: true, playsInline: true, autoplay: !reduced }); v.setAttribute('muted', '');
  host.append(v);
}

function page() {
  const row = document.getElementById('panels'), views = [];
  const largeHost = document.getElementById('large-art'), largeTitle = document.getElementById('large-title');
  const liveIds = PANELS.filter((p) => p.factory).map((p) => p.id);
  let largeView = null, selected = liveIds[0];

  for (const P of PANELS) {
    const card = el('article', 'card'); card.dataset.id = P.id;
    const art = el('div', 'art'); card.append(art);
    art.append(el('span', 'tag', 'Example job'));
    const btn = el('button', 'pp'); btn.type = 'button';
    const caption = el('div', 'caption', `<h2>${P.title}</h2><p>${P.note}</p>`); card.append(caption);
    row.append(card);
    if (P.image) {
      const img = el('img'); img.src = P.image; img.alt = 'Line drawing of a figure carrying a parcel from a shelf to a cart.'; art.prepend(img);
      btn.disabled = true; btn.innerHTML = ICON_PAUSE; btn.setAttribute('aria-label', 'Animation not available in this crop');
      art.append(btn);
    } else if (P.factory) {
      const v = liveView(P, art); views.push(v);
      const sync = () => { btn.innerHTML = v.playing ? ICON_PAUSE : ICON_PLAY; btn.setAttribute('aria-label', v.playing ? 'Pause' : 'Play'); };
      btn.addEventListener('click', (e) => { e.stopPropagation(); v.setPlaying(!v.playing); sync(); }); sync(); art.append(btn);
      card.classList.add('live'); card.tabIndex = 0;
      const sel = () => select(P.id); card.addEventListener('click', sel); card.addEventListener('keydown', (e) => { if (e.key === 'Enter') sel(); });
      v.card = card;
    } else {
      art.classList.add('placeholder'); art.append(el('div', 'ph', '<span>Scene slot</span><small>A scene module drops in here.</small>'));
      btn.disabled = true; btn.innerHTML = ICON_PLAY; btn.setAttribute('aria-label', 'Not available yet'); art.append(btn);
    }
  }

  // large view
  const largeBtn = document.getElementById('large-pp');
  function select(id) {
    selected = id;
    for (const v of views) v.card.classList.toggle('selected', v.P.id === id);
    const P = PANELS.find((p) => p.id === id);
    largeTitle.textContent = P.title;
    document.getElementById('hardware').innerHTML = P.hardwareLine ? P.hardwareLine.replace('LICENSES.md', '<a href="LICENSES.md">LICENSES.md</a>') : '';
    if (largeView) { largeView.dead = true; largeHost.replaceChildren(); }
    largeView = liveView(P, largeHost, { large: true });
    largeView.setBackdrop(currentBackdrop);
    syncLarge();
  }
  function syncLarge() { if (!largeView) return; largeBtn.innerHTML = largeView.playing ? ICON_PAUSE : ICON_PLAY; largeBtn.setAttribute('aria-label', largeView.playing ? 'Pause' : 'Play'); }
  largeBtn.addEventListener('click', () => { largeView.setPlaying(!largeView.playing); syncLarge(); });
  let currentBackdrop = 'site';
  for (const b of document.querySelectorAll('[data-backdrop]')) b.addEventListener('click', () => {
    currentBackdrop = b.dataset.backdrop;
    for (const o of document.querySelectorAll('[data-backdrop]')) o.setAttribute('aria-pressed', String(o === b));
    largeView && largeView.setBackdrop(currentBackdrop);
  });
  if (selected) select(selected);

  let last = performance.now();
  function frame(now) {
    const dt = Math.min(0.1, (now - last) / 1000); last = now;
    for (const v of views) if (!v.dead) v.tick(now, dt);
    if (largeView && !largeView.dead) largeView.tick(now, dt);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}

if (params.has('shot')) shotMode(); else page();
