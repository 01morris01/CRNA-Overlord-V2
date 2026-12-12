"""xr_grip_check.py: how a tracked hand is drawn while it holds the laryngoscope or the tube, and how it lets go (world/js/xr_grips.js), EMULATED.

   PYTHONPATH=$PWD/tools uv run -q --with playwright==1.65.2 --with numpy --with scipy --with pillow python tools/xr_grip_check.py OUT ACCOUNT.json PORT [--pictures] [--video]

There is no XR hardware here. The headset is Meta's IWER 2.9.2 (tools/xr/iwer-2.9.2.min.js) as in tools/xr_hands_check.py. IWER's hand is a fixed set of
named poses (default, pinch, fist, grip, tripod ...) carried with the hand's position and orientation; it is NOT tracked data (no jitter, no dropout of single joints).
A synthetic HAND SIZE is made by a test hook (xr_hands.js testHand) that scales the tracked joints about the wrist; the glove, the pinch, the grasp and the reach all read the scaled joints.

WHAT IS MEASURED, AND BY WHAT. The distance from a drawn fingertip to the instrument is measured here from the INSTRUMENT'S OWN TRIANGLES (the laryngoscope handle's mesh, the tube's mesh,
read from the three.js scene in room coordinates, point-to-triangle distance) and the DRAWN joint's position and radius (xrHands.drawnJoint / drawnJointRadius): gap = distance of the sphere's centre
to the surface minus the sphere's radius. No code is shared with the solver in xr_grips.js, which fits a cylinder; this reads the real mesh. Release, loss and transfer are read from the game's own state
(the airway kit's state, dragTool) and from the tracked hand's pinch and grasp.
"""
import json, math, os, subprocess, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from playwright.sync_api import sync_playwright
from hands_drive import Session
from airway_drive import Airway
import xr_wrap_measure as WM      # the wrap measure (9 Dec 2026): do the fingers go ROUND the handle, not only touch it

ARGS = [a for a in sys.argv[1:] if not a.startswith("--")]; FLAGS = [a for a in sys.argv[1:] if a.startswith("--")]
OUT = ARGS[0]; ACC = json.load(open(ARGS[1])); PORT = ARGS[2] if len(ARGS) > 2 else "8323"; os.makedirs(OUT, exist_ok=True); R = []
ONLY = ARGS_ONLY = sys.argv[sys.argv.index("--only") + 1] if "--only" in sys.argv else None; PICTURES = "--pictures" in FLAGS; VIDEO = "--video" in FLAGS; QUICK = "--quick" in FLAGS      # --quick: one size and two orientations in the contact runs (for development; the full run is the evidence)
HERE = os.path.dirname(os.path.abspath(__file__)); IWER = os.path.join(HERE, "xr", "iwer-2.9.2.min.js")
FULL = "(() => { const d = new IWER.XRDevice(IWER.metaQuest3, { stereoEnabled: true }); d.installRuntime({ forceInstall: true }); d.position.set(0, 1.6, 0); window.__iwer = d; window.__ovXrFree = true; })();"
X = "__ovxr"; XH = "__ovxr.xrHands"; J = json.dumps
add = lambda u, v, k=1.0: [u[i] + v[i] * k for i in range(3)]; sub = lambda u, v: [u[i] - v[i] for i in range(3)]; unit = lambda v: [x / (math.hypot(*v) or 1) for x in v]; dist = lambda u, v: math.dist(u, v)
TOL_TIP_MM = 3.0; TOL_PEN_MM = 1.5      # the owner's target: fingertip within 3 mm of the surface; no joint more than 1.5 mm inside it

HEAD_GET = "(() => { const d = __iwer; return [d.position.x, d.position.y, d.position.z, d.quaternion.x, d.quaternion.y, d.quaternion.z, d.quaternion.w]; })()"
HEAD_SET = "(v) => { const d = __iwer; d.position.set(v[0], v[1], v[2]); d.quaternion.set(v[3], v[4], v[5], v[6]); }"
SETQ = """async ([hand, qw]) => { const T = await import('three'), x = __ovxr, h = __iwer.hands[hand]; const qd = new T.Quaternion(...x.rigQuaternion()).invert().multiply(new T.Quaternion(...qw)); h.quaternion.set(qd.x, qd.y, qd.z, qd.w); }"""
NUDGE = """async ([hand, P]) => { const x = __ovxr, h = __iwer.hands[hand], s = __ovxr.xrHands.state().find(q => q.hand === hand), a = x.toDevice(P), b = x.toDevice(s.point); h.position.set(h.position.x + a[0] - b[0], h.position.y + a[1] - b[1], h.position.z + a[2] - b[2]); return Math.hypot(P[0] - s.point[0], P[1] - s.point[1], P[2] - s.point[2]); }"""
NUDGE2 = """([hand, P, cur]) => { const x = __ovxr, h = __iwer.hands[hand], a = x.toDevice(P), b = x.toDevice(cur); h.position.set(h.position.x + a[0] - b[0], h.position.y + a[1] - b[1], h.position.z + a[2] - b[2]); }"""      # moves a hand by room coordinates from a point read BEFORE it was disconnected (the state of a lost hand is not there to read)
FRAMES = """async (n) => { let f = __ovxr.state().frames; const t0 = performance.now(); while (__ovxr.state().frames < f + n && performance.now() - t0 < 2000) await new Promise(r => setTimeout(r, 4)); }"""
PINCH = "([hand, v]) => { __iwer.hands[hand].updatePinchValue(v); }"
POSE = "([hand, p]) => { __iwer.hands[hand].poseId = p; }"
HOLDPOSE = "([hand, p]) => { __iwer.hands[hand].poseId = p; __iwer.hands[hand].updatePinchValue(0); }"      # the hand goes from the pinch straight into another pose, as a hand does: not through an open hand
LOOKAT = """async ([P, dist, up, yaw]) => { const T = await import('three'), x = __ovxr, cam = __ov.world.camera, d = __iwer, tgt = new T.Vector3(...P), h = new T.Vector3(); cam.getWorldPosition(h);
  const away = h.clone().sub(tgt); away.y = 0; if (away.lengthSq() < 1e-4) away.set(0, 0, 1); away.normalize(); if (yaw) away.applyAxisAngle(new T.Vector3(0, 1, 0), yaw); const eye = tgt.clone().addScaledVector(away, dist).add(new T.Vector3(0, up, 0));
  const qr = new T.Quaternion().setFromRotationMatrix(new T.Matrix4().lookAt(eye, tgt, new T.Vector3(0, 1, 0))), qd = new T.Quaternion(...x.rigQuaternion()).invert().multiply(qr), pd = x.toDevice(eye.toArray()), hd = x.deviceHead();
  d.position.set(pd[0] + d.position.x - hd[0], pd[1] + d.position.y - hd[1], pd[2] + d.position.z - hd[2]); d.quaternion.set(qd.x, qd.y, qd.z, qd.w); }"""      # the head only, put at DIST from a point, YAW radians round it from where the head already is (0 = the operator's own side, pi/2 = beside), turned to it

# gap of every drawn joint of one hand slot to the real mesh of the instrument it holds
MEAS = """async ([slot, tool, snap]) => { const T = await import('three'), kit = __ov.periop.kits.find(q => q.name === 'orTube'), g = kit.gripOf(tool, new T.Vector3()), xh = __ovxr.xrHands; let mesh = null;
  if (tool === 'scope') { let best = 9; __ov.world.scene.traverse((o) => { if (o.userData && o.userData.blade && o.getObjectByName && o.getObjectByName('handle')) { const m = o.getObjectByName('handle'); m.updateWorldMatrix(true, false); const d = new T.Vector3().setFromMatrixPosition(m.matrixWorld).distanceTo(g); if (d < best) { best = d; mesh = m; } } }); }
  else if (tool === 'held') mesh = __ov.hands.held.obj;
  else mesh = __ov.world.scene.getObjectByName('tracheal_tube').getObjectByName('tube');
  mesh.updateWorldMatrix(true, true); const tris = []; mesh.traverse((m) => { if (!m.isMesh || !m.geometry) return; const MW = snap && snap.M && snap.M[m.uuid] ? new T.Matrix4().fromArray(snap.M[m.uuid]) : m.matrixWorld, pos = m.geometry.attributes.position, idx = m.geometry.index, v = (i) => new T.Vector3().fromBufferAttribute(pos, i).applyMatrix4(MW);
    const n = idx ? idx.count / 3 : pos.count / 3; for (let t = 0; t < n; t++) { const a = idx ? idx.getX(3 * t) : 3 * t, b = idx ? idx.getX(3 * t + 1) : 3 * t + 1, c = idx ? idx.getX(3 * t + 2) : 3 * t + 2; tris.push(new T.Triangle(v(a), v(b), v(c))); } });
  const tmp = new T.Vector3(), dmin = (p) => { let best = 1e9; for (const tr of tris) { tr.closestPointToPoint(p, tmp); const d = tmp.distanceTo(p); if (d < best) best = d; } return best; };
  const names = ['wrist', 'thumb-metacarpal', 'thumb-phalanx-proximal', 'thumb-phalanx-distal', 'thumb-tip'].concat(['index-finger', 'middle-finger', 'ring-finger', 'pinky-finger'].flatMap((f) => ['metacarpal', 'phalanx-proximal', 'phalanx-intermediate', 'phalanx-distal', 'tip'].map((j) => f + '-' + j)));
  const P = {}, Rr = {}; for (const nm of names) { const p = snap ? snap.J[nm] : xh.drawnJoint(slot, nm); if (!p) continue; P[nm] = new T.Vector3(...p); Rr[nm] = snap ? snap.Rr[nm] : xh.drawnJointRadius(slot, nm); }
  const gap = {}; for (const nm in P) gap[nm] = (dmin(P[nm]) - Rr[nm]) * 1000;
  const chains = { thumb: ['thumb-metacarpal', 'thumb-phalanx-proximal', 'thumb-phalanx-distal', 'thumb-tip'] }; for (const f of ['index-finger', 'middle-finger', 'ring-finger', 'pinky-finger']) chains[f] = ['phalanx-proximal', 'phalanx-intermediate', 'phalanx-distal', 'tip'].map((j) => f + '-' + j);
  const bone = {}; for (const d in chains) for (let k = 0; k < 3; k++) { const a = chains[d][k], b = chains[d][k + 1]; if (!P[a] || !P[b]) continue; const mid = P[a].clone().add(P[b]).multiplyScalar(0.5), r = Math.min(Rr[a], Rr[b]) * 0.95; bone[d + ':' + k] = (dmin(mid) - r) * 1000; }
  // the rig's axis against the mesh's own: the centre of the mesh's cross-section at the anchor, perpendicular to the rig's axis
  let axisErr = null; const gst = xh.gripState(slot); if (gst.anchor) { const gA = new T.Vector3(...gst.anchor.g), uA = new T.Vector3(...gst.anchor.u), pts = []; for (const tr of tris) for (const q of [tr.a, tr.b, tr.c]) { const d = q.clone().sub(gA), t = d.dot(uA); if (Math.abs(t) < 0.003 && d.length() < 0.03) pts.push(q); }
    if (pts.length > 6) { const c = pts.reduce((u, q) => u.add(q), new T.Vector3()).multiplyScalar(1 / pts.length); axisErr = { lateralMm: c.clone().sub(gA).sub(uA.clone().multiplyScalar(c.clone().sub(gA).dot(uA))).length() * 1000, n: pts.length, radiusMm: pts.reduce((u, q) => u + q.clone().sub(c).sub(uA.clone().multiplyScalar(q.clone().sub(c).dot(uA))).length(), 0) / pts.length * 1000 }; } }
  // the palm's filling (an ellipsoid the glove draws between the wrist and the knuckles): points on its surface against the grip axis at the instrument's measured radius
  let slabMin = null; const pm = xh.drawnPalm(slot); if (pm && pm.visible && gst.anchor && gst.rigR) { const e = pm.matrix, M = new T.Matrix4().fromArray(e), gA = new T.Vector3(...gst.anchor.g), uA = new T.Vector3(...gst.anchor.u); slabMin = 1e9;
    for (let i = 1; i < 14; i++) for (let j = 0; j < 24; j++) { const th = Math.PI * i / 14, ph = 2 * Math.PI * j / 24, q = new T.Vector3(Math.sin(th) * Math.cos(ph), Math.cos(th), Math.sin(th) * Math.sin(ph)).applyMatrix4(M).sub(gA), t = q.dot(uA); if (Math.abs(t) < 0.06) slabMin = Math.min(slabMin, (q.sub(uA.clone().multiplyScalar(t)).length() - gst.rigR) * 1000); } }
  const wrap = (!snap && gst.anchor) ? (__WRAP__)(T, xh, slot, dmin, new T.Vector3(...gst.anchor.g), new T.Vector3(...gst.anchor.u)) : null;
  const tips = { thumb: gap['thumb-tip'], index: gap['index-finger-tip'], middle: gap['middle-finger-tip'], ring: gap['ring-finger-tip'], pinky: gap['pinky-finger-tip'] };
  const palmN = ['wrist', 'thumb-metacarpal', 'index-finger-metacarpal', 'middle-finger-metacarpal', 'ring-finger-metacarpal', 'pinky-finger-metacarpal'], palm = Math.min(...palmN.filter((q) => gap[q] != null).map((q) => gap[q]));
  const all = Object.entries(gap).concat(Object.entries(bone)).filter(([k]) => k !== 'wrist'), worst = all.reduce((u, w) => (w[1] < u[1] ? w : u), ['', 1e9]);
  return { wrap, axisErr, slabMinMm: slabMin, tips, palmMinMm: palm, worstJoint: worst, minAnyMm: worst[1], tris: tris.length, gap, bone }; }"""
MEAS = MEAS.replace("__WRAP__", WM.WRAP_JS)
SNAPNAMES = ["wrist", "thumb-metacarpal", "thumb-phalanx-proximal", "thumb-phalanx-distal", "thumb-tip"] + [f"{f}-{j}" for f in ("index-finger", "middle-finger", "ring-finger", "pinky-finger") for j in ("metacarpal", "phalanx-proximal", "phalanx-intermediate", "phalanx-distal", "tip")]
# at the END of the frame in which a hand's hold ends, copy the DRAWN joints (what the person saw that frame) and the tracked pinch and grasp, so they can be measured later against the instrument's mesh
INSTALL_SNAP = "([slot, names]) => { const xh = __ovxr.xrHands; window.__snap = null; window.__armed = false; if (!xh.__orig) xh.__orig = xh.frame; xh.frame = (dt) => { xh.__orig(dt); if (window.__armed && !window.__snap && !xh.state()[slot].mode) { const J = {}, Rr = {}; for (const n of names) { J[n] = xh.drawnJoint(slot, n); Rr[n] = xh.drawnJointRadius(slot, n); } const g = xh.gripState(slot), kit = __ov.periop.kits.find((q) => q.name === 'orTube'), gp = kit.gripOf('scope', new __ov.world.camera.position.constructor()), M = {}; let best = 9, hm = null; __ov.world.scene.traverse((o) => { if (o.userData && o.userData.blade && o.getObjectByName && o.getObjectByName('handle')) { const m = o.getObjectByName('handle'); m.updateWorldMatrix(true, false); const d = Math.hypot(m.matrixWorld.elements[12] - gp.x, m.matrixWorld.elements[13] - gp.y, m.matrixWorld.elements[14] - gp.z); if (d < best) { best = d; hm = m; } } }); if (hm) { hm.updateWorldMatrix(true, true); hm.traverse((m) => { M[m.uuid] = m.matrixWorld.elements.slice(); }); } window.__snap = { M, J, Rr, w: g.w, pinchMm: xh.state()[slot].pinchMm, grasp: g.grasp, holding: g.holding }; } }; }"
# a short loss done inside ONE page evaluate, so that the time the hand is gone does not depend on how fast the page answers the checker: disconnect, wait, (optionally open the hand,) reconnect, wait until the runtime lists the hand again
LOSS_JS = """async ([hand, goneMs, open]) => { const xh = __ovxr.xrHands, k = __ov.periop.kits.find(q => q.name === 'orTube'), v = () => new __ov.world.camera.position.constructor(), nap = (ms) => new Promise(r => setTimeout(r, ms)), at = () => k.gripOf('scope', v()).toArray();
  const g0 = at(); __iwer.hands[hand].connected = false; await nap(goneMs); const ghost = xh.ghostVisible(hand), g1 = at(), lim = xh.state().filter(q => q.mode === 'feed' && q.hand === null).length;
  if (open) { __iwer.hands[hand].poseId = 'default'; __iwer.hands[hand].updatePinchValue(0); }
  __iwer.hands[hand].connected = true; const t0 = performance.now(); while (!xh.state().some(q => q.hand === hand) && performance.now() - t0 < 3000) await nap(20); if (!open) __iwer.hands[hand].updatePinchValue(1); await nap(500);
  const i = xh.state().findIndex(q => q.hand === hand), st = xh.state()[i], gs = xh.gripState(i); return { ghost, held_while_lost: lim, moved_while_lost_mm: Math.hypot(g1[0] - g0[0], g1[1] - g0[1], g1[2] - g0[2]) * 1000, mode: st.mode, back_ms: Math.round(performance.now() - t0), jump_mm: Math.hypot(at()[0] - g1[0], at()[1] - g1[1], at()[2] - g1[2]) * 1000, limbo: gs.limbo, ghost_after: xh.ghostVisible(hand), feedOffM: gs.feedOffM, grip: gs.grip, endWhy: gs.endWhy }; }"""
# the DRAWN wrist and hand axes against the TRACKED ones (what the device reports): position in mm, and the angle between the two hands' forward and across axes (degrees)
WRDIFF = """([slot, hand]) => { const xh = __ovxr.xrHands, th = __ovxr.hand(hand), nm = ['wrist', 'middle-finger-phalanx-proximal', 'index-finger-phalanx-proximal', 'pinky-finger-phalanx-proximal'];
  const tr = {}, dr = {}; for (const n of nm) { const j = th.joint(n), d = xh.drawnJoint(slot, n); if (!j || !d) return null; tr[n] = j.position.toArray(); dr[n] = d; }
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], len = (a) => Math.hypot(...a), un = (a) => a.map((x) => x / len(a));
  const ax = (P) => { const f = un(sub(P[nm[1]], P[nm[0]])), a0 = sub(P[nm[2]], P[nm[3]]), k = dot(a0, f), a = un([a0[0] - f[0] * k, a0[1] - f[1] * k, a0[2] - f[2] * k]); return [f, a]; };
  const [f1, a1] = ax(tr), [f2, a2] = ax(dr), ang = (u, v) => Math.acos(Math.max(-1, Math.min(1, dot(u, v)))) * 180 / Math.PI;
  return { posMm: len(sub(tr.wrist, dr.wrist)) * 1000, angDeg: Math.max(ang(f1, f2), ang(a1, a2)) }; }"""
# every frame while a hold is blending in or out: the displayed wrist against the tracked one
SAMPJS = "([slot, hand]) => { const xh = __ovxr.xrHands; window.__samp = []; window.__sampOn = true; if (!xh.__orig2) xh.__orig2 = xh.frame; xh.frame = (dt) => { xh.__orig2(dt); if (window.__sampOn) { const g = xh.gripState(slot); if (g.grip) { const m = (" + WRDIFF + ")([slot, hand]); window.__samp.push({ w: g.w, pos: m && m.posMm, ang: m && m.angDeg, hold: g.holding }); } } }; }"
# the rotation of the DRAWN hand (a frame from its drawn knuckles) against the rotation of the TRACKED wrist JOINT'S OWN quaternion, between two moments: angle between the two rotations
QPAIR = """async ([slot]) => { const T = await import('three'), xh = __ovxr.xrHands, nm = ['wrist', 'middle-finger-phalanx-proximal', 'index-finger-phalanx-proximal', 'pinky-finger-phalanx-proximal'], P = {}; for (const n of nm) P[n] = new T.Vector3(...xh.drawnJoint(slot, n));
  const f = P[nm[1]].clone().sub(P[nm[0]]).normalize(), a0 = P[nm[2]].clone().sub(P[nm[3]]), a = a0.clone().sub(f.clone().multiplyScalar(a0.dot(f))).normalize(), n = f.clone().cross(a).normalize();
  return { drawn: new T.Quaternion().setFromRotationMatrix(new T.Matrix4().makeBasis(a, n, f)).toArray(), tracked: xh.trackedWristQuat(slot) }; }"""
SLOT = "(h) => __ovxr.xrHands.state().findIndex(q => q.hand === h)"
GRIPST = "(i) => __ovxr.xrHands.gripState(i)"
ST = "(i) => __ovxr.xrHands.state()[i]"
WRIST = "(i) => __ovxr.xrHands.drawnJoint(i, 'wrist')"
TWRIST = "(h) => { const j = __ovxr.hand(h).joint('wrist'); return j ? j.position.toArray() : null; }"
GRIPOF = "(t) => { const k = __ov.periop.kits.find(q => q.name === 'orTube'); const T = { x: 0 }; return null; }"
KG = "(t) => { const k = __ov.periop.kits.find(q => q.name === 'orTube'), v = new __ov.world.camera.position.constructor(); const r = k.gripOf(t, v); return r ? r.toArray() : null; }"


def ok(name, cond, detail=""):
    R.append({"name": name, "ok": bool(cond), "detail": detail}); print(("PASS " if cond else "FAIL ") + name + (" :: " + str(detail) if detail else ""), flush=True)


def qaxis(ax, ang): s = math.sin(ang / 2); n = unit(ax); return [n[0] * s, n[1] * s, n[2] * s, math.cos(ang / 2)]
ORIENTS = {"level": [0, 0, 0, 1], "turned-90": qaxis([0, 1, 0], math.pi / 2), "pitched-60": qaxis([1, 0, 0], math.radians(60)), "rolled-180": qaxis([0, 0, 1], math.pi)}
SIZES = {"small": 0.85, "medium": 1.0, "large": 1.15}


def run(p):
    s = Session(p, PORT, ACC, "hands", 1280, 720, scale=float(os.environ.get("XR_PIC_SCALE", "1"))); s.ctx.add_init_script(path=IWER); s.ctx.add_init_script(FULL)
    s.ctx.add_init_script("addEventListener('DOMContentLoaded', () => { const st = document.createElement('style'); st.textContent = 'body.xrshot #world > :not(#worldStage), body.xrshot .mark, body.xrshot #xrCard, body.xrshot #orKitBar, body.xrshot #orKit, body.xrshot #vitalsStrip, body.xrshot #reachBar, body.xrshot .tip { visibility: hidden !important; }'; document.head.appendChild(st); });")
    s.warns = []; s.pg.on("console", lambda m: s.warns.append(m.text[:200]) if m.type == "warning" and ("GL_INVALID" in m.text or "THREE" in m.text) else None)
    s.open_case(); s.wait(1500); pg = s.pg; a = Airway(s); a.induce(); n = [0]; frames = []; fdir = os.path.join(OUT, "frames")
    CROP = {"x": 0, "y": 180, "width": 640, "height": 360}      # the middle of the left eye (CSS px); at XR_PIC_SCALE=2 it is 1280x720 pixels, one eye
    def shot(name, crop=False):
        n[0] += 1; s.ev("(v) => document.body.classList.toggle('xrshot', v)", True); s.wait(150); path = os.path.join(OUT, f"grip-{n[0]:02d}-{name}.png"); pg.screenshot(path=path, clip=CROP) if crop else pg.screenshot(path=path); s.ev("document.body.classList.remove('xrshot')"); return path
    def rec(tag=""):      # a frame for the video: one eye, hidden panels
        if not VIDEO: return
        os.makedirs(fdir, exist_ok=True); s.ev("(v) => document.body.classList.toggle('xrshot', v)", True); pg.screenshot(path=os.path.join(fdir, f"f{len(frames):04d}.png"), clip={"x": 0, "y": 0, "width": 640, "height": 720}); s.ev("document.body.classList.remove('xrshot')"); frames.append(tag)
    slot = lambda h: s.ev(SLOT, h); gs = lambda h: s.ev(GRIPST, slot(h)); hst = lambda h: s.ev(ST, slot(h)); hs = lambda h: s.ev("(h) => __ovxr.xrHands.state().find(q => q.hand === h)", h)
    head = lambda: s.ev("__ov.world.camera.getWorldPosition(__ov.world.camera.position.clone()).toArray()")
    def fw(k=2): s.ev(FRAMES, k)
    def pinch(h, v, settle=450): s.ev(PINCH, [h, v]); s.wait(settle)
    def pose(h, nm, settle=500): s.ev(POSE, [h, nm]); s.wait(settle)
    kg = lambda t: s.ev(KG, t)
    look = lambda pitch: (s.ev("(a) => __iwer.quaternion.set(Math.sin(a / 2), 0, 0, Math.cos(a / 2))", pitch), s.wait(350))
    def go_to(h, P, iters=4):
        for _ in range(iters):
            err = s.ev(NUDGE, [h, P]); s.wait(170)
            if err < 0.003: break
        return s.ev(NUDGE, [h, P])
    OFF = {}
    def calibrate(h):
        far = add(head(), [0.25 if h == "right" else -0.25, -0.45, -0.45]); go_to(h, far); s.wait(200); pose(h, "default", 200); o = hs(h)["point"]; pinch(h, 1, 600); c = hs(h)["point"]; pinch(h, 0, 500); OFF[h] = sub(c, o); return OFF[h]
    def close_on(h, P, settle=700):
        go_to(h, sub(P, OFF[h])); s.wait(250); pinch(h, 1, settle)
    def put_back():
        s.ev("(() => { const hd = __ov.hands; if (hd.held) hd.back(); })()"); s.wait(500)
    def wait_gripped(h, tries=40):
        for _ in range(tries):
            fw(2)
            if gs(h)["w"] >= 0.999: return True
        return False
    def holding_tool(h):
        k = s.ev("(h) => { const k = __ov.periop.kits.find(q => q.name === 'orTube'); return k.dragTool('xr-' + h); }", h); return k
    def tk(): return a.tk()

    # ------------------------------------------------------------------ session, hands, patient
    s.ev(X + ".enter('immersive-ar')"); pg.wait_for_function(X + ".presenting && " + X + ".state().placed && " + X + ".state().frames > 5", timeout=20000); s.wait(1200); look(-0.75)
    s.ev("__iwer.primaryInputMode = 'hand'"); s.wait(1200); s.ev("(() => { for (const h of ['left', 'right']) __iwer.hands[h].updatePinchValue(0); })()"); s.wait(300)
    s.ev(X + ".go('patient')"); s.wait(1600); look(-0.75)
    for h in ("left", "right"): s.ev(SETQ, [h, [0, 0, 0, 1]])
    s.wait(300); LEFT, RIGHT = slot("left"), slot("right")
    ok("setup: two tracked hands in slots %s and %s, the grip table has the airway's two instruments wired" % (LEFT, RIGHT), LEFT >= 0 and RIGHT >= 0 and s.ev(XH + ".gripState(0)")["holding"] is False)

    # ------------------------------------------------------------------ the recording (only with --video): one continuous take of the whole thing, one eye, many frames
    if VIDEO:
        put_back(); [s.ev(SETQ, [h, [0, 0, 0, 1]]) for h in ("left", "right")]; [pose(h, "default", 100) for h in ("left", "right")]; s.ev(X + ".go('patient')"); s.wait(800); calibrate("left"); calibrate("right")
        gl = kg("scope"); lips = tk()["geometry"]["lips"]; hv = s.ev(HEAD_GET); focus = [(gl[k] * 0.5 + lips[k] * 0.5) for k in range(3)]; s.ev(LOOKAT, [focus, 0.40, 0.20, 0]); s.wait(500)
        def clip(tag, n=1, ms=0):
            for _ in range(n):
                if ms: s.wait(ms)
                fw(2); rec(tag)
        def sweep(h, B, steps, tag):
            A = hs(h)["point"]
            for k in range(1, steps + 1): s.ev(NUDGE, [h, [A[c] + (B[c] - A[c]) * k / steps for c in range(3)]]); clip(tag)
        # 1 the left hand reaches for the handle and takes it
        far = add(gl, [-0.10, 0.08, 0.12]); go_to("left", sub(far, OFF["left"])); clip("reach", 2); sweep("left", sub(gl, OFF["left"]), 8, "reach"); pinch("left", 1, 0); clip("take: the fingers close on the handle", 8, 90)
        # 2 hold, with the wrist moving (the hand is carried round and up; the instrument follows its displacement)
        c0 = hs("left")["point"]
        for k in range(0, 13): a_ = k * math.pi / 6; s.ev(NUDGE, ["left", add(c0, [0.05 * math.sin(a_), 0.04 * (1 - math.cos(a_)), 0.03 * math.sin(a_ * 2)])]); clip("hold: wrist moving")
        s.ev(HOLDPOSE, ["left", "fist"]); clip("held by a fist alone", 6, 90)
        # 3 release by opening the tracked hand, then take it again
        s.ev(POSE, ["left", "default"]); clip("release: the tracked hand opens", 8, 60); calibrate("left"); close_on("left", kg("scope")); clip("re-grab", 8, 90)
        # 4 tracking loss: the hand disappears (translucent), comes back
        s.ev("(h) => { __iwer.hands[h].connected = false; }", "left"); clip("tracking lost: translucent, instrument frozen", 8, 100); s.ev("(h) => { __iwer.hands[h].connected = true; }", "left"); clip("hand back: the hold carries on", 8, 90); s.ev(PINCH, ["left", 1])
        # 5 the right hand takes the tube: both hands
        pinch("left", 0, 0); pose("left", "default", 200); put_back(); gl = kg("scope"); calibrate("left"); close_on("left", gl); gt = kg("tube"); close_on("right", gt); clip("both hands: scope left, tube right", 10, 90)
        c1, c2 = hs("left")["point"], hs("right")["point"]
        for k in range(0, 13): a_ = k * math.pi / 6; s.ev(NUDGE, ["left", add(c1, [0.04 * math.sin(a_), 0.03 * (1 - math.cos(a_)), 0])]); s.ev(NUDGE, ["right", add(c2, [0.0, 0.03 * math.sin(a_), 0.04 * (1 - math.cos(a_))])]); clip("both hands moving")
        pinch("left", 0, 0); pinch("right", 0, 0); pose("left", "default", 100); pose("right", "default", 100); clip("both released", 6, 90); s.ev(HEAD_SET, hv); put_back(); put_back(); s.wait(300)

    # ------------------------------------------------------------------ contact: three hand sizes x three (four) orientations, both instruments
    def contact_run(tool, h, label, scale, qname, held_pose=None):
        put_back(); s.ev("(a) => __ovxr.xrHands.testHand(a[0], { scale: a[1] })", [slot(h), scale]); s.ev(SETQ, [h, ORIENTS[qname]]); s.wait(200); pose(h, "default", 200); calibrate(h)
        gp = kg(tool); s.ev(SAMPJS, [slot(h), h]); close_on(h, gp); g0 = gs(h); mode = hst(h)["mode"]
        if mode != "feed": return {"label": label, "taken": False, "mode": mode, "gp": gp}
        wait_gripped(h); wr = s.ev(WRDIFF, [slot(h), h]); smp = s.ev("window.__sampOn = false; window.__samp"); bl = [q for q in smp if q["w"] < 1 and q["pos"] is not None]
        if held_pose: s.ev(HOLDPOSE, [h, held_pose]); s.wait(600)
        m = s.ev(MEAS, [slot(h), tool]); g = gs(h); st = hst(h)
        out = {"label": label, "taken": True, "wrap": m.get("wrap"), "tips": m["tips"], "palm": m["palmMinMm"], "slab": m["slabMinMm"], "axisErr": m["axisErr"], "worst": m["worstJoint"], "swing": g["swingDeg"], "wristDevMm": g["wristDevMm"], "rigR_mm": round(g["rigR"] * 1000, 2), "sign": g["sign"], "solver": g["solverTipGapsMm"], "w": g["w"], "pinchMm": st["pinchMm"], "grasp": g["grasp"], "tris": m["tris"], "held_pose": held_pose, "hold": hst(h)["mode"], "wr": wr, "blend": {"n": len(bl), "maxPosMm": max((q["pos"] for q in bl), default=None), "maxAngDeg": max((q["ang"] for q in bl), default=None), "startPosMm": bl[0]["pos"] if bl else None}, "dbg": {"pinch": st["point"], "grip": kg(tool), "wristTracked": s.ev(TWRIST, h), "wristDrawn": s.ev(WRIST, slot(h)), "gap": hst(h).get("gripGapM")}}
        if PICTURES and qname == "level" and not held_pose:      # the grip from the operator's side and from beside it: the head moved, the hands not
            P = kg(tool); hv = s.ev(HEAD_GET)
            for vn, (dd, up, yaw) in (("operator", (0.17, 0.12, 0)), ("side", (0.17, 0.03, 1.5708))):
                s.ev(LOOKAT, [P, dd, up, yaw]); s.wait(450); shot(f"{tool}-{h}-{label.replace('/', '-')}-{vn}", crop=True)
            an = gs(h).get("anchor")
            if an and tool == "scope":      # the end-on view: the eye on the handle's axis, looking along it, so that the wrap round the cylinder can be seen (9 Dec 2026); from the butt end (a) and from the blade end (b)
                for sg_, vn in ((1, "endon-a"), (-1, "endon-b")): e_, t_ = WM.end_on(an, 0.15, sg_); s.ev(WM.LOOKEYE, [e_, t_]); s.wait(450); shot(f"{tool}-{h}-{label.replace('/', '-')}-{vn}", crop=True)
            s.ev(HEAD_SET, hv); s.wait(300)
        pose(h, "default", 200); pinch(h, 0, 500); out["after"] = s.ev(WRDIFF, [slot(h), h]); s.ev("(a) => __ovxr.xrHands.testHand(a[0], { scale: 1 })", [slot(h), 1.0]); return out
    results = {"scope": [], "tube": []}
    for tool, h, digits in (("scope", "left", ["thumb", "index", "middle", "ring", "pinky"]), ("tube", "right", ["thumb", "index", "middle"])):
        for sn, sc in (SIZES if not QUICK else {"medium": 1.0}).items():
            for qn in (("level", "turned-90", "pitched-60") if not QUICK else ("level", "pitched-60")):
                if ONLY and f"{sn}/{qn}" != ONLY: continue      # --only large/turned-90: one contact case, for development
                r = contact_run(tool, h, f"{sn}/{qn}", sc, qn); results[tool].append(r)
                if r["taken"]: print(f"  {tool:5s} {r['label']:22s} tips mm " + " ".join(f"{k}:{v:+.1f}" for k, v in r['tips'].items() if k in digits) + f" | palm spheres {r['palm']:+.1f} slab {r['slab']} | worst {r['worst'][0]} {r['worst'][1]:+.1f} | swing {r['swing']} deg wrist dev {r['wristDevMm']} mm | r {r['rigR_mm']} mm | axisErr {r['axisErr']}", flush=True)
        r = contact_run(tool, h, "medium/rolled-180", 1.0, "rolled-180"); results[tool].append(r)
        if r["taken"]: print(f"  {tool:5s} {r['label']:22s} tips mm " + " ".join(f"{k}:{v:+.1f}" for k, v in r['tips'].items() if k in digits) + f" | palm {r['palm']:+.1f} | worst {r['worst'][0]} {r['worst'][1]:+.1f}", flush=True)
        rs = results[tool]; taken = [r for r in rs if r["taken"]]; worst_tip = max((abs(r["tips"][d]) for r in taken for d in digits), default=99); worst_pen = min((r["worst"][1] for r in taken), default=-99)
        ok(f"{tool}: all {len(rs)} grabs (3 hand sizes x 3 orientations + one rolled over; --quick: fewer) took hold by pinch and the grip was fully blended in", len(taken) == len(rs) and all(r["w"] >= 0.999 for r in taken), J([(r['label'], r.get('mode')) for r in rs if not r['taken']]))
        ok(f"{tool}: every contact digit's drawn fingertip is within {TOL_TIP_MM} mm of the instrument's real surface in all {len(taken)} cases (worst |gap| {worst_tip:.2f} mm, digits {digits})", worst_tip <= TOL_TIP_MM and len(taken) == len(rs), J({"worst_mm": round(worst_tip, 2)}))
        if tool == "scope": ok(f"scope: the palm's filling is on the handle and not in it: lowest gap of its surface to the grip axis in all {len(taken)} cases {min(r['slab'] for r in taken):+.2f} mm (tolerance -{TOL_PEN_MM} to +{TOL_TIP_MM})", all(r['slab'] is not None and -TOL_PEN_MM <= r['slab'] <= TOL_TIP_MM for r in taken) and len(taken) == len(rs), J([(r['label'], round(r['slab'], 2)) for r in taken]))
        if tool == "scope":
            vs = [(r["label"], WM.judge(r["wrap"]) if r.get("wrap") else (False, ["no wrap measure"], {})) for r in taken]; badw = [(l, v[1]) for l, v in vs if not v[0]]
            ok(f"scope WRAP: in all {len(taken)} cases every finger's middle and distal phalanx lies on the handle (gap {WM.LIM['gap_lo']} to +{WM.LIM['gap_hi']} mm), total flexion of each finger at least {WM.LIM['flex']:.0f} degrees, each fingertip at least {WM.LIM['pad']:.0f} degrees round the handle axis from the palm, the thumb within {WM.LIM['thumb']} mm of the handle or the index finger", len(taken) == len(rs) and not badw, J({"failures": badw[:3], "case0": vs[0][1][2] if vs else None}))
        wp = max(r["wr"]["posMm"] for r in taken); wa = max(r["wr"]["angDeg"] for r in taken); bp = max((r["blend"]["maxPosMm"] or 0) for r in taken); ba = max((r["blend"]["maxAngDeg"] or 0) for r in taken); ap = max(r["after"]["posMm"] for r in taken)
        ok(f"{tool}: held FREE the displayed wrist IS the tracked wrist in all {len(taken)} cases: worst {wp:.2f} mm and {wa:.2f} degrees (limit 5 mm, 5 degrees)", len(taken) == len(rs) and wp <= 5 and wa <= 5, J([(r["label"], round(r["wr"]["posMm"], 2), round(r["wr"]["angDeg"], 2)) for r in taken][:4]))
        ok(f"{tool}: during the 120 ms grab blend (fingers and instrument moving into the hand) the displayed wrist stays on the tracked wrist: worst {bp:.2f} mm, {ba:.2f} degrees over {sum(r['blend']['n'] for r in taken)} frames; after release {ap:.2f} mm", bp <= 5 and ba <= 5 and ap <= 1, J([(r["label"], r["blend"]) for r in taken][:2]))
        ok(f"{tool}: no drawn joint or bone is more than {TOL_PEN_MM} mm inside the instrument in any case (deepest {worst_pen:+.2f} mm)", worst_pen >= -TOL_PEN_MM and len(taken) == len(rs), J({"deepest_mm": round(worst_pen, 2), "where": [r["worst"][0] for r in taken if r["worst"][1] == worst_pen]}))
        ok(f"{tool}: the displayed hand differs from a held pose of the tracked fingers: the solver's own gaps agree with the mesh gaps (|solver - mesh| under 2 mm for every contact digit)", all(abs(r["solver"][{"thumb": "thumb", "index": "index-finger", "middle": "middle-finger", "ring": "ring-finger", "pinky": "pinky-finger"}[d]] - r["tips"][d]) < 2.0 for r in taken for d in digits if r["solver"] and {"thumb": "thumb", "index": "index-finger", "middle": "middle-finger", "ring": "ring-finger", "pinky": "pinky-finger"}[d] in r["solver"]), J([(r["label"], r["solver"]) for r in taken][:2]))
    json.dump(results, open(os.path.join(OUT, "contact.json"), "w"), indent=1)
    # mirror: the scope in the RIGHT hand and the tube in the LEFT, where the game lets either hand take either
    for tool, h, digits in (("scope", "right", ["thumb", "index", "middle", "ring", "pinky"]), ("tube", "left", ["thumb", "index", "middle"])):
        r = contact_run(tool, h, "mirror/medium/level", 1.0, "level"); wt = max((abs(r["tips"][d]) for d in digits), default=99) if r["taken"] else 99
        if tool == "scope" and r["taken"]:
            jw = WM.judge(r["wrap"]) if r.get("wrap") else (False, ["no wrap measure"], {}); ok("mirror WRAP: the scope in the right hand is wrapped as the left hand's is (middle and distal phalanges on the handle, flexion, pads on the far side, thumb)", jw[0], J({"failures": jw[1][:4], "m": jw[2]}))
        ok(f"mirror: the {tool} in the {h} hand: taken, grip drawn, every contact fingertip within {TOL_TIP_MM} mm (worst {wt:.2f}) and nothing deeper than {TOL_PEN_MM} mm ({r.get('worst', ['', 0])[1]:+.2f})", r["taken"] and wt <= TOL_TIP_MM and r["worst"][1] >= -TOL_PEN_MM, J({k: r.get(k) for k in ("tips", "worst", "swing")}))
    # held by a fist alone: pinch open (45.2 mm in the emulator's fist) but grasp closed: the scope is still held and the fingers wrap it
    r = contact_run("scope", "left", "fist-hold", 1.0, "level", held_pose="fist")
    ok("scope held by a FIST alone (tracked thumb-index gap %s mm is past the 45 mm release, tracked grasp %s is closed): still held, fingers within %s mm of the handle" % (r.get("pinchMm"), r.get("grasp"), TOL_TIP_MM), r["taken"] and r["hold"] == "feed" and r["pinchMm"] >= 44 and r["grasp"] < 0.85 and max(abs(v) for v in r["tips"].values()) <= TOL_TIP_MM, J({k: r.get(k) for k in ("tips", "pinchMm", "grasp", "hold")}))

    # ------------------------------------------------------------------ hold, wrist movement, release from TRACKED joints, re-grab
    put_back(); pose("left", "default", 200); calibrate("left"); calibrate("right"); gp = kg("scope"); close_on("left", gp); wait_gripped("left"); i = slot("left")
    ok("take: a pinch on the handle takes the scope and the grip is the scope's (grip id %s, hand left)" % gs("left")["grip"], hst("left")["mode"] == "feed" and gs("left")["grip"] == "scope" and tk()["scope"]["where"] == "air", J(gs("left")))
    shot_ops = {}
    s.ev(HOLDPOSE, ["left", "fist"]); s.wait(600); rec("scope held by a fist")
    t0 = s.ev(TWRIST, "left"); d0 = s.ev(WRIST, i); sc0 = kg("scope"); move = [0.0, 0.10, -0.06]; P0 = hst("left")["point"]; go_to("left", add(P0, move)); s.wait(300); rec("moved")
    t1 = s.ev(TWRIST, "left"); d1 = s.ev(WRIST, i); sc1 = kg("scope"); m = s.ev(MEAS, [i, "scope"])
    ok("wrist movement: the hand moved %.3f m; the tracked wrist moved %.3f, the DRAWN wrist %.3f and the scope %.3f; the grip stays on the handle (fingertips within %.1f mm of it after the move)" % (dist(P0, hst("left")["point"]), dist(t0, t1), dist(d0, d1), dist(sc0, sc1), TOL_TIP_MM),
       abs(dist(d0, d1) - dist(t0, t1)) < 0.02 and abs(dist(sc0, sc1) - dist(t0, t1)) < 0.02 and max(abs(v) for v in m["tips"].values()) <= TOL_TIP_MM and hst("left")["mode"] == "feed", J({"tips": m["tips"]}))
    q0_ = s.ev(QPAIR, [i]); s.ev(SETQ, ["left", qaxis([0, 1, 0], math.radians(40))]); s.wait(500); q1_ = s.ev(QPAIR, [i])
    def qang(a_, b_): d_ = abs(sum(x * y for x, y in zip(a_, b_))); return math.degrees(2 * math.acos(min(1.0, d_)))
    def qrel(q1, q0): w0 = q0; inv = [-w0[0], -w0[1], -w0[2], w0[3]]; x1, y1, z1, w1 = q1; x2, y2, z2, w2 = inv; return [w1 * x2 + x1 * w2 + y1 * z2 - z1 * y2, w1 * y2 - x1 * z2 + y1 * w2 + z1 * x2, w1 * z2 + x1 * y2 - y1 * x2 + z1 * w2, w1 * w2 - x1 * x2 - y1 * y2 - z1 * z2]
    rt, rd = qrel(q1_["tracked"], q0_["tracked"]), qrel(q1_["drawn"], q0_["drawn"]); turned = qang(rt, [0, 0, 0, 1]); dif = qang(rt, rd); s.ev(SETQ, ["left", [0, 0, 0, 1]]); s.wait(400)
    ok("orientation by the wrist joint's own quaternion: the tracked wrist joint turned %.1f degrees; the drawn hand turned the same way to within %.2f degrees (limit 5)" % (turned, dif), turned > 20 and dif <= 5.0, J({"turned": round(turned, 2), "difference": round(dif, 3)}))
    if PICTURES:
        P_ = kg("scope"); hv_ = s.ev(HEAD_GET)
        for vn, (dd, up, yaw) in (("operator", (0.34, 0.24, 0)), ("side", (0.34, 0.06, 1.5708))): s.ev(LOOKAT, [P_, dd, up, yaw]); s.wait(450); shot(f"scope-left-held-by-a-fist-{vn}")
        s.ev(HEAD_SET, hv_); s.wait(300)
    # release: the tracked hand opens; the instruction is read from the tracked joints. In the frame the release fires the DISPLAYED fingers are still closed.
    s.ev(INSTALL_SNAP, [i, SNAPNAMES]); s.ev("window.__armed = true; __iwer.hands.left.poseId = 'default'"); pg.wait_for_function("window.__snap !== null", timeout=15000); rel = s.ev("window.__snap"); m2 = s.ev(MEAS, [i, "scope", rel])
    ok("release: the TRACKED hand opened (thumb-index %s mm, past 45; grasp %s, past 1.0) and the hold ended; at the end of that frame the DISPLAYED grip was %s blended in and the drawn fingertips were within %s mm of the handle (%s): the release reads the tracked joints, not the drawn pose" % (rel["pinchMm"], rel["grasp"], rel["w"], round(max(abs(v) for v in m2["tips"].values()), 2), {k: round(v, 2) for k, v in m2["tips"].items()}),
       rel["pinchMm"] > 45 and rel["grasp"] > 1.0 and rel["w"] > 0.7 and max(abs(v) for v in m2["tips"].values()) <= TOL_TIP_MM and not rel["holding"], J({"rel": {k: rel[k] for k in ("pinchMm", "grasp", "w", "holding")}}))
    s.wait(400); gsr = gs("left")
    ok("release: the drawn hand then returns to the tracked fingers (grip weight %.2f) and the instrument stays where it was (scope %s)" % (gsr["w"], tk()["scope"]["where"]), gsr["w"] == 0 and tk()["scope"]["where"] in ("air", "home"), J(gsr))
    # re-grab
    sc2 = kg("scope"); calibrate("left"); close_on("left", sc2); wait_gripped("left"); regrab = hst("left")["mode"] == "feed" and gs("left")["grip"] == "scope" and tk()["dragging"] and any(d["tool"] == "scope" for d in tk()["dragging"]); m3 = s.ev(MEAS, [i, "scope"])
    ok("re-grab: a second pinch on the same handle takes it again, the grip is drawn again and the fingertips are within %.1f mm (worst %.2f)" % (TOL_TIP_MM, max(abs(v) for v in m3["tips"].values())), regrab and max(abs(v) for v in m3["tips"].values()) <= TOL_TIP_MM, J({"tips": m3["tips"]}))

    # ------------------------------------------------------------------ tracking loss
    L = lambda: s.ev("(i) => __ovxr.xrHands.gripState(i)", i)
    def lose(h, secs):
        s.ev("(h) => { __iwer.hands[h].connected = false; }", h); s.wait(int(secs * 1000)); return L()
    def regain(h, closed=True):
        s.ev("(h) => { __iwer.hands[h].connected = true; }", h)
        for _ in range(60):
            s.wait(40)
            if s.ev("(h) => __ovxr.xrHands.state().some(q => q.hand === h)", h): break
        if closed: s.ev(PINCH, [h, 1])
        s.wait(400)
    if PICTURES:      # the translucent hand of a lost one, from beside: the head is put there first, so that the hand is gone for well under the 1.5 s hold
        P_ = kg("scope"); hv_ = s.ev(HEAD_GET); s.ev(LOOKAT, [P_, 0.40, 0.10, 1.5708]); s.wait(400); s.ev("(h) => { __iwer.hands[h].connected = false; }", "left"); s.wait(120); shot("scope-hand-lost-translucent-side"); s.ev("(h) => { __iwer.hands[h].connected = true; }", "left"); s.ev(HEAD_SET, hv_)
        for _ in range(60):
            s.wait(40)
            if s.ev("(h) => __ovxr.xrHands.state().some(q => q.hand === h)", "left"): break
        s.ev(PINCH, ["left", 1]); s.wait(500)
        if hst("left")["mode"] != "feed": pose("left", "default", 200); calibrate("left"); close_on("left", kg("scope")); wait_gripped("left"); s.ev(HOLDPOSE, ["left", "fist"]); s.wait(400)
    rec("holding"); r1 = s.ev(LOSS_JS, ["left", 400, False]); rec("hand back")
    ok("tracking loss (short, 0.4 s): the instrument stays exactly where it was (moved %.2f mm) and the hand is drawn translucent where it was lost (ghost %s)" % (r1["moved_while_lost_mm"], r1["ghost"]), r1["moved_while_lost_mm"] < 0.5 and r1["ghost"] and r1["held_while_lost"] == 1, J(r1))
    sl = slot("left")
    ok("tracking loss (short): the hand is back closed and near (%d ms after it was listed again): the hold carries on (mode %s, grip %s) and the instrument did not jump (%.2f mm); the translucent hand is gone" % (r1["back_ms"], r1["mode"], r1["grip"], r1["jump_mm"]), r1["mode"] == "feed" and r1["grip"] == "scope" and r1["limbo"] is None and r1["jump_mm"] < 2.0 and not r1["ghost_after"], J(r1))
    p1 = s.ev(ST, sl)["point"]; sa = kg("scope"); go_to("left", add(p1, [0, 0.05, 0])); s.wait(300); sb = kg("scope")
    ok("tracking loss (short): after re-attaching, moving the hand 5 cm moves the instrument %.1f cm: it follows again" % (dist(sa, sb) * 100), abs(dist(sa, sb) - 0.05) < 0.012, J({"moved": round(dist(sa, sb), 4)}))
    r2 = s.ev(LOSS_JS, ["left", 500, False]); sl = slot("left")
    ok("tracking loss (short, second time, 0.5 s): re-attaches again, the instrument did not jump (%.2f mm); the emulator restores a lost hand to where it was (offset carried %.0f mm), so a hand that returns ELSEWHERE could not be produced and is unverified" % (r2["jump_mm"], r2["feedOffM"] * 1000), r2["mode"] == "feed" and r2["jump_mm"] < 2.0 and r2["moved_while_lost_mm"] < 0.5, J(r2))
    r3 = s.ev(LOSS_JS, ["left", 300, True]); s.wait(300)
    ok("tracking loss: the hand returns OPEN: the instrument is let go like any release (mode %s, scope %s)" % (r3["mode"], tk()["scope"]["where"]), r3["mode"] is None and not r3["ghost_after"] and tk()["scope"]["where"] in ("air", "home"), J(r3))
    # long loss in the air: put back where it lives. Take it again first
    put_back(); pose("left", "default", 200); calibrate("left"); close_on("left", kg("scope")); wait_gripped("left"); sl = slot("left"); s.ev(HOLDPOSE, ["left", "fist"]); s.wait(500); move_to = add(hst("left")["point"], [0.0, 0.12, -0.08]); go_to("left", move_to); s.wait(200)
    sc_l0 = kg("scope"); w0 = tk()["scope"]["where"]; lose("left", 0.6); gh = s.ev(XH + ".ghostVisible('left')"); sc_l1 = kg("scope")
    for _ in range(60):      # the timer runs on frame time: wait until the hold has ended, not for a fixed time
        if s.ev(ST, sl)["mode"] is None: break
        s.wait(200)
    w1 = tk()["scope"]["where"]; heldid = s.ev("__ov.hands.held && __ov.hands.held.id"); gz = kg("scope")
    ok("tracking loss (long, past the 1.5 s hold, scope in the air at %.2f m): frozen at first (moved %.2f mm, ghost %s), then set down: it went %s -> %s, nothing is held, nothing fell below the floor (y %.2f m)" % (sc_l0[1], dist(sc_l0, sc_l1) * 1000, gh, w0, w1, gz[1]), dist(sc_l0, sc_l1) < 0.0005 and gh and w0 == "air" and w1 == "home" and heldid is None and gz[1] > 0.5 and not s.ev(XH + ".ghostVisible('left')"), J({"before": w0, "after": w1, "held": heldid, "pos": gz}))
    regain("left", closed=False); s.wait(300); pose("left", "default", 200); calibrate("left"); close_on("left", kg("scope")); wait_gripped("left", 40); ok("re-grab after a long loss: the scope set down is taken again by a pinch and gripped (grip %s)" % gs("left")["grip"], hst("left")["mode"] == "feed" and gs("left")["grip"] == "scope", J(hst("left")))
    pinch("left", 0, 300); put_back()

    # ------------------------------------------------------------------ both hands through an intubation, the blade seated and the tube in the trachea
    # 9 Dec 2026: the hands are put where a person's hands are, ABSOLUTELY, through smooth trajectories with jitter (tools/xr_seat_check.py run_scenario, mode 'hold': the blade to the right of the tongue, in, seated in the vallecula,
    # lifted along the handle axis; the tube from the right corner of the mouth, advanced to the trachea; both hands left holding). Until 8 Dec the hands were moved by small relative nudges from the tray, which the
    # absolute mapping (js/or_tube.js seatScope, seatTube) rightly does not take for hands at the mouth. The complete intubation, the oesophageal and too-deep cases, the cuff and circuit, and the withdrawal are tools/xr_seat_check.py.
    for h in ("left", "right"): s.ev(SETQ, [h, [0, 0, 0, 1]]); pose(h, "default", 100)
    import xr_seat_check as SC
    class _AtDepth:
        out = {}
    def at_depth(env):
        q8 = tk(); wait_gripped("left"); wait_gripped("right")
        mL = s.ev(MEAS, [LEFT, "scope"]); mR = s.ev(MEAS, [RIGHT, "tube"]); gL, gR = gs("left"), gs("right"); sL, sR = hst("left"), hst("right")
        tipL = max(abs(v) for v in mL["tips"].values()); tipR = max(abs(mR["tips"][d]) for d in ("thumb", "index", "middle"))
        ok("both hands: with the blade seated in the vallecula and the tube in the trachea (%s, %.1f cm) the DISPLAYED hands are still on their instruments: left fingertips within %.2f mm (palm %+.1f), right within %.2f mm; deepest joint %+.1f / %+.1f mm" % (q8["tube"]["state"], q8["tube"]["depthCm"], tipL, mL["palmMinMm"], tipR, mL["minAnyMm"], mR["minAnyMm"]),
           q8["scope"]["where"] == "mouth" and q8["tube"]["state"] == "tracheal" and tipL <= TOL_TIP_MM and tipR <= TOL_TIP_MM and mL["minAnyMm"] >= -TOL_PEN_MM and mR["minAnyMm"] >= -TOL_PEN_MM, J({"L": mL["tips"], "R": mR["tips"], "palmL": mL["palmMinMm"], "axisErrL": mL["axisErr"], "axisErrR": mR["axisErr"]}))
        ok("both hands: the displayed wrists are on the tracked wrists while the instruments are seated: left %s mm, right %s mm (the airway turns the blade about its tip and the tube at the teeth toward the hands; seat report left %s, right %s)" % (round(s.ev(WRDIFF, [LEFT, "left"])["posMm"], 1), round(s.ev(WRDIFF, [RIGHT, "right"])["posMm"], 1), s.ev("__ov.periop.kits.find(q => q.name === 'orTube').seatReport('scope')"), s.ev("__ov.periop.kits.find(q => q.name === 'orTube').seatReport('tube')")),
           s.ev(WRDIFF, [LEFT, "left"])["posMm"] <= 20 and s.ev(WRDIFF, [RIGHT, "right"])["posMm"] <= 20, J({"L_dev_mm": gL["wristDevMm"], "R_dev_mm": gR["wristDevMm"], "L_swing": gL["swingDeg"], "R_swing": gR["swingDeg"], "marks": [sL["gripMark"], sR["gripMark"]]}))
        if PICTURES:
            g_ = tk()["geometry"]; mid_ = [sum(v) / 3 for v in zip(g_["lips"], hs("left")["point"], hs("right")["point"])]; hv = s.ev(HEAD_GET)
            for nm, (dd, up, yaw) in (("operator", (0.30, 0.30, 0)), ("side", (0.30, 0.10, 1.5708))):
                s.ev(LOOKAT, [mid_, dd, up, yaw]); s.wait(500); shot(f"both-hands-scope-left-tube-right-{nm}")
            s.ev(HEAD_SET, hv); s.wait(300)
    res_ = SC.run_scenario(p, "hold", "grip", s=s, a=a, at_depth=at_depth); R.extend(SC.R); smp_ = res_["samples"]; q8 = q4 = tk()
    arms = s.ev("(() => { const v = []; __ov.world.scene.traverse((o) => { if (/^(arm_L|arm_R|sleeve_arm_L|sleeve_arm_R)$/.test(o.name)) { let vis = true; for (let q = o; q; q = q.parent) if (!q.visible) vis = false; v.push([o.name, vis]); } }); return { flag: __ov.world.xrTrackedHands, visible: v.filter((q) => q[1]).map((q) => q[0]), found: v.length }; })()")
    ok("no double hand: while the tracked hands hold the laryngoscope and the tube, the stand-in arm of the flat page (handshow: arm_L, arm_R and sleeves) is not drawn (found %d of its nodes, visible: %s)" % (arms["found"], arms["visible"]), arms["flag"] is True and not arms["visible"], J(arms))
    for hh, tool_ in (("left", "scope"), ("right", "tube")):
        t_ = SC.table(smp_, tool_); un = t_["unclamped"]; cl = t_["clamped"]
        ok(f"intubation, {hh} hand ({tool_}), hands where a person's are: seated and NOT clamped the displayed wrist stays within 20 mm and 15 degrees of the tracked wrist (n {un['n']}: position median/p95/max {un['pos_mm']} mm, angle {un['ang_deg']} degrees); clamped {cl['n']} of {t_['n']} samples, reasons {cl['why']}", un["n"] > 0 and un["pos_mm"][2] <= 20 and un["ang_deg"][2] <= 15, J({"unclamped": un, "clamped": cl}))
    rec("both hands")
    # tube seated in the patient, right hand LOST for 2 s: it stays seated; re-grab from where it is
    depth = tk()["tube"]["depthCm"]; s.ev("(h) => { __iwer.hands[h].connected = false; }", "right"); s.wait(700); gh0 = s.ev(XH + ".ghostVisible('right')")
    for _ in range(60):      # the timer runs on frame time: wait until the hold has ended rather than for a fixed time
        if s.ev(ST, RIGHT)["mode"] is None: break
        s.wait(200)
    st_ = tk()
    ok("tracking loss (long) with the tube seated in the patient: the tube stays seated (state %s, depth %.1f -> %.1f cm), the blade is untouched (lift %.2f); the hand was drawn translucent while lost and is not any more" % (st_["tube"]["state"], depth, st_["tube"]["depthCm"], st_["scope"]["lift"]), st_["tube"]["where"] == "mouth" and st_["tube"]["depthCm"] == depth and abs(st_["scope"]["lift"] - q4["scope"]["lift"]) < 1e-9 and gh0 and not s.ev(XH + ".ghostVisible('right')") and s.ev(ST, RIGHT)["mode"] is None, J({"tube": st_["tube"]["state"], "ghost_while_lost": gh0}))
    regain("right", closed=False); s.wait(300); pose("right", "default", 200); calibrate("right"); close_on("right", kg("tube")); wait_gripped("right", 40); q9 = tk()
    ok("re-grab: the tube seated in the patient is taken again by the right hand (grip %s) and holds its depth to within 3 mm (%.1f cm, was %.1f: the hand's own grip is mapped absolutely, so the tube settles to where the hand holds it)" % (gs("right")["grip"], q9["tube"]["depthCm"], depth), hst("right")["mode"] == "feed" and gs("right")["grip"] == "tube" and abs(q9["tube"]["depthCm"] - depth) <= 0.3, J(hst("right")))
    # release both from tracked data
    pinch("right", 0, 400); pinch("left", 0, 400); pose("left", "default", 300); pose("right", "default", 300); s.wait(300); q10 = tk()
    ok("both hands open: both instruments stay where they were left and both drawn hands are back to the tracked fingers", not q10["dragging"] and q10["scope"]["heldState"] == "held-in-place" and gs("left")["w"] == 0 and gs("right")["w"] == 0, J({"left": gs("left")["w"], "right": gs("right")["w"]}))

    # ------------------------------------------------------------------ transfer: the tube in the right hand in the air is taken over by the left
    put_back()
    for h in ("left", "right"): s.ev(SETQ, [h, [0, 0, 0, 1]])
    s.ev(X + ".go('patient')"); s.wait(800); calibrate("left"); calibrate("right"); tgt = kg("tube"); close_on("right", tgt); wait_gripped("right"); a1 = tk()
    tg1 = kg("tube"); calibrate("left") if False else None
    # the left hand, open, brought so that its closed pinch lands on the tube's grip; the right hand is still closed on it
    close_on("left", kg("tube")); s.wait(500); sL = s.ev(ST, slot("left")); sR = s.ev(ST, slot("right")); a2 = tk(); tg2 = kg("tube")
    ok("transfer: the left hand pinches the tube the right hand holds: it is handed over (left mode %s, right mode %s, dragging %s) and the tube moved only %.1f mm (it is pulled into the new hand over the blend)" % (sL["mode"], sR["mode"], [(d["id"], d["tool"]) for d in a2["dragging"]], dist(tg1, tg2) * 1000), sL["mode"] == "feed" and sR["mode"] is None and [(d["id"], d["tool"]) for d in a2["dragging"]] == [("xr-left", "tube")] and dist(tg1, tg2) < 0.03 and gs("left")["grip"] == "tube", J({"L": sL["mode"], "R": sR["mode"], "grip": gs("left")["grip"]}))
    s.wait(300); ok("transfer: the right hand, still closed, does not take it back (ping-pong guard): right mode %s" % hst("right")["mode"], hst("right")["mode"] is None, J(hst("right")))
    pinch("left", 0, 400); pinch("right", 0, 400); put_back()

    errs = [e for e in s.errs if "401" not in e]
    ok("no page errors and no graphics errors in or out of the session (the one 401 line of a fresh data folder is not counted)", not errs and not s.warns, J((errs + s.warns)[:4]))
    s.b.close()
    if VIDEO and frames:
        mp4 = os.path.join(OUT, "grip-demo.mp4"); r = subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-framerate", "8", "-i", os.path.join(fdir, "f%04d.png"), "-vf", "scale=1280:1440:flags=lanczos", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "22", mp4], capture_output=True, text=True)
        print("video", mp4, os.path.getsize(mp4) if os.path.exists(mp4) else r.stderr[:200])


with sync_playwright() as p:
    try: run(p)
    except Exception as e:
        import traceback; traceback.print_exc(); ok("the run completed", False, repr(e)[:400])
good = sum(1 for r in R if r["ok"]); json.dump(R, open(os.path.join(OUT, "xr_grip_check.json"), "w"), indent=1)
print(f"xr_grip_check: {good} of {len(R)} pass (EMULATED headset: IWER; no XR device)"); sys.exit(0 if good == len(R) else 1)
