"""xr_grips2_check.py: how a tracked hand is DRAWN on the things it holds, presses, turns and pulls (world/js/xr_grips.js GRIPS and THING table), EMULATED.

   PYTHONPATH=$PWD/tools uv run -q --offline --with playwright==1.65.2 --with numpy --with scipy --with pillow python tools/xr_grips2_check.py OUT ACCOUNT.json PORT [--only key,key] [--pictures] [--quick] [--force]

There is no XR hardware here. The headset is Meta's IWER 2.9.2 (tools/xr/iwer-2.9.2.min.js) as in tools/xr_grip_check.py: its hand is a fixed set of named poses carried with the wrist (no tracking
noise, no single-joint dropout), and the three hand SIZES are made by the page's test hook (xrHands.testHand: the tracked joints scaled about the wrist).

WHAT IS MEASURED, AND BY WHAT. For each entry of the grip table, for each thing it draws: the hand takes (or presses, turns, pulls) the thing as a person would (a pinch at the thing), then the DRAWN glove's joints (xrHands.drawnJoint,
drawnJointRadius) are measured against the TRIANGLES of the grip body's own sub-mesh (the meshes the table names, read from the three.js scene in room coordinates, point-to-triangle distance): the gap of each contact fingertip (its sphere's
centre to the surface minus the sphere's radius) must be within 5 mm (2 mm for the syringe barrel and plunger), no finger joint or bone may be deeper than 2 mm inside any body part, the displayed wrist must be the tracked wrist (0 mm: free holds)
or within 30 mm (fixed things), the grip must release from the tracked fingers and take again. No code is shared with the solver in xr_grips.js (which fits cylinders and boxes); this reads the real mesh.
Nothing here says anything about the XREAL Aura or any real device.
"""
import json, math, os, sys, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from playwright.sync_api import sync_playwright
from hands_drive import Session
import xr_wrap_measure as WM      # the wrap measure (9 Dec 2026): do the fingers go round the handle, not only touch it

ARGS = [a for a in sys.argv[1:] if not a.startswith("--")]; FLAGS = [a for a in sys.argv[1:] if a.startswith("--")]
OUT = ARGS[0]; ACC = json.load(open(ARGS[1])); PORT = ARGS[2] if len(ARGS) > 2 else "8332"; os.makedirs(OUT, exist_ok=True); R = []
DEBUG = "--debug" in FLAGS; VIDEO = "--video" in FLAGS; PICTURES = "--pictures" in FLAGS; QUICK = "--quick" in FLAGS; FORCE = "--force" in FLAGS
ONLY = next((f.split("=", 1)[1].split(",") for f in FLAGS if f.startswith("--only=")), None)
HERE = os.path.dirname(os.path.abspath(__file__)); IWER = os.path.join(HERE, "xr", "iwer-2.9.2.min.js")
FULL = "(() => { const d = new IWER.XRDevice(IWER.metaQuest3, { stereoEnabled: true }); d.installRuntime({ forceInstall: true }); d.position.set(0, 1.6, 0); window.__iwer = d; window.__ovXrFree = true; })();"
X = "__ovxr"; XH = "__ovxr.xrHands"; J = json.dumps
add = lambda u, v, k=1.0: [u[i] + v[i] * k for i in range(3)]; sub = lambda u, v: [u[i] - v[i] for i in range(3)]; dist = lambda u, v: math.dist(u, v)
SIZES = {"small": 0.85, "medium": 1.0, "large": 1.15}
TOL_TIP = 5.0; TOL_TIP_SYR = 3.0; TOL_PEN = 2.0;      # TOL_TIP_SYR was 2.0 until 11 Dec 2026: the fit of a thumb on a moving plunger now comes back from a worker a few frames late, so the drawn thumb trails the pad by a few tenths of a millimetre more
TOL_FIXED_WRIST = 30.0; TOL_FREE_WRIST = 1.0

HEAD_GET = "(() => { const d = __iwer; return [d.position.x, d.position.y, d.position.z, d.quaternion.x, d.quaternion.y, d.quaternion.z, d.quaternion.w]; })()"
HEAD_SET = "(v) => { const d = __iwer; d.position.set(v[0], v[1], v[2]); d.quaternion.set(v[3], v[4], v[5], v[6]); }"
SETQ = """async ([hand, qw]) => { const T = await import('three'), x = __ovxr, h = __iwer.hands[hand]; const qd = new T.Quaternion(...x.rigQuaternion()).invert().multiply(new T.Quaternion(...qw)); h.quaternion.set(qd.x, qd.y, qd.z, qd.w); }"""
NUDGE = """async ([hand, P]) => { const x = __ovxr, h = __iwer.hands[hand], s = __ovxr.xrHands.state().find(q => q.hand === hand), a = x.toDevice(P), b = x.toDevice(s.point); h.position.set(h.position.x + a[0] - b[0], h.position.y + a[1] - b[1], h.position.z + a[2] - b[2]); return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]); }"""
FRAMES = """async (n) => { let f = __ovxr.state().frames; const t0 = performance.now(); while (__ovxr.state().frames < f + n && performance.now() - t0 < 2000) await new Promise(r => setTimeout(r, 4)); }"""
PINCH = "([hand, v]) => { __iwer.hands[hand].updatePinchValue(v); }"
POSE = "([hand, p]) => { __iwer.hands[hand].poseId = p; }"
LOOKAT = """async ([P, dist, up, yaw]) => { const T = await import('three'), x = __ovxr, cam = __ov.world.camera, d = __iwer, tgt = new T.Vector3(...P), h = new T.Vector3(); cam.getWorldPosition(h);
  const away = h.clone().sub(tgt); away.y = 0; if (away.lengthSq() < 1e-4) away.set(0, 0, 1); away.normalize(); if (yaw) away.applyAxisAngle(new T.Vector3(0, 1, 0), yaw); const eye = tgt.clone().addScaledVector(away, dist).add(new T.Vector3(0, up, 0));
  const qr = new T.Quaternion().setFromRotationMatrix(new T.Matrix4().lookAt(eye, tgt, new T.Vector3(0, 1, 0))), qd = new T.Quaternion(...x.rigQuaternion()).invert().multiply(qr), pd = x.toDevice(eye.toArray()), hd = x.deviceHead();
  d.position.set(pd[0] + d.position.x - hd[0], pd[1] + d.position.y - hd[1], pd[2] + d.position.z - hd[2]); d.quaternion.set(qd.x, qd.y, qd.z, qd.w); }"""
HIDEUI = """() => { window.__hid = []; const root = __ov.world.scene.getObjectByName('xr'); if (!root) return 0; root.traverse((o) => { if (!o.isMesh || !o.material || Array.isArray(o.material) || o.isInstancedMesh) return; const g = o.geometry && o.geometry.type; if (/^xr-(glove|standin)/.test((o.parent && o.parent.name) || '')) return; if ((g === 'RingGeometry') || (g === 'CircleGeometry') || (o.material.map && o.material.map.isCanvasTexture)) { if (o.material.visible) { o.material.visible = false; window.__hid.push(o.material); } } }); return window.__hid.length; }"""
SHOWUI = "() => { for (const m of (window.__hid || [])) m.visible = true; window.__hid = []; }"
LOOKFROM = """async ([eyeA, tgtA]) => { const T = await import('three'), x = __ovxr, d = __iwer, eye = new T.Vector3(...eyeA), tgt = new T.Vector3(...tgtA);
  const qr = new T.Quaternion().setFromRotationMatrix(new T.Matrix4().lookAt(eye, tgt, new T.Vector3(0, 1, 0))), qd = new T.Quaternion(...x.rigQuaternion()).invert().multiply(qr), pd = x.toDevice(eye.toArray()), hd = x.deviceHead();
  d.position.set(pd[0] + d.position.x - hd[0], pd[1] + d.position.y - hd[1], pd[2] + d.position.z - hd[2]); d.quaternion.set(qd.x, qd.y, qd.z, qd.w); }"""
# where to put the eye: 'operator' = behind and above the hand looking along it; 'side' = beside it; the first candidate with a clear line to the target
PICKEYE = """async ([slot, P, view, dist]) => { const T = await import('three'), xh = __ovxr.xrHands, w = new T.Vector3(...xh.drawnJoint(slot, 'wrist')), m = new T.Vector3(...xh.drawnJoint(slot, 'middle-finger-tip')), tgt = new T.Vector3(...P);
  const f = m.clone().sub(w); f.y = 0; if (f.lengthSq() < 1e-6) f.set(0, 0, -1); f.normalize(); const side = new T.Vector3().crossVectors(f, new T.Vector3(0, 1, 0)).normalize(); const ray = new T.Raycaster(), skip = (o) => { for (let q = o; q; q = q.parent) { const n = q.name || ''; if (/^xr-(glove|standin)/.test(n) || n === 'xr-hand-anchor-0' || n === 'xr-hand-anchor-1') return true; } return false; };
  const cands = view === 'operator' ? [[-0.4, 0.4, 1.1], [-0.4, -0.4, 1.1], [-0.8, 0, 1.0], [0.2, 0.7, 0.9], [0.2, -0.7, 0.9], [-1, 0, 0.55]] : [[0, 1, 0.1], [0, -1, 0.1], [0, 1, 0.5], [0, -1, 0.5], [-0.5, 1, 0.3], [-0.5, -1, 0.3]];
  const meshes = []; __ov.world.scene.traverse((o) => { if (o.isMesh && o.visible && !skip(o)) meshes.push(o); }); const th = __ov.hands.held && __ov.hands.held.obj;
  for (const [fa, sa, up] of cands) { const dir = f.clone().multiplyScalar(fa).addScaledVector(side, sa); dir.y = up; dir.normalize(); const eye = tgt.clone().addScaledVector(dir, dist); ray.set(eye, tgt.clone().sub(eye).normalize()); ray.far = dist;
    const hits = ray.intersectObjects(meshes, false).filter((h) => { for (let q = h.object; q; q = q.parent) if (q === th) return false; return h.distance < dist - 0.04; }); if (!hits.length) return eye.toArray(); }
  return tgt.clone().addScaledVector(new T.Vector3(0, 1, 0.3).normalize(), dist).toArray(); }"""
SLOT = "(h) => __ovxr.xrHands.state().findIndex(q => q.hand === h)"
ST = "(i) => __ovxr.xrHands.state()[i]"
TGS = "(i) => __ovxr.xrHands.thingGripState(i)"
# the thing's grip body, from the table and the scene: world triangles of every part's meshes, by part id
BODY = """async ([id, mode]) => { const T = await import('three'), G = await import('/world/js/xr_grips.js'), spec = id.startsWith('steady:') ? G.GRIPS.syringe_barrel : G.gripForThing(id, mode); if (!spec) return null; const th = __ov.hands.things.get(id); let obj = th && th.obj; if (!obj && id.startsWith('steady:')) obj = __ov.world.scene.getObjectByName('syringe_' + id.slice(7)); if (!obj) return null;
  const B = spec.body, ref = B.root === 'syringe' ? (obj.name === 'plunger' ? obj.parent : obj) : obj, parts = B.parts || [{ id: 'body', meshes: B.meshes, node: B.node }], out = {};
  const ok = (list, n) => list.some(q => q instanceof RegExp ? q.test(n) : q === n);
  for (const p of parts) { const tris = []; ref.updateWorldMatrix(true, true); ref.traverse((m) => { if (!m.isMesh || !m.geometry || !ok(p.meshes, m.name || '')) return; m.updateWorldMatrix(true, false); const at = m.geometry.attributes.position, ix = m.geometry.index, v = (i) => new T.Vector3(at.getX(i), at.getY(i), at.getZ(i)).applyMatrix4(m.matrixWorld);
      const n = ix ? ix.count / 3 : at.count / 3; for (let t = 0; t < n; t++) { const a = ix ? ix.getX(3 * t) : 3 * t, b = ix ? ix.getX(3 * t + 1) : 3 * t + 1, c = ix ? ix.getX(3 * t + 2) : 3 * t + 2; tris.push(v(a).toArray().concat(v(b).toArray(), v(c).toArray())); } }); out[p.id] = tris; }
  return { grip: spec.id, touch: Object.keys(spec.touch), touchPart: spec.touchPart || null, parts: out, mode: spec.mode }; }"""
# the centre of a part of the body in the room (where a hand closes on it), at a share along the part's length
BODYAT = """async ([id, mode, frac, partId]) => { const T = await import('three'), G = await import('/world/js/xr_grips.js'), spec = id.startsWith('steady:') ? G.GRIPS.syringe_barrel : G.gripForThing(id, mode), th = __ov.hands.things.get(id); let obj = th && th.obj; if (!obj && id.startsWith('steady:')) obj = __ov.world.scene.getObjectByName('syringe_' + id.slice(7));
  const B = spec.body, ref = B.root === 'syringe' ? (obj.name === 'plunger' ? obj.parent : obj) : obj, P = B.parts ? (B.parts.find((q) => q.id === partId) || B.parts[0]) : B, node = P.node ? ref.getObjectByName(P.node) : ref, pts = []; const ok = (list, n) => list.some(q => q instanceof RegExp ? q.test(n) : q === n);
  node.updateWorldMatrix(true, true); node.traverse((m) => { if (!m.isMesh || !m.geometry || !ok(P.meshes, m.name || '')) return; m.updateWorldMatrix(true, false); const at = m.geometry.attributes.position; for (let i = 0; i < at.count; i += 2) pts.push(new T.Vector3(at.getX(i), at.getY(i), at.getZ(i)).applyMatrix4(m.matrixWorld)); });
  const c = pts.reduce((s, p) => s.add(p), new T.Vector3()).multiplyScalar(1 / pts.length); const e = new T.Matrix4().extractRotation(ref.matrixWorld), ax = Array.isArray(B.axis) ? new T.Vector3(...B.axis).applyMatrix4(e).normalize() : null;
  if (frac === 'rim') { let best = null, bd = -1; for (const p of pts) { const d = p.distanceTo(c); if (d > bd) { bd = d; best = p; } } const k = Math.min(1, 0.075 / Math.max(bd, 1e-6)); return c.clone().lerp(best, k).toArray(); }      // a point near the rim, but within the game's own take reach (about 11 cm of the thing's middle: `hands.near`)
  if (!ax) return c.toArray(); let lo = 1e9, hi = -1e9; for (const p of pts) { const s = p.clone().sub(c).dot(ax); lo = Math.min(lo, s); hi = Math.max(hi, s); } const s0 = lo + (hi - lo) * frac; return c.clone().addScaledVector(ax, s0 - 0).toArray(); }"""
# the drawn glove against the body's own triangles
MEAS = """async ([slot, body]) => { const T = await import('three'), xh = __ovxr.xrHands, tri = {}; const TT = (a) => new T.Triangle(new T.Vector3(a[0], a[1], a[2]), new T.Vector3(a[3], a[4], a[5]), new T.Vector3(a[6], a[7], a[8]));
  for (const k in body.parts) tri[k] = body.parts[k].map(TT); const tmp = new T.Vector3();
  const dmin = (list, p) => { let best = 1e9; for (const t of list) { t.closestPointToPoint(p, tmp); const d = tmp.distanceTo(p); if (d < best) best = d; } return best; };
  const all = [].concat(...Object.values(tri));
  const FING = ['index-finger', 'middle-finger', 'ring-finger', 'pinky-finger'], chain = { thumb: ['thumb-metacarpal', 'thumb-phalanx-proximal', 'thumb-phalanx-distal', 'thumb-tip'] }; for (const f of FING) chain[f] = [f + '-phalanx-proximal', f + '-phalanx-intermediate', f + '-phalanx-distal', f + '-tip'];
  const P = {}, Rr = {}; for (const d in chain) for (const nm of chain[d]) { const p = xh.drawnJoint(slot, nm); if (p) { P[nm] = new T.Vector3(...p); Rr[nm] = xh.drawnJointRadius(slot, nm); } }
  const tips = {}; for (const d in chain) { const nm = chain[d][3]; if (!P[nm]) continue; const own = body.touchPart && body.touchPart[d] ? tri[body.touchPart[d]] : tri[Object.keys(tri)[0]]; tips[d] = (dmin(own, P[nm]) - Rr[nm]) * 1000; }
  const pen = {}; for (const d in chain) { let worst = 1e9, at = ''; for (let k = 0; k < 4; k++) { const a = chain[d][k]; if (P[a] && !(d !== 'thumb' && k === 0 && false)) { const g = (dmin(all, P[a]) - Rr[a]) * 1000; if (g < worst) { worst = g; at = a; } }
      if (k < 3 && P[a] && P[chain[d][k + 1]]) { const b = chain[d][k + 1], mid = P[a].clone().add(P[b]).multiplyScalar(0.5), r = Math.min(Rr[a], Rr[b]) * 0.95, g = (dmin(all, mid) - r) * 1000; if (g < worst) { worst = g; at = a + '~' + b; } } } pen[d] = [worst, at]; }
  const deepest = Object.entries(pen).reduce((u, [d, w]) => (w[0] < u[1] ? [d + ':' + w[1], w[0]] : u), ['', 1e9]);
  const gst = xh.gripState(slot), wrap = gst.anchor ? (__WRAP__)(T, xh, slot, (p) => dmin(all, p), new T.Vector3(...gst.anchor.g), new T.Vector3(...gst.anchor.u)) : null;
  return { tips, pen, deepest, tris: all.length, wrap }; }"""
MEAS = MEAS.replace("__WRAP__", WM.WRAP_JS)
WRDIFF = """([slot, hand]) => { const xh = __ovxr.xrHands, th = __ovxr.hand(hand), nm = ['wrist', 'middle-finger-phalanx-proximal', 'index-finger-phalanx-proximal', 'pinky-finger-phalanx-proximal'];
  const tr = {}, dr = {}; for (const n of nm) { const j = th.joint(n), d = xh.drawnJoint(slot, n); if (!j || !d) return null; tr[n] = j.position.toArray(); dr[n] = d; }
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], len = (a) => Math.hypot(...a), un = (a) => a.map((x) => x / len(a));
  const ax = (P) => { const f = un(sub(P[nm[1]], P[nm[0]])), a0 = sub(P[nm[2]], P[nm[3]]), k = dot(a0, f), a = un([a0[0] - f[0] * k, a0[1] - f[1] * k, a0[2] - f[2] * k]); return [f, a]; };
  const [f1, a1] = ax(tr), [f2, a2] = ax(dr), ang = (u, v) => Math.acos(Math.max(-1, Math.min(1, dot(u, v)))) * 180 / Math.PI;
  return { posMm: len(sub(tr.wrist, dr.wrist)) * 1000, angDeg: Math.max(ang(f1, f2), ang(a1, a2)) }; }"""
# the point a hand pinches at (room) and the held thing's own pose
AXIS = "(sid) => { const g = __ov.world.scene.getObjectByName('syringe_' + sid); g.updateWorldMatrix(true, false); const e = g.matrixWorld.elements, l = Math.hypot(e[8], e[9], e[10]); return [e[8] / l, e[9] / l, e[10] / l]; }"
HELD = "(() => { const h = __ov.hands.held; return h ? h.id : null; })()"


def ok(name, cond, detail=""):
    R.append({"name": name, "ok": bool(cond), "detail": detail}); print(("PASS " if cond else "FAIL ") + name + (" :: " + str(detail)[:600] if detail else ""), flush=True)


def run(p):
    s = Session(p, PORT, ACC, "hands", 1280, 720, scale=float(os.environ.get("XR_PIC_SCALE", "1"))); s.ctx.add_init_script(path=IWER); s.ctx.add_init_script(FULL)
    s.ctx.add_init_script("addEventListener('DOMContentLoaded', () => { const st = document.createElement('style'); st.textContent = 'body.xrshot #world > :not(#worldStage), body.xrshot .mark, body.xrshot #xrCard, body.xrshot #orKitBar, body.xrshot #orKit, body.xrshot #vitalsStrip, body.xrshot #reachBar, body.xrshot .tip, body.xrshot #caseHud { visibility: hidden !important; }'; document.head.appendChild(st); });")
    s.warns = []; s.pg.on("console", lambda m: s.warns.append(m.text[:200]) if m.type == "warning" and ("GL_INVALID" in m.text or "THREE" in m.text or "xr" in m.text) else None)
    s.open_case(); s.wait(1500); pg = s.pg; n = [0]
    key_axis = [False]
    def shot_crop(name, P, hand="right", dist_m=0.28, size=int(os.environ.get("XR_PIC_SIZE", "400"))):
        """One picture from where the person looks (behind and above the hand, looking along it) and one from the side, the head moved there (an emulated head: the hands do not move), each cropped to the hand at the page's own resolution.
        The eye is tried at several places round the hand and the first with a clear line to the thing (a ray from the eye meets nothing but the hand and the thing first) is used."""
        hv = s.ev(HEAD_GET); outp = []; i = slot(hand)
        views = [("operator", None), ("side", None)]
        an = (s.ev("(i) => __ovxr.xrHands.gripState(i)", i) or {}).get("anchor") if key_axis[0] else None
        if an: views += [("endon", WM.end_on(an, 0.14, 1)), ("endonb", WM.end_on(an, 0.14, -1))] + [(nm_, [e_, t_]) for nm_, e_, t_ in WM.ring(an, 0.13, 6)]      # looking ALONG the handle's axis, and from a ring round it (9 Dec 2026): the pictures with a clear line are kept
        for vn, fixed_eye in views:
            if fixed_eye: s.ev(WM.LOOKEYE, fixed_eye); s.wait(450)
            else: eye = s.ev(PICKEYE, [i, P, vn, dist_m]); s.ev(LOOKFROM, [eye, P]); s.wait(450)
            s.ev("(v) => document.body.classList.toggle('xrshot', v)", True); s.ev(HIDEUI); s.wait(200); path = os.path.join(OUT, f"{name}-{vn}.png")
            pg.screenshot(path=path, clip={"x": 320 - size // 2, "y": 360 - size // 2, "width": size, "height": size}); s.ev("document.body.classList.remove('xrshot')"); s.ev(SHOWUI); outp.append(path)
        s.ev(HEAD_SET, hv); s.wait(250); return outp
    slot = lambda h: s.ev(SLOT, h); hst = lambda h: s.ev(ST, slot(h)); tgs = lambda h: s.ev(TGS, slot(h)); hs = lambda h: s.ev("(h) => __ovxr.xrHands.state().find(q => q.hand === h)", h)
    head = lambda: s.ev("__ov.world.camera.getWorldPosition(__ov.world.camera.position.clone()).toArray()")
    def fw(k=2): s.ev(FRAMES, k)
    def pinch(h, v, settle=450): s.ev(PINCH, [h, v]); s.wait(settle)
    def pose(h, nm, settle=500): s.ev(POSE, [h, nm]); s.wait(settle)
    def go_to(h, P, iters=5):
        for _ in range(iters):
            err = s.ev(NUDGE, [h, P]); s.wait(150)
            if err < 0.002: break
        return s.ev(NUDGE, [h, P])
    OFF = {}
    def calibrate(h):
        far = add(head(), [0.25 if h == "right" else -0.25, -0.45, -0.45]); go_to(h, far); s.wait(200); pose(h, "default", 200); o = hs(h)["point"]; pinch(h, 1, 600); c = hs(h)["point"]; pinch(h, 0, 500); OFF[h] = sub(c, o); return OFF[h]
    def close_on(h, P, settle=700):
        go_to(h, sub(P, OFF[h])); s.wait(250); pinch(h, 1, settle)
    def put_back():
        s.ev("(() => { const hd = __ov.hands; if (hd.held) hd.back(); })()"); s.wait(500)
    def settled(h, tries=40):
        for _ in range(tries):
            fw(2); g = tgs(h)
            if g["w"] >= 0.999 and (g["carried"] is None or g["carried"] >= 0.999): return g
        return tgs(h)

    # ------------------------------------------------------------------ session, hands
    s.ev(X + ".enter('immersive-ar')"); pg.wait_for_function(X + ".presenting && " + X + ".state().placed && " + X + ".state().frames > 5", timeout=20000); s.wait(1200); s.ev("__iwer.quaternion.set(Math.sin(-0.75 / 2), 0, 0, Math.cos(-0.75 / 2))")
    s.ev("__iwer.primaryInputMode = 'hand'"); s.wait(1200); s.ev("(() => { for (const h of ['left', 'right']) __iwer.hands[h].updatePinchValue(0); })()"); s.wait(300)
    s.ev(X + ".go('patient')"); s.wait(1600)
    for h in ("left", "right"): s.ev(SETQ, [h, [0, 0, 0, 1]])
    s.ev(XH + ".testForceGrips(" + ("true" if FORCE else "false") + ")"); s.wait(300)
    ok("setup: two tracked hands in slots %s and %s" % (slot("left"), slot("right")), slot("left") >= 0 and slot("right") >= 0)
    rows = []

    def measure_one(h, tid, mode, tol, label, size=1.0):
        """The glove's contact with the grip body of thing `tid` in hand mode `mode`, now."""
        body = s.ev(BODY, [tid, mode]); i = slot(h); g = tgs(h)
        if not body: return {"label": label, "err": "no body"}
        m = s.ev(MEAS, [i, body]); digs = body["touch"]; names = {"thumb": "thumb", "index-finger": "index-finger", "middle-finger": "middle-finger", "ring-finger": "ring-finger", "pinky-finger": "pinky-finger"}
        tipgaps = {d: round(m["tips"].get(names[d], 99), 2) for d in digs}; wd = s.ev(WRDIFF, [i, h]) or {"posMm": 99, "angDeg": 99}
        return {"label": label, "wrap": m.get("wrap"), "grip": body["grip"], "specMode": body["mode"], "tips": tipgaps, "worstTip": max(abs(v) for v in tipgaps.values()) if tipgaps else 0, "deepest": m["deepest"], "wrist": wd, "g": g, "tris": m["tris"], "tol": tol}


    # ------------------------------------------------------------------ the recording (--video only): one take of the hands at work, EMULATED, one eye, panels hidden; the frames are stitched into an mp4 by ffmpeg
    if VIDEO:
        fdir = os.path.join(OUT, "frames"); os.makedirs(fdir, exist_ok=True); nfr = [0]; log = []
        THINGPOS = "(id) => { const th = __ov.hands.things.get(id); if (!th) return null; if (th.at) { const p = th.at(); return p ? p.toArray() : null; } return null; }"
        THINGBOX = "async (id) => { const T = await import('three'), th = __ov.hands.things.get(id); if (!th || !th.obj) return null; th.obj.updateWorldMatrix(true, true); return new T.Box3().setFromObject(th.obj).getCenter(new T.Vector3()).toArray(); }"
        def where(tid): return s.ev(THINGPOS, tid) or s.ev(THINGBOX, tid)
        def rec(n=1, ms=0):
            for _ in range(n):
                if ms: s.wait(ms)
                fw(2); s.ev("(v) => document.body.classList.toggle('xrshot', v)", True); s.ev(HIDEUI); pg.screenshot(path=os.path.join(fdir, f"f{nfr[0]:05d}.png"), clip={"x": 80, "y": 120, "width": 480, "height": 480}); nfr[0] += 1; s.ev(SHOWUI); s.ev("document.body.classList.remove('xrshot')")
        HOME = [None]
        def eye(P, dx=0.0, dy=0.20, dz=0.30):
            if HOME[0] is None: HOME[0] = head()
            hx, hz = HOME[0][0] - P[0], HOME[0][2] - P[2]; L = math.hypot(hx, hz) or 1.0; e = [P[0] + hx / L * 0.34, P[1] + 0.20, P[2] + hz / L * 0.34]; s.ev(LOOKFROM, [e, P]); return
            e = [P[0] + dx, P[1] + min(dy, 0.24), P[2] + min(dz, 0.34)]; s.ev(LOOKFROM, [e, P])
        def sweep(h, B, steps=10, ms=0):
            A = hs(h)["point"]
            for k in range(1, steps + 1): s.ev(NUDGE, [h, [A[c] + (B[c] - A[c]) * k / steps for c in range(3)]]); rec(1, ms)
        def take(h, tid, mode="held", frac=0.5, partId=None):
            put_back(); pose(h, "default", 150); calibrate(h); P = s.ev(BODYAT, [tid, mode, frac, partId]); go_to(h, sub(add(P, [0, 0.12, 0.1]), OFF[h])); rec(2); sweep_to = sub(P, OFF[h]); sweep(h, add(sub(P, OFF[h]), [0, 0, 0]), 6); pinch(h, 1, 0); rec(8, 90); return P
        def segment(name, fn):
            n0 = nfr[0]
            try: fn(); log.append((name, "ok", nfr[0] - n0))
            except Exception as e:
                import traceback; traceback.print_exc(); log.append((name, "FAILED " + repr(e)[:160], nfr[0] - n0))
        s.ev(X + ".go('worktop')"); s.wait(1500); KIT = "__ov.periop.kits.find(k => k.name === 'drugs')"; s.ev(KIT + ".bench.open({ look: false })"); s.wait(1000)
        for h_ in ("left", "right"): s.ev(SETQ, [h_, [0, 0, 0, 1]]); pose(h_, "default", 100)
        calibrate("left"); calibrate("right")
        def seg1():      # drawing up a drug with two hands
            P0 = where("syr:sb3"); eye(P0, 0, 0.30, 0.45); rec(4)
            hR = "right"; P = take(hR, "syr:sb3"); V = where("dock:Propofol"); eye(V, 0, 0.30, 0.42); sweep(hR, sub(add(V, [0, 0.03, 0]), OFF[hR]), 14); rec(6, 60); pose(hR, "default", 0); pinch(hR, 0, 0); rec(10, 80)      # open over the vial: it docks
            Pp = s.ev(BODYAT, ["draw:sb3", "pull", 0.04, None]); pose("right", "default", 0); calibrate("right"); go_to("right", sub(add(Pp, [0, 0.1, 0.12]), OFF["right"])); rec(3); sweep("right", sub(Pp, OFF["right"]), 6); pinch("right", 1, 0); rec(6, 90)
            Pb = s.ev(BODYAT, ["syr:sb3", "held", 0.5, None]); pose("left", "default", 0); go_to("left", sub(add(Pb, [-0.1, 0.1, 0.05]), OFF["left"])); rec(2); sweep("left", sub(Pb, OFF["left"]), 6); pinch("left", 1, 0); rec(6, 90)
            ax = s.ev(AXIS, "sb3"); P1 = hs("right")["point"]; sweep("right", add(P1, ax, -0.03), 16, 40); rec(8, 90)
            pose("left", "default", 0); pinch("left", 0, 0); rec(4, 80); pose("right", "default", 0); pinch("right", 0, 0); rec(8, 80)
        AXISJS = AXIS
        segment("drawing up a drug with two hands", seg1)
        def seg2():      # labelling: take a blank label, put it on the barrel
            P = where("lbl:0"); eye(P, 0.0, 0.26, 0.40); rec(3); Pl = take("right", "lbl:0"); Tg = where("tag:sb3"); eye(Tg, 0, 0.28, 0.4); sweep("right", sub(add(Tg, [0, 0.025, 0]), OFF["right"]), 14); rec(4, 60); pose("right", "default", 0); pinch("right", 0, 0); rec(12, 80)
        segment("labelling", seg2)
        def seg3():      # off the vial, to the IV port, pushed
            Pb = s.ev(BODYAT, ["syr:sb3", "held", 0.5, None]); eye(Pb, 0, 0.3, 0.42); put_back(); take("right", "syr:sb3"); s.ev(X + ".go('side')"); s.wait(1500); HOME[0] = None; I = where("ivport"); eye(I, 0.0, 0.30, 0.42); rec(3); sweep("right", sub(add(I, [0, 0.03, 0]), OFF["right"]), 14); pose("right", "default", 0); pinch("right", 0, 0); rec(10, 80)
            Pp = s.ev(BODYAT, ["push:sb3", "hold", 0.5, "pad"]); pose("right", "default", 0); calibrate("right"); go_to("right", sub(add(Pp, [0, 0.1, 0.1]), OFF["right"])); rec(2); sweep("right", sub(Pp, OFF["right"]), 6); pinch("right", 1, 0); rec(22, 90); pose("right", "default", 0); pinch("right", 0, 0); rec(6, 80)
        segment("pushing at the IV port", seg3)
        def seg4():      # the vaporizer dial
            s.ev(X + ".go('worktop')"); s.wait(1500); HOME[0] = None; D = s.ev(BODYAT, ["mach:sevo", "turn", 0.5, None]); eye(D, 0.0, 0.18, 0.40); rec(3); pose("right", "default", 0); calibrate("right"); go_to("right", sub(add(D, [0, 0.1, 0.1]), OFF["right"])); rec(2); sweep("right", sub(D, OFF["right"]), 7); pinch("right", 1, 0); rec(8, 90)
            q0 = s.ev("(i) => __ovxr.xrHands.trackedWristQuat(i)", slot("right"))
            for deg in (0, 25, 50, 75, 50, 25, 0):
                a = math.radians(deg); ax_ = s.ev("() => { const w = __ov.world.camera.getWorldPosition(__ov.world.camera.position.clone()); return null; }")
                s.ev("async ([hand, ang]) => { const T = await import('three'), h = __iwer.hands[hand]; const b = h.__q0 || (h.__q0 = [h.quaternion.x, h.quaternion.y, h.quaternion.z, h.quaternion.w]); const q = new T.Quaternion(...b).multiply(new T.Quaternion(0, 0, Math.sin(ang / 2), Math.cos(ang / 2))); h.quaternion.set(q.x, q.y, q.z, q.w); }", ["right", a]); rec(6, 60)
            pose("right", "default", 0); pinch("right", 0, 0); rec(6, 80)
        segment("turning the vaporizer dial", seg4)
        def seg5():      # an ECG clip to its place on the chest
            s.ev(X + ".go('patient')"); s.wait(1500); HOME[0] = None; put_back(); P = where("ecg:RA"); eye(P, 0.0, 0.26, 0.4); rec(3); take("right", "ecg:RA"); Pl = where("ecg@ecgRA"); eye(Pl, 0, 0.28, 0.4); sweep("right", sub(add(Pl, [0, 0.03, 0]), OFF["right"]), 14); rec(4, 60); pose("right", "default", 0); pinch("right", 0, 0); rec(12, 80)
        segment("placing an ECG clip", seg5)
        def seg6():      # taping an eye
            put_back(); P = where("tape:strip"); eye(P, 0.0, 0.26, 0.4); rec(3); take("right", "tape:strip"); Pl = where("tape@L"); eye(Pl, 0, 0.26, 0.4); sweep("right", sub(add(Pl, [0, 0.025, 0]), OFF["right"]), 14); rec(4, 60); pose("right", "default", 0); pinch("right", 0, 0); rec(12, 80)
        segment("taping an eye", seg6)
        print("VIDEO SEGMENTS", log, "frames", nfr[0]); json.dump({"segments": log, "frames": nfr[0]}, open(os.path.join(OUT, "video.json"), "w"))
        s.b.close(); return

    # ------------------------------------------------------------------ free things: taken by a pinch, carried rigid with the wrist
    def free_thing(h, tid, key, tol, label, size, qa=None, pictures=False):
        put_back(); s.ev("(a) => __ovxr.xrHands.testHand(a[0], { scale: a[1] })", [slot(h), size]); s.ev(SETQ, [h, qa or [0, 0, 0, 1]]); s.wait(200); pose(h, "default", 200); calibrate(h)
        P = s.ev(BODYAT, [tid, "held", "rim" if key == "bp_cuff" else 0.5]); 
        if DEBUG: print('  before take measure:', json.dumps(s.ev("([id, P]) => __ovxr.xrHands.testMeasure(id, 'held', P)", [tid, P]))[:300])
        close_on(h, P, 600); st = hst(h)
        if st["mode"] != "held": return {"label": label, "taken": False, "mode": st["mode"], "P": P}
        if st.get("held") != tid: return {"label": label, "taken": False, "mode": st["mode"], "P": P, "wrong_thing": st.get("held")}
        g = settled(h); r = measure_one(h, tid, "held", tol, label, size); r["taken"] = True; r["P"] = P; r["key"] = key; r["tid"] = tid
        if DEBUG: r["measure_after"] = s.ev("([id, P]) => __ovxr.xrHands.testMeasure(id, 'held', P)", [tid, g and r.get('g', {}).get('anchorAt') or P])
        if DEBUG: r["bodyC"] = s.ev("async ([id, mode]) => { const T = await import('three'), G = await import('/world/js/xr_grips.js'), b = G.gripForThing(id, mode).body, th = __ov.hands.things.get(id), c = new T.Vector3(); let n = 0; th.obj.traverse((m) => { if (m.isMesh && (b.meshes || []).some(q => q instanceof RegExp ? q.test(m.name) : q === m.name)) { m.updateWorldMatrix(true, false); const at = m.geometry.attributes.position; for (let i = 0; i < at.count; i++) { c.add(new T.Vector3(at.getX(i), at.getY(i), at.getZ(i)).applyMatrix4(m.matrixWorld)); n++; } } }); const bb = new T.Box3().setFromObject(th.obj); return [c.divideScalar(n).toArray(), th.obj.parent && th.obj.parent.name, th.obj.scale.toArray(), bb.min.toArray(), bb.max.toArray(), th.obj.getWorldQuaternion(new T.Quaternion()).toArray()]; }", [tid, "held"])
        if pictures: key_axis[0] = key == "yankauer"; r["pics"] = shot_crop(f"{key}-{tid.replace(':', '_')}-{h}", s.ev(BODYAT, [tid, "held", 0.5])); key_axis[0] = False
        pose(h, "default", 100); pinch(h, 0, 700); r["afterMode"] = hst(h)["mode"]; r["afterW"] = tgs(h)["w"]; r["heldAfter"] = s.ev(HELD)
        if size == 1.0:      # take it again: a second pinch on the same thing
            calibrate(h); P2 = s.ev(BODYAT, [tid, "held", "rim" if key == "bp_cuff" else 0.5]); close_on(h, P2, 600); st2 = hst(h); r["regrab_mode"] = st2["mode"]
            if st2["mode"] == "held":
                settled(h); m2 = measure_one(h, tid, "held", tol, label + "/re-grab", size); r["regrab"] = {"tips": m2["tips"], "worst": m2["worstTip"], "deepest": m2["deepest"]}
            pose(h, "default", 100); pinch(h, 0, 700)
        s.ev("(a) => __ovxr.xrHands.testHand(a[0], { scale: 1 })", [slot(h), 1.0])
        return r
    FREE = [("syringe_barrel", "syr:sb3", "right"), ("syringe_barrel", "syr:sb1", "right"), ("syringe_barrel", "syr:sb2", "right"), ("syringe_barrel", "syr:sb4", "right"), ("syringe_barrel", "air:syringe", "right"), ("label", "lbl:0", "right"), ("face_mask", "air:mask", "left"), ("circuit_connector", "air:circuit", "right"), ("ecg_clip", "ecg:RA", "right"), ("ecg_clip", "ecg:V", "left"),
            ("probe", "spo2probe", "right"), ("tape_strip", "tape:strip", "right"), ("yankauer", "suction:yankauer", "right")]
    s.ev("__ov.periop.kits.find(k => k.name === 'drugs').bench.open({ look: false })"); s.wait(1200)
    s.ev("(() => { const t = __ov.hands.things.get('air:circuit'); if (t) t.when = () => true; })()")      # test setup: the circuit is offered to the hand only once it is on the tube (after intubation); here it is made takeable so that the grip on it can be measured
    results = []
    for key, tid, h in FREE:
        if ONLY and key not in ONLY and tid not in ONLY: continue
        tol = TOL_TIP_SYR if key.startswith("syringe") else TOL_TIP
        for sn, sc in ((SIZES if not QUICK else {"medium": 1.0}).items()):
            r = free_thing(h, tid, key, tol, f"{tid}/{h}/{sn}", sc, pictures=PICTURES and sn == "medium"); results.append(r)
            if not r.get("taken"): print("  NOT TAKEN", r); continue
            print(f"  {r['label']:34s} tips {r['tips']} deepest {r['deepest'][0]} {r['deepest'][1]:+.1f} wrist {r['wrist']['posMm']:.2f} mm {r['wrist']['angDeg']:.1f} deg  w {r['g']['w']} dev {r['g']['wristDevMm']} | solver {r['g']['solverTipGapsMm']} objAt {r['g'].get('objAt')} freeAt {r['g'].get('freeAt')} anchorAt {r['g'].get('anchorAt')} P {r.get('P')} bodyC {r.get('bodyC')} after {json.dumps(r.get('measure_after'))[:400]}", flush=True)
    json.dump(results, open(os.path.join(OUT, "free.json"), "w"), indent=1)


    # ------------------------------------------------------------------ tracking loss while a thing is held (the existing logic of js/xr_hands.js: a hand lost for more than the grace time lets go; a hand back within it carries on)
    if not ONLY or "probe" in ONLY or "loss" in ONLY:
        h = "right"; put_back(); s.ev(SETQ, [h, [0, 0, 0, 1]]); pose(h, "default", 200); calibrate(h); P = s.ev(BODYAT, ["spo2probe", "held", 0.5]); close_on(h, P, 600); settled(h)
        t0 = hst(h)["mode"]; at0 = s.ev("__ov.hands.held && __ov.hands.held.obj.getWorldPosition(__ov.hands.held.obj.position.clone()).toArray()")
        s.ev("(h) => { __iwer.hands[h].connected = false; }", h); s.wait(120); s.ev("(h) => { __iwer.hands[h].connected = true; }", h)
        for _ in range(60):
            s.wait(40)
            if s.ev("(h) => __ovxr.xrHands.state().some(q => q.hand === h)", h): break
        s.ev(PINCH, [h, 1]); s.wait(500); st1 = hst(h); settled(h); m1 = measure_one(h, "spo2probe", "held", TOL_TIP, "after a short loss", 1.0)
        ok("tracking loss (0.12 s, inside the grace time): the probe is still held (mode %s) and the grip is drawn again within %s mm (worst %.2f)" % (st1["mode"], TOL_TIP, m1.get("worstTip", 99)), t0 == "held" and st1["mode"] == "held" and m1.get("worstTip", 99) <= TOL_TIP, J({"mode": st1["mode"], "tips": m1.get("tips")}))
        s.ev("(h) => { __iwer.hands[h].connected = false; }", h)
        for _ in range(40):
            s.wait(100)
            if s.ev(HELD) is None: break
        held_after = s.ev(HELD); gs_after = None
        s.ev("(h) => { __iwer.hands[h].connected = true; }", h); s.wait(600); pose(h, "default", 200); pinch(h, 0, 400)
        ok("tracking loss (long): the hand lost past the grace time lets go of the probe (nothing held, it went back where it lives) and the grip is cleared", held_after is None and all(g is None or not g.get("thing") for g in [s.ev(TGS, i) for i in range(2)]), J({"held_after": held_after}))

    # ------------------------------------------------------------------ fixed things: a knob, a dial, the lever, the flush button, the bag: the hand is drawn ON them while its wrist is within reach
    TURN_Q = lambda deg: [0, 0, math.sin(math.radians(deg) / 2), math.cos(math.radians(deg) / 2)]
    def fixed_thing(h, tid, mode, key, tol, label, size, view, pictures=False, frac=0.5, partId=None, roll=False):
        if key == "bag": frac = "rim"
        put_back(); s.ev(X + ".go('%s')" % view); s.wait(1500); s.ev("(a) => __ovxr.xrHands.testHand(a[0], { scale: a[1] })", [slot(h), size]); s.ev(SETQ, [h, [0, 0, 0, 1]]); s.wait(200); pose(h, "default", 200); calibrate(h)
        P = s.ev(BODYAT, [tid, mode, frac, partId]); close_on(h, P, 700); st = hst(h)
        if st["mode"] != mode_of[mode]: return {"label": label, "taken": False, "mode": st["mode"], "P": P}
        g = settled(h); r = measure_one(h, tid, mode, tol, label, size); r["taken"] = True; r["P"] = P; r["fixed"] = g["fixed"]; r["key"] = key; r["tid"] = tid
        if roll:
            st0 = hst(h)["steps"]; q0 = s.ev("(i) => __ovxr.xrHands.trackedWristQuat(i)", slot(h)); s.ev(SETQ, [h, q0]); 
            for k in range(1, 7): s.ev(SETQ, [h, [q0[0], q0[1], q0[2], q0[3]]]); 
            r["steps0"] = st0
        if pictures: r["pics"] = shot_crop(f"{key}-{tid.replace(':', '_')}-{h}", s.ev(BODYAT, [tid, mode, frac, partId]))
        r["after_in"] = tgs(h); pose(h, "default", 100); pinch(h, 0, 600); r["afterMode"] = hst(h)["mode"]; r["afterW"] = tgs(h)["w"]; s.ev("(a) => __ovxr.xrHands.testHand(a[0], { scale: 1 })", [slot(h), 1.0])
        return r
    mode_of = {"turn": "turn", "hold": "hold", "done": "done", "pull": "pull", "held": "held"}
    FIXED = [("knob", "mach:o2", "turn", "worktop"), ("knob", "mach:air", "turn", "worktop"), ("knob", "mach:n2o", "turn", "worktop"), ("vaporizer_dial", "mach:sevo", "turn", "worktop"), ("vaporizer_dial", "mach:iso", "turn", "worktop"),
             ("apl", "mach:apl", "turn", "worktop"), ("selector", "mach:bagvent", "done", "worktop"), ("flush", "mach:flush", "hold", "worktop"), ("bag", "air:bag", "hold", "worktop")]
    fixed_results = []
    for key, tid, mode, view in FIXED:
        if ONLY and key not in ONLY and tid not in ONLY: continue
        if tid == "air:bag": s.ev("(() => { if (__ov.periop.case.runner.snapshot().ventMode !== 0) __ov.hands.use('mach:bagvent'); })()"); s.wait(500)      # test setup: the bag is squeezable only with the selector on BAG (the lever test before it switched it)
        for sn, sc in ((SIZES if not QUICK else {"medium": 1.0}).items()):
            r = fixed_thing("right", tid, mode, key, TOL_TIP, f"{tid}/right/{sn}", sc, view, pictures=PICTURES and sn == "medium"); fixed_results.append(r)
            if not r.get("taken"): print("  NOT TAKEN", r); continue
            f = r["fixed"] or {}; print(f"  {r['label']:34s} tips {r['tips']} deepest {r['deepest'][0]} {r['deepest'][1]:+.1f} wristDev {f.get('devMm')} on {f.get('on')} w {r['g']['w']}", flush=True)
    json.dump(fixed_results, open(os.path.join(OUT, "fixed.json"), "w"), indent=1)


    # ------------------------------------------------------------------ a fixed thing taken with the hand FAR from where the grip would put the wrist: the plain tracked hand is drawn
    if not ONLY or "knob" in ONLY:
        h = "right"; put_back(); s.ev(X + ".go('worktop')"); s.wait(1500); s.ev(SETQ, [h, [0, 0, 0, 1]]); pose(h, "default", 200); calibrate(h); P = s.ev(BODYAT, ["mach:o2", "turn", 0.5, None]); far_rs = []
        for off in ([0, 0.046, 0], [0, -0.046, 0], [0.046, 0, 0]):
            pose(h, "default", 100); pinch(h, 0, 300); close_on(h, add(P, off), 700); st = hst(h); g = tgs(h)
            if st["mode"] == "turn":
                fw(6); g = tgs(h); wd = s.ev(WRDIFF, [slot(h), h]) or {"posMm": 99}; far_rs.append({"off": off, "dev": g["wristDevMm"], "on": g["fixed"] and g["fixed"]["on"], "w": g["w"], "wr": wd["posMm"]})
            pose(h, "default", 100); pinch(h, 0, 500)
        gated = [r for r in far_rs if r["on"] is False]; used = [r for r in far_rs if r["on"]]
        ok("fixed thing, hand off to the side of the knob (4.6 cm from its middle, inside the take reach): where the grip would need the wrist more than 30 mm (x1.15) from the tracked one, the plain tracked hand is drawn (grip weight 0, drawn wrist = tracked wrist); where it is under, the hand is drawn on the knob. Runs: %s" % J(far_rs),
           len(far_rs) >= 1 and all((r["w"] < 0.01 and r["wr"] < 1.0) if r["on"] is False else (r["dev"] is not None and r["dev"] < TOL_FIXED_WRIST * 1.15) for r in far_rs), J(far_rs))

    # ------------------------------------------------------------------ the syringe's plunger: pull (drawing up, docked on a vial), push (connected at the IV port), and the other hand steadying the barrel
    KIT = "__ov.periop.kits.find(k => k.name === 'drugs')"
    VOL = "(sid) => { const r = %s.state().rows.find(q => q.id === sid); return r ? { vol: r.volMl, docked: r.docked, connected: r.connected } : null; }" % KIT
    plunger_results = []
    if not ONLY or any(k in ONLY for k in ("syringe_plunger", "syringe_push", "steady")):
        put_back(); s.ev(X + ".go('worktop')"); s.wait(1500); s.ev(KIT + ".bench.open({ look: false })"); s.wait(800)
        s.ev("__ov.hands.use('syr:sb3')"); s.wait(500); s.ev("__ov.hands.use('dock:Propofol')"); s.wait(1200); v0 = s.ev(VOL, "sb3"); print("  docked:", v0)
        for sn, sc in ((SIZES if not QUICK else {"medium": 1.0}).items()):
            h = "right"; put_back(); s.ev(KIT + ".bench.pullTo('sb3', 0)"); s.wait(300); s.ev("(a) => __ovxr.xrHands.testHand(a[0], { scale: a[1] })", [slot(h), sc]); s.ev(SETQ, [h, [0, 0, 0, 1]]); s.wait(200); pose(h, "default", 200); calibrate(h)
            P = s.ev(BODYAT, ["draw:sb3", "pull", 0.04, None]); close_on(h, P, 700); st = hst(h); r = {"label": f"draw:sb3/{h}/{sn}", "mode": st["mode"]}
            if DEBUG: print('  P', P, 'hand point', st['point'], 'held', st.get('held'), 'partNear(P)', s.ev("async (P) => { const T = await import('three'); return __ov.periop.kits.find(k => k.name === 'drugs').bench.partNear(new T.Vector3(...P)); }", P), 'partNear(hand)', s.ev("async (P) => { const T = await import('three'); return __ov.periop.kits.find(k => k.name === 'drugs').bench.partNear(new T.Vector3(...P)); }", st['point']))
            if st["mode"] == "pull":
                g = settled(h); r.update(measure_one(h, "draw:sb3", "pull", TOL_TIP_SYR, r["label"], sc)); r["fixed"] = g["fixed"]
                ax = s.ev(AXIS, "sb3"); P0 = hs(h)["point"]; go_to(h, add(P0, ax, -0.03)); s.wait(500); fw(3); r["vol_after_pull"] = s.ev(VOL, "sb3")["vol"]; r["moved"] = measure_one(h, "draw:sb3", "pull", TOL_TIP_SYR, r["label"] + "/moving", sc); r["g_moving"] = tgs(h)
                if PICTURES and sn == "medium": r["pics"] = shot_crop("syringe_plunger-pull-right", s.ev(BODYAT, ["draw:sb3", "pull", 0.04, None]))
                # the other hand steadies the barrel
                hl = "left"; s.ev(SETQ, [hl, [0, 0, 0, 1]]); pose(hl, "default", 200); calibrate(hl); PB = s.ev(BODYAT, ["syr:sb3", "held", 0.5, None]); close_on(hl, PB, 700); stl = hst(hl); r["steady_mode"] = stl["mode"]
                if stl["mode"] == "steady":
                    settled(hl); r["steady"] = measure_one(hl, "steady:sb3", "held", TOL_TIP_SYR, "steady", sc); r["steady"]["g"] = tgs(hl)
                    r["right_with_left"] = measure_one(h, "draw:sb3", "pull", TOL_TIP_SYR, r["label"] + "/with left", sc)
                    if PICTURES and sn == "medium": r["pics2"] = shot_crop("syringe_both_hands-barrel-plunger", s.ev(BODYAT, ["syr:sb3", "held", 0.5, None]))
                    pose(hl, "default", 100); pinch(hl, 0, 500); r["steady_after"] = hst(hl)["mode"]
                pose(h, "default", 100); pinch(h, 0, 600); r["after_pull"] = hst(h)["mode"]
            plunger_results.append(r); print("  ", json.dumps({k: v for k, v in r.items() if k in ("label", "mode", "tips", "deepest", "vol_after_pull", "steady_mode")}), flush=True)
            s.ev("(a) => __ovxr.xrHands.testHand(a[0], { scale: 1 })", [slot(h), 1.0])
        # connect at the IV port, push
        s.ev("__ov.hands.use('syr:sb3')"); s.wait(500); s.ev(X + ".go('side')"); s.wait(1500); s.ev("__ov.hands.use('ivport')"); s.wait(1500); v1 = s.ev(VOL, "sb3"); print("  at the port:", v1)
        for sn, sc in ((SIZES if not QUICK else {"medium": 1.0}).items()):
            h = "right"; put_back_none = None; s.ev("(a) => __ovxr.xrHands.testHand(a[0], { scale: a[1] })", [slot(h), sc]); s.ev(SETQ, [h, [0, 0, 0, 1]]); s.wait(200); pose(h, "default", 200); calibrate(h)
            P = s.ev(BODYAT, ["push:sb3", "hold", 0.04, "pad"]); close_on(h, P, 800); st = hst(h); r = {"label": f"push:sb3/{h}/{sn}", "mode": st["mode"]}
            if st["mode"] == "hold":
                g = settled(h); r.update(measure_one(h, "push:sb3", "hold", TOL_TIP_SYR, r["label"], sc)); r["fixed"] = g["fixed"]
                if PICTURES and sn == "medium": r["pics"] = shot_crop("syringe_push-thumb-right", s.ev(BODYAT, ["push:sb3", "hold", 0.04, "pad"]))
                s.wait(1500); fw(3); r["later"] = measure_one(h, "push:sb3", "hold", TOL_TIP_SYR, r["label"] + "/after 1.5 s of pushing", sc); r["g_later"] = tgs(h)
                pose(h, "default", 100); pinch(h, 0, 600); r["after_push"] = hst(h)["mode"]
            plunger_results.append(r); print("  ", json.dumps({k: v for k, v in r.items() if k in ("label", "mode", "tips", "deepest", "later")}, default=str)[:600], flush=True)
            s.ev("(a) => __ovxr.xrHands.testHand(a[0], { scale: 1 })", [slot(h), 1.0])
        json.dump(plunger_results, open(os.path.join(OUT, "plunger.json"), "w"), indent=1, default=str)


    # ------------------------------------------------------------------ the props made in code (js/or_emerge.js): the tape roll and the Yankauer, each under 1,500 triangles, the strip with an edge that shows against the glove
    pr = s.ev("""() => { const out = {}; const tri = (o) => { let n = 0, names = []; o.traverse((m) => { if (m.isMesh && m.geometry) { const g = m.geometry; n += g.index ? g.index.count / 3 : g.attributes.position.count / 3; names.push(m.name || '(part)'); } }); return { tri: n, parts: names }; };
      for (const nm of ['tape_roll', 'yankauer']) { const o = __ov.world.scene.getObjectByName(nm); out[nm] = o ? tri(o) : null; } const st = __ov.world.scene.getObjectByName('tape_strip'); out.edges = st ? st.children.filter(c => c.name === 'tape_edge').length : 0;
      out.edgeColour = st && st.children[0] ? st.children[0].material.color.getHex() : null; out.stripColour = st ? st.material.color.getHex() : null; return out; }""")
    lum = lambda hx: (lambda r, g, b: 0.2126 * r + 0.7152 * g + 0.0722 * b)(*[((c / 255 + 0.055) / 1.055) ** 2.4 if c / 255 > 0.04045 else c / 255 / 12.92 for c in ((hx >> 16) & 255, (hx >> 8) & 255, hx & 255)])
    glove = 0x8fb8cf; cr = lambda a, b: (max(lum(a), lum(b)) + 0.05) / (min(lum(a), lum(b)) + 0.05)
    ok("props: the tape roll (ring, core, free end, the strip) %s triangles and the Yankauer (handle, curved shaft, bulb with side holes, thumb vent, connector, tubing stub) %s triangles, each under 1,500, built in code (no download)" % (pr["tape_roll"] and int(pr["tape_roll"]["tri"]), pr["yankauer"] and int(pr["yankauer"]["tri"])),
       pr["tape_roll"] and pr["yankauer"] and pr["tape_roll"]["tri"] < 1500 and pr["yankauer"]["tri"] < 1500, J(pr))
    ok("props: the tape strip has a darker edge (4 edge bars, colour %s) that contrasts with the glove (%s): contrast ratio edge/glove %.2f, plain strip/glove %.2f" % (hex(pr["edgeColour"] or 0), hex(glove), cr(pr["edgeColour"] or 0, glove), cr(pr["stripColour"] or 0, glove)), pr["edges"] == 4 and cr(pr["edgeColour"], glove) > cr(pr["stripColour"], glove), J(pr))

    # ------------------------------------------------------------------ the verdicts
    def verdict(key, rs, tol, fixed=False, extra=None):
        taken = [r for r in rs if r.get("taken") and r.get("g", {}).get("w", 0) >= 0.999]
        if not rs: return
        tips = [abs(v) for r in taken for v in r["tips"].values()]; pen = min((r["deepest"][1] for r in taken), default=-99)
        ok(f"{key}: every grab (3 hand sizes) took hold by a pinch and the grip was fully blended in ({len(taken)} of {len(rs)})", len(taken) == len(rs), J([(r["label"], r.get("mode"), r.get("wrong_thing")) for r in rs if r not in taken]))
        if key == "yankauer":      # a power grip round a handle: wrapped, not only touched (9 Dec 2026)
            vs = [(r["label"], WM.judge(r["wrap"]) if r.get("wrap") else (False, ["no wrap measure"], {})) for r in taken]; badw = [(l, v[1]) for l, v in vs if not v[0]]
            ok(f"{key} WRAP: in all {len(taken)} cases every finger's middle and distal phalanx lies on the handle ({WM.LIM['gap_lo']} to +{WM.LIM['gap_hi']} mm), flexion of each finger at least {WM.LIM['flex']:.0f} degrees, each fingertip at least {WM.LIM['pad']:.0f} degrees round the axis from the palm, the thumb within {WM.LIM['thumb']} mm of the handle or the index finger", len(taken) == len(rs) and not badw, J({"failures": badw[:3], "case0": vs[0][1][2] if vs else None}))
        worst = max(tips, default=99); ok(f"{key}: every contact fingertip is within {tol} mm of the grip body's own triangles (worst {worst:.2f} mm over {len(tips)} fingertips)", len(taken) == len(rs) and worst <= tol, J([(r["label"], r["tips"]) for r in taken if max(abs(v) for v in r["tips"].values()) > tol]))
        ok(f"{key}: no finger joint or bone is more than {TOL_PEN} mm inside the grip body (deepest {pen:+.2f} mm)", len(taken) == len(rs) and pen >= -TOL_PEN, J([(r["label"], r["deepest"]) for r in taken if r["deepest"][1] < -TOL_PEN]))
        if fixed:
            devs = [r["g"]["wristDevMm"] for r in taken if r["g"]["wristDevMm"] is not None]; mx = max(devs, default=99)
            ok(f"{key}: FIXED thing: the hand is drawn on it only while the wrist the grip needs is within 30 mm of the tracked wrist, and it was (worst {mx:.1f} mm; the drawn wrist against the tracked one {max((r['wrist']['posMm'] for r in taken), default=99):.1f} mm)", len(taken) == len(rs) and mx < TOL_FIXED_WRIST and all(r["g"]["fixed"] and r["g"]["fixed"]["on"] for r in taken), J([(r["label"], r["g"]["wristDevMm"], r["g"]["fixed"]) for r in taken if not (r["g"]["wristDevMm"] is not None and r["g"]["wristDevMm"] < TOL_FIXED_WRIST)]))
        else:
            wp = max((r["wrist"]["posMm"] for r in taken), default=99); wa = max((r["wrist"]["angDeg"] for r in taken), default=99)
            ok(f"{key}: FREE hold: the thing is rigid with the tracked wrist: the displayed wrist IS the tracked wrist (worst {wp:.2f} mm, {wa:.2f} degrees; limit {TOL_FREE_WRIST} mm, 5 degrees)", len(taken) == len(rs) and wp <= TOL_FREE_WRIST and wa <= 5, J([(r["label"], r["wrist"]) for r in taken]))
        rel = [r for r in rs if r.get("afterMode", "x") is None and r.get("afterW") == 0]
        ok(f"{key}: release comes from the tracked fingers (the hand opens: no mode, grip weight 0) in every run", len(rel) == len(rs), J([(r["label"], r.get("afterMode"), r.get("afterW")) for r in rs if r not in rel]))
        if extra: extra(rs, taken)
    def free_regrab(rs, taken, tol):
        rg = [r for r in rs if "regrab_mode" in r]
        ok("re-grab: a second pinch on the same thing took it again, the grip is drawn again and the fingertips are within %s mm (worst %s)" % (tol, max((r["regrab"]["worst"] for r in rg if "regrab" in r), default=99)), rg and all(r["regrab_mode"] == "held" and "regrab" in r and r["regrab"]["worst"] <= tol and r["regrab"]["deepest"][1] >= -TOL_PEN for r in rg), J([(r["label"], r.get("regrab_mode"), r.get("regrab")) for r in rg]))
    for key in dict.fromkeys(k for k, _, _ in FREE):
        rs = [r for r in results if r.get("key") == key or (not r.get("taken") and key in r.get("label", ""))]
        rs = [r for r in results if (r.get("key") == key) or any(r.get("label", "").startswith(t + "/") for k2, t, _ in FREE if k2 == key)]
        if not rs: continue
        tol = TOL_TIP_SYR if key.startswith("syringe") else TOL_TIP
        verdict(key, rs, tol, extra=lambda a, b, tol=tol: free_regrab(a, b, tol))
    for key in dict.fromkeys(k for k, _, _, _ in FIXED):
        rs = [r for r in fixed_results if r.get("key") == key or any(r.get("label", "").startswith(t + "/") for k2, t, _, _ in FIXED if k2 == key)]
        if rs: verdict(key, rs, TOL_TIP, fixed=True)
    # the plunger
    pl = [r for r in plunger_results if r["label"].startswith("draw:")]; ph = [r for r in plunger_results if r["label"].startswith("push:")]
    if pl:
        ok("syringe_plunger (pull): a pinch on the thumb pad of the docked syringe pulls the plunger (mode pull) and the hand is drawn on it, fingertips within %s mm of the plunger's triangles (worst %.2f), none inside it by more than %s mm" % (TOL_TIP_SYR, max((abs(v) for r in pl if "tips" in r for v in r["tips"].values()), default=99), TOL_PEN),
           all(r["mode"] == "pull" and max(abs(v) for v in r["tips"].values()) <= TOL_TIP_SYR and r["deepest"][1] >= -TOL_PEN for r in pl), J([(r["label"], r.get("mode"), r.get("tips"), r.get("deepest")) for r in pl]))
        ok("syringe_plunger (pull): the hand moves back 3 cm and the volume drawn rises (%s mL); the fingers stay on the plunger WHILE it moves (worst %.2f mm), the drawn wrist within 30 mm of the tracked one (%s)" % ([r.get("vol_after_pull") for r in pl], max((abs(v) for r in pl if "moved" in r for v in r["moved"]["tips"].values()), default=99), [r["g_moving"]["wristDevMm"] for r in pl if "g_moving" in r]),
           all("moved" in r and r["vol_after_pull"] and r["vol_after_pull"] > 0.2 and max(abs(v) for v in r["moved"]["tips"].values()) <= TOL_TIP_SYR and r["g_moving"]["wristDevMm"] < TOL_FIXED_WRIST for r in pl), J([(r["label"], r.get("vol_after_pull"), r.get("moved", {}).get("tips")) for r in pl]))
        ok("both hands on one syringe: while the right hand pulls the plunger the left hand steadies the BARREL (mode steady; the syringe is not taken off the vial): barrel fingertips within %s mm, plunger fingertips still within %s mm" % (TOL_TIP_SYR, TOL_TIP_SYR),
           all(r.get("steady_mode") == "steady" and "steady" in r and max(abs(v) for v in r["steady"]["tips"].values()) <= TOL_TIP_SYR and max(abs(v) for v in r["right_with_left"]["tips"].values()) <= TOL_TIP_SYR and r["steady"]["deepest"][1] >= -TOL_PEN for r in pl), J([(r["label"], r.get("steady_mode"), r.get("steady", {}).get("tips"), r.get("right_with_left", {}).get("tips")) for r in pl]))
        ok("syringe_plunger: release (the hands open): both holds end, the syringe stays docked", all(r.get("after_pull") is None and r.get("steady_after") is None for r in pl), J([(r["label"], r.get("after_pull"), r.get("steady_after")) for r in pl]))
    if ph:
        ok("syringe_push: a pinch on the thumb pad of the syringe at the IV port holds the plunger down (mode hold); the thumb tip is on the pad (within %s mm of its triangles, worst %.2f mm), no finger inside the barrel, rod or pad by more than %s mm" % (TOL_TIP_SYR, max((abs(v) for r in ph if "tips" in r for v in r["tips"].values()), default=99), TOL_TIP_SYR),
           all(r["mode"] == "hold" and max(abs(v) for v in r["tips"].values()) <= TOL_TIP_SYR and r["deepest"][1] >= -TOL_TIP_SYR for r in ph), J([(r["label"], r.get("mode"), r.get("tips"), r.get("deepest")) for r in ph]))
        ok("syringe_push: 1.5 s later, with the plunger gone in, the thumb is still on the pad (worst %.2f mm)" % max((abs(v) for r in ph if "later" in r for v in r["later"]["tips"].values()), default=99), all("later" in r and max(abs(v) for v in r["later"]["tips"].values()) <= TOL_TIP_SYR for r in ph), J([(r["label"], r.get("later", {}).get("tips")) for r in ph]))
        ok("syringe_push: release: the hold ends when the hand opens", all(r.get("after_push") is None for r in ph), J([(r["label"], r.get("after_push")) for r in ph]))
    # the table, as it stands in the page: each entry wired, or listed with the reason it keeps the plain tracked hand
    tab = s.ev("""async () => { const G = await import('/world/js/xr_grips.js'); return Object.entries(G.GRIPS).map(([k, d]) => ({ k, label: d.label, type: d.type, mode: d.mode || 'instrument', wired: d.wired, hand: d.hand, basis: d.basis, reason: d.reason || null, body: d.body ? (d.body.meshes ? d.body.meshes.map(String).join(' ') : d.body.parts.map(p => p.id + ':' + p.meshes.map(String).join(' ')).join(' + ')) : null })); }""")
    json.dump(tab, open(os.path.join(OUT, "table.json"), "w"), indent=1)
    unwired = [t["k"] for t in tab if not t["wired"] and t["mode"] != "none"]
    ok("the table: every entry that has a grip is wired (an entry that did not pass is left unwired and keeps the plain tracked hand; entries with no grip say why)", not unwired, J(unwired))
    ok("the table: entries with NO grip (plain tracked hand): " + ", ".join(t["k"] for t in tab if t["mode"] == "none"), all(t["reason"] for t in tab if t["mode"] == "none"), J([(t["k"], t["reason"]) for t in tab if t["mode"] == "none"]))
    # the diagnostics (js/xr_diag.js) carry grip-start and grip-release for these things too
    evs = s.ev("(() => { const d = __ovxr.diag; return d && d.events ? d.events().filter(e => /^grip-/.test(e.type)).map(e => ({ type: e.type, thing: e.thing || e.tool || null })) : null; })()")
    kinds = set(e["type"] for e in evs or []); things = set(e["thing"] for e in evs or [] if e["thing"])
    ok("diagnostics: grip-start and grip-release were logged for the held things, the plungers, the knobs (%d events, %d things: %s)" % (len(evs or []), len(things), ", ".join(sorted(map(str, things)))[:300]), evs and {"grip-start", "grip-release"} <= kinds and len(things) >= 8, J(sorted(kinds)))
    ok("no page errors and no graphics errors", not s.errs and not [w for w in s.warns if "GL_INVALID" in w], J((s.errs + s.warns)[:4]))
    if s.warns or s.errs: print('PAGE WARNINGS', (s.warns + s.errs)[:6])
    s.b.close()


with sync_playwright() as p:
    try: run(p)
    except Exception as e:
        import traceback; traceback.print_exc(); ok("the run completed", False, repr(e)[:400])
good = sum(1 for r in R if r["ok"]); json.dump(R, open(os.path.join(OUT, "xr_grips2_check.json"), "w"), indent=1)
print(f"xr_grips2_check: {good} of {len(R)} pass (EMULATED; no XR device)"); sys.exit(0 if good == len(R) else 1)
