"""Static-once renderer: load <dir>/static.glb once (full render.py set-up), then per frame only move, hide and
swap the nodes that change. Input comes from `export2_run.mjs <scene> <dir> static:<fps>`.
usage: render_static.py <dir> <outdir> [first] [last] -- <render.py args, without --glb/--out>
Resumable: frames whose PNG exists are skipped; each PNG is written to .part.png and renamed."""
import os, sys, json, runpy, time
import bpy
from mathutils import Matrix

here = os.path.dirname(os.path.abspath(__file__))
argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:]
extra = argv[argv.index('--') + 1:] if '--' in argv else []
argv = argv[:argv.index('--')] if '--' in argv else argv
sdir, outdir = argv[0], argv[1]
meta = json.load(open(os.path.join(sdir, 'meta.json')))
first = int(argv[2]) if len(argv) > 2 else 0
last = int(argv[3]) if len(argv) > 3 else meta['frames'] - 1
os.makedirs(outdir, exist_ok=True)
todo = [i for i in range(first, last + 1) if not os.path.exists(os.path.join(outdir, f'{i:04d}.png'))]
if not todo:
    print('nothing to render'); sys.exit(0)
cam_json = os.path.join(sdir, 'cam.json')
if not os.path.exists(cam_json):
    json.dump(meta['cam'], open(cam_json, 'w'))

# ---- set-up once: render.py on the static scene, without its render
t0 = time.time()
sys.argv = ['render.py', '--glb', os.path.join(sdir, 'static.glb'), '--out', os.path.join(outdir, 'setup.png')] + extra
G = runpy.run_path(os.path.join(here, 'render.py'), init_globals={'NO_RENDER': True}, run_name='__main__')
sc, cam, args = G['sc'], G['cam'], G['args']
setup_s = time.time() - t0
print(f'SETUP {setup_s:.1f}s', flush=True)

C = Matrix(((1, 0, 0, 0), (0, 0, -1, 0), (0, 1, 0, 0), (0, 0, 0, 1)))  # three (Y up) -> Blender (Z up)
Ci = C.inverted()
def m4(e):  # three.js column-major elements -> mathutils Matrix
    return Matrix([[e[c * 4 + r] for c in range(4)] for r in range(4)])

by_id = {}
for o in bpy.data.objects:
    if 'ptid' in o: by_id.setdefault(int(o['ptid']), o)
DYN = set(); GEOM = set(int(i) for i in meta['geom']) & set(by_id)
hidden_always = set(meta['hiddenAlways'])
for m in bpy.data.materials: m.use_fake_user = True  # per-frame geometry reuses these after its first owner is deleted

def kids_without_id(o):  # helper objects the importer adds under a node (no ptid of their own)
    out = []
    for c in o.children:
        if 'ptid' not in c: out += [c] + kids_without_id(c)
    return out

# frame-0 matrices: W0 from three's first frame, B0 as imported
f0 = json.load(open(os.path.join(sdir, 'frames', 'f0000.json')))
B0, K = {}, {}
for k, e in f0['dyn'].items():
    i = int(k)
    if i not in by_id: continue  # deleted by the set-up (the building in version B)
    o = by_id[i]; DYN.add(i)
    mw = o.matrix_world.copy()
    o.parent = None; o.matrix_world = mw                # moving nodes are set in world space; every child of one moves too
    K[i] = (C @ m4(e)).inverted() @ mw                  # constant: importer's own correction (cameras, lights) in local space
geom_objs = []
def set_frame(i):
    fr = json.load(open(os.path.join(sdir, 'frames', f'f{i:04d}.json')))
    for k, e in fr['dyn'].items():
        j = int(k)
        if j in DYN: by_id[j].matrix_world = C @ m4(e) @ K[j]
    hid = set(fr['hidden']) | hidden_always
    for j, o in by_id.items():
        h = j in hid
        if o.hide_render != h:
            o.hide_render = h
            for c in kids_without_id(o): c.hide_render = h
    # geometry that changes (userData.deforms, moving instances): replace with this frame's meshes
    global geom_objs
    if GEOM:
        old = [by_id[j] for j in GEOM if j in by_id] + geom_objs
        bpy.data.batch_remove([x for o in old for x in [o] + list(o.children_recursive) if x.name in bpy.data.objects])
        for j in GEOM: by_id.pop(j, None)
        if fr.get('geom'):
            before = set(bpy.data.objects); mats_before = set(bpy.data.materials)
            bpy.ops.import_scene.gltf(filepath=os.path.join(sdir, 'frames', f'f{i:04d}_geom.glb'))
            geom_objs = [o for o in bpy.data.objects if o not in before]
            geom_objs = [o for o in geom_objs if int(o.get('ptid', -1)) in GEOM or 'ptid' not in o]
            # reuse the set-up's materials (rules already applied) by base name
            base = {m.name.split('.')[0]: m for m in mats_before}
            for o in geom_objs:
                for sl in getattr(o, 'material_slots', []):
                    if sl.material and sl.material not in mats_before and sl.material.name.split('.')[0] in base:
                        sl.material = base[sl.material.name.split('.')[0]]
            for m in set(bpy.data.materials) - mats_before:
                if m.users == 0: bpy.data.materials.remove(m)
    # lens: focus on the rig's focus point from where the camera is now
    fx, fy, fz = meta['cam']['focusPoint']
    from mathutils import Vector
    cam.data.dof.focus_distance = (Vector((fx, -fz, fy)) - cam.matrix_world.translation).length

sc.render.use_persistent_data = True
r = sc.render
for i in todo:
    t = time.time()
    set_frame(i)
    out = os.path.join(outdir, f'{i:04d}.png'); tmp = out[:-4] + '.part.png'
    r.filepath = tmp
    bpy.ops.render.render(write_still=True)
    os.replace(tmp, out)
    print(f'FRAME {i} {time.time() - t:.1f}s', flush=True)
print(f'STATIC_DONE setup={setup_s:.1f}s frames={len(todo)}', flush=True)
