"""labor/gown.py: the labor patient's hospital gown, cut for HER body (belly included) and settled by cloth simulation on each pose
the labor room uses, one file per pose and state.
     BLENDER_USER_RESOURCES=<people>/blender-user blender -b --factory-startup --python tools/people/labor/gown.py -- POSES.json OUT_DIR [pose:state ...]
   Input: POSES.json from labor/export_poses.py (her skin exactly as world/js/neuraxial_pose.js poses it, at 9 steps from the lying
   rest pose to each pose). Output: OUT_DIR/gown_<pose>_<state>.glb and .json (the joints of the pose the cloth was made for: the
   game uses a file only when the body's joints are within 1 cm of them).

How it is made (all of it engineering choices, none measured from a real gown):
  1. Pattern from the body lying at rest: 82 slices from 3 cm above the knees to the base of the neck; each slice of the trunk and
     thighs (arms left out, shoulder caps kept) is wrapped by its convex outline plus 14 to 22 mm of ease (widening by 5 cm more to the hem), so the cloth goes round the belly at the
     belly's own girth and bridges between the thighs like a skirt. Split down the back, 5 cm to her right of the spine, from the nape to the small of the back, and joined below it. A scooped
     neckline, a round armhole below each shoulder cap, and a short wide sleeve: a tube round the upper arm that follows the arm,
     its top edge lying on the shoulder over the armhole.
  2. 'tied': the back edges meet (a narrow gap, no overlap) and the spine is covered. 'open' (for the block): the cloth of the back is cut away in a long
     oval from the nape to 6 cm above the hip joints, about 12 cm either side of the spine at its widest (the lumbar spaces the
     room marks must be on bare skin sitting and on the side). THIS IS A CUT SHAPE, NOT A GOWN
     FOLDED ASIDE: a real untied gown hangs open in folds. It shows the back that a block needs and keeps the seat covered.
  3. Simulation (Blender cloth, cotton-like): the cloth settles on the lying body, then the body moves into the pose over 60 frames
     while gravity turns to the pose's own and the bed surface comes up under her, then 40 frames of settling. Held to the skin
     (not simulated): the neckline, the shoulder tops, and any cloth she lies or sits on.
  4. Whatever is still inside the skin is pushed out to 3 mm; two neck ties are drawn at the nape (tied: crossed; open: hanging).
The forearms and hands are left out of the collider: they rest on the cloth (on the thighs sitting, beside the hips lying)."""
import bpy, bmesh, sys, os, json, math
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, os.path.dirname(HERE))
import pp_common as PC
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from scipy.spatial import ConvexHull, cKDTree

argv = sys.argv[sys.argv.index('--') + 1:]
POSES, OUT = argv[0], argv[1]; os.makedirs(OUT, exist_ok=True)
WANT = argv[2:] or ['supine:tied', 'sitting:tied', 'sitting:open', 'lateral:tied', 'lateral:open']
D = json.load(open(POSES)); log = lambda *a: print('[labor gown]', *a, flush=True)
QUICK = os.environ.get('GOWN_QUICK') == '1'
T_DRESS, T_MOVE, T_HOLD = (8, 30, 15) if QUICK else (20, 60, 40)
NS, NA = 82, 108
FLARE = 0.05                                                 # m of extra ease at the hem (about 0.3 m more cloth round the skirt than round the hips)
def C(a): a = np.asarray(a, float); return np.stack([a[..., 0], -a[..., 2], a[..., 1]], -1)      # glTF (Y up) -> Blender: X her left, Y toward the head, Z toward her front
F = np.array(D['mesh']['index']).reshape(-1, 3); Wt = {k: np.array(v) for k, v in D['mesh']['weights'].items()}
frames = lambda pose: [C(np.array(f).reshape(-1, 3)) for f in D['poses'][pose]['frames']]
V0 = frames('supine')[0]; J0 = {k: C(v) for k, v in D['rest'].items()}

def mesh_obj(name, V, Fc, uv=None):
    me = bpy.data.meshes.new(name); me.from_pydata([tuple(map(float, v)) for v in V], [], [tuple(int(x) for x in f) for f in Fc]); me.update()
    if uv is not None:
        lay = me.uv_layers.new(name='UVMap')
        for poly in me.polygons:
            for li in poly.loop_indices: lay.data[li].uv = tuple(uv[me.loops[li].vertex_index])
    o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o); return o
def reset():
    for o in list(bpy.data.objects): bpy.data.objects.remove(o, do_unlink=True)
    sc = bpy.context.scene; sc.animation_data_clear(); sc.gravity = (0, 0, -9.81); sc.frame_set(1)
def linear(idblock):
    ad = idblock.animation_data
    if not ad or not ad.action: return
    act = ad.action; curves = list(act.fcurves) if hasattr(act, 'fcurves') else [fc for layer in act.layers for strip in layer.strips for bag in strip.channelbags for fc in bag.fcurves]
    for fc in curves:
        for kp in fc.keyframe_points: kp.interpolation = 'LINEAR'
def eval_mesh(o):
    dg = bpy.context.evaluated_depsgraph_get(); ev = o.evaluated_get(dg); me = ev.to_mesh(); P = np.array([v.co[:] for v in me.vertices]); ev.to_mesh_clear(); return P
def bvh(V, Fc): return BVHTree.FromPolygons([tuple(map(float, x)) for x in V], [tuple(int(y) for y in f) for f in Fc])

# ------------------------------------------------------------------ 1. the pattern, on the lying rest body
knee_y = 0.5 * (J0['lowerleg01.L'][1] + J0['lowerleg01.R'][1]); hip_y = J0['upperleg01.L'][1]; neck = J0['neck01']; SH = {s: J0['upperarm01.' + s] for s in 'LR'}; EL = {s: J0['lowerarm01.' + s] for s in 'LR'}
hem_y, top_y = knee_y + 0.03, neck[1] - 0.02
sac_y = hip_y + 0.06                                         # the small of the back: the open back ends here, and below it the back edges are joined
# what the slices wrap: the trunk and thighs, and the cap of each shoulder (the gown's shoulder covers it; the arm leaves lower down)
core = (Wt['arm'] < 0.3) & (Wt['head'] + Wt['neck'] < 0.5)
for s_ in 'LR': core |= (np.linalg.norm(V0 - SH[s_], axis=1) < 0.085) & (V0[:, 1] > SH[s_][1] - 0.05) & (Wt['fore'] < 0.1)
ys = np.linspace(hem_y, top_y, NS); SPLIT = 0.36                                                 # radians round the trunk from the spine toward her right: where the back edges meet (about 5 cm off the midline, so tied the spine is covered)
ang = np.linspace(-np.pi / 2 - SPLIT, 3 * np.pi / 2 - SPLIT, NA, endpoint=False); dirs = np.stack([np.cos(ang), np.sin(ang)], 1)
rings, cz_of = [], []
for y in ys:
    pts = V0[core & (np.abs(V0[:, 1] - y) < 0.013)][:, [0, 2]]
    if len(pts) < 12: rings.append(None); cz_of.append(None); continue
    poly = pts[ConvexHull(pts).vertices]; c = np.array([0.0, 0.5 * (poly[:, 1].max() + poly[:, 1].min())])
    p0 = poly - c; p1 = np.roll(poly, -1, 0) - c; e = p1 - p0; r = np.full(NA, np.inf)
    for i in range(len(poly)):                              # the ray from c along each direction against each edge of the outline
        den = dirs[:, 0] * (-e[i, 1]) + dirs[:, 1] * e[i, 0]; ok = np.abs(den) > 1e-12
        t = np.where(ok, (p0[i, 0] * (-e[i, 1]) + p0[i, 1] * e[i, 0]) / np.where(ok, den, 1), np.inf); u = np.where(ok, (dirs[:, 0] * p0[i, 1] - dirs[:, 1] * p0[i, 0]) / np.where(ok, den, 1), -1)
        hit = ok & (t > 0) & (u >= -1e-9) & (u <= 1 + 1e-9); r = np.where(hit & (t < r), t, r)
    r = np.where(np.isfinite(r), r, 0.1); ease = 0.014 + 0.008 * np.clip(dirs[:, 1], 0, 1) + FLARE * np.clip((hip_y + 0.06 - y) / (hip_y + 0.06 - hem_y), 0, 1)      # more cloth where it hangs in front, and a skirt that widens to the hem (sitting, a straight tube rode up off the thighs)
    out = c + dirs * (r + ease)[:, None]; rings.append(np.c_[out[:, 0], np.full(NA, y), out[:, 1]]); cz_of.append(c[1])
for i in range(NS):
    if rings[i] is None: j = next(k for k in list(range(i, NS)) + list(range(i, -1, -1)) if rings[k] is not None); rings[i] = rings[j].copy(); rings[i][:, 1] = ys[i]; cz_of[i] = cz_of[j]
R = np.array(rings)
for _ in range(2): R[1:-1, :, [0, 2]] = 0.5 * R[1:-1, :, [0, 2]] + 0.25 * (R[:-2, :, [0, 2]] + R[2:, :, [0, 2]])      # slices differ a little: even them along the body
GV = R.reshape(-1, 3); row = np.repeat(np.arange(NS), NA); col = np.tile(np.arange(NA), NS); CZ = np.array(cz_of)[row]
quads = [(i * NA + j, i * NA + j + 1, (i + 1) * NA + j + 1, (i + 1) * NA + j) for i in range(NS - 1) for j in range(NA - 1)]      # no faces between the last column and the first: the split down the back
quads += [(i * NA + NA - 1, i * NA, (i + 1) * NA, (i + 1) * NA + NA - 1) for i in range(NS - 1) if ys[i + 1] <= sac_y]      # below the small of the back the two back edges are joined (the waist tie, and she sits or lies on it)
quads = np.array(quads); girth = np.linalg.norm(R - np.roll(R, 1, 1), axis=2).sum(1)
UV = np.stack([(col / NA) * girth.max() / 0.29, GV[:, 1] / 0.28], 1)
front = GV[:, 2] > CZ
# neckline: scooped in front; armholes: round, where each arm leaves the trunk
ax_ = np.abs(GV[:, 0]); cut = front & (ax_ < 0.105) & (GV[:, 1] > top_y - 0.075 + 0.075 * (ax_ / 0.105) ** 2); cut |= (~front) & (ax_ < 0.08) & (GV[:, 1] > top_y - 0.018 * (1 - (ax_ / 0.08) ** 2))
ARMHOLE = 0.062
def seg_dist(P, a, b):
    d = b - a; t = np.clip(((P - a) @ d) / (d @ d), 0, 1); return np.linalg.norm(P - (a + t[:, None] * d), axis=1)
for s in 'LR':
    ax = (EL[s] - SH[s]) / np.linalg.norm(EL[s] - SH[s]); cut |= seg_dist(GV, SH[s] + ax * 0.05, SH[s] + ax * 0.14) < ARMHOLE
def open_cut(margin=0.0):
    t = np.clip((GV[:, 1] - sac_y) / (top_y - sac_y), 0, 1); w = 0.02 + (0.075 - 0.02) * t + 0.07 * np.sin(np.pi * t) ** 0.8
    return (~front) & (GV[:, 1] > sac_y - margin) & (np.abs(GV[:, 0]) < w + margin)

def pattern(state):
    bad = cut | (open_cut() if state == 'open' else np.zeros(len(GV), bool)); Q = quads[~bad[quads].any(1)]
    used = np.unique(Q); remap = -np.ones(len(GV), int); remap[used] = np.arange(len(used)); P = GV[used].copy(); Q = remap[Q]
    # the cut edges step like stairs on the grid: each edge point is drawn toward its two neighbours along the edge
    e = np.concatenate([Q[:, [k, (k + 1) % 4]] for k in range(4)]); key = np.sort(e, 1); _, inv, cnt = np.unique(key, axis=0, return_inverse=True, return_counts=True); be = e[cnt[inv.ravel()] == 1]
    nb = {}; [nb.setdefault(int(a), []).append(int(b)) or nb.setdefault(int(b), []).append(int(a)) for a, b in be]
    fixed = (P[:, 1] < hem_y + 1e-4) | (P[:, 1] > top_y - 1e-4) | (col[used] == 0) | (col[used] == NA - 1)       # the hem, the top and the straight back edges stay
    mov = [i for i, n in nb.items() if len(n) == 2 and not fixed[i]]
    for _ in range(40):
        newp = {i: 0.5 * P[i] + 0.25 * (P[nb[i][0]] + P[nb[i][1]]) for i in mov}
        for i, q in newp.items(): P[i] = q
    return P, Q, UV[used], used, col[used], open_cut(0.035)[used]

# ------------------------------------------------------------------ 2. the body: collider and what the cloth is held to
def scene_for(pose):
    reset(); Vs = frames(pose); Jp = {k: C(v) for k, v in D['poses'][pose]['joints'].items()}; fin = Vs[-1]
    fore = Wt['fore'] > 0.4; Fc = F[~np.all(fore[F], axis=1)]                      # collider: no forearms or hands
    Ft = F[np.all((Wt['arm'] < 0.5)[F], axis=1)]; Fa = F[np.all((Wt['arm'] > 0.4)[F] & (Wt['fore'] < 0.5)[F], axis=1)]      # held to: the trunk and legs; the sleeves: the upper arms
    objs = {}
    for name, faces in (('body', Fc), ('trunk', Ft), ('arms', Fa)):
        o = mesh_obj(name, Vs[0], faces); o.shape_key_add(name='k0', from_mix=False)
        for k in range(1, len(Vs)): o.shape_key_add(name=f'k{k}', from_mix=False).data.foreach_set('co', Vs[k].astype(np.float32).ravel())
        key = o.data.shape_keys; key.use_relative = False; n = len(Vs) - 1
        key.eval_time = 0; key.keyframe_insert('eval_time', frame=1); key.keyframe_insert('eval_time', frame=T_DRESS); key.eval_time = 10 * n; key.keyframe_insert('eval_time', frame=T_DRESS + T_MOVE); linear(key); objs[name] = o
    b = objs['body']; b.modifiers.new('collision', 'COLLISION'); c = b.collision; c.thickness_outer = 0.004; c.thickness_inner = 0.02; c.cloth_friction = 10; c.damping = 0.5
    # the surfaces she lies or sits on, as planes (point, normal toward her)
    m = D['poses'][pose]['mattress']; p, nrm = C(m['point']), C(m['normal']); nrm = nrm / np.linalg.norm(nrm); planes = [(p, nrm)]
    if pose == 'supine': planes.append((np.array([0, 0, -0.010]), np.array([0, 0, 1.0])))         # the raised back section of the bed: the plane her back lies on
    for i, (pp, nn) in enumerate(planes):
        u = np.cross(nn, [1.0, 0, 0] if abs(nn[0]) < 0.9 else [0, 0, 1.0]); u /= np.linalg.norm(u); w = np.cross(nn, u)
        if pose == 'sitting': edge = Jp['upperleg01.L'][2] + 0.31; Vp = [np.array([x, pp[1], z]) for x, z in ((-1, -0.8), (1, -0.8), (1, edge), (-1, edge))]      # the seat only as far as the bed's edge: the lower legs hang over it
        else: Vp = [pp + u * a + w * b_ for a, b_ in ((-1.5, -1.5), (1.5, -1.5), (1.5, 1.5), (-1.5, 1.5))]
        o = mesh_obj(f'bed{i}', Vp, [(0, 1, 2), (0, 2, 3)]); home = o.location.copy()
        if not (pose == 'supine' and i == 1):                # brought up from 1 m away while she moves (lying at rest, her legs pass through where it ends up)
            o.location = home - Vector(nn) * 1.0; o.keyframe_insert('location', frame=1); o.keyframe_insert('location', frame=T_DRESS + T_MOVE // 3); o.location = home; o.keyframe_insert('location', frame=T_DRESS + T_MOVE); linear(o)
        o.modifiers.new('collision', 'COLLISION'); o.collision.thickness_outer = 0.003; o.collision.cloth_friction = 8
    sc = bpy.context.scene; g = Vector(C(D['poses'][pose]['gravity']) * 9.81)
    sc.gravity = Vector((0, 0, -2.0)); sc.keyframe_insert('gravity', frame=1); sc.keyframe_insert('gravity', frame=T_DRESS); sc.gravity = g; sc.keyframe_insert('gravity', frame=T_DRESS + T_MOVE); linear(sc)
    return objs, Vs, Jp, planes, Fc

def follow(o, target):
    sd = o.modifiers.new('follow', 'SURFACE_DEFORM'); sd.target = target; sd.falloff = 4; bpy.context.view_layer.objects.active = o; bpy.context.scene.frame_set(1); bpy.ops.object.surfacedeform_bind(modifier='follow'); return sd

def simulate(pose, state):
    objs, Vs, Jp, planes, Fc = scene_for(pose); P, Q, uv, used, colu, rim = pattern(state); END = T_DRESS + T_MOVE + T_HOLD
    tri = np.concatenate([Q[:, [0, 1, 2]], Q[:, [0, 2, 3]]]); o = mesh_obj('gown', P, tri, uv); follow(o, objs['trunk'])
    bpy.context.scene.frame_set(END); Pb = eval_mesh(o); bpy.context.scene.frame_set(1)          # where each point would be if it were simply stuck to the skin
    # held to the skin: neckline, shoulder tops, armhole rims; and the cloth she lies or sits on
    pin = np.clip(1 - (top_y - P[:, 1] - 0.02) / 0.03, 0, 1)
    pin = np.maximum(pin, np.clip((P[:, 1] - (SH['L'][1] - 0.005)) / 0.02, 0, 1) * 0.9)
    if pose == 'lateral' and state == 'open': pin = np.maximum(pin, rim * 1.0)      # on her side the upper panel's loose edge fell across the spine (gravity is across the back): the 3.5 cm round the opening is held to the skin, as a gown tucked back for the block
    top_pin = pin > 0.5                                    # (the armhole rims are NOT held: held to the trunk they stayed where the arm had been when the arm moved, and the arm came through the cloth beside an empty hole)
    tb = bvh(Vs[-1], Fc); under = np.zeros(len(P), bool)
    for pp, nn in planes:
        d = (Pb - pp) @ nn
        for i in np.nonzero(d < 0.03)[0]:
            loc, nrm, _, _ = tb.find_nearest(Vector(Pb[i]), 0.08)
            if loc is not None and np.dot(nrm, nn) < -0.25: under[i] = True
    pin = np.maximum(pin, under * 1.0); g = o.vertex_groups.new(name='pin')
    for i, x in enumerate(pin):
        if x > 0.02: g.add([int(i)], float(min(1, x)), 'REPLACE')
    cl = o.modifiers.new('cloth', 'CLOTH'); s = cl.settings; s.quality = 8; s.mass = 0.15; s.tension_stiffness = 20; s.compression_stiffness = 20; s.shear_stiffness = 10; s.bending_stiffness = 4; s.air_damping = 2; s.vertex_group_mass = 'pin'; s.pin_stiffness = 3
    cc = cl.collision_settings; cc.collision_quality = 5; cc.distance_min = 0.005; cc.use_self_collision = not QUICK; cc.self_distance_min = 0.004; cc.self_friction = 5
    cl.point_cache.frame_start = 1; cl.point_cache.frame_end = END
    for f in range(1, END + 1):
        bpy.context.scene.frame_set(f)
        if f % 20 == 0: log(pose, state, 'frame', f, '/', END)
    S = eval_mesh(o)
    # ---- nothing inside the skin: pushed out to 3 mm, then the points round a moved one are evened once
    full = bvh(Vs[-1], Fc); moved = 0; deep = 0.0
    for _ in range(3):
        for i, p in enumerate(S):
            loc, nrm, _, d = full.find_nearest(Vector(p), 0.06)
            if loc is None: continue
            sgn = (Vector(p) - loc).dot(nrm)
            if sgn < 0.003: deep = max(deep, 0.003 - sgn); S[i] = np.array(loc) + np.array(nrm) * 0.003; moved += 1
    # the cloth held on the shoulders and round the neck lies on the skin there (following the skin from a distance, single points stood up)
    for i in np.nonzero(top_pin)[0]:
        loc, nrm, _, d = full.find_nearest(Vector(S[i]), 0.08)
        if loc is not None: S[i] = np.array(loc) + np.array(nrm) * 0.005
    # where a forearm or hand rests on her, the cloth lies under it on the body, not through it or over it
    fa = bvh(Vs[-1], F[np.all((Wt['fore'] > 0.4)[F], axis=1)]); gdir_ = C(D['poses'][pose]['gravity']); under_arm = 0
    for i, p in enumerate(S):
        loc, nrm, _, d = fa.find_nearest(Vector(p), 0.03)
        if loc is None or (Vector(p) - loc).dot(nrm) > 0.008: continue
        best = None
        for dv in (gdir_, -np.array(nrm)):                      # down, else away from the arm's surface
            hit = full.ray_cast(Vector(p) - Vector(dv) * 0.05, Vector(dv), 0.3)
            if hit[0] is not None and (best is None or (hit[0] - Vector(p)).length < (best[0] - Vector(p)).length): best = hit
        if best is not None: S[i] = np.array(best[0]) + np.array(best[1]) * 0.003; under_arm += 1
    # one light evening of the free cloth (the push-out leaves single points standing), then nothing inside the skin again
    nbr = [[] for _ in S]
    for a_, b_, c_ in tri: nbr[a_] += [b_, c_]; nbr[b_] += [a_, c_]; nbr[c_] += [a_, b_]
    free = np.nonzero(pin < 0.5)[0]; avg = np.array([S[nbr[i]].mean(0) for i in free]); S[free] = 0.6 * S[free] + 0.4 * avg
    for i in free:
        loc, nrm, _, d = full.find_nearest(Vector(S[i]), 0.06)
        if loc is not None and (Vector(S[i]) - loc).dot(nrm) < 0.003: S[i] = np.array(loc) + np.array(nrm) * 0.003
    # ---- sleeves: a tube round each upper arm, following the arm
    SV, SF, SUV = [], [], []; NAs = 26; base = len(S)
    for s in 'LR':
        a0, a1 = SH[s], EL[s]; ax = (a1 - a0) / np.linalg.norm(a1 - a0); u_ = np.cross(ax, [0, 0, 1.0]); u_ /= np.linalg.norm(u_); v_ = np.cross(ax, u_); ts = np.linspace(0.0, 0.16, 9); am = (Wt['arm'] > 0.25) & ((Wt['left'] > 0.1) == (s == 'L')); rr_prev = None; ring_s = []
        for t in ts:
            rel = V0 - a0; along = rel @ ax; rad = rel - np.outer(along, ax); m = am & (np.abs(along - max(t, 0.045)) < 0.014) & (np.linalg.norm(rad, axis=1) < 0.09); q = np.stack([rad[m] @ u_, rad[m] @ v_], 1)
            if len(q) >= 8:
                hl = q[ConvexHull(q).vertices]; cc_ = hl.mean(0); th = 2 * np.pi * np.arange(NAs) / NAs; dv = np.stack([np.cos(th), np.sin(th)], 1); rr = cc_ + dv * (((hl - cc_) @ dv.T).max(0) + 0.026)[:, None]; rr_prev = rr
            rr = rr_prev; ring_s.append(a0 + ax * t + np.outer(rr[:, 0], u_) + np.outer(rr[:, 1], v_))
        b0 = base + sum(len(x) for x in SV); SV.append(np.array(ring_s).reshape(-1, 3))
        for i in range(len(ts) - 1):
            for k in range(NAs):
                a_, b_ = b0 + i * NAs + k, b0 + i * NAs + (k + 1) % NAs; SF += [(a_, b_, b_ + NAs), (a_, b_ + NAs, a_ + NAs)]
        SUV.append(np.stack([np.tile(np.arange(NAs) / NAs * 1.45, len(ts)), np.repeat(ts / 0.28, NAs)], 1))
    # each sleeve follows the upper arm, except its top, which stays with the shoulder of the gown (the arm turns inside it)
    so = mesh_obj('sleeves', np.vstack(SV), np.array(SF) - base); follow(so, objs['arms']); bpy.context.scene.frame_set(END); SVa = eval_mesh(so)
    st = mesh_obj('sleeves_t', np.vstack(SV), np.array(SF) - base); follow(st, objs['trunk']); bpy.context.scene.frame_set(END); SVt = eval_mesh(st)
    wtop = np.tile(np.repeat(np.array([1.0, 0.75, 0.4, 0.15] + [0.0] * 5), NAs), 2)[:, None]; SVf = SVa * (1 - wtop) + SVt * wtop
    ring0 = np.nonzero(np.tile(np.repeat(np.arange(9), NAs), 2) == 0)[0]      # the sleeve's top edge is its seam: it lies on the shoulder, 9 mm off the skin (over the gown's shoulder)
    for i in ring0:
        loc, nrm, _, d = full.find_nearest(Vector(SVf[i]), 0.1)
        if loc is not None: SVf[i] = np.array(loc) + np.array(nrm) * 0.009
    for i in range(len(SVf)):                                # and no part of a sleeve is inside the skin
        loc, nrm, _, d = full.find_nearest(Vector(SVf[i]), 0.06)
        if loc is not None and (Vector(SVf[i]) - loc).dot(nrm) < 0.006: SVf[i] = np.array(loc) + np.array(nrm) * 0.006
    # ---- ties at the nape: two strips from the top corners of the back edges
    if state == 'tied': top_corner = {sd: int(np.argmax(np.where(colu == (0 if sd > 0 else NA - 1), P[:, 1], -9))) for sd in (1, -1)}      # the top of each back edge
    else: top_corner = {sd: int(np.argmin(np.where((P[:, 0] * sd > 0) & (P[:, 2] < np.median(P[:, 2])), np.abs(P[:, 0]) + (top_y - P[:, 1]) * 2, 9))) for sd in (1, -1)}      # the top corners of the opening
    gdir = C(D['poses'][pose]['gravity']); TV, TF = [], []
    for sd in (1, -1):
        a = S[top_corner[sd]]; loc, nrm, _, _ = full.find_nearest(Vector(a), 0.1); nrm = np.array(nrm) if loc is not None else np.array([0, 0, -1.0])
        if state == 'tied': path = [a + nrm * 0.004 + t * (np.array([sd * 0.05, -0.03, 0]) ) for t in np.linspace(0, 1, 6)] + [a + nrm * 0.004 + np.array([sd * 0.05, -0.03, 0]) + gdir * 0.07 * t for t in (0.5, 1.0)]
        else: path = [a + nrm * 0.004 + gdir * 0.2 * t + nrm * 0.004 * t for t in np.linspace(0, 1, 9)]
        pth = []
        for q in path:                                        # kept off the skin
            loc, n2, _, _ = full.find_nearest(Vector(q), 0.08)
            if loc is not None and (Vector(q) - loc).dot(n2) < 0.005: q = np.array(loc) + np.array(n2) * 0.005
            pth.append(q)
        b0 = sum(len(x) for x in TV); wv = np.cross(gdir, nrm); wv = wv / max(np.linalg.norm(wv), 1e-6) * 0.007 if state == 'open' else np.array([0, 0.007, 0.0])
        TV.append(np.array([x for q in pth for x in (q + wv, q - wv)]))
        for k in range(len(pth) - 1): TF += [(b0 + 2 * k, b0 + 2 * k + 1, b0 + 2 * k + 3), (b0 + 2 * k, b0 + 2 * k + 3, b0 + 2 * k + 2)]
    inside = int(sum(1 for p in S if (lambda r: r[0] is not None and (Vector(p) - r[0]).dot(r[1]) < 0.0015)(full.find_nearest(Vector(p), 0.05))))
    stats = {'clothPoints': int(len(S)), 'heldToSkin': int((pin > 0.5).sum()), 'liesOrSitsOn': int(under.sum()), 'pushedOutOfSkin': moved, 'laidUnderForearmsAndHands': under_arm, 'deepestMm': round(deep * 1000, 1), 'stillWithin1p5mmOfSkin': inside,
             'frames': [T_DRESS, T_MOVE, T_HOLD], 'selfCollision': not QUICK}
    return S, tri, uv, SVf, np.array(SF) - base, np.vstack(SUV), np.vstack(TV), np.array(TF), stats, D['poses'][pose]['joints']

# ------------------------------------------------------------------ the print (an original small pattern, as p25's gown has) and the file
def print_image(path, S_=512):
    from PIL import Image
    yy, xx = np.mgrid[0:S_, 0:S_] / S_; img = np.ones((S_, S_, 3)) * np.array([0.72, 0.82, 0.89])
    gx = (xx * 8) % 1.0 - 0.5; gy = (yy * 8) % 1.0 - 0.5; img[(np.abs(gx) + np.abs(gy)) < 0.12] = [0.18, 0.27, 0.47]
    gx2 = ((xx * 8 + 0.5) % 1.0) - 0.5; gy2 = ((yy * 8 + 0.5) % 1.0) - 0.5; img[(gx2 ** 2 + gy2 ** 2) < 0.04 ** 2] = [0.37, 0.47, 0.63]
    rng = np.random.default_rng(7); weave = (np.sin(xx * S_ * 1.9) * 0.5 + np.sin(yy * S_ * 1.9) * 0.5) * 0.025 + rng.normal(0, 0.012, (S_, S_)); img = img * (1 + weave)[..., None]
    Image.fromarray((np.clip(img, 0, 1) * 255).astype(np.uint8)).save(path)

def export(pose, state, S, tri, uv, SV, SF, SUV, TV, TF, stats, joints):
    reset(); tex = os.path.join(OUT, 'gown_print.png')
    if not os.path.exists(tex): print_image(tex)
    allV = np.vstack([S, SV]); allF = np.vstack([tri, SF + len(S)]); allUV = np.vstack([uv, SUV]); o = mesh_obj('gown', allV, allF, allUV)
    m = bpy.data.materials.new('gown'); m.use_nodes = True; nt = m.node_tree; b = nt.nodes['Principled BSDF']; ti = nt.nodes.new('ShaderNodeTexImage'); ti.image = bpy.data.images.load(tex); nt.links.new(ti.outputs['Color'], b.inputs['Base Color']); b.inputs['Roughness'].default_value = 0.85; m.use_backface_culling = False; o.data.materials.append(m)
    t = mesh_obj('ties', TV, TF); tm = bpy.data.materials.new('ties'); tm.use_nodes = True; tb_ = tm.node_tree.nodes['Principled BSDF']; tb_.inputs['Base Color'].default_value = (0.62, 0.74, 0.82, 1); tb_.inputs['Roughness'].default_value = 0.85; tm.use_backface_culling = False; t.data.materials.append(tm)
    for x in (o, t):
        for p in x.data.polygons: p.use_smooth = True
    bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); t.select_set(True); path = os.path.join(OUT, f'gown_{pose}_{state}.raw.glb')
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', use_selection=True, export_yup=True, export_materials='EXPORT', export_normals=True, export_texcoords=True, export_apply=True)
    meta = {'pose': pose, 'state': state, 'figure': D.get('figure'), 'joints': joints, 'vertices': int(len(allV)), 'stats': stats,
            'note': 'made by tools/people/labor/gown.py from the pose export; joints in the figure glTF frame. Open: the back is a cut shape, not a gown folded aside. Unaccepted, for owner review.'}
    json.dump(meta, open(os.path.join(OUT, f'gown_{pose}_{state}.json'), 'w'), indent=1); log('wrote', path, os.path.getsize(path), 'bytes', json.dumps(stats))

for w in WANT:
    pose, state = w.split(':'); export(pose, state, *simulate(pose, state))
