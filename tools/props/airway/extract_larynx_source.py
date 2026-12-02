"""extract_larynx_source.py: copy the few Z-Anatomy objects build_larynx.py reads into a small working file, once.

   blender -b --factory-startup --disable-autoexec Z-Anatomy/Startup.blend --python tools/props/airway/extract_larynx_source.py -- OUT.blend

Z-Anatomy's Startup.blend (CC BY-SA 4.0) is opened ONLY like this: factory settings, auto-execution of its scripts off; its
template scripts are never installed or run. Each object is written with its world transform baked in, as `ZA_<name>`, in
Z-Anatomy's own frame (metres, +Z up, -Y toward the front, +X toward the patient's left). Modifiers are not applied."""
import bpy, bmesh, sys

EXACT = ['Epiglottis', 'Arytenoid cartilage.l', 'Arytenoid cartilage.r', 'Corniculate cartilage.l', 'Corniculate cartilage.r', 'Cricoid cartilage', 'Thyroid cartilage',
         'Trachea', 'Hyoid bone', 'Tongue', 'Uvula of palate', 'Soft palate', 'Mandible', 'Maxilla.l', 'Maxilla.r', 'Transverse arytenoid muscle',
         'External part of thyro-arytenoid muscle.l', 'External part of thyro-arytenoid muscle.r', 'Atlas (C1)', 'Axis (C2)']
PART = ['incisor', 'pharyngeal constrictor', 'ary-epiglottic', 'crico-arytenoid muscle']

out = sys.argv[sys.argv.index('--') + 1]; data = set(); sc = bpy.data.scenes.new('larynx_source'); data.add(sc)
for o in list(bpy.data.objects):
    if o.type != 'MESH' or o.name.endswith('.j'): continue
    if o.name in EXACT or any(p in o.name.lower() for p in PART):
        me = bpy.data.meshes.new(o.name); bm = bmesh.new(); bm.from_mesh(o.data); bm.transform(o.matrix_world); bm.to_mesh(me); bm.free()
        n = bpy.data.objects.new('ZA_' + o.name, me); sc.collection.objects.link(n); data.add(n); print('KEEP', o.name, len(me.vertices))
bpy.data.libraries.write(out, data, fake_user=True)
