"""arm_poses.py: the poses for the syringe task, solved against the skinned glove surface (arm_rig.py) and the real sizes of
the things held (tools/props/airway/specs.py). Every contact named below is brought to GAP mm from the surface, and no vertex
of the hand may be nearer than CLEAR mm to (or inside) any part of the thing: the solve fails loudly otherwise.

Right hand (the pushing hand):
  push_<size>   the injection grip: the barrel between the index and middle fingers, their palm sides on the front face of
                the finger flange, the thumb's pad on the rear face of the thumb press. One key per plunger position.
  draw_<size>   the same fingers; the thumb's tip is under the rim of the thumb press (on its front face) and pushes the
                plunger back out as the syringe fills. One key per plunger position.
Left hand (the holding hand):
  vial          thumb against index and middle round the body of a 20R vial (30 mm), neck toward the little-finger side.
  valve         thumb against index on the needle-free connector's ribbed collar (9.4 mm).
  label_carry   thumb and index pads on the two faces of the label's free end.
  label_press   thumb pad on the label on the barrel, index and middle behind the barrel.
  rest_L / rest_R  a relaxed hand, for entering and leaving.

A key holds: param (m: flange center to the rear face of the thumb press, for syringe poses), q (each hand bone's local
rotation as the glTF node stores it), grip (the thing's frame in the WRIST BONE's frame, row-major 4x4) and gaps (mm)."""
import os, sys, math
import numpy as np
sys.path.append(os.path.expanduser('~/Developer/overlord-asset-sources/people/pydeps'))
from scipy.optimize import least_squares
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, os.path.join(os.path.dirname(HERE), 'airway'))
import specs
from arm_rig import rot, sd_cyl, sd_box, sd_plate, CHAIN

MM = 0.001
KEY_MM = 1.25
THUMB_GAP = 0.45                 # mm: the thumb on the thumb press stands a little farther off, so blending between keys never puts it inside
GAP, CLEAR = 0.30, 0.05          # mm: where a touching surface is put; the least any other vertex may be from the thing
VIAL = dict(d=30.0, h=55.0, body_h=35.0, neck_d=20.0, cap_h=10.0)       # ISO 8362-1 20R (see SOURCES.md)
VALVE = dict(r=4.6, collar=(10.0, 13.0), length=15.55, tail=47.2)       # the connector and the Luer piece behind it, as build_iv.py makes them (mm): one rigid piece to where the line joins
LABEL = dict(w=38.0, h=14.0, t=0.15)                                    # the user-applied label (mm)


# ---------------------------------------------------------------------------------------------- what is held, as shapes
def syringe_dims(key):
    s = specs.SYRINGES[key]; ft = s['flange'][2]; tt = 1.8
    d0 = 11.5 + tt - ft / 2                                              # empty: flange center to the rear face of the thumb press (mm), as build_syringes.py makes it
    return dict(R=s['od'] / 2, fw=s['flange'][0], fd=s['flange'][1], ft=ft, th=s['thumb'] / 2, tt=tt, ribw=s['id'] - 1.0, ribt=s['rod_rib'], d0=d0, per_ml=s['mm_per_ml'], ml=s['ml'],
                barrel=s['scale_len'] + s['extra'] + 3.0)


def shapes(thing, param=None, thick=False):
    """Primitive shapes of a held thing in its own frame (meters). Syringe: the `flange` anchor's frame (origin on the axis at
    the flange's middle, +Z to the tip, flange wings along X). Vial: origin at the middle of its height, +Z to the stopper.
    Valve: the `port` frame (origin at the septum, +Z into the valve). Label: its middle, X along its length, Z its normal."""
    if thing.startswith('syringe_'):
        D = syringe_dims(thing[8:]); d = param / MM
        return [dict(type='cyl', name='barrel', z0=D['ft'] / 2 * MM, z1=D['barrel'] * MM, r=D['R'] * MM, mat='glass'),
                (dict(type='plate', name='flange', a=D['fw'] / 2 * MM, b=D['fd'] / 2 * MM, n=2.8, zc=(D['ft'] / 2 - 5.0) * MM, half=5.0 * MM) if thick else      # for the solve: a slab with the same front face and outline, so a finger is pushed to the front of the flange and never left astride it
                 dict(type='plate', name='flange', a=D['fw'] / 2 * MM, b=D['fd'] / 2 * MM, n=2.8, zc=0.0, half=D['ft'] / 2 * MM)),
                dict(type='cyl', name='press', z0=-d * MM, z1=(-d + D['tt']) * MM, r=D['th'] * MM),
                dict(type='cyl', name='rodfoot', z0=(-d + D['tt']) * MM, z1=(-d + D['tt'] + 4.0) * MM, r=D['ribw'] / 2 * 0.75 * MM),
                dict(type='box', name='rib1', c=(0, 0, (-d + D['tt']) / 2 * MM), half=(D['ribw'] / 2 * MM, D['ribt'] / 2 * MM, (d - D['tt']) / 2 * MM), rnd=0),
                dict(type='box', name='rib2', c=(0, 0, (-d + D['tt']) / 2 * MM), half=(D['ribt'] / 2 * MM, D['ribw'] / 2 * MM, (d - D['tt']) / 2 * MM), rnd=0)]
    if thing == 'vial':
        h = VIAL['h'] / 2
        return ([dict(type='cyl', name='keepout', z0=(h + 14.0) * MM, z1=(h + 150.0) * MM, r=13.5 * MM, ghost=True)] if thick else []) + [      # the syringe that docks on the adapter, and the hand on it
                dict(type='cyl', name='adapter', z0=h * MM, z1=(h + 16.5) * MM, r=12.0 * MM),dict(type='cyl', name='body', z0=-h * MM, z1=(-h + VIAL['body_h']) * MM, r=VIAL['d'] / 2 * MM, mat='glass'),
                dict(type='cyl', name='neck', z0=(-h + VIAL['body_h']) * MM, z1=(h - VIAL['cap_h']) * MM, r=8.5 * MM, mat='glass'),
                dict(type='cyl', name='cap', z0=(h - VIAL['cap_h']) * MM, z1=h * MM, r=10.4 * MM)]
    if thing == 'valve':
        return ([dict(type='cyl', name='keepout', z0=-0.150, z1=-0.0125, r=13.5 * MM, ghost=True), dict(type='cyl', name='keepout2', z0=-0.0125, z1=0.0, r=5.6 * MM, ghost=True)] if thick else []) + [dict(type='cyl', name='collar', z0=0.0, z1=VALVE['length'] * MM, r=VALVE['r'] * MM), dict(type='cyl', name='luer', z0=VALVE['length'] * MM, z1=VALVE['tail'] * MM, r=3.4 * MM)]
    if thing == 'label':
        return [dict(type='box', name='sheet', c=(0, 0, 0), half=(LABEL['w'] / 2 * MM, LABEL['h'] / 2 * MM, LABEL['t'] / 2 * MM), rnd=0, mat='label')]
    if thing.startswith('barrel_'):
        D = syringe_dims(thing[7:]); return [dict(type='cyl', name='barrel', z0=-0.03, z1=0.03, r=D['R'] * MM + 0.00012, mat='label')]      # the labeled part of a barrel: its axis is Z, the label faces -Y
    if thing in AIRWAY_THINGS:
        import arm_airway; return arm_airway.shapes(thing, param, thick)                     # the airway items (arm_airway.py)
    return []


AIRWAY_THINGS = ('mask', 'laryngoscope', 'bag', 'ett', 'ett_mouth')


def sdf(sh, p):
    if sh['type'] in ('mesh', 'capsule', 'torus', 'ell'):
        import arm_airway; return arm_airway.sdf(sh, p)
    if sh['type'] == 'cyl': return sd_cyl(p, sh['z0'], sh['z1'], sh['r'], sh.get('c', (0, 0)))
    if sh['type'] == 'plate': return sd_plate(p, sh['a'], sh['b'], sh['n'], sh['zc'], sh['half'])
    return sd_box(p, sh['c'], sh['half'], sh.get('rnd', 0))


def frame(o, z, y):
    z = np.asarray(z, float); z = z / np.linalg.norm(z); y = np.asarray(y, float); y = y - z * y.dot(z); y = y / np.linalg.norm(y); x = np.cross(y, z)
    M = np.eye(4); M[:3, 0], M[:3, 1], M[:3, 2], M[:3, 3] = x, y, z, o; return M


def rotvec(v):
    a = np.linalg.norm(v); return np.eye(3) if a < 1e-12 else rot(v / a, math.degrees(a))


# ---------------------------------------------------------------------------------------------- the solve
class Problem:
    """Unknowns with bounds; residuals from contacts (to GAP), clearance of every hand vertex from every shape, and comfort."""
    def __init__(self, rig, thing, param, T0):
        self.rig, self.thing, self.param, self.T0 = rig, thing, param, T0; self.sh = shapes(thing, param, thick=True); self.true = shapes(thing, param); self.names = [s['name'] for s in self.sh]
        self.idx = rig.vs_hand; self.pos = {int(v): i for i, v in enumerate(self.idx)}; self.contacts = []; self.extra = []; self.thumb_terms = None

    def sub(self, vs): return np.array([self.pos[int(v)] for v in vs if int(v) in self.pos])

    def contact(self, label, vs, shape, w=1.0, gap=None): self.contacts.append((label, self.sub(vs), self.names.index(shape), w, GAP if gap is None else gap))

    def place(self, x):
        T = self.T0.copy(); T[:3, 3] = T[:3, 3] + x[0:3]; T[:3, :3] = T[:3, :3] @ rotvec(x[3:6]); return T

    def measure(self, x, apply, true=False):
        apply(self.rig, x); W = self.rig.fk(); P = self.rig.skin(W, self.idx); T = self.place(x); Ti = np.linalg.inv(T)
        Po = P @ Ti[:3, :3].T + Ti[:3, 3]; D = np.array([sdf(s, Po) for s in (self.true if true else self.sh)])           # (shapes, verts), meters
        return W, P, Po, D, T

    def residuals(self, x, apply, x0, reg):
        W, P, Po, D, T = self.measure(x, apply); r = []
        for label, vs, si, w, gap in self.contacts: r.append(w * (D[si, vs].min() / MM - gap) / 0.2)
        pen = np.maximum(0, (GAP * 0.6) - D.min(0) / MM)                                          # every vertex clear of every shape
        for n in range(1, 6): r.append(np.sqrt((pen[self.sub(self.rig.vs[n])] ** 2).sum()) / 0.2)
        r.append(np.sqrt((pen ** 2).sum()) / 0.3)
        for f in self.extra: r.extend(f(self, x, W, P, Po, D, T))
        r.extend((x - x0) * reg)
        return np.array(r, float)

    def solve(self, apply, x0, lo, hi, reg, scale):
        best = None
        for start in (x0,):
            res = least_squares(self.residuals, np.clip(start, lo + 1e-9, hi - 1e-9), bounds=(lo, hi), args=(apply, x0, reg), x_scale=scale, diff_step=None, max_nfev=220, ftol=1e-10, xtol=1e-10, gtol=1e-10)
            if best is None or res.cost < best.cost: best = res
        return best.x

    def finger_residuals(self, x, apply, n, labels, x0, reg):
        """One finger alone, exactly: its contacts at GAP and none of its vertices nearer than that to anything."""
        W, P, Po, D, T = self.measure(x, apply); r = []
        if n == 1 and self.thumb_terms is not None: r.extend(self.thumb_terms(self, x, W, P, Po, D, T))
        for label, vs, si, w, gap in self.contacts:
            if label in labels: r.append((D[si, vs].min() / MM - gap) / 0.004)
        fv = self.sub(self.rig.vs[n])
        Dm = D[:, fv].copy(); pen = np.maximum(0, GAP - 0.02 - Dm.min(0) / MM); r.append(np.sqrt((pen ** 2).sum()) / 0.004)
        r.extend((x - x0) * reg); return np.array(r, float)

    def project(self, x, apply, n, labels, var, lo, hi, step, reg_w=0.01):
        x0 = x.copy(); var = list(var)
        def f(y):
            z = x0.copy(); z[var] = y; reg = np.zeros(len(x0)); reg[var] = reg_w; return self.finger_residuals(z, apply, n, labels, x0, reg)
        def jac(y):
            r0 = f(y); J = np.empty((len(r0), len(y)))
            for k in range(len(y)):
                h = step[var[k]] if y[k] + step[var[k]] < hi[var[k]] else -step[var[k]]; z = y.copy(); z[k] += h; J[:, k] = (f(z) - r0) / h
            return J
        y = np.clip(x0[var], lo[var] + 1e-6, hi[var] - 1e-6)
        for it in range(3):
            res = least_squares(f, y, jac=jac, bounds=(lo[var], hi[var]), max_nfev=60, ftol=1e-13, xtol=1e-13, gtol=1e-13); y = np.clip(res.x, lo[var] + 1e-6, hi[var] - 1e-6)
        out = x0.copy(); out[var] = res.x; return out

    def polish(self, x, apply, lo, hi, step, extra_w=0.2):
        """All unknowns together, exactly: every contact at GAP, nothing nearer than that anywhere, moving as little as possible."""
        x0 = x.copy()
        def f(y):
            W, P, Po, D, T = self.measure(y, apply); r = [(D[si, vs].min() / MM - gap) / 0.004 for label, vs, si, w, gap in self.contacts]
            pen = np.maximum(0, GAP - 0.02 - D.min(0) / MM); r.append(np.sqrt((pen ** 2).sum()) / 0.004)
            for g in self.extra: r.extend(extra_w * np.asarray(g(self, y, W, P, Po, D, T), float))
            r.extend((y - x0) / step * 0.002); return np.array(r, float)
        def jac(y):
            r0 = f(y); J = np.empty((len(r0), len(y)))
            for k in range(len(y)):
                h = step[k] if y[k] + step[k] < hi[k] else -step[k]; z = y.copy(); z[k] += h; J[:, k] = (f(z) - r0) / h
            return J
        y = np.clip(x0, lo + 1e-6, hi - 1e-6)
        for it in range(2): y = np.clip(least_squares(f, y, jac=jac, bounds=(lo, hi), max_nfev=50, ftol=1e-13, xtol=1e-13, gtol=1e-13).x, lo + 1e-6, hi - 1e-6)
        return y

    def report(self, x, apply):
        W, P, Po, D, T = self.measure(x, apply, true=True); tn = [t['name'] for t in self.true]; gaps = {label: round(float(D[tn.index(self.names[si]), vs].min() / MM), 3) for label, vs, si, w, gap in self.contacts}
        gaps['least_anywhere'] = round(float(D.min() / MM), 3)
        groups = {('finger%d' % n): self.sub(self.rig.vs[n]) for n in range(1, 6)}; groups['palm'] = self.sub(np.setdiff1d(self.idx, np.concatenate([self.rig.vs[n] for n in range(1, 6)])))
        self.why = {g: {tn[k]: round(float(D[k, vs].min() / MM), 2) for k in range(len(self.true)) if D[k, vs].min() / MM < 1.0} for g, vs in groups.items()}
        return gaps, T, W


def palmar_dir(rig, n):
    """Which way finger n's pad faces at rest (arm space): -Y for the fingers; for the thumb, the side that faces the index finger."""
    b = CHAIN[n][2]; d = rig.dirs[b]; a = rig.flex_axis(b); p = np.cross(a, d); p /= np.linalg.norm(p)
    if n == 1:
        to_index = rig.co[rig.vs_seg['finger2-2'], :3].mean(0) - rig.co[rig.vs_seg[b], :3].mean(0); to_index -= d * to_index.dot(d)
        p = to_index / np.linalg.norm(to_index); p0 = np.cross(a, d); log_sign = float(np.dot(p0 / np.linalg.norm(p0), p)); rig.thumb_pad_vs_flex = round(log_sign, 3)
    elif p[1] > 0: p = -p
    return p


def pad_set(rig, n, lo=0.25, hi=0.85, frac=0.5):
    """The vertices of finger n's pad: the palm side of its last segment."""
    b = CHAIN[n][2]; i = rig.at[b]; h = rig.rest[i][:3, 3]; d = rig.dirs[b]; vs = rig.vs_seg[b]; co = rig.co[vs, :3] - h; along = co @ d; L = along.max()
    palmar = palmar_dir(rig, n); side = co @ palmar
    return vs[(along > lo * L) & (along < hi * L) & (side > frac * side.max())], palmar


def tip_set(rig, n, lo=0.55):
    b = CHAIN[n][2]; i = rig.at[b]; h = rig.rest[i][:3, 3]; d = rig.dirs[b]; vs = rig.vs_seg[b]; co = rig.co[vs, :3] - h; along = co @ d
    return vs[(along > lo * along.max()) & (co @ palmar_dir(rig, n) > 0)]


# ---- the injection grip --------------------------------------------------------------------------------------------------
#        0..5 thing pose | 6..9 index mcp pip dip spread | 10..13 middle | 14,15 ring mcp pip | 16,17 little | 18..22 thumb swing abd roll mcp ip
LO = np.array([-.06, -.06, -.06, -1.2, -1.2, -1.2, 5, 0, 0, -8, 5, 0, 0, -22, 20, 10, 20, 10, -10, -45, -20, -15, -15], float)
HI = np.array([.06, .06, .06, 1.2, 1.2, 1.2, 95, 105, 60, 22, 95, 105, 60, 8, 100, 105, 100, 105, 100, 45, 70, 55, 75], float)
SC = np.array([.004] * 3 + [.05] * 3 + [4.0] * 17, float)


def grip_apply(rig, x):
    rig.clear(); rig.set_finger_abs(2, x[6], x[7], x[8], x[9]); rig.set_finger_abs(3, x[10], x[11], x[12], x[13])
    rig.set_finger_abs(4, x[14], x[15], x[15] * 0.5, -4); rig.set_finger_abs(5, x[16], x[17], x[17] * 0.5, -8)
    rig.set_thumb(x[18], x[19], x[20], x[21], x[22])


def thumb_seed(pr, x, pad, palmar, d, D, mode):
    """Put the thumb on the right side of the press before the joint solve: a coarse search of its joints for the pad's middle
    on the axis just behind the rear face (push) or under the rim on the front face (draw)."""
    rig = pr.rig; ps = pr.sub(pad); i3 = rig.at['finger1-3']; tgt = np.array([0, 0, -d - 0.004]) if mode == 'push' else None; best = None
    def score(th):
        y = x.copy(); y[18:23] = th; W, P, Po, Dm, T = pr.measure(y, grip_apply); c = Po[ps].mean(0); ax = (np.linalg.inv(T)[:3, :3] @ (W[i3][:3, :3] @ rig.rest[i3][:3, :3].T) @ palmar)
        pen = np.maximum(0, 0.0003 - Dm[:, pr.sub(rig.vs[1])].min(0)).sum()
        if mode == 'push': return np.linalg.norm(c - tgt) + 0.01 * (1 - ax[2]) + 20 * pen
        r = np.hypot(c[0], c[1]); return abs(c[2] - (-d + D['tt'] * MM + 0.006)) + abs(r - (D['th'] * MM + 0.002)) * 0.6 + 0.004 * (1 + ax[2]) + 20 * pen
    cur = score(x[18:23])
    for sw in np.linspace(0, 95, 9):
        for ab in np.linspace(-40, 40, 7):
            for ro in (0, 30, 60):
                for mc in (-10, 15, 40):
                    for ip in (-10, 20, 50):
                        sc_ = score((sw, ab, ro, mc, ip))
                        if best is None or sc_ < best[0]: best = (sc_, (sw, ab, ro, mc, ip))
    if best[0] < cur - 0.002: x = x.copy(); x[18:23] = best[1]
    return x


def solve_syringe(rig, size, mode, log):
    """Keys over the plunger's travel for one syringe size. mode: 'push' (thumb pad on the rear of the press) or 'draw' (thumb
    tip under the rim of the press, on its front face)."""
    D = syringe_dims(size); thing = 'syringe_' + size; s = rig.s
    axis = np.array([0.0, -0.12, -1.0]); P0 = rig.m((0.0205, -0.034, -0.092)); T0 = frame(P0, axis, (0, 1, 0))      # where hands_poses.syringe_hold put it: barrel out between the index and middle fingers
    pad, palmar = pad_set(rig, 1); tip = tip_set(rig, 1); log('THUMB pad direction against cross(flex axis, bone): %s; pad verts %d' % (rig.thumb_pad_vs_flex, len(pad)))
    x = np.array([0, 0, 0, 0, 0, 0, 62, 48, 22, 9, 62, 48, 22, -9, 78, 85, 82, 85, 55, -5, 30, 15, 15], float); comfort = x.copy()
    nk = int(math.ceil(D['ml'] * D['per_ml'] / KEY_MM)) + 1; vols = list(np.linspace(0, D['ml'], nk)); keys = []; prev = None      # a key every KEY_MM of plunger travel: straight blending between keys then stays within about 0.1 mm of contact
    order = sorted(range(len(vols)), key=lambda i: abs(i - len(vols) // 2))             # from the middle of the stroke outward: the most ordinary grip first
    sol = {}; done = {}
    def solve_key(vi, seed, x=x, full=False):
        v = vols[vi]; d = (D['d0'] + v * D['per_ml']) * MM; pr = Problem(rig, thing, d, T0)
        prev = seed
        if prev is not None: x = prev.copy()
        pr.contact('index_barrel', rig.vs[2], 'barrel'); pr.contact('index_flange', rig.vs[2], 'flange'); pr.contact('middle_barrel', rig.vs[3], 'barrel'); pr.contact('middle_flange', rig.vs[3], 'flange')
        pr.contact('thumb_press', pad if mode == 'push' else tip, 'press', 1.5, THUMB_GAP)
        def terms(pr_, x_, W, P, Po, Dm, T, D=D, d=d):
            out = []; fi = pr_.names.index('flange')
            for n in (2, 3):                                           # each finger meets the flange on its FRONT face (the tip side)
                vs = pr_.sub(rig.vs[n]); k = vs[Dm[fi, vs].argmin()]; out.append(max(0.0, D['ft'] / 2 * MM - Po[k, 2]) / 0.0002)
            a = Po[pr_.sub(rig.vs[2])][:, 0].mean(); b = Po[pr_.sub(rig.vs[3])][:, 0].mean(); out.append(max(0.0, 0.02 - abs(a - b)) / 0.001)       # one each side of the barrel
            return out
        def thumb_terms(pr_, x_, W, P, Po, Dm, T, D=D, d=d):
            pi = pr_.names.index('press'); ps = pr_.sub(pad); c = Po[ps].mean(0); i3 = rig.at['finger1-3']; ax = (W[i3][:3, :3] @ rig.rest[i3][:3, :3].T) @ palmar; nz = (np.linalg.inv(T)[:3, :3] @ ax)[2]
            if mode == 'push':                                         # the pad's nearest point is ON the rear face, well inside its rim, and the pad faces along the push
                k = ps[Dm[pi, ps].argmin()]; rk = np.hypot(Po[k, 0], Po[k, 1])
                return [max(0.0, rk - (D['th'] - 2.5) * MM) / 0.0004, np.hypot(c[0], c[1]) / 0.004, (1 - nz) / 0.15, max(0.0, Po[ps][:, 2].max() + d) / 0.0002]
            ts = pr_.sub(tip); k = ts[Dm[pi, ts].argmin()]; return [max(0.0, (-d + D['tt'] * MM) - Po[k, 2]) / 0.0002, (1 + nz) / 0.4]      # draw: the tip meets the press on its front face
        pr.extra.append(terms); pr.extra.append(thumb_terms); pr.thumb_terms = thumb_terms
        if prev is None or full:
            x = thumb_seed(pr, x, pad, palmar, d, D, mode)
            reg = np.array([8, 8, 8, 0.6, 0.6, 0.6] + [0.012] * 17, float); ref = comfort.copy(); ref[:6] = x[:6] if prev is not None else 0
            if prev is not None: ref[6:18] = prev[6:18]; reg[6:18] = 0.03                               # the fingers keep their place on the flange from key to key
            x = _solve(pr, x, ref, reg)
        else: x = pr.polish(x, grip_apply, LO, HI, STEP, extra_w=1.0)       # from a neighboring key: everything together first, so the hand opens as the plunger comes back instead of the thumb sliding to the rim
        for rnd in range(3):
            x = pr.project(x, grip_apply, 2, ('index_barrel', 'index_flange'), (6, 7, 8, 9), LO, HI, STEP)
            x = pr.project(x, grip_apply, 3, ('middle_barrel', 'middle_flange'), (10, 11, 12, 13), LO, HI, STEP)
            x = pr.project(x, grip_apply, 1, ('thumb_press',), (18, 19, 20, 21, 22), LO, HI, STEP)
            x = pr.project(x, grip_apply, 4, (), (14, 15), LO, HI, STEP); x = pr.project(x, grip_apply, 5, (), (16, 17), LO, HI, STEP)
            if pr.report(x, grip_apply)[0]['least_anywhere'] >= CLEAR: break
            x = pr.polish(x, grip_apply, LO, HI, STEP)
        gaps, T, W = pr.report(x, grip_apply)
        Wr = W[rig.at['wrist']]; G = np.linalg.inv(Wr) @ T
        return x.copy(), gaps, {'i': vi, 'param': round(d, 6), 'mL': round(float(v), 3), 'q': {n: q for n, q in rig.local_quats().items() if n in HANDSET}, 'grip': [round(float(t), 6) for t in G.ravel()], 'gaps': gaps}, pr.why
    def good(g): return g['least_anywhere'] >= CLEAR and all(0.0 <= v <= 0.8 for k_, v in g.items() if k_ != 'least_anywhere')
    for vi in order:
        near = min(sol, key=lambda j: abs(j - vi)) if sol else None
        xk, gaps, key, why = solve_key(vi, sol[near] if near is not None else None)
        if not good(gaps) and near is not None:                       # the quick continuation from the neighbor missed: the whole solve from it
            x2, g2, k2, w2 = solve_key(vi, sol[near], full=True)
            if g2['least_anywhere'] > gaps['least_anywhere'] or good(g2): xk, gaps, key, why = x2, g2, k2, w2
        if not good(gaps):                                            # try again from each solved neighbor in turn, nearest first
            for j in sorted(sol, key=lambda j: abs(j - vi))[1:4]:
                x2, g2, k2, w2 = solve_key(vi, sol[j])
                if g2['least_anywhere'] > gaps['least_anywhere'] or (good(g2) and not good(gaps)): xk, gaps, key, why = x2, g2, k2, w2
                if good(gaps): break
        sol[vi] = xk; done[vi] = key
        log('POSE %s_%s %s mL %.1f d %.1f mm gaps %s' % (mode, size, rig.side, vols[vi], key['param'] / MM, gaps)); (log('  WHY %s' % why) if not good(gaps) else None)
    for vi in [i for i in range(len(vols)) if not good(done[i]['gaps'])]:      # last: a key that still misses is solved from the finished keys either side of it
        for j in [vi - 1, vi + 1]:
            if j in sol and good(done[j]['gaps']):
                x2, g2, k2, w2 = solve_key(vi, sol[j])
                if g2['least_anywhere'] > done[vi]['gaps']['least_anywhere']: sol[vi] = x2; done[vi] = k2; log('POSE %s_%s %s mL %.1f AGAIN gaps %s' % (mode, size, rig.side, vols[vi], g2))
    keys = [done[i] for i in sorted(done)]
    keys.sort(key=lambda k: k['i'])
    return {'side': rig.side, 'thing': thing, 'param_name': 'flange_to_press_m', 'keys': keys}


STEP = np.array([2e-5] * 3 + [5e-4] * 3 + [0.05] * 17, float)


def _solve(pr, x, ref, reg, apply=None, lo=None, hi=None, sc=None, step=None):
    apply = apply or grip_apply; lo = LO if lo is None else lo; hi = HI if hi is None else hi; sc = SC if sc is None else sc; step = STEP if step is None else step
    f = lambda y: pr.residuals(y, apply, ref, reg)
    def jac(y):
        r0 = f(y); J = np.empty((len(r0), len(y)))
        for k in range(len(y)):
            h = step[k] if y[k] + step[k] < hi[k] else -step[k]; z = y.copy(); z[k] += h; J[:, k] = (f(z) - r0) / h
        return J
    best = None
    for it in range(3):                                                 # restarts from the last answer: the nearest-vertex contacts are not smooth
        res = least_squares(f, np.clip(x, lo + 1e-6, hi - 1e-6), jac=jac, bounds=(lo, hi), x_scale=sc, max_nfev=120, ftol=1e-12, xtol=1e-12, gtol=1e-12)
        x = res.x
        if best is None or res.cost < best.cost - 1e-9: best = res
        else: break
    return best.x


HANDSET = ['wrist'] + ['metacarpal%d' % i for i in range(1, 5)] + ['finger%d-%d' % (i, j) for i in range(1, 6) for j in range(1, 4)]


# ---- opposition grips on a round thing or a sheet (the holding hand) ----------------------------------------------------------
def solve_pinch(rig, name, thing, T0, on, x0, log, fingers=(2, 3), z_at=None, thumb_dir=None, sheet=False, sheet_at=None):
    """Thumb pad against finger pads on `on` (a shape of `thing`). T0: the thing's frame in arm space to start from.
    z_at: where along the thing's Z the pads should sit (m). thumb_dir: the thing-frame direction (x, y) the thumb's pad should be on."""
    pr = Problem(rig, thing, None, T0); pads = {n: pad_set(rig, n)[0] for n in (1,) + tuple(fingers)}; palm1 = pad_set(rig, 1)[1]
    pr.contact('thumb', rig.vs_last[1], on, 1.5)
    for n in fingers: pr.contact({2: 'index', 3: 'middle'}[n], rig.vs[n], on)
    def terms(pr_, x_, W, P, Po, Dm, T):
        out = []; ct = Po[pr_.sub(pads[1])].mean(0); cf = np.mean([Po[pr_.sub(pads[n])].mean(0) for n in fingers], 0)
        if sheet: out += [(ct[0] - cf[0]) / 0.002, (ct[1] - cf[1]) / 0.002, max(0.0, -ct[2]) / 0.0005, max(0.0, cf[2]) / 0.0005]            # thumb above the sheet, finger below, facing each other
        if sheet and sheet_at is not None: out += [(ct[0] - sheet_at[0]) / 0.003, (ct[1] - sheet_at[1]) / 0.002]                                # where on the sheet it is held (m): toward one long edge, so the other edge is free to go on first
        else:
            ut = ct[:2] / (np.linalg.norm(ct[:2]) + 1e-9); uf = cf[:2] / (np.linalg.norm(cf[:2]) + 1e-9); out += list((ut + uf) / 0.25)        # opposite sides
            if thumb_dir is not None: out += list((ut - np.asarray(thumb_dir)) / 0.2)
        if z_at is not None: out += [(ct[2] - z_at) / 0.003, (cf[2] - z_at) / 0.003]
        return out
    pr.extra.append(terms)
    x = np.array(x0, float)
    # seed the thumb: its pad's middle onto the thing
    ps = pr.sub(pads[1]); best = None; si = pr.names.index(on)
    for sw in np.linspace(10, 90, 7):
        for ab in np.linspace(-35, 35, 6):
            for mc in (-5, 20, 45):
                y = x.copy(); y[18:23] = (sw, ab, 20, mc, 15); W, P, Po, Dm, T = pr.measure(y, grip_apply)
                sc_ = abs(sdf(pr.sh[si], Po[ps].mean(0)[None])[0] - 0.004) + 20 * np.maximum(0, 0.0003 - Dm[:, pr.sub(rig.vs[1])].min(0)).sum() + 0.3 * np.linalg.norm(terms(pr, y, W, P, Po, Dm, T)) * 0.001
                if best is None or sc_ < best[0]: best = (sc_, y)
    x = best[1]; reg = np.array([8, 8, 8, 0.6, 0.6, 0.6] + [0.012] * 17, float); ref = x.copy(); ref[:6] = 0
    x = _solve(pr, x, ref, reg)
    for rnd in range(3):
        x = pr.project(x, grip_apply, 1, ('thumb',), (18, 19, 20, 21, 22), LO, HI, STEP)
        if 2 in fingers: x = pr.project(x, grip_apply, 2, ('index',), (6, 7, 8, 9), LO, HI, STEP)
        if 3 in fingers: x = pr.project(x, grip_apply, 3, ('middle',), (10, 11, 12, 13), LO, HI, STEP)
        else: x = pr.project(x, grip_apply, 3, (), (10, 11, 12, 13), LO, HI, STEP)
        x = pr.project(x, grip_apply, 4, (), (14, 15), LO, HI, STEP); x = pr.project(x, grip_apply, 5, (), (16, 17), LO, HI, STEP)
        if pr.report(x, grip_apply)[0]['least_anywhere'] >= CLEAR: break
        x = pr.polish(x, grip_apply, LO, HI, STEP)
    gaps, T, W = pr.report(x, grip_apply); G = np.linalg.inv(W[rig.at['wrist']]) @ T
    log('POSE %s %s gaps %s' % (name, rig.side, gaps)); (log('  WHY %s' % pr.why) if gaps['least_anywhere'] < CLEAR else None)
    return {'side': rig.side, 'thing': thing, 'keys': [{'i': 0, 'q': {n: q for n, q in rig.local_quats().items() if n in HANDSET}, 'grip': [round(float(t), 6) for t in G.ravel()], 'gaps': gaps}]}


def carry_frame(rig):
    """Where the label is carried: its face between the thumb's and the index finger's pads (normal about along the pinch), its
    length along the hand's side-to-side axis, the same way the barrel lies in label_press, so going from carrying to pressing
    asks little of the wrist."""
    z = rig.m((0.35, -0.9, 0.25)); z = z / np.linalg.norm(z); x = -rig.m((1, 0, 0)); return frame(rig.m((0.040, -0.058, -0.128)), z, np.cross(z, x))


def rest_pose(rig):
    rig.clear()
    for n, (a, b, c) in {2: (14, 22, 12), 3: (18, 28, 14), 4: (22, 32, 16), 5: (26, 36, 18)}.items(): rig.set_finger(n, a, b, c, spread=2)
    rig.set_thumb(swing=14, abd=4, roll=8, mcp=10, ip=12)
    return {'side': rig.side, 'thing': None, 'keys': [{'i': 0, 'q': {n: q for n, q in rig.local_quats().items() if n in HANDSET}, 'grip': None, 'gaps': {}}]}


def solve_all(rigs, only=None, log=print):
    poses = {}; L, R = rigs['L'], rigs['R']
    #            thing pose      index           middle           ring    little   thumb
    pinch0 = [0, 0, 0, 0, 0, 0, 34, 44, 22, 3, 40, 50, 24, -3, 58, 70, 62, 72, 45, 0, 20, 15, 15]
    def lat(rig, o, toward_thumb):                                  # a frame whose Z runs along the hand's side-to-side axis: toward the thumb side or away from it
        return frame(rig.m(o), rig.m((1, 0, 0)) * (1 if toward_thumb else -1), (0, 1, 0))
    jobs = []
    for size in ('20ml', '10ml', '5ml', '3ml'):
        jobs.append(('push_' + size, lambda size=size: solve_syringe(R, size, 'push', log)))
        jobs.append(('draw_' + size, lambda size=size: solve_syringe(R, size, 'draw', log)))
        jobs.append(('label_press_' + size, lambda size=size: solve_pinch(L, 'label_press_' + size, 'barrel_' + size, lat(L, (0.030, -0.060, -0.110), False), 'barrel', pinch0, log, fingers=(2, 3), z_at=0.0, thumb_dir=(0, -1))))
    jobs += [('vial', lambda: solve_pinch(L, 'vial', 'vial', lat(L, (0.030, -0.066, -0.112), False), 'body', pinch0, log, fingers=(2, 3), z_at=-0.010)),
             ('valve', lambda: solve_pinch(L, 'valve', 'valve', lat(L, (0.034, -0.056, -0.108), False), 'collar', pinch0, log, fingers=(2,), z_at=0.0115)),
             ('label_carry', lambda: solve_pinch(L, 'label_carry', 'label', carry_frame(L), 'sheet', pinch0, log, fingers=(2,), sheet=True, sheet_at=(0.0, 0.0035))),
             ('rest_L', lambda: rest_pose(L)), ('rest_R', lambda: rest_pose(R))]
    import arm_airway                                               # the airway poses (added 1 Dec 2026): mask_ce, laryngoscope_grip, bag_squeeze, ett_pencil
    jobs += [(n, lambda side=side, fn=fn: fn(rigs[side], log)) for n, (side, fn) in arm_airway.JOBS.items()]
    for name, fn in jobs:
        if only and name not in only: continue
        try: poses[name] = fn()
        except Exception as e:
            import traceback; traceback.print_exc(); log('POSE %s FAILED %r' % (name, e))
    return {'poses': poses, 'contact_gap_mm': GAP, 'clearance_mm': CLEAR}
