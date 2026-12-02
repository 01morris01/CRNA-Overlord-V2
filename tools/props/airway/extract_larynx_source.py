"""extract_larynx_source.py: copy the few Z-Anatomy objects build_larynx.py reads into small working files, once.

   blender -b --factory-startup --disable-autoexec Z-Anatomy/Startup.blend --python tools/props/airway/extract_larynx_source.py -- OUT.blend [OUT_MOUTH.blend]

Z-Anatomy's Startup.blend (CC BY-SA 4.0) is opened ONLY like this: factory settings, auto-execution of its scripts off; its
template scripts are never installed or run. Each object is written with its world transform baked in, as `ZA_<name>`, in
Z-Anatomy's own frame (metres, +Z up, -Y toward the front, +X toward the patient's left). Modifiers are not applied.
OUT.blend (za_airway.blend) is the larynx set of the first build. OUT_MOUTH.blend (za_mouth.blend) is the second set, for the
mouth-to-carina scene: every tooth, the gums, the tonsils, Z-Anatomy's own pharynx shells, the lip muscle, the cervical
vertebrae and the occipital bone (for the joint the head turns on), and the main bronchi and oesophagus, which Z-Anatomy
keeps as curves (written here as the tubes those curves draw)."""
import bpy, bmesh, sys

EXACT = ['Epiglottis', 'Arytenoid cartilage.l', 'Arytenoid cartilage.r', 'Corniculate cartilage.l', 'Corniculate cartilage.r', 'Cricoid cartilage', 'Thyroid cartilage',
         'Trachea', 'Hyoid bone', 'Tongue', 'Uvula of palate', 'Soft palate', 'Mandible', 'Maxilla.l', 'Maxilla.r', 'Transverse arytenoid muscle',
         'External part of thyro-arytenoid muscle.l', 'External part of thyro-arytenoid muscle.r', 'Atlas (C1)', 'Axis (C2)']
PART = ['incisor', 'pharyngeal constrictor', 'ary-epiglottic', 'crico-arytenoid muscle']
EXACT2 = ['Gingiva', 'Palatine tonsil.l', 'Palatine tonsil.r', 'Oropharynx', 'Nasopharynx', 'Laryngopharynx', 'Orbicularis oris muscle.l', 'Orbicularis oris muscle.r',
          'Occipital bone', 'Vertebra C3', 'Vertebra C4', 'Vertebra C5', 'Vertebra C6', 'Vertebra C7', 'Vestibule.l', 'Vestibule.r', 'Quadrangular membrane.l',
          'Quadrangular membrane.r', 'Genioglossus muscle.l', 'Palatopharyngeus muscle.l', 'Palatine bone.l', 'Palatine bone.r', 'Tubercle of upper lip.l', 'Labial commissure.l',
          'Angle of mouth.l', 'Mucosa of nasal cavity']
PART2 = ['incisor', 'canine', 'premolar', 'molar tooth']
CURVES = ['Left main bronchus', 'Right main bronchus', 'Oesophagus', 'Left superior lobar bronchus', 'Left inferior lobar bronchus']

a = sys.argv[sys.argv.index('--') + 1:]


def write(out, exact, part, curves=()):
    data = set(); sc = bpy.data.scenes.new('larynx_source'); data.add(sc)
    for o in list(bpy.data.objects):
        if o.name.startswith('ZA_'): continue
        if o.type == 'MESH' and not o.name.endswith('.j') and (o.name in exact or any(p in o.name.lower() for p in part)):
            me = bpy.data.meshes.new(o.name); bm = bmesh.new(); bm.from_mesh(o.data); bm.transform(o.matrix_world); bm.to_mesh(me); bm.free()
        elif o.type == 'CURVE' and o.name in curves:
            dg = bpy.context.evaluated_depsgraph_get(); ev = o.evaluated_get(dg); me = bpy.data.meshes.new_from_object(ev); me.transform(o.matrix_world)
            # the curve's own points and radii too, as a custom property (the tube may be drawn with no bevel)
            pts = []
            for s in o.data.splines:
                for p in (s.bezier_points if s.type == 'BEZIER' else s.points):
                    w = o.matrix_world @ p.co.to_3d(); pts.append([round(w.x, 5), round(w.y, 5), round(w.z, 5), round(p.radius, 5)])
            me['spline'] = str(pts); me['bevel_depth'] = o.data.bevel_depth
        else: continue
        n = bpy.data.objects.new('ZA_' + o.name, me); sc.collection.objects.link(n); data.add(n); print('KEEP', o.name, o.type, len(me.vertices))
    bpy.data.libraries.write(out, data, fake_user=True)


write(a[0], EXACT, PART) if not a[0].endswith('skip') else None
if len(a) > 1: write(a[1], EXACT2, PART2, CURVES)
