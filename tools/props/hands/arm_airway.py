"""arm_airway.py: the airway poses for the arms (added 1 Dec 2026), solved exactly as arm_poses.py solves the syringe task:
against the skinned glove surface (arm_rig.py), every named contact at GAP mm from the thing, no vertex of the hand nearer
than CLEAR mm to any part of it.

What is held, and how it is described to the solve:
  mask               face_mask_adult.glb AS THE GAME DRAWS IT (its triangles: cushion, dome, connector, hook ring), plus a
                     MANDIBLE STAND-IN: a capsule (JAW below) placed from the mask's chin end. The jaw is an engineering
                     stand-in, not anatomy measured from a patient model: the patients' heads are not part of this solve, so
                     the E fingers rest on the capsule, not on a face. Frame: the mask's root (= its `seat` empty).
  laryngoscope       laryngoscope_mac.glb as drawn (handle; blade open, with its lamp). Frame: the `grip` empty.
  bag                reservoir_bag_3l.glb as drawn: fill = 1 plus the `squeeze` morph at weight w, so every key is solved on
                     the very surface three.js shows for that weight. Frame: the `squeeze_center` empty.
  ett                no model yet (it will be built in code): a straight cylinder for the shaft, the 15 mm connector, and the
                     stylet's proximal loop (ETT below). Frame: origin on the axis at the connector's machine end, +Z along
                     the tube toward the patient end, the stylet loop in the YZ plane.

Poses (keys as in arm_poses.py: q per hand bone, grip = the thing's frame in the WRIST bone's frame, gaps in mm):
  mask_ce            LEFT. C: thumb pad on the dome's nasal side and the index finger along its chin side, both within
                     54 mm of the connector's axis (c_nasal / c_chin); E: middle, ring and little fingers on the jaw stand-in,
                     middle nearest the chin. The hand lies at the patient's left of the mask, thumb up, palm toward the dome.
  laryngoscope_grip  LEFT. Power grip low on the 28 mm handle near the hinge: the four fingers wrapped on the handle (a
                     finger's contact is its nearest point: on a 28 mm handle the tips curl on past it), the thumb's last
                     segment on it, the palm on it too; little finger nearest the blade, the end cap beyond the thumb.
  bag_squeeze        RIGHT. The bag's axis across the palm, palm on it, finger pads down its -X side toward the morph's
                     finger dents, thumb pad on its +X half. param = the `squeeze` morph weight, 0 (full) to 1 (squeezed),
                     one key every BAG_STEP. The morph's thumb dent (far +X side) is out of a thumb's reach: see SOURCES.md.
  ett_pencil         RIGHT. Pencil (tripod) grip: thumb pad and index pad on opposite sides of the shaft, the middle finger's
                     last segment under it, the shaft resting in the first web space, at ETT['grip_z'] from the connector's
                     end (two thirds of the way from the tip), the patient end out past the fingertips.
  ett_hold_left      LEFT. Its own grip (2 Dec 2026, replacing ett_pencil mirrored): the tube ACROSS the hand, thumb pad and
                     index pad pinching the shaft just outside the lips, the hand beside the patient's left cheek over a
                     STAND-IN for the face (HOLD below), turned part way out so the forearm leaves toward the head of the bed, nothing of the hand on the shaft between the pinch and
                     the connector. Thing for the solve: `ett_mouth` = ett plus the stand-ins. An engineering assumption
                     that needs faculty review.

Starting points: each pose's solve starts from T0 (where the thing is put in the hand) and a random search of the thing's
place near it (seed_thing, seeded by `start`); the starts that reached every contact are fixed in the pose functions."""
import os, math
import numpy as np
from scipy.spatial import cKDTree
import arm_poses as AP
from arm_poses import MM, frame, pad_set, grip_apply, LO, HI, STEP, CLEAR, HANDSET

MESHDIR = os.environ.get('ARM_AIRWAY_MESHES', os.path.expanduser('~/Developer/overlord-asset-sources/work/props-hands/airway'))

# The mandible stand-in in the mask's frame (meters): a capsule along the LEFT body of the mandible, from beside the chin
# (just caudal to and behind the cushion's chin end, which is at y = -0.076) toward the angle. Radius: bone and soft tissue.
# An engineering stand-in for the E fingers to rest on, NOT measured anatomy.
JAW = dict(a=(0.012, -0.086, -0.014), b=(0.052, -0.050, -0.046), r=0.010)

# Adult cuffed tube, 7.5 mm ID (ASSUMED sizes: no tube is modeled yet and specs.py has none): outside diameter 10.9 mm,
# 300 mm shaft past a 30 mm connector (15 mm male cone per ISO 5356-1, flange, stem), stylet bent into a 20 mm loop behind
# the connector. Held at grip_z: two thirds of the way from the patient end (330 mm) toward the connector.
ETT = dict(od=10.9, shaft=(30.0, 330.0), cone=(0.0, 16.0, 7.5), flange=(16.0, 19.0, 10.0), stem=(19.0, 30.0, 5.9), loop_c=-11.5, loop_R=10.0, wire=1.2, grip_z=110.0)

MASK_ROLL = 65.0                    # degrees the hand is rolled about its own long axis on the mask (ulnar side toward the face) at the start of the solve
BAG_STEP = 0.05                     # squeeze weight between keys: the morph moves the surface at most about 2.3 mm a key under the hand


# ---------------------------------------------------------------------------------------------- shapes
class MeshSDF:
    """Signed distance to a triangle mesh, from a dense sampling of its triangles (spacing h): the nearest sample's triangle
    plane gives the distance (exact while the foot of the point is on that triangle); far from the surface, the distance to
    the sample. Inside = negative (triangle normals face out; checked by the signed volume for closed parts)."""
    def __init__(self, V, F, h=0.0015):
        A, B, C = V[F[:, 0]], V[F[:, 1]], V[F[:, 2]]; N = np.cross(B - A, C - A); ln = np.linalg.norm(N, axis=1); ok = ln > 1e-14
        A, B, C, N, ln = A[ok], B[ok], C[ok], N[ok], ln[ok]; N = N / ln[:, None]
        e = np.maximum(np.maximum(np.linalg.norm(B - A, axis=1), np.linalg.norm(C - B, axis=1)), np.linalg.norm(A - C, axis=1)); n = np.maximum(1, np.ceil(e / h)).astype(int)
        P, Q = [], []
        for k in np.unique(n):
            sel = np.where(n == k)[0]; ij = np.array([(i, j) for i in range(k + 1) for j in range(k + 1 - i)], float) / k
            pts = A[sel, None, :] + ij[None, :, 0:1] * (B - A)[sel, None, :] + ij[None, :, 1:2] * (C - A)[sel, None, :]
            P.append(pts.reshape(-1, 3)); Q.append(np.repeat(N[sel], len(ij), axis=0))
        self.P = np.concatenate(P); self.N = np.concatenate(Q); self.tree = cKDTree(self.P); self.V, self.F = V, F

    def __call__(self, p):
        dist, i = self.tree.query(p, workers=-1); q = self.P[i]; n = self.N[i]; dot = ((p - q) * n).sum(1)
        far = np.where(dot > -0.7 * dist, dist, -dist)
        return np.where(dist < 0.002, dot, far)


def sd_capsule(p, a, b, r):
    a = np.asarray(a); b = np.asarray(b); ab = b - a; t = np.clip(((p - a) @ ab) / ab.dot(ab), 0, 1)
    return np.linalg.norm(p - (a + t[:, None] * ab), axis=1) - r


def sd_ellipsoid(p, c, r):
    """An ellipsoid (the usual bound: exact on the surface, close near it)."""
    q = (p - np.asarray(c)) / np.asarray(r); k0 = np.linalg.norm(q, axis=1); k1 = np.linalg.norm(q / np.asarray(r), axis=1)
    return k0 * (k0 - 1.0) / np.maximum(k1, 1e-9)


def sd_torus_x(p, c, R, r):
    """A ring of wire about the X axis through c (in the YZ plane): major radius R, wire radius r."""
    rho = np.hypot(p[:, 1] - c[1], p[:, 2] - c[2]); return np.hypot(rho - R, p[:, 0] - c[0]) - r


_MESH = {}


def _load(name):
    if name not in _MESH: _MESH[name] = np.load(os.path.join(MESHDIR, name + '.npz'))
    return _MESH[name]


def outward(V, F):
    """Triangles wound so their normals face out. The files' winding is not consistent (the cushion and the bag are wound
    inward, the hook ring's prongs, the blade and the lamp partly one way and partly the other; three.js draws them either
    way): vertices are merged by position, each connected piece is made consistent across its shared edges, then turned
    over as a whole if its signed volume is negative."""
    from collections import deque
    key = np.round(V / 1e-6).astype(np.int64); _, inv = np.unique(key, axis=0, return_inverse=True); G = inv.reshape(-1)[F]
    edges = {}
    for fi, (a, b, c) in enumerate(G):
        for u, v in ((a, b), (b, c), (c, a)):
            if u != v: edges.setdefault((min(u, v), max(u, v)), []).append((fi, u < v))
    nb = [[] for _ in range(len(F))]
    for lst in edges.values():
        if len(lst) == 2:
            (f1, d1), (f2, d2) = lst; nb[f1].append((f2, d1 == d2)); nb[f2].append((f1, d1 == d2))    # the same direction on both: one must turn
    flip = np.zeros(len(F), bool); comp = -np.ones(len(F), int); nc = 0
    for f0 in range(len(F)):
        if comp[f0] >= 0: continue
        comp[f0] = nc; q = deque([f0])
        while q:
            f = q.popleft()
            for g, same in nb[f]:
                if comp[g] < 0: comp[g] = nc; flip[g] = flip[f] ^ same; q.append(g)
        nc += 1
    F2 = np.where(flip[:, None], F[:, ::-1], F)
    vol = np.einsum('ij,ij->i', V[F2[:, 0]], np.cross(V[F2[:, 1]], V[F2[:, 2]])) / 6; cv = np.bincount(comp, vol, nc)
    return np.where((cv[comp] < 0)[:, None], F2[:, ::-1], F2)


def _union(d, parts, M=None, add=None):
    Vs, Fs, o = [], [], 0
    for p in parts:
        V = d[p + '.V'] + (add if add is not None else 0)
        F = outward(V, d[p + '.F'])
        if M is not None: V = V @ M[:3, :3].T + M[:3, 3]
        Vs.append(V); Fs.append(F + o); o += len(V)
    return np.concatenate(Vs), np.concatenate(Fs)


def _quat_m(q, t):
    x, y, z, w = q; R = np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)], [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)], [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]])
    M = np.eye(4); M[:3, :3] = R; M[:3, 3] = t; return M


# the anchors, as the .glb files store them (node translation / rotation in the root frame)
GRIP_EMPTY = _quat_m((0, 0, 0, 1), (0, 0.062, 0))                                          # laryngoscope_mac `grip`
SQUEEZE_EMPTY = _quat_m((0, 0.7071068, 0, 0.7071068), (0, -0.19106896, 0))                  # reservoir_bag_3l `squeeze_center`

_SH = {}


def shapes(thing, param=None, thick=False):
    key = (thing, None if param is None else round(float(param), 6))
    if thing == 'ett_mouth' and (thing, bool(thick)) in _SH: return _SH[(thing, bool(thick))]
    if key in _SH: return _SH[key]
    if thing == 'mask':
        # the dome is a 1.3 mm shell: for the solve its inner face is left out, so the space under it (where the face is) reads
        # as inside the mask and no finger can be left half way through the shell
        d = _load('face_mask_adult'); Vd, Fd = _union(d, ['dome']); cd = Vd[Fd].mean(1); nd = np.cross(Vd[Fd[:, 1]] - Vd[Fd[:, 0]], Vd[Fd[:, 2]] - Vd[Fd[:, 0]])
        Fd = Fd[((cd - np.array((0, 0.0, 0.0))) * nd).sum(1) > 0]
        Vo, Fo_ = _union(d, ['cushion', 'connector', 'hook_ring']); V = np.concatenate([Vo, Vd]); F = np.concatenate([Fo_, Fd + len(Vo)])
        out = [dict(type='mesh', name='mask', sdf=MeshSDF(V, F), V=V, F=F, mat='glass'), dict(type='capsule', name='jaw', a=JAW['a'], b=JAW['b'], r=JAW['r'], mat='jaw')]
        # where the C's two pads go, as parts of the same surface (not drawn): the dome's nasal side and its chin side round the
        # connector (within 54 mm of its axis), so thumb and index lie either side of the connector's line
        Fo = F; cc = V[Fo].mean(1); rad = np.hypot(cc[:, 0], cc[:, 1] - 0.004)
        for nm, sel in (('c_nasal', (cc[:, 1] > 0.010) & (cc[:, 2] > 0.022) & (rad < 0.054)), ('c_chin', (cc[:, 1] < -0.010) & (cc[:, 2] > 0.020) & (rad < 0.054))):
            out.append(dict(type='mesh', name=nm, sdf=MeshSDF(V, Fo[sel]), V=V, F=Fo[sel], ghost=True))
    elif thing == 'laryngoscope':
        d = _load('laryngoscope_mac'); Mi = np.linalg.inv(GRIP_EMPTY); Vh, Fh = _union(d, ['handle'], Mi); Vb, Fb = _union(d, ['blade', 'lamp'], Mi)
        out = [dict(type='mesh', name='handle', sdf=MeshSDF(Vh, Fh), V=Vh, F=Fh, mat='steel'), dict(type='mesh', name='blade', sdf=MeshSDF(Vb, Fb), V=Vb, F=Fb, mat='steel')]
    elif thing == 'bag':
        d = _load('reservoir_bag_3l'); w = float(param or 0.0); V, F = _union(d, ['bag'], np.linalg.inv(SQUEEZE_EMPTY), add=d['bag.fill'] + w * d['bag.squeeze'])
        out = [dict(type='mesh', name='bag', sdf=MeshSDF(V, F, h=0.002), V=V, F=F, mat='dark')]
    elif thing == 'ett':
        E = ETT; R = E['od'] / 2 * MM
        out = [dict(type='cyl', name='tube', z0=E['shaft'][0] * MM, z1=E['shaft'][1] * MM, r=R, mat='glass'), dict(type='cyl', name='stem', z0=E['stem'][0] * MM, z1=E['stem'][1] * MM, r=E['stem'][2] * MM),
               dict(type='cyl', name='flange', z0=E['flange'][0] * MM, z1=E['flange'][1] * MM, r=E['flange'][2] * MM), dict(type='cyl', name='cone', z0=E['cone'][0] * MM, z1=E['cone'][1] * MM, r=E['cone'][2] * MM),
               dict(type='torus', name='stylet_loop', c=(0, 0, E['loop_c'] * MM), R=E['loop_R'] * MM, r=E['wire'] / 2 * MM, mat='label'), dict(type='cyl', name='stylet', z0=(E['loop_c'] + E['loop_R']) * MM, z1=0.001, r=E['wire'] / 2 * MM, mat='label')]
    elif thing == 'ett_mouth':
        # the tube as `ett`, with the stand-ins of ett_hold_left (HOLD): the face and nose, and (for the solve only) a keep-out round the shaft from above the pinch to the connector
        z = HOLD['z'] * MM; out = list(shapes('ett')) + [dict(type='ell', name='face', c=tuple(np.array(HOLD['face_c']) + (0, 0, z)), r=HOLD['face_r'], mat='jaw'), dict(type='ell', name='midface', c=tuple(np.array(HOLD['mid_c']) + (0, 0, z)), r=HOLD['mid_r'], mat='jaw'),
                                                       dict(type='capsule', name='nose', a=tuple(np.array(HOLD['nose_a']) + (0, 0, z)), b=tuple(np.array(HOLD['nose_b']) + (0, 0, z)), r=HOLD['nose_r'], mat='jaw')]
        if thick: out.append(dict(type='cyl', name='keepout', z0=-0.030, z1=z - HOLD['clear_to'] * MM, r=HOLD['clear_r'] * MM, ghost=True))
        _SH[(thing, bool(thick))] = out; return out
    else: raise KeyError(thing)
    _SH[key] = out; return out


def sdf(sh, p):
    t = sh['type']
    if t == 'mesh': return sh['sdf'](p)
    if t == 'capsule': return sd_capsule(p, sh['a'], sh['b'], sh['r'])
    if t == 'torus': return sd_torus_x(p, sh['c'], sh['R'], sh['r'])
    if t == 'ell': return sd_ellipsoid(p, sh['c'], sh['r'])
    raise KeyError(t)


# ---------------------------------------------------------------------------------------------- hand parts
def palm_set(rig):
    """The palm's skin: vertices that follow the wrist and metacarpal bones, on the palmar side, from the heel to the knuckles."""
    vs = np.concatenate([rig.vs_seg[b] for b in ('wrist', 'metacarpal1', 'metacarpal2', 'metacarpal3', 'metacarpal4')]); co = rig.co[vs, :3]
    return vs[(co[:, 1] < -0.013) & (co[:, 2] < -0.025) & (co[:, 2] > -0.092)]


FVARS = {1: (18, 19, 20, 21, 22), 2: (6, 7, 8, 9), 3: (10, 11, 12, 13), 4: (14, 15), 5: (16, 17)}


def key_of(rig, x, pr, param=None):
    gaps, T, W = pr.report(x, grip_apply); G = np.linalg.inv(W[rig.at['wrist']]) @ T
    k = {'q': {n: q for n, q in rig.local_quats().items() if n in HANDSET}, 'grip': [round(float(t), 6) for t in G.ravel()], 'gaps': gaps}
    if param is not None: k['param'] = round(float(param), 4)
    return k, gaps


def good(g): return g['least_anywhere'] >= CLEAR and all(0.0 <= v <= 0.8 for k_, v in g.items() if k_ != 'least_anywhere')


def bounds(turn, shift=0.06):
    """The solve's bounds, with the thing's turn from T0 limited to `turn` radians about each axis (so it cannot flip over)
    and its shift to `shift` m along each."""
    lo, hi = LO.copy(), HI.copy(); lo[3:6] = -turn; hi[3:6] = turn; lo[0:3] = -shift; hi[0:3] = shift; return lo, hi


def finger_miss(pr, x, n, labels):
    """How far finger n is from done (mm): inside anything by more than CLEAR allows, plus its contacts' distance from GAP."""
    W, P, Po, D, T = pr.measure(x, grip_apply); fv = pr.sub(pr.rig.vs[n]); m = max(0.0, CLEAR + 0.02 - D[:, fv].min() / MM)
    for label, vs, si, w, gap in pr.contacts:
        if label in labels: m += abs(D[si, vs].min() / MM - gap)
    return m


def refine(pr, x, by_finger, rounds=4, lo=LO, hi=HI, shakes=8, sigma=8.0):
    """Each finger alone to its contacts and clear of everything, then all together; until nothing is nearer than CLEAR. A
    finger still stuck (the contacts are not smooth: a projection can stall against a corner) is started again from a few
    nearby joint angles and the best answer kept."""
    rng = np.random.default_rng(7)
    for rnd in range(rounds):
        for n in (1, 2, 3, 4, 5): x = pr.project(x, grip_apply, n, tuple(by_finger.get(n, ())), FVARS[n], lo, hi, STEP)
        g = pr.report(x, grip_apply)[0]
        if good(g): break
        for n in (1, 2, 3, 4, 5):
            labels = tuple(by_finger.get(n, ())); best = (finger_miss(pr, x, n, labels), x)
            for k in range(shakes if best[0] > 0.02 else 0):
                y = best[1].copy(); v = list(FVARS[n]); y[v] = np.clip(y[v] + rng.normal(0, sigma, len(v)), lo[v] + 1e-6, hi[v] - 1e-6)
                y = pr.project(y, grip_apply, n, labels, FVARS[n], lo, hi, STEP); m = finger_miss(pr, y, n, labels)
                if m < best[0]: best = (m, y)
            x = best[1]
        g = pr.report(x, grip_apply)[0]
        if good(g): break
        x = pr.polish(x, grip_apply, lo, hi, STEP)
    return x


def build_problem(rig, thing, param, T0, contacts, terms):
    pr = AP.Problem(rig, thing, param, T0); by = {}
    for label, n, vs, shape, w in contacts:
        pr.contact(label, vs, shape, w)
        if n: by.setdefault(n, []).append(label)
    for t in terms: pr.extra.append(t)
    return pr, by


def seed_thing(pr, x, rounds=5, n=400, span=(0.025, 0.25), seed=1, rot_w=400.0, max_turn=0.6, max_shift=0.06, term_w=0.05):
    """Where the thing goes for the starting hand: a shrinking random search of its six coordinates (the hand's joints fixed)
    for the contacts nearest GAP, nothing inside, and the soft terms. The answer becomes the problem's T0."""
    rig = pr.rig; grip_apply(rig, x); W = rig.fk(); P = rig.skin(W, pr.idx); rng = np.random.default_rng(seed)
    def cost(y):
        T = pr.place(y); Ti = np.linalg.inv(T); Po = P @ Ti[:3, :3].T + Ti[:3, 3]; D = np.array([AP.sdf(s_, Po) for s_ in pr.sh])
        c = sum(w * (D[si, vs].min() / MM - gap) ** 2 for label, vs, si, w, gap in pr.contacts) + 4.0 * np.maximum(0, 0.2 - D.min(0) / MM).sum()
        for f in pr.extra: c += term_w * float(np.sum(np.square(f(pr, y, W, P, Po, D, T))))
        return c + rot_w * float(y[3:6].dot(y[3:6]))                  # turned far from T0 costs: the grip's sense (which end where) is T0's
    best = (cost(x), x.copy()); sp = np.array(span, float)
    for r in range(rounds):
        for k in range(n):
            y = best[1].copy(); y[0:3] += rng.normal(0, sp[0], 3); y[3:6] += rng.normal(0, sp[1], 3)
            if np.linalg.norm(y[3:6]) > max_turn or np.abs(y[0:3]).max() > max_shift: continue      # never far from T0: the grip's sense and place stay T0's
            c = cost(y)
            if c < best[0]: best = (c, y)
        sp *= 0.5
    pr.T0 = pr.place(best[1]); x = np.array(x, float).copy(); x[:6] = 0; return x


def solve_hold(rig, name, thing, T0, contacts, terms, x0, log, param=None, seed=None, thumb_seed=None, search=True, start=None, turn=1.2, shift=0.06, term_w=0.05, rounds=4, finish=0):
    """One key: contacts [(label, finger number or 0 for the palm, vertex set, shape name, weight)], soft terms, and a start.
    seed: a solved neighbor's unknowns (continuation: polish from it); otherwise the coarse thumb search and the full solve."""
    pr, by = build_problem(rig, thing, param, T0, contacts, terms); lo, hi = bounds(turn, shift)
    if seed is None:
        x = np.array(x0, float)
        if search: x = seed_thing(pr, x, seed=int(os.environ.get('ARM_AIRWAY_START', '1')) if start is None else start, max_turn=min(0.6, turn), max_shift=shift, term_w=term_w)
        if thumb_seed is not None: x = thumb_seed(pr, x)
        reg = np.array([8, 8, 8, 0.6, 0.6, 0.6] + [0.012] * 17, float); ref = x.copy(); ref[:6] = 0
        x = AP._solve(pr, x, ref, reg, lo=lo, hi=hi)
    else:
        x = pr.polish(np.array(seed, float), grip_apply, lo, hi, STEP, extra_w=1.0)
    x = refine(pr, x, by, rounds=rounds, lo=lo, hi=hi)
    for t in range(finish):                                    # still short: everything together with the soft terms nearly off, then the fingers shaken harder
        if good(pr.report(x, grip_apply)[0]): break
        x = pr.polish(x, grip_apply, lo, hi, STEP, extra_w=0.05); x = refine(pr, x, by, rounds=2, lo=lo, hi=hi, shakes=16, sigma=12.0)
    k, gaps = key_of(rig, x, pr, param)
    log('POSE %s %s%s gaps %s' % (name, rig.side, '' if param is None else ' param %.3f' % param, gaps)); (log('  WHY %s' % pr.why) if not good(gaps) else None)
    return x, k, gaps, pr.T0


def seed_thumb(target, shape, swing=(0, 95), abd=(-40, 40)):
    """A coarse search of the thumb's joints for its pad's middle near `target` (thing frame, m) and outside `shape`."""
    def f(pr, x):
        rig = pr.rig; ps = pr.sub(pad_set(rig, 1)[0]); si = pr.names.index(shape); best = None
        for sw in np.linspace(swing[0], swing[1], 8):
            for ab in np.linspace(abd[0], abd[1], 7):
                for ro in (0, 25, 50):
                    for mc in (-5, 20, 45):
                        y = x.copy(); y[18:23] = (sw, ab, ro, mc, 15); W, P, Po, Dm, T = pr.measure(y, grip_apply)
                        sc = np.linalg.norm(Po[ps].mean(0) - target) + 20 * np.maximum(0, 0.0003 - Dm[:, pr.sub(rig.vs[1])].min(0)).sum()
                        if best is None or sc < best[0]: best = (sc, y)
        return best[1]
    return f


def single(rig, thing, k):
    return {'side': rig.side, 'thing': thing, 'keys': [dict(k, i=0)]}


# ---------------------------------------------------------------------------------------------- the poses
def mask_ce(rig, log):
    """C-E grip (left hand, from the head of the bed). Mask +Z (away from the face) toward the back of the hand, mask +Y (the
    nose) toward the wrist, so the fingers run toward the chin; the patient's right (mask -X) on the thumb side. The connector
    stands in the C of the thumb and index; the hand's ulnar side hangs over the patient's left cheek to the jaw."""
    zm = rig.m((math.sin(math.radians(MASK_ROLL)), math.cos(math.radians(MASK_ROLL)), 0.0)); ym = np.array((0, 0, 1.0))       # mask Z: the back of the hand, rolled so the ulnar side hangs toward the face
    web = rig.m((0.048, -0.020, -0.078)); T0 = frame(web - zm * 0.074 - ym * 0.004, zm, ym)          # the connector's top in the thumb-index web
    pads = {n: pad_set(rig, n)[0] for n in range(1, 6)}
    contacts = [('thumb_mask', 1, pads[1], 'c_nasal', 1.5), ('index_mask', 2, rig.vs[2], 'c_chin', 1.0),
                ('middle_jaw', 3, rig.vs[3], 'jaw', 1.0), ('ring_jaw', 4, rig.vs[4], 'jaw', 1.0), ('little_jaw', 5, rig.vs[5], 'jaw', 1.0)]
    a, b = np.array(JAW['a']), np.array(JAW['b']); ab = b - a; L = np.linalg.norm(ab)
    def terms(pr, x, W, P, Po, D, T):
        out = []; c = {n: Po[pr.sub(pads[n])].mean(0) for n in range(1, 6)}
        # the C (its contacts are on the nasal and chin parts of the dome, c_nasal / c_chin): the pads' middles there too; the
        # palm and knuckles stay low at the side of the mask, so the E fingers reach the jaw
        out += [max(0.0, 0.010 - c[1][1]) / 0.002, max(0.0, c[2][1] + 0.008) / 0.002]
        for n in (1, 2): out += [max(0.0, 0.020 - c[n][2]) / 0.002, max(0.0, np.hypot(c[n][0], c[n][1] - 0.004) - 0.052) / 0.002]
        # the E: middle nearest the chin, then ring, then little toward the angle, a finger's width apart along the jaw
        t = {n: (Po[pr.sub(rig.vs_last[n])].mean(0) - a).dot(ab) / L for n in (3, 4, 5)}
        out += [max(0.0, t[3] + 0.012 - t[4]) / 0.003, max(0.0, t[4] + 0.012 - t[5]) / 0.003]
        return out
    x0 = [0, 0, 0, 0, 0, 0, 45, 40, 20, 0, 60, 60, 30, 0, 65, 65, 70, 65, 40, 20, 30, 10, 10]
    x, k, g, _ = solve_hold(rig, 'mask_ce', 'mask', T0, contacts, [terms], x0, log, turn=0.6, shift=0.08, term_w=1.0, rounds=10, finish=3, start=int(os.environ.get('ARM_AIRWAY_START', '3')))
    return single(rig, 'mask', k)


def laryngoscope_grip(rig, log):
    """Power grip (left hand): the handle across the palm toward the thumb, its end cap beyond the thumb and index, the hinge
    and blade below the little finger, the blade pointing the way the knuckles face."""
    a = rig.m((1.0, 0.0, -0.42)); a = a / np.linalg.norm(a); bl = np.array((0, 0, -1.0)); bl = bl - a * bl.dot(a); bl /= np.linalg.norm(bl)
    T0 = frame(rig.m((0.004, -0.038, -0.080)), bl, a)                                               # grip empty: Y up the handle, Z toward the blade
    pads = {n: pad_set(rig, n)[0] for n in range(1, 6)}; palm = palm_set(rig)
    # a 28 mm handle in a power grip touches the fingers' palmar sides along their length (the tips curl on past it toward
    # the palm), so a finger's contact is its nearest point anywhere; the thumb's is its last segment
    contacts = [('thumb_handle', 1, rig.vs_last[1], 'handle', 1.5)] + [('%s_handle' % nm, n, rig.vs[n], 'handle', 1.0) for n, nm in ((2, 'index'), (3, 'middle'), (4, 'ring'), (5, 'little'))] + [('palm_handle', 0, palm, 'handle', 1.0)]
    def terms(pr, x, W, P, Po, D, T):
        c = {n: Po[pr.sub(pads[n])].mean(0) for n in range(1, 6)}; pc = Po[pr.sub(palm)].mean(0)
        # low on the handle: the little finger's pad just above the neck (handle y 0.035 from the hinge = -0.027 here), the
        # index higher, the palm's middle near the grip empty
        return [max(0.0, -0.024 - c[5][1]) / 0.002, max(0.0, c[5][1] + 0.002 - c[2][1]) / 0.003, (pc[1] - 0.004) / 0.01]
    x0 = [0, 0, 0, 0, 0, 0, 70, 90, 40, 0, 72, 90, 40, 0, 75, 90, 78, 90, 60, -10, 40, 30, 20]
    x, k, g, _ = solve_hold(rig, 'laryngoscope_grip', 'laryngoscope', T0, contacts, [terms], x0, log)
    return single(rig, 'laryngoscope', k)


def bag_squeeze(rig, log):
    """Right hand over the bag: the bag's axis across the palm (neck toward the thumb side), palm on top, finger pads down the
    bag's -X side (the side the morph dents with four fingers), thumb pad on its +X side. Keys from squeeze weight 0 to 1."""
    T0 = frame(rig.m((-0.004, -0.098, -0.048)), (0, 0, 1.0), rig.m((1, 0, 0)))                      # squeeze_center: Z (bag +X, thumb side) = hand +Z, Y (to the neck) = thumb side
    pads = {n: pad_set(rig, n)[0] for n in range(1, 6)}; palm = palm_set(rig)
    contacts = [('thumb_bag', 1, pads[1], 'bag', 1.5)] + [('%s_bag' % nm, n, pads[n], 'bag', 1.0) for n, nm in ((2, 'index'), (3, 'middle'), (4, 'ring'), (5, 'little'))] + [('palm_bag', 0, palm, 'bag', 1.0)]
    def terms(pr, x, W, P, Po, D, T):
        c = {n: Po[pr.sub(pads[n])].mean(0) for n in range(1, 6)}
        # the hand over the bag: finger pads down its -X side toward the morph's finger dents (squeeze_center -Z), the thumb's
        # pad on the +X half (a thumb cannot reach the morph's thumb dent on the far +X side while the fingers are on -X: see
        # SOURCES.md); the fingers' middle over the dents' middle along the bag
        return [max(0.0, c[n][2] + 0.030) / 0.004 for n in (2, 3, 4, 5)] + [max(0.0, 0.005 - c[1][2]) / 0.004, (np.mean([c[n][1] for n in (2, 3, 4, 5)]) - 0.0) / 0.003]
    x0 = [0, 0, 0, 0, 0, 0, 40, 40, 20, 4, 40, 40, 20, 0, 40, 40, 40, 40, 50, 20, 20, 10, 10]
    ws = list(np.round(np.arange(0, 1.0 + 1e-9, BAG_STEP), 4)); keys = []; x = None; T = T0
    for i, w in enumerate(ws):
        xi, k, g, T = solve_hold(rig, 'bag_squeeze', 'bag', T, contacts, [terms], x0, log, param=w, seed=x, turn=0.5, shift=0.03)
        if x is not None and not good(g):                       # the continuation missed: the full solve, starting from the neighbor
            x2, k2, g2, T2 = solve_hold(rig, 'bag_squeeze', 'bag', T, contacts, [terms], x, log, param=w, search=False, turn=0.5, shift=0.03)
            if good(g2) or g2['least_anywhere'] > g['least_anywhere']: xi, k, g, T = x2, k2, g2, T2
        x = xi; keys.append(dict(k, i=i))
    return {'side': rig.side, 'thing': 'bag', 'param_name': 'squeeze_weight', 'keys': keys}


def ett_pencil(rig, log, name='ett_pencil', start=2):
    """Right hand, pencil (tripod) grip on the tube's shaft: thumb pad and index pad on it from opposite sides, the middle
    finger's last segment under it, the connector end back over the first web space, the patient end out past the fingertips."""
    at = rig.m((0.030, -0.045, -0.125)); ax = at - rig.m((0.050, 0.004, -0.075)); ax = ax / np.linalg.norm(ax); z_at = ETT['grip_z'] * MM     # from over the first web space down to the pads
    T0 = frame(at - ax * z_at, ax, rig.m((0, 1, 0)))
    pads = {n: pad_set(rig, n)[0] for n in (1, 2)}
    web = np.concatenate([rig.vs_seg['metacarpal1'], rig.vs_seg['finger1-1']])                       # the first web space, where a pencil rests
    contacts = [('thumb_tube', 1, pads[1], 'tube', 1.5), ('index_tube', 2, pads[2], 'tube', 1.0), ('middle_tube', 3, rig.vs_last[3], 'tube', 1.0), ('web_tube', 0, web, 'tube', 1.0)]
    def terms(pr, x, W, P, Po, D, T):
        ct = Po[pr.sub(pads[1])].mean(0); ci = Po[pr.sub(pads[2])].mean(0); ut = ct[:2] / (np.linalg.norm(ct[:2]) + 1e-9); ui = ci[:2] / (np.linalg.norm(ci[:2]) + 1e-9)
        return list((ut + ui) / 0.4) + [(ct[2] - z_at) / 0.004, (ci[2] - z_at) / 0.004, max(0.0, 0.6 + T[2, 2]) / 0.05]       # thumb and index across the shaft from each other, at grip_z; the patient end out past the fingertips
    x0 = [0, 0, 0, 0, 0, 0, 35, 40, 15, 0, 45, 55, 25, 0, 65, 75, 70, 75, 45, 0, 25, 15, 10]
    x, k, g, _ = solve_hold(rig, name, 'ett', T0, contacts, [terms], x0, log, start=start)
    return single(rig, 'ett', k)


# The face round the tube, for ett_hold_left only: ENGINEERING STAND-INS, not anatomy and not a patient model (the patients'
# heads are not part of this solve). Frame: the tube's frame moved to the place the hand pinches (HOLD['z'] along the shaft):
# +X the patient's left, +Y toward the chin, +Z down the tube into the mouth. An ellipsoid for the lips, chin and cheeks and a
# capsule for the nose, fitted (2 Dec 2026) to one figure of the game as it lies intubated on the table (D. Hensley, bay 1;
# tube 21.6 cm at the teeth, held 10 mm outside the lips; the figure's skin within about 3 mm of the ellipsoid from the upper
# lip to under the chin, between the cheeks; a second ellipsoid, `mid`, for the cheekbones and eyes; within about 6 mm over
# the face). They keep the hand out of the face and give the fingers something to lie toward.
HOLD = dict(z=110.0, face_c=(0.0096, -0.0278, 0.1130), face_r=(0.0655, 0.1300, 0.0992), mid_c=(0.0146, -0.1000, 0.0561), mid_r=(0.0654, 0.1278, 0.0571), nose_a=(0.014, -0.032, 0.008), nose_b=(0.016, -0.058, -0.010), nose_r=0.013,
            fingers=(-0.42, 0.89, 0.14), back=(0.62, -0.10, -0.78), clear_r=17.0, clear_to=14.0)


def ett_hold_left(rig, log):
    """LEFT hand steadying the tube where it leaves the mouth, from the head of the bed: its own grip (not ett_pencil mirrored).
    The tube stands ACROSS the hand: thumb pad and index pad on opposite sides of the shaft, pinching it HOLD['z'] from the
    connector's end (in the game: about 10 mm outside the lips). The hand comes from the operator's side: the fingers run from
    beside the patient's left cheek toward the chin (HOLD['fingers'], tube frame: mostly +Y, a little toward the tube), and
    the hand is turned out, part way between palm-down and thumb-up (HOLD['back']: the back of the hand up and to the
    patient's left), so the forearm leaves toward the head of the bed and the operator's left shoulder instead of across
    the neck and chest (the owner's direction, 2 Dec 2026). The other three fingers are loosely curled toward the chin and
    cheek stand-in, clear of the shaft. No part of the hand is within HOLD['clear_r'] mm of the tube's axis from
    HOLD['clear_to'] mm above the pinch to the connector (a keep-out in the solve), so the shaft outside the mouth and the
    connector stay clear. The pilot line is not in the solve.
    Where the hand lies is an ENGINEERING ASSUMPTION that needs faculty review; the face is a stand-in (HOLD above)."""
    assert rig.side == 'L'; z_at = HOLD['z'] * MM
    F = np.array(HOLD['fingers']); F /= np.linalg.norm(F); B = np.array(HOLD['back']); B = B - F * B.dot(F); B /= np.linalg.norm(B)      # tube frame: the way the fingers run, and the back of the hand (up, out of the mouth)
    Rh = np.c_[np.cross(B, -F), B, -F]                                                               # the hand's axes in the tube's frame (columns: thumb side, back of the hand, toward the wrist)
    pinch = np.array((0.036, -0.050, -0.112))                                                        # hand frame: between the thumb's and the index finger's pads when they meet
    T0 = np.eye(4); T0[:3, :3] = Rh.T; T0[:3, 3] = pinch - Rh.T @ np.array((0, 0, z_at))
    pads = {n: pad_set(rig, n)[0] for n in range(1, 6)}
    contacts = [('thumb_tube', 1, pads[1], 'tube', 1.5), ('index_tube', 2, pads[2], 'tube', 1.0)]
    def face(p): return min(float(sd_ellipsoid(p[None], np.array(HOLD[k + '_c']) + (0, 0, z_at), np.array(HOLD[k + '_r']))[0]) for k in ('face', 'mid'))
    def terms(pr, x, W, P, Po, D, T):
        c = {n: Po[pr.sub(pads[n])].mean(0) for n in range(1, 6)}; ut = c[1][:2] / (np.linalg.norm(c[1][:2]) + 1e-9); ui = c[2][:2] / (np.linalg.norm(c[2][:2]) + 1e-9)
        out = list((ut + ui) / 0.3) + [(c[1][2] - z_at) / 0.003, (c[2][2] - z_at) / 0.003]         # thumb and index across the shaft from each other, at the pinch
        out += list((-T[2, :3] - F) / 0.12) + list((T[1, :3] - B) / 0.25)                           # the hand lies as described: fingers from the left cheek toward the tube, back of the hand up
        for n in (3, 4, 5):                                                                         # the other fingers: clear of the shaft, lying near the chin and cheek stand-in
            out += [max(0.0, 0.016 - np.hypot(c[n][0], c[n][1])) / 0.003, (face(c[n]) - 0.007) / 0.005]
        out += list((np.asarray(x[10:13]) - (45, 50, 25)) / 60) + list((np.asarray(x[14:18]) - (55, 60, 60, 60)) / 60)      # and loosely curled, not held out straight
        return out
    #     thing pose          index           middle          ring    little   thumb
    x0 = [0, 0, 0, 0, 0, 0, 50, 35, 15, 0, 45, 50, 25, 0, 55, 60, 60, 60, 55, 0, 25, 15, 15]
    x, k, g, _ = solve_hold(rig, 'ett_hold_left', 'ett_mouth', T0, contacts, [terms], x0, log, thumb_seed=seed_thumb(np.array((-0.006, -0.007, z_at)), 'tube'), turn=0.5, shift=0.04, term_w=1.0, rounds=4, finish=1,
                            start=int(os.environ.get('ARM_AIRWAY_START', '1')))
    return single(rig, 'ett', k)


JOBS = {'mask_ce': ('L', mask_ce), 'laryngoscope_grip': ('L', laryngoscope_grip), 'bag_squeeze': ('R', bag_squeeze), 'ett_pencil': ('R', ett_pencil), 'ett_hold_left': ('L', ett_hold_left)}
