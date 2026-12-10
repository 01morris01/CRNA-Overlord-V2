"""xr_wrap_measure.py: does a DRAWN hand WRAP a handle? (9 Dec 2026, pilot/x4-wrap). Shared by xr_grip_check.py, xr_seat_check.py and xr_grips2_check.py.

Why it exists: until 9 Dec the checks measured only the distance of each drawn FINGERTIP to the instrument's surface. A hand whose four fingers lie straight across one face of the handle, only the tips touching, and whose palm is
open and turned away, passes that (the owner's rejection of the x3 pictures: "the glove hovers open-fingered over the laryngoscope handle"). A hand that holds a cylinder handle wraps it: the handle lies across the palm, every finger curls
round it so that the middle and the distal phalanx lie ON the surface on the side away from the palm, the fingertip points back round it, and the thumb closes over from the other side or lies along it.

What is measured (all from the DRAWN glove's joints and radii, and the held thing's own triangles; no code shared with the solver in js/xr_grips.js):
  for each of the four fingers
    mid, dist   gap in mm of the middle phalanx and of the distal phalanx (midpoint of the bone, bone radius = 0.95 of the smaller joint radius, as the glove is drawn) to the thing's surface:  -2 <= gap <= 4
    flex        the sum of the three joint angles (metacarpal to proximal, proximal to middle, middle to distal, distal to tip), degrees:  >= 120
    pad         the angle round the thing's axis between the direction to the palm contact (the nearest point of the drawn palm's filling to the axis) and the direction to the fingertip, degrees:  >= 140  (it was 150 until 10 Dec 2026, when the fingers were stopped from fanning out along the handle: measured since, 142 to 180) (pads on the far side of the axis from the palm)
  the thumb     its tip within 5 mm of the surface OR of the index finger (gap of the tip's sphere to the index finger's joints and bones).
"""
LIM = {"gap_hi": 4.6, "gap_lo": -2.0, "flex": 120.0, "pad": 140.0, "thumb": 5.0}
FINGERS = ["index-finger", "middle-finger", "ring-finger", "pinky-finger"]

# a JS function expression: (T, xh, slot, dmin, G, U) => result. T: three; xh: __ovxr.xrHands; dmin(p): distance of a point to the held thing's surface (metres); G, U: a point on the thing's real axis and its unit direction (Vector3).
WRAP_JS = """((T, xh, slot, dmin, G, U) => {
  const F = ['index-finger', 'middle-finger', 'ring-finger', 'pinky-finger'], nm = (f) => ['metacarpal', 'phalanx-proximal', 'phalanx-intermediate', 'phalanx-distal', 'tip'].map((j) => f + '-' + j);
  const pos = (n) => { const p = xh.drawnJoint(slot, n); return p ? new T.Vector3(...p) : null; }, rad = (n) => xh.drawnJointRadius(slot, n), perp = (v) => v.clone().sub(U.clone().multiplyScalar(v.dot(U))), ang = (a, b) => Math.acos(Math.max(-1, Math.min(1, a.clone().normalize().dot(b.clone().normalize())))) * 180 / Math.PI;
  let pdir = null; const pm = xh.drawnPalm(slot); if (pm && pm.visible) { const M = new T.Matrix4().fromArray(pm.matrix); let best = 1e9;
    for (let i = 1; i < 14; i++) for (let j = 0; j < 24; j++) { const th = Math.PI * i / 14, ph = 2 * Math.PI * j / 24, q = new T.Vector3(Math.sin(th) * Math.cos(ph), Math.cos(th), Math.sin(th) * Math.sin(ph)).applyMatrix4(M).sub(G), t = q.dot(U); if (Math.abs(t) > 0.06) continue; const pp = perp(q), l = pp.length(); if (l < best) { best = l; pdir = pp.clone().normalize(); } } }
  const out = { fingers: {}, palmDir: pdir ? pdir.toArray() : null };
  for (const f of F) { const n = nm(f), P = n.map(pos), R = n.map(rad); if (P.some((p) => !p)) { out.fingers[f] = null; continue; }
    const bone = (a, b) => (dmin(P[a].clone().add(P[b]).multiplyScalar(0.5)) - Math.min(R[a], R[b]) * 0.95) * 1000, b = [1, 2, 3, 4].map((k) => P[k].clone().sub(P[k - 1]));
    out.fingers[f] = { mid: bone(2, 3), dist: bone(3, 4), prox: bone(1, 2), flex: ang(b[0], b[1]) + ang(b[1], b[2]) + ang(b[2], b[3]), pad: pdir ? ang(perp(P[4].clone().sub(G)), pdir) : null, tip: (dmin(P[4]) - R[4]) * 1000 }; }
  const tt = pos('thumb-tip'), tr = rad('thumb-tip'); let toIdx = 1e9; if (tt) { const ip = nm('index-finger').slice(1).map((k) => [pos(k), rad(k)]); const pts = ip.slice(); for (let k = 0; k + 1 < ip.length; k++) pts.push([ip[k][0].clone().add(ip[k + 1][0]).multiplyScalar(0.5), Math.min(ip[k][1], ip[k + 1][1]) * 0.95]); for (const [p, r] of pts) if (p) toIdx = Math.min(toIdx, (tt.distanceTo(p) - r - tr) * 1000); }
  out.thumb = { surface: tt ? (dmin(tt) - tr) * 1000 : null, index: toIdx }; return out; })"""


def judge(w, lim=LIM):
    """The wrap verdict for one measured hand (the result of WRAP_JS): (ok, [reasons], summary). A missing palm or finger fails."""
    bad = []; s = {}
    if w.get("palmDir") is None: bad.append("no palm contact direction (the drawn palm was not found)")
    for f in FINGERS:
        m = w["fingers"].get(f)
        if not m: bad.append(f"{f}: joints missing"); continue
        s[f] = {k: (None if m[k] is None else round(m[k], 1)) for k in ("mid", "dist", "flex", "pad")}
        for k in ("mid", "dist"):
            if m[k] > lim["gap_hi"]: bad.append(f"{f} {k} phalanx {m[k]:+.1f} mm off the surface (limit {lim['gap_hi']})")
            if m[k] < lim["gap_lo"]: bad.append(f"{f} {k} phalanx {m[k]:+.1f} mm inside the surface (limit {-lim['gap_lo']})")
        if m["flex"] < lim["flex"]: bad.append(f"{f} total flexion {m['flex']:.0f} deg (needs {lim['flex']:.0f})")
        if m["pad"] is None or m["pad"] < lim["pad"]: bad.append(f"{f} fingertip {None if m['pad'] is None else round(m['pad'])} deg round the axis from the palm (needs {lim['pad']:.0f})")
    t = w.get("thumb") or {}
    if t.get("surface") is None or (abs(t["surface"]) > lim["thumb"] and t.get("index", 99) > lim["thumb"]): bad.append(f"thumb tip {t.get('surface')} mm from the surface and {t.get('index')} mm from the index finger (needs {lim['thumb']})")
    s["thumb"] = {k: (None if v is None else round(v, 1)) for k, v in t.items()}
    return (not bad, bad, s)

# the head only, put at EYE and turned to look at TGT (room coordinates); for the end-on view along a handle's axis: eye = grip point + axis * distance
LOOKEYE = """async ([eye, tgt]) => { const T = await import('three'), x = __ovxr, d = __iwer, e = new T.Vector3(...eye), t = new T.Vector3(...tgt);
  const qr = new T.Quaternion().setFromRotationMatrix(new T.Matrix4().lookAt(e, t, new T.Vector3(0, 1, 0))), qd = new T.Quaternion(...x.rigQuaternion()).invert().multiply(qr), pd = x.toDevice(e.toArray()), hd = x.deviceHead();
  d.position.set(pd[0] + d.position.x - hd[0], pd[1] + d.position.y - hd[1], pd[2] + d.position.z - hd[2]); d.quaternion.set(qd.x, qd.y, qd.z, qd.w); }"""


def end_on(an, dist=0.17, sign=1):
    """Eye and target for a picture looking ALONG a held handle's axis (an = gripState anchor {g, u}): the eye is on the axis, dist metres from the grip point, on the side sign (+1 or -1) of it."""
    g, u = an["g"], an["u"]; n = (u[0] ** 2 + u[1] ** 2 + u[2] ** 2) ** 0.5
    return [[g[i] + sign * dist * u[i] / n for i in range(3)], list(g)]


def ring(an, dist=0.13, steps=4):
    """Eyes ON A RING round a held handle (square to its axis, dist metres from the grip point), for the side views: (name, eye, target) for steps angles; the picture to keep is the one with a clear line."""
    import math
    g, u = an["g"], an["u"]; n = math.sqrt(sum(x * x for x in u)); u = [x / n for x in u]; up = [0, 1, 0] if abs(u[1]) < 0.9 else [1, 0, 0]
    a = [u[1] * up[2] - u[2] * up[1], u[2] * up[0] - u[0] * up[2], u[0] * up[1] - u[1] * up[0]]; m = math.sqrt(sum(x * x for x in a)); a = [x / m for x in a]
    b = [u[1] * a[2] - u[2] * a[1], u[2] * a[0] - u[0] * a[2], u[0] * a[1] - u[1] * a[0]]
    return [(f"ring{k}", [g[i] + dist * (math.cos(2 * math.pi * k / steps) * a[i] + math.sin(2 * math.pi * k / steps) * b[i]) for i in range(3)], list(g)) for k in range(steps)]
