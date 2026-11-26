"""build_arms_review.py: REVIEW-ONLY arms cut from one of the owner's exported MetaHuman characters, on the same bone names and
with the same poses as the shippable arms, so the game can show them behind a flag (`?arms=review`) for the owner to compare.

   blender -b --factory-startup --python tools/props/hands/build_arms_review.py -- BODY.glb OUTDIR [--only pose,...]

NOT FOR SHIPPING. The source (assets/_lookdev/owner_*_player/body.glb) is the owner's own MetaHuman export; those folders are
git-ignored and their licence for browser delivery is pending. This script writes only into a git-ignored folder
(assets/_lookdev/owner_arms_review/). Nothing it makes is committed, cached by the service worker or listed in the credits.

What it does: takes the body mesh and its skeleton (upperarm, lowerarm, hand, three bones a finger, two forearm twist
bones), cuts each arm 20.5 cm above the elbow, renames and re-parents the bones to the names build_arms.py uses (upperarm01/02,
lowerarm01/02, wrist, metacarpal1-4, finger1-1 .. finger5-3), moves the forearm twist bones' weights onto lowerarm01/02,
adds the same glove and sleeve, and solves the same poses against the same shapes (arm_poses.py). The skin keeps the
character's own material and textures."""
import bpy, bmesh, sys, os, math, json
import numpy as np
from mathutils import Matrix, Vector
HERE = os.path.dirname(os.path.abspath(__file__)); AIR = os.path.join(os.path.dirname(HERE), 'airway')
for p in (HERE, AIR): sys.path.insert(0, p)
import kit, arm_rig
import build_arms as BA

FING = {'thumb': 1, 'index': 2, 'middle': 3, 'ring': 4, 'pinky': 5}


def frame_from(w, k2, k5, th1):
    """The hand frame from joint positions: origin at the wrist, -Z distal, +Y dorsal (away from the thumb's side of the palm)."""
    dist = ((k2 + k5) / 2 - w).normalized(); across = (k5 - k2).normalized(); up = dist.cross(across).normalized(); th = th1 - w
    if up.dot(th - dist * th.dot(dist)) > 0: up = -up
    z = -dist; y = (up - z * up.dot(z)).normalized(); x = y.cross(z); M = Matrix((x, y, z)).transposed().to_4x4(); M.translation = w; return M


def one_arm(body, rig, side):
    s = '_' + side.lower(); S = '.' + side; Wm = rig.matrix_world; B = {b.name: b for b in rig.data.bones}
    H = lambda n: Wm @ B[n + s].head_local
    T = lambda n: Wm @ B[n + s].tail_local
    sh, el, wr = H('upperarm'), H('lowerarm'), H('hand'); mid_u = (sh + el) / 2; mid_f = (el + wr) / 2; up = (sh - el).normalized()
    Fw = frame_from(wr, H('index_01'), H('pinky_01'), H('thumb_02')); inv = Fw.inverted()
    # ---- which vertices: the arm's own bones carry most of the weight, and not above the cut
    arm_bones = ['upperarm', 'lowerarm', 'hand', 'lowerarm_twist_01', 'lowerarm_twist_02'] + ['%s_0%d' % (f, j) for f in FING for j in (1, 2, 3)]
    gi = {g.index: g.name for g in body.vertex_groups}; n = len(body.data.vertices); Wt = np.zeros(n); Mw = body.matrix_world
    co = np.array([tuple(Mw @ v.co) for v in body.data.vertices])
    for v in body.data.vertices:
        for g in v.groups:
            if gi[g.group].endswith(s) and gi[g.group][:-2] in arm_bones: Wt[v.index] += g.weight
    along = (co - np.array(el)) @ np.array(up); keep = (Wt > 0.35) & (along < BA.UPPER_KEEP + 0.03)
    me = body.data.copy(); ob = bpy.data.objects.new('sleeve_arm_' + side, me); bpy.context.scene.collection.objects.link(ob)
    for g in body.vertex_groups: ob.vertex_groups.new(name=g.name)
    b = bmesh.new(); b.from_mesh(me); b.verts.ensure_lookup_table(); bmesh.ops.delete(b, geom=[v for v in b.verts if not keep[v.index]], context='VERTS')
    b.transform(Mw); bmesh.ops.bisect_plane(b, geom=b.verts[:] + b.edges[:] + b.faces[:], dist=1e-5, plane_co=el + up * BA.UPPER_KEEP, plane_no=up, clear_outer=True)
    b.to_mesh(me); b.free(); me.transform(inv)
    # ---- weights onto the shippable arms' bone names
    def move(src, dst, f=1.0):
        g = ob.vertex_groups.get(src + s)
        if not g: return
        d = ob.vertex_groups.get(dst + S) or ob.vertex_groups.new(name=dst + S)
        for v in me.vertices:
            for q in v.groups:
                if q.group == g.index and q.weight > 0: d.add([v.index], q.weight * f, 'ADD')
    for src in ('clavicle', 'upperarm'): move(src, 'upperarm01')
    move('lowerarm', 'lowerarm01'); move('lowerarm_twist_02', 'lowerarm01', 0.5); move('lowerarm_twist_02', 'lowerarm02', 0.5); move('lowerarm_twist_01', 'lowerarm02'); move('hand', 'wrist')
    for f, k in FING.items():
        for j in (1, 2, 3): move('%s_0%d' % (f, j), 'finger%d-%d' % (k, j))
    names = [nm + S for nm in BA.KEEP]
    for nm in names:
        if not ob.vertex_groups.get(nm): ob.vertex_groups.new(name=nm)
    for g in list(ob.vertex_groups):
        if g.name not in names: ob.vertex_groups.remove(g)
    # ---- the armature, in the hand frame
    ad = bpy.data.armatures.new('arm_' + side); ao = bpy.data.objects.new('arm_' + side, ad); bpy.context.scene.collection.objects.link(ao)
    bpy.context.view_layer.objects.active = ao; bpy.ops.object.mode_set(mode='EDIT'); eb = {}
    def bone(name, head, tail, parent, roll_to):
        e = ad.edit_bones.new(name + S); e.head = inv @ head; e.tail = inv @ tail; e.align_roll((inv.to_3x3() @ roll_to).normalized())
        if parent: e.parent = eb[parent]; e.use_connect = False
        eb[name] = e
    dorsal = Fw.to_3x3() @ Vector((0, 1, 0)); k = {f: [H('%s_0%d' % (f, j)) for j in (1, 2, 3)] + [T('%s_03' % f)] for f in FING}
    for f in FING:                                                    # a finger's last bone points on from its middle bone when the export left its tail arbitrary
        d = (k[f][2] - k[f][1]).normalized(); L = (k[f][2] - k[f][1]).length * 0.85; k[f][3] = k[f][2] + d * L
    bone('upperarm01', sh, mid_u, None, dorsal); bone('upperarm02', mid_u, el, 'upperarm01', dorsal); bone('lowerarm01', el, mid_f, 'upperarm02', dorsal); bone('lowerarm02', mid_f, wr, 'lowerarm01', dorsal)
    bone('wrist', wr, wr + (k['middle'][0] - wr) * 0.35, 'lowerarm02', dorsal)
    for i, f in enumerate(('index', 'middle', 'ring', 'pinky')): bone('metacarpal%d' % (i + 1), wr + (k[f][0] - wr) * 0.35, k[f][0], 'wrist', dorsal)
    to_index = (k['index'][1] - k['thumb'][2])
    for f, n_ in FING.items():
        for j in (1, 2, 3):
            d = (k[f][j] - k[f][j - 1]).normalized(); par = ('finger%d-%d' % (n_, j - 1)) if j > 1 else ('wrist' if n_ == 1 else 'metacarpal%d' % (n_ - 1))
            roll = d.cross(to_index - d * to_index.dot(d)).normalized() if n_ == 1 else dorsal      # the thumb's local Z is its bending axis (what arm_rig.flex_axis reads)
            bone('finger%d-%d' % (n_, j), k[f][j - 1], k[f][j], par, roll)
    bpy.ops.object.mode_set(mode='OBJECT')
    L1 = (el - sh).length; L2 = (wr - el).length
    return ob, ao, (inv @ el, (inv.to_3x3() @ up).normalized()), L1, L2


def surface(ob, side, elbow, up, skin_mat):
    """Glove to the cuff (offset surface with a rolled bead), the character's own skin to the sleeve hem, scrub sleeve above."""
    me = ob.data
    glove = kit.material('nitrile_blue_' + side, rgb=(0.09, 0.20, 0.60), rough=0.36, specular=0.5, sheen=0.10, sheen_rough=0.45, sheen_tint=(0.35, 0.5, 0.95))
    cloth = kit.material('scrub_sleeve_' + side, rgb=(0.05, 0.25, 0.27), rough=0.86, sheen=0.4, sheen_rough=0.7)
    me.materials.clear()
    for m in (glove, skin_mat, cloth): me.materials.append(m)
    b = bmesh.new(); b.from_mesh(me)
    bmesh.ops.bisect_plane(b, geom=b.verts[:] + b.edges[:] + b.faces[:], dist=1e-5, plane_co=(0, 0, BA.CUFF_Z), plane_no=(0, 0, 1))
    hem = Vector(elbow) + Vector(up) * BA.SLEEVE_FROM
    bmesh.ops.bisect_plane(b, geom=b.verts[:] + b.edges[:] + b.faces[:], dist=1e-5, plane_co=hem, plane_no=Vector(up)); bmesh.ops.triangulate(b, faces=b.faces[:]); b.to_mesh(me); b.free()
    E, U = Vector(elbow), Vector(up)
    for p in me.polygons:
        c = sum((me.vertices[i].co for i in p.vertices), Vector()) / len(p.vertices); p.use_smooth = True
        p.material_index = 2 if ((c - E).dot(U) > BA.SLEEVE_FROM and c.z > 0.15) else (0 if c.z < BA.CUFF_Z else 1)
    me.update()
    for v in me.vertices:
        z = v.co.z; n = v.normal; a = (v.co - E).dot(U)
        if a > BA.SLEEVE_FROM - 1e-4 and z > 0.15: v.co = v.co + n * (0.0045 + 0.0015 * math.exp(-((a - BA.SLEEVE_FROM) / 0.004) ** 2))
        elif z < BA.CUFF_Z + 0.002: v.co = v.co + n * (0.0004 + 0.0019 * math.exp(-((z - (BA.CUFF_Z - 0.0025)) / 0.0022) ** 2))
    me.update()
    b = bmesh.new(); b.from_mesh(me); edges = [e for e in b.edges if e.is_boundary]
    if edges:
        for f in bmesh.ops.holes_fill(b, edges=edges, sides=0)['faces']: f.material_index = 2; f.smooth = True
    b.to_mesh(me); b.free(); me.update()


def build(src, outdir, only=None):
    bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.gltf(filepath=src)
    rig = [o for o in bpy.data.objects if o.type == 'ARMATURE'][0]; body = bpy.data.objects['body']; skin = body.data.materials[0]
    for m in list(body.modifiers): body.modifiers.remove(m)
    root = bpy.data.objects.new('arms_gloved', None); bpy.context.scene.collection.objects.link(root); out = {}
    info = {'file': 'arms_review.glb', 'review_only': 'cut from the owner\'s MetaHuman export ' + os.path.basename(os.path.dirname(src)) + '; licence pending; not for shipping', 'frame': 'as arms_gloved.glb', 'arms': {}}
    for side in ('L', 'R'):
        ob, ao, (elbow, up), L1, L2 = one_arm(body, rig, side); surface(ob, side, elbow, up, skin)
        ob.parent = ao; mod = ob.modifiers.new('arm', 'ARMATURE'); mod.object = ao; ao.parent = root; BA.limit_weights(ob); out[side] = (ob, ao)
        info['arms'][side] = {'armature_node': 'arm_' + side, 'mesh': 'sleeve_arm_' + side, 'upper_arm_m': round(L1, 4), 'forearm_m': round(L2, 4), 'triangles': kit.tris(ob)}
        print('ARM', side, 'verts', len(ob.data.vertices), 'tris', kit.tris(ob), 'upper', round(L1, 4), 'forearm', round(L2, 4))
    mine = {root} | {o for side in ('L', 'R') for o in out[side]}
    for o in list(bpy.data.objects):
        if o not in mine: bpy.data.objects.remove(o)
    bpy.context.view_layer.update()
    rigs = {s_: arm_rig.from_blender(out[s_][1], out[s_][0], s_) for s_ in ('L', 'R')}
    import arm_poses
    solved = arm_poses.solve_all(rigs, only=only, log=print); info.update(solved)
    info['bones'] = rigs['L'].names; info['rest_local_quat'] = {s_: rigs[s_].local_quats() if not rigs[s_].clear() else None for s_ in ('L', 'R')}
    os.makedirs(outdir, exist_ok=True); bpy.ops.object.select_all(action='DESELECT')
    for o in bpy.data.objects: o.select_set(True)
    bpy.ops.export_scene.gltf(filepath=os.path.join(outdir, 'arms_review.raw.glb'), export_format='GLB', use_selection=True, export_yup=False, export_apply=False, export_skins=True, export_animations=False, export_extras=True, export_def_bones=False)
    json.dump(info, open(os.path.join(outdir, 'arms_review.raw.json'), 'w'), indent=1)


if __name__ == '__main__':
    argv = sys.argv[sys.argv.index('--') + 1:]; only = None
    if '--only' in argv: i = argv.index('--only'); only = argv[i + 1].split(','); del argv[i:i + 2]
    build(argv[0], argv[1], only)
