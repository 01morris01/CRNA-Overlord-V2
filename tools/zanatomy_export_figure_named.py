"""zanatomy_export_figure_named.py: atrium figure with individually named nerve meshes (CC BY-SA 4.0; meshes from BodyParts3D, CC BY-SA 2.1 JP).
   blender-run Startup.blend --python tools/zanatomy_export_figure_named.py -- OUT.glb
Same as zanatomy_export_figure.py BUT nerves are exported as separate meshes, one per Z-Anatomy nerve curve, each keeping
its exact source object name. Skeleton and skin remain merged as before. Total nerve triangle budget: 90k. File size: <2.5 MB."""
import bpy, bmesh, json, sys, os
OUT = sys.argv[sys.argv.index('--') + 1]
suf = lambda n: n.rsplit('.', 1)[-1] if '.' in n else ''

# Build the object list directly from the loaded Blender file
objs = []
for o in bpy.data.objects:
    objs.append({
        'name': o.name,
        'type': o.type,
        'cols': [c.name for c in o.users_collection],
        'verts': len(o.data.vertices) if hasattr(o, 'data') and hasattr(o.data, 'vertices') else 0
    })

want = {'skeleton': [], 'nerves': [], 'skin': []}
for o in objs:
    top = [c for c in o['cols'] if c[:2] in ('1:', '7:', '9:')]
    if not top: continue
    if o['type'] == 'MESH' and any(c.startswith('1:') for c in top) and suf(o['name']) not in ('j', 't', 'i', 'g') and o.get('verts', 0) > 40:
        want['skeleton'].append(o['name'])
    if o['type'] == 'CURVE' and any(c.startswith('7:') for c in top):
        want['nerves'].append(o['name'])
    if o['type'] == 'MESH' and any(c.startswith('9:') for c in top) and suf(o['name']) in ('l', 'r', '') and 'air' not in o['name'].lower() and o.get('verts', 0) > 20:
        want['skin'].append(o['name'])

made = []
nerve_objs = []

# Skeleton: merged as before
bm = bmesh.new(); n = 0
for name in want['skeleton']:
    o = bpy.data.objects.get(name)
    if o is None: continue
    try: me = o.to_mesh()
    except Exception as e: print('skip', name, e); continue
    if me is None or not len(me.vertices): o.to_mesh_clear(); continue
    tmp = bmesh.new(); tmp.from_mesh(me); tmp.transform(o.matrix_world)
    t2 = bpy.data.meshes.new('t'); tmp.to_mesh(t2); tmp.free(); bm.from_mesh(t2); bpy.data.meshes.remove(t2); o.to_mesh_clear(); n += 1
for f in bm.faces: f.smooth = True
me = bpy.data.meshes.new('skeleton'); bm.to_mesh(me); bm.free()
ob = bpy.data.objects.new('skeleton', me); bpy.context.scene.collection.objects.link(ob); made.append(ob)
for layer in list(me.uv_layers): me.uv_layers.remove(layer)
while me.materials: me.materials.pop()
tris0 = sum(len(p.vertices) - 2 for p in me.polygons)
if tris0 > 150000:
    bpy.context.view_layer.objects.active = ob; d = ob.modifiers.new('d', 'DECIMATE'); d.ratio = 150000 / tris0
    with bpy.context.temp_override(object=ob, active_object=ob, selected_objects=[ob]): bpy.ops.object.modifier_apply(modifier='d')
print('PART skeleton objects', n, 'of', len(want['skeleton']), 'tris', tris0, '->', sum(len(p.vertices) - 2 for p in ob.data.polygons))

# Nerves: one mesh per nerve curve, keeping the exact Z-Anatomy name
nerve_names = want['nerves']
total_nerve_tris = 0
for name in nerve_names:
    o = bpy.data.objects.get(name)
    if o is None: continue
    if o.type == 'CURVE':
        o.data.bevel_depth = 0.0013; o.data.bevel_resolution = 0; o.data.resolution_u = 4; o.data.use_fill_caps = True
    try: me = o.to_mesh()
    except Exception as e: print('skip nerve', name, e); continue
    if me is None or not len(me.vertices): o.to_mesh_clear(); continue

    # Apply world transform
    tmp = bmesh.new(); tmp.from_mesh(me); tmp.transform(o.matrix_world)
    for f in tmp.faces: f.smooth = True
    nerve_me = bpy.data.meshes.new(name); tmp.to_mesh(nerve_me); tmp.free()
    for layer in list(nerve_me.uv_layers): nerve_me.uv_layers.remove(layer)
    while nerve_me.materials: nerve_me.materials.pop()

    nerve_ob = bpy.data.objects.new(name, nerve_me)
    nerve_ob['za_name'] = name   # exact Z-Anatomy name; Blender adds .001 to the object and three.js sanitizes node names, so the label reads this
    bpy.context.scene.collection.objects.link(nerve_ob)
    nerve_objs.append(nerve_ob)
    made.append(nerve_ob)
    o.to_mesh_clear()
    total_nerve_tris += sum(len(p.vertices) - 2 for p in nerve_me.polygons)

print('PART nerves objects', len(nerve_objs), 'of', len(nerve_names), 'tris', total_nerve_tris, '(target 90k)')

# If over budget, decimate all nerves proportionally
if total_nerve_tris > 90000:
    ratio = 90000 / total_nerve_tris
    for nerve_ob in nerve_objs:
        bpy.context.view_layer.objects.active = nerve_ob
        d = nerve_ob.modifiers.new('d', 'DECIMATE'); d.ratio = ratio
        with bpy.context.temp_override(object=nerve_ob, active_object=nerve_ob, selected_objects=[nerve_ob]):
            bpy.ops.object.modifier_apply(modifier='d')
    total_after = sum(sum(len(p.vertices) - 2 for p in no.data.polygons) for no in nerve_objs)
    print('NERVES decimated to', total_after, 'tris')

# Skin: merged as before
bm = bmesh.new(); n = 0
for name in want['skin']:
    o = bpy.data.objects.get(name)
    if o is None: continue
    try: me = o.to_mesh()
    except Exception as e: print('skip', name, e); continue
    if me is None or not len(me.vertices): o.to_mesh_clear(); continue
    tmp = bmesh.new(); tmp.from_mesh(me); tmp.transform(o.matrix_world)
    t2 = bpy.data.meshes.new('t'); tmp.to_mesh(t2); tmp.free(); bm.from_mesh(t2); bpy.data.meshes.remove(t2); o.to_mesh_clear(); n += 1
bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.0006)
for f in bm.faces: f.smooth = True
me = bpy.data.meshes.new('skin'); bm.to_mesh(me); bm.free()
ob = bpy.data.objects.new('skin', me); bpy.context.scene.collection.objects.link(ob); made.append(ob)
for layer in list(me.uv_layers): me.uv_layers.remove(layer)
while me.materials: me.materials.pop()
tris0 = sum(len(p.vertices) - 2 for p in me.polygons)
if tris0 > 60000:
    bpy.context.view_layer.objects.active = ob; d = ob.modifiers.new('d', 'DECIMATE'); d.ratio = 60000 / tris0
    with bpy.context.temp_override(object=ob, active_object=ob, selected_objects=[ob]): bpy.ops.object.modifier_apply(modifier='d')
print('PART skin objects', n, 'of', len(want['skin']), 'tris', tris0, '->', sum(len(p.vertices) - 2 for p in ob.data.polygons))

# Export all
for o in bpy.data.objects: o.select_set(False)
for o in made: o.hide_set(False); o.select_set(True)
bpy.context.view_layer.objects.active = made[0]
bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', use_selection=True, export_yup=True, export_apply=True,
                          export_normals=True, export_texcoords=False, export_materials='NONE', export_extras=True,
                          export_draco_mesh_compression_enable=True, export_draco_position_quantization=14,
                          export_draco_normal_quantization=10)
size = os.path.getsize(OUT)
print('EXPORTED', OUT, size, 'bytes', f'({size/1024/1024:.2f} MB)')
if size > 2.5 * 1024 * 1024:
    print('WARNING: file size exceeds 2.5 MB target')
