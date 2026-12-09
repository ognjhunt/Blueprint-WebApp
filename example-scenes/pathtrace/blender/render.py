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
ap.add_argument('--hdri', default='empty_warehouse_01')
ap.add_argument('--rot', type=float, default=0.0, help='HDRI rotation, degrees about Z')
ap.add_argument('--hdri-strength', type=float, default=1.0)
ap.add_argument('--exposure', type=float, default=0.0)
ap.add_argument('--fstop', type=float, default=2.8)
ap.add_argument('--cap-height', type=float, default=1.7, help='B: HDRI capture height above floor (m)')
ap.add_argument('--cap-xy', default='0.89,-2.26', help='B: HDRI capture point on the floor (Blender x,y)')
ap.add_argument('--grime', action='store_true')
ap.add_argument('--humanoid', default='')
ap.add_argument('--look', default='AgX - Medium High Contrast')
ap.add_argument('--bounces', type=int, default=8)
ap.add_argument('--save-blend', action='store_true')
ap.add_argument('--lamp-w', type=float, default=300.0)
ap.add_argument('--border', default='')
ap.add_argument('--denoise', type=int, default=1)
ap.add_argument('--seed', type=int, default=0)
ap.add_argument('--diffuse-bounces', type=int, default=4)
ap.add_argument('--glossy-bounces', type=int, default=4)
ap.add_argument('--log', default='timings.log')
ap.add_argument('--threads', type=int, default=4)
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
    out = []
    st = list(o.children)
    while st:
        c = st.pop(); out.append(c); st.extend(c.children)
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

site = O.get('top_5_Group')
floor = O.get('floor')
if args.version in ('B', 'H'):
    delete(descendants(site) + [site, floor])
else:
    # open the building to the sky photo: ceiling and the wall behind the camera go; lamps become area lights
    for o in descendants(site):
        if o.type != 'MESH': continue
        mn = o.material_slots[0].material.name if o.material_slots and o.material_slots[0].material else ''
        if mn == 'mat_8a8c8e': delete([o])           # ceiling
for o in list(O):
    if o.type == 'MESH' and o.name in O and o.data.materials and o.data.materials[0] and o.data.materials[0].name == 'wall':
        # front wall (behind the camera) only
        if o.matrix_world.translation.y < -6: delete([o])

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

def setup_materials():
    G = args.grime
    # ---- floor (A) : scanned concrete
    if mat('mat_c4c6c6'):
        ph('hangar_concrete_floor', 2.0, tint=(0.9, 0.9, 0.92, 1), rough_mul=0.5, rough_add=0.45, nstr=0.6)(mat('mat_c4c6c6'))
    # ---- station structure
    if mat('alu'): bsdf(mat('alu'), color=srgb(0xd0d3d6), metal=1.0, rough=rough_noise(0.28, 0.42, 4.0), aniso=0.4)
    if mat('aluDark'): bsdf(mat('aluDark'), color=srgb(0x3b3e41), metal=0.7, rough=rough_noise(0.35, 0.5))
    if mat('steelPaint'):
        ph('painted_metal_shutter', 1.2, tint=srgb(0x9aa2a8), rough_mul=0.35, rough_add=0.32, nstr=0.25)(mat('steelPaint'))
    if mat('roller'): bsdf(mat('roller'), color=srgb(0xc3c7cb), metal=1.0, rough=rough_noise(0.22, 0.38, 20.0))
    if mat('worktop'): bsdf(mat('worktop'), color=srgb(0x6f7478), rough=rough_noise(0.45, 0.62, 5.0), coat=0.1)
    if mat('rubber'): bsdf(mat('rubber'), color=srgb(0x1d1e1f), rough=0.82, spec=0.3)
    if mat('blackPlastic'): bsdf(mat('blackPlastic'), color=srgb(0x1a1b1c), rough=rough_noise(0.45, 0.6))
    for n in ('tote', 'toteGrey'):
        if mat(n):
            c = base_color(mat(n))
            def make(nt, c=c):
                cc, r, nm = texset(nt, 'weathered_pvc_tank', 0.8)
                return cc, r
            nt, p = bsdf(mat(n), color=c, rough=0.5)
            _, r, nm = texset(nt, 'weathered_pvc_tank', 0.8)
            nt.links.new(maprange(nt, r, 0.2, 1.0, 0.38, 0.7), p.inputs['Roughness'])
            nm.inputs['Strength'].default_value = 0.15; nt.links.new(nm.outputs['Normal'], p.inputs['Normal'])
    if mat('board'): cardboard(mat('board'))
    if mat('boardInside'): cardboard(mat('boardInside'), inside=True)
    if mat('tape'): bsdf(mat('tape'), color=srgb(0xb7925c), rough=0.28, coat=0.5, alpha=0.88, keep_image=False)
    if mat('label'): bsdf(mat('label'), rough=0.55, keep_image=True)
    # ---- products
    if mat('hdpeWhite'): bsdf(mat('hdpeWhite'), color=srgb(0xf0eee8), rough=rough_noise(0.28, 0.4, 30), sss=0.25, coat=0.2)
    if mat('hdpeSage'): bsdf(mat('hdpeSage'), color=srgb(0xc9d3c4), rough=rough_noise(0.28, 0.4, 30), sss=0.25, coat=0.2)
    if mat('petAmber'): bsdf(mat('petAmber'), color=srgb(0xa0561c), rough=0.06, transmission=1.0, ior=1.57)
    if mat('glass'): bsdf(mat('glass'), color=(0.95, 0.97, 0.96, 1), rough=0.02, transmission=1.0, ior=1.5)
    if mat('capWhite'): bsdf(mat('capWhite'), color=srgb(0xe6e4dd), rough=0.45)
    if mat('capDark'): bsdf(mat('capDark'), color=srgb(0x2b302d), rough=0.45)
    if mat('jarFill'): bsdf(mat('jarFill'), color=srgb(0xa8642a), rough=0.35, sss=0.3)
    if mat('jarFill2'): bsdf(mat('jarFill2'), color=srgb(0x6f2a28), rough=0.4, sss=0.3)
    if mat('lidMetal'): bsdf(mat('lidMetal'), color=srgb(0xd6d4cc), metal=1.0, rough=0.3)
    if mat('lidGreen'): bsdf(mat('lidGreen'), color=srgb(0x2c4a3a), metal=0.6, rough=0.35, coat=0.6)
    for n in ('labelA', 'labelB', 'labelC'):
        if mat(n): bsdf(mat(n), rough=0.5, keep_image=True)
    # ---- arms: painted aluminium castings, blue caps, black/rubber gripper
    if mat('LinkGrey'): bsdf(mat('LinkGrey'), color=srgb(0xc9ccce), metal=0.0, rough=rough_noise(0.3, 0.42, 8.0), coat=0.25, coat_rough=0.3)
    if mat('JointGrey'): bsdf(mat('JointGrey'), color=srgb(0x585c60), metal=0.0, rough=rough_noise(0.32, 0.45, 8.0), coat=0.2, coat_rough=0.3)
    if mat('URBlue'): bsdf(mat('URBlue'), color=srgb(0x8fb2cb), metal=0.0, rough=rough_noise(0.3, 0.4, 8.0), coat=0.35, coat_rough=0.25)
    for n in ('Black', 'black', 'Material_004'):
        if mat(n): bsdf(mat(n), color=srgb(0x161718), rough=rough_noise(0.42, 0.62, 12.0))
    for n in ('grey', 'Material_003'):
        if mat(n): bsdf(mat(n), color=srgb(0xb4b8bc), metal=1.0, rough=rough_noise(0.3, 0.45, 15.0))
    if mat('camBody'): bsdf(mat('camBody'), color=srgb(0x2a2c2e), rough=0.45)
    if mat('camGlass'): bsdf(mat('camGlass'), color=srgb(0x050607), rough=0.05, coat=1.0)
    # ---- building (A)
    if mat('lamp'): bsdf(mat('lamp'), color=(0.1, 0.1, 0.1, 1), emission=(1.0, 0.96, 0.9, 1), estr=60.0)
    if mat('window'): bsdf(mat('window'), color=(0, 0, 0, 1), emission=(0.9, 0.95, 1.0, 1), estr=6.0)
    if mat('wall'): bsdf(mat('wall'), rough=0.75, keep_image=True)
    for n in ('rackUpright', 'rackBeam', 'wireDeck', 'wallLow'):
        if mat(n): bsdf(mat(n), rough=rough_noise(0.4, 0.6, 3.0))

setup_materials()

# ------------------------------------------------------------------ world (HDRI)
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
if args.version == 'A':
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
cd.sensor_fit = 'VERTICAL'; cd.sensor_height = 24.0; cd.sensor_width = 24.0 * W / H
cd.lens = 12.0 / math.tan(math.radians(27.0 / 2))
cd.dof.use_dof = True
fp = Vector((0.0, -0.24, 0.965))
cd.dof.focus_distance = (fp - cam.matrix_world.translation).length
cd.dof.aperture_fstop = args.fstop
cd.dof.aperture_blades = 7; cd.dof.aperture_rotation = math.radians(12)
cd.clip_start = 0.05; cd.clip_end = 200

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
r.filepath = args.out
if args.save_blend:
    bpy.ops.wm.save_as_mainfile(filepath=args.out.replace('.png', '.blend'))
t1 = time.time()
bpy.ops.render.render(write_still=True)
dt = time.time() - t1
total = time.time() - T_START
print(f'RENDER_SECONDS {dt:.1f} {W}x{H} samples={args.samples} thr={args.noise}')
with open(os.path.join(ROOT, 'out', args.log), 'a') as f:
    f.write(f'{os.path.basename(args.out)}\t{W}x{H}\tsamples={args.samples}\tthr={args.noise}\tbounces={args.bounces}\tthreads={args.threads}\trender={dt:.1f}s\ttotal={total:.1f}s\n')
