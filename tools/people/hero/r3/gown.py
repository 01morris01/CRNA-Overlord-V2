"""r3/gown.py: the regional rooms' hospital gown on the posed stand-in body p25, by cloth simulation, one file per pose and state.
     blender -b --factory-startup --python tools/people/hero/r3/gown.py -- POSES.json OUT_DIR [pose:state ...]
   Input: POSES.json from r3/export_poses.py (the body exactly as world/js/neuraxial_pose.js poses it, in the frame of the figure's
   glTF scene, at 9 steps from lying flat to each pose) and the lying gown of p25_lod1 (its cut, print and UVs).
   For each pose and state:
     1. the gown's main sheet (the snaps and the two flat tie strips of p25 are left out) is welded at its UV seams and subdivided
        once; it is pinned round the neckline and the tops of the shoulders, where it follows the skin (Surface Deform);
     2. tied: the two top corners of the back opening are drawn together at the nape before binding (the ties hold them there);
     3. Blender cloth (cotton-like: mass 0.15 kg/m2, tension 15, bending 0.5) is run while the body moves from lying flat into the
        pose over 48 frames, then settles for 30 under the pose's gravity, against the body (skin and head) and the mattress plane;
     4. open: from the tied result the corners are released and the two back panels are folded back toward the flanks from the
        nape to below the buttocks (each panel's edge band pinned 0.11 m round the trunk from the midline), and the cloth settles
        again; this is the state for the block (the back exposed from the neck to the sacrum);
     5. what is drawn on top of the settled cloth, all bound to the cloth's surface so it moves with it: stitch lines (two rows,
        6 mm apart) along both shoulder seams and both side seams; a hem stitch 15 mm in from every edge (hem, sleeve ends,
        neckline, back opening); two ties of 13 mm tape, one sewn to each top corner of the back opening: tied in a bow at the
        nape (tied), or hanging free from each corner (open);
     6. written as GLB (Y up, the figure's glTF frame): mesh 'gown' (UVs kept, no material: the game gives it p25's gown
        material), 'stitch' (thread colour), 'ties' (the gown's plain blue). A JSON beside each file records the joints of the
        pose it was simulated for; the game checks them before using the file.
   Engineering choices, not measurements: the seam places (shoulder seam through p25's snap line, side seam at the lateral
   extreme of each slice from the armpit down), the tie length (0.32 m) and the fold of the open back."""
import bpy, bmesh, sys, os, json, math
import numpy as np
from mathutils import Vector, Matrix
from mathutils.bvhtree import BVHTree
from mathutils.kdtree import KDTree

argv = sys.argv[sys.argv.index('--') + 1:]
POSES, OUT = argv[0], argv[1]; os.makedirs(OUT, exist_ok=True)
WANT = argv[2:] or ['supine:tied', 'sitting:tied', 'sitting:open', 'lateral:tied', 'lateral:open']
D = json.load(open(POSES)); MESH = {m['name']: (i, m) for i, m in enumerate(D['meshes'])}
log = lambda *a: print('[r3gown]', *a, flush=True)

def C(a):                                   # glTF frame (Y up) -> Blender (Z up)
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

def weld(V, F, eps=1e-5):
    key = np.round(V / eps).astype(np.int64); _, uid, inv = np.unique(key, axis=0, return_index=True, return_inverse=True); return uid, inv.ravel()

def reset():
    for o in list(bpy.data.objects): bpy.data.objects.remove(o, do_unlink=True)
    for me in list(bpy.data.meshes): bpy.data.meshes.remove(me)

# ------------------------------------------------------------------ the body as a moving collider (absolute shape keys, 9 steps)
T_MOVE, T_HOLD = 48, 30
def body(pose):
    Vb, Vh = frames(pose, 'skin_body'), frames(pose, 'skin_head'); Fb, Fh = faces('skin_body'), faces('skin_head') + len(Vb[0])
    V = [np.vstack([a, b]) for a, b in zip(Vb, Vh)]; F = np.vstack([Fb, Fh])
    # the forearms and hands are left out of the collider: the gown lies on the lap and the side under them, and the arms rest on
    # it (they come out of the sleeves), instead of the cloth being pushed up over them (26 Nov, first run)
    J = {k: C(v) for k, v in D['poses'][pose]['joints'].items()}
    if 'wrist.L' in J and pose == 'sitting':      # lateral: the arms lie on the side and the mattress; leaving them in kept that run tidier
        fin = V[-1]; arm = np.zeros(len(fin), bool)
        for sd in ('L', 'R'):
            e, w = J['lowerarm01.' + sd], J['wrist.' + sd]; w2 = w + (w - e) * 0.45; d = w2 - e; t = np.clip(((fin - e) @ d) / (d @ d), 0, 1); arm |= np.linalg.norm(fin - (e + t[:, None] * d), axis=1) < 0.075
        F = F[~np.all(arm[F], axis=1)]; log(pose, 'forearm and hand faces left out of the collider:', int(arm.sum()), 'vertices')
    o = mesh_obj('body', V[0], F); o.shape_key_add(name='k0', from_mix=False)
    for k in range(1, len(V)):
        sk = o.shape_key_add(name=f'k{k}', from_mix=False); sk.data.foreach_set('co', V[k].astype(np.float32).ravel())
    key = o.data.shape_keys; key.use_relative = False
    n = len(V) - 1; key.eval_time = 0; key.keyframe_insert('eval_time', frame=1)
    key.eval_time = 10 * n; key.keyframe_insert('eval_time', frame=1 + T_MOVE)
    for fc in key.animation_data.action.fcurves if hasattr(key.animation_data.action, 'fcurves') else []:
        for kp in fc.keyframe_points: kp.interpolation = 'LINEAR'
    o.modifiers.new('collision', 'COLLISION'); c = o.collision; c.thickness_outer = 0.004; c.thickness_inner = 0.01; c.cloth_friction = 5
    return o, V

def mattress(pose):
    m = D['poses'][pose]['mattress']; p, nrm = C(m['point']), C(m['normal']); nrm = nrm / np.linalg.norm(nrm)
    bpy.ops.mesh.primitive_plane_add(size=3.0); o = bpy.context.active_object; o.name = 'mattress'
    o.matrix_world = Matrix.Translation(Vector(p)) @ Vector((0, 0, 1)).rotation_difference(Vector(nrm)).to_matrix().to_4x4()
    o.modifiers.new('collision', 'COLLISION'); o.collision.thickness_outer = 0.003; return o

# ------------------------------------------------------------------ the gown's sheet in the lying pose
gi, gm = MESH['gown']; G0 = C(np.array(D['poses']['supine']['frames'][0][gi]).reshape(-1, 3)); GF = faces('gown'); GUV = np.array(gm['uv']).reshape(-1, 2)
uid, inv = weld(G0, GF); W0 = G0[uid]; WF = inv[GF]; WUV = GUV[uid]                       # welded positions keep one UV per spot
# connected parts: the sheet is the biggest; snaps and the two flat tie strips are dropped (new ties are drawn)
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
# UV seams: welded vertices on a seam get one of their UVs; the print is a small repeat, so a seam shows at most a shifted diamond
J0 = {k: C(v) for k, v in D['poses']['supine']['joints'].items()}
log(f'gown sheet: {len(SV)} vertices, {len(SF)} faces (from {len(G0)} in the file)')

def boundary_loops(F, nV):
    from collections import defaultdict
    cnt = defaultdict(int)
    for f in F:
        for a, b in ((f[0], f[1]), (f[1], f[2]), (f[2], f[0])): cnt[(min(a, b), max(a, b))] += 1
    edges = [e for e, c in cnt.items() if c == 1]; nb = defaultdict(list)
    for a, b in edges: nb[a].append(b); nb[b].append(a)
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

def smooth_edges(V, F, iters=40):
    """p25's gown was cut from a grid of slices, so its edges (the back opening above all) step like stairs. Each edge loop is
    smoothed along itself, then the two rows of cloth inside it are relaxed so the triangles follow."""
    from collections import defaultdict
    V = V.copy(); loops = boundary_loops(F, len(V)); nb = defaultdict(set)
    for f in F:
        for a, b in ((f[0], f[1]), (f[1], f[2]), (f[2], f[0])): nb[a].add(b); nb[b].add(a)
    bset = set()
    for loop in loops:
        if len(loop) < 8: continue
        L = np.array(loop); bset.update(loop)
        closed = loop[-1] in nb[loop[0]]
        for _ in range(iters):
            prev = np.roll(L, 1); nxt = np.roll(L, -1); NewP = 0.5 * V[L] + 0.25 * (V[prev] + V[nxt])
            if not closed: NewP[0], NewP[-1] = V[L[0]], V[L[-1]]
            V[L] = NewP
    ring1 = set(j for i in bset for j in nb[i]) - bset; ring2 = set(j for i in ring1 for j in nb[i]) - bset - ring1; inner = np.array(sorted(ring1 | ring2))
    for _ in range(10):
        V[inner] = 0.5 * V[inner] + 0.5 * np.array([V[list(nb[i])].mean(0) for i in inner])
    return V

SV = smooth_edges(SV, SF); log('edges smoothed')

def build_sheet(pose, state):
    """The sheet as a Blender object in the lying pose, subdivided once, with pin weights; tied: corners drawn to the nape."""
    V = SV.copy()
    loops = boundary_loops(SF, len(V)); bset = set(i for l in loops for i in l)
    # the back opening: boundary vertices on the back (lowest z in Blender = toward the mattress in lying) near the midline
    neck = J0['neck01']; back_edge = [i for i in bset if V[i, 2] < neck[2] + 0.02 and abs(V[i, 0]) < 0.14 and V[i, 1] < neck[1] + 0.06 and V[i, 1] > J0['lowerleg01.L'][1] + 0.05]
    L = [i for i in back_edge if V[i, 0] > 0]; R = [i for i in back_edge if V[i, 0] < 0]
    cL = max(L, key=lambda i: V[i, 1]); cR = max(R, key=lambda i: V[i, 1])                  # the top corners (head is +Y in Blender)
    if state == 'tied':                                                                     # draw the corners together at the nape, with falloff
        mid = (V[cL] + V[cR]) / 2
        for c in (cL, cR):
            d = np.linalg.norm(V - V[c], axis=1); w = np.clip(1 - d / 0.10, 0, 1) ** 2
            side = np.sign(V[:, 0]) == np.sign(V[c, 0]); V[side] += (w[side, None]) * ((mid - V[c]) * 0.94)
    o = mesh_obj('gown', V, SF, SUV)
    bm = bmesh.new(); bm.from_mesh(o.data); bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=1, use_grid_fill=True); bm.to_mesh(o.data); bm.free()
    P = np.array([v.co[:] for v in o.data.vertices])
    # pins: a band round the neckline and over the tops of the shoulders, graded 1 -> 0 over 6 cm toward the feet
    top = SV[:, 1].max(); w = np.clip(1 - ((top - P[:, 1]) - 0.035) / 0.06, 0, 1)
    w *= np.clip(1 - (np.abs(P[:, 0]) - 0.17) / 0.04, 0, 1)                                   # not the sleeve ends
    g = o.vertex_groups.new(name='pin')
    for i, x in enumerate(w):
        if x > 0: g.add([i], float(x), 'REPLACE')
    corners = [int(np.argmin(np.linalg.norm(P - (SV[c] if state != 'tied' else V[c]), axis=1))) for c in (cL, cR)]
    return o, P, corners

def run_cloth(gown, bodyo, pose, frames_total, pin='pin'):
    sd = gown.modifiers.new('follow', 'SURFACE_DEFORM'); sd.target = bodyo; sd.falloff = 4
    bpy.context.view_layer.objects.active = gown; bpy.context.scene.frame_set(1); bpy.ops.object.surfacedeform_bind(modifier='follow')
    cl = gown.modifiers.new('cloth', 'CLOTH'); s = cl.settings
    s.quality = 8; s.mass = 0.15; s.tension_stiffness = 15; s.compression_stiffness = 15; s.shear_stiffness = 5; s.bending_stiffness = 0.5
    s.air_damping = 2; s.vertex_group_mass = pin; s.pin_stiffness = 2
    cc = cl.collision_settings; cc.collision_quality = 4; cc.distance_min = 0.004; cc.use_self_collision = True; cc.self_distance_min = 0.003
    g = D['poses'][pose]['gravity']; bpy.context.scene.gravity = Vector(C(g) * 9.81)
    pc = cl.point_cache; pc.frame_start = 1; pc.frame_end = frames_total
    for f in range(1, frames_total + 1): bpy.context.scene.frame_set(f)
    dg = bpy.context.evaluated_depsgraph_get(); ev = gown.evaluated_get(dg); me = ev.to_mesh()
    P = np.array([v.co[:] for v in me.vertices]); ev.to_mesh_clear(); return P

def settle_static(V, F, UV, bodyo, pose, pinw, frames_total=30):
    """A second short run from a given shape: the body held in the pose, the cloth pinned where pinw > 0 at its given place."""
    o = mesh_obj('gown2', V, F, UV); g = o.vertex_groups.new(name='pin')
    for i, x in enumerate(pinw):
        if x > 0: g.add([i], float(x), 'REPLACE')
    cl = o.modifiers.new('cloth', 'CLOTH'); s = cl.settings
    s.quality = 8; s.mass = 0.15; s.tension_stiffness = 15; s.compression_stiffness = 15; s.shear_stiffness = 5; s.bending_stiffness = 0.5; s.air_damping = 2
    s.vertex_group_mass = 'pin'; s.pin_stiffness = 3; cc = cl.collision_settings; cc.collision_quality = 4; cc.distance_min = 0.004; cc.use_self_collision = True; cc.self_distance_min = 0.003
    bpy.context.scene.gravity = Vector(C(D['poses'][pose]['gravity']) * 9.81)
    cl.point_cache.frame_start = 1; cl.point_cache.frame_end = frames_total
    key = bodyo.data.shape_keys; bodyo.animation_data_clear(); key.eval_time = 10 * (len(key.key_blocks) - 1)
    for f in range(1, frames_total + 1): bpy.context.scene.frame_set(f)
    dg = bpy.context.evaluated_depsgraph_get(); ev = o.evaluated_get(dg); me = ev.to_mesh(); P = np.array([v.co[:] for v in me.vertices]); ev.to_mesh_clear()
    bpy.data.objects.remove(o, do_unlink=True); return P

def push_out(P, bodyo, gap=0.004):
    dg = bpy.context.evaluated_depsgraph_get(); bv = BVHTree.FromObject(bodyo, dg); Q = P.copy(); moved = 0
    for i, p in enumerate(P):
        loc, nrm, fi, dist = bv.find_nearest(Vector(p))
        if loc is None: continue
        d = Vector(p) - loc
        if d.dot(nrm) < gap: Q[i] = np.array(loc + nrm * gap); moved += 1
    return Q, moved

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
results = {}
for job in WANT:
    pose, state = job.split(':'); reset()
    bodyo, BV = body(pose); mat = mattress(pose)
    sheet, Pflat, corners = build_sheet(pose, 'tied')
    Fsub = np.array([[v for v in p.vertices] for p in sheet.data.polygons]); UVs = np.zeros((len(sheet.data.vertices), 2))
    lay = sheet.data.uv_layers[0]
    for p in sheet.data.polygons:
        for li in p.loop_indices: UVs[sheet.data.loops[li].vertex_index] = lay.data[li].uv[:]
    # subdivision makes quads: split into triangles for binding and export
    tris = []
    for f in Fsub:
        for k in range(1, len(f) - 1): tris.append([f[0], f[k], f[k + 1]])
    Ftri = np.array(tris)
    # carry the lying cloth onto the posed body: each cloth point is bound to the nearest skin triangle when lying (barycentric
    # place and height above the skin) and rebuilt on the same triangle in the pose; then it settles under gravity with the band
    # round the neck and shoulders held. (A run that moved the body from lying to the pose under the cloth tangled it: 26 Nov.)
    Bflat, Bpose = BV[0], BV[-1]; BF = np.array([[v for v in p.vertices] for p in bodyo.data.polygons])
    bvf = BVHTree.FromPolygons([tuple(x) for x in Bflat], [tuple(int(y) for y in f) for f in BF]); from mathutils.geometry import barycentric_transform
    P = np.zeros_like(Pflat)
    for i, q in enumerate(Pflat):
        loc, nrm, fi, dist = bvf.find_nearest(Vector(q)); a, b_, c = (Vector(Bflat[k]) for k in BF[fi]); bc = barycentric_transform(loc, a, b_, c, Vector((1, 0, 0)), Vector((0, 1, 0)), Vector((0, 0, 1)))
        h = max(0.005, (Vector(q) - loc).dot(nrm)); A, B2, C2 = (Bpose[k] for k in BF[fi]); n2 = np.cross(B2 - A, C2 - A); n2 /= (np.linalg.norm(n2) + 1e-12)
        P[i] = bc[0] * A + bc[1] * B2 + bc[2] * C2 + n2 * h
    # neighbouring cloth points can be bound to different limbs (an arm lying on the flank, the two thighs under the skirt): the
    # displacement from lying to the pose is smoothed over the cloth so the sheet moves as one piece, then pushed out of the skin
    from collections import defaultdict
    nbr = defaultdict(set)
    for f in Ftri:
        for a_, b2 in ((f[0], f[1]), (f[1], f[2]), (f[2], f[0])): nbr[a_].add(b2); nbr[b2].add(a_)
    NB = [np.array(sorted(nbr[i])) for i in range(len(P))]; Dp = P - Pflat
    for _ in range(int(os.environ.get('R3_SMOOTH', '25'))): Dp = 0.5 * Dp + 0.5 * np.array([Dp[nb].mean(0) for nb in NB])
    P = Pflat + Dp
    key = bodyo.data.shape_keys; bodyo.animation_data_clear(); key.eval_time = 10 * (len(key.key_blocks) - 1); bpy.context.view_layer.update()
    STAGE = os.environ.get('R3_STAGE', '')
    if STAGE != 'carry': P, moved = push_out(P, bodyo, 0.005); log(job, 'carried onto the pose; pushed out', moved)
    pin0 = np.array([sheet.vertex_groups['pin'].weight(i) if any(g.group == 0 for g in sheet.data.vertices[i].groups) else 0.0 for i in range(len(P))])
    if not STAGE: P = settle_static(P, Ftri, UVs, bodyo, pose, pin0, 40); P, moved = push_out(P, bodyo); log(job, 'tied settle done; pushed out', moved)
    if state == 'open' and not STAGE:
        # release the corners; fold each back panel toward its flank: points of the sheet behind the trunk (on the back side of the
        # coronal plane through the spine) within 0.11 m of the midline are moved round the trunk to 0.11 m off it, then pinned
        J = {k: C(v) for k, v in D['poses'][pose]['joints'].items()}
        hip = (J['upperleg01.L'] + J['upperleg01.R']) / 2; neck = J['neck01']; up = neck - hip; up /= np.linalg.norm(up)
        acr = J['upperleg01.L'] - J['upperleg01.R']; acr -= up * acr.dot(up); acr /= np.linalg.norm(acr); front = np.cross(acr, up)
        lips = J.get('head', neck) - neck
        if front.dot(lips) < 0: front = -front
        Q = P.copy(); pinw = np.zeros(len(P)); rel = P - hip; along = rel @ up; x = rel @ acr; z = rel @ front
        behind = (z < 0) & (along > 0.0) & (along < (neck - hip) @ up + 0.02)
        for i in np.where(behind)[0]:
            if abs(x[i]) < 0.11:
                r = math.hypot(x[i], z[i]); ang = math.atan2(x[i], -z[i]); new = math.copysign(min(math.pi * 0.62, abs(ang) + 0.85), ang if abs(ang) > 1e-3 else (1 if UVs[i, 0] > 0.5 else -1))
                Q[i] = hip + up * along[i] + acr * (r * math.sin(new)) + front * (-r * math.cos(new) * 1.0) + (P[i] - hip - up * along[i] - acr * x[i] - front * z[i])
                pinw[i] = 1.0 if abs(x[i]) < 0.07 else 0.5
        Q, _ = push_out(Q, bodyo, 0.006)
        P = settle_static(Q, Ftri, UVs, bodyo, pose, np.maximum(pinw, pin0), 30); P, moved = push_out(P, bodyo); log(job, 'open run done; pushed out', moved)
    # single points thrown out by the last push leave spikes: a light smoothing (Taubin, 4 passes) and one more push
    for _ in range(4):
        L1 = np.array([P[nb].mean(0) for nb in NB]) - P; P = P + 0.5 * L1; L2 = np.array([P[nb].mean(0) for nb in NB]) - P; P = P - 0.53 * L2
    P, moved = push_out(P, bodyo, 0.003); log(job, 'smoothed; pushed out', moved)
    # strips on the settled cloth, bound on the lying sheet
    seams = [sample(p) for p in seam_paths(Pflat)]; hems = [sample(p, 0.01) for p in hem_paths(Pflat, Ftri)]
    paths = []
    for path in seams:
        b = tri_bind(Pflat, Ftri, path); pts, nr = tri_eval(P, Ftri, b)
        for off in (-0.003, 0.003):
            t = np.gradient(pts, axis=0); t /= (np.linalg.norm(t, axis=1, keepdims=True) + 1e-12); s = np.cross(nr, t); s /= (np.linalg.norm(s, axis=1, keepdims=True) + 1e-12)
            paths.append((pts + s * off + nr * 0.0012, nr))
    for path in hems:
        b = tri_bind(Pflat, Ftri, path); pts, nr = tri_eval(P, Ftri, b); paths.append((pts + nr * 0.0012, nr))
    SVx, SFx = strip_mesh(paths, 0.0011)
    tV, tF = [], []
    for tp in tie_paths(P, corners, bodyo, pose, state):
        if len(tp) < 2: continue
        v, f = tube_mesh(tp, 0.0065, 0.0012); tF.append(f + sum(len(x) for x in tV)); tV.append(v)
    tV = np.vstack(tV) if tV else np.zeros((0, 3)); tF = np.vstack(tF) if tF else np.zeros((0, 3), int)
    meta = {'pose': pose, 'state': state, 'joints': D['poses'][pose]['joints'], 'vertices': len(P), 'note': 'made by tools/people/hero/r3/gown.py from the pose export; joints in the figure glTF frame'}
    export(pose, P, Ftri, UVs, SVx, SFx, tV, tF, pose, state, meta)
log('done')
