# Realistic example scenes

This project holds real-time three.js scenes of robots at work, one per kind of place, and a page (`dist/index.html`) that shows them as cards with a larger view. Every scene is code plus a few licensed assets (see `dist/LICENSES.md`), and everything in a scene is a pure function of `t`.

```
npm install && node tools/build.mjs        # bundles src/main.js -> dist/js/main.js
node tools/serve.mjs                       # http://127.0.0.1:8765
```

**Layout**
- `src/stage`: the core. It holds the renderer, post-processing, camera rig, timeline helpers, quality and shot mode.
- `src/environments`: places.
- `src/props`: the prop library.
- `src/rigs`: arms and tools.
- `src/scenes`: the scenes and their registry.
- `src/humanoid`: the humanoid rig, which has its own owner and its own README.

**Add a place.** Write `src/environments/<name>.js` exporting `async create(ctx, options)` and add one line to `PLACES` in `src/environments/index.js`. The function returns the Environment described at the top of that file:
- `group` and `lights`, where one light has `userData.key`, which makes it the shadow caster (use `keyLight()`);
- `envMap`, `envIntensity` and `envRotation`;
- `background` and `exposure`;
- `floorY`;
- `layout`, which says where things can go, such as `layout.cell`.

Bake static geometry with `bakeStatic(group)`. Each scene picks its place with `createStage({ place })`. The page's Site/Studio/Photo switch shows `place`, `'studio'` or `photo` (default `'photo-warehouse'`).

**Add a scene.** Write `src/scenes/<id>.js` exporting an async factory, then add an entry to `SCENES` in `src/scenes/index.js` with `id`, `title` (the job), `place`, `robot`, `factory`, `clip`, `still` and `hardware`. The page and every tool pick it up from there. A typical factory:
1. calls `createStage({ canvas, backdrop, quality, assets, place, loop, camera, shadow })`;
2. adds props to `stage.content` and robots to `stage.robotRoot`;
3. registers `stage.onTime(t => ...)`;
4. returns `Object.assign(stage, { LOOP, hardware })`.

`src/scenes/pack-orders.js` is the worked example. `src/scenes/rigs-demo.js` is a minimal one, hidden from the page.

**Scene contract.**
- **Inputs.** The factory gets `{ canvas, backdrop: 'site'|'studio'|'photo', quality: 'panel'|'high', assets }`.
- **Returns.** It returns `{ LOOP, setTime(t), render(), setSize(w, h, dpr), setBackdrop(kind), setOrbit(yaw, pitch), compile(), renderer, camera, rig, hardware }`.
- **Rules.**
  - `setTime` must be a pure function of `t`, periodic in `LOOP`. Use no wall clock and no `Math.random`. Use `rng(seed)` from `src/stage/rng.js`.
  - World units are metres, +Y up, floor at 0.
  - Use no brand names or logos, no readable invented company names, and no claims about what a robot can do.

**Robots and props.**
- `createArm({ model: 'ur5e'|'ur10e', tool: '2f85'|'suction'|'none' })` gives:
  - `setJoints`, `solveIK`, `tcp`;
  - for `'2f85'`: `setGrip` / `gripFor` / `setGripWidth`;
  - for `'suction'`: `setVacuum`;
  - a clipped cable run.
- `src/rigs/choreography.js` has:
  - `solvePoses`, which turns key poses into joint angles;
  - `sequence`, which turns steps into a cyclic track plus event times;
  - `gripSchedule`, `attach` / `carried` (to carry an item) and `settle`.
- Props take one options object with `seed` and, where it makes sense, `wear`. The list is in `src/props/index.js`.

**Shoot and record.** The tools resolve `dist/` from their own folder, so you can run them from anywhere.
- `node tools/shoot.mjs <scene> <outdir> 1460x900 0,2.7,5.5 [site|studio|photo] [panel|high] ["&cam=x,y,z,tx,ty,tz,fov"]` takes stills.
- `node tools/record.mjs <scene> dist/clips/<id>.mp4` records the loop. Frames are cached per build.
- `node tools/check-motion.mjs <scene>` checks arm clearance, tool speed and the loop seam, for scenes that expose `arms`.
- `node tools/info.mjs <scene>` reports draw calls and triangles.
- `node tools/page-shot.mjs 1440 out.png` shoots the whole page.
- `node tools/mesh-closeup.mjs <glb> <node> <out.png> [dir]` gives a raking-light close-up of one mesh.
- `node tools/convert-meshes.mjs` rebuilds the robot GLBs from the makers' repositories with the maker marks removed. `--keep-marks` turns that off, and its output must not ship.

Keep `dist/` under about 25 MB, and give the shot tools a new output folder for each review round.
