"""build_or_team.py: the operating-room team's three bodies, dressed (Blender 5.x python).

  blender -b --factory-startup --python tools/people/staff/build_or_team.py -- ROCKETBOX_DIR OUT_DIR [only_id]
ROCKETBOX_DIR holds <Avatar>/<Avatar>.fbx with its .tga files (tools/people/staff/fetch.sh, or the building's earlier downloads at
~/Developer/overlord-asset-sources/rocketbox-cast). OUT_DIR gets <id>.glb (rest pose, skinned, no clips: the room poses the bones itself,
world/js/or_team.js) and team.json.

Bodies are Microsoft Rocketbox (MIT). What is Rocketbox's own: the bodies, heads, scrubs, and for the two male figures the cap and mask.
What this script ADDS (script-made, simple): a surgical gown (sb_dress.py: a shell grown round the body, draped by Blender's cloth
solver, then skinned from the body underneath; surgeon and assistant), gloves (the body's own hand faces lifted 1.6 mm and given a
glove material; surgeon and assistant), and a cap and a mask for the circulating nurse (convex shells round the head, skinned to it).
Textures are cut to 512. Nothing here is a hand-sculpted garment; the gown is a smooth sheet with the cloth solver's folds."""
import bpy, bmesh, sys, os, json, math
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from mathutils import Vector
from mathutils.kdtree import KDTree
import sb_common as SC
import sb_dress as SD

A = sys.argv[sys.argv.index('--') + 1:]; SRC, OUT = A[0], A[1]; ONLY = A[2] if len(A) > 2 else None
os.makedirs(OUT, exist_ok=True); TEX = os.path.join(OUT, '_tex')
# id: (avatar, texture code, gown colour, gloves, own cap and mask?)
CAST = {
    'surgeon': ('Medical_Male_05', 'm163', (0.03, 0.22, 0.52), True, True),
    'scrub': ('Medical_Male_04', 'm162', (0.05, 0.32, 0.22), True, True),
    'circulator': ('Medical_Female_01', 'f152', None, False, False),
}


def solid(name, rgb, rough=0.6):
    m = bpy.data.materials.new(name); m.use_nodes = True; b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*rgb, 1); b.inputs['Roughness'].default_value = rough; m['part'] = 'kit'; return m


def skin_from_body(ob, body, arm, width=3):
    """Weights for ob's vertices copied from the nearest body vertices (inverse-distance blend)."""
    kd = KDTree(len(body.data.vertices))
    for v in body.data.vertices: kd.insert(v.co, v.index)
    kd.balance(); names = [g.name for g in body.vertex_groups]
    for n in names:
        if n not in ob.vertex_groups: ob.vertex_groups.new(name=n)
    for v in ob.data.vertices:
        acc = {}
        for co, i, d in kd.find_n(v.co, width):
            w = 1.0 / (d + 0.004)
            for g in body.data.vertices[i].groups: acc[names[g.group]] = acc.get(names[g.group], 0) + g.weight * w
        t = sum(acc.values()) or 1
        for n, w in acc.items():
            if w / t > 0.02: ob.vertex_groups[n].add([v.index], w / t, 'REPLACE')
    md = ob.modifiers.new('arm', 'ARMATURE'); md.object = arm; ob.parent = arm


def gloves(body, arm, rgb):
    """The body's hand faces, duplicated and lifted."""
    W = SD.weights_of(body); hand = lambda i: SD.dominant(W[i]).split(' ', 2)[-1].startswith(('Hand', 'Finger'))
    bm = bmesh.new(); bm.from_mesh(body.data); bm.verts.ensure_lookup_table(); bm.normal_update()
    keep = [f for f in bm.faces if all(hand(v.index) for v in f.verts) and body.data.materials[f.material_index].get('part') == 'body']
    drop = [f for f in bm.faces if f not in set(keep)]
    bmesh.ops.delete(bm, geom=drop, context='FACES')
    for v in bm.verts: v.co += v.normal * 0.0016
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context='VERTS')
    me = bpy.data.meshes.new('gloves'); bm.to_mesh(me); bm.free(); ob = bpy.data.objects.new('gloves', me); bpy.context.scene.collection.objects.link(ob)
    # vertex coordinates changed order after the delete: rebuild the weights from the body by proximity
    me.materials.append(solid('team_gloves', rgb, 0.45)); skin_from_body(ob, body, arm, 2); return ob


def cap_and_mask(body, arm, lm):
    """For a figure with none of its own: a cap over the upper head and a mask over the lower face, convex shells skinned to the head."""
    W = SD.weights_of(body); co = [v.co.copy() for v in body.data.vertices]; head = lm['head']; objs = []
    eye = (SC.bone_head(arm, 'Bip01 LEye') + SC.bone_head(arm, 'Bip01 REye')) / 2; fwd = SC.facing(arm)
    pts = [co[i] for i in range(len(co)) if SD.dominant(W[i]) == 'Bip01 Head']
    cap_pts = [p for p in pts if p.z > eye.z + 0.035 and (p - head).dot(fwd) > -0.2]
    low = [p for p in pts if p.z < eye.z - 0.012 and p.z > eye.z - 0.145 and (p - eye).dot(fwd) > -0.03 and abs(p.x - eye.x) < 0.09]
    for name, P, infl, rgb in (('cap', cap_pts, 0.014, (0.22, 0.52, 0.44)), ('mask', low, 0.016, (0.78, 0.86, 0.9))):
        me = SD._hull(P, infl, name); ob = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(ob)
        if name == 'mask':      # a mask is open at the back: drop the faces that look into the neck
            bm = bmesh.new(); bm.from_mesh(me); bm.normal_update(); bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.normal.dot(fwd) < -0.2], context='FACES'); bm.to_mesh(me); bm.free()
        me.materials.append(solid('team_' + name, rgb, 0.7)); skin_from_body(ob, body, arm, 4); objs.append(ob)
    return objs


for cid, (name, code, gown_rgb, wants_gloves, has_cap) in CAST.items():
    if ONLY and ONLY != cid: continue
    SC.reset(); sc = bpy.context.scene
    arm, mesh = SC.load_avatar(SRC, name, code, TEX, sizes={'body': 512, 'head': 512, 'hair': 512, 'protection': 512}, prefix=cid)
    lm = SD.landmarks(arm); extra = []
    if wants_gloves: extra.append(gloves(mesh, arm, (0.84, 0.82, 0.74)))
    if not has_cap: extra += cap_and_mask(mesh, arm, lm)
    if gown_rgb:
        g = SD.gown_blank(arm, mesh, lm, voxel=0.021); pin, cls = SD.pre_shape(g, mesh, lm); SD.drape(g, mesh, pin, frames=60)
        # a gown that is cloth-simulated has no UV: give it a flat material; fold shading comes from the normals
        bm = bmesh.new(); bm.from_mesh(g.data); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(g.data); bm.free()
        # the solver leaves patches of the body's own clothing showing through and a lumpy surface: smooth, then push every point back out to 22 mm clear of the body, three times
        bvh, _ = SD.body_bvh(mesh); bm = bmesh.new(); bm.from_mesh(g.data)
        for _ in range(4):
            bmesh.ops.smooth_vert(bm, verts=bm.verts, factor=0.5, use_axis_x=True, use_axis_y=True, use_axis_z=True)
            for v in bm.verts:
                loc, nrm, _i, d = bvh.find_nearest(v.co)
                if loc is None: continue
                if d < 0.022 or (v.co - loc).dot(nrm) < 0: v.co = loc + nrm * 0.022
        bm.to_mesh(g.data); bm.free()
        g.modifiers.clear(); g.vertex_groups.clear(); md = g.modifiers.new('sub', 'DECIMATE'); md.ratio = 0.7; bpy.context.view_layer.objects.active = g; bpy.ops.object.modifier_apply(modifier='sub')
        for p in g.data.polygons: p.use_smooth = True
        g.data.materials.append(solid('team_gown', gown_rgb, 0.8)); skin_from_body(g, mesh, arm, 6); extra.append(g)
    # the Rocketbox body under a gown is hidden by it: nothing is removed, the gown simply stands 2.6 to 3.4 cm clear
    tris = sum(len(o.data.polygons) for o in [mesh] + extra)
    bpy.ops.object.select_all(action='DESELECT')
    for o in [arm, mesh] + extra: o.select_set(True)
    bpy.context.view_layer.objects.active = arm
    bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, cid + '.glb'), export_format='GLB', use_selection=True, export_yup=True, export_animations=False, export_skins=True,
                              export_image_format='JPEG', export_def_bones=False, export_extras=True)
    ev = mesh.evaluated_get(bpy.context.evaluated_depsgraph_get()); zs = [(ev.matrix_world @ v.co).z for v in ev.data.vertices]
    print('DONE', cid, 'tris~', tris, 'height', round(max(zs) - min(zs), 3), 'feet', round(min(zs), 3), flush=True)
