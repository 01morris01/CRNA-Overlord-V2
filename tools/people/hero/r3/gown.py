"""r3/gown.py (round 3b): the regional rooms' hospital gown on the posed stand-in body p25, by cloth simulation, one file per pose
and state.
     blender -b --factory-startup --python tools/people/hero/r3/gown.py -- POSES.json OUT_DIR [pose:state ...]
   Input: POSES.json from r3/export_poses.py (p25 exactly as world/js/neuraxial_pose.js poses it, in the frame of the figure's glTF
   scene, at 9 steps from lying flat to each pose) and the lying gown of p25_lod1 (its front, shoulders, neckline, print and UVs).

   Why round 3 failed (measured 27 Nov; body sizes by tools/people/hero/r3/measure_body.py): p25's gown was made for a patient lying on a
   mattress. Its back opening edges stop 0.12-0.20 m either side of the spine (a 0.24-0.40 m gap across the back), so no
   amount of tying could close it; and the cloth was moved onto the pose by binding each point to the nearest skin triangle,
   smoothing and pushing single points out of the skin, which tore the cloth where neighbours were bound to different limbs.

   Construction used here (a standard hospital patient gown, cut wide for this body): one front panel, two back panels that
   overlap across the spine, cap/kimono shoulders, shoulder and side seams, two ties at the top of the back (the nape).
     1. the front and shoulders are p25's gown sheet (welded at its UV seams, snaps and old tie strips dropped, edges smoothed);
     2. each back panel is extended from its edge across the back past the spine (BACK_OVERLAP, measured edge to edge in the flat
        pattern), following the back's surface, the left panel underneath and the right panel on top; the print's UVs continue
        across the new cloth by an affine fit to the panel; the sheet is subdivided once (about 13 mm between points);
     3. dressing: the body stands (lying-flat bone pose, gravity toward the feet) and the gown settles for 30 frames with the band
        round the neck and over the shoulders held to the skin (Surface Deform), and, tied, the top 4 cm of both back panels held
        at the nape (the two ties);
     4. the body then moves from standing into the pose over 100 frames (absolute shape keys, linear) while gravity turns to the
        pose's own and the mattress comes up under the body; then 50 frames of settling. Blender cloth, cotton-like (0.15 kg/m2,
        tension 15, bending 0.5), 10 steps per frame, collision quality 6, self-collision on;
     5. open (for the block): from the tied result the ties are released (the nape is no longer held) and the back edge band of
        each panel (edge to 6 cm in) is drawn round the trunk to the flank, from the nape down to the mattress, as a nurse folds a
        gown aside; the rest of the cloth follows by simulation (60 frames) and settles (30);
     6. drawn on the settled cloth and bound to it: stitch lines (shoulder and side seams, a hem 15 mm in from every edge) and the
        two ties (tied: a bow at the nape; open: hanging from each panel's top corner); written as GLB with a JSON of the joints of
        the pose the cloth was made for (the game uses the file only when the body's joints are within 1 cm of them).
   Engineering choices, not measurements: BACK_OVERLAP, the seam places, the tie length (0.32 m), the open fold width."""
import bpy, bmesh, sys, os, json, math
import numpy as np
from mathutils import Vector, Matrix
from mathutils.bvhtree import BVHTree
from collections import defaultdict

argv = sys.argv[sys.argv.index('--') + 1:]
POSES, OUT = argv[0], argv[1]; os.makedirs(OUT, exist_ok=True)
WANT = argv[2:] or ['supine:tied', 'sitting:tied', 'sitting:open', 'lateral:tied', 'lateral:open']
D = json.load(open(POSES)); MESH = {m['name']: (i, m) for i, m in enumerate(D['meshes'])}
log = lambda *a: print('[r3gown]', *a, flush=True)
BACK_OVERLAP = float(os.environ.get('R3_OVERLAP', '0.20'))      # m, edge to edge across the spine in the flat pattern
SEAT_EXTRA = float(os.environ.get('R3_SEAT', '0.40'))           # m, added to the overlap toward the hem (see extend_back)
START = os.environ.get('R3_START', 'lying')                     # the dressing pose: lying (the gown's own) or standing
QUICK = os.environ.get('R3_QUICK') == '1'; BEND = float(os.environ.get('R3_BEND', '10'))

def C(a):                                   # glTF frame (Y up) -> Blender (Z up): X left, Y toward the head, Z toward the face
    a = np.asarray(a, float); return np.stack([a[..., 0], -a[..., 2], a[..., 1]], -1)

def frames(pose, name):
    i, m = MESH[name]; return [C(np.array(f[i]).reshape(-1, 3)) for f in D['poses'][pose]['frames']]

def faces(name):
    return np.array(MESH[name][1]['index']).reshape(-1, 3)

def mesh_obj(name, V, F, uv=None):
    me = bpy.data.meshes.new(name); me.from_pydata([tuple(v) for v in V], [], [tuple(int(x) for x in f) for f in F]); me.update()
    if uv is not None:
        lay = me.uv_layers.new(name='UVMap')
        for poly in me.polygons:
            for li in poly.loop_indices: lay.data[li].uv = uv[me.loops[li].vertex_index]
    o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o); return o

def reset():
    for o in list(bpy.data.objects): bpy.data.objects.remove(o, do_unlink=True)
    for me in list(bpy.data.meshes): bpy.data.meshes.remove(me)

def boundary_loops(F, n=None):
    cnt = defaultdict(int)
    for f in F:
        for a, b in ((f[0], f[1]), (f[1], f[2]), (f[2], f[0])): cnt[(min(a, b), max(a, b))] += 1
    nb = defaultdict(list)
    for (a, b), c in cnt.items():
        if c == 1: nb[a].append(b); nb[b].append(a)
    seen, loops = set(), []
    for s in nb:
        if s in seen: continue
        loop = [s]; seen.add(s); prev, cur = None, s
        while True:
            nxt = [x for x in nb[cur] if x != prev and x not in seen]
            if not nxt: break
            prev, cur = cur, nxt[0]; loop.append(cur); seen.add(cur)
        loops.append(loop)
    return loops

def neighbours(F, n):
    nb = [set() for _ in range(n)]
    for f in F:
        for a, b in ((f[0], f[1]), (f[1], f[2]), (f[2], f[0])): nb[a].add(b); nb[b].add(a)
    return [np.array(sorted(s)) for s in nb]

# ------------------------------------------------------------------ the body (absolute shape keys: standing -> pose)
T_DRESS, T_MOVE, T_HOLD = (10, 40, 20) if QUICK else (30, 100, 50)
def body(pose):
    Vb, Vh = frames(pose, 'skin_body'), frames(pose, 'skin_head'); Fb, Fh = faces('skin_body'), faces('skin_head') + len(Vb[0])
    V = [np.vstack([a, b]) for a, b in zip(Vb, Vh)]; F = np.vstack([Fb, Fh])
    J = {k: C(v) for k, v in D['poses'][pose]['joints'].items()}
    if True:
        # the forearms and hands rest on the body in every pose (on the thighs sitting; on the flanks and hips lying flat and on the
        # side): they are left out of the collider so the cloth lies under them instead of being pinched between forearm and body
        # (they touch); the upper arms stay in (the sleeves are on them). Until 1 Dec this was done for sitting only, and lying flat
        # the cloth was pushed out over the forearms and hands, which then showed only as elbows coming through holes
        fin = V[-1]; arm = np.zeros(len(fin), bool)
        for sd in ('L', 'R'):
            e, w = J['lowerarm01.' + sd], J['wrist.' + sd]; w2 = w + (w - e) * 0.45; d = w2 - e; t = np.clip(((fin - e) @ d) / (d @ d), 0, 1); arm |= np.linalg.norm(fin - (e + t[:, None] * d), axis=1) < 0.075
        F = F[~np.all(arm[F], axis=1)]; log(pose, 'forearm and hand faces left out of the collider:', int(arm.sum()), 'vertices')
    o = mesh_obj('body', V[0], F); o.shape_key_add(name='k0', from_mix=False)
    for k in range(1, len(V)):
        sk = o.shape_key_add(name=f'k{k}', from_mix=False); sk.data.foreach_set('co', V[k].astype(np.float32).ravel())
    key = o.data.shape_keys; key.use_relative = False; n = len(V) - 1
    key.eval_time = 0; key.keyframe_insert('eval_time', frame=1); key.keyframe_insert('eval_time', frame=T_DRESS)
    key.eval_time = 10 * n; key.keyframe_insert('eval_time', frame=T_DRESS + T_MOVE)
    linear(key)
    o.modifiers.new('collision', 'COLLISION'); c = o.collision; c.thickness_outer = 0.004; c.thickness_inner = 0.02; c.cloth_friction = float(os.environ.get('R3_FRIC', '10')); c.damping = 0.5
    return o, V

def linear(idblock):
    ad = idblock.animation_data
    if not ad or not ad.action: return
    act = ad.action; curves = []
    if hasattr(act, 'fcurves'): curves = list(act.fcurves)
    else:
        for layer in getattr(act, 'layers', []):
            for strip in layer.strips:
                for bag in strip.channelbags: curves += list(bag.fcurves)
    for fc in curves:
        for kp in fc.keyframe_points: kp.interpolation = 'LINEAR'

def mattress(pose):
    """The mattress top as a plane (collider), brought from 1 m away into place while the body moves: in the standing body the legs
    pass through where it ends up. Sitting: only the part under the seat (the lower legs hang over the edge)."""
    m = D['poses'][pose]['mattress']; p, nrm = C(m['point']), C(m['normal']); nrm = nrm / np.linalg.norm(nrm)
    if pose == 'supine': p = p - nrm * 0.045          # the back lies flattened 13 mm below the mattress top in this body's flat pose
    u = np.cross(nrm, [1.0, 0, 0] if abs(nrm[0]) < 0.9 else [0, 0, 1.0]); u /= np.linalg.norm(u); w = np.cross(nrm, u)
    if pose == 'sitting':      # under the seat only: figure z from -0.8 to the front edge at 0.36 (the lower legs hang over it)
        Vp = [np.array([x, p[1], z]) for x, z in ((-1, -0.8), (1, -0.8), (1, 0.36), (-1, 0.36))]
    else:
        Vp = [p + u * a + w * b for a, b in ((-1.5, -1.5), (1.5, -1.5), (1.5, 1.5), (-1.5, 1.5))]
    o = mesh_obj('mattress', Vp, [(0, 1, 2), (0, 2, 3)])
    home = o.location.copy()
    if pose != 'supine':
        o.location = home - Vector(nrm) * 1.0; o.keyframe_insert('location', frame=1); o.keyframe_insert('location', frame=T_DRESS + T_MOVE // 3)
        o.location = home; o.keyframe_insert('location', frame=T_DRESS + T_MOVE); linear(o)
    o.modifiers.new('collision', 'COLLISION'); o.collision.thickness_outer = 0.003; o.collision.cloth_friction = 8
    if pose != 'supine' and START == 'lying':
        # the stretcher the patient lay on before moving: under the back while lying, taken away in the second half of the move
        b0 = mesh_obj('bed0', [np.array([a, b, -0.045]) for a, b in ((-1.5, -1.5), (1.5, -1.5), (1.5, 1.5), (-1.5, 1.5))], [(0, 1, 2), (0, 2, 3)])
        b0.keyframe_insert('location', frame=1); b0.keyframe_insert('location', frame=T_DRESS + T_MOVE // 2)
        b0.location = Vector((0, 0, -0.8)); b0.keyframe_insert('location', frame=T_DRESS + T_MOVE); linear(b0)
        b0.modifiers.new('collision', 'COLLISION'); b0.collision.thickness_outer = 0.003; b0.collision.cloth_friction = 8
    return o

def gravity_keys(pose):
    sc = bpy.context.scene; g = Vector(C(D['poses'][pose]['gravity']) * 9.81); stand = Vector((0, -9.81, 0)) if START == 'standing' else Vector((0, 0, -9.81))
    sc.gravity = stand; sc.keyframe_insert('gravity', frame=1); sc.keyframe_insert('gravity', frame=T_DRESS)
    sc.gravity = g; sc.keyframe_insert('gravity', frame=T_DRESS + T_MOVE); linear(sc)

# ------------------------------------------------------------------ the sheet: p25's gown, back panels extended across the spine
gi, gm = MESH['gown']; G0 = C(np.array(D['poses']['supine']['frames'][0][gi]).reshape(-1, 3)); GF = faces('gown'); GUV = np.array(gm['uv']).reshape(-1, 2)
key = np.round(G0 / 1e-5).astype(np.int64); _, uid, inv = np.unique(key, axis=0, return_index=True, return_inverse=True); inv = inv.ravel()
W0 = G0[uid]; WF = inv[GF]; WUV = GUV[uid]
par = np.arange(len(W0))
def find(a):
    while par[a] != a: par[a] = par[par[a]]; a = par[a]
    return a
for f in WF:
    for a, b in ((f[0], f[1]), (f[1], f[2])):
        ra, rb = find(a), find(b)
        if ra != rb: par[ra] = rb
roots = np.array([find(i) for i in range(len(W0))]); main = np.bincount(roots).argmax(); keepV = roots == main
remap = -np.ones(len(W0), int); remap[keepV] = np.arange(keepV.sum()); SV = W0[keepV]; SF = remap[WF[np.all(keepV[WF], 1)]]; SUV = WUV[keepV]
J0 = {k: C(v) for k, v in D['poses']['supine']['joints'].items()}

def smooth_edges(V, F, iters=40):
    """p25's gown was cut from a grid of slices, so its edges step like stairs: each edge loop is smoothed along itself and the two
    rows inside it relaxed."""
    V = V.copy(); nb = neighbours(F, len(V)); bset = set()
    for loop in boundary_loops(F):
        if len(loop) < 8: continue
        L = np.array(loop); bset.update(loop); closed = loop[-1] in set(nb[loop[0]])
        for _ in range(iters):
            NewP = 0.5 * V[L] + 0.25 * (V[np.roll(L, 1)] + V[np.roll(L, -1)])
            if not closed: NewP[0], NewP[-1] = V[L[0]], V[L[-1]]
            V[L] = NewP
    ring1 = set(j for i in bset for j in nb[i]) - bset; ring2 = set(j for i in ring1 for j in nb[i]) - bset - ring1; inner = np.array(sorted(ring1 | ring2))
    for _ in range(10): V[inner] = 0.5 * V[inner] + 0.5 * np.array([V[nb[i]].mean(0) for i in inner])
    return V
SV = smooth_edges(SV, SF)

def back_edges(V, F):
    """The two back-opening edges of the sheet in the flat pose (on the back, z near the mattress), each ordered nape -> hem."""
    loop = max(boundary_loops(F), key=len); P = V[loop]
    on = (P[:, 2] < 0.07) & (np.abs(P[:, 0]) < 0.235) & (P[:, 1] < V[:, 1].max() - 0.012) & (P[:, 1] > V[:, 1].min() + 0.06)
    out = {}
    for s in (1, -1):
        idx = [k for k in range(len(loop)) if on[k] and np.sign(P[k, 0]) == s]
        # the longest run of consecutive loop positions (the loop is cyclic)
        runs, cur = [], [idx[0]]
        for a, b in zip(idx[:-1], idx[1:]):
            if b == a + 1: cur.append(b)
            else: runs.append(cur); cur = [b]
        runs.append(cur)
        if len(runs) > 1 and runs[0][0] == 0 and runs[-1][-1] == len(loop) - 1: runs[0] = runs[-1] + runs[0]; runs.pop()
        run = max(runs, key=len); chain = [loop[k] for k in run]
        if V[chain[0], 1] < V[chain[-1], 1]: chain = chain[::-1]
        out[s] = np.array(chain)
    return out

LAB = []
def extend_back(V, F, UV, bodyV, bodyF):
    """Add cloth to each back panel from its edge across the spine to BACK_OVERLAP/2 past it, on the back's surface."""
    edges = back_edges(V, F); bv = BVHTree.FromPolygons([tuple(x) for x in bodyV], [tuple(int(y) for y in f) for f in bodyF])
    V = list(map(np.array, V)); UV = list(map(np.array, UV)); F = [tuple(f) for f in F]; info = {}
    LAB.clear(); LAB.extend(np.sign(np.array(V)[:, 0]).astype(int).tolist())       # which panel each point belongs to (+1 left, -1 right)
    for s, chain in edges.items():
        # affine fit position (x, y) -> UV on this panel's back cloth near the edge, to continue the print
        Pa = np.array(V); near = np.where((Pa[:, 2] < 0.08) & (np.sign(Pa[:, 0]) == s) & (np.abs(Pa[:, 0]) < 0.26))[0]
        A = np.c_[Pa[near, 0], Pa[near, 1], np.ones(len(near))]; coef, *_ = np.linalg.lstsq(A, np.array(UV)[near], rcond=None)
        # overlap edge to edge in the flat pattern: BACK_OVERLAP at the shoulder blades, growing to BACK_OVERLAP + SEAT_EXTRA from 0.40 m
        # above the hip joints down to the hem (sitting, the seat girth of this body is 1.97 m against 1.50 m at the chest)
        yy = Pa[chain, 1]; ov = BACK_OVERLAP + SEAT_EXTRA * np.clip((0.40 - (yy - J0['upperleg01.L'][1])) / 0.40, 0, 1)
        target = -s * ov / 2; N = max(6, int(round((abs(Pa[chain, 0]).mean() + ov.mean() / 2) / 0.025)))
        top_off = 0.006 if s > 0 else 0.020                                  # left panel underneath, right panel on top
        rows = [chain]
        for k in range(1, N + 1):
            t = k / N; row = []
            for ci, c in enumerate(chain):
                e = Pa[c]; x = e[0] + (target[ci] - e[0]) * t; y = e[1]
                hit = bv.ray_cast(Vector((x, y, -0.5)), Vector((0, 0, 1)), 1.5)
                zs = hit[0].z if hit[0] is not None else e[2]
                h0 = max(0.004, zs - e[2]) if hit[0] is not None else top_off
                off = h0 + (top_off - h0) * min(1, t * 1.6)
                p = np.array([x, y, zs - off]) if hit[0] is not None else np.array([x, y, e[2]])
                V.append(p); UV.append(np.array([x, y, 1.0]) @ coef); row.append(len(V) - 1); LAB.append(s)
            rows.append(np.array(row))
        for a, b in zip(rows[:-1], rows[1:]):
            for i in range(len(chain) - 1):
                q = (a[i], a[i + 1], b[i + 1], b[i])
                F += [(q[0], q[1], q[2]), (q[0], q[2], q[3])] if s > 0 else [(q[0], q[2], q[1]), (q[0], q[3], q[2])]
        info[s] = {'edge': rows[-1], 'old_edge': chain, 'new': np.concatenate(rows[1:]), 'top': rows[-1][0],
                   'gap_m': [float(abs(Pa[chain, 0]).min()), float(abs(Pa[chain, 0]).max())]}
    V = np.array(V); F = np.array(F)
    # keep the winding of the new faces consistent with their neighbours (outward normals): flip a panel's new faces if needed
    return V, F, np.array(UV), info

HEM_DROP = float(os.environ.get('R3_HEM', '0.22'))               # m added below p25's hem (to just above the knee; the lap of this body is deep)
def extend_hem(V, F, UV):
    """Lengthen the gown: rows of cloth straight down from every hem point (the hem is the part of the edge whose faces lie above it)."""
    nb = neighbours(F, len(V)); loop = max(boundary_loops(F), key=len); n = len(loop); hem = np.zeros(n, bool)
    for k in range(n):
        i = loop[k]; up = V[nb[i], 1].max() - V[i, 1]; hem[k] = up > 0.004 and V[i, 1] < V[:, 1].min() + 0.12
    # every cyclic run of hem points (front, and each back panel's foot) of 4 or more
    k0 = next((k for k in range(n) if not hem[k]), 0); runs, cur = [], []
    for j in range(1, n + 1):
        k = (k0 + j) % n
        if hem[k]: cur.append(loop[k])
        elif cur: runs.append(cur); cur = []
    if cur: runs.append(cur)
    runs = [r for r in runs if len(r) >= 4]
    V = list(map(np.array, V)); UV = list(map(np.array, UV)); F = [tuple(f) for f in F]; N = max(2, int(round(HEM_DROP / 0.025)))
    for run in runs:
        rows = [run]; ups = [nb[i][np.argmax(np.array(V)[nb[i], 1])] for i in run]
        for k in range(1, N + 1):
            row = []
            for i, u in zip(run, ups):
                dy = HEM_DROP * k / N; p = V[i] - np.array([0, dy, 0]); g = (UV[i] - UV[u]) / max(1e-4, V[u][1] - V[i][1])
                V.append(p); UV.append(UV[i] + g * dy); row.append(len(V) - 1); LAB.append(LAB[i])
            rows.append(row)
        for a, b in zip(rows[:-1], rows[1:]):
            for j in range(len(run) - 1): F += [(a[j], b[j], a[j + 1]), (a[j + 1], b[j], b[j + 1])]
    run = [i for r in runs for i in r]
    log(f'hem lengthened by {HEM_DROP} m along {len(run)} edge points in {len(runs)} runs')
    return np.array(V), np.array(F), np.array(UV)

def subdivide(V, F, UV):
    o = mesh_obj('tmp', V, F, UV); bm = bmesh.new(); bm.from_mesh(o.data)
    bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=1, use_grid_fill=True); bmesh.ops.triangulate(bm, faces=bm.faces[:]); bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:]); bm.to_mesh(o.data); bm.free()
    me = o.data; P = np.array([v.co[:] for v in me.vertices]); Fs = np.array([[v for v in p.vertices] for p in me.polygons]); U = np.zeros((len(P), 2))
    lay = me.uv_layers[0]
    for p in me.polygons:
        for li in p.loop_indices: U[me.loops[li].vertex_index] = lay.data[li].uv[:]
    bpy.data.objects.remove(o, do_unlink=True); return P, Fs, U

# ------------------------------------------------------------------ simulation
def cloth_settings(cl, pin, stiff=3, self_fric=5):
    s = cl.settings; s.quality = 10; s.mass = 0.15; s.tension_stiffness = 20; s.compression_stiffness = 20; s.shear_stiffness = 10
    s.bending_stiffness = BEND; s.air_damping = 2; s.vertex_group_mass = pin; s.pin_stiffness = stiff
    cc = cl.collision_settings; cc.collision_quality = 6; cc.distance_min = 0.005; cc.use_self_collision = True; cc.self_distance_min = 0.004
    cc.self_friction = self_fric; cc.self_impulse_clamp = 0.0; cc.impulse_clamp = 0.0

def eval_mesh(o):
    dg = bpy.context.evaluated_depsgraph_get(); ev = o.evaluated_get(dg); me = ev.to_mesh(); P = np.array([v.co[:] for v in me.vertices]); ev.to_mesh_clear(); return P

def run_dress(P, F, UV, bodyo, pose, pinw):
    o = mesh_obj('gown', P, F, UV); g = o.vertex_groups.new(name='pin')
    for i, x in enumerate(pinw):
        if x > 0: g.add([i], float(x), 'REPLACE')
    sd = o.modifiers.new('follow', 'SURFACE_DEFORM'); sd.target = bodyo; sd.falloff = 4
    bpy.context.view_layer.objects.active = o; bpy.context.scene.frame_set(1); bpy.ops.object.surfacedeform_bind(modifier='follow')
    cl = o.modifiers.new('cloth', 'CLOTH'); cloth_settings(cl, 'pin'); gravity_keys(pose)
    end = T_DRESS + T_MOVE + T_HOLD; cl.point_cache.frame_start = 1; cl.point_cache.frame_end = end
    for f in range(1, end + 1):
        bpy.context.scene.frame_set(f)
        if f % 20 == 0: log(pose, 'frame', f, '/', end)
        if os.environ.get('R3_DEBUG') and f in (T_DRESS, T_DRESS + T_MOVE // 3, T_DRESS + 2 * T_MOVE // 3, T_DRESS + T_MOVE, end):
            np.savez(os.path.join(OUT, f'dbg_{pose}_f{f}.npz'), cloth=eval_mesh(o), F=F, flat=P, pin=pinw, body=eval_mesh(bodyo), BF=np.array([list(p.vertices) for p in bodyo.data.polygons]))
    Q = eval_mesh(o); bpy.data.objects.remove(o, do_unlink=True); return Q

def hold_body(bodyo):
    key = bodyo.data.shape_keys; bodyo.animation_data_clear(); key.animation_data_clear(); key.eval_time = 10 * (len(key.key_blocks) - 1)
    for o in bpy.data.objects:
        if o.name == 'bed0': o.location = Vector((0, 0, -0.8))
        if o.name in ('mattress', 'bed0') and o.animation_data: o.animation_data_clear()
    sc = bpy.context.scene
    if sc.animation_data: g = Vector(sc.gravity); sc.animation_data_clear(); sc.gravity = g
    bpy.context.view_layer.update()

def run_open(P, F, UV, Q, pinw, pose, frames_pull=60, frames_hold=30):
    """From the tied result P: pinned points follow the shape key 'open' (P -> Q) over frames_pull, then settle."""
    o = mesh_obj('gown_open', P, F, UV); g = o.vertex_groups.new(name='pin')
    for i, x in enumerate(pinw):
        if x > 0: g.add([i], float(x), 'REPLACE')
    o.shape_key_add(name='basis', from_mix=False); k = o.shape_key_add(name='open', from_mix=False); k.data.foreach_set('co', Q.astype(np.float32).ravel())
    k.value = 0; k.keyframe_insert('value', frame=1); k.value = 1; k.keyframe_insert('value', frame=frames_pull); linear(o.data.shape_keys)
    cl = o.modifiers.new('cloth', 'CLOTH'); cloth_settings(cl, 'pin'); end = frames_pull + frames_hold; cl.point_cache.frame_start = 1; cl.point_cache.frame_end = end
    for f in range(1, end + 1):
        bpy.context.scene.frame_set(f)
        if f % 20 == 0: log(pose, 'open frame', f, '/', end)
    R = eval_mesh(o); bpy.data.objects.remove(o, do_unlink=True); return R

def trunk_frame(pose):
    J = {k: C(v) for k, v in D['poses'][pose]['joints'].items()}
    hip = (J['upperleg01.L'] + J['upperleg01.R']) / 2; neck = J['neck01']; up = neck - hip; up /= np.linalg.norm(up)
    acr = J['upperleg01.L'] - J['upperleg01.R']; acr -= up * acr.dot(up); acr /= np.linalg.norm(acr); front = np.cross(acr, up)
    if front.dot(J['head'] - J['spine03']) < 0 and front.dot(J['lowerleg01.L'] - hip) < 0: front = -front
    if front.dot(np.array([0, 0, 1.0]) if pose == 'supine' else (J['lowerleg01.L'] - hip)) < 0: front = -front
    return hip, neck, up, acr, front

def push_targets(Q, idx, bodyo, gap):
    dg = bpy.context.evaluated_depsgraph_get(); bv = BVHTree.FromObject(bodyo, dg)
    for i in idx:
        loc, nrm, fi, dist = bv.find_nearest(Vector(Q[i]))
        if loc is not None and (Vector(Q[i]) - loc).dot(nrm) < gap: Q[i] = np.array(loc + nrm * gap)
    return Q

DEPTH = float(os.environ.get('R3_FINISH_DEPTH', '0.025'))
def finish(P, F, bodyo, passes=int(os.environ.get('R3_FINISH', '6'))):
    """Remove the sim's grain (folds narrower than about 3 cm: Taubin smoothing, which keeps the cloth's size) and then lift only points
    that are inside the skin by less than 25 mm to 3 mm outside it, followed by two more light passes so a lifted point keeps its
    neighbours (round 3 lifted single points from any depth: that made the spikes and tears). Points deeper than 25 mm are left and
    counted by the checks."""
    if passes <= 0: return P, 0
    NB = neighbours(F, len(P)); P = P.copy()
    def taubin(P, n):
        for _ in range(n):
            L1 = np.array([P[nb].mean(0) for nb in NB]) - P; P = P + 0.5 * L1; L2 = np.array([P[nb].mean(0) for nb in NB]) - P; P = P - 0.53 * L2
        return P
    P = taubin(P, passes); dg = bpy.context.evaluated_depsgraph_get(); bv = BVHTree.FromObject(bodyo, dg); moved = 0
    for k in range(3):
        for i, p in enumerate(P):
            loc, nrm, fi, dist = bv.find_nearest(Vector(p))
            if loc is None: continue
            h = (Vector(p) - loc).dot(nrm)
            if -DEPTH < h < 0.003: P[i] = np.array(loc + nrm * 0.003); moved += (k == 0)
        if k < 2: P = taubin(P, 1)
    return P, moved

def closest_on_tri(p, a, b, c):
    ab, ac, ap = b - a, c - a, p - a; d1, d2 = ab @ ap, ac @ ap
    if d1 <= 0 and d2 <= 0: return a
    bp = p - b; d3, d4 = ab @ bp, ac @ bp
    if d3 >= 0 and d4 <= d3: return b
    vc = d1 * d4 - d3 * d2
    if vc <= 0 and d1 >= 0 and d3 <= 0: return a + ab * (d1 / (d1 - d3))
    cp = p - c; d5, d6 = ab @ cp, ac @ cp
    if d6 >= 0 and d5 <= d6: return c
    vb = d5 * d2 - d1 * d6
    if vb <= 0 and d2 >= 0 and d6 <= 0: return a + ac * (d2 / (d2 - d6))
    va = d3 * d6 - d5 * d4
    if va <= 0 and (d4 - d3) >= 0 and (d5 - d6) >= 0: return b + (c - b) * ((d4 - d3) / ((d4 - d3) + (d5 - d6)))
    den = 1 / (va + vb + vc); return a + ab * vb * den + ac * vc * den

def skin_fix(P, F, pose, rounds=3):
    """The game's own test (tools/regional3_check.py): the nearest triangle of the whole posed skin_body (forearms and hands
    included) among those whose first corner is within 12 cm, signed by that triangle's normal. Points it finds more than 3 mm
    inside, away from the forearms and hands, are put 4 mm outside that triangle, with one light smoothing pass after each round.
    Returns the points and how many were moved in the first round."""
    from mathutils.kdtree import KDTree
    V = frames(pose, 'skin_body')[-1]; T = faces('skin_body'); A, B, Cc = V[T[:, 0]], V[T[:, 1]], V[T[:, 2]]
    N = np.cross(B - A, Cc - A); N /= (np.linalg.norm(N, axis=1, keepdims=True) + 1e-12)
    kd = KDTree(len(A))
    for i, a in enumerate(A): kd.insert(Vector(a), i)
    kd.balance(); J = {k: C(v) for k, v in D['poses'][pose]['joints'].items()}; segs = []
    for sd in 'LR':
        e, w = J['lowerarm01.' + sd], J['wrist.' + sd]; segs.append((e, w + (w - e) * 0.45))
    def near_arm(q):
        for a, b in segs:
            d = b - a; t = np.clip((q - a) @ d / (d @ d), 0, 1)
            if np.linalg.norm(q - (a + t * d)) < 0.09: return True
        return False
    NB = neighbours(F, len(P)); P = P.copy(); first = None
    for r in range(rounds):
        moved = 0
        for i, q in enumerate(P):
            best, bt, bcp = 1e9, -1, None
            for (_, t, _) in kd.find_range(Vector(q), 0.12):
                cp = closest_on_tri(q, A[t], B[t], Cc[t]); d = np.linalg.norm(cp - q)
                if d < best: best, bt, bcp = d, t, cp
            if bt >= 0 and (q - bcp) @ N[bt] < 0 and best > 0.003 and not near_arm(q): P[i] = bcp + N[bt] * 0.004; moved += 1
        if first is None: first = moved
        log(pose, 'skin_fix round', r, 'moved', moved)
        if not moved or r == rounds - 1: break
        L1 = np.array([P[nb].mean(0) for nb in NB]) - P; P = P + 0.3 * L1
    return P, first

def inside_stats(P, bodyo, pose, gap=0.005):
    """Share of gown points more than `gap` inside the skin, split by front and back of the trunk (forearms are not in the collider
    when sitting; points near them are counted apart)."""
    dg = bpy.context.evaluated_depsgraph_get(); bv = BVHTree.FromObject(bodyo, dg); hip, neck, up, acr, front = trunk_frame(pose)
    res = {'front': [0, 0], 'back': [0, 0]}
    for p in P:
        loc, nrm, fi, dist = bv.find_nearest(Vector(p)); side = 'front' if (p - hip).dot(front) > 0 else 'back'; res[side][1] += 1
        if loc is not None and (Vector(p) - loc).dot(nrm) < -gap: res[side][0] += 1
    return {k: round(100 * a / max(1, b), 2) for k, (a, b) in res.items()}

def overlap_stats(P, info, pose):
    """At heights from the hip joints to the nape: lateral distance across the spine between the two panels' edges (positive =
    they overlap), in the trunk's own frame."""
    hip, neck, up, acr, front = trunk_frame(pose); L = (neck - hip) @ up; out = []
    eL, eR = P[info[1]['edge_sub']], P[info[-1]['edge_sub']]
    for f in np.linspace(0.05, 0.95, 10):
        h = f * L; rows = []
        for E in (eL, eR):
            a = (E - hip) @ up; k = np.argmin(np.abs(a - h)); rows.append(((E[k] - hip) @ acr, abs(a[k] - h)))
        out.append({'height_m': round(float(h), 3), 'left_panel_edge_x': round(float(rows[0][0]), 3), 'right_panel_edge_x': round(float(rows[1][0]), 3),
                    'overlap_m': round(float(rows[1][0] - rows[0][0]), 3)})
    return out

# ------------------------------------------------------------------ surface-bound strips (stitches, hems) and ties
def tri_bind(Pflat, F, pts):
    """Bind points (near the flat sheet) to triangles: (face, barycentric, normal offset)."""
    me = bpy.data.meshes.new('tmp'); me.from_pydata([tuple(p) for p in Pflat], [], [tuple(int(x) for x in f) for f in F]); bv = BVHTree.FromPolygons([tuple(p) for p in Pflat], [tuple(int(x) for x in f) for f in F])
    out = []
    for p in pts:
        loc, nrm, fi, d = bv.find_nearest(Vector(p)); a, b, c = (Vector(Pflat[k]) for k in F[fi])
        from mathutils.geometry import barycentric_transform
        bc = barycentric_transform(loc, a, b, c, Vector((1, 0, 0)), Vector((0, 1, 0)), Vector((0, 0, 1)))
        out.append((fi, np.array(bc[:])))
    bpy.data.meshes.remove(me); return out

def tri_eval(P, F, binds, off=0.0012):
    pts, nrms = [], []
    for fi, bc in binds:
        a, b, c = P[F[fi]]; n = np.cross(b - a, c - a); n /= (np.linalg.norm(n) + 1e-12); p = bc[0] * a + bc[1] * b + bc[2] * c
        pts.append(p); nrms.append(n)
    pts, nrms = np.array(pts), np.array(nrms)
    return pts, nrms

def strip_mesh(paths, width):
    """Flat ribbons along polylines (points + surface normals); returns V, F."""
    V, F = [], []
    for pts, nrm in paths:
        if len(pts) < 2: continue
        base = len(V)
        for i in range(len(pts)):
            t = pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]; t /= (np.linalg.norm(t) + 1e-12); s = np.cross(nrm[i], t); s /= (np.linalg.norm(s) + 1e-12)
            V += [pts[i] + s * width / 2, pts[i] - s * width / 2]
        for i in range(len(pts) - 1):
            a = base + 2 * i; F += [(a, a + 2, a + 1), (a + 1, a + 2, a + 3)]
    return np.array(V), np.array(F)

def tube_mesh(path, r_w, r_t, seg=6):
    """A flat tape (elliptical section r_w x r_t) along a polyline."""
    V, F = [], []; n = len(path); up = np.array([0, 0, 1.0])
    for i in range(n):
        t = path[min(i + 1, n - 1)] - path[max(i - 1, 0)]; t /= (np.linalg.norm(t) + 1e-12); a = np.cross(t, up)
        if np.linalg.norm(a) < 1e-3: a = np.cross(t, np.array([1.0, 0, 0]))
        a /= np.linalg.norm(a); b = np.cross(t, a)
        for k in range(seg):
            th = 2 * math.pi * k / seg; V.append(path[i] + a * math.cos(th) * r_w + b * math.sin(th) * r_t)
    for i in range(n - 1):
        for k in range(seg):
            a0, a1 = i * seg + k, i * seg + (k + 1) % seg; F += [(a0, a1 + seg, a1), (a0, a0 + seg, a1 + seg)]
    return np.array(V), np.array(F)

def seam_paths(Pflat):
    """Seam lines on the lying sheet: shoulder seams through p25's snap line, side seams at the lateral extreme of each slice."""
    paths = []
    yS = (J0['upperarm01.L'][1] + J0['neck01'][1]) / 2 if False else None
    # shoulder seam: the snaps of p25 lie on it (gl z ~ -0.61 => Blender y ~ 0.61), from the neckline out to the sleeve end
    sy = 0.608; top_side = Pflat[:, 2] > J0['neck01'][2] + 0.08                      # front/top half (face up in Blender lying)
    for s in (1, -1):
        band = np.where((np.abs(Pflat[:, 1] - sy) < 0.03) & (np.sign(Pflat[:, 0]) == s))[0]
        if not len(band): continue
        xs = np.linspace(0.06, np.abs(Pflat[band, 0]).max() - 0.01, 18); pts = []
        for x in xs:
            # the highest (most anterior-superior) sheet point near this x on the seam line
            cand = band[np.abs(np.abs(Pflat[band, 0]) - x) < 0.012]
            if len(cand): pts.append(Pflat[cand[np.argmax(Pflat[cand, 2])]])
        paths.append(np.array(pts))
    # side seams: lateral extreme per slice from below the armpit to the hem
    ylo, yhi = Pflat[:, 1].min() + 0.02, J0['upperarm01.L'][1] - 0.12
    for s in (1, -1):
        pts = []
        for y in np.linspace(yhi, ylo, 40):
            band = np.where((np.abs(Pflat[:, 1] - y) < 0.012) & (np.sign(Pflat[:, 0]) == s))[0]
            if len(band): pts.append(Pflat[band[np.argmax(np.abs(Pflat[band, 0]))]])
        paths.append(np.array(pts))
    return [p for p in paths if len(p) > 3]

def hem_paths(Pflat, F):
    """Lines 15 mm in from every edge of the sheet (the hem stitch)."""
    loops = boundary_loops(F, len(Pflat)); out = []
    from collections import defaultdict
    nb = defaultdict(set)
    for f in F:
        for a, b in ((f[0], f[1]), (f[1], f[2]), (f[2], f[0])): nb[a].add(b); nb[b].add(a)
    for loop in loops:
        if len(loop) < 8: continue
        pts = Pflat[loop]; inner = []
        for k, i in enumerate(loop):
            t = pts[(k + 1) % len(loop)] - pts[k - 1]; t /= (np.linalg.norm(t) + 1e-12); cen = Pflat[list(nb[i])].mean(0) - Pflat[i]
            cen -= t * cen.dot(t); cen /= (np.linalg.norm(cen) + 1e-12); inner.append(Pflat[i] + cen * 0.015)
        inner = np.array(inner); out.append(np.vstack([inner, inner[:1]]))
    return out

def sample(path, step=0.008):
    seg = np.linalg.norm(np.diff(path, axis=0), axis=1); s = np.r_[0, np.cumsum(seg)]; n = max(2, int(s[-1] / step))
    t = np.linspace(0, s[-1], n); return np.stack([np.interp(t, s, path[:, k]) for k in range(3)], 1)

def tie_paths(P, corners, bodyo, pose, state):
    """Two 13 mm tapes, 0.32 m each. Tied: a reef bow at the nape (two loops and two tails). Open: each hangs from its corner."""
    g = C(D['poses'][pose]['gravity']); g /= np.linalg.norm(g); dg = bpy.context.evaluated_depsgraph_get(); bv = BVHTree.FromObject(bodyo, dg)
    def keep_out(p, gap=0.008):
        loc, nrm, fi, d = bv.find_nearest(Vector(p))
        if loc is not None and (Vector(p) - loc).dot(nrm) < gap: return np.array(loc + nrm * gap)
        return p
    a, b = P[corners[0]], P[corners[1]]; out = []
    loc, nrm, _, _ = bv.find_nearest(Vector((a + b) / 2)); n = np.array(nrm[:])                 # outward from the nape
    if state == 'tied':
        k = (a + b) / 2 + n * 0.012; across = (a - b) / (np.linalg.norm(a - b) + 1e-9); down = g - n * g.dot(n); down /= (np.linalg.norm(down) + 1e-9)
        for s, root in ((1, a), (-1, b)):
            out.append(sample(np.array([root, (root + k) / 2 + n * 0.006, k])))                    # tape from the corner to the knot
            th = np.linspace(0, 2 * math.pi, 24); loop = np.array([k + across * s * (0.035 * (1 - math.cos(t)) / 2) + down * (0.012 * math.sin(t)) + n * (0.004 * math.sin(t / 2)) for t in th])
            out.append(loop)                                                                         # one bow loop
            tail = [k]; p = k.copy()
            for i in range(14): p = keep_out(p + down * 0.008 + across * s * 0.002); tail.append(p)
            out.append(np.array(tail))                                                               # one tail, about 0.11 m
    else:
        for root in (a, b):
            path = [root]; p = root.copy()
            for i in range(40): p = keep_out(p + g * 0.008); path.append(p)
            out.append(np.array(path))
    return out

# ------------------------------------------------------------------ export
def export(name, gownP, gownF, gownUV, stitchV, stitchF, tieV, tieF, pose, state, meta):
    reset()
    o = mesh_obj('gown', gownP, gownF, gownUV); bpy.context.view_layer.objects.active = o
    for p in o.data.polygons: p.use_smooth = True
    objs = [o]
    for nm, V, F, col in (('stitch', stitchV, stitchF, (0.36, 0.45, 0.55, 1)), ('ties', tieV, tieF, (0.62, 0.74, 0.82, 1))):
        if len(V):
            x = mesh_obj(nm, V, F); m = bpy.data.materials.new(nm); m.diffuse_color = col; m.use_nodes = True; bsdf = m.node_tree.nodes.get('Principled BSDF')
            if bsdf: bsdf.inputs['Base Color'].default_value = col; bsdf.inputs['Roughness'].default_value = 0.85
            x.data.materials.append(m); [setattr(p, 'use_smooth', True) for p in x.data.polygons]; objs.append(x)
    bpy.ops.object.select_all(action='DESELECT'); [x.select_set(True) for x in objs]
    path = os.path.join(OUT, f'gown_{pose}_{state}.glb')
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', use_selection=True, export_yup=True, export_materials='EXPORT', export_normals=True, export_texcoords=True, export_apply=True)
    json.dump(meta, open(path.replace('.glb', '.json'), 'w'), indent=1); log('wrote', path, os.path.getsize(path), 'bytes')


# ------------------------------------------------------------------ main
def pin_band(P):
    top = SV[:, 1].max(); w = np.clip(1 - ((top - P[:, 1]) - 0.035) / 0.06, 0, 1)
    return w * np.clip(1 - (np.abs(P[:, 0]) - 0.17) / 0.04, 0, 1)

def nearest_idx(P, pts):
    return np.array([int(np.argmin(np.linalg.norm(P - q, axis=1))) for q in pts])

def open_targets(P, Pflat, info, bodyo, pose, steps=4, x_open=float(os.environ.get('R3_XOPEN', '0.15')), keep=1.45):
    """Shape-key targets that fold each back panel aside, as a nurse does once the ties are undone: about the trunk's axis, the panel's
    cloth between its edge and the flank (keep, radians from the spine) is drawn together so the edge lies x_open from the spine; the
    fold is full from the hip joints to 0.33 m above them (the lumbar region and lower thorax) and fades to nothing at 0.50 m (the
    shoulder blades stay covered and the gown stays on the shoulders). Done in `steps` stages so pinned points go round the back."""
    hip, neck, up, acr, front = trunk_frame(pose); rel = P - hip; along = rel @ up; x = rel @ acr; z = rel @ front
    r = np.hypot(x, z); phi = np.arctan2(x, -z); m = D['poses'][pose]['mattress']; mp, mn = C(m['point']), C(m['normal']); mn = mn / np.linalg.norm(mn)
    w = np.zeros(len(P)); newphi = phi.copy()
    fade = np.clip((0.50 - along) / 0.17, 0, 1) * np.clip((along + 0.06) / 0.09, 0, 1)
    for s in (1, -1):
        e = info[s]['edge_sub']; he = along[e]; order = np.argsort(he); he = he[order]; pe = (s * phi[e])[order]
        mine = LABS == s                                                   # this panel's cloth (its own extension across the spine included)
        pe_i = np.interp(along, he, pe); pt = np.arcsin(np.clip(x_open / np.maximum(r, 0.05), 0, 0.95))
        sp = s * phi; band = mine & (fade > 0) & (sp < keep) & (sp >= pe_i - 0.05)
        t = np.clip((sp - pe_i) / np.maximum(keep - pe_i, 1e-3), 0, 1); target = pt + t * (keep - pt)
        newphi[band] = s * (sp[band] + (target[band] - sp[band]) * fade[band])
        w[band] = np.where(fade[band] * (1 - t[band]) > 0.25, 1.0, 0.0)       # held points move exactly with the fold (a partial pin is a soft spring and did not follow)
    keys = []; idx = np.where(w > 0)[0]
    for k in range(1, steps + 1):
        f = k / steps; ph = phi + (newphi - phi) * f; Q = P.copy()
        Q[idx] = hip + up[None] * along[idx, None] + acr[None] * (r[idx] * np.sin(ph[idx]))[:, None] - front[None] * (r[idx] * np.cos(ph[idx]))[:, None]
        Q = push_targets(Q, idx, bodyo, 0.010)
        below = (Q[idx] - mp) @ mn < 0.01; Q[idx[below]] += mn * (0.01 - ((Q[idx[below]] - mp) @ mn))[:, None]
        keys.append(Q)
    return keys, w

def pinT_static(w):
    return w

def run_open_steps(P, F, UV, keys, pinw, pose, frames_pull=60, frames_hold=30, self_coll=True):
    o = mesh_obj('gown_open', P, F, UV); g = o.vertex_groups.new(name='pin')
    for i, x in enumerate(pinw):
        if x > 0: g.add([i], float(x), 'REPLACE')
    if keys: o.shape_key_add(name='k0', from_mix=False)
    for j, Q in enumerate(keys): sk = o.shape_key_add(name=f'k{j + 1}', from_mix=False); sk.data.foreach_set('co', Q.astype(np.float32).ravel())
    kk = o.data.shape_keys
    if kk: kk.use_relative = False; kk.eval_time = 0; kk.keyframe_insert('eval_time', frame=1); kk.eval_time = 10 * len(keys); kk.keyframe_insert('eval_time', frame=frames_pull); linear(kk)
    cl = o.modifiers.new('cloth', 'CLOTH'); cloth_settings(cl, 'pin', stiff=40 if keys else 3, self_fric=0.5 if keys else 5); end = frames_pull + frames_hold
    if not self_coll: cl.collision_settings.use_self_collision = False
    if keys:      # cloth gathers (buckles) as it is drawn aside: little resistance to compression, the held band pulled firmly
        cl.settings.compression_stiffness = float(os.environ.get('R3_OPEN_COMP', '1')); cl.settings.pin_stiffness = float(os.environ.get('R3_OPEN_PIN', '200')); cl.point_cache.frame_start = 1; cl.point_cache.frame_end = end
    for f in range(1, end + 1):
        bpy.context.scene.frame_set(f)
        if f % 30 == 0: log(pose, 'open frame', f, '/', end)
    R = eval_mesh(o)
    if keys and os.environ.get('R3_DEBUG'):
        cl.show_viewport = False; S = eval_mesh(o); cl.show_viewport = True; m = pinw > 0.99
        log('DEBUG shape-key goal vs last key', float(np.abs(S - keys[-1])[m].max()), 'cloth vs goal median/p90', float(np.median(np.linalg.norm(R - S, axis=1)[m])), float(np.percentile(np.linalg.norm(R - S, axis=1)[m], 90)), 'eval_time', o.data.shape_keys.eval_time, 'frame', bpy.context.scene.frame_current)
    bpy.data.objects.remove(o, do_unlink=True); return R

results, tied_cache = {}, {}
for job in WANT:
    pose, state = job.split(':'); reset(); bpy.context.scene.frame_set(1)
    bodyo, BV = body(pose); mat = mattress(pose)
    BF = np.array([[v for v in p.vertices] for p in bodyo.data.polygons])
    Vx, Fx, Ux, info = extend_back(SV, SF, SUV, BV[0], BF)
    Vx, Fx, Ux = extend_hem(Vx, Fx, Ux)
    Pflat, Fs, Us = subdivide(Vx, Fx, Ux)
    from mathutils.kdtree import KDTree
    kd = KDTree(len(Vx))
    for i, v in enumerate(Vx): kd.insert(Vector(v), i)
    kd.balance()
    # panel labels on the subdivided sheet by connectivity (the two panels overlap 16 mm apart, so a nearest-point label could cross)
    LABS = np.zeros(len(Pflat), int); n0 = len(Vx)
    assert np.allclose(Pflat[:n0], Vx, atol=1e-5), 'subdivision reordered the points'
    LABS[:n0] = LAB; NBs = neighbours(Fs, len(Pflat))
    for _ in range(4):
        for i in np.where(LABS == 0)[0]:
            v = LABS[NBs[i]]; v = v[v != 0]
            if len(v): LABS[i] = 1 if (v > 0).sum() >= (v < 0).sum() else -1
    for s in (1, -1):
        info[s]['edge_sub'] = nearest_idx(Pflat, Vx[info[s]['edge']]); info[s]['old_edge_sub'] = nearest_idx(Pflat, Vx[info[s]['old_edge']])
        newpts = Vx[info[s]['new']]; info[s]['new_sub'] = np.where(np.min(np.linalg.norm(Pflat[:, None, :] - newpts[None, :, :], axis=2), axis=1) < 0.02)[0]
        info[s]['new_sub'] = info[s]['new_sub'][np.sign(Pflat[info[s]['new_sub'], 0]) != s] if False else info[s]['new_sub']
        info[s]['top_sub'] = int(info[s]['edge_sub'][0])
    log(job, f'sheet {len(Pflat)} points, {len(Fs)} triangles; back gap in the source sheet: left {info[1]["gap_m"]}, right {info[-1]["gap_m"]} m from the spine')
    pin0 = pin_band(Pflat)
    cache = os.environ.get('R3_TIEDCACHE'); cf = os.path.join(cache, f'tied_{pose}.npy') if cache else None
    if pose not in tied_cache and cf and os.path.exists(cf) and (state == 'open' or os.environ.get('R3_REUSE') == '1'): tied_cache[pose] = np.load(cf); log(job, 'tied result read from', cf)
    if pose in tied_cache: P = tied_cache[pose]
    else:
        pinT = pin0.copy(); topY = max(Pflat[info[s]['top_sub'], 1] for s in (1, -1))
        for s in (1, -1):                                    # the ties: the top 4 cm of both back panels held at the nape
            nn = info[s]['new_sub']; pinT[nn[Pflat[nn, 1] > topY - 0.04]] = 1.0
        # the skirt rides on the thighs while they come up (the hem band on the front of the thighs follows the skin), then everything
        # but the neck band and the ties is let go and the cloth settles on the still body (without this the front skirt slid off
        # the rising thighs and was swept under them by the seat: 27 Nov quick runs)
        pinM = pinT.copy()
        if pose != 'supine':
            dg = bpy.context.evaluated_depsgraph_get(); bv0 = BVHTree.FromPolygons([tuple(x) for x in BV[0]], [tuple(int(y) for y in f) for f in BF])
            hipy = J0['upperleg01.L'][1]
            for i, q in enumerate(Pflat):
                if q[1] > hipy - 0.10 or q[2] < 0.12: continue
                loc, nrm, fi, dist = bv0.find_nearest(Vector(q))
                if loc is not None and dist < 0.07 and nrm.z > 0.3: pinM[i] = max(pinM[i], 0.8 * min(1, (hipy - 0.10 - q[1]) / 0.08))
            log(job, 'skirt points held to the thighs while moving:', int((pinM > pinT).sum()))
        P = run_dress(Pflat, Fs, Us, bodyo, pose, pinM)
        if pose != 'supine':
            hold_body(bodyo); P = run_open_steps(P, Fs, Us, [], pinT_static(pinT), pose, frames_pull=1, frames_hold=T_HOLD)
        tied_cache[pose] = P
        if cf: os.makedirs(cache, exist_ok=True); np.save(cf, P)
        log(job, 'tied: inside skin % (front/back)', inside_stats(P, bodyo, pose))
    if state == 'open':
        hold_body(bodyo)
        keys, wband = open_targets(P, Pflat, info, bodyo, pose)
        pinO = pin0.copy(); topY = max(Pflat[info[q]['top_sub'], 1] for q in (1, -1))
        for q in (1, -1): nn = info[q]['new_sub']; pinO[nn[Pflat[nn, 1] > topY - 0.06]] = 0.0     # the ties are let go
        pinO = np.maximum(pinO, wband)                       # the neck band over the shoulders stays held
        # while the panels are drawn aside the cloth slides freely on the skin and the mattress (the outer panel stayed caught on the
        # cloth under the seat with the tied friction: 27 Nov)
        for ob in bpy.data.objects:
            if ob.collision and ob.name in ('body', 'mattress'): ob.collision.cloth_friction = 0.3
        pinS = pinO
        P = run_open_steps(P, Fs, Us, keys, pinO, pose, self_coll=os.environ.get('R3_OPEN_SELF', '1') == '1')
        if os.environ.get('R3_DEBUG'):
            np.savez(os.path.join(OUT, f'dbg_{pose}_f999.npz'), cloth=P, F=Fs, flat=Pflat, pin=pinS, lab=LABS, tgt=keys[-1], body=eval_mesh(bodyo), BF=np.array([list(p.vertices) for p in bodyo.data.polygons]))
    hold_body(bodyo)
    raw_inside = inside_stats(P, bodyo, pose)
    P, nfix = finish(P, Fs, bodyo)
    P, nskin = skin_fix(P, Fs, pose)
    stats = {'raw_sim_inside_skin_pct_over_5mm': raw_inside, 'finish_points_moved': nfix, 'skin_fix_points_moved': nskin,'inside_skin_pct_over_5mm': inside_stats(P, bodyo, pose), 'overlap': overlap_stats(P, info, pose),
             'source_back_gap_m': {'left': info[1]['gap_m'], 'right': info[-1]['gap_m']}, 'back_overlap_pattern_m': BACK_OVERLAP}
    log(job, json.dumps(stats))
    if os.environ.get('R3_DEBUG'): np.save(os.path.join(OUT, f'dbg_{pose}_{state}.npy'), P)
    seams = [sample(p) for p in seam_paths(Pflat)]; hems = [sample(p, 0.01) for p in hem_paths(Pflat, Fs)]
    paths = []
    for path in seams:
        b = tri_bind(Pflat, Fs, path); pts, nr = tri_eval(P, Fs, b)
        for off in (-0.003, 0.003):
            t = np.gradient(pts, axis=0); t /= (np.linalg.norm(t, axis=1, keepdims=True) + 1e-12); sv = np.cross(nr, t); sv /= (np.linalg.norm(sv, axis=1, keepdims=True) + 1e-12)
            paths.append((pts + sv * off + nr * 0.0012, nr))
    for path in hems:
        b = tri_bind(Pflat, Fs, path); pts, nr = tri_eval(P, Fs, b); paths.append((pts + nr * 0.0012, nr))
    SVx, SFx = strip_mesh(paths, 0.0011)
    tV, tF = [], []
    for tp in tie_paths(P, [info[1]['top_sub'], info[-1]['top_sub']], bodyo, pose, state):
        if len(tp) < 2: continue
        v, f = tube_mesh(tp, 0.0065, 0.0012); tF.append(f + sum(len(x) for x in tV)); tV.append(v)
    tV = np.vstack(tV) if tV else np.zeros((0, 3)); tF = np.vstack(tF) if tF else np.zeros((0, 3), int)
    meta = {'pose': pose, 'state': state, 'joints': D['poses'][pose]['joints'], 'vertices': len(P), 'stats': stats,
            'note': 'made by tools/people/hero/r3/gown.py (round 3b) from the pose export; joints in the figure glTF frame'}
    export(pose, P, Fs, Us, SVx, SFx, tV, tF, pose, state, meta)
log('done')
