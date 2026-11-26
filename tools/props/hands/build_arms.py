"""build_arms.py: the learner's own arms for first-person work: gloved hand, wrist, forearm, elbow and upper arm (to under
the scrub sleeve), left and right, each one skinned mesh on a rig that runs from the shoulder end of the upper arm to the
fingertips; and the poses for ONE task (see arm_poses.py): drawing a syringe up, labeling it, pushing it at an IV port.

   BLENDER_USER_RESOURCES=~/Developer/overlord-asset-sources/people/blender-user \
   blender -b --factory-startup --python tools/props/hands/build_arms.py -- TEXDIR OUTDIR [BLEND] [--review DIR]

Source: the MakeHuman base mesh and its default skeleton (CC0), made with the MPFB add-on for a mid-proportioned adult, the
same body the earlier hands (tools/props/airway/build_hands.py) were cut from. Authored here: the cut, the glove, the cuff, the
scrub sleeve, the skin and glove maps, the poses and their contact solve.

Frame of each arm (meters, glTF, exported without an axis turn): the hand frame at rest: origin at the wrist joint, -Z toward
the fingertips, +Y out of the back of the hand, thumb on +X (left) / -X (right). The forearm runs to +Z and the upper arm on
from the elbow, as MakeHuman's rest pose has them (elbow bent about 43 degrees).
Nodes: arms_gloved (root) > arm_L, arm_R (armatures) > bones upperarm01 > upperarm02 > lowerarm01 > lowerarm02 > wrist >
metacarpal1-4, finger1-1 .. finger5-3 (MakeHuman names with .L/.R), and the skinned meshes sleeve_arm_L / _R.
Poses are NOT animation clips: arms.json holds, for every pose key, each hand bone's local rotation exactly as the glTF node
stores it, the held thing's frame relative to the wrist bone, and the contact distances the solve reached."""
import bpy, bmesh, sys, os, math, json
import numpy as np
from mathutils import Matrix, Vector
HERE = os.path.dirname(os.path.abspath(__file__)); AIR = os.path.join(os.path.dirname(HERE), 'airway')
for p in (HERE, AIR, os.path.join(os.path.dirname(os.path.dirname(HERE)), 'people')): sys.path.insert(0, p)
import kit, specs
import build_hands as BH
import arm_rig

HAND = ['wrist'] + ['metacarpal%d' % i for i in range(1, 5)] + ['finger%d-%d' % (i, j) for i in range(1, 6) for j in range(1, 4)]
KEEP = ['upperarm01', 'upperarm02', 'lowerarm01', 'lowerarm02'] + HAND
UPPER_KEEP = 0.205           # m of upper arm kept above the elbow joint (the shoulder joint is 0.242 m above it)
SLEEVE_FROM = 0.105          # m above the elbow where the scrub sleeve's hem is (a short sleeve ends about mid upper arm)
CUFF_Z = 0.062               # m above the wrist joint where the glove ends (exam-glove cuffs reach about 6 cm past the crease)


def extract(bm, arm, side):
    """A copy of the body cut to this side's arm, in the hand frame, with only the arm's bones' weights."""
    s = '.' + side; names = [n + s for n in KEEP]; extra = ['shoulder01' + s, 'clavicle' + s]
    gi = {g.index: g.name for g in bm.vertex_groups}; n = len(bm.data.vertices)
    W = np.zeros(n); body = np.zeros(n, bool); bidx = bm.vertex_groups['body'].index
    for v in bm.data.vertices:
        for g in v.groups:
            nm = gi[g.group]
            if nm in names: W[v.index] += g.weight
            if g.group == bidx and g.weight > 0.5: body[v.index] = True
    B = {b.name: b for b in arm.data.bones}; elbow = B['lowerarm01' + s].head_local.copy(); up = (B['upperarm01' + s].head_local - elbow).normalized()
    co_w = np.array([v.co[:] for v in bm.data.vertices]); along = (co_w - np.array(elbow)) @ np.array(up)
    keep = body & (W > 0.35) & (along < UPPER_KEEP + 0.03)
    Fw = BH.hand_frame(arm, side); inv = Fw.inverted()
    me = bm.data.copy(); ob = bpy.data.objects.new('sleeve_arm_' + side, me); bpy.context.scene.collection.objects.link(ob)
    for g in bm.vertex_groups: ob.vertex_groups.new(name=g.name)
    b = bmesh.new(); b.from_mesh(me); b.verts.ensure_lookup_table()
    bmesh.ops.delete(b, geom=[v for v in b.verts if not keep[v.index]], context='VERTS')
    # a clean cut across the upper arm
    pc = elbow + up * UPPER_KEEP
    r = bmesh.ops.bisect_plane(b, geom=b.verts[:] + b.edges[:] + b.faces[:], dist=1e-5, plane_co=pc, plane_no=up, clear_outer=True)
    b.to_mesh(me); b.free(); me.transform(inv)
    # weights: the arm's bones only; what the shoulder and clavicle held goes to upperarm01
    g0 = ob.vertex_groups['upperarm01' + s]
    for nm in extra:
        g = ob.vertex_groups.get(nm)
        if not g: continue
        for v in me.vertices:
            for q in v.groups:
                if q.group == g.index and q.weight > 0: g0.add([v.index], q.weight, 'ADD')
    for g in list(ob.vertex_groups):
        if g.name not in names: ob.vertex_groups.remove(g)
    return ob, Fw, (inv @ elbow, (inv.to_3x3() @ up).normalized())


def armature(arm, side, Fw):
    s = '.' + side; inv = Fw.inverted()
    ad = bpy.data.armatures.new('arm_' + side); ao = bpy.data.objects.new('arm_' + side, ad); bpy.context.scene.collection.objects.link(ao)
    bpy.context.view_layer.objects.active = ao; bpy.ops.object.mode_set(mode='EDIT')
    src = {b.name: b for b in arm.data.bones}; eb = {}
    for n in KEEP:
        b = src[n + s]; e = ad.edit_bones.new(n + s); M = inv @ b.matrix_local
        e.head = inv @ b.head_local; e.tail = inv @ b.tail_local; e.align_roll((M.to_3x3() @ Vector((0, 0, 1)))); eb[n] = e
    for n in KEEP:
        p = src[n + s].parent
        if p and p.name[:-2] in eb: eb[n].parent = eb[p.name[:-2]]; eb[n].use_connect = False
    bpy.ops.object.mode_set(mode='OBJECT')
    return ao


def surface(ob, side, elbow, up):
    """Subdivide, then: nitrile glove to the cuff (offset surface, rolled bead), bare skin to the sleeve hem, scrub sleeve above."""
    me = ob.data
    glove = kit.material('nitrile_blue', rgb=(0.09, 0.20, 0.60), rough=0.36, specular=0.5, sheen=0.10, sheen_rough=0.45, sheen_tint=(0.35, 0.5, 0.95))
    skin = kit.material('skin_arm', rgb=(0.74, 0.46, 0.35), rough=0.55, specular=0.35)      # a mid skin tone (linear); the earlier hands' forearm read gray under the room's cool light
    cloth = kit.material('scrub_sleeve', rgb=(0.05, 0.25, 0.27), rough=0.86, sheen=0.4, sheen_rough=0.7)
    me.materials.clear()
    for m in (glove, skin, cloth): me.materials.append(m)
    m = ob.modifiers.new('sub', 'SUBSURF'); m.levels = 1; m.render_levels = 1; m.uv_smooth = 'PRESERVE_BOUNDARIES'; kit.apply_mods(ob)
    d = ob.modifiers.new('dec', 'DECIMATE'); d.ratio = 0.70; d.use_collapse_triangulate = False; kit.apply_mods(ob); me = ob.data
    b = bmesh.new(); b.from_mesh(me)
    bmesh.ops.bisect_plane(b, geom=b.verts[:] + b.edges[:] + b.faces[:], dist=1e-5, plane_co=(0, 0, CUFF_Z), plane_no=(0, 0, 1))
    hem = Vector(elbow) + Vector(up) * SLEEVE_FROM
    bmesh.ops.bisect_plane(b, geom=b.verts[:] + b.edges[:] + b.faces[:], dist=1e-5, plane_co=hem, plane_no=Vector(up))
    b.to_mesh(me); b.free()
    E, U = Vector(elbow), Vector(up)
    def above(c): return (c - E).dot(U)
    for p in me.polygons:
        c = sum((me.vertices[i].co for i in p.vertices), Vector()) / len(p.vertices); p.use_smooth = True
        p.material_index = 2 if (above(c) > SLEEVE_FROM and c.z > 0.15) else (0 if c.z < CUFF_Z else 1)
    me.update()
    for v in me.vertices:
        z = v.co.z; n = v.normal; a = above(v.co)
        if a > SLEEVE_FROM - 1e-4 and z > 0.15:                 # the sleeve stands off the arm and its hem is a rolled edge
            v.co = v.co + n * (0.0045 + 0.0015 * math.exp(-((a - SLEEVE_FROM) / 0.004) ** 2))
        elif z < CUFF_Z + 0.002:                               # the glove's thickness and its cuff bead
            v.co = v.co + n * (0.0004 + 0.0019 * math.exp(-((z - (CUFF_Z - 0.0025)) / 0.0022) ** 2))
    me.update()
    b = bmesh.new(); b.from_mesh(me)
    edges = [e for e in b.edges if e.is_boundary]
    if edges:
        res = bmesh.ops.holes_fill(b, edges=edges, sides=0)
        for f in res['faces']: f.material_index = 2; f.smooth = True
    b.to_mesh(me); b.free(); me.update()
    return ob


def skin_map(ob, side, path, px=512):
    """A base-color map for the bare skin in the same UV layout the glove's normal map uses: an even tone with slow mottling,
    a little redder over the elbow, so the forearm is not one flat color. Glove and sleeve areas are left white (their
    material colors multiply through)."""
    me = ob.data; uv = me.uv_layers.active.data; rng = np.random.default_rng(3 if side == 'L' else 5)
    img = np.ones((px, px, 4), np.float32); low = rng.random((9, 9)).astype(np.float32)
    yy, xx = np.mgrid[0:px, 0:px] / (px - 1) * 7.999; x0, y0 = xx.astype(int), yy.astype(int); fx, fy = xx - x0, yy - y0
    n = low[y0, x0] * (1 - fx) * (1 - fy) + low[y0, x0 + 1] * fx * (1 - fy) + low[y0 + 1, x0] * (1 - fx) * fy + low[y0 + 1, x0 + 1] * fx * fy
    fine = rng.random((px, px)).astype(np.float32)
    tone = 0.94 + 0.10 * n + 0.03 * (fine - 0.5)
    img[..., 0] = np.clip(tone * 1.02, 0, 1); img[..., 1] = np.clip(tone * 0.985, 0, 1); img[..., 2] = np.clip(tone * 0.97, 0, 1)
    im = bpy.data.images.new('skin_arm_' + side, px, px, alpha=False); im.pixels.foreach_set(img.ravel()); im.filepath_raw = path; im.file_format = 'PNG'; im.save(); im.pack()
    return im


def limit_weights(ob):
    # a finger's skin answers only to the hand's own bones: the source carries a few stray weights from the arm on finger
    # vertices (thousandths to a few hundredths), which would let a fingertip drift up to a millimeter as the elbow moves
    armb = {g.index for g in ob.vertex_groups if g.name[:-2] in ('upperarm01', 'upperarm02', 'lowerarm01', 'lowerarm02')}; names = {g.index: g.name[:-2] for g in ob.vertex_groups}; fixed = 0
    for v in ob.data.vertices:
        ws = [(g.weight, g.group) for g in v.groups if g.weight > 0]
        if not ws: continue
        top = names[max(ws)[1]]
        if (top.startswith('finger') or top.startswith('metacarpal')) and any(g in armb for _, g in ws):
            for _, g in ws:
                if g in armb: ob.vertex_groups[g].remove([v.index]); fixed += 1
    print('WEIGHTS', ob.name, 'arm weights removed from finger and palm vertices:', fixed)
    bpy.context.view_layer.objects.active = ob; ob.select_set(True)
    bpy.ops.object.vertex_group_limit_total(group_select_mode='ALL', limit=4); bpy.ops.object.vertex_group_normalize_all(group_select_mode='ALL', lock_active=False)
    ob.select_set(False)


def build(texdir, outdir, blend=None, review=None, only=None):
    kit.reset()
    body, arm = BH.make_human(); BH.bake_shape(body)
    for m in list(body.modifiers): body.modifiers.remove(m)
    root = bpy.data.objects.new('arms_gloved', None); bpy.context.scene.collection.objects.link(root)
    out = {}; info = {'file': 'arms_gloved.glb', 'frame': 'each arm: the hand frame at rest: wrist joint at the origin, -Z toward the fingertips, +Y back of the hand, thumb +X (left) / -X (right)', 'arms': {}}
    for side in ('L', 'R'):
        ob, Fw, (elbow, up) = extract(body, arm, side); ao = armature(arm, side, Fw); surface(ob, side, elbow, up)
        nim = BH.wrinkle_map(ob, ao, side, os.path.join(texdir, 'arm_normal_%s.png' % side)); sim = skin_map(ob, side, os.path.join(texdir, 'arm_skin_%s.png' % side))
        for i, (nm, base) in enumerate((('nitrile_blue_', None), ('skin_arm_', sim), ('scrub_sleeve_', None))):
            gm = ob.data.materials[i].copy(); gm.name = nm + side; ob.data.materials[i] = gm; nt = gm.node_tree; b_ = nt.nodes['Principled BSDF']
            t = nt.nodes.new('ShaderNodeTexImage'); t.image = nim; nmn = nt.nodes.new('ShaderNodeNormalMap'); nmn.inputs['Strength'].default_value = 1.0 if i == 0 else 0.5
            nt.links.new(t.outputs['Color'], nmn.inputs['Color']); nt.links.new(nmn.outputs['Normal'], b_.inputs['Normal'])
            if base:
                tb = nt.nodes.new('ShaderNodeTexImage'); tb.image = base; mix = nt.nodes.new('ShaderNodeMix'); mix.data_type = 'RGBA'; mix.blend_type = 'MULTIPLY'; mix.inputs[0].default_value = 1.0
                mix.inputs[6].default_value = b_.inputs['Base Color'].default_value; nt.links.new(tb.outputs['Color'], mix.inputs[7]); nt.links.new(mix.outputs[2], b_.inputs['Base Color'])
        ob.parent = ao; mod = ob.modifiers.new('arm', 'ARMATURE'); mod.object = ao; ao.parent = root; limit_weights(ob)
        out[side] = (ob, ao)
        B = {b.name[:-2]: b for b in ao.data.bones}
        L1 = (B['lowerarm01'].head_local - B['upperarm01'].head_local).length; L2 = (B['wrist'].head_local - B['lowerarm01'].head_local).length
        info['arms'][side] = {'armature_node': 'arm_' + side, 'mesh': 'sleeve_arm_' + side, 'thumb_side': '+X' if side == 'L' else '-X', 'upper_arm_m': round(L1, 4), 'forearm_m': round(L2, 4),
                              'shoulder_rest': [round(v, 5) for v in B['upperarm01'].head_local], 'elbow_rest': [round(v, 5) for v in B['lowerarm01'].head_local],
                              'cut_above_elbow_m': UPPER_KEEP, 'sleeve_hem_above_elbow_m': SLEEVE_FROM, 'glove_cuff_above_wrist_m': CUFF_Z, 'triangles': kit.tris(ob)}
        print('ARM', side, 'verts', len(ob.data.vertices), 'tris', kit.tris(ob), 'upper', round(L1, 4), 'forearm', round(L2, 4))
    bpy.data.objects.remove(body); bpy.data.objects.remove(arm)
    mine = {root} | {o for side in ('L', 'R') for o in out[side]}
    for o in list(bpy.data.objects):
        if o not in mine: bpy.data.objects.remove(o)
    bpy.context.view_layer.update()
    rigs = {s_: arm_rig.from_blender(out[s_][1], out[s_][0], s_) for s_ in ('L', 'R')}
    import arm_poses
    solved = arm_poses.solve_all(rigs, only=only, log=print); prev = os.path.join(outdir, 'arms.raw.json')
    if only and os.path.exists(prev):                              # a partial run: keep the other poses as they were solved before
        old = json.load(open(prev)).get('poses', {}); old.update(solved['poses']); solved['poses'] = old
    info.update(solved)
    info['bones'] = rigs['L'].names; info['rest_local_quat'] = {s_: rigs[s_].local_quats() if not rigs[s_].clear() else None for s_ in ('L', 'R')}
    if blend: bpy.ops.wm.save_as_mainfile(filepath=blend)
    if review:
        import arm_review; arm_review.render(out, rigs, info, review)
    bpy.ops.object.select_all(action='DESELECT')
    for o in bpy.data.objects: o.select_set(True)
    bpy.ops.export_scene.gltf(filepath=os.path.join(outdir, 'arms_gloved.raw.glb'), export_format='GLB', use_selection=True, export_yup=False, export_apply=False, export_skins=True,
                              export_animations=False, export_extras=True, export_def_bones=False)
    json.dump(info, open(os.path.join(outdir, 'arms.raw.json'), 'w'), indent=1)


if __name__ == '__main__':
    argv = sys.argv[sys.argv.index('--') + 1:]; review = None; only = None
    if '--review' in argv: i = argv.index('--review'); review = argv[i + 1]; del argv[i:i + 2]
    if '--only' in argv: i = argv.index('--only'); only = argv[i + 1].split(','); del argv[i:i + 2]
    build(argv[0], argv[1], argv[2] if len(argv) > 2 else None, review, only)
