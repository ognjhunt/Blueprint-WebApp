"""Path-traced stills of the arms packing station (throwaway spike).

usage: .venv/bin/python blender/render.py --version A|B --out out/x.png [--res 1460x900] [--samples 256]
       [--hdri empty_warehouse_01] [--rot 0] [--grime] [--humanoid glb] [--save-blend]
A = whole code-built scene path traced; B = station only, in a ground-projected HDRI photo.
"""
import argparse, math, os, sys, time
import bpy
from mathutils import Vector, Matrix

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path.insert(0, HERE)
TEX = os.path.join(ROOT, 'assets', 'tex')
HDRI = os.path.join(ROOT, 'assets', 'hdri')

ap = argparse.ArgumentParser()
ap.add_argument('--version', default='A')
ap.add_argument('--glb', default=os.path.join(ROOT, 'export', 'scene_t2.70.glb'))
ap.add_argument('--out', default=os.path.join(ROOT, 'out', 'test.png'))
ap.add_argument('--res', default='1460x900')
ap.add_argument('--samples', type=int, default=256)
ap.add_argument('--noise', type=float, default=0.01)
ap.add_argument('--hdri', default='auto', help="Poly Haven id, or 'auto': the .hdr the scene loaded (sidecar), else empty_warehouse_01")
ap.add_argument('--rot', type=float, default=0.0, help='HDRI rotation, degrees about Z')
ap.add_argument('--hdri-strength', type=float, default=1.0)
ap.add_argument('--exposure', type=float, default=0.0)
ap.add_argument('--fstop', type=float, default=2.8)
ap.add_argument('--cap-height', type=float, default=1.7, help='B: HDRI capture height above floor (m)')
ap.add_argument('--cap-xy', default='0,1.5', help='B: HDRI capture point on the floor (Blender x,y)')
ap.add_argument('--grime', action='store_true')
ap.add_argument('--humanoid', default='')
ap.add_argument('--look', default='AgX - Medium High Contrast')
ap.add_argument('--bounces', type=int, default=8)
ap.add_argument('--save-blend', action='store_true')
ap.add_argument('--lamp-w', type=float, default=0.0, help='extra area lights at the old fixture grid (first export only)')
ap.add_argument('--border', default='')
ap.add_argument('--denoise', type=int, default=1)
ap.add_argument('--seed', type=int, default=0)
ap.add_argument('--diffuse-bounces', type=int, default=4)
ap.add_argument('--glossy-bounces', type=int, default=4)
ap.add_argument('--log', default='timings.log')
ap.add_argument('--lamp-estr', type=float, default=60.0)
ap.add_argument('--clutter', action='store_true')
ap.add_argument('--no-jitter', action='store_true', help='grime: materials only (dust, scuffs); no per-object jitter (for clips)')
ap.add_argument('--cables', action='store_true', help='grime: guessed cable runs along each arm (off: looked wrong on the new rig)')
ap.add_argument('--fixture-gain', type=float, default=1.0, help='multiplies the emission of userData.fixture meshes')
ap.add_argument('--fixture-gain-by', default='', help="per-material fixture gain: 'part=gain,part=gain' (part of the material name), overrides --fixture-gain")
ap.add_argument('--fill-w', type=float, default=0.0, help='soft fill from the camera side: a ceiling-run area light behind and above the camera, in W (0 = none); follows the camera')
ap.add_argument('--fill-spread', type=float, default=180.0, help='fill beam spread in degrees (smaller keeps it on the subject)')
ap.add_argument('--fill-up', type=float, default=1.0, help='how far above the camera the fill sits, m')
ap.add_argument('--fixture-color', default='', help="replace the fixtures' emission colour, 'r,g,b' linear (e.g. 1,1,1 for neutral LED panels)")
ap.add_argument('--glow-by', default='', help="'part=strength,...': a faint emission in the material's own base colour (a bright jacket that would read in shadow)")
ap.add_argument('--keep-mid', action='store_true', help='version B: keep the code-built mid-ground (racks, totes, pallets, cages) and drop only the building shell (anything reaching above --shell-z, large flat floors)')
ap.add_argument('--shell-z', type=float, default=5.5, help='keep-mid: anything reaching above this is building shell')
ap.add_argument('--keep-floor', action='store_true', help="with --keep-mid: keep the scene's own floor slab (the photo's floor then shows only beyond it)")
ap.add_argument('--keep-tape', action='store_true', help='with --keep-mid: keep thin floor markings (tape lines)')
ap.add_argument('--small-emit-gain', type=float, default=1.0, help='multiplies every other emissive material (status LEDs, indicators): small points, separate from the room fixtures')
ap.add_argument('--threads', type=int, default=4)
ap.add_argument('--pane-shadows', action='store_true', help='keep shadows from thin glass panes (default: panes let light through)')
ap.add_argument('--renormal-by', default='', help="'part,...': meshes with a material whose name contains part get their imported normals dropped and are re-shaded smooth up to 30 degrees (lathe caps whose pole normals shade as a dark smudge)")
ap.add_argument('--pane-mats', default='', help="'glass,...': meshes whose materials all have one of these base names are panes too (a merged glasshouse skin is not thin overall)")
ap.add_argument('--translucent-by', default='', help="'part=f,...': mix a thin translucent layer (light through a leaf) into materials whose name contains part")
ap.add_argument('--sss-by', default='', help="'part=w,...': subsurface weight with a red-biased radius (fruit flesh)")
args = ap.parse_args()
W, H = map(int, args.res.split('x'))

bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
t0 = time.time()
bpy.ops.import_scene.gltf(filepath=args.glb)
print('import', round(time.time() - t0, 1), 's')
T_START = t0
O = bpy.data.objects

# ------------------------------------------------------------------ helpers
def descendants(o):
    # one pass over all objects: Object.children scans every object on each call, which is quadratic on big scenes
    kids = {}
    for x in O:
        if x.parent is not None: kids.setdefault(x.parent.name, []).append(x)
    out = []
    st = list(kids.get(o.name, ()))
    while st:
        c = st.pop(); out.append(c); st.extend(kids.get(c.name, ()))
    return out

def delete(objs):
    objs = [o for o in objs if o.name in bpy.data.objects]
    bpy.data.batch_remove(objs)

def new_tree(mat):
    mat.use_nodes = True
    nt = mat.node_tree
    for n in list(nt.nodes): nt.nodes.remove(n)
    out = nt.nodes.new('ShaderNodeOutputMaterial')
    return nt, out

def principled_of(mat):
    if not mat or not mat.use_nodes: return None
    for n in mat.node_tree.nodes:
        if n.type == 'BSDF_PRINCIPLED': return n
    return None

def base_color(mat, default=(0.5, 0.5, 0.5, 1)):
    p = principled_of(mat)
    if p is None: return default
    return tuple(p.inputs['Base Color'].default_value)

def img(path, colorspace='sRGB'):
    im = bpy.data.images.load(path, check_existing=True)
    im.colorspace_settings.name = colorspace
    return im

def texset(nt, name, scale=1.0, coords=None, blend=0.25):
    """Box-projected photo texture set in object space. Returns (color, rough, normal) sockets."""
    if coords is None:
        tc = nt.nodes.new('ShaderNodeTexCoord'); coords = tc.outputs['Object']
    mp = nt.nodes.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value = (1 / scale,) * 3
    nt.links.new(coords, mp.inputs['Vector'])
    d = os.path.join(TEX, name)
    def tx(kind, cs):
        n = nt.nodes.new('ShaderNodeTexImage'); n.image = img(os.path.join(d, f'{name}_{kind}_2k.jpg'), cs)
        n.projection = 'BOX'; n.projection_blend = blend
        nt.links.new(mp.outputs['Vector'], n.inputs['Vector']); return n
    c = tx('diff', 'sRGB'); r = tx('rough', 'Non-Color'); nrm = tx('nor_gl', 'Non-Color')
    nm = nt.nodes.new('ShaderNodeNormalMap'); nt.links.new(nrm.outputs['Color'], nm.inputs['Color'])
    return c.outputs['Color'], r.outputs['Color'], nm

def noise(nt, scale, detail=4.0, rough=0.55, coords='Object', distortion=0.0):
    tc = nt.nodes.new('ShaderNodeTexCoord')
    n = nt.nodes.new('ShaderNodeTexNoise'); n.inputs['Scale'].default_value = scale
    n.inputs['Detail'].default_value = detail; n.inputs['Roughness'].default_value = rough
    n.inputs['Distortion'].default_value = distortion
    nt.links.new(tc.outputs[coords], n.inputs['Vector'])
    return n.outputs['Fac']

def maprange(nt, sock, a, b, c, d):
    m = nt.nodes.new('ShaderNodeMapRange')
    m.inputs['From Min'].default_value = a; m.inputs['From Max'].default_value = b
    m.inputs['To Min'].default_value = c; m.inputs['To Max'].default_value = d
    nt.links.new(sock, m.inputs['Value']); return m.outputs['Result']

def math_node(nt, op, a, b):
    m = nt.nodes.new('ShaderNodeMath'); m.operation = op
    for i, v in enumerate((a, b)):
        if isinstance(v, (int, float)): m.inputs[i].default_value = v
        else: nt.links.new(v, m.inputs[i])
    return m.outputs['Value']

def mixcol(nt, fac, a, b, blend='MIX'):
    m = nt.nodes.new('ShaderNodeMix'); m.data_type = 'RGBA'; m.blend_type = blend
    for key, v in (('Factor', fac), ('A', a), ('B', b)):
        sock = m.inputs[key] if key == 'Factor' else m.inputs[6 if key == 'A' else 7]
        if isinstance(v, (int, float)): sock.default_value = v
        elif isinstance(v, tuple): sock.default_value = v
        else: nt.links.new(v, sock)
    return m.outputs[2]

def bsdf(mat, color=None, rough=0.5, metal=0.0, coat=0.0, coat_rough=0.1, transmission=0.0, ior=1.5,
         sss=0.0, alpha=1.0, spec=0.5, aniso=0.0, keep_image=False, emission=None, estr=0.0):
    """Replace a material with a Principled BSDF. Inputs may be values or sockets (via callables)."""
    old_img = None
    if keep_image and mat.use_nodes:
        for n in mat.node_tree.nodes:
            if n.type == 'TEX_IMAGE' and n.image and old_img is None: old_img = n.image
    if color is None: color = base_color(mat)
    nt, out = new_tree(mat)
    p = nt.nodes.new('ShaderNodeBsdfPrincipled')
    nt.links.new(p.outputs['BSDF'], out.inputs['Surface'])
    def put(name, v):
        if v is None: return
        if callable(v): v = v(nt)
        if isinstance(v, bpy.types.NodeSocket): nt.links.new(v, p.inputs[name])
        elif isinstance(v, tuple): p.inputs[name].default_value = v if len(v) == 4 or name != 'Base Color' else (*v, 1)
        else: p.inputs[name].default_value = v
    if old_img is not None:
        it = nt.nodes.new('ShaderNodeTexImage'); it.image = old_img
        uv = nt.nodes.new('ShaderNodeUVMap'); nt.links.new(uv.outputs['UV'], it.inputs['Vector'])
        nt.links.new(it.outputs['Color'], p.inputs['Base Color'])
        if mat.blend_method != 'OPAQUE' or alpha < 1: nt.links.new(it.outputs['Alpha'], p.inputs['Alpha'])
    else:
        put('Base Color', color)
    put('Roughness', rough); put('Metallic', metal); put('Coat Weight', coat); put('Coat Roughness', coat_rough)
    put('Transmission Weight', transmission); put('IOR', ior); put('Subsurface Weight', sss)
    put('Specular IOR Level', spec); put('Anisotropic', aniso)
    if alpha < 1 and old_img is None: put('Alpha', alpha)
    if emission is not None:
        put('Emission Color', emission); p.inputs['Emission Strength'].default_value = estr
    if sss: p.inputs['Subsurface Radius'].default_value = (0.004, 0.004, 0.003); p.inputs['Subsurface Scale'].default_value = 1.0
    return nt, p

def srgb(h):
    def c(v):
        v /= 255.0
        return v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4
    return (c((h >> 16) & 255), c((h >> 8) & 255), c(h & 255), 1.0)

M = bpy.data.materials
def mat(name): return M.get(name)

# ------------------------------------------------------------------ scene edits
for o in list(O):
    if o.type == 'LIGHT': delete([o])
cam = O['shotcam']
sc.camera = cam

# the code-built building: 'environment' (generic exporter) or top_5_Group + floor (first export)
env_roots = [o for o in (O.get('environment'), O.get('top_5_Group'), O.get('floor')) if o is not None]
env_objs = [x for r in env_roots for x in descendants(r) + [r]]
HAS_LAMP_MESH = any(o.type == 'MESH' and o.material_slots and o.material_slots[0].material and o.material_slots[0].material.name.split('.')[0] == 'lamp' for o in env_objs)
def _wbox(o):
    ps = [o.matrix_world @ Vector(c) for c in o.bound_box]
    return [min(p[i] for p in ps) for i in range(3)], [max(p[i] for p in ps) for i in range(3)]
def _is_shell(o):
    lo, hi = _wbox(o)
    if hi[2] > args.shell_z: return True                                   # walls, columns, ceiling, lamps, overhead runs
    flat = hi[2] - lo[2] < 0.03 and lo[2] < 0.05
    if flat and (hi[0] - lo[0]) * (hi[1] - lo[1]) > 20.0: return not args.keep_floor  # the floor (the photo has its own)
    if flat and not args.keep_tape: return True                            # floor markings: off unless asked for
    return False
if args.version in ('B', 'H') and args.keep_mid:
    # merged (baked) meshes can mix shell and props: drop the shell's connected pieces inside them with bmesh
    import bmesh
    meshes = [o for o in env_objs if o.type == 'MESH' and o.name in O]
    for o in [o for o in meshes if _is_shell(o) and len(o.data.polygons) > 64]:
        o.data = o.data.copy(); bm = bmesh.new(); bm.from_mesh(o.data); bm.faces.ensure_lookup_table()
        mw = o.matrix_world; seen = set(); kill = []
        for f0 in bm.faces:
            if f0.index in seen: continue
            comp, st = [], [f0]; seen.add(f0.index)
            while st:
                f = st.pop(); comp.append(f)
                for e in f.edges:
                    for g in e.link_faces:
                        if g.index not in seen: seen.add(g.index); st.append(g)
            ps = [mw @ v.co for f in comp for v in f.verts]
            lo = [min(p[i] for p in ps) for i in range(3)]; hi = [max(p[i] for p in ps) for i in range(3)]
            flat = hi[2] - lo[2] < 0.03 and lo[2] < 0.05
            if hi[2] > args.shell_z or (flat and ((hi[0] - lo[0]) * (hi[1] - lo[1]) > 20.0 or not args.keep_tape)): kill += comp
        if kill:
            bmesh.ops.delete(bm, geom=list(set(kill)), context='FACES')
            bm.to_mesh(o.data)
        bm.free()
    roots = set(env_roots)
    env_now = [x for r in env_roots if r.name in O for x in descendants(r)]
    shell = [o for o in env_now if o.type == 'MESH' and (len(o.data.polygons) == 0 or (_is_shell(o) and len(o.data.polygons) <= 64))]
    print('keep-mid: shell parts', len(shell), 'kept meshes', sum(1 for o in env_now if o.type == 'MESH') - len(shell))
    delete(shell)
elif args.version in ('B', 'H'):
    delete(env_objs)
else:
    # open the building to the HDRI: the ceiling and anything above 5 m stop casting shadows (still seen and bounced)
    from mathutils import Vector as _V
    for o in env_objs:
        if o.type != 'MESH': continue
        zs = [(o.matrix_world @ _V(v)).z for v in o.bound_box]
        mn = o.material_slots[0].material.name if o.material_slots and o.material_slots[0].material else ''
        if mn.startswith('mat_8a8c8e') or (min(zs) > 5.0 and mn.split('.')[0] != 'lamp'):
            o.visible_shadow = False
        if mn.split('.')[0] == 'wall' or mn.startswith('color:7f8a91'):
            o.visible_shadow = False     # walls are one merged mesh: let the sky photo in, keep them visible

# ------------------------------------------------------------------ materials
def ph(name, scale, tint=None, rough_mul=1.0, rough_add=0.0, nstr=1.0, metal=0.0, coat=0.0):
    def make(m):
        nt, out = new_tree(m)
        p = nt.nodes.new('ShaderNodeBsdfPrincipled'); nt.links.new(p.outputs['BSDF'], out.inputs['Surface'])
        c, r, nm = texset(nt, name, scale)
        if tint is not None: c = mixcol(nt, 1.0, c, tint, 'MULTIPLY')
        nt.links.new(c, p.inputs['Base Color'])
        rr = math_node(nt, 'MULTIPLY_ADD', r, rough_mul) if False else maprange(nt, r, 0, 1, rough_add, rough_add + rough_mul)
        nt.links.new(rr, p.inputs['Roughness'])
        nm.inputs['Strength'].default_value = nstr; nt.links.new(nm.outputs['Normal'], p.inputs['Normal'])
        p.inputs['Metallic'].default_value = metal; p.inputs['Coat Weight'].default_value = coat
        return nt, p
    return make

def rough_noise(lo, hi, scale=6.0, detail=6.0, grime=False):
    """Roughness that varies (smudges, wear). With grime, an extra fine scuff layer."""
    def f(nt):
        r = maprange(nt, noise(nt, scale, detail, 0.6), 0.3, 0.7, lo, hi)
        if grime or args.grime:
            s = maprange(nt, noise(nt, scale * 9, 8.0, 0.7, distortion=1.5), 0.55, 0.75, 0.0, (hi - lo) * 1.2 + 0.08)
            r = math_node(nt, 'ADD', r, s)
        return r
    return f

def cardboard(m, inside=False):
    nt, out = new_tree(m)
    p = nt.nodes.new('ShaderNodeBsdfPrincipled'); nt.links.new(p.outputs['BSDF'], out.inputs['Surface'])
    k1 = srgb(0xb08a5e) if not inside else srgb(0xc2a27c)
    k2 = srgb(0x9a7148) if not inside else srgb(0xae8c64)
    mott = maprange(nt, noise(nt, 9.0, 8.0, 0.62), 0.35, 0.65, 0, 1)
    col = mixcol(nt, mott, k1, k2)
    fib = maprange(nt, noise(nt, 900.0, 2.0, 0.5), 0.3, 0.7, 0.93, 1.05)
    col = mixcol(nt, 1.0, col, fib, 'MULTIPLY') if False else col
    if args.grime:
        dirt = maprange(nt, noise(nt, 3.0, 6.0, 0.7, distortion=0.8), 0.55, 0.8, 0.0, 0.35)
        col = mixcol(nt, dirt, col, srgb(0x6e5238))
    nt.links.new(col, p.inputs['Base Color'])
    p.inputs['Roughness'].default_value = 0.88
    p.inputs['Specular IOR Level'].default_value = 0.35
    p.inputs['Sheen Weight'].default_value = 0.25; p.inputs['Sheen Roughness'].default_value = 0.6
    # flutes: faint vertical ridges under the liner, plus fibre bump
    tc = nt.nodes.new('ShaderNodeTexCoord')
    wv = nt.nodes.new('ShaderNodeTexWave'); wv.wave_type = 'BANDS'; wv.bands_direction = 'X'
    wv.inputs['Scale'].default_value = 0.6 / 0.0075 / 6.28 * 6.28; wv.inputs['Distortion'].default_value = 0.4
    nt.links.new(tc.outputs['Object'], wv.inputs['Vector'])
    h = math_node(nt, 'ADD', math_node(nt, 'MULTIPLY', wv.outputs['Fac'], 0.6), noise(nt, 600.0, 3.0, 0.5))
    bump = nt.nodes.new('ShaderNodeBump'); bump.inputs['Strength'].default_value = 0.08; bump.inputs['Distance'].default_value = 0.0004
    nt.links.new(h, bump.inputs['Height']); nt.links.new(bump.outputs['Normal'], p.inputs['Normal'])

def _tote(m):
    c = base_color(m)
    nt, p = bsdf(m, color=c, rough=0.5)
    _, r, nm = texset(nt, 'weathered_pvc_tank', 0.8)
    nt.links.new(maprange(nt, r, 0.2, 1.0, 0.38, 0.7), p.inputs['Roughness'])
    nm.inputs['Strength'].default_value = 0.15; nt.links.new(nm.outputs['Normal'], p.inputs['Normal'])

def _board(m, inside=False):
    p = principled_of(m)
    textured = p is not None and p.inputs['Base Color'].is_linked
    c = base_color(m)
    if p is not None and not textured and min(c[:3]) > 0.6:     # plain white board (no kraft texture)
        bsdf(m, color=c, rough=0.85, spec=0.35); return
    cardboard(m, inside=inside)
    if textured and max(c[:3]) < 0.98:                           # tinted board tone: multiply the kraft by the tint
        nt = m.node_tree; pp = principled_of(m)
        src = pp.inputs['Base Color'].links[0].from_socket
        nt.links.new(mixcol(nt, 1.0, src, c, 'MULTIPLY'), pp.inputs['Base Color'])

def _generic(m):
    """Unknown material: keep what the exporter carried (colour, maps, metalness, transmission), but no surface is
    perfectly uniform: add a little roughness variation around the authored value."""
    p = principled_of(m)
    if p is None or p.inputs['Roughness'].is_linked: return
    r0 = p.inputs['Roughness'].default_value
    nt = m.node_tree
    nt.links.new(rough_noise(max(0.02, r0 - 0.06), min(1.0, r0 + 0.08), 7.0)(nt), p.inputs['Roughness'])

RULES = {
    # floor (old export) and building
    'mat_c4c6c6': lambda m: ph('hangar_concrete_floor', 2.0, tint=(0.9, 0.9, 0.92, 1), rough_mul=0.5, rough_add=0.45, nstr=0.6)(m),
    'auto_MeshPhysical_c4c6c6_r62_m0': lambda m: ph('hangar_concrete_floor', 2.0, tint=(0.9, 0.9, 0.92, 1), rough_mul=0.5, rough_add=0.45, nstr=0.6)(m),
    'lamp': lambda m: bsdf(m, color=(0.1, 0.1, 0.1, 1), emission=(1.0, 0.96, 0.9, 1), estr=args.lamp_estr),
    'window': lambda m: bsdf(m, color=(0, 0, 0, 1), emission=(0.9, 0.95, 1.0, 1), estr=6.0),
    'wall': lambda m: bsdf(m, rough=0.75, keep_image=True),
    # station structure
    'alu': lambda m: bsdf(m, color=srgb(0xd0d3d6), metal=1.0, rough=rough_noise(0.28, 0.42, 4.0), aniso=0.4),
    'aluDark': lambda m: bsdf(m, color=srgb(0x3b3e41), metal=0.7, rough=rough_noise(0.35, 0.5)),
    'steelPaint': lambda m: ph('painted_metal_shutter', 1.2, tint=srgb(0x9aa2a8), rough_mul=0.35, rough_add=0.32, nstr=0.25)(m),
    'roller': lambda m: bsdf(m, color=srgb(0xc3c7cb), metal=1.0, rough=rough_noise(0.22, 0.38, 20.0)),
    'worktop': lambda m: bsdf(m, color=srgb(0x6f7478), rough=rough_noise(0.45, 0.62, 5.0), coat=0.1),
    'rubber': lambda m: bsdf(m, color=srgb(0x1d1e1f), rough=0.82, spec=0.3),
    'blackPlastic': lambda m: bsdf(m, color=srgb(0x1a1b1c), rough=rough_noise(0.45, 0.6)),
    'tote': _tote, 'toteGrey': _tote,
    'board': _board, 'boardInside': lambda m: _board(m, inside=True),
    'tape': lambda m: bsdf(m, color=srgb(0xb7925c), rough=0.28, coat=0.5, alpha=0.88),
    'label': lambda m: bsdf(m, rough=0.55, keep_image=True),
    'print1': lambda m: bsdf(m, rough=0.55, keep_image=True), 'print2': lambda m: bsdf(m, rough=0.55, keep_image=True), 'print3': lambda m: bsdf(m, rough=0.55, keep_image=True),
    # products
    'hdpeWhite': lambda m: bsdf(m, color=srgb(0xf0eee8), rough=rough_noise(0.28, 0.4, 30), sss=0.25, coat=0.2),
    'hdpeSage': lambda m: bsdf(m, color=srgb(0xc9d3c4), rough=rough_noise(0.28, 0.4, 30), sss=0.25, coat=0.2),
    'petAmber': lambda m: bsdf(m, color=srgb(0xa0561c), rough=0.06, transmission=1.0, ior=1.57),
    'glass': lambda m: bsdf(m, color=(0.95, 0.97, 0.96, 1), rough=0.02, transmission=1.0, ior=1.5),
    'capWhite': lambda m: bsdf(m, color=srgb(0xe6e4dd), rough=0.45), 'capDark': lambda m: bsdf(m, color=srgb(0x2b302d), rough=0.45),
    'jarFill': lambda m: bsdf(m, color=srgb(0xa8642a), rough=0.35, sss=0.3), 'jarFill2': lambda m: bsdf(m, color=srgb(0x6f2a28), rough=0.4, sss=0.3),
    'lidMetal': lambda m: bsdf(m, color=srgb(0xd6d4cc), metal=1.0, rough=0.3),
    'lidGreen': lambda m: bsdf(m, color=srgb(0x2c4a3a), metal=0.6, rough=0.35, coat=0.6),
    'labelA': lambda m: bsdf(m, rough=0.5, keep_image=True), 'labelB': lambda m: bsdf(m, rough=0.5, keep_image=True), 'labelC': lambda m: bsdf(m, rough=0.5, keep_image=True),
    'camBody': lambda m: bsdf(m, color=srgb(0x2a2c2e), rough=0.45), 'camGlass': lambda m: bsdf(m, color=srgb(0x050607), rough=0.05, coat=1.0),
}
# arms: painted aluminium castings, blue caps, black plastic / rubber on the gripper (old and new material names)
_link = lambda m: bsdf(m, color=srgb(0xc9ccce), rough=rough_noise(0.3, 0.42, 8.0), coat=0.25, coat_rough=0.3)
_joint = lambda m: bsdf(m, color=srgb(0x585c60), rough=rough_noise(0.32, 0.45, 8.0), coat=0.2, coat_rough=0.3)
_cap = lambda m: bsdf(m, color=srgb(0x8fb2cb), rough=rough_noise(0.3, 0.4, 8.0), coat=0.35, coat_rough=0.25)
_blk = lambda m: bsdf(m, color=srgb(0x161718), rough=rough_noise(0.42, 0.62, 12.0))
_seal = lambda m: bsdf(m, color=srgb(0x1a1b1c), rough=0.7, spec=0.35)
_gmet = lambda m: bsdf(m, color=srgb(0xb4b8bc), metal=1.0, rough=rough_noise(0.3, 0.45, 15.0))
RULES.update({'LinkGrey': _link, 'link': _link, 'JointGrey': _joint, 'joint': _joint, 'URBlue': _cap, 'cap': _cap,
              'Black': _blk, 'black': _blk, 'Material_004': _blk, 'm4': _blk, 'gripperBody': _blk, 'seal': _seal,
              'grey': _gmet, 'Material_003': _gmet, 'm3': _gmet, 'gripperMetal': _gmet})
for n in ('rackUpright', 'rackBeam', 'wireDeck', 'wallLow'):
    RULES[n] = lambda m: bsdf(m, rough=rough_noise(0.4, 0.6, 3.0))

# humanoid (src/humanoid/materials.js; the exporter prefixes its names with hum_ so alu, aluDark and rubber keep their own look)
def _sheen(w, tint=None, rough=0.5):
    def f(r):
        nt, p = r; p.inputs['Sheen Weight'].default_value = w; p.inputs['Sheen Roughness'].default_value = rough
        if tint: p.inputs['Sheen Tint'].default_value = tint
        return r
    return f
_shell = lambda hexc, lo, hi, sheen: (lambda m: _sheen(sheen, rough=0.8)(bsdf(m, color=srgb(hexc), rough=rough_noise(lo, hi, 9.0), coat=0.15, coat_rough=0.35, spec=0.45)))
RULES.update({
    'hum_shell': _shell(0xa7a39b, 0.36, 0.48, 0.15), 'hum_shellSatin': _shell(0xaca89f, 0.26, 0.36, 0.15),
    'hum_shellMatte': _shell(0x9e9a93, 0.55, 0.68, 0.3),
    'hum_graphite': lambda m: bsdf(m, color=srgb(0x2a2c30), rough=rough_noise(0.38, 0.5, 10.0), spec=0.5),
    'hum_graphiteMatte': lambda m: bsdf(m, color=srgb(0x303236), rough=rough_noise(0.62, 0.76, 10.0), spec=0.45),
    'hum_fabric': lambda m: _sheen(0.6, srgb(0x9a9ca2), 0.55)(bsdf(m, color=srgb(0x36383c), rough=0.9, spec=0.25)),
    'hum_fabricLight': lambda m: _sheen(0.6, srgb(0xd8d6d0), 0.55)(bsdf(m, color=srgb(0x7f7c77), rough=0.9, spec=0.25)),
    'hum_alu': lambda m: bsdf(m, color=srgb(0xc6cad0), metal=1.0, rough=rough_noise(0.2, 0.32, 12.0), aniso=0.3),
    'hum_aluDark': lambda m: bsdf(m, color=srgb(0x5a5e65), metal=1.0, rough=rough_noise(0.28, 0.4, 12.0)),
    'hum_rubber': lambda m: bsdf(m, color=srgb(0x1c1d1f), rough=0.86, spec=0.35),
    'hum_visor': lambda m: bsdf(m, color=srgb(0x06080b), rough=0.06, coat=1.0, coat_rough=0.03, ior=1.55),
    'hum_lensInner': lambda m: bsdf(m, color=srgb(0x111418), metal=0.6, rough=0.25),
    'hum_amber': lambda m: bsdf(m, color=srgb(0x2a1a08), rough=0.3, emission=srgb(0xffa634), estr=2.2),
    'hum_amberPaint': lambda m: bsdf(m, color=srgb(0xd98a2b), rough=rough_noise(0.4, 0.52, 8.0)),
    'hum_indicator': lambda m: bsdf(m, color=srgb(0xdfe6ee), rough=0.2, emission=srgb(0xe8f0ff), estr=2.0),
})

# stainless and aluminium structure (food plant, racks): satin with a faint, fine brushing. The scene's brushed
# roughness map is far too coarse at clip size (zebra stripes on uprights), so it is dropped here.
_ss = lambda hexc, lo, hi: (lambda m: bsdf(m, color=srgb(hexc), metal=1.0, rough=(lo + hi) / 2, aniso=0.2))  # even satin: no noise, no scuffs
RULES.update({
    'stainless:brushed': _ss(0xc9ccce, 0.3, 0.36), 'stainless:satin': _ss(0xcfd2d4, 0.27, 0.33),
    'stainless:dull': _ss(0xbcbfc1, 0.42, 0.52),
    'rackAl': _ss(0xbfc3c6, 0.36, 0.44), 'sheetAl': _ss(0xb5b9bc, 0.38, 0.48),
})

# terry cloth (fold-towels): matte, soft sheen at grazing angles, no hard highlight, a fine pile bump that follows the
# cloth (UV space, so it does not swim on the deforming towel)
def _terry(hexc):
    def f(m):
        nt, p = bsdf(m, color=srgb(hexc), rough=0.95, spec=0.15)
        p.inputs['Sheen Weight'].default_value = 1.0; p.inputs['Sheen Roughness'].default_value = 0.45
        p.inputs['Sheen Tint'].default_value = (1, 1, 1, 1)
        bump = nt.nodes.new('ShaderNodeBump'); bump.inputs['Strength'].default_value = 0.25; bump.inputs['Distance'].default_value = 0.002
        nt.links.new(noise(nt, 300.0, 2.0, 0.6, coords='UV'), bump.inputs['Height'])
        nt.links.new(bump.outputs['Normal'], p.inputs['Normal'])
        return nt, p
    return f
RULES.update({'terry': _terry(0xeeede6), 'terryBlue': _terry(0x9cb4cf)})

def setup_materials():
    for m in list(bpy.data.materials):
        base = m.name.split('.')[0]
        if base in RULES: RULES[base](m)
        elif base.startswith('plastic:'): _tote(m)
        else: _generic(m)

setup_materials()

_RN = [k for k in args.renormal_by.split(',') if k]
if _RN:
    _n = 0
    for o in O:
        if o.type != 'MESH' or not ('ALL' in _RN or any(sl.material and any(k in sl.material.name for k in _RN) for sl in o.material_slots)): continue
        me = o.data
        if 'custom_normal' in me.attributes: me.attributes.remove(me.attributes['custom_normal'])
        me.set_sharp_from_angle(angle=math.radians(30)); _n += 1
    print('renormal', _RN, _n)

# thin leaves: a single sheet seen from both sides lets some light through (back-lit leaves glow green, not dark card)
for _kv in filter(None, args.translucent_by.split(',')):
    _k, _v = _kv.split('='); _n = 0
    for m in bpy.data.materials:
        p = principled_of(m)
        if _k not in m.name or p is None or not p.outputs['BSDF'].links: continue
        nt = m.node_tree; out = p.outputs['BSDF'].links[0].to_socket
        tr = nt.nodes.new('ShaderNodeBsdfTranslucent'); mix = nt.nodes.new('ShaderNodeMixShader')
        if p.inputs['Base Color'].is_linked: nt.links.new(p.inputs['Base Color'].links[0].from_socket, tr.inputs['Color'])
        else: tr.inputs['Color'].default_value = tuple(min(1.0, c * 1.4) for c in p.inputs['Base Color'].default_value[:3]) + (1,)
        if p.inputs['Normal'].is_linked: nt.links.new(p.inputs['Normal'].links[0].from_socket, tr.inputs['Normal'])
        mix.inputs['Fac'].default_value = float(_v)
        nt.links.new(p.outputs['BSDF'], mix.inputs[1]); nt.links.new(tr.outputs['BSDF'], mix.inputs[2]); nt.links.new(mix.outputs['Shader'], out)
        _n += 1
    print('translucent', _k, _v, _n)
for _kv in filter(None, args.sss_by.split(',')):
    _k, _v = _kv.split('='); _n = 0
    for m in bpy.data.materials:
        p = principled_of(m)
        if _k not in m.name or p is None: continue
        p.inputs['Subsurface Weight'].default_value = float(_v)
        p.inputs['Subsurface Radius'].default_value = (0.01, 0.003, 0.002); p.inputs['Subsurface Scale'].default_value = 1.0
        _n += 1
    print('subsurface', _k, _v, _n)

# userData.fixture = true (glTF extras -> object property): a real light fixture. Its emissive material lights the scene.
def _flagged(o):  # userData.fixture on the mesh or on a group above it (laundry battens flag the group)
    while o is not None:
        if o.get('fixture'): return True
        o = o.parent
    return False
FIXTURES = [o for o in O if o.type == 'MESH' and _flagged(o)]
_GAIN_BY = [(kv.split('=')[0], float(kv.split('=')[1])) for kv in args.fixture_gain_by.split(',') if kv]
# fixture materials: those on flagged meshes, plus any named in --fixture-gain-by (for scenes whose baked meshes lost
# the flag, e.g. a fixture group merged by bakeStatic). A material shared by many fixtures gets the gain once.
_cands = {sl.material for o in FIXTURES for sl in o.material_slots if sl.material}
_cands |= {m for m in bpy.data.materials if any(k in m.name for k, _ in _GAIN_BY)}
_FIX_MATS = set()
for mt in _cands:
    p = principled_of(mt)
    if p is None: continue
    _FIX_MATS.add(mt.name)
    _g = args.fixture_gain
    for _k, _v in _GAIN_BY:
        if _k in mt.name: _g = _v
    _e = p.inputs['Emission Strength'].default_value  # keep dimmed fixtures dim (ratios as authored); 0 means 1
    p.inputs['Emission Strength'].default_value = (_e if _e > 0 else 1.0) * _g
    mt.cycles.emission_sampling = 'AUTO'
    if args.fixture_color and not p.inputs['Emission Color'].is_linked:
        p.inputs['Emission Color'].default_value = (*map(float, args.fixture_color.split(',')), 1.0)
print('fixtures', len(FIXTURES), 'materials', len(_FIX_MATS))
for _kv in filter(None, args.glow_by.split(',')):
    _k, _v = _kv.split('=')
    for m in bpy.data.materials:
        p = principled_of(m)
        if _k not in m.name or p is None: continue
        if p.inputs['Base Color'].is_linked: nt = m.node_tree; nt.links.new(p.inputs['Base Color'].links[0].from_socket, p.inputs['Emission Color'])
        else: p.inputs['Emission Color'].default_value = p.inputs['Base Color'].default_value
        p.inputs['Emission Strength'].default_value = float(_v)
        m.cycles.emission_sampling = 'NONE'   # never sampled as a light: it only shows, it lights nothing
        print('glow', m.name, _v)
if args.small_emit_gain != 1.0:
    _n = 0
    for m in bpy.data.materials:
        p = principled_of(m)
        if m.name in _FIX_MATS or p is None or p.inputs['Emission Strength'].default_value <= 0: continue
        if max(p.inputs['Emission Color'].default_value[:3]) <= 0: continue
        p.inputs['Emission Strength'].default_value *= args.small_emit_gain; _n += 1
    print('small emitters', _n)

# thin glass panes (greenhouse roof, windows, door lites): a refractive pane blocks direct light in a path tracer
# (no caustics), so a sunlit room behind glass goes dark. Panes stop casting shadows; bottles and jars (not thin) keep them.
PANES = 0
if not args.pane_shadows:
    for o in O:
        if o.type != 'MESH' or not o.material_slots: continue
        ps = [principled_of(sl.material) for sl in o.material_slots if sl.material]
        if not ps or any(p is None or p.inputs['Transmission Weight'].is_linked or p.inputs['Transmission Weight'].default_value < 0.9 for p in ps): continue
        _pm = [x for x in args.pane_mats.split(',') if x]
        if min(o.dimensions) < 0.02 or (_pm and all(sl.material and sl.material.name.split('.')[0] in _pm for sl in o.material_slots)):
            o.visible_shadow = False; PANES += 1
print('glass panes without shadow', PANES)

# ------------------------------------------------------------------ world (HDRI)
def _sidecar():
    import json
    for f in (args.glb.replace('.glb', '.json'), os.path.join(os.path.dirname(args.glb), 'cam.json')):
        if os.path.exists(f):
            d = json.load(open(f)); return d.get('camInfo', d)
    return {}
if args.hdri == 'auto':
    sd = _sidecar(); pt = sd.get('pathtrace') or {}
    cand = pt.get('hdri') or next((h for h in sd.get('hdris', []) if h.endswith('.hdr')), '')
    import re as _re
    args.hdri = _re.sub(r'_\d+k\.(hdr|exr)$', '', cand) if cand else 'empty_warehouse_01'
    if 'rot' in pt: args.rot = pt['rot']
    print('HDRI', args.hdri)
_hp = os.path.join(HDRI, f'{args.hdri}_4k.hdr')
if not os.path.exists(_hp):  # fetch the 4k file from Poly Haven (CC0)
    import json, urllib.request
    op = urllib.request.build_opener(); op.addheaders = [('User-Agent', 'pathtrace-spike/0.1')]
    url = json.load(op.open(f'https://api.polyhaven.com/files/{args.hdri}'))['hdri']['4k']['hdr']['url']
    open(_hp, 'wb').write(op.open(url).read()); print('downloaded', url)
    with open(os.path.join(ROOT, 'assets', 'downloads.log'), 'a') as f: f.write(f'{args.hdri}_4k.hdr\t{url}\tCC0 (Poly Haven)\n')

world = bpy.data.worlds.new('W'); sc.world = world
world.use_nodes = True
wt = world.node_tree
for n in list(wt.nodes): wt.nodes.remove(n)
wo = wt.nodes.new('ShaderNodeOutputWorld')
bg = wt.nodes.new('ShaderNodeBackground'); bg.inputs['Strength'].default_value = args.hdri_strength
env = wt.nodes.new('ShaderNodeTexEnvironment'); env.image = img(os.path.join(HDRI, f'{args.hdri}_4k.hdr'), 'Linear Rec.709')
tc = wt.nodes.new('ShaderNodeTexCoord'); mp = wt.nodes.new('ShaderNodeMapping')
mp.inputs['Rotation'].default_value = (0, 0, math.radians(args.rot))
wt.links.new(tc.outputs['Generated'], mp.inputs['Vector']); wt.links.new(mp.outputs['Vector'], env.inputs['Vector'])
wt.links.new(env.outputs['Color'], bg.inputs['Color']); wt.links.new(bg.outputs['Background'], wo.inputs['Surface'])

# ------------------------------------------------------------------ lights (A): area lights at the code-built high-bay fixtures
if args.version == 'A' and args.lamp_w > 0:
    for ix in range(-2, 3):
        for iz in range(-2, 2):
            lx, lz = ix * 3.6, iz * 3.4 - 1.5
            ld = bpy.data.lights.new(f'bay_{ix}_{iz}', 'AREA'); ld.shape = 'DISK'; ld.size = 0.44
            ld.energy = args.lamp_w; ld.color = (1.0, 0.96, 0.9)
            lo = bpy.data.objects.new(ld.name, ld); lo.location = (lx, -lz, 7.12); sc.collection.objects.link(lo)

# ------------------------------------------------------------------ B: ground-projected HDRI dome + shadow catcher
if args.version in ('B', 'H'):
    cx, cy = map(float, args.cap_xy.split(','))
    hc = args.cap_height
    bpy.ops.mesh.primitive_uv_sphere_add(segments=128, ring_count=64, radius=40.0, location=(cx, cy, 0))
    dome = bpy.context.active_object; dome.name = 'photo_dome'
    for v in dome.data.vertices:
        if v.co.z < 0: v.co.z = 0.0
    dome.location.z = -0.002
    for p in dome.data.polygons: p.use_smooth = True
    dm = bpy.data.materials.new('photo_dome'); nt, out = new_tree(dm)
    geo = nt.nodes.new('ShaderNodeNewGeometry')
    vsub = nt.nodes.new('ShaderNodeVectorMath'); vsub.operation = 'SUBTRACT'; vsub.inputs[1].default_value = (cx, cy, hc)
    nt.links.new(geo.outputs['Position'], vsub.inputs[0])
    vn = nt.nodes.new('ShaderNodeVectorMath'); vn.operation = 'NORMALIZE'; nt.links.new(vsub.outputs['Vector'], vn.inputs[0])
    mp2 = nt.nodes.new('ShaderNodeMapping'); mp2.inputs['Rotation'].default_value = (0, 0, math.radians(args.rot))
    nt.links.new(vn.outputs['Vector'], mp2.inputs['Vector'])
    e2 = nt.nodes.new('ShaderNodeTexEnvironment'); e2.image = env.image; nt.links.new(mp2.outputs['Vector'], e2.inputs['Vector'])
    em = nt.nodes.new('ShaderNodeEmission'); em.inputs['Strength'].default_value = args.hdri_strength
    nt.links.new(e2.outputs['Color'], em.inputs['Color']); nt.links.new(em.outputs['Emission'], out.inputs['Surface'])
    dm.cycles.emission_sampling = 'NONE'  # camera-only backdrop: never sample it as a light
    dome.data.materials.append(dm)
    for k in ('visible_diffuse', 'visible_glossy', 'visible_transmission', 'visible_volume_scatter', 'visible_shadow'):
        setattr(dome, k, False)
    if not (args.keep_mid and args.keep_floor):  # a kept floor slab takes the shadows itself
        bpy.ops.mesh.primitive_plane_add(size=24, location=(0, 0, 0))
        catcher = bpy.context.active_object; catcher.name = 'shadow_catcher'; catcher.is_shadow_catcher = True
        cm = bpy.data.materials.new('catcher'); bsdf(cm, color=(0.3, 0.3, 0.3, 1), rough=0.7); catcher.data.materials.append(cm)

# ------------------------------------------------------------------ humanoid (optional): replace the arms
if args.humanoid:
    rr = O['robotRoot']
    for c in descendants(rr):
        if c.name in O and c.type in ('MESH', 'EMPTY'):
            # keep the station table and its static parts; drop the arms, plates, wrist cameras
            pass
    import humanoid_swap
    humanoid_swap.swap(args, bsdf, srgb, rough_noise)

if args.grime:
    import grime
    grime.apply(args, bsdf, srgb, rough_noise, noise, maprange, mixcol, math_node, new_tree)

# ------------------------------------------------------------------ camera: real lens
cd = cam.data
import json as _json
_side = args.glb.replace('.glb', '.json')
if not os.path.exists(_side): _side = os.path.join(os.path.dirname(args.glb), 'cam.json')
CAMINFO = _json.load(open(_side)) if os.path.exists(_side) else {'fov': 27.0, 'focusPoint': [0.0, 0.965, 0.24]}
if 'camInfo' in CAMINFO: CAMINFO = CAMINFO['camInfo']
cd.sensor_fit = 'VERTICAL'; cd.sensor_height = 24.0; cd.sensor_width = 24.0 * W / H
cd.lens = 12.0 / math.tan(math.radians(CAMINFO['fov'] / 2))
cd.dof.use_dof = args.fstop > 0
fx, fy, fz = CAMINFO['focusPoint']
fp = Vector((fx, -fz, fy))
cd.dof.focus_distance = (fp - cam.matrix_world.translation).length
cd.dof.aperture_fstop = max(args.fstop, 0.5)
cd.dof.aperture_blades = 7; cd.dof.aperture_rotation = math.radians(12)
cd.clip_start = 0.05; cd.clip_end = 200
if args.fill_w > 0:  # motivated as one more lit ceiling run over the aisle behind the camera
    _ld = bpy.data.lights.new('fill', 'AREA'); _ld.shape = 'RECTANGLE'; _ld.size = 2.0; _ld.size_y = 0.3
    _ld.energy = args.fill_w; _ld.color = (1.0, 0.98, 0.95); _ld.spread = math.radians(args.fill_spread)
    _lo = bpy.data.objects.new('fill', _ld); sc.collection.objects.link(_lo)
    _cm = cam.matrix_world
    _pos = _cm.translation - (_cm.to_3x3() @ Vector((0, 0, -1))) * 0.8 + Vector((0, 0, args.fill_up))
    _dir = (fp - _pos).normalized()
    _lo.matrix_world = Matrix.Translation(_pos) @ _dir.to_track_quat('-Z', 'Y').to_matrix().to_4x4()
    _lo.visible_camera = False   # the panel itself is never in shot
    _w = _lo.matrix_world.copy(); _lo.parent = cam; _lo.matrix_world = _w

# ------------------------------------------------------------------ render settings
r = sc.render; r.engine = 'CYCLES'; r.resolution_x = W; r.resolution_y = H; r.resolution_percentage = 100
r.threads_mode = 'FIXED'; r.threads = args.threads
cy_ = sc.cycles
cy_.device = 'CPU'; cy_.samples = args.samples; cy_.use_adaptive_sampling = True; cy_.adaptive_threshold = args.noise
cy_.adaptive_min_samples = 0
cy_.use_denoising = bool(args.denoise); cy_.denoiser = 'OPENIMAGEDENOISE'; cy_.denoising_input_passes = 'RGB_ALBEDO_NORMAL'
cy_.denoising_prefilter = 'ACCURATE'
cy_.max_bounces = args.bounces; cy_.diffuse_bounces = args.diffuse_bounces; cy_.glossy_bounces = args.glossy_bounces; cy_.seed = args.seed
cy_.transmission_bounces = 8; cy_.transparent_max_bounces = 8
cy_.caustics_reflective = False; cy_.caustics_refractive = False; cy_.blur_glossy = 1.0
cy_.sample_clamp_indirect = 10.0
r.film_transparent = False
if args.border:
    bx0, bx1, by0, by1 = map(float, args.border.split(','))
    r.use_border = True; r.use_crop_to_border = True
    r.border_min_x, r.border_max_x, r.border_min_y, r.border_max_y = bx0, bx1, by0, by1
sc.view_settings.view_transform = 'AgX'
try: sc.view_settings.look = args.look
except Exception as e: print('look', e)
sc.view_settings.exposure = args.exposure
r.image_settings.file_format = 'PNG'; r.image_settings.color_depth = '16'
os.makedirs(os.path.dirname(os.path.abspath(args.out)), exist_ok=True)
TMP_OUT = args.out[:-4] + '.part.png' if args.out.endswith('.png') else args.out + '.part.png'
r.filepath = TMP_OUT
if args.save_blend:
    bpy.ops.wm.save_as_mainfile(filepath=args.out.replace('.png', '.blend'))
def _render_and_log():
    t1 = time.time()
    bpy.ops.render.render(write_still=True)
    os.replace(TMP_OUT, args.out)  # atomic: a restart never sees a half-written frame
    dt = time.time() - t1
    total = time.time() - T_START
    print(f'RENDER_SECONDS {dt:.1f} {W}x{H} samples={args.samples} thr={args.noise}')
    with open(os.path.join(ROOT, 'out', args.log), 'a') as f:
        f.write(f'{os.path.basename(args.out)}\t{W}x{H}\tsamples={args.samples}\tthr={args.noise}\tbounces={args.bounces}\tthreads={args.threads}\trender={dt:.1f}s\ttotal={total:.1f}s\n')
    return dt

if not globals().get('NO_RENDER'):  # render_static.py sets NO_RENDER: it sets the scene up once and renders the frames itself
    _render_and_log()
