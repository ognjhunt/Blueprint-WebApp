"""Imperfection pass: real places are not clean. Called from render.py with --grime."""
import math, random
import bpy
from mathutils import Vector, Matrix, Euler

O = bpy.data.objects


def _mat_name(o):
    n = o.material_slots[0].material.name if o.type == 'MESH' and o.material_slots and o.material_slots[0].material else ''
    return n.split('.')[0]


def _desc(o):
    out, st = [], list(o.children)
    while st:
        c = st.pop(); out.append(c); st.extend(c.children)
    return out


def _rot_about(o, pivot, rot):
    o.matrix_world = Matrix.Translation(pivot) @ rot.to_matrix().to_4x4() @ Matrix.Translation(-pivot) @ o.matrix_world


def apply(args, bsdf, srgb, rough_noise, noise, maprange, mixcol, math_node, new_tree):
    rnd = random.Random(7)
    if getattr(args, 'no_jitter', False):
        _dust(srgb, noise, maprange, math_node); return
    props = O.get('props') or O.get('content')
    # ---------------------------------------------------------------- cartons: flaps and tape not square
    for g in (props.children if props else []):
        kids = _desc(g)
        if not any(_mat_name(k) == 'board' for k in kids):
            continue
        for k in g.children:
            if k.type == 'EMPTY' and any(_mat_name(c) == 'board' for c in k.children):   # flap pivot
                e = Euler((rnd.uniform(-0.09, 0.09), rnd.uniform(-0.03, 0.03), rnd.uniform(-0.06, 0.06)))
                k.rotation_mode = 'XYZ'; k.rotation_euler = (k.rotation_euler.x + e.x, k.rotation_euler.y + e.y, k.rotation_euler.z + e.z)
            if _mat_name(k) == 'tape':
                k.rotation_mode = 'XYZ'
                k.location.x += rnd.uniform(-0.006, 0.006)
                k.rotation_euler.z += rnd.uniform(-0.05, 0.05) if abs(k.dimensions.z) > 0.01 else 0
                k.rotation_euler.y += rnd.uniform(-0.04, 0.04)
        # whole carton: a little yaw and offset across the rollers
        g.rotation_mode = 'XYZ'
        g.rotation_euler.z += rnd.uniform(-0.035, 0.035); g.location.y += rnd.uniform(-0.012, 0.012)
    # ---------------------------------------------------------------- stock in totes: not perfectly aligned
    item_mats = {'hdpeWhite', 'hdpeSage', 'petAmber', 'glass', 'capWhite', 'capDark', 'jarFill', 'jarFill2', 'lidMetal', 'lidGreen', 'labelA', 'labelB', 'labelC'}
    jit = {}
    for o in list(O):
        if o.type != 'MESH' or _mat_name(o) not in item_mats: continue
        p = o.parent
        if p is not None and any(_mat_name(c) == 'board' for c in p.children): continue  # inside a carton: leave
        key = tuple(round(v, 3) for v in o.matrix_world.translation)
        if key not in jit:
            jit[key] = Euler((rnd.gauss(0, 0.035), rnd.gauss(0, 0.035), rnd.uniform(-0.6, 0.6)))
        _rot_about(o, o.matrix_world.translation.copy(), jit[key])
    bpy.context.view_layer.update()

    # ---------------------------------------------------------------- cable run along each arm, with ties
    cable = bpy.data.materials.new('cable'); bsdf(cable, color=srgb(0x141516), rough=0.55, spec=0.4)
    tie = bpy.data.materials.new('tie'); bsdf(tie, color=srgb(0x0e0e0f), rough=0.4)
    rr = O.get('robotRoot')
    arms = [c for c in (rr.children if rr else []) if any(d.name.startswith('forearm_link') for d in _desc(c))]
    order = ['base_link_inertia', 'shoulder_link', 'upper_arm_link', 'forearm_link', 'wrist_1_link', 'wrist_2_link', 'wrist_3_link', 'robotiq_85_base_link']
    for ai, arm in enumerate(arms if getattr(args, 'cables', False) else []):
        found = {}
        for d in _desc(arm):
            base = d.name.split('.')[0]
            if base in order and d.type == 'EMPTY' and base not in found: found[base] = d.matrix_world.translation.copy()
        if len(found) < 7: continue
        J = [found[n] for n in order if n in found]
        base, sh, ua, fa, w1, w2, w3 = J[0], J[1], J[2], J[3], J[4], J[5], J[6]
        g = found.get('robotiq_85_base_link', w3)
        up = Vector((0, 0, 1))
        def off(a, b, r=0.058, pref=None):
            d = (b - a).normalized(); n = up - up.dot(d) * d
            if n.length < 0.3: n = (pref or Vector((0, 1, 0))) - (pref or Vector((0, 1, 0))).dot(d) * d
            return n.normalized() * r
        # the UR upper arm runs shoulder->elbow: elbow is the forearm frame origin (fa)
        o1 = off(sh, fa, 0.06); o2 = off(fa, w1, 0.055)
        # few anchors, hugging the links; slack only between the clips
        pts = [base + Vector((0, 0, 0.02)) + o1 * 0.9,
               sh.lerp(fa, 0.12) + o1, sh.lerp(fa, 0.55) + o1 * 1.02 + Vector((0, 0, -0.008)), sh.lerp(fa, 0.92) + o1,
               fa.lerp(w1, 0.15) + o2, fa.lerp(w1, 0.55) + o2 * 1.03 + Vector((0, 0, -0.008)), fa.lerp(w1, 0.9) + o2,
               w2 + o2 * 0.85, g + o2 * 0.75]
        cu = bpy.data.curves.new(f'cable_{ai}', 'CURVE'); cu.dimensions = '3D'
        cu.bevel_depth = 0.0042; cu.bevel_resolution = 3; cu.resolution_u = 16
        sp = cu.splines.new('BEZIER'); sp.bezier_points.add(len(pts) - 1)
        for bp, p in zip(sp.bezier_points, pts):
            bp.co = p; bp.handle_left_type = bp.handle_right_type = 'AUTO'
        co = bpy.data.objects.new(f'cable_{ai}', cu); co.data.materials.append(cable); print('CABLE', ai, len(pts))
        bpy.context.scene.collection.objects.link(co)
        # ties: rings around the link at the cable, axis along the link
        for a, b, o in ((sh, fa, o1), (fa, w1, o2)):
            for s in (0.3, 0.7):
                c = a.lerp(b, s)
                bpy.ops.mesh.primitive_torus_add(major_radius=0.064, minor_radius=0.0028, major_segments=48, minor_segments=6, location=c)
                t = bpy.context.active_object; t.data.materials.append(tie)
                t.rotation_mode = 'QUATERNION'; t.rotation_quaternion = Vector((0, 0, 1)).rotation_difference((b - a).normalized())
                # tie head (the little block) sits on the cable side
                bpy.ops.mesh.primitive_cube_add(size=1, location=c + o.normalized() * 0.07)
                h = bpy.context.active_object; h.scale = (0.006, 0.006, 0.008); h.data.materials.append(tie)

    # ---------------------------------------------------------------- bench clutter (no marks, nothing readable)
    if getattr(args, 'clutter', False):
        _clutter(rnd, bsdf, srgb, noise, maprange, mixcol, math_node, tie)
    _dust(srgb, noise, maprange, math_node)


def _clutter(rnd, bsdf, srgb, noise, maprange, mixcol, math_node, tie):
    top = 0.9
    tapem = bpy.data.materials.new('tape_roll'); bsdf(tapem, color=srgb(0xb08a55), rough=0.25, coat=0.6, transmission=0.15)
    core = bpy.data.materials.new('core'); bsdf(core, color=srgb(0x8a6a48), rough=0.85)
    bpy.ops.mesh.primitive_cylinder_add(vertices=64, radius=0.052, depth=0.048, location=(-0.49, 0.14, top + 0.024))
    tr = bpy.context.active_object; tr.data.materials.append(tapem)
    bpy.ops.mesh.primitive_cylinder_add(vertices=48, radius=0.039, depth=0.0485, location=(-0.49, 0.14, top + 0.024))
    tc = bpy.context.active_object; tc.data.materials.append(core)
    m = tr.modifiers.new('cut', 'BOOLEAN'); m.object = tc; m.operation = 'DIFFERENCE'
    bpy.ops.mesh.primitive_cylinder_add(vertices=48, radius=0.0355, depth=0.049, location=(-0.49, 0.14, top + 0.0245))
    hole = bpy.context.active_object
    m2 = tc.modifiers.new('cut', 'BOOLEAN'); m2.object = hole; m2.operation = 'DIFFERENCE'; hole.hide_render = True
    # a sheet of paper, slightly curled, with faint unreadable print bars
    paper = bpy.data.materials.new('paper'); nt, p = bsdf(paper, color=srgb(0xecebe6), rough=0.8, sss=0.1)
    w = nt.nodes.new('ShaderNodeTexWave'); w.bands_direction = 'Y'; w.inputs['Scale'].default_value = 60
    tcn = nt.nodes.new('ShaderNodeTexCoord'); nt.links.new(tcn.outputs['UV'], w.inputs['Vector'])
    lines = maprange(nt, w.outputs['Fac'], 0.85, 1.0, 0.0, 0.25)
    mk = maprange(nt, noise(nt, 40.0, 1.0, 0.5, coords='UV'), 0.45, 0.6, 0.0, 1.0)
    fac = math_node(nt, 'MULTIPLY', lines, mk)
    nt.links.new(mixcol(nt, fac, srgb(0xecebe6), srgb(0x55585a)), p.inputs['Base Color'])
    bpy.ops.mesh.primitive_plane_add(size=1, location=(0.02, 0.15, top + 0.0012))
    pa = bpy.context.active_object; pa.scale = (0.21, 0.297, 1); pa.rotation_euler.z = math.radians(78)
    pa.data.materials.append(paper)
    sd = pa.modifiers.new('sub', 'SUBSURF'); sd.subdivision_type = 'SIMPLE'; sd.levels = 4; sd.render_levels = 4
    bd = pa.modifiers.new('curl', 'SIMPLE_DEFORM'); bd.deform_method = 'BEND'; bd.angle = math.radians(14); bd.deform_axis = 'Y'
    # a marker pen
    pen = bpy.data.materials.new('pen'); bsdf(pen, color=srgb(0x1c1d1f), rough=0.35)
    capm = bpy.data.materials.new('pencap'); bsdf(capm, color=srgb(0x23324a), rough=0.4)
    for L, z0, mm in ((0.105, 0.0, pen), (0.04, 0.1, capm)):
        bpy.ops.mesh.primitive_cylinder_add(vertices=24, radius=0.0075, depth=L, location=(0, 0, 0))
        c = bpy.context.active_object; c.data.materials.append(mm)
        c.matrix_world = Matrix.Translation((0.17, 0.2, top + 0.0076)) @ Matrix.Rotation(math.radians(-25), 4, 'Z') @ Matrix.Rotation(math.pi / 2, 4, 'Y') @ Matrix.Translation((0, 0, z0 + L / 2 - 0.07))
    # loose zip ties
    for i in range(3):
        bpy.ops.mesh.primitive_cube_add(size=1, location=(-0.34 + i * 0.012, 0.11 + rnd.uniform(-0.01, 0.01), top + 0.0008))
        z = bpy.context.active_object; z.scale = (0.14, 0.0035, 0.0012); z.rotation_euler.z = math.radians(rnd.uniform(-30, 30)); z.data.materials.append(tie)



def _dust(srgb, noise, maprange, math_node):
    amts = {'worktop': 0.5, 'steelPaint': 0.35, 'aluDark': 0.4, 'tote': 0.35, 'toteGrey': 0.35, 'alu': 0.25, 'roller': 0.15,
            'JointGrey': 0.12, 'joint': 0.12, 'LinkGrey': 0.1, 'link': 0.1, 'cap': 0.08, 'URBlue': 0.08, 'blackPlastic': 0.3}
    for mt in list(bpy.data.materials):
        base = mt.name.split('.')[0]
        amt = amts.get(base, 0.3 if base.startswith('plastic:') else (0.2 if base.startswith('color:') else 0))
        if not amt or not mt.node_tree: continue
        name = base
        nt = mt.node_tree
        out = next((n for n in nt.nodes if n.type == 'OUTPUT_MATERIAL'), None)
        if out is None or not out.inputs['Surface'].is_linked: continue
        src = out.inputs['Surface'].links[0].from_socket
        dust = nt.nodes.new('ShaderNodeBsdfPrincipled'); dust.inputs['Base Color'].default_value = srgb(0x8c877d)
        dust.inputs['Roughness'].default_value = 0.95
        geo = nt.nodes.new('ShaderNodeNewGeometry')
        sep = nt.nodes.new('ShaderNodeSeparateXYZ'); nt.links.new(geo.outputs['Normal'], sep.inputs['Vector'])
        upf = maprange(nt, sep.outputs['Z'], 0.6, 1.0, 0.0, 1.0)
        n1 = maprange(nt, noise(nt, 14.0, 6.0, 0.65, distortion=0.6), 0.45, 0.75, 0.0, 1.0)
        n2 = maprange(nt, noise(nt, 300.0, 2.0, 0.5), 0.3, 0.7, 0.4, 1.0)
        fac = math_node(nt, 'MULTIPLY', math_node(nt, 'MULTIPLY', upf, n1), math_node(nt, 'MULTIPLY', n2, amt))
        mix = nt.nodes.new('ShaderNodeMixShader')
        nt.links.new(fac, mix.inputs['Fac']); nt.links.new(src, mix.inputs[1]); nt.links.new(dust.outputs['BSDF'], mix.inputs[2])
        nt.links.new(mix.outputs['Shader'], out.inputs['Surface'])
