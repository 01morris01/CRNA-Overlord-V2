"""labor/make_figure.py: the labor patient (Ms. Dalia Okonjo-Reyes, fictional) as ONE skinned figure that the regional rooms pose at
run time (world/js/neuraxial_pose.js), so that the woman lying on the bed before the case, sitting for the needle and lying
afterwards is the same body.
   PP_NO_FACE_UNITS=1 BLENDER_USER_RESOURCES=<people>/blender-user blender -b --factory-startup --python tools/people/labor/make_figure.py -- OUT_DIR
Writes OUT_DIR/dalia.raw.glb (not compressed), dalia.json (measurements) and dalia.blend.

What it is: a MakeHuman (CC0, MPFB 2) body from tools/people/pp_body.py, the same generator the other patient figures come from,
sized to the chart in world/data/neuraxial.js (29 y, 165 cm, 78 kg), with MakeHuman's own pregnancy shape at PREGNANT (an
engineering choice, see below), its standard skeleton (the bone names neuraxial_pose.js turns), skin, eyes, teeth, brows, lashes
and hair. The rest pose of the file is the person lying on her back (pp_body.pose_supine), in the frame the posed-body code
expects: +Y up from the mattress top, head toward -Z, her left +X, origin under the middle of her length.

What it is not: sculpted, scanned or reviewed. The belly is one stock shape scaled up; it is not obstetric anatomy (no fundal
height, no fetal lie), the breasts, back and pelvis are not changed for pregnancy, and the weight is the chart's total reached by
mesh volume. "Engineering assumption, needs faculty review" applies to the belly's size and shape. Skin tone and hair are NOT
inferred from her name (assets/LICENSES.md: appearance is never inferred from a name): they follow how this patient has been shown
in the labor room since November (the stand-in body) and the owner's description of her in the 26 Nov review. The face is the
generator's. The owner has not seen this figure. No face shapes (blink, jaw) are stored: the face-unit pack is not on this computer."""
import bpy, bmesh, os, sys, json, math, time
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, os.path.dirname(HERE))
import numpy as np
from mathutils import Matrix, Vector
import pp_common as C
import pp_body as B

OUT = C.args_after_dashes()[0]; os.makedirs(OUT, exist_ok=True); T0 = time.time()
log = lambda *a: print(f'[dalia {time.time() - T0:5.1f}s]', *a, flush=True)
PREGNANT = float(os.environ.get('LABOR_PREGNANT', '1.55'))      # MakeHuman's stomach-pregnant shape; 1.0 is its own full value (the other figures use 1.0)
SPEC = {'id': 'dalia', 'sex': 'F', 'ageYears': 29.0, 'heightM': 1.65, 'weightKg': 78.0,
        'macros': {'gender': 0.0, 'age': 0.5 + (29 - 25) / 130.0, 'muscle': 0.47, 'proportions': 0.5, 'height': 0.54, 'cupsize': 0.62, 'firmness': 0.5, 'race': {'asian': 0.0, 'caucasian': 0.1, 'african': 0.9}},
        'targets': [['stomach/stomach-pregnant-incr', PREGNANT], ['eyebrows/eyebrows-trans-up', 0.25], ['mouth/mouth-angles-up', 0.12], ['cheek/l-cheek-volume-incr', 0.2], ['cheek/r-cheek-volume-incr', 0.2],
                    ['nose/nose-scale-horiz-incr', 0.15], ['chin/chin-width-incr', 0.1]],
        'parts': {'eyes': 'high-poly/high-poly.mhclo', 'lashes': 'eyelashes02/eyelashes02.mhclo', 'teeth': 'teeth_base/teeth_base.mhclo', 'tongue': 'tongue01/tongue01.mhclo', 'brows': 'eyebrow010/eyebrow010.mhclo', 'hair': 'afro01/afro01.mhclo'},
        'skin': 'young_african_female/young_african_female.mhmat', 'pose': {'armHalfWidth': 0.30}}
bpy.ops.wm.read_factory_settings(use_empty=True)
M = C.mpfb()
bm, inbody, quads, fuv, build = B.create_fitted_human(SPEC, log)
stand = C.mixed_coords(bm); stand_h = float(stand[inbody, 2].max() - stand[inbody, 2].min()); S = SPEC['heightM'] / stand_h
arm, parts = B.add_rig_and_parts(bm, SPEC, log)
skin_path = M.Asset.find_asset_absolute_path(SPEC['skin'], 'skins') or os.path.join(C.USERDATA, 'skins', SPEC['skin'])
M.Human.set_character_skin(skin_path, bm, skin_type='MAKESKIN', material_instances=False)
lab, pose = B.pose_supine(bm, arm, inbody, SPEC, S, log)
# girths while still standing-shaped (pose applied, so measure on the laid body later instead)
objs = [bm] + list(parts.values())
# ---- the lying pose becomes the rest pose: bake the armature into every mesh, apply the pose as rest, bind again
bpy.context.view_layer.update()
for o in objs:
    bpy.context.view_layer.objects.active = o
    for m in list(o.modifiers):
        if m.type == 'ARMATURE': bpy.ops.object.modifier_apply(modifier=m.name)
        else: o.modifiers.remove(m)
bpy.context.view_layer.objects.active = arm; bpy.ops.object.mode_set(mode='POSE'); bpy.ops.pose.select_all(action='SELECT'); bpy.ops.pose.armature_apply(selected=False); bpy.ops.object.mode_set(mode='OBJECT')
for o in objs:
    md = o.modifiers.new('rig', 'ARMATURE'); md.object = arm
# ---- only the body's own faces (the base mesh carries helper shapes for clothes and joints)
me = bm.data; b_ = bmesh.new(); b_.from_mesh(me); b_.verts.ensure_lookup_table()
bmesh.ops.delete(b_, geom=[v for v in b_.verts if not inbody[v.index]], context='VERTS'); b_.to_mesh(me); b_.free(); me.update()
# ---- into the lying frame, in meters: X her left, Y toward the head, Z up from the mattress (the exporter turns Z up into Y up)
co = C.deformed_coords(bm); y_table = pose['y_table']; z_mid = 0.5 * (co[:, 2].max() + co[:, 2].min()); SINK = 0.008
L = Matrix(((S, 0, 0, 0), (0, 0, S, -z_mid * S), (0, -S, 0, y_table * S - SINK), (0, 0, 0, 1)))
for o in [arm] + objs:
    o.matrix_world = L @ o.matrix_world
bpy.ops.object.select_all(action='DESELECT')
for o in [arm] + objs: o.select_set(True)
bpy.context.view_layer.objects.active = arm; bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
bpy.context.view_layer.update()
co = C.deformed_coords(bm)
log(f'LAID length {co[:, 1].max() - co[:, 1].min():.3f} m, width {co[:, 0].max() - co[:, 0].min():.3f}, highest {co[:, 2].max():.3f} (the belly), lowest {co[:, 2].min():.3f}')
# ---- names the browser code looks for; one skin mesh (head and body together)
bm.name = bm.data.name = 'skin_body'; arm.name = 'rig'
for k, o in parts.items(): o.name = o.data.name = k
for o in objs:
    o.parent = arm; o.matrix_parent_inverse = Matrix.Identity(4)
    for p in o.data.polygons: p.use_smooth = True
    for i, slot in enumerate(o.material_slots):
        if slot.material: slot.material.name = ('skin_body' if o is bm else o.name) + ('' if i == 0 else f'_{i}')
# hair: tight dark curls read as one dark mass; the pack's own picture is tinted near-black
from PIL import Image
TEX = os.path.join(OUT, 'tex'); os.makedirs(TEX, exist_ok=True)
def images_of(o):
    return [n for s in o.material_slots if s.material and s.material.use_nodes for n in s.material.node_tree.nodes if n.bl_idname == 'ShaderNodeTexImage' and n.image]
def retint(o, fn, name, size=None):
    for n in images_of(o):
        im = Image.open(bpy.path.abspath(n.image.filepath)).convert('RGBA')
        if size and max(im.size) > size: im = im.resize((size, size), Image.LANCZOS)
        a = np.asarray(im, float) / 255.0; a = fn(a); p = os.path.join(TEX, f'{name}_{n.name.replace(" ", "_")}.png'); Image.fromarray((np.clip(a, 0, 1) * 255).astype(np.uint8)).save(p)
        cs = n.image.colorspace_settings.name; n.image = bpy.data.images.load(p); n.image.colorspace_settings.name = cs
if 'hair' in parts:
    def dark(a):
        g = a[..., :3].mean(-1, keepdims=True); a[..., :3] = 0.035 + 0.10 * g * np.array([1.0, 0.9, 0.85]); return a
    retint(parts['hair'], dark, 'hair', 1024)
retint(bm, lambda a: a, 'skin', 2048)
for k in ('brows', 'lashes', 'eyes', 'teeth', 'tongue'):
    if k in parts: retint(parts[k], lambda a: a, k, 512)
for o in objs:
    for s in o.material_slots:
        m = s.material
        if not m: continue
        bs = next((n for n in m.node_tree.nodes if n.bl_idname == 'ShaderNodeBsdfPrincipled'), None)
        if bs:
            bs.inputs['Roughness'].default_value = 0.55 if o is bm else bs.inputs['Roughness'].default_value
            bs.inputs['Metallic'].default_value = 0.0
            for nm in ('Specular IOR Level',):
                if nm in bs.inputs and o is bm: bs.inputs[nm].default_value = 0.35
# ---- measurements
P = {b.name: np.array(arm.matrix_world @ b.head_local) for b in arm.data.bones}
def girth(y, mask):
    from scipy.spatial import ConvexHull
    pts = co[mask & (np.abs(co[:, 1] - y) < 0.012)][:, [0, 2]]
    if len(pts) < 8: return None
    h = ConvexHull(pts); q = pts[h.vertices]; return float(np.linalg.norm(q - np.roll(q, 1, 0), axis=1).sum())
grp = lambda names: C.group_weights(bm, names)
armw = grp({n + s for n in B.ARM_BONES for s in ('.L', '.R')}); trunk = armw < 0.3
hip_y = 0.5 * (P['upperleg01.L'][1] + P['upperleg01.R'][1]); neck_y = P['neck01'][1]
ys = np.linspace(hip_y, neck_y, 40); zmax = [co[trunk & (np.abs(co[:, 1] - y) < 0.012)][:, 2].max() for y in ys]; ib = int(np.argmax(zmax))
meta = {'id': 'dalia', 'name': 'Ms. Dalia Okonjo-Reyes (fictional)', 'chart': {'ageYears': 29, 'heightCm': 165, 'weightKg': 78, 'source': 'world/data/neuraxial.js PATIENTS.labor'},
        'frame': 'glTF: +Y up, metres; origin on the mattress top under the middle of her length; head toward -Z; rest pose lying on her back, her left +X',
        'build': build, 'pose': {k: (round(v, 3) if isinstance(v, float) else v) for k, v in pose.items()}, 'pregnantShape': PREGNANT,
        'lyingLengthM': round(float(co[:, 1].max() - co[:, 1].min()), 3), 'bellyTopAboveMattressM': round(float(max(zmax)), 3), 'bellyTopAlongTrunk': round(ib / 39, 2),
        'girthM': {'atBellyTop': girth(ys[ib], trunk), 'underBust': girth(hip_y + 0.62 * (neck_y - hip_y), trunk), 'hips': girth(hip_y, trunk)},
        'joints': {k: [round(float(P[k][0]), 4), round(float(P[k][2]), 4), round(float(-P[k][1]), 4)] for k in ('upperleg01.L', 'upperleg01.R', 'lowerleg01.L', 'neck01', 'head', 'upperarm01.L', 'lowerarm01.L', 'wrist.L', 'foot.L')},
        'source': 'MakeHuman base mesh and assets (CC0) via MPFB 2; skin young_african_female; hair afro01 (tinted); eyes high-poly; brows eyebrow010; lashes eyelashes02',
        'notes': ['Stand-in quality: a generated MakeHuman body, far below the MetaHuman level the owner asked for. Unaccepted, for owner review.',
                  'Belly: MakeHuman stomach-pregnant shape at %.2f of its full value. Engineering assumption, needs faculty review. Not obstetric anatomy.' % PREGNANT,
                  'Skin tone and hair follow how this patient has been shown in the labor room since November and the owner\'s 26 Nov description; not inferred from the name. The face is the generator\'s. Owner decision.',
                  'No blink or jaw shapes: the face-unit target pack is not installed on the build computer.']}
json.dump(meta, open(os.path.join(OUT, 'dalia.json'), 'w'), indent=1)
log('MEASURED', json.dumps({k: meta[k] for k in ('lyingLengthM', 'bellyTopAboveMattressM', 'girthM', 'build')}))
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, 'dalia.blend'))
bpy.ops.object.select_all(action='DESELECT')
for o in [arm] + objs: o.select_set(True)
bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, 'dalia.raw.glb'), export_format='GLB', use_selection=True, export_yup=True, export_apply=False, export_texcoords=True, export_normals=True, export_tangents=False,
                          export_materials='EXPORT', export_skins=True, export_all_influences=False, export_def_bones=False, export_morph=False, export_animations=False, export_extras=False, export_image_format='AUTO')
# ---- how each material is drawn: the exporter marks every MakeHuman material as blended because its picture has an alpha channel.
# Blended skin does not hide what is behind it (the teeth and tongue showed through the face), so: skin, teeth and tongue solid;
# hair, brows, lashes and the eye's clear front layer cut out by their alpha.
sys.path.insert(0, os.path.join(os.path.dirname(HERE), 'hero'))
import glb_io as G
raw = os.path.join(OUT, 'dalia.raw.glb'); js, binb = G.read(raw)
for m in js.get('materials', []):
    n = m.get('name', '')
    if n in ('skin_body', 'teeth', 'tongue'): m.pop('alphaMode', None); m.pop('alphaCutoff', None); m['doubleSided'] = False
    else: m['alphaMode'] = 'MASK'; m['alphaCutoff'] = 0.5 if n == 'eyes' else 0.3; m['doubleSided'] = n != 'eyes'
    m.get('pbrMetallicRoughness', {}).pop('metallicRoughnessTexture', None); m.pop('normalTexture', None)
G.write(raw, js, binb)
log('done', os.path.getsize(raw), 'bytes')
