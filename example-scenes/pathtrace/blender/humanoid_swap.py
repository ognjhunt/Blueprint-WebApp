"""Replace the arms and their station with the code-built humanoid (posed and exported by export/humanoid.js)."""
import bpy

O = bpy.data.objects


def _desc(o):
    out, st = [], list(o.children)
    while st:
        c = st.pop(); out.append(c); st.extend(c.children)
    return out


def swap(args, bsdf, srgb, rough_noise):
    rr = O.get('robotRoot')
    if rr:
        bpy.data.batch_remove(_desc(rr) + [rr])
    before = set(bpy.data.materials)
    bpy.ops.import_scene.gltf(filepath=args.humanoid)
    for m in set(bpy.data.materials) - before:
        base = m.name.split('.')[0]
        if base == 'shellSatin': bsdf(m, color=srgb(0xb3afa6), rough=rough_noise(0.3, 0.42, 9.0), coat=0.2, coat_rough=0.3)
        elif base == 'graphite': bsdf(m, color=srgb(0x2a2c30), rough=rough_noise(0.4, 0.55, 10.0))
        elif base == 'alu': bsdf(m, color=srgb(0xc6cad0), metal=1.0, rough=rough_noise(0.22, 0.34, 12.0))
        elif base == 'aluDark': bsdf(m, color=srgb(0x5a5e65), metal=1.0, rough=rough_noise(0.28, 0.4, 12.0))
        elif base == 'fabric':
            nt, p = bsdf(m, color=srgb(0x36383c), rough=0.9, spec=0.3)
            p.inputs['Sheen Weight'].default_value = 0.6
        elif base == 'hum_111418': bsdf(m, color=srgb(0x111418), metal=0.6, rough=0.25)
        elif base == 'hum_dfe6ee': bsdf(m, color=srgb(0x0c0d0f), rough=0.08, coat=1.0)  # face glass, dark
