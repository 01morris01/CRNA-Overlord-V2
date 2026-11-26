"""arm_rig.py: a numpy copy of one arm's rig (bones, rest frames, skin weights) so poses can be solved against the SKINNED
GLOVE SURFACE instead of capsules. Linear blend skinning with at most four weights a vertex, the same as three.js uses, so
a distance measured here is the distance the browser draws (up to the mesh compression's 0.05 mm steps).

Frames: everything is in the armature's own space ("arm space"), which build_arms.py makes the hand frame at rest: origin at
the wrist joint, -Z toward the fingertips, +Y out of the back of the hand, thumb on +X (left) / -X (right).
Joint conventions are those of tools/props/airway/hands_pose.py (degrees): fingers 2..5: mcp, pip, dip flexion and spread;
thumb: swing, abd, roll, mcp, ip."""
import math
import numpy as np

CHAIN = {n: ['finger%d-%d' % (n, j) for j in (1, 2, 3)] for n in range(1, 6)}
ARM = ['upperarm01', 'upperarm02', 'lowerarm01', 'lowerarm02', 'wrist']


def rot(axis, deg):
    a = np.asarray(axis, float); a = a / (np.linalg.norm(a) + 1e-12); t = math.radians(deg); c, s = math.cos(t), math.sin(t); x, y, z = a
    return np.array([[c + x * x * (1 - c), x * y * (1 - c) - z * s, x * z * (1 - c) + y * s], [y * x * (1 - c) + z * s, c + y * y * (1 - c), y * z * (1 - c) - x * s], [z * x * (1 - c) - y * s, z * y * (1 - c) + x * s, c + z * z * (1 - c)]])


def quat(R):
    """3x3 -> (x, y, z, w), the order three.js uses."""
    t = R[0, 0] + R[1, 1] + R[2, 2]
    if t > 0: s = math.sqrt(t + 1) * 2; q = ((R[2, 1] - R[1, 2]) / s, (R[0, 2] - R[2, 0]) / s, (R[1, 0] - R[0, 1]) / s, s / 4)
    elif R[0, 0] > R[1, 1] and R[0, 0] > R[2, 2]: s = math.sqrt(1 + R[0, 0] - R[1, 1] - R[2, 2]) * 2; q = (s / 4, (R[0, 1] + R[1, 0]) / s, (R[0, 2] + R[2, 0]) / s, (R[2, 1] - R[1, 2]) / s)
    elif R[1, 1] > R[2, 2]: s = math.sqrt(1 + R[1, 1] - R[0, 0] - R[2, 2]) * 2; q = ((R[0, 1] + R[1, 0]) / s, s / 4, (R[1, 2] + R[2, 1]) / s, (R[0, 2] - R[2, 0]) / s)
    else: s = math.sqrt(1 + R[2, 2] - R[0, 0] - R[1, 1]) * 2; q = ((R[0, 2] + R[2, 0]) / s, (R[1, 2] + R[2, 1]) / s, s / 4, (R[1, 0] - R[0, 1]) / s)
    return [round(float(v), 6) for v in q]


class Rig:
    def __init__(self, names, parents, rest, tails, co, widx, wval, side):
        """names: bone names without the side suffix, parents first. rest: (B, 4, 4) rest matrices in arm space. co: (N, 3) rest
        vertices. widx / wval: (N, 4) bone indices and weights."""
        self.names, self.parents, self.side, self.s = names, parents, side, (1.0 if side == 'L' else -1.0)
        self.at = {n: i for i, n in enumerate(names)}; self.rest = rest; self.rest_inv = np.linalg.inv(rest)
        self.local = np.array([rest[i] if p < 0 else np.linalg.inv(rest[p]) @ rest[i] for i, p in enumerate(parents)])
        self.dirs = {n: (tails[i] - rest[i][:3, 3]) / np.linalg.norm(tails[i] - rest[i][:3, 3]) for i, n in enumerate(names)}
        self.co = np.c_[co, np.ones(len(co))]; self.widx, self.wval = widx, wval
        dom = widx[np.arange(len(co)), wval.argmax(1)]
        self.vs = {n: np.where(np.isin(dom, [self.at[b] for b in CHAIN[n]]))[0] for n in range(1, 6)}       # vertices of each finger
        self.vs_last = {n: np.where(dom == self.at[CHAIN[n][2]])[0] for n in range(1, 6)}                    # of its last segment
        self.vs_seg = {b: np.where(dom == self.at[b])[0] for b in names}
        self.vs_hand = np.where(np.isin(dom, [self.at[b] for b in names if b.startswith('finger') or b.startswith('metacarpal') or b == 'wrist']))[0]
        self.R = {}                                                                                           # per-bone local rotations (3x3) of the pose being set

    # ---- joints (hands_pose.py conventions)
    def m(self, v): return np.array([v[0] * self.s, v[1], v[2]], float)

    def flex_axis(self, n):
        d = self.dirs[n]; a = np.cross([0, 1, 0], d)
        if n.startswith('finger1'):
            z = self.rest[self.at[n]][:3, 2]; a = z if z.dot(a) >= 0 else -z
        return a / np.linalg.norm(a)

    def _rot(self, n, axis_arm, deg):
        B = self.rest[self.at[n]][:3, :3]; self.R[n] = self.R.get(n, np.eye(3)) @ rot(B.T @ np.asarray(axis_arm, float), deg)

    def clear(self): self.R = {}

    def set_finger(self, n, mcp=0, pip=0, dip=0, spread=0):
        c = CHAIN[n]
        for k in c: self.R.pop(k, None)
        if spread: self._rot(c[0], (0, -self.s, 0), spread * (1 if n == 2 else -1 if n in (4, 5) else 0.3))
        self._rot(c[0], self.flex_axis(c[0]), mcp); self._rot(c[1], self.flex_axis(c[1]), pip); self._rot(c[2], self.flex_axis(c[2]), dip)

    def set_finger_abs(self, n, mcp=0, pip=0, dip=0, spread=0):
        """As set_finger but spread is the same sign for every finger: + toward the thumb."""
        c = CHAIN[n]
        for k in c: self.R.pop(k, None)
        if spread: self._rot(c[0], (0, -self.s, 0), spread)
        self._rot(c[0], self.flex_axis(c[0]), mcp); self._rot(c[1], self.flex_axis(c[1]), pip); self._rot(c[2], self.flex_axis(c[2]), dip)

    def set_thumb(self, swing=0, abd=0, roll=0, mcp=0, ip=0):
        for k in CHAIN[1]: self.R.pop(k, None)
        self._rot('finger1-1', (0, 0, -self.s), swing); self._rot('finger1-1', (0, -self.s, 0), abd); self._rot('finger1-1', self.dirs['finger1-1'], roll * self.s)
        self._rot('finger1-2', self.flex_axis('finger1-2'), mcp); self._rot('finger1-3', self.flex_axis('finger1-3'), ip)

    # ---- forward kinematics and skinning
    def fk(self):
        W = np.empty_like(self.rest)
        for i, p in enumerate(self.parents):
            L = self.local[i]
            R = self.R.get(self.names[i])
            if R is not None: L = L.copy(); L[:3, :3] = L[:3, :3] @ R
            W[i] = L if p < 0 else W[p] @ L
        return W

    def skin(self, W, idx=None):
        """Skinned positions (arm space) of the vertices idx (all when None)."""
        S = W @ self.rest_inv                                             # (B, 4, 4)
        co = self.co if idx is None else self.co[idx]; wi = self.widx if idx is None else self.widx[idx]; wv = self.wval if idx is None else self.wval[idx]
        out = np.zeros((len(co), 3))
        for k in range(4):
            Mk = S[wi[:, k]]                                              # (n, 4, 4)
            out += wv[:, k:k + 1] * np.einsum('nij,nj->ni', Mk[:, :3, :], co)
        return out

    def local_quats(self):
        """Every bone's local rotation as glTF stores it (rest relative to the parent, then the pose), (x, y, z, w)."""
        out = {}
        for i, n in enumerate(self.names):
            L = self.local[i][:3, :3]
            if n in self.R: L = L @ self.R[n]
            out[n] = quat(L)
        return out


# ---------------------------------------------------------------------------------------------- shapes (object frame, meters)
def sd_cyl(p, z0, z1, r, c=(0.0, 0.0)):
    """Capped cylinder about the Z axis through (c) from z0 to z1."""
    d = np.hypot(p[:, 0] - c[0], p[:, 1] - c[1]) - r; h = np.abs(p[:, 2] - (z0 + z1) / 2) - (z1 - z0) / 2
    return np.minimum(np.maximum(d, h), 0) + np.hypot(np.maximum(d, 0), np.maximum(h, 0))


def sd_box(p, c, half, rnd=0.0):
    q = np.abs(p - np.asarray(c)) - (np.asarray(half) - rnd)
    return np.linalg.norm(np.maximum(q, 0), axis=1) + np.minimum(q.max(1), 0) - rnd


def sd_plate(p, a, b, n, zc, half):
    """A plate whose outline is the superellipse |x/a|^n + |y/b|^n = 1 (the finger flange as build_syringes.py makes it), between
    zc - half and zc + half. In-plane distance is first order (value / gradient), exact enough within a few mm of the edge."""
    x = np.abs(p[:, 0]) / a; y = np.abs(p[:, 1]) / b; F = x ** n + y ** n; g = np.hypot(n * x ** (n - 1) / a, n * y ** (n - 1) / b) + 1e-9
    inner = np.minimum(a, b) * (F ** (1.0 / n) - 1.0)                        # well inside or far outside: a scaled radius
    dp = np.where(np.abs(F - 1.0) < 0.6, (F - 1.0) / g, inner); dz = np.abs(p[:, 2] - zc) - half
    return np.minimum(np.maximum(dp, dz), 0) + np.hypot(np.maximum(dp, 0), np.maximum(dz, 0))


def from_blender(ao, ob, side):
    """Read a Rig from a Blender armature object and its skinned mesh (weights limited to four and normalized here)."""
    bones = list(ao.data.bones); names = [b.name[:-2] for b in bones]; at = {b.name: i for i, b in enumerate(bones)}
    parents = [at[b.parent.name] if b.parent else -1 for b in bones]
    rest = np.array([np.array(b.matrix_local) for b in bones]); tails = np.array([b.tail_local[:] for b in bones])
    gi = {g.index: at[g.name] for g in ob.vertex_groups if g.name in at}
    N = len(ob.data.vertices); co = np.array([v.co[:] for v in ob.data.vertices]); widx = np.zeros((N, 4), int); wval = np.zeros((N, 4))
    for v in ob.data.vertices:
        ws = sorted(((g.weight, gi[g.group]) for g in v.groups if g.group in gi and g.weight > 0), reverse=True)[:4]
        t = sum(w for w, _ in ws) or 1.0
        for k, (w, b) in enumerate(ws): widx[v.index, k] = b; wval[v.index, k] = w / t
    return Rig(names, parents, rest, tails, co, widx, wval, side)
