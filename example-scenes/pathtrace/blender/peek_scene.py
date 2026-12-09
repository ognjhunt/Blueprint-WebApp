import bpy, collections, time
bpy.ops.wm.read_factory_settings(use_empty=True)
t=time.time()
bpy.ops.import_scene.gltf(filepath='/home/user/spike-realistic-examples/pathtrace/export/scene_t2.70.glb')
print('import', time.time()-t)
objs=bpy.data.objects
print(len(objs), collections.Counter(o.type for o in objs))
mats=collections.Counter()
for o in objs:
    if o.type=='MESH':
        for s in o.material_slots: mats[s.material.name if s.material else None]+=1
print(sorted(mats.items()))
for o in objs:
    if o.type in ('CAMERA','LIGHT'): print(o.name,o.type,tuple(o.matrix_world.translation), o.data.type if o.type=='LIGHT' else o.data.angle)
roots=[o for o in objs if o.parent is None]
print([o.name for o in roots][:40])
# instancing?
print([o.name for o in objs if o.type=='EMPTY' and o.instance_type!='NONE'][:5])
print(sum(len(o.data.polygons) for o in objs if o.type=='MESH'))
