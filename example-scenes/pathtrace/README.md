# pathtrace: offline Cycles renders of the live three.js scenes

Throwaway spike. The scene is still described in code (three.js, `src/scenes`). This folder exports it to glTF,
rebuilds the materials in Blender, lights it with a real HDRI photo and path traces it on the CPU.

## One command per scene

```bash
cd example-scenes
nohup nice -n 10 pathtrace/clip.sh <scene-id> > pathtrace/out/<scene-id>/clip.log 2>&1 &   # export + render + encode
pathtrace/clip.sh <scene-id> export|render|encode                                       # one step
```

Scene ids are in `src/scenes/index.js`. Output goes to `pathtrace/out/<scene-id>/`, which is git-ignored:
`glb/` (one GLB per frame plus `cam.json`), `frames_730x450/`, and `<scene-id>_730x450_24fps.mp4`.
Defaults are the measured clip settings: 24 fps over the scene's whole `LOOP`, 730x450, 30 samples, OIDN with albedo
and normal passes, a fixed seed, 3 threads, version B, `--grime --no-jitter`. Override them with env vars
(`FPS RES SAMPLES THREADS VERSION EXTRA PY`).
Every step resumes: a frame whose file exists is skipped, and files are written as `.part` and renamed. After a
container restart, run the same command again. `nohup` does not survive a restart.

## Setup (once)

```bash
cd pathtrace
python3 -m venv .venv && .venv/bin/pip install bpy pillow   # bpy 5.3.1 = Blender as a Python module, CPU Cycles + OIDN
# this machine: /home/user/spike-realistic-examples/pathtrace/.venv (clip.sh uses it; set PY= to change)
# HDRIs and scans go in pathtrace/assets/{hdri,tex} (git-ignored); render.py fetches a scene's 4k HDRI if missing
```

Assets live in `assets/` (HDRIs and Poly Haven scans, all CC0, listed in `LICENSES.md`).
Do not name a script after a standard-library module (`inspect.py` crashed `bpy` on import).

## Export (three.js -> GLB)

`export/export2_run.mjs` bundles `export/export2.js`, opens it in headless Chromium (SwiftShader) and calls the
scene factory from `src/scenes/index.js`, exactly like the page does.

```bash
cd example-scenes/pathtrace/export
node export2_run.mjs pack-orders v2 2.7               # one still: v2/pack-orders_t2.70.glb + .json (camera, focus point)
node export2_run.mjs pack-orders seq 2.0:5.0:30       # a sequence: seq/f0000.glb ... + seq/cam.json
node export2_run.mjs pack-orders seq loop:24          # the scene's whole loop
```

**Motion: static-once (the default in `clip.sh`).** `node export2_run.mjs <scene> <dir> static:24` steps through the
whole loop once to find what changes, then writes `static.glb` (every node, each tagged with an id), `meta.json`, and per
frame a small `frames/fNNNN.json` (world matrices of the nodes that move, ids of the nodes hidden at that frame) plus
`fNNNN_geom.glb` holding only the meshes whose geometry changes (`userData.deforms`, instanced meshes whose instances
move, and meshes whose geometry is rebuilt, such as cables). `blender/render_static.py <dir> <pngdir>` runs the full
`render.py` set-up once and then only moves, hides and swaps those nodes. pack-orders: 73 MB per clip, against 9.1 GB
for the per-frame GLBs. Export takes 0.04 s per frame (was 2.6). Blender saves about 5 s per frame. On frame 79 the
picture matches the per-frame mode: mean 0.19/255, max 28; the residue is sampling noise on edges.

**Motion: one GLB per frame (`MODE=perframe`, or `loop:24`).** Every frame is a full scene export (about 35 MB). This is
the fallback when a scene changes in a way the scan cannot see.

The exporter does these for you, so they are not rules for scene builders:
- names every material (`materials()` keys keep their names; anything else becomes `auto_<type>_<hex>_r<rough>_m<metal>`),
- tags the scene's top-level groups: `content`, `robotRoot`, `environment` (the code-built place),
- writes the camera (position, rotation, vertical fov) and the rig's focus point to the sidecar `.json`,
- drops `scene.background` and `scene.environment` (the path tracer brings its own photo),
- records which `.hdr`/`.exr` the scene fetched (`hdris` in the sidecar): `render.py --hdri auto` (the default) uses it
  and downloads the 4k file from Poly Haven into `assets/hdri/` if it is missing,
- passes `userData` through as glTF extras, so Blender sees `userData.fixture` and `userData.deforms`.
- counts lines, points, sprites and ShaderMaterials (printed after the export) so you can see what was lost.

## Render (GLB -> PNG)

```bash
cd pathtrace
# version B: the station only, standing in the HDRI photo (photo floor projected from the HDRI, shadow catcher)
.venv/bin/python blender/render.py --glb export/v2/pack-orders_t2.70.glb --version B --samples 200 --threads 3 --out out/x.png
# version A: the whole code-built building, lit by the HDRI plus its own emissive fixtures
.venv/bin/python blender/render.py --glb export/v2/pack-orders_t2.70.glb --version A --exposure -0.4 --out out/a.png
# imperfection pass: carton flaps and tape off-square, stock tilted, cable runs with ties on each arm, dust
... --grime            (add --clutter for the bench clutter if the scene has none of its own)
# camera grain, slight lens softness, faint chromatic aberration, plus a half-size copy
.venv/bin/python blender/post.py out/x.png out/x_post.png --half out/x_730.png
# a sequence, one Blender process, one GLB per frame
.venv/bin/python blender/render_seq.py export/seq out/seq -- --version B --res 730x450 --samples 30 --threads 3
ffmpeg -framerate 30 -i out/seq/%04d.png -c:v libx264 -crf 18 -pix_fmt yuv420p -movflags +faststart out/seq.mp4
```

Useful flags: `--hdri <polyhaven id>` (4k `.hdr` in `assets/hdri/`), `--rot <deg>`, `--cap-xy x,y` / `--cap-height`
(where the HDRI was shot, for the projected floor), `--fstop` (0 = no depth of field), `--res`, `--noise` (adaptive
threshold), `--seed`, `--border x0,x1,y0,y1` (render a crop), `--denoise 0`, `--humanoid <glb>`.
Every render appends its time to `out/<--log>`.

## What carries over from three.js

Carries over (glTF core plus the KHR extensions three's exporter writes): mesh geometry, instanced meshes (they become
separate objects), groups and their transforms, `MeshStandardMaterial` and `MeshPhysicalMaterial` colour, roughness,
metalness, colour/normal/roughness/metalness maps (canvas textures too), clearcoat, transmission, IOR, emissive, alpha.

Then `blender/render.py` replaces materials **by name** (`RULES`: `board`, `tote`, `steelPaint`, arm `cap`/`joint`/`link` ...)
with path-tracer versions: scanned Poly Haven sets, procedural cardboard, painted metal, glass. Any material it does not
know keeps its exported values and gets a small roughness variation, so nothing is perfectly uniform.
`plastic:*` materials get the scuffed moulded-plastic treatment. **Naming a material in `materials()` (or giving it a
`.name`) is the way to get a better rebuild in the path tracer.**

Does not carry over, or comes out wrong:
- custom `ShaderMaterial` / `onBeforeCompile` effects: lost (the object exports with no material),
- `Line`, `Points`, `Sprite`: lost, so use thin meshes,
- texture-offset animation (a scrolling belt): the offset is captured per frame only if the scene changes
  `texture.offset` and the exporter writes `KHR_texture_transform`. Untested; moving geometry is safer,
- vertex-deformed meshes (`userData.deforms = true`: towel, patch cord, polybag): fine, because each frame is a full
  export, the geometry is whatever is in `position` at that time. Keep the deformation on the CPU (write the buffer).
  Morph targets and skinning are exported as morph/skin data and Blender poses them itself. Untested, so bake to
  `position` if you can,
- transparency: alpha blending carries over as alpha, but sorting tricks, `depthWrite` and opacity fades do not.
  Hide an object (`visible = false`) instead of fading it,
- emissive screens: the emissive map exports, but strength must be set in Blender (`lamp`, `window` rules),
- three.js lights (directional, spot, hemisphere, fill or bounce lights): all deleted in Blender on purpose. The
  live look's faked bounce must not carry over,
- post effects (AO, bloom, DOF, grain): Cycles does these for real (`post.py` adds the grain).

## Lighting for the path tracer

Light comes from the HDRI photo, and in version A also from the scene's own emissive fixtures:
- **HDRI**: pass `--hdri <id> --rot <deg>`. A scene can also set `stage.pathtrace = { hdri, rot, capXY, capHeight }`.
  The exporter writes it to the sidecar, but `render.py` does not read it yet. That is a one-line change.
- **Fixtures**: mark the light-emitting mesh `userData.fixture = true` with an emissive material. In Cycles it is a
  real emitter: its exported emissive colour times `emissiveIntensity` (`--fixture-gain` scales them all). Check the
  first render; three's emissive intensities were tuned for looks, so a panel may need 5 to 50x to light a room
  (`--fixture-gain`). The old `lamp` material is also an emitter (`--lamp-estr`). All three.js lights are dropped,
  including the faked bounce and fill lights.
- **Version B** needs an HDRI whose floor suits the camera. The photo floor is projected from the HDRI capture point,
  so pick a photo with an open floor where the station stands. Anything standing near the capture point gets smeared
  across the floor.
- Version A opens the building to the sky photo: anything above 5 m and the walls stop casting shadows
  (they are still visible and still bounce light).

## Instancing

Instanced meshes arrive in Blender as one object per instance sharing one mesh (cheap in memory). Hundreds are fine.
Tens of thousands (leaves) will make each frame's import slow (roughly 1 s per few thousand objects); merge static
foliage into one mesh in the scene if it never moves.

## Humanoid

`export/humanoid.js` builds `createHumanoid()` alone, poses it with `setStance`, `setTorso`, `reachTo` and `lookAt`
(targets in world metres), and exports only the robot. `blender/humanoid_swap.py` deletes `robotRoot` from the scene GLB,
imports the humanoid GLB in the same world frame, and rebuilds its materials by name (`shellSatin`, `graphite`, `alu`,
`aluDark`, `fabric`). A scene that builds its humanoid inside `robotRoot` needs none of this: the normal export carries
it, and the material rules only need entries for the humanoid's material names.

## Costs on this machine (4 CPU cores, no GPU)

See the hand-in report for the full numbers. In short: 730x450 at 30 samples is about 24 s of rendering plus 2.7 s of
import per frame on 3 threads (about 2.4 h for an 11 s loop at 30 fps). Fixed per-frame overhead is about 5 s. Bounces
barely matter. Samples and pixels are the cost.
